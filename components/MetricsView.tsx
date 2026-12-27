'use client';

import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type { BoardStage, Story, StoryPriority } from '@/src/lib/types.ts';
import { isDueOverdue, isStageDone } from '@/src/lib/format.ts';

interface MetricsViewProps {
  stories: Story[];
  stages?: BoardStage[];
  isLoading: boolean;
  onNavigateToBoard: (status: string) => void;
}

type TimeRangeDays = 14 | 30 | 90;

interface TimelinePoint {
  isoDate: string;
  label: string;
  completed: number;
  cumulative: number;
}

interface AssigneeChartRow {
  name: string;
  toDo: number;
  inProgress: number;
  done: number;
  total: number;
}

interface PriorityChartRow {
  key: string;
  label: string;
  value: number;
  color: string;
  pct: number;
}

function getCompletionDateIso(
  story: Story,
  stages?: BoardStage[]
): string | null {
  if (!isStageDone(story.status, stages)) return null;
  if (story.completedAt) {
    const d = new Date(story.completedAt);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  if (story.dueDate) return story.dueDate;
  if (story.updatedAt) return story.updatedAt.slice(0, 10);
  return null;
}

function formatAxisDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function TimelineTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: TimelinePoint }>;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const point = payload[0].payload;
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs">
      <p className="font-semibold text-slate-900 mb-1.5">{point.label}</p>
      <div className="flex items-center justify-between gap-5 text-slate-600">
        <span>Completed that day</span>
        <span className="font-mono tabular-nums font-medium text-slate-900">
          {point.completed}
        </span>
      </div>
      <div className="flex items-center justify-between gap-5 text-slate-600 mt-0.5">
        <span>Cumulative done</span>
        <span className="font-mono tabular-nums font-medium text-blue-700">
          {point.cumulative}
        </span>
      </div>
    </div>
  );
}

function WorkloadTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: AssigneeChartRow }>;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const row = payload[0].payload;
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs">
      <p className="font-semibold text-slate-900 mb-1.5">{row.name}</p>
      <div className="flex items-center justify-between gap-5 text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-xs bg-slate-400" />
          To Do
        </span>
        <span className="font-mono tabular-nums text-slate-900">{row.toDo}</span>
      </div>
      <div className="flex items-center justify-between gap-5 text-slate-600 mt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-xs bg-blue-600" />
          In Progress
        </span>
        <span className="font-mono tabular-nums text-slate-900">
          {row.inProgress}
        </span>
      </div>
      <div className="flex items-center justify-between gap-5 text-slate-600 mt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-xs bg-emerald-600" />
          Done
        </span>
        <span className="font-mono tabular-nums text-slate-900">{row.done}</span>
      </div>
      <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-5 font-medium text-slate-900">
        <span>Total</span>
        <span className="font-mono tabular-nums">{row.total}</span>
      </div>
    </div>
  );
}

function PriorityTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: PriorityChartRow }>;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const row = payload[0].payload;
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs">
      <p className="font-semibold text-slate-900 mb-1">{row.label}</p>
      <div className="flex items-center justify-between gap-5 text-slate-600">
        <span>Stories</span>
        <span className="font-mono tabular-nums font-medium text-slate-900">
          {row.value} ({row.pct}%)
        </span>
      </div>
    </div>
  );
}

