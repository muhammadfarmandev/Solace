import { Router } from "express";
import { supabase } from "../lib/supabase.js";
import { sendTestEmail, sendTestPush } from "../services/notifications.js";
import {
  runDailyCheckinJob,
  runWeeklySummaryJob,
} from "../jobs/notificationJobs.js";

const router = Router();

function assertJobTriggerAuthorized(req, res) {
  const expected = process.env.JOB_TRIGGER_SECRET;
  if (!expected) return true;
  const supplied = req.header("x-job-secret") || "";
  if (supplied !== expected) {
    res.status(403).json({ error: "Forbidden", code: "FORBIDDEN" });
    return false;
  }
  return true;
}

router.get("/preferences", async (req, res) => {
  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("notification_preferences, push_subscription")
      .eq("id", req.user.id)
      .single();

    if (error || !profile) {
      return res.status(404).json({
        error: "Profile not found",
        code: "NOT_FOUND",
      });
    }

    res.json({
      notification_preferences: profile.notification_preferences || {
        email: true,
        push: true,
      },
      push_subscription: profile.push_subscription || null,
    });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to get notification preferences",
      code: "NOTIFICATIONS_GET_ERROR",
    });
  }
});

router.put("/preferences", async (req, res) => {
  try {
    const { email, push } = req.body ?? {};
    if (typeof email !== "boolean" && typeof push !== "boolean") {
      return res.status(400).json({
        error: "At least one of email or push must be provided",
        code: "BAD_REQUEST",
      });
    }

    const { data: current, error: currentError } = await supabase
      .from("profiles")
      .select("notification_preferences")
      .eq("id", req.user.id)
      .single();

    if (currentError) throw currentError;

    const merged = {
      email: typeof email === "boolean" ? email : current?.notification_preferences?.email ?? true,
      push: typeof push === "boolean" ? push : current?.notification_preferences?.push ?? true,
    };

    const { data, error } = await supabase
      .from("profiles")
      .update({ notification_preferences: merged })
      .eq("id", req.user.id)
      .select("notification_preferences")
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to update notification preferences",
      code: "NOTIFICATIONS_UPDATE_ERROR",
    });
  }
});

router.post("/push-subscribe", async (req, res) => {
  try {
    const { subscription } = req.body ?? {};
    if (!subscription || typeof subscription !== "object") {
      return res.status(400).json({
        error: "subscription is required",
        code: "BAD_REQUEST",
      });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("notification_preferences")
      .eq("id", req.user.id)
      .single();
    if (profileError) throw profileError;

    const nextPrefs = {
      email: profile?.notification_preferences?.email ?? true,
      push: true,
    };

    const { data, error } = await supabase
      .from("profiles")
      .update({
        push_subscription: subscription,
        notification_preferences: nextPrefs,
      })
      .eq("id", req.user.id)
      .select("push_subscription")
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to save push subscription",
      code: "PUSH_SUBSCRIBE_ERROR",
    });
  }
});

router.post("/push-unsubscribe", async (req, res) => {
  try {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("notification_preferences")
      .eq("id", req.user.id)
      .single();
    if (profileError) throw profileError;

    const nextPrefs = {
      email: profile?.notification_preferences?.email ?? true,
      push: false,
    };

    const { data, error } = await supabase
      .from("profiles")
      .update({
        push_subscription: null,
        notification_preferences: nextPrefs,
      })
      .eq("id", req.user.id)
      .select("push_subscription, notification_preferences")
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to remove push subscription",
      code: "PUSH_UNSUBSCRIBE_ERROR",
    });
  }
});

router.post("/test-push", async (req, res) => {
  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("push_subscription")
      .eq("id", req.user.id)
      .single();

    if (error) throw error;
    if (!profile?.push_subscription) {
      return res.status(400).json({
        error: "No active push subscription found. Enable push first.",
        code: "NO_PUSH_SUBSCRIPTION",
      });
    }

    await sendTestPush(profile.push_subscription, req.user.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to send test push",
      code: "TEST_PUSH_ERROR",
    });
  }
});

router.post("/test-email", async (req, res) => {
  try {
    const { to } = req.body ?? {};
    const toEmail =
      typeof to === "string" && to.trim()
        ? to.trim()
        : process.env.GMAIL_USER?.trim();

    if (!toEmail) {
      return res.status(400).json({
        error: "Recipient email missing",
        code: "BAD_REQUEST",
      });
    }

    await sendTestEmail(toEmail);
    res.json({ ok: true, to: toEmail });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to send test email",
      code: "TEST_EMAIL_ERROR",
    });
  }
});

router.post("/run-daily", async (req, res) => {
  try {
    if (!assertJobTriggerAuthorized(req, res)) return;
    const result = await runDailyCheckinJob();
    res.json({ ok: true, job: "daily_checkin", result });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to run daily notifications job",
      code: "RUN_DAILY_JOB_ERROR",
    });
  }
});

router.post("/run-weekly", async (req, res) => {
  try {
    if (!assertJobTriggerAuthorized(req, res)) return;
    const result = await runWeeklySummaryJob();
    res.json({ ok: true, job: "weekly_summary", result });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to run weekly notifications job",
      code: "RUN_WEEKLY_JOB_ERROR",
    });
  }
});

export default router;
