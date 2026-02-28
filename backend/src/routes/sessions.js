import { Router } from "express";
import { supabase } from "../lib/supabase.js";
import { processSessionByChatId } from "../services/sessionProcess.js";

const router = Router();

async function enforceSessionEntitlements(userId) {
  const {
    data: profile,
    error,
  } = await supabase
    .from("profiles")
    .select("subscription_tier, calls_this_month, calls_month_start")
    .eq("id", userId)
    .single();

  if (error) {
    // Compatibility during migration rollout: if billing columns are absent, skip enforcement.
    if (
      typeof error.message === "string" &&
      error.message.toLowerCase().includes("column")
    ) {
      return { allowed: true, reason: "billing-columns-not-ready" };
    }
    throw error;
  }

  const tier = profile?.subscription_tier || "free";
  const freeLimit = Number(process.env.FREE_TIER_MONTHLY_CALL_LIMIT || 60);

  const monthStart = profile?.calls_month_start
    ? new Date(profile.calls_month_start)
    : new Date();
  const now = new Date();
  const monthChanged =
    monthStart.getUTCFullYear() !== now.getUTCFullYear() ||
    monthStart.getUTCMonth() !== now.getUTCMonth();

  let callsThisMonth = Number(profile?.calls_this_month || 0);
  if (monthChanged) {
    callsThisMonth = 0;
    const { error: resetError } = await supabase
      .from("profiles")
      .update({
        calls_this_month: 0,
        calls_month_start: now.toISOString(),
      })
      .eq("id", userId);
    if (resetError) throw resetError;
  }

  if (tier === "free" && callsThisMonth >= freeLimit) {
    return {
      allowed: false,
      reason: `Free tier limit reached (${freeLimit} calls/month)`,
      freeLimit,
      callsThisMonth,
    };
  }

  return { allowed: true, tier, callsThisMonth };
}

router.post("/start", async (req, res) => {
  try {
    const { hume_chat_id, hume_chat_group_id, persona_id } = req.body;
    if (!hume_chat_id) {
      return res.status(400).json({
        error: "hume_chat_id is required",
        code: "BAD_REQUEST",
      });
    }

    const entitlement = await enforceSessionEntitlements(req.user.id);
    if (!entitlement.allowed) {
      return res.status(402).json({
        error: entitlement.reason || "Usage limit reached",
        code: "USAGE_LIMIT_REACHED",
      });
    }

    const { data, error } = await supabase
      .from("sessions")
      .insert({
        user_id: req.user.id,
        hume_chat_id,
        hume_chat_group_id: hume_chat_group_id ?? null,
        persona_id: persona_id ?? null,
        processed: false,
      })
      .select()
      .single();
    if (error) {
      // Idempotent start: if row already exists for this hume_chat_id, reuse it.
      if (error.code === "23505") {
        const { data: existing, error: existingError } = await supabase
          .from("sessions")
          .select("*")
          .eq("hume_chat_id", hume_chat_id)
          .eq("user_id", req.user.id)
          .maybeSingle();
        if (existingError) throw existingError;
        if (existing) {
          console.log("[sessions/start] existing", existing.id, "hume_chat_id", hume_chat_id);
          return res.json(existing);
        }
      }
      throw error;
    }
    console.log("[sessions/start] created", data?.id, "hume_chat_id", hume_chat_id);

    // Best effort counter update for free-tier monthly limits.
    const { data: profileForCount } = await supabase
      .from("profiles")
      .select("calls_this_month")
      .eq("id", req.user.id)
      .single();
    const nextCalls = Number(profileForCount?.calls_this_month || 0) + 1;
    await supabase
      .from("profiles")
      .update({ calls_this_month: nextCalls })
      .eq("id", req.user.id);

    res.status(201).json(data);
  } catch (err) {
    console.error("[sessions/start] error", err.message);
    res.status(500).json({
      error: err.message || "Failed to start session",
      code: "SESSION_START_ERROR",
    });
  }
});

router.post("/process", async (req, res) => {
  try {
    const { hume_chat_id } = req.body;
    if (!hume_chat_id) {
      return res.status(400).json({
        error: "hume_chat_id is required",
        code: "BAD_REQUEST",
      });
    }
    const session = await processSessionByChatId(req.user.id, hume_chat_id);
    console.log("[sessions/process] ok", session?.id, "summary length", session?.summary?.length ?? 0);
    res.json(session);
  } catch (err) {
    console.error("[sessions/process] error", err.message);
    res.status(500).json({
      error: err.message || "Failed to process session",
      code: "SESSION_PROCESS_ERROR",
    });
  }
});

router.post("/process-pending", async (req, res) => {
  try {
    const limitRaw = Number(req.body?.limit);
    const limit =
      Number.isFinite(limitRaw) && limitRaw > 0
        ? Math.min(Math.floor(limitRaw), 20)
        : 5;

    const { data: pendingRows, error } = await supabase
      .from("sessions")
      .select("hume_chat_id")
      .eq("user_id", req.user.id)
      .eq("processed", false)
      .not("hume_chat_id", "is", null)
      .order("started_at", { ascending: false })
      .limit(limit);
    if (error) throw error;

    let processedCount = 0;
    const failed = [];

    for (const row of pendingRows || []) {
      if (!row.hume_chat_id) continue;
      try {
        await processSessionByChatId(req.user.id, row.hume_chat_id);
        processedCount += 1;
      } catch (err) {
        failed.push({
          hume_chat_id: row.hume_chat_id,
          error: err instanceof Error ? err.message : "Unknown error",
        });
      }
    }

    res.json({
      ok: true,
      checked: (pendingRows || []).length,
      processed: processedCount,
      failed,
    });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to process pending sessions",
      code: "SESSIONS_PROCESS_PENDING_ERROR",
    });
  }
});

router.get("/", async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const { data, error } = await supabase
      .from("sessions")
      .select("id, started_at, ended_at, duration_seconds, summary, dominant_emotion, crisis_flagged, processed")
      .eq("user_id", req.user.id)
      .order("started_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to list sessions",
      code: "SESSIONS_LIST_ERROR",
    });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("sessions")
      .select("*")
      .eq("id", req.params.id)
      .eq("user_id", req.user.id)
      .single();

    if (error || !data) {
      return res.status(404).json({
        error: "Session not found",
        code: "NOT_FOUND",
      });
    }
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to get session",
      code: "SESSION_GET_ERROR",
    });
  }
});

export default router;
