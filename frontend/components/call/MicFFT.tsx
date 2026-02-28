"use client";

import { cn } from "@/lib/utils";
import { motion } from "motion/react";

export default function MicFFT({
  fft,
  className,
}: {
  fft: number[];
  className?: string;
}) {
  return (
    <div className="relative size-full min-h-[32px] min-w-[120px]">
      <motion.svg
        viewBox="0 0 120 32"
        className={cn("absolute inset-0 size-full", className)}
        preserveAspectRatio="none"
      >
        {Array.from({ length: 24 }).map((_, index) => {
          const value = (fft[index] ?? 0) / 4;
          const h = Math.min(Math.max(32 * value, 2), 32);
          const yOffset = 16 - h * 0.5;
          return (
            <motion.rect
              key={`mic-fft-${index}`}
              height={h}
              width={3}
              x={2 + (index * 116) / 24}
              y={yOffset}
              rx={4}
            />
          );
        })}
      </motion.svg>
    </div>
  );
}
