import { Router } from "express";
import { supabase } from "../lib/supabase.js";

const router = Router();

router.post("/", async (req, res) => {
  try {
    const { mood_score, mood_label, note } = req.body;
    if (
      mood_score === undefined ||
      mood_score === null ||
      mood_score < 1 ||
      mood_score > 10
    ) {
      return res.status(400).json({
        error: "mood_score is required and must be between 1 and 10",
        code: "BAD_REQUEST",
      });
    }
    const { data, error } = await supabase
      .from("mood_checkins")
      .insert({
        user_id: req.user.id,
        mood_score: Number(mood_score),
        mood_label: mood_label || null,
        note: note || null,
      })
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to save check-in",
      code: "CHECKIN_ERROR",
    });
  }
});

router.get("/", async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const { data, error } = await supabase
      .from("mood_checkins")
      .select("id, mood_score, mood_label, note, created_at")
      .eq("user_id", req.user.id)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to list check-ins",
      code: "CHECKIN_LIST_ERROR",
    });
  }
});

export default router;
