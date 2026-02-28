"use client";

import { useEffect, useMemo, useState } from "react";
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
import {
  AlertTriangle,
  ArrowUpDown,
  Clock3,
  Flame,
  Search,
  Sparkles,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Summary = {
  totalCalls: number;
  avgDurationSeconds: number;
  streak: number;
  dominantEmotionThisWeek: string | null;
};

type EmotionDay = { date: string; emotions: Record<string, number> };

type SessionListItem = {
  id: string;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  summary: string | null;
  dominant_emotion: string | null;
  crisis_flagged: boolean;
  processed: boolean;
};

type TranscriptItem = { role?: string; content?: string };

type SessionDetail = {
  id: string;
  summary: string | null;
  top_emotions: Record<string, number> | null;
  transcript: unknown;
  crisis_flagged: boolean;
  processed: boolean;
};

const PAGE_SIZE = 20;

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getTranscriptLines(transcript: unknown): TranscriptItem[] {
  if (!Array.isArray(transcript)) return [];
  return transcript
    .filter((item) => typeof item === "object" && item !== null)
    .map((item) => item as TranscriptItem)
    .filter((item) => typeof item.content === "string" && item.content.trim());
}

export default function JournalPage() {
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [sessionDetailsById, setSessionDetailsById] = useState<
    Record<string, SessionDetail>
  >({});
  const [detailErrorsById, setDetailErrorsById] = useState<
    Record<string, string>
  >({});
  const [summary, setSummary] = useState<Summary | null>(null);
  const [emotions, setEmotions] = useState<EmotionDay[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);

  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [expandedSessionIds, setExpandedSessionIds] = useState<string[]>([]);

  const [search, setSearch] = useState("");
  const [emotionFilter, setEmotionFilter] = useState<string | null>(null);
  const [processedFilter, setProcessedFilter] = useState<
    "all" | "processed" | "pending"
  >("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "duration_desc">(
    "newest"
  );

  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      // Best-effort backfill so recently ended calls don't stay pending forever.
      .then(() => apiPost("/api/sessions/process-pending", { limit: 6 }))
      .catch(() => null)
      .then(() =>
        Promise.all([
          apiGet<SessionListItem[]>(`/api/sessions?limit=${PAGE_SIZE}&offset=0`),
          apiGet<Summary>("/api/analytics/summary"),
          apiGet<EmotionDay[]>("/api/analytics/emotions"),
        ])
      )
      .then(([sessionRows, summaryRes, emotionsRes]) => {
        if (cancelled) return;
        setSessions(sessionRows);
        setSummary(summaryRes);
        setEmotions(emotionsRes);
        setOffset(0);
        setHasMore(sessionRows.length === PAGE_SIZE);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load journal");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleSessions = useMemo(() => {
    let rows = [...sessions];

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter((s) => {
        const summaryText = (s.summary || "").toLowerCase();
        const emotionText = (s.dominant_emotion || "").toLowerCase();
        return (
          summaryText.includes(q) || emotionText.includes(q) || s.id.includes(q)
        );
      });
    }

    if (emotionFilter) {
      rows = rows.filter((s) => s.dominant_emotion === emotionFilter);
    }

    if (processedFilter !== "all") {
      rows = rows.filter((s) =>
        processedFilter === "processed" ? s.processed : !s.processed
      );
    }

    rows.sort((a, b) => {
      if (sort === "duration_desc") {
        return (b.duration_seconds || 0) - (a.duration_seconds || 0);
      }
      const at = a.started_at ? new Date(a.started_at).getTime() : 0;
      const bt = b.started_at ? new Date(b.started_at).getTime() : 0;
      return sort === "oldest" ? at - bt : bt - at;
    });

    return rows;
  }, [sessions, search, emotionFilter, processedFilter, sort]);

  const availableEmotions = useMemo(
    () =>
      Array.from(
        new Set(sessions.map((s) => s.dominant_emotion).filter(Boolean))
      ) as string[],
    [sessions]
  );

  const chartData = useMemo(
    () =>
      emotions.slice(-7).map((d) => {
        const top = Object.entries(d.emotions)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3);
        return {
          date: d.date.slice(5),
          ...Object.fromEntries(top.map(([k, v]) => [k, v])),
        };
      }),
    [emotions]
  );

  const chartKeys = chartData.length
    ? Array.from(
        new Set(
          chartData.flatMap((r) => Object.keys(r).filter((k) => k !== "date"))
        )
      ).slice(0, 3)
    : [];

  async function loadMore() {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    const nextOffset = offset + PAGE_SIZE;
    try {
      const rows = await apiGet<SessionListItem[]>(
        `/api/sessions?limit=${PAGE_SIZE}&offset=${nextOffset}`
      );
      setSessions((prev) => [...prev, ...rows]);
      setOffset(nextOffset);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load more");
    } finally {
      setLoadingMore(false);
    }
  }

  async function toggleSessionDetail(id: string) {
    const isOpen = expandedSessionIds.includes(id);
    if (isOpen) {
      setExpandedSessionIds((prev) => prev.filter((v) => v !== id));
      return;
    }

    setExpandedSessionIds((prev) => [...prev, id]);
    if (sessionDetailsById[id] || loadingDetailId === id) return;

    setLoadingDetailId(id);
    setDetailErrorsById((prev) => ({ ...prev, [id]: "" }));
    try {
      const detail = await apiGet<SessionDetail>(`/api/sessions/${id}`);
      setSessionDetailsById((prev) => ({ ...prev, [id]: detail }));
    } catch (err) {
      setDetailErrorsById((prev) => ({
        ...prev,
        [id]: err instanceof Error ? err.message : "Failed to load session",
      }));
    } finally {
      setLoadingDetailId(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-8 w-56 rounded bg-muted animate-pulse" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-40 rounded bg-muted animate-pulse" />
          <div className="h-40 rounded bg-muted animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-6">
      <div className="rounded-xl border bg-card p-5 shadow-sm">
        <p className="text-xs uppercase tracking-wide text-primary font-medium">
          Solace Journal
        </p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">Journal</h1>
        <p className="mt-1 text-muted-foreground">
          Browse and revisit your conversation history.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full border px-2 py-0.5">
            {visibleSessions.length} visible
          </span>
          <span className="rounded-full border px-2 py-0.5">
            {sessions.length} loaded
          </span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              Total calls
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{summary?.totalCalls ?? 0}</p>
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Clock3 className="size-4 text-primary" />
              Avg duration
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">
              {summary?.avgDurationSeconds
                ? `${Math.max(1, Math.round(summary.avgDurationSeconds / 60))} min`
                : "—"}
            </p>
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Flame className="size-4 text-primary" />
              Weekly dominant emotion
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold capitalize">
              {summary?.dominantEmotionThisWeek || "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="size-4 text-primary" />
            Filters and emotion trend
          </CardTitle>
          <CardDescription>
            Search sessions and visualize top emotions in one place
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Search</p>
              <input
                type="text"
                placeholder="Summary, emotion, or ID"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Emotion</p>
              <select
                value={emotionFilter ?? ""}
                onChange={(e) => setEmotionFilter(e.target.value || null)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">All emotions</option>
                {availableEmotions.map((emotion) => (
                  <option key={emotion} value={emotion}>
                    {emotion}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Status</p>
              <select
                value={processedFilter}
                onChange={(e) =>
                  setProcessedFilter(
                    e.target.value as "all" | "processed" | "pending"
                  )
                }
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="all">All states</option>
                <option value="processed">Processed</option>
                <option value="pending">Pending</option>
              </select>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Sort</p>
              <select
                value={sort}
                onChange={(e) =>
                  setSort(
                    e.target.value as "newest" | "oldest" | "duration_desc"
                  )
                }
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="duration_desc">Longest duration</option>
              </select>
            </div>
            <div className="md:col-span-4 flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setEmotionFilter(null);
                  setProcessedFilter("all");
                  setSort("newest");
                }}
              >
                Reset filters
              </Button>
            </div>
          </div>

          <div className="border-t" />

          {chartKeys.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">Emotion trend (last 7 days)</p>
              <p className="text-xs text-muted-foreground">
                Top session emotions over time
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="date" className="text-xs" />
                    <YAxis
                      domain={[0, 1]}
                      className="text-xs"
                      tickFormatter={(v) => Number(v).toFixed(4)}
                    />
                    <Tooltip formatter={(value: number) => value.toFixed(4)} />
                    <Legend />
                    {chartKeys.map((key, i) => (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        stroke={
                          ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"][i]
                        }
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-dashed p-4">
              <p className="text-sm font-medium">Emotion trend</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Complete at least one processed call to see your emotion trend.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ArrowUpDown className="size-4 text-primary" />
            Sessions
          </CardTitle>
          <CardDescription>
            {visibleSessions.length} result{visibleSessions.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}

          {visibleSessions.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center">
              <p className="text-sm text-muted-foreground">
                No sessions matched your filters yet.
              </p>
              <Button asChild variant="outline" className="mt-3">
                <Link href="/app/call">Start a call</Link>
              </Button>
            </div>
          ) : (
            visibleSessions.map((session) => {
              const isExpanded = expandedSessionIds.includes(session.id);
              const detail = sessionDetailsById[session.id];
              const detailError = detailErrorsById[session.id];
              const topEmotions = detail?.top_emotions
                ? Object.entries(detail.top_emotions)
                    .filter(([, v]) => typeof v === "number")
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 8)
                : [];
              const transcriptLines = getTranscriptLines(detail?.transcript);

              return (
                <div
                  key={session.id}
                  className="rounded-xl border bg-card/60 p-4 shadow-sm transition-colors hover:bg-card"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1">
                      <p className="text-sm text-muted-foreground">
                        {formatDate(session.started_at)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {session.dominant_emotion && (
                          <span className="rounded-full bg-muted px-2 py-0.5 font-medium">
                            {session.dominant_emotion}
                          </span>
                        )}
                        {session.duration_seconds != null && (
                          <span className="text-muted-foreground">
                            {Math.max(1, Math.round(session.duration_seconds / 60))}
                            {" "}min
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 font-medium ${
                            session.processed
                              ? "bg-primary/15 text-primary"
                              : "bg-amber-500/15 text-amber-700"
                          }`}
                        >
                          {session.processed ? "Processed" : "Processing pending"}
                        </span>
                        {session.crisis_flagged && (
                          <span className="rounded-full bg-destructive/15 px-2 py-0.5 font-medium text-destructive inline-flex items-center gap-1">
                            <AlertTriangle className="size-3" />
                            Crisis flagged
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleSessionDetail(session.id)}
                    >
                      {isExpanded ? "Hide details" : "View details"}
                    </Button>
                  </div>

                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {session.summary || "No summary available."}
                  </p>

                  {isExpanded && (
                    <div className="mt-4 space-y-3 border-t pt-4">
                      {loadingDetailId === session.id && !detail && (
                        <p className="text-sm text-muted-foreground">
                          Loading session details...
                        </p>
                      )}
                      {detailError && (
                        <p className="text-sm text-destructive">{detailError}</p>
                      )}
                      {detail && (
                        <>
                          <div>
                            <p className="text-sm font-medium">Full summary</p>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                              {detail.summary || "Summary unavailable."}
                            </p>
                          </div>

                          {detail.crisis_flagged && (
                            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">
                              This session was flagged for crisis-related language.
                            </div>
                          )}

                          <div>
                            <p className="text-sm font-medium">Top emotions</p>
                            {topEmotions.length === 0 ? (
                              <p className="mt-1 text-sm text-muted-foreground">
                                No emotion data.
                              </p>
                            ) : (
                              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                                {topEmotions.map(([name, value]) => (
                                  <li
                                    key={name}
                                    className="rounded border px-2 py-2 text-xs"
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="truncate">{name}</span>
                                      <span className="font-medium">
                                        {value.toFixed(3)}
                                      </span>
                                    </div>
                                    <div className="mt-1 h-1.5 rounded bg-muted">
                                      <div
                                        className="h-1.5 rounded bg-primary"
                                        style={{ width: `${Math.min(100, value * 100)}%` }}
                                      />
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <details className="rounded border p-2">
                            <summary className="cursor-pointer text-sm font-medium">
                              Transcript
                            </summary>
                            <div className="mt-2 max-h-72 space-y-2 overflow-auto rounded bg-muted/40 p-2">
                              {transcriptLines.length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                  Transcript unavailable.
                                </p>
                              ) : (
                                transcriptLines.map((line, idx) => (
                                  <p
                                    key={`${session.id}-${idx}`}
                                    className="text-sm text-muted-foreground"
                                  >
                                    <span className="font-medium text-foreground">
                                      {(line.role || "unknown").toUpperCase()}:
                                    </span>{" "}
                                    {line.content}
                                  </p>
                                ))
                              )}
                            </div>
                          </details>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          <div className="flex items-center justify-end">
            {hasMore ? (
              <Button onClick={loadMore} disabled={loadingMore} variant="outline">
                {loadingMore ? "Loading..." : "Load more"}
              </Button>
            ) : (
              sessions.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  You&apos;ve reached the end of your session history.
                </p>
              )
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
