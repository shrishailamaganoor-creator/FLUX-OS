import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  BarChart,
  Bar,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts';
import { TrendingUp, TrendingDown, Minus, BarChart3, CalendarDays, Activity } from 'lucide-react';
import {
  buildDailyProductivitySeries,
  buildWeekdayPattern,
  computeProductivitySummary,
  generateSampleProductivityData,
  formatLocalDateKey,
  type TrendTaskInput,
  type TrendFocusSessionInput,
  type DailyProductivityPoint,
  type WeekdayProductivityPoint,
} from '../utils/taskTrends';

export interface TaskCompletionTrendsProps {
  tasks?: TrendTaskInput[];
  dayflowTasks?: TrendTaskInput[];
  dayflowSubmissions?: TrendTaskInput[];
  focusSessions?: TrendFocusSessionInput[];
  referenceDate?: string;
  onAddTask?: () => void;
  compact?: boolean;
}

type RangeDays = 7 | 14 | 30;
type ChartViewMode = 'daily' | 'rate' | 'weekday';

const RANGE_OPTIONS: { value: RangeDays; label: string }[] = [
  { value: 7, label: '7D' },
  { value: 14, label: '14D' },
  { value: 30, label: '30D' },
];

const MODE_OPTIONS: { value: ChartViewMode; label: string }[] = [
  { value: 'daily', label: 'Daily Trend' },
  { value: 'rate', label: 'Completion Rate' },
  { value: 'weekday', label: 'Weekday Rhythm' },
];

interface TooltipPayloadEntry {
  payload?: DailyProductivityPoint & WeekdayProductivityPoint;
}

function DailyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) return null;
  const pt = payload[0].payload as DailyProductivityPoint;
  return (
    <div
      className="rounded-lg border px-3 py-2.5 text-xs shadow-lg"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        color: 'var(--ink-primary)',
      }}
    >
      <div className="font-medium mb-1.5" style={{ color: 'var(--ink-primary)' }}>
        {pt.shortWeekday}, {pt.label}
      </div>
      <div className="space-y-1 font-mono text-[11px] tabular-nums">
        <div className="flex items-center justify-between gap-5">
          <span style={{ color: 'var(--ink-secondary)' }}>Completed</span>
          <span className="font-semibold" style={{ color: '#10B981' }}>
            {pt.completed}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span style={{ color: 'var(--ink-secondary)' }}>Open / Due</span>
          <span style={{ color: 'var(--ink-primary)' }}>{pt.pending}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span style={{ color: 'var(--ink-secondary)' }}>3-Day Avg</span>
          <span style={{ color: '#F59E0B' }}>{pt.rollingAvg.toFixed(1)}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span style={{ color: 'var(--ink-secondary)' }}>Completion</span>
          <span style={{ color: 'var(--ink-primary)' }}>{pt.completionRate}%</span>
        </div>
        {pt.focusMinutes > 0 && (
          <div
            className="flex items-center justify-between gap-5 pt-1 mt-1 border-t"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <span style={{ color: 'var(--ink-secondary)' }}>Deep Work</span>
            <span style={{ color: 'var(--ink-primary)' }}>{pt.focusMinutes}m</span>
          </div>
        )}
      </div>
    </div>
  );
}

function WeekdayTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) return null;
  const pt = payload[0].payload as WeekdayProductivityPoint;
  return (
    <div
      className="rounded-lg border px-3 py-2.5 text-xs shadow-lg"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        color: 'var(--ink-primary)',
      }}
    >
      <div className="font-medium mb-1.5" style={{ color: 'var(--ink-primary)' }}>
        {pt.weekday} {pt.isPeak ? '· Peak Day' : ''}
      </div>
      <div className="space-y-1 font-mono text-[11px] tabular-nums">
        <div className="flex items-center justify-between gap-5">
          <span style={{ color: 'var(--ink-secondary)' }}>Avg Completed</span>
          <span className="font-semibold" style={{ color: '#10B981' }}>
            {pt.avgCompleted.toFixed(1)} / day
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span style={{ color: 'var(--ink-secondary)' }}>Total Completed</span>
          <span style={{ color: 'var(--ink-primary)' }}>{pt.totalCompleted}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span style={{ color: 'var(--ink-secondary)' }}>Avg Rate</span>
          <span style={{ color: 'var(--ink-primary)' }}>{pt.avgCompletionRate}%</span>
        </div>
      </div>
    </div>
  );
}

