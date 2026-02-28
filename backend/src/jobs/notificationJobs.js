import { supabase } from "../lib/supabase.js";
import {
  sendEmailNotification,
  sendPushNotification,
} from "../services/notifications.js";

function getDateKeyInTimezone(date, timezone) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(date);
}

function getWeeklyWindowKey(date, timezone) {
  const localDate = getDateKeyInTimezone(date, timezone);
  return `${localDate.slice(0, 7)}-w`;
}

function isEnabled(preferences, channel) {
  if (!preferences || typeof preferences !== "object") return true;
  if (channel === "email") return preferences.email !== false;
  if (channel === "push") return preferences.push !== false;
  return false;
}

async function hasNotificationInWindow({ userId, type, channel, sinceIso }) {
  const { data, error } = await supabase
    .from("notification_log")
    .select("id")
    .eq("user_id", userId)
    .eq("type", type)
    .eq("channel", channel)
    .gte("sent_at", sinceIso)
    .limit(1);
  if (error) throw error;
  return Boolean(data && data.length > 0);
}

async function writeNotificationLog({ userId, type, channel, status }) {
  const { error } = await supabase.from("notification_log").insert({
    user_id: userId,
    type,
    channel,
    status,
  });
  if (error) {
    console.error("[notifications/log] failed", userId, type, channel, error.message);
  }
}

async function markPushSubscriptionInvalid(userId) {
  const { error } = await supabase
    .from("profiles")
    .update({ push_subscription: null })
    .eq("id", userId);
  if (error) {
    console.error("[notifications/push] failed to clear invalid subscription", userId, error.message);
  }
}

export async function runDailyCheckinJob() {
  const now = new Date();
  const sinceIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const [profilesRes, sessionsRes, checkinsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, notification_preferences, push_subscription, timezone"),
    supabase
      .from("sessions")
      .select("user_id, started_at")
      .gte("started_at", sinceIso),
    supabase
      .from("mood_checkins")
      .select("user_id, created_at")
      .gte("created_at", sinceIso),
  ]);

  if (profilesRes.error) throw profilesRes.error;
  if (sessionsRes.error) throw sessionsRes.error;
  if (checkinsRes.error) throw checkinsRes.error;

  const profiles = profilesRes.data || [];
  const sessions = sessionsRes.data || [];
  const checkins = checkinsRes.data || [];

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const profile of profiles) {
    const timezone = profile.timezone || "UTC";
    const todayKey = getDateKeyInTimezone(now, timezone);

    const hadSessionToday = sessions.some(
      (s) =>
        s.user_id === profile.id &&
        s.started_at &&
        getDateKeyInTimezone(new Date(s.started_at), timezone) === todayKey
    );
    const hadCheckinToday = checkins.some(
      (c) =>
        c.user_id === profile.id &&
        c.created_at &&
        getDateKeyInTimezone(new Date(c.created_at), timezone) === todayKey
    );

    if (hadSessionToday || hadCheckinToday) {
      skipped += 1;
      continue;
    }

    const payload = {
      title: "Solace check-in",
      body: "Hey, how are you feeling today? Take 2 minutes to check in.",
    };

    if (isEnabled(profile.notification_preferences, "push") && profile.push_subscription) {
      const alreadySentPush = await hasNotificationInWindow({
        userId: profile.id,
        type: "daily_checkin",
        channel: "push",
        sinceIso,
      });
      if (!alreadySentPush) {
        const result = await sendPushNotification(profile.push_subscription, payload);
        await writeNotificationLog({
          userId: profile.id,
          type: "daily_checkin",
          channel: "push",
          status: result.ok ? "sent" : `failed:${result.error || "unknown"}`,
        });
        if (result.invalidSubscription) {
          await markPushSubscriptionInvalid(profile.id);
        }
        if (result.ok) sent += 1;
        else failed += 1;
      }
    }

    if (isEnabled(profile.notification_preferences, "email")) {
      const alreadySentEmail = await hasNotificationInWindow({
        userId: profile.id,
        type: "daily_checkin",
        channel: "email",
        sinceIso,
      });
      if (!alreadySentEmail) {
        const { data: userEmailRes } = await supabase.auth.admin.getUserById(profile.id);
        const toEmail = userEmailRes?.user?.email;
        if (toEmail) {
          const result = await sendEmailNotification({
            toEmail,
            subject: "Solace daily check-in",
            text: "Hey, how are you feeling today? Take 2 minutes to check in.",
            html: "<p>Hey, how are you feeling today? Take 2 minutes to check in.</p>",
          });
          await writeNotificationLog({
            userId: profile.id,
            type: "daily_checkin",
            channel: "email",
            status: result.ok ? "sent" : `failed:${result.error || "unknown"}`,
          });
          if (result.ok) sent += 1;
          else failed += 1;
        }
      }
    }
  }

  return { sent, skipped, failed, checked: profiles.length };
}

