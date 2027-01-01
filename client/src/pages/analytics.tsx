import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Headphones,
  Lock,
  Minus,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/auth-context";
import { API_ENDPOINTS } from "@/lib/apiConfig";
import { apiRequestJson } from "@/lib/queryClient";
import {
  computeDelta,
  computePointDelta,
  formatCompactNumber,
  formatDayShort,
  formatHours,
  formatPercent,
  formatRouteLabel,
  formatSeconds,
  type AnalyticsOverview,
  type AnalyticsRangeDays,
  type AnalyticsTopRoute,
  type AnalyticsTopTrack,
  type AnalyticsTotals,
  type DeltaResult,
  type PointDeltaResult,
} from "@/lib/analyticsOverview";

const PAGE_BG =
  "min-h-screen bg-[radial-gradient(1200px_420px_at_20%_0%,rgba(16,185,129,0.15),transparent_60%),radial-gradient(1100px_520px_at_80%_10%,rgba(168,85,247,0.12),transparent_62%),radial-gradient(900px_400px_at_50%_100%,rgba(34,211,238,0.08),transparent_55%)]";

const RANGE_OPTIONS: AnalyticsRangeDays[] = [7, 28, 90];

const AXIS_TICK = { fill: "#a1a1aa", fontSize: 11 };

function formatUpdatedAt(date: Date): string {
  return `${date.toISOString().slice(11, 16)} UTC`;
}

