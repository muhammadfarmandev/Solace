import { Router } from "express";
import { supabase } from "../lib/supabase.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("memory_notes")
      .select("id, content, session_id, source, created_at")
      .eq("user_id", req.user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to list memory notes",
      code: "MEMORY_LIST_ERROR",
    });
  }
});

router.post("/", async (req, res) => {
  try {
    const { content, session_id } = req.body;
    if (!content || typeof content !== "string") {
      return res.status(400).json({
        error: "content is required",
        code: "BAD_REQUEST",
      });
    }
    const { data, error } = await supabase
      .from("memory_notes")
      .insert({
        user_id: req.user.id,
        content: content.trim(),
        session_id: session_id || null,
        source: "auto",
      })
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to save memory note",
      code: "MEMORY_SAVE_ERROR",
    });
  }
});

export default router;
