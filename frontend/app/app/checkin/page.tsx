"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";

const MOOD_LABELS = [
  "tired",
  "anxious",
  "happy",
  "sad",
  "neutral",
  "energized",
  "overwhelmed",
  "grateful",
] as const;

export default function CheckinPage() {
  const [moodScore, setMoodScore] = useState(5);
  const [moodLabel, setMoodLabel] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSuccess(false);
    try {
      await apiPost("/api/checkins", {
        mood_score: moodScore,
        mood_label: moodLabel || undefined,
        note: note || undefined,
      });
      setSuccess(true);
      setNote("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Check-in</h1>
        <p className="text-muted-foreground">
          Take a moment to log how you’re feeling.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>How are you feeling?</CardTitle>
          <CardDescription>
            Rate your mood from 1 to 10 and optionally add a label and note.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label>Mood (1–10)</Label>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={moodScore}
                  onChange={(e) => setMoodScore(Number(e.target.value))}
                  className="w-full accent-primary"
                />
                <span className="text-2xl font-medium w-10 tabular-nums">
                  {moodScore}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Mood label (optional)</Label>
              <div className="flex flex-wrap gap-2">
                {MOOD_LABELS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() =>
                      setMoodLabel((l) => (l === label ? null : label))
                    }
                    className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                      moodLabel === label
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-muted/80"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="note">Note (optional)</Label>
              <textarea
                id="note"
                placeholder="Anything you’d like to remember..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground disabled:opacity-50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] resize-y min-h-[80px]"
              />
            </div>

            {success && (
              <p className="text-sm text-green-600 dark:text-green-400">
                Check-in saved.
              </p>
            )}

            <div className="flex gap-3">
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving…" : "Save check-in"}
              </Button>
              <Button type="button" variant="outline" asChild>
                <Link href="/app/dashboard">Back to dashboard</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