export default function MetricsView({
  stories,
  stages,
  isLoading,
  onNavigateToBoard,
}: MetricsViewProps) {
  const [rangeDays, setRangeDays] = useState<TimeRangeDays>(14);

  const firstStageName = stages?.[0]?.name ?? 'To Do';

  const summary = useMemo(() => {
    const total = stories.length;
    const toDo = stories.filter((s) => s.status === firstStageName).length;
    const done = stories.filter((s) => isStageDone(s.status, stages)).length;
    const inProgress = stories.filter(
      (s) => s.status !== firstStageName && !isStageDone(s.status, stages)
    ).length;
    const overdue = stories.filter((s) =>
      isDueOverdue(s.dueDate, s.status, stages)
    ).length;
    const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, toDo, inProgress, done, overdue, completionRate };
  }, [stories, stages, firstStageName]);

  const timelineData = useMemo<TimelinePoint[]>(() => {
    const dailyMap = new Map<string, number>();
    const completionDates: string[] = [];

    for (const story of stories) {
      const iso = getCompletionDateIso(story, stages);
      if (!iso) continue;
      dailyMap.set(iso, (dailyMap.get(iso) ?? 0) + 1);
      completionDates.push(iso);
    }

    const todayUtc = new Date();
    todayUtc.setUTCHours(0, 0, 0, 0);

    const startUtc = new Date(todayUtc);
    startUtc.setUTCDate(startUtc.getUTCDate() - (rangeDays - 1));
    const startIso = startUtc.toISOString().slice(0, 10);

    let baseline = 0;
    for (const iso of completionDates) {
      if (iso < startIso) baseline += 1;
    }

    const points: TimelinePoint[] = [];
    let runningTotal = baseline;
    for (let i = 0; i < rangeDays; i++) {
      const d = new Date(startUtc);
      d.setUTCDate(startUtc.getUTCDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const completedOnDay = dailyMap.get(iso) ?? 0;
      runningTotal += completedOnDay;
      points.push({
        isoDate: iso,
        label: formatAxisDate(iso),
        completed: completedOnDay,
        cumulative: runningTotal,
      });
    }
    return points;
  }, [stories, rangeDays, stages]);

  const assigneeData = useMemo<AssigneeChartRow[]>(() => {
    const map = new Map<string, AssigneeChartRow>();
    for (const story of stories) {
      const name = story.assignee?.trim() || 'Unassigned';
      const entry = map.get(name) ?? {
        name,
        toDo: 0,
        inProgress: 0,
        done: 0,
        total: 0,
      };
      entry.total += 1;
      if (isStageDone(story.status, stages)) entry.done += 1;
      else if (story.status === firstStageName) entry.toDo += 1;
      else entry.inProgress += 1;
      map.set(name, entry);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.total - a.total || a.name.localeCompare(b.name)
    );
  }, [stories, stages, firstStageName]);

  const priorityData = useMemo<PriorityChartRow[]>(() => {
    const total = stories.length;
    const specs: Array<{
      key: string;
      match: StoryPriority | null;
      label: string;
      color: string;
    }> = [
      { key: 'high', match: 'High', label: 'High Priority', color: '#DC2626' },
      {
        key: 'medium',
        match: 'Medium',
        label: 'Medium Priority',
        color: '#D97706',
      },
      { key: 'low', match: 'Low', label: 'Low Priority', color: '#475569' },
      { key: 'none', match: null, label: 'No Priority', color: '#CBD5E1' },
    ];

    return specs.map((spec) => {
      const value = stories.filter((s) => s.priority === spec.match).length;
      return {
        key: spec.key,
        label: spec.label,
        value,
        color: spec.color,
        pct: total > 0 ? Math.round((value / total) * 100) : 0,
      };
    });
  }, [stories]);

  const nonZeroPriorities = useMemo(
    () => priorityData.filter((row) => row.value > 0),
    [priorityData]
  );

  const completedInRange = useMemo(
    () => timelineData.reduce((sum, pt) => sum + pt.completed, 0),
    [timelineData]
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6" aria-label="Loading metrics">
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white h-24" />
        <div className="rounded-xl border border-slate-200 bg-white h-[360px]" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white h-[320px]" />
          <div className="rounded-xl border border-slate-200 bg-white h-[320px]" />
        </div>
      </div>
    );
  }

  const workloadChartHeight = Math.max(240, assigneeData.length * 46 + 32);
  const xTickInterval = rangeDays === 14 ? 1 : rangeDays === 30 ? 4 : 13;

  return (
    <div className="flex flex-col gap-6">
      <div className="glass-panel grid grid-cols-2 lg:grid-cols-4 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-300/40 overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigateToBoard('All')}
          className="p-5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Total Stories</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {summary.total}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigateToBoard(
              stages?.find((s) => s.name !== firstStageName && !s.isDone)
                ?.name ?? 'In Progress'
            )
          }
          className="p-5 text-left hover:bg-slate-50 transition-colors cursor-pointer border-l border-slate-200 lg:border-l-0"
        >
          <p className="text-xs font-medium text-slate-500">Active Work</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {summary.inProgress}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigateToBoard(
              stages?.find((s) => s.isDone)?.name ?? 'Done'
            )
          }
          className="p-5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Completion Rate</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {summary.completionRate}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {summary.done}/{summary.total}
            </span>
          </div>
        </button>

        <div className="p-5 text-left border-l border-slate-200 lg:border-l-0">
          <p className="text-xs font-medium text-slate-500">Overdue</p>
          <p
            className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
              summary.overdue > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {summary.overdue}
          </p>
        </div>
      </div>

      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Completed Stories Over Time
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              <span className="font-mono tabular-nums">{completedInRange}</span>{' '}
              completed in the last{' '}
              <span className="font-mono tabular-nums">{rangeDays}</span> days
              <span aria-hidden="true"> · </span>
              Daily bars and cumulative completion line
            </p>
          </div>

          <div
            role="group"
            aria-label="Time window"
            className="inline-flex items-center gap-1 p-1 rounded-md bg-slate-100 self-start shrink-0"
          >
            {([14, 30, 90] as const).map((days) => {
              const active = rangeDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {days}d
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-5 text-xs text-slate-600 mb-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" aria-hidden="true" />
            Daily completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-blue-600 rounded-full" aria-hidden="true" />
            Cumulative completed
          </span>
        </div>

        {summary.done === 0 ? (
          <div className="h-[240px] rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center px-6">
            <p className="text-sm font-medium text-slate-700">
              No completed stories yet
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Move stories into the Done column to start plotting your team&apos;s completion trend over time.
            </p>
            <button
              type="button"
              onClick={() => onNavigateToBoard('All')}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
            >
              <span>Open Board</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="w-full h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={timelineData}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient
                    id="cumulativeFill"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#E2E8F0"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  interval={xTickInterval}
                  tick={{
                    fontSize: 11,
                    fill: '#64748B',
                    fontFamily: 'var(--font-ibm-plex-mono), monospace',
                  }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{
                    fontSize: 11,
                    fill: '#64748B',
                    fontFamily: 'var(--font-ibm-plex-mono), monospace',
                  }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={<TimelineTooltip />}
                  cursor={{ fill: '#F1F5F9', opacity: 0.7 }}
                />
                <Bar
                  dataKey="completed"
                  fill="#CBD5E1"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative"
                  stroke="#2563EB"
                  strokeWidth={2}
                  fill="url(#cumulativeFill)"
                  dot={false}
                  activeDot={{ r: 4, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="glass-panel rounded-2xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Workload by Assignee
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Stories grouped by current workflow stage
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 mb-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" aria-hidden="true" />
              To Do
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
              In Progress
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
              Done
            </span>
          </div>

          {assigneeData.length === 0 ? (
            <div className="flex-1 min-h-[220px] rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex items-center justify-center text-xs text-slate-500">
              Add stories to view assignee distribution.
            </div>
          ) : (
            <div
              className="w-full"
              style={{ height: `${workloadChartHeight}px` }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={assigneeData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  barSize={20}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#E2E8F0"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{
                      fontSize: 11,
                      fill: '#64748B',
                      fontFamily: 'var(--font-ibm-plex-mono), monospace',
                    }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={116}
                    tick={{ fontSize: 12, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<WorkloadTooltip />}
                    cursor={{ fill: '#F8FAFC' }}
                  />
                  <Bar dataKey="toDo" stackId="workload" fill="#94A3B8" />
                  <Bar dataKey="inProgress" stackId="workload" fill="#2563EB" />
                  <Bar
                    dataKey="done"
                    stackId="workload"
                    fill="#16A34A"
                    radius={[0, 3, 3, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-6 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Priority Distribution
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share of stories across priority levels
            </p>
          </div>

          {summary.total === 0 ? (
            <div className="flex-1 min-h-[220px] rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex items-center justify-center text-xs text-slate-500">
              Add stories to view priority breakdown.
            </div>
          ) : (
            <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-8 py-2">
              <div className="relative w-48 h-48 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={nonZeroPriorities}
                      dataKey="value"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                      strokeWidth={0}
                    >
                      {nonZeroPriorities.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<PriorityTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {summary.total}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {summary.total === 1 ? 'story' : 'stories'}
                  </span>
                </div>
              </div>

              <div className="w-full flex-1 flex flex-col gap-3">
                {priorityData.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-4 pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0 text-xs"
                  >
                    <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: row.color }}
                        aria-hidden="true"
                      />
                      <span>{row.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      <strong className="text-slate-900 font-semibold">
                        {row.value}
                      </strong>{' '}
                      · {row.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {assigneeData.length > 0 && (
        <section className="glass-panel rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-300/40">
            <h2 className="text-sm font-semibold text-slate-900">
              Assignee Completion Summary
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left min-w-[540px]">
              <thead>
                <tr className="border-b border-slate-300/40 bg-white/40 h-9 text-xs text-slate-600">
                  <th className="px-6 font-medium">Assignee</th>
                  <th className="px-4 font-medium text-right">To Do</th>
                  <th className="px-4 font-medium text-right">In Progress</th>
                  <th className="px-4 font-medium text-right">Done</th>
                  <th className="px-4 font-medium text-right">Total</th>
                  <th className="px-6 font-medium text-right">Completion</th>
                </tr>
              </thead>
              <tbody>
                {assigneeData.map((row) => {
                  const pct =
                    row.total > 0 ? Math.round((row.done / row.total) * 100) : 0;
                  return (
                    <tr
                      key={row.name}
                      className="border-b border-slate-100 last:border-b-0 h-11 text-sm"
                    >
                      <td className="px-6 font-medium text-slate-800 truncate max-w-[200px]">
                        {row.name}
                      </td>
                      <td className="px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                        {row.toDo}
                      </td>
                      <td className="px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                        {row.inProgress}
                      </td>
                      <td className="px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                        {row.done}
                      </td>
                      <td className="px-4 text-right font-mono text-xs tabular-nums font-semibold text-slate-900">
                        {row.total}
                      </td>
                      <td className="px-6 text-right font-mono text-xs tabular-nums text-slate-600">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
