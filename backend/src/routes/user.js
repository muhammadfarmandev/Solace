import { Router } from "express";
import { supabase } from "../lib/supabase.js";

const router = Router();

async function resolveActivePersona(activePersonaId) {
  if (activePersonaId) {
    const { data: persona } = await supabase
      .from("personas")
      .select("id, name, description, hume_config_id, voice_description")
      .eq("id", activePersonaId)
      .single();
    if (persona) return persona;
  }

  const { data: defaultPersona } = await supabase
    .from("personas")
    .select("id, name, description, hume_config_id, voice_description")
    .eq("is_default", true)
    .limit(1)
    .single();
  return defaultPersona || null;
}

router.get("/", async (req, res) => {
  try {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select(
        "id, display_name, avatar_url, active_persona_id, notification_preferences, push_subscription, timezone"
      )
      .eq("id", req.user.id)
      .single();

    if (profileError || !profile) {
      return res.status(404).json({
        error: "Profile not found",
        code: "NOT_FOUND",
      });
    }

    const activePersona = await resolveActivePersona(profile.active_persona_id);

    res.json({ profile, activePersona });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to get user",
      code: "USER_GET_ERROR",
    });
  }
});

router.put("/persona", async (req, res) => {
  try {
    const { persona_id } = req.body ?? {};
    if (!persona_id || typeof persona_id !== "string") {
      return res.status(400).json({
        error: "persona_id is required",
        code: "BAD_REQUEST",
      });
    }

    const { data: persona, error: personaError } = await supabase
      .from("personas")
      .select("id")
      .eq("id", persona_id)
      .single();
    if (personaError || !persona) {
      return res.status(404).json({
        error: "Persona not found",
        code: "NOT_FOUND",
      });
    }

    const { data: profile, error: updateError } = await supabase
      .from("profiles")
      .update({ active_persona_id: persona_id })
      .eq("id", req.user.id)
      .select(
        "id, display_name, avatar_url, active_persona_id, notification_preferences, push_subscription, timezone"
      )
      .single();

    if (updateError || !profile) {
      throw updateError || new Error("Failed to update profile");
    }

    const activePersona = await resolveActivePersona(profile.active_persona_id);
    res.json({ profile, activePersona });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to update persona",
      code: "USER_PERSONA_UPDATE_ERROR",
    });
  }
});

export default router;
