import { Router } from "express";
import { supabase } from "../lib/supabase.js";

const router = Router();

router.get("/emotions", async (req, res) => {
  try {
    const userId = req.user.id;
    const since = new Date();
    since.setDate(since.getDate() - 30);

    const { data: sessions } = await supabase
      .from("sessions")
      .select("started_at, top_emotions")
      .eq("user_id", userId)
      .gte("started_at", since.toISOString())
      .not("top_emotions", "is", null);

    const { data: checkins } = await supabase
      .from("mood_checkins")
      .select("created_at, mood_score, mood_label")
      .eq("user_id", userId)
      .gte("created_at", since.toISOString());

    const byDay = {};
    for (const s of sessions || []) {
      const day = s.started_at?.slice(0, 10);
      if (!day) continue;
      if (!byDay[day]) byDay[day] = {};
      const emotions = s.top_emotions || {};
      for (const [k, v] of Object.entries(emotions)) {
        if (typeof v === "number") byDay[day][k] = (byDay[day][k] || 0) + v;
      }
    }
    const days = Object.keys(byDay).sort();
    const sessionCountByDay = {};
    for (const s of sessions || []) {
      const day = s.started_at?.slice(0, 10);
      if (day) sessionCountByDay[day] = (sessionCountByDay[day] || 0) + 1;
    }
    const result = days.map((day) => {
      const emotions = byDay[day];
      const n = sessionCountByDay[day] || 1;
      const avg = Object.fromEntries(
        Object.entries(emotions).map(([k, v]) => [k, v / n])
      );
      return { date: day, emotions: avg };
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to get emotions",
      code: "ANALYTICS_ERROR",
    });
  }
});

router.get("/summary", async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate() - 7);

    const { data: sessions } = await supabase
      .from("sessions")
      .select("duration_seconds, dominant_emotion, started_at")
      .eq("user_id", userId)
      .not("duration_seconds", "is", null);

    const { data: checkins } = await supabase
      .from("mood_checkins")
      .select("created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    const totalCalls = sessions?.length ?? 0;
    // Guard against legacy outliers from delayed processing (e.g., stale started_at).
    const durationCandidates = (sessions || [])
      .map((s) => (typeof s.duration_seconds === "number" ? s.duration_seconds : 0))
      .filter((d) => d > 0 && d <= 60 * 60);
    const totalDuration = durationCandidates.reduce((a, d) => a + d, 0);
    const avgDuration = durationCandidates.length
      ? Math.round(totalDuration / durationCandidates.length)
      : 0;

    const weekSessions = (sessions || []).filter(
      (s) => new Date(s.started_at) >= weekStart
    );
    const emotionCounts = {};
    for (const s of weekSessions) {
      const e = s.dominant_emotion || "neutral";
      emotionCounts[e] = (emotionCounts[e] || 0) + 1;
    }
    const dominantEmotion =
      Object.entries(emotionCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const activityByDay = new Set();
    (checkins || []).forEach((c) => {
      const day = c.created_at?.slice(0, 10);
      if (day) activityByDay.add(day);
    });
    (sessions || []).forEach((s) => {
      const day = s.started_at?.slice(0, 10);
      if (day) activityByDay.add(day);
    });
    let streak = 0;
    for (let d = new Date(now); ; d.setDate(d.getDate() - 1)) {
      const day = d.toISOString().slice(0, 10);
      if (activityByDay.has(day)) streak++;
      else break;
    }

    res.json({
      totalCalls,
      avgDurationSeconds: avgDuration,
      streak,
      dominantEmotionThisWeek: dominantEmotion,
    });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to get summary",
      code: "ANALYTICS_ERROR",
    });
  }
});

export default router;