function DeltaBadge({ delta }: { delta: DeltaResult | PointDeltaResult }) {
  const Icon =
    delta.direction === "up" ? TrendingUp : delta.direction === "down" ? TrendingDown : Minus;
  const color =
    delta.direction === "flat"
      ? "bg-white/5 text-muted-foreground"
      : delta.direction === "up"
        ? "bg-emerald-500/10 text-emerald-400"
        : "bg-rose-500/10 text-rose-400";

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
        color,
      )}
    >
      <Icon className="h-3 w-3" />
      {delta.label}
    </span>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  delta,
  accent,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
  delta: DeltaResult | PointDeltaResult;
  accent: string;
}) {
  return (
    <div className="flex h-full flex-col rounded-2xl border border-white/8 bg-white/[0.03] p-2.5 sm:block sm:p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 sm:mb-2 sm:flex-nowrap sm:justify-start sm:gap-y-0">
        <span
          className={cn(
            "order-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
            accent,
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span
          className="order-3 w-full min-w-0 truncate text-center text-[11px] text-muted-foreground sm:order-2 sm:w-auto sm:flex-1 sm:text-left sm:text-xs"
          title={label}
        >
          {label}
        </span>
        <span className="order-2 inline-flex shrink-0 sm:order-3">
          <DeltaBadge delta={delta} />
        </span>
      </div>
      <div className="mt-1.5 text-center text-xl font-black tabular-nums sm:mt-0 sm:text-left sm:text-2xl">
        {value}
      </div>
      {sub && (
        <div
          className="mt-0.5 truncate text-center text-[10px] text-muted-foreground sm:mt-1 sm:text-left sm:text-[11px]"
          title={sub}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

function KpiGrid({
  totals,
  previous,
}: {
  totals: AnalyticsTotals;
  previous: AnalyticsTotals;
}) {
  const cards: Array<{
    label: string;
    value: string;
    sub?: string;
    icon: React.ElementType;
    accent: string;
    delta: DeltaResult | PointDeltaResult;
  }> = [
    {
      label: "Qualified plays",
      value: formatCompactNumber(totals.qualifiedPlays),
      icon: Headphones,
      accent: "bg-emerald-500/15 text-emerald-400",
      delta: computeDelta(totals.qualifiedPlays, previous.qualifiedPlays),
    },
    {
      label: "Completion rate",
      value: formatPercent(totals.completionRate),
      sub: `${formatCompactNumber(totals.completedPlays)} completed`,
      icon: CheckCircle2,
      accent: "bg-teal-500/15 text-teal-400",
      delta: computePointDelta(totals.completionRate, previous.completionRate),
    },
    {
      label: "Listening time",
      value: formatHours(totals.listenedHours),
      icon: Clock,
      accent: "bg-indigo-500/15 text-indigo-400",
      delta: computeDelta(totals.listenedHours, previous.listenedHours),
    },
    {
      label: "Signed-in listeners",
      value: formatCompactNumber(totals.signedInListeners),
      sub: `${formatCompactNumber(totals.signedInPlays)} signed-in · ${formatCompactNumber(totals.anonymousPlays)} anon`,
      icon: Users,
      accent: "bg-sky-500/15 text-sky-400",
      delta: computeDelta(totals.signedInListeners, previous.signedInListeners),
    },
    {
      label: "Downloads",
      value: formatCompactNumber(totals.downloads),
      icon: Download,
      accent: "bg-violet-500/15 text-violet-400",
      delta: computeDelta(totals.downloads, previous.downloads),
    },
    {
      label: "New sign-ups",
      value: formatCompactNumber(totals.newUsers),
      icon: UserPlus,
      accent: "bg-amber-500/15 text-amber-400",
      delta: computeDelta(totals.newUsers, previous.newUsers),
    },
    {
      label: "Uploads",
      value: formatCompactNumber(totals.newTracks),
      icon: UploadCloud,
      accent: "bg-rose-500/15 text-rose-400",
      delta: computeDelta(totals.newTracks, previous.newTracks),
    },
    {
      label: "API requests",
      value: formatCompactNumber(totals.apiRequests),
      icon: Activity,
      accent: "bg-cyan-500/15 text-cyan-400",
      delta: computeDelta(totals.apiRequests, previous.apiRequests),
    },
  ];

  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
      {cards.map((card) => (
        <KpiCard key={card.label} {...card} />
      ))}
    </div>
  );
}

function PlaysTrendChart({ data }: { data: AnalyticsOverview }) {
  const chartData = useMemo(
    () =>
      data.daily.map((point) => ({
        day: formatDayShort(point.day),
        plays: point.plays,
        "API requests": point.apiRequests,
      })),
    [data.daily],
  );
  const hasActivity = data.totals.qualifiedPlays > 0 || data.totals.apiRequests > 0;

  return (
    <div className="glass mb-4 min-w-0 rounded-2xl p-4 sm:p-5">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Daily plays &amp; API requests</h2>
          <p className="text-xs text-muted-foreground">
            UTC days · qualified listens and tracked API calls
          </p>
        </div>
        <BarChart3 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/60" />
      </div>

      {hasActivity ? (
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 12, right: 4, left: -14, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="day"
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                minTickGap={20}
              />
              <YAxis
                yAxisId="left"
                allowDecimals={false}
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                width={40}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                allowDecimals={false}
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                width={40}
              />
              <Tooltip
                contentStyle={{
                  background: "rgba(12,12,16,0.94)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 12,
                  fontSize: 12,
                }}
                labelStyle={{ color: "#a1a1aa" }}
                cursor={{ fill: "rgba(255,255,255,0.04)" }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar
                yAxisId="left"
                dataKey="plays"
                name="Qualified plays"
                fill="#34d399"
                radius={[4, 4, 0, 0]}
                maxBarSize={26}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="API requests"
                name="API requests"
                stroke="#e879f9"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex h-[280px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 text-center">
          <BarChart3 className="h-8 w-8 text-muted-foreground/30" />
          <p className="text-sm text-muted-foreground">No plays or API requests in this range yet.</p>
        </div>
      )}
    </div>
  );
}

function AudienceSplit({ totals }: { totals: AnalyticsTotals }) {
  const total = totals.anonymousPlays + totals.signedInPlays;
  const signedPct = total > 0 ? (totals.signedInPlays / total) * 100 : 0;
  const anonPct = total > 0 ? (totals.anonymousPlays / total) * 100 : 0;

  return (
    <div className="glass min-w-0 rounded-2xl p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Signed-in vs anonymous plays</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Anonymous plays can&apos;t be deduplicated into listeners.
      </p>

      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-muted-foreground">
          No plays in this range yet.
        </p>
      ) : (
        <>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/5">
            {totals.signedInPlays > 0 && (
              <div className="h-full bg-emerald-400" style={{ width: `${signedPct}%` }} />
            )}
            {totals.anonymousPlays > 0 && (
              <div className="h-full bg-fuchsia-400" style={{ width: `${anonPct}%` }} />
            )}
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Signed in
              </span>
              <span className="font-semibold tabular-nums">
                {formatCompactNumber(totals.signedInPlays)}{" "}
                <span className="font-normal text-muted-foreground">
                  ({formatPercent(signedPct)})
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-fuchsia-400" />
                Anonymous
              </span>
              <span className="font-semibold tabular-nums">
                {formatCompactNumber(totals.anonymousPlays)}{" "}
                <span className="font-normal text-muted-foreground">
                  ({formatPercent(anonPct)})
                </span>
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function TopTracksTable({ tracks }: { tracks: AnalyticsTopTrack[] }) {
  return (
    <div className="glass min-w-0 rounded-2xl p-4 sm:p-5 xl:col-span-3">
      <h2 className="text-sm font-semibold">Top tracks</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Top 10 by qualified plays in this range.
      </p>

      {tracks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-muted-foreground">
          No track plays in this range yet.
        </p>
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {tracks.map((track, index) => (
              <div
                key={track.trackId}
                className="group relative overflow-hidden rounded-2xl border border-white/8 bg-white/[0.03] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-colors duration-200 hover:border-white/15 hover:bg-white/[0.05]"
                data-testid="analytics-top-track-mobile"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
                />
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[11px] font-bold tabular-nums",
                      index < 3
                        ? "border-primary/25 bg-primary/10 text-primary"
                        : "border-white/8 bg-white/[0.03] text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div
                      className="truncate text-sm font-semibold leading-snug text-foreground"
                      title={track.title}
                    >
                      {track.title}
                    </div>
                    <div
                      className="mt-0.5 truncate text-[11px] text-muted-foreground"
                      title={track.artist}
                    >
                      {track.artist || "Unknown artist"}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[15px] font-bold leading-none tabular-nums text-primary">
                      {formatCompactNumber(track.plays)}
                    </div>
                    <div className="mt-1 text-[9px] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
                      plays
                    </div>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-1.5">
                  <div className="rounded-lg border border-white/5 bg-white/[0.025] px-1 py-2 text-center">
                    <dt className="whitespace-nowrap text-[9px] uppercase tracking-[0.04em] text-muted-foreground/75 max-[359px]:tracking-normal">
                      Completion
                    </dt>
                    <dd className="mt-1 text-xs font-semibold tabular-nums text-foreground/90">
                      {formatPercent(track.completionRate)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-white/5 bg-white/[0.025] px-1 py-2 text-center">
                    <dt className="whitespace-nowrap text-[9px] uppercase tracking-[0.04em] text-muted-foreground/75 max-[359px]:tracking-normal">
                      Avg listen
                    </dt>
                    <dd className="mt-1 text-xs font-semibold tabular-nums text-foreground/90">
                      {formatSeconds(track.avgListenedSeconds)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-white/5 bg-white/[0.025] px-1 py-2 text-center">
                    <dt className="whitespace-nowrap text-[9px] uppercase tracking-[0.04em] text-muted-foreground/75 max-[359px]:tracking-normal">
                      Downloads
                    </dt>
                    <dd className="mt-1 text-xs font-semibold tabular-nums text-foreground/90">
                      {formatCompactNumber(track.downloads)}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
          <div className="hidden -mx-1 overflow-x-auto sm:block">
            <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-1 pb-2 font-medium">#</th>
                <th className="px-1 pb-2 font-medium">Track</th>
                <th className="px-1 pb-2 text-right font-medium">Plays</th>
                <th className="px-1 pb-2 text-right font-medium">Completion</th>
                <th className="px-1 pb-2 text-right font-medium">Avg listen</th>
                <th className="px-1 pb-2 text-right font-medium">Downloads</th>
              </tr>
            </thead>
            <tbody>
              {tracks.map((track, index) => (
                <tr key={track.trackId} className="border-t border-white/5">
                  <td className="px-1 py-2.5 text-xs tabular-nums text-muted-foreground">
                    {index + 1}
                  </td>
                  <td className="max-w-[220px] px-1 py-2.5">
                    <div className="truncate font-medium" title={track.title}>
                      {track.title}
                    </div>
                    <div className="truncate text-xs text-muted-foreground" title={track.artist}>
                      {track.artist || "Unknown artist"}
                    </div>
                  </td>
                  <td className="px-1 py-2.5 text-right font-semibold tabular-nums text-primary">
                    {formatCompactNumber(track.plays)}
                  </td>
                  <td className="px-1 py-2.5 text-right tabular-nums">
                    {formatPercent(track.completionRate)}
                  </td>
                  <td className="px-1 py-2.5 text-right tabular-nums">
                    {formatSeconds(track.avgListenedSeconds)}
                  </td>
                  <td className="px-1 py-2.5 text-right tabular-nums">
                    {formatCompactNumber(track.downloads)}
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function TopRoutesTable({ routes }: { routes: AnalyticsTopRoute[] }) {
  const max = Math.max(...routes.map((route) => route.count), 1);

  return (
    <div className="glass min-w-0 rounded-2xl p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Top features</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Top 10 tracked API routes in this range.
      </p>

      {routes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-muted-foreground">
          No feature usage recorded yet.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {routes.map((route) => (
            <li key={route.metric}>
              <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium" title={route.metric}>
                  {formatRouteLabel(route.metric, route.label)}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatCompactNumber(route.count)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-fuchsia-400"
                  style={{ width: `${Math.max(4, (route.count / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className={PAGE_BG}>
      <div className="mx-auto max-w-6xl px-4 py-6 pb-44 sm:pb-36 lg:py-8 lg:pb-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="h-8 w-32 animate-pulse rounded-lg bg-white/10 sm:w-40" />
            <div className="h-3 w-44 max-w-full animate-pulse rounded bg-white/5 sm:w-56" />
          </div>
          <div className="h-10 w-28 animate-pulse rounded-xl bg-white/10 sm:w-40" />
        </div>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div
              key={index}
              className="h-24 animate-pulse rounded-2xl border border-white/8 bg-white/[0.03]"
            />
          ))}
        </div>
        <div className="mb-4 h-[340px] animate-pulse rounded-2xl border border-white/8 bg-white/[0.03]" />
        <div className="grid min-w-0 gap-4 xl:grid-cols-5">
          <div className="h-72 animate-pulse rounded-2xl border border-white/8 bg-white/[0.03] xl:col-span-3" />
          <div className="h-72 animate-pulse rounded-2xl border border-white/8 bg-white/[0.03] xl:col-span-2" />
        </div>
      </div>
    </div>
  );
}

function AccessMessage({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="glass w-full max-w-md rounded-2xl p-8 text-center">
        <Icon className="mx-auto mb-3 h-8 w-8 text-muted-foreground/50" />
        <h1 className="text-lg font-bold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{children}</p>
        <Link
          href="/"
          className="mt-5 inline-block text-sm font-medium text-emerald-400 hover:text-emerald-300"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}

function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="glass w-full max-w-md rounded-2xl p-6 text-center" data-testid="analytics-error">
      <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-rose-400" />
      <h1 className="text-lg font-bold">Couldn&apos;t load analytics</h1>
      <p className="mt-2 break-words text-sm text-muted-foreground">{message}</p>
      <Button
        type="button"
        className="glow mt-4"
        onClick={onRetry}
        data-testid="button-retry-analytics"
      >
        <RefreshCw className="mr-2 h-4 w-4" />
        Retry
      </Button>
    </div>
  );
}

export default function Analytics() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const isStaff = Boolean(user?.isStaff || user?.is_staff);

  const [range, setRange] = useState<AnalyticsRangeDays>(28);
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const requestId = useRef(0);

  const loadOverview = useCallback(
    async (selected: AnalyticsRangeDays, isRefresh = false) => {
      const id = ++requestId.current;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const overview = await apiRequestJson<AnalyticsOverview>(
          "GET",
          API_ENDPOINTS.analytics.overview,
          undefined,
          { days: selected },
        );
        if (id !== requestId.current) return;
        setData(overview);
        setUpdatedAt(new Date());
      } catch (err) {
        if (id !== requestId.current) return;
        setError(err instanceof Error ? err.message : "Could not load analytics.");
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!isAuthenticated || !isStaff) return;
    void loadOverview(range);
  }, [isAuthenticated, isStaff, range, loadOverview]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AccessMessage icon={Lock} title="Sign in required">
        Sign in with a staff account to view analytics.
      </AccessMessage>
    );
  }

  if (!isStaff) {
    return (
      <AccessMessage icon={ShieldAlert} title="Staff only">
        This analytics page is only available to MuseWave staff.
      </AccessMessage>
    );
  }

  if (loading && !data) {
    return <AnalyticsSkeleton />;
  }

  if (error && !data) {
    return (
      <div className={PAGE_BG}>
        <div className="mx-auto flex min-h-[70vh] max-w-6xl items-center justify-center px-4 py-10">
          <ErrorCard message={error} onRetry={() => void loadOverview(range)} />
        </div>
      </div>
    );
  }

  if (!data) {
    return <AnalyticsSkeleton />;
  }

  const busy = refreshing || (loading && Boolean(data));

  return (
    <div className={PAGE_BG}>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="mx-auto max-w-6xl px-4 py-6 pb-44 sm:pb-36 lg:py-8 lg:pb-10"
      >
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1
              className="text-xl font-black tracking-tight sm:text-2xl lg:text-3xl"
              data-testid="heading-analytics"
            >
              Analytics
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
              Last {data.range.days} days · {data.range.from} → {data.range.to} UTC
              {updatedAt && (
                <span className="hidden sm:inline"> · Updated {formatUpdatedAt(updatedAt)}</span>
              )}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              className="flex rounded-xl border border-white/10 bg-white/[0.03] p-1"
              role="group"
              aria-label="Date range"
            >
              {RANGE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setRange(option)}
                  aria-pressed={range === option}
                  data-testid={`range-${option}`}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3",
                    range === option
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
                  )}
                >
                  {option}d
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={() => void loadOverview(range, true)}
              disabled={busy}
              className="border-white/10 bg-white/5"
              title="Refresh"
              data-testid="button-refresh-analytics"
            >
              <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />
            </Button>
          </div>
        </header>

        {error && (
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
            role="alert"
          >
            <span className="break-words">Couldn&apos;t refresh analytics: {error}</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void loadOverview(range, true)}
              className="border-white/10 bg-white/5"
            >
              Retry
            </Button>
          </div>
        )}

        <div className={cn("transition-opacity", loading && "opacity-60")}>
          <KpiGrid totals={data.totals} previous={data.previous} />
          <PlaysTrendChart data={data} />

          <div className="grid min-w-0 gap-4 xl:grid-cols-5">
            <TopTracksTable tracks={data.topTracks} />
            <div className="min-w-0 space-y-4 xl:col-span-2">
              <AudienceSplit totals={data.totals} />
              <TopRoutesTable routes={data.topRoutes} />
            </div>
          </div>

          <footer className="mt-5 min-w-0 rounded-2xl border border-white/8 bg-white/[0.02] p-4 text-[11px] leading-relaxed text-muted-foreground/80">
            <span className="font-semibold text-muted-foreground">About these numbers:</span>{" "}
            First-party counts from the MuseWave database · UTC days · qualified listening instances
            only (not impressions) · anonymous plays cannot be deduplicated, so “Signed-in
            listeners” is not total unique people · no geography, device, or acquisition data · test
            traffic is not excluded.
          </footer>
        </div>
      </motion.div>
    </div>
  );
}
