"use client";

import { cn } from "@/lib/utils";
import { useVoice } from "@humeai/voice-react";
import Expressions from "./Expressions";
import { AnimatePresence, motion } from "motion/react";
import { forwardRef, useRef, useEffect } from "react";

export type CallMessagesRef = { scrollToBottom: () => void };

const CallMessages = forwardRef<CallMessagesRef>(function CallMessages(_, ref) {
  const { messages } = useVoice();
  const scrollRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToBottom = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      scrollRef.current?.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: "smooth",
      });
      timeoutRef.current = null;
    }, 200);
  };

  useEffect(() => {
    if (typeof ref === "function") ref({ scrollToBottom });
    else if (ref) ref.current = { scrollToBottom };
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [ref]);

  return (
    <motion.div
      layoutScroll
      className="grow overflow-auto p-4 pt-24"
      ref={scrollRef}
    >
      <motion.div className="max-w-2xl mx-auto w-full flex flex-col gap-4 pb-24">
        <AnimatePresence mode="popLayout">
          {messages.map((msg, index) => {
            if (msg.type === "chat_metadata" || msg.type === "tool_call") {
              return null;
            }
            if (
              msg.type === "user_message" ||
              msg.type === "assistant_message"
            ) {
              const content = msg.message?.content ?? "";
              const scores = msg.models?.prosody?.scores ?? {};
              return (
                <motion.div
                  key={`${msg.type}-${index}`}
                  className={cn(
                    "w-[80%] bg-card border border-border rounded-xl",
                    msg.type === "user_message" ? "ml-auto" : ""
                  )}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 0 }}
                >
                  <div className="flex items-center justify-between pt-4 px-3">
                    <div className="text-xs capitalize font-medium leading-none opacity-50 tracking-tight">
                      {msg.message?.role ?? msg.type}
                    </div>
                    <div className="text-xs capitalize font-medium leading-none opacity-50 tracking-tight">
                      {msg.receivedAt?.toLocaleTimeString(undefined, {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <div className="pb-3 px-3">{content}</div>
                  {Object.keys(scores).length > 0 && (
                    <Expressions values={scores as Record<string, number>} />
                  )}
                </motion.div>
              );
            }
            return null;
          })}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
});

export default CallMessages;
