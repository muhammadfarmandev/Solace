"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceProvider, useVoice } from "@humeai/voice-react";
import { Button } from "@/components/ui/button";
import { Phone } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { apiGet, apiPost } from "@/lib/api";
import CallMessages from "./CallMessages";
import CallControls from "./CallControls";
import Expressions from "./Expressions";

type MemoryNote = { id: string; content: string };
type SessionRow = { id: string; summary: string | null; started_at: string };
type UserRes = {
  profile: { display_name: string | null };
  activePersona: { id: string; name: string; hume_config_id: string } | null;
};

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const BASE_EVI_CONFIG_ID = process.env.NEXT_PUBLIC_HUME_CONFIG_ID || "";

function CallInner({
  humeToken,
  contextString,
  activePersona,
  onSessionStarted,
  onProcessComplete,
}: {
  humeToken: string;
  contextString: string;
  activePersona: { id: string; name: string; hume_config_id: string };
  onSessionStarted: (payload: {
    chat_id: string;
    chat_group_id?: string;
    persona_id: string;
  }) => void;
  onProcessComplete: (session: {
    summary: string | null;
    crisis_flagged: boolean;
  }) => void;
}) {
  const { status, connect, disconnect, messages, chatMetadata } = useVoice();
  const messagesRef = useRef<{ scrollToBottom: () => void } | null>(null);
  const chatIdRef = useRef<string | null>(null);
  const sessionStartedForChatRef = useRef<string | null>(null);
  const [isRequestingMic, setIsRequestingMic] = useState(false);

  useEffect(() => {
    if (status.value === "connected") messagesRef.current?.scrollToBottom();
  }, [status.value, messages.length]);

  // Use SDK's chatMetadata (set when WebSocket receives chat_metadata) so we always capture chat_id
  useEffect(() => {
    const raw = chatMetadata as
      | {
          chat_id?: string;
          chatId?: string;
          chat_group_id?: string;
          chatGroupId?: string;
          message?: {
            chat_id?: string;
            chatId?: string;
            chat_group_id?: string;
            chatGroupId?: string;
          };
        }
      | null;
    if (!raw) return;
    const chatId = raw.chat_id ?? raw.chatId ?? raw.message?.chat_id ?? raw.message?.chatId;
    if (!chatId) return;
    if (sessionStartedForChatRef.current === chatId) return;
    sessionStartedForChatRef.current = chatId;
    chatIdRef.current = chatId;
    const chatGroupId =
      raw.chat_group_id ??
      raw.chatGroupId ??
      raw.message?.chat_group_id ??
      raw.message?.chatGroupId;
    onSessionStarted({
      chat_id: chatId,
      chat_group_id: chatGroupId,
      persona_id: activePersona.id,
    });
  }, [chatMetadata, activePersona.id, onSessionStarted]);

  const handleEndCall = useCallback(async () => {
    const chatId = chatIdRef.current;
    disconnect();
    if (chatId) {
      try {
        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const session = await apiPost<{
              summary: string | null;
              crisis_flagged: boolean;
            }>("/api/sessions/process", { hume_chat_id: chatId });
            onProcessComplete(session);
            return;
          } catch (err) {
            lastErr = err;
            if (attempt < 2) {
              await delay([1200, 2500][attempt] ?? 2500);
              continue;
            }
          }
        }
        throw lastErr;
      } catch (err) {
        toast.error(
          err instanceof Error
            ? `${err.message}. Session was saved but processing is delayed; it should appear shortly.`
            : "Failed to process conversation. Session was saved but processing is delayed; it should appear shortly."
        );
      }
    } else {
      toast.error(
        "Session was not recorded. Start a new call and stay connected briefly so we can save it."
      );
    }
  }, [disconnect, onProcessComplete]);

  const handleStartCall = useCallback(async () => {
    if (isRequestingMic || status.value === "connecting") return;
    setIsRequestingMic(true);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      const isDenied =
        name === "NotAllowedError" || name === "PermissionDeniedError";
      toast.error(
        isDenied
          ? "Microphone access was denied. Please allow microphone access in your browser to use the call feature."
          : "Microphone is required for the call. Please connect a microphone and try again."
      );
      setIsRequestingMic(false);
      return;
    }
    setIsRequestingMic(false);

    const hasValidBaseConfigId =
      typeof BASE_EVI_CONFIG_ID === "string" && UUID_RE.test(BASE_EVI_CONFIG_ID);
    const hasValidVoiceId =
      typeof activePersona.hume_config_id === "string" &&
      UUID_RE.test(activePersona.hume_config_id);

    if (!hasValidBaseConfigId) {
      toast.error(
        "NEXT_PUBLIC_HUME_CONFIG_ID is missing or invalid. Add a valid EVI config ID in frontend env."
      );
      return;
    }

    if (!hasValidVoiceId) {
      toast.error(
        "Selected persona is missing a valid voice ID. Update persona settings before starting a call."
      );
      return;
    }

    connect({
      auth: { type: "accessToken", value: humeToken },
      configId: BASE_EVI_CONFIG_ID,
      voiceId: activePersona.hume_config_id,
      // SDK typings currently require a narrower intersection than runtime payload.
      // This cast preserves the known-good payload shape used by useVoice().connect.
      sessionSettings: (
        contextString
          ? {
              context: { type: "persistent" as const, text: contextString },
            }
          : undefined
      ) as any,
    }).catch(() => toast.error("Unable to start call"));
  }, [
    humeToken,
    contextString,
    connect,
    isRequestingMic,
    status.value,
    activePersona.hume_config_id,
  ]);

  const lastUserMessage = [...messages]
    .reverse()
    .find((m) => m.type === "user_message");
  const liveScores = (lastUserMessage?.models?.prosody?.scores ??
    {}) as Record<string, number>;

  return (
    <div className="relative grow flex flex-col mx-auto w-full overflow-hidden min-h-0">
      <CallMessages ref={messagesRef} />

      {status.value === "connected" && Object.keys(liveScores).length > 0 && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-10">
          <p className="text-sm text-muted-foreground">Live emotion</p>
          <Expressions values={liveScores} />
        </div>
      )}

      <CallControls onEndCall={handleEndCall} />

      <AnimatePresence>
        {status.value !== "connected" ? (
          <motion.div
            className="fixed inset-0 p-4 flex flex-col items-center justify-center bg-background gap-4 z-20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <p className="text-muted-foreground">
              {status.value === "connecting"
                ? "Connecting…"
                : isRequestingMic
                  ? "Checking microphone…"
                  : `Start a call with ${activePersona.name}`}
            </p>
            <Button
              className="flex items-center gap-1.5 rounded-full"
              onClick={handleStartCall}
              disabled={status.value === "connecting" || isRequestingMic}
            >
              <Phone
                className="size-4 opacity-50 fill-current"
                strokeWidth={0}
              />
              Start Call
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default function CallInterface() {
  const [humeToken, setHumeToken] = useState<string | null>(null);
  const [contextString, setContextString] = useState("");
  const [activePersona, setActivePersona] = useState<UserRes["activePersona"]>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [postCallSession, setPostCallSession] = useState<{
    summary: string | null;
    crisis_flagged: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [tokenRes, memory, sessions, user] = await Promise.all([
          apiGet<{ token: string }>("/api/auth/hume-token"),
          apiGet<MemoryNote[]>("/api/memory"),
          apiGet<SessionRow[]>("/api/sessions?limit=3"),
          apiGet<UserRes>("/api/user"),
        ]);
        if (cancelled) return;
        setHumeToken(tokenRes.token);
        setActivePersona(user.activePersona);
        const name = user.profile.display_name || "there";
        const notes =
          memory?.map((n) => n.content).join(". ") || "Nothing yet.";
        const recent =
          sessions
            ?.filter((s) => s.summary)
            .map((s) => s.summary)
            .slice(0, 3)
            .join(" ") || "No recent conversations.";
        setContextString(
          `User's name: ${name}. Things to remember: ${notes}. Recent feelings: ${recent}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load";
        if (!cancelled)
          setError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSessionStarted = useCallback(
    async (payload: {
      chat_id: string;
      chat_group_id?: string;
      persona_id: string;
    }) => {
      try {
        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await apiPost("/api/sessions/start", {
              hume_chat_id: payload.chat_id,
              hume_chat_group_id: payload.chat_group_id,
              persona_id: payload.persona_id,
            });
            return;
          } catch (err) {
            lastErr = err;
            if (attempt < 2) {
              await delay([500, 1200][attempt] ?? 1200);
              continue;
            }
          }
        }
        throw lastErr;
      } catch (err) {
        toast.error(
          err instanceof Error
            ? `${err.message}. Could not initialize session tracking.`
            : "Failed to save session"
        );
      }
    },
    []
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-8">
        <p className="text-muted-foreground">Loading…</p>
      </div>
    );
  }
  if (error || !activePersona || !humeToken) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-8">
        <p className="text-destructive">
          {error || "No persona configured. Add hume_config_id to personas."}
        </p>
      </div>
    );
  }

  if (postCallSession) {
    return (
      <div className="max-w-lg mx-auto p-6 space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full border bg-muted/40 px-3 py-1 text-xs">
          <span className="text-muted-foreground">Current persona</span>
          <span className="font-medium">{activePersona.name}</span>
        </div>
        <h2 className="text-xl font-semibold">Conversation summary</h2>
        <p className="text-muted-foreground whitespace-pre-wrap">
          {postCallSession.summary || "No summary available."}
        </p>
        {postCallSession.crisis_flagged && (
          <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4">
            <p className="font-medium">You don’t have to face this alone.</p>
            <p className="text-sm text-muted-foreground mt-1">
              If you’re in crisis, please reach out: iCall Pakistan{" "}
              <a
                href="tel:9152987821"
                className="underline"
              >
                9152987821
              </a>
              . You matter.
            </p>
          </div>
        )}
        <Button
          variant="outline"
          onClick={() => {
            setPostCallSession(null);
            setHumeToken(null);
            setContextString("");
            setLoading(true);
            setError(null);
            window.location.reload();
          }}
        >
          Start another call
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-center">
        <div className="inline-flex items-center gap-2 rounded-full border bg-muted/40 px-3 py-1 text-xs">
          <span className="text-muted-foreground">Current persona</span>
          <span className="font-medium">{activePersona.name}</span>
        </div>
      </div>
      <VoiceProvider onError={(e) => toast.error(e.message)}>
        <CallInner
          humeToken={humeToken}
          contextString={contextString}
          activePersona={activePersona}
          onSessionStarted={handleSessionStarted}
          onProcessComplete={setPostCallSession}
        />
      </VoiceProvider>
    </div>
  );
}
