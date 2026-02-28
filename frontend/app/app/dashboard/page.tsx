"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { Phone, Flame } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

type Summary = {
  totalCalls: number;
  avgDurationSeconds: number;
  streak: number;
  dominantEmotionThisWeek: string | null;
};

type EmotionDay = { date: string; emotions: Record<string, number> };

type Session = {
  id: string;
  started_at: string;
  duration_seconds: number | null;
  summary: string | null;
  dominant_emotion: string | null;
};

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [emotions, setEmotions] = useState<EmotionDay[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [displayName, setDisplayName] = useState<string>("");
  const [moodScore, setMoodScore] = useState(5);
  const [moodNote, setMoodNote] = useState("");
  const [moodSubmitting, setMoodSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiGet<Summary>("/api/analytics/summary"),
      apiGet<EmotionDay[]>("/api/analytics/emotions"),
      apiGet<Session[]>("/api/sessions?limit=3"),
      apiGet<{ profile: { display_name: string | null } }>("/api/user"),
    ])
      .then(([s, e, sess, u]) => {
        if (cancelled) return;
        setSummary(s);
        setEmotions(e);
        setSessions(sess);
        setDisplayName(u.profile?.display_name ?? "");
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submitMood() {
    setMoodSubmitting(true);
    try {
      await apiPost("/api/checkins", {
        mood_score: moodScore,
        mood_label: null,
        note: moodNote || undefined,
      });
      setMoodNote("");
      const s = await apiGet<Summary>("/api/analytics/summary");
      setSummary(s);
    } finally {
      setMoodSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 bg-muted animate-pulse rounded" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-40 bg-muted animate-pulse rounded-xl" />
          <div className="h-40 bg-muted animate-pulse rounded-xl" />
        </div>
      </div>
    );
  }

  const chartData = emotions.slice(-7).map((d) => {
    const top = Object.entries(d.emotions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    return {
      date: d.date.slice(5),
      ...Object.fromEntries(top.map(([k, v]) => [k, v])),
    };
  });
  const chartKeys = chartData.length
    ? Array.from(
        new Set(chartData.flatMap((r) => Object.keys(r).filter((k) => k !== "date")))
      ).slice(0, 3)
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {getGreeting()}, {displayName || "there"}
        </h1>
        <p className="text-muted-foreground">
          Here’s how you’re doing this week.
        </p>
      </div>

      <Card className="border-primary/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Phone className="size-5" />
            Start a call
          </CardTitle>
          <CardDescription>
            Talk with your AI companion anytime.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="rounded-full">
            <Link href="/app/call">Start a Call</Link>
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Quick mood check-in</CardTitle>
            <CardDescription>How are you feeling right now? (1–10)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <input
                type="range"
                min={1}
                max={10}
                value={moodScore}
                onChange={(e) => setMoodScore(Number(e.target.value))}
                className="w-full accent-primary"
              />
              <span className="text-lg font-medium w-8">{moodScore}</span>
            </div>
            <input
              type="text"
              placeholder="Optional note"
              value={moodNote}
              onChange={(e) => setMoodNote(e.target.value)}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            />
            <Button
              onClick={submitMood}
              disabled={moodSubmitting}
              variant="secondary"
            >
              {moodSubmitting ? "Saving…" : "Save check-in"}
            </Button>
            <p className="text-xs text-muted-foreground">
              <Link href="/app/checkin" className="underline">
                Log a longer check-in
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Flame className="size-5" />
              Streak
            </CardTitle>
            <CardDescription>Check-ins or calls in a row</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">
              {summary?.streak ?? 0} day{(summary?.streak ?? 0) !== 1 ? "s" : ""}
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              You’ve checked in {summary?.streak ?? 0} day
              {(summary?.streak ?? 0) !== 1 ? "s" : ""} in a row
            </p>
          </CardContent>
        </Card>
      </div>

      {chartKeys.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Emotion trend (last 7 days)</CardTitle>
            <CardDescription>Top emotions from your sessions</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis domain={[0, 1]} className="text-xs" />
                  <Tooltip />
                  <Legend />
                  {chartKeys.map((key, i) => (
                    <Line
                      key={key}
                      type="monotone"
                      dataKey={key}
                      stroke={
                        ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"][
                          i
                        ]
                      }
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recent sessions</CardTitle>
          <CardDescription>Your latest conversations</CardDescription>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No sessions yet. Start a call to see summaries here.
            </p>
          ) : (
            <ul className="space-y-3">
              {sessions.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <span className="text-muted-foreground">
                    {s.started_at
                      ? new Date(s.started_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </span>
                  {s.dominant_emotion && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                      {s.dominant_emotion}
                    </span>
                  )}
                  {s.duration_seconds != null && (
                    <span className="text-muted-foreground">
                      {Math.round(s.duration_seconds / 60)} min
                    </span>
                  )}
                  <p className="w-full truncate text-muted-foreground">
                    {s.summary || "No summary"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <Link
            href="/app/journal"
            className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
          >
            View journal →
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
