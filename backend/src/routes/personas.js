import { Router } from "express";
import { supabase } from "../lib/supabase.js";

const router = Router();

router.get("/", async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from("personas")
      .select("id, name, description, hume_config_id, voice_description, is_default")
      .order("name");

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to list personas",
      code: "PERSONAS_LIST_ERROR",
    });
  }
});

export default router;