export async function runWeeklySummaryJob() {
  const now = new Date();
  const sinceIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [profilesRes, sessionsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, notification_preferences, push_subscription, timezone"),
    supabase
      .from("sessions")
      .select("user_id, dominant_emotion, started_at")
      .gte("started_at", sinceIso),
  ]);

  if (profilesRes.error) throw profilesRes.error;
  if (sessionsRes.error) throw sessionsRes.error;

  const profiles = profilesRes.data || [];
  const sessions = sessionsRes.data || [];

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const profile of profiles) {
    const timezone = profile.timezone || "UTC";
    const weekKey = getWeeklyWindowKey(now, timezone);
    const windowSinceIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const userSessions = sessions.filter((s) => s.user_id === profile.id);
    if (userSessions.length === 0) {
      skipped += 1;
      continue;
    }

    const emotionCounts = {};
    for (const s of userSessions) {
      const emotion = s.dominant_emotion || "neutral";
      emotionCounts[emotion] = (emotionCounts[emotion] || 0) + 1;
    }
    const topEmotion =
      Object.entries(emotionCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "neutral";

    if (isEnabled(profile.notification_preferences, "push") && profile.push_subscription) {
      const alreadySentPush = await hasNotificationInWindow({
        userId: profile.id,
        type: `weekly_summary:${weekKey}`,
        channel: "push",
        sinceIso: windowSinceIso,
      });
      if (!alreadySentPush) {
        const result = await sendPushNotification(profile.push_subscription, {
          title: "Your weekly Solace summary",
          body: `You had ${userSessions.length} calls this week. Dominant emotion: ${topEmotion}.`,
        });
        await writeNotificationLog({
          userId: profile.id,
          type: `weekly_summary:${weekKey}`,
          channel: "push",
          status: result.ok ? "sent" : `failed:${result.error || "unknown"}`,
        });
        if (result.invalidSubscription) {
          await markPushSubscriptionInvalid(profile.id);
        }
        if (result.ok) sent += 1;
        else failed += 1;
      }
    }

    if (isEnabled(profile.notification_preferences, "email")) {
      const alreadySentEmail = await hasNotificationInWindow({
        userId: profile.id,
        type: `weekly_summary:${weekKey}`,
        channel: "email",
        sinceIso: windowSinceIso,
      });
      if (!alreadySentEmail) {
        const { data: userEmailRes } = await supabase.auth.admin.getUserById(profile.id);
        const toEmail = userEmailRes?.user?.email;
        if (toEmail) {
          const result = await sendEmailNotification({
            toEmail,
            subject: "Your weekly Solace summary",
            text: `This week you had ${userSessions.length} calls. Your dominant emotion was ${topEmotion}. Keep taking care of yourself.`,
            html: `<p>This week you had <strong>${userSessions.length}</strong> calls.</p><p>Your dominant emotion was <strong>${topEmotion}</strong>.</p><p>Keep taking care of yourself.</p>`,
          });
          await writeNotificationLog({
            userId: profile.id,
            type: `weekly_summary:${weekKey}`,
            channel: "email",
            status: result.ok ? "sent" : `failed:${result.error || "unknown"}`,
          });
          if (result.ok) sent += 1;
          else failed += 1;
        }
      }
    }
  }

  return { sent, skipped, failed, checked: profiles.length };
}
