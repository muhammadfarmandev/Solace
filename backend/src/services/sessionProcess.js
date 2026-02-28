import { getChatEvents } from "./hume.js";
import { summarizeTranscript } from "./gemini.js";
import { supabase } from "../lib/supabase.js";

const CRISIS_KEYWORDS = [
  "kill myself",
  "want to die",
  "end my life",
  "suicide",
  "self harm",
  "hurt myself",
  "don't want to be here",
  "can't go on",
];

/** Parse emotion scores from REST API (emotion_features) or WebSocket shape (models.prosody.scores). */
function getScoresFromEvent(msg) {
  const raw = msg.emotion_features ?? msg.models?.prosody?.scores;
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return typeof raw === "object" && raw !== null ? raw : null;
}

function averageEmotionScores(events) {
  const userMessages = events.filter((e) => e.type === "USER_MESSAGE");
  const scoresByEmotion = {};
  for (const msg of userMessages) {
    const scores = getScoresFromEvent(msg);
    if (!scores || typeof scores !== "object") continue;
    for (const [key, value] of Object.entries(scores)) {
      if (typeof value === "number") {
        scoresByEmotion[key] = (scoresByEmotion[key] || 0) + value;
      }
    }
  }
  if (Object.keys(scoresByEmotion).length === 0) {
    return { top_emotions: {}, dominant_emotion: null };
  }
  const top_emotions = {};
  for (const [key, value] of Object.entries(scoresByEmotion)) {
    top_emotions[key] = value / userMessages.length;
  }
  const entries = Object.entries(top_emotions).sort((a, b) => b[1] - a[1]);
  const dominant_emotion = entries[0]?.[0] ?? null;
  return { top_emotions, dominant_emotion };
}

function buildTranscript(events) {
  const transcript = [];
  for (const e of events) {
    const type = (e.type || "").toUpperCase();
    const content =
      e.message_text ?? e.message?.content ?? e.content ?? "";
    if (type === "USER_MESSAGE") {
      transcript.push({ role: "user", content });
    } else if (type === "ASSISTANT_MESSAGE" || type === "AGENT_MESSAGE") {
      transcript.push({ role: "assistant", content });
    }
  }
  return transcript;
}

function getDurationFromEventsSeconds(events) {
  const timestamps = events
    .map((e) => (typeof e.timestamp === "number" ? e.timestamp : null))
    .filter((v) => typeof v === "number");
  if (timestamps.length < 2) return null;
  const minTs = Math.min(...timestamps);
  const maxTs = Math.max(...timestamps);
  if (!Number.isFinite(minTs) || !Number.isFinite(maxTs) || maxTs < minTs) {
    return null;
  }
  // Hume event timestamps are in milliseconds.
  return Math.max(1, Math.round((maxTs - minTs) / 1000));
}

function checkCrisis(transcript) {
  const text = transcript
    .map((t) => t.content)
    .join(" ")
    .toLowerCase();
  return CRISIS_KEYWORDS.some((kw) => text.includes(kw));
}

export async function processSessionByChatId(userId, hume_chat_id) {
  let { data: sessionRow, error: sessionLookupError } = await supabase
    .from("sessions")
    .select("id, started_at")
    .eq("hume_chat_id", hume_chat_id)
    .eq("user_id", userId)
    .maybeSingle();

  if (sessionLookupError) {
    throw sessionLookupError;
  }

  // Self-heal short-call races: create row during process if /start has not persisted yet.
  if (!sessionRow) {
    const { data: created, error: createError } = await supabase
      .from("sessions")
      .insert({
        user_id: userId,
        hume_chat_id,
        processed: false,
      })
      .select("id, started_at")
      .single();
    if (createError) throw createError;
    sessionRow = created;
  }

  const events = await getChatEvents(hume_chat_id);
  const transcript = buildTranscript(events);
  const transcriptText = transcript.map((t) => `${t.role}: ${t.content}`).join("\n");
  const { top_emotions, dominant_emotion } = averageEmotionScores(events);
  const crisis_flagged = checkCrisis(transcript);

  let summary = "";
  try {
    summary = await summarizeTranscript(transcriptText);
  } catch (err) {
    summary = "Summary could not be generated.";
  }

  const ended_at = new Date().toISOString();
  const durationFromEvents = getDurationFromEventsSeconds(events);
  const startedAt = sessionRow.started_at ? new Date(sessionRow.started_at) : new Date();
  const durationFromSessionClock = Math.max(
    1,
    Math.round((new Date(ended_at) - startedAt) / 1000)
  );
  const duration_seconds = durationFromEvents ?? durationFromSessionClock;

  const { data: updated, error } = await supabase
    .from("sessions")
    .update({
      summary,
      top_emotions,
      dominant_emotion,
      transcript,
      ended_at,
      duration_seconds,
      crisis_flagged,
      processed: true,
    })
    .eq("id", sessionRow.id)
    .select()
    .single();

  if (error) throw error;
  return updated;
}