export const TaskCompletionTrends: React.FC<TaskCompletionTrendsProps> = ({
  tasks = [],
  dayflowTasks = [],
  dayflowSubmissions = [],
  focusSessions = [],
  referenceDate,
  onAddTask,
  compact = false,
}) => {
  const [rangeDays, setRangeDays] = useState<RangeDays>(14);
  const [chartMode, setChartMode] = useState<ChartViewMode>('daily');
  const [useSamplePreview, setUseSamplePreview] = useState(false);

  const effectiveRefDate = useMemo(
    () => referenceDate || formatLocalDateKey(),
    [referenceDate]
  );

  const realSeries = useMemo(
    () =>
      buildDailyProductivitySeries({
        tasks,
        dayflowTasks,
        dayflowSubmissions,
        focusSessions,
        rangeDays,
        referenceDate: effectiveRefDate,
      }),
    [tasks, dayflowTasks, dayflowSubmissions, focusSessions, rangeDays, effectiveRefDate]
  );

  const hasRealData = useMemo(
    () => realSeries.some((pt) => pt.total > 0),
    [realSeries]
  );

  const sampleData = useMemo(
    () => (useSamplePreview && !hasRealData ? generateSampleProductivityData(effectiveRefDate) : null),
    [useSamplePreview, hasRealData, effectiveRefDate]
  );

  const activeSeries = useMemo(() => {
    if (!hasRealData && sampleData) {
      return buildDailyProductivitySeries({
        tasks: sampleData.tasks,
        focusSessions: sampleData.focusSessions,
        rangeDays,
        referenceDate: effectiveRefDate,
      });
    }
    return realSeries;
  }, [hasRealData, sampleData, realSeries, rangeDays, effectiveRefDate]);

  const weekdayPattern = useMemo(() => buildWeekdayPattern(activeSeries), [activeSeries]);
  const summary = useMemo(
    () => computeProductivitySummary(activeSeries, weekdayPattern),
    [activeSeries, weekdayPattern]
  );

  const showingSample = !hasRealData && Boolean(sampleData);
  const showingEmpty = !hasRealData && !showingSample;
  const chartHeight = compact ? 236 : 276;

  const TrendIcon =
    summary.trendDirection === 'up'
      ? TrendingUp
      : summary.trendDirection === 'down'
      ? TrendingDown
      : Minus;

  const trendText =
    summary.trendDirection === 'up'
      ? `+${summary.trendDeltaPct}% vs prior half`
      : summary.trendDirection === 'down'
      ? `${summary.trendDeltaPct}% vs prior half`
      : 'Steady pace';

  const trendColor =
    summary.trendDirection === 'up'
      ? '#10B981'
      : summary.trendDirection === 'down'
      ? 'var(--status-warn)'
      : 'var(--ink-secondary)';

  return (
    <section
      aria-label="Task Completion Trends"
      data-testid="task-completion-trends"
      data-mode={chartMode}
      data-range={rangeDays}
      data-sample={showingSample ? 'true' : 'false'}
      className="arch-panel rounded-xl p-5 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold heading-tight" style={{ color: 'var(--ink-primary)' }}>
            Task Completion Trends
          </h2>
          <p className="text-xs mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5" style={{ color: 'var(--ink-muted)' }}>
            <span>Missions, schedule blocks, and submissions</span>
            {showingSample && (
              <>
                <span aria-hidden="true">&middot;</span>
                <span style={{ color: 'var(--status-warn)' }}>Sample preview</span>
                <button
                  type="button"
                  onClick={() => setUseSamplePreview(false)}
                  className="underline hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  Exit preview
                </button>
              </>
            )}
          </p>
        </div>

        {/* Interactive Controls: Mode Tabs + Range Selector */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Productivity chart view"
            className="inline-flex items-center p-0.5 rounded-lg border"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            {MODE_OPTIONS.map((opt) => {
              const active = chartMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setChartMode(opt.value)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'arch-btn-primary' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Time window"
            className="inline-flex items-center p-0.5 rounded-lg border"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            {RANGE_OPTIONS.map((opt) => {
              const active = rangeDays === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRangeDays(opt.value)}
                  className={`px-2.5 py-1.5 rounded-md font-mono text-xs tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'arch-btn-primary' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4-Column Hairline KPI Summary Strip */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-4 lg:gap-0 border-y py-3.5 lg:py-0 lg:divide-x"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div className="lg:py-3 lg:pr-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            Completed ({rangeDays}d)
          </div>
          <div
            className="font-mono text-2xl font-semibold tabular-nums mt-1"
            data-testid="trends-kpi-completed"
            style={{ color: 'var(--ink-primary)' }}
          >
            {summary.totalCompleted}
          </div>
          <div className="inline-flex items-center gap-1 text-xs mt-0.5 font-mono tabular-nums" style={{ color: trendColor }}>
            <TrendIcon size={12} className="shrink-0" aria-hidden="true" />
            <span>{showingEmpty ? 'No activity yet' : trendText}</span>
          </div>
        </div>

        <div className="lg:py-3 lg:px-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            Daily Average
          </div>
          <div
            className="font-mono text-2xl font-semibold tabular-nums mt-1"
            data-testid="trends-kpi-daily-avg"
            style={{ color: 'var(--ink-primary)' }}
          >
            {summary.dailyAverage.toFixed(1)}
          </div>
          <div className="text-xs mt-0.5 font-mono tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
            {summary.bestDay
              ? `Best: ${summary.bestDay.completed} on ${summary.bestDay.label}`
              : 'Tasks per day'}
          </div>
        </div>

        <div className="lg:py-3 lg:px-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            Completion Rate
          </div>
          <div
            className="font-mono text-2xl font-semibold tabular-nums mt-1"
            data-testid="trends-kpi-rate"
            style={{ color: 'var(--ink-primary)' }}
          >
            {summary.totalTracked > 0 ? `${summary.completionRatePct}%` : '--'}
          </div>
          <div className="text-xs mt-0.5 font-mono tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
            {summary.totalTracked > 0
              ? `${summary.totalCompleted} of ${summary.totalTracked} tracked`
              : '0 tasks in window'}
          </div>
        </div>

        <div className="lg:py-3 lg:pl-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            Peak Weekday
          </div>
          <div
            className="font-mono text-2xl font-semibold tabular-nums mt-1"
            data-testid="trends-kpi-peak-weekday"
            style={{ color: 'var(--ink-primary)' }}
          >
            {summary.peakWeekday ? summary.peakWeekday.weekday : '--'}
          </div>
          <div className="text-xs mt-0.5 font-mono tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
            {summary.peakWeekday
              ? `${summary.peakWeekday.avgCompleted.toFixed(1)} avg · ${summary.activeStreakDays}d streak`
              : `${summary.activeStreakDays}d active streak`}
          </div>
        </div>
      </div>

      {/* Chart Viewport or Empty State */}
      {showingEmpty ? (
        <div
          className="rounded-lg border px-6 py-10 text-center arch-dot-matrix flex flex-col items-center justify-center gap-3"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)', minHeight: chartHeight }}
        >
          <div
            className="w-10 h-10 rounded-lg border flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-elevated)', color: 'var(--ink-secondary)' }}
          >
            <BarChart3 size={18} aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
              No completed tasks in the last {rangeDays} days
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
              Complete missions, Dayflow schedule blocks, or assignment submissions to plot your daily output curve, 3-day moving average, and peak weekday patterns.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setUseSamplePreview(true)}
              className="arch-btn-primary px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Preview Sample Trends
            </button>
            {onAddTask && (
              <button
                type="button"
                onClick={onAddTask}
                className="arch-btn-ghost px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Log First Mission
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Quiet Inline Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--ink-secondary)' }}>
            {chartMode === 'daily' && (
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: '#10B981' }} />
                  <span>Completed</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: 'var(--border-strong)' }} />
                  <span>Open / Due</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 inline-block" style={{ backgroundColor: '#F59E0B' }} />
                  <span>3-Day Rolling Avg</span>
                </span>
              </div>
            )}
            {chartMode === 'rate' && (
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <Activity size={13} aria-hidden="true" style={{ color: '#10B981' }} />
                  <span>Daily Completion Rate (%)</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                  Target reference: 75%
                </span>
              </div>
            )}
            {chartMode === 'weekday' && (
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays size={13} aria-hidden="true" style={{ color: '#10B981' }} />
                  <span>Average tasks completed by weekday ({rangeDays}-day window)</span>
                </span>
              </div>
            )}
            <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {activeSeries[0]?.label} – {activeSeries[activeSeries.length - 1]?.label}
            </span>
          </div>

          {/* Recharts Canvas */}
          <div style={{ width: '100%', height: chartHeight }} data-testid="recharts-container">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'daily' ? (
                <ComposedChart
                  data={activeSeries}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke="var(--border-hairline)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--ink-muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: 'var(--border-hairline)' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={28}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: 'var(--ink-muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<DailyTooltip />} cursor={{ fill: 'var(--accent-subtle)' }} />
                  {summary.dailyAverage > 0 && (
                    <ReferenceLine
                      y={summary.dailyAverage}
                      stroke="var(--ink-dim)"
                      strokeDasharray="4 4"
                    />
                  )}
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    stackId="tasks"
                    fill="#10B981"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={28}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="pending"
                    name="Open / Due"
                    stackId="tasks"
                    fill="var(--border-strong)"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={28}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="rollingAvg"
                    name="3-Day Rolling Avg"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: '#F59E0B', strokeWidth: 0 }}
                    activeDot={{ r: 4.5, fill: '#F59E0B', stroke: 'var(--bg-surface)', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              ) : chartMode === 'rate' ? (
                <AreaChart
                  data={activeSeries}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="fluxCompletionRateFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="var(--border-hairline)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--ink-muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: 'var(--border-hairline)' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={28}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: 'var(--ink-muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<DailyTooltip />} />
                  <ReferenceLine
                    y={75}
                    stroke="#F59E0B"
                    strokeDasharray="4 4"
                  />
                  <Area
                    type="monotone"
                    dataKey="completionRate"
                    name="Completion Rate"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#fluxCompletionRateFill)"
                    dot={{ r: 2.5, fill: '#10B981', strokeWidth: 0 }}
                    activeDot={{ r: 4.5, fill: '#10B981', stroke: 'var(--bg-surface)', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              ) : (
                <BarChart
                  data={weekdayPattern}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke="var(--border-hairline)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="weekday"
                    tick={{ fill: 'var(--ink-muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: 'var(--border-hairline)' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: 'var(--ink-muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<WeekdayTooltip />} cursor={{ fill: 'var(--accent-subtle)' }} />
                  <Bar
                    dataKey="avgCompleted"
                    name="Avg Completed"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                    isAnimationActive={false}
                  >
                    {weekdayPattern.map((entry) => (
                      <Cell
                        key={entry.weekday}
                        fill={entry.isPeak ? '#10B981' : 'var(--border-strong)'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
};

export default TaskCompletionTrends;
