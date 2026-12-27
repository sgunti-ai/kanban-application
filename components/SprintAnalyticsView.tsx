'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, BarChart3, TrendingDown } from 'lucide-react';
import type { BoardStage, Story } from '@/src/lib/types.ts';
import { isStageDone } from '@/src/lib/format.ts';
import SprintBurndownWidget from './SprintBurndownWidget.tsx';

export type AnalyticsTab = 'velocity' | 'burndown';
type UnitMode = 'points' | 'stories';

interface SprintAnalyticsViewProps {
  stories: Story[];
  stages: BoardStage[];
  knownSprints: string[];
  activeSprint: string | null;
  activeSprintFilter?: string | null;
  initialTab?: AnalyticsTab;
  isLoading?: boolean;
  onSelectSprintOnBoard: (sprintName: string) => void;
}

interface SprintMetric {
  name: string;
  isActive: boolean;
  committedPts: number;
  completedPts: number;
  remainingPts: number;
  totalStories: number;
  completedStories: number;
  remainingStories: number;
  unestimatedCount: number;
  completionRatePct: number;
  storyCompletionPct: number;
  rollingVelocityPts: number;
  rollingVelocityStories: number;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function VelocityTooltip({
  active,
  payload,
  unit,
}: {
  active?: boolean;
  payload?: Array<{ payload?: SprintMetric }>;
  unit: UnitMode;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const row = payload[0].payload;
  const committed = unit === 'points' ? row.committedPts : row.totalStories;
  const completed = unit === 'points' ? row.completedPts : row.completedStories;
  const rolling =
    unit === 'points' ? row.rollingVelocityPts : row.rollingVelocityStories;
  const rate =
    unit === 'points' ? row.completionRatePct : row.storyCompletionPct;
  const suffix = unit === 'points' ? 'pts' : 'stories';

  return (
    <div className="glass-modal rounded-2xl px-3.5 py-2.5 text-xs min-w-[210px]">
      <div className="flex items-center justify-between gap-4 mb-1.5">
        <span className="font-semibold text-stone-900">{row.name}</span>
        {row.isActive && (
          <span className="text-[11px] font-medium text-stone-600">Active</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-5 text-stone-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-stone-400/70" />
          Committed
        </span>
        <span className="font-mono tabular-nums text-stone-900">
          {committed} {suffix}
        </span>
      </div>

      <div className="flex items-center justify-between gap-5 text-stone-600 mt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-stone-900" />
          Completed
        </span>
        <span className="font-mono tabular-nums font-semibold text-stone-900">
          {completed} {suffix}
        </span>
      </div>

      <div className="flex items-center justify-between gap-5 text-stone-600 mt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-0.5 bg-emerald-700 rounded-full" />
          Rolling avg
        </span>
        <span className="font-mono tabular-nums text-emerald-700 font-medium">
          {rolling} {suffix}
        </span>
      </div>

      <div className="mt-1.5 pt-1.5 border-t border-stone-900/10 flex items-center justify-between gap-5 text-[11px]">
        <span className="text-stone-500">Completion rate</span>
        <span className="font-mono tabular-nums font-semibold text-stone-900">
          {rate}%
        </span>
      </div>
    </div>
  );
}

function CompletionTooltip({
  active,
  payload,
  unit,
}: {
  active?: boolean;
  payload?: Array<{ payload?: SprintMetric }>;
  unit: UnitMode;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const row = payload[0].payload;
  const rate =
    unit === 'points' ? row.completionRatePct : row.storyCompletionPct;
  return (
    <div className="glass-modal rounded-2xl px-3.5 py-2.5 text-xs">
      <div className="font-semibold text-stone-900 mb-1">{row.name}</div>
      <div className="flex items-center justify-between gap-5 text-stone-600">
        <span>Completion rate</span>
        <span className="font-mono tabular-nums font-semibold text-stone-900">
          {rate}%
        </span>
      </div>
    </div>
  );
}

export default function SprintAnalyticsView({
  stories,
  stages,
  knownSprints,
  activeSprint,
  activeSprintFilter = null,
  initialTab = 'velocity',
  isLoading = false,
  onSelectSprintOnBoard,
}: SprintAnalyticsViewProps) {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>(initialTab);
  const [unit, setUnit] = useState<UnitMode>('points');
  const [includeActive, setIncludeActive] = useState(true);

  const allSprintData = useMemo<SprintMetric[]>(() => {
    const map = new Map<
      string,
      {
        committedPts: number;
        completedPts: number;
        totalStories: number;
        completedStories: number;
        unestimatedCount: number;
      }
    >();

    for (const story of stories) {
      const sp = story.sprint?.trim();
      if (!sp) continue;

      const entry = map.get(sp) ?? {
        committedPts: 0,
        completedPts: 0,
        totalStories: 0,
        completedStories: 0,
        unestimatedCount: 0,
      };

      const pts =
        typeof story.storyPoints === 'number' && story.storyPoints > 0
          ? story.storyPoints
          : 0;
      const done = isStageDone(story.status, stages);

      entry.totalStories += 1;
      entry.committedPts += pts;
      if (story.storyPoints == null) {
        entry.unestimatedCount += 1;
      }
      if (done) {
        entry.completedStories += 1;
        entry.completedPts += pts;
      }
      map.set(sp, entry);
    }

    const names = Array.from(map.keys()).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );

    return names.map((name, idx) => {
      const entry = map.get(name)!;
      const slice = names.slice(0, idx + 1);
      const cumulativePts = slice.reduce(
        (sum, n) => sum + map.get(n)!.completedPts,
        0
      );
      const cumulativeStories = slice.reduce(
        (sum, n) => sum + map.get(n)!.completedStories,
        0
      );
      const completionRatePct =
        entry.committedPts > 0
          ? Math.round((entry.completedPts / entry.committedPts) * 100)
          : 0;
      const storyCompletionPct =
        entry.totalStories > 0
          ? Math.round((entry.completedStories / entry.totalStories) * 100)
          : 0;

      return {
        name,
        isActive: activeSprint === name,
        committedPts: entry.committedPts,
        completedPts: entry.completedPts,
        remainingPts: Math.max(0, entry.committedPts - entry.completedPts),
        totalStories: entry.totalStories,
        completedStories: entry.completedStories,
        remainingStories: Math.max(
          0,
          entry.totalStories - entry.completedStories
        ),
        unestimatedCount: entry.unestimatedCount,
        completionRatePct,
        storyCompletionPct,
        rollingVelocityPts: roundOneDecimal(cumulativePts / (idx + 1)),
        rollingVelocityStories: roundOneDecimal(cumulativeStories / (idx + 1)),
      };
    });
  }, [stories, stages, activeSprint]);

  const hasMultipleSprints = allSprintData.length > 1;
  const hasActiveInData = allSprintData.some((d) => d.isActive);

  const displayedData = useMemo(() => {
    const filtered =
      includeActive || !hasMultipleSprints
        ? allSprintData
        : allSprintData.filter((d) => !d.isActive);
    return filtered.map((d, idx) => {
      const slice = filtered.slice(0, idx + 1);
      const cumPts = slice.reduce((sum, item) => sum + item.completedPts, 0);
      const cumStories = slice.reduce(
        (sum, item) => sum + item.completedStories,
        0
      );
      return {
        ...d,
        rollingVelocityPts: roundOneDecimal(cumPts / (idx + 1)),
        rollingVelocityStories: roundOneDecimal(cumStories / (idx + 1)),
      };
    });
  }, [allSprintData, includeActive, hasMultipleSprints]);

  const summary = useMemo(() => {
    const count = displayedData.length;
    const totalCompletedPts = displayedData.reduce(
      (s, d) => s + d.completedPts,
      0
    );
    const totalCommittedPts = displayedData.reduce(
      (s, d) => s + d.committedPts,
      0
    );
    const totalCompletedStories = displayedData.reduce(
      (s, d) => s + d.completedStories,
      0
    );
    const totalStories = displayedData.reduce((s, d) => s + d.totalStories, 0);

    const avgVelocityPts =
      count > 0 ? roundOneDecimal(totalCompletedPts / count) : 0;
    const avgVelocityStories =
      count > 0 ? roundOneDecimal(totalCompletedStories / count) : 0;
    const completionPctPts =
      totalCommittedPts > 0
        ? Math.round((totalCompletedPts / totalCommittedPts) * 100)
        : 0;
    const completionPctStories =
      totalStories > 0
        ? Math.round((totalCompletedStories / totalStories) * 100)
        : 0;

    const peakPts = displayedData.reduce(
      (best, cur) => (cur.completedPts > best.completedPts ? cur : best),
      displayedData[0] ?? null
    );
    const peakStories = displayedData.reduce(
      (best, cur) =>
        cur.completedStories > best.completedStories ? cur : best,
      displayedData[0] ?? null
    );

    return {
      count,
      totalCompletedPts,
      totalCommittedPts,
      totalCompletedStories,
      totalStories,
      avgVelocityPts,
      avgVelocityStories,
      completionPctPts,
      completionPctStories,
      peakPts,
      peakStories,
    };
  }, [displayedData]);

  const committedKey = unit === 'points' ? 'committedPts' : 'totalStories';
  const completedKey = unit === 'points' ? 'completedPts' : 'completedStories';
  const rollingKey =
    unit === 'points' ? 'rollingVelocityPts' : 'rollingVelocityStories';
  const rateKey =
    unit === 'points' ? 'completionRatePct' : 'storyCompletionPct';
  const avgVelocity =
    unit === 'points' ? summary.avgVelocityPts : summary.avgVelocityStories;
  const totalCompleted =
    unit === 'points' ? summary.totalCompletedPts : summary.totalCompletedStories;
  const totalCommitted =
    unit === 'points' ? summary.totalCommittedPts : summary.totalStories;
  const completionPct =
    unit === 'points' ? summary.completionPctPts : summary.completionPctStories;
  const peakSprint = unit === 'points' ? summary.peakPts : summary.peakStories;
  const peakValue = peakSprint
    ? unit === 'points'
      ? peakSprint.completedPts
      : peakSprint.completedStories
    : 0;
  const unitSuffix = unit === 'points' ? 'pts' : 'stories';

  return (
    <div className="flex flex-col gap-5">
      {/* Sub-navigation tabs inside Sprint Analytics */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Sprint analytics views"
          className="spatial-dark-pill inline-flex items-center rounded-full p-1"
        >
          {(
            [
              { id: 'velocity', label: 'Velocity & Throughput', icon: BarChart3 },
              {
                id: 'burndown',
                label: 'Sprint Burndown Chart',
                icon: TrendingDown,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'text-white'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="analytics-subtab-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-stone-950 shadow-sm"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10" aria-hidden="true" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'velocity' && (
          <div className="flex flex-wrap items-center gap-3">
            {hasActiveInData && hasMultipleSprints && activeSprint && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeActive}
                  onChange={(e) => setIncludeActive(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-stone-400 text-stone-900 focus:ring-stone-900/30 cursor-pointer"
                />
                <span>Include {activeSprint}</span>
              </label>
            )}

            <div className="spatial-dark-pill inline-flex items-center rounded-full p-0.5">
              {(['points', 'stories'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setUnit(mode)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-all capitalize cursor-pointer ${
                    unit === mode
                      ? 'bg-stone-950 text-white shadow-xs'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tab 1: Sprint Burndown Chart */}
      {activeTab === 'burndown' && (
        <div role="tabpanel" aria-label="Sprint Burndown Chart">
          <SprintBurndownWidget
            stories={stories}
            stages={stages}
            knownSprints={knownSprints}
            activeSprintFilter={activeSprintFilter}
            preferredSprint={activeSprint}
            isLoading={isLoading}
            standalone
          />
        </div>
      )}

      {/* Tab 2: Velocity & Completed Story Points */}
      {activeTab === 'velocity' && (
        <div
          role="tabpanel"
          aria-label="Velocity and Throughput"
          className="flex flex-col gap-5"
        >
          {isLoading ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="glass-panel rounded-2xl p-5 h-24 animate-pulse"
                />
              ))}
            </div>
          ) : displayedData.length === 0 ? (
            <div className="glass-panel rounded-3xl px-6 py-14 text-center">
              <p className="text-sm font-semibold text-stone-900">
                No sprint data yet
              </p>
              <p className="text-xs text-stone-600 mt-1 max-w-sm mx-auto">
                Assign stories to a sprint and add story points to track velocity
                and completion rates across sprints.
              </p>
            </div>
          ) : (
            <>
              {/* 4-Card KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="glass-panel rounded-2xl p-4 sm:p-5">
                  <p className="text-xs font-medium text-stone-600">
                    Average Velocity
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-stone-900 font-mono tabular-nums">
                    {avgVelocity} {unitSuffix}
                  </p>
                  <p className="mt-1 text-[11px] text-stone-500">
                    across {summary.count}{' '}
                    {summary.count === 1 ? 'sprint' : 'sprints'}
                  </p>
                </div>

                <div className="glass-panel rounded-2xl p-4 sm:p-5">
                  <p className="text-xs font-medium text-stone-600">
                    Total Completed
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-stone-900 font-mono tabular-nums">
                    {totalCompleted} {unitSuffix}
                  </p>
                  <p className="mt-1 text-[11px] text-stone-500 font-mono tabular-nums">
                    of {totalCommitted} committed
                  </p>
                </div>

                <div className="glass-panel rounded-2xl p-4 sm:p-5">
                  <p className="text-xs font-medium text-stone-600">
                    Completion Rate
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
                    {completionPct}%
                  </p>
                  <p className="mt-1 text-[11px] text-stone-500">
                    commitment delivered
                  </p>
                </div>

                <div className="glass-panel rounded-2xl p-4 sm:p-5">
                  <p className="text-xs font-medium text-stone-600">
                    Peak Sprint
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-stone-900 font-mono tabular-nums">
                    {peakValue} {unitSuffix}
                  </p>
                  <p className="mt-1 text-[11px] text-stone-500 truncate">
                    {peakSprint?.name ?? '—'}
                  </p>
                </div>
              </div>

              {/* Charts Grid */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <section
                  aria-label="Velocity chart"
                  className="xl:col-span-8 glass-panel rounded-3xl p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-sm font-semibold text-stone-900">
                        Committed vs. Completed Velocity
                      </h2>
                      <p className="text-xs text-stone-600 mt-0.5">
                        {unit === 'points'
                          ? 'Story points delivered per sprint with rolling average'
                          : 'Story count delivered per sprint with rolling average'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-600">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-stone-400/60" />
                        Committed
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-stone-900" />
                        Completed
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-emerald-700 rounded-full" />
                        Rolling avg
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-[290px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={displayedData}
                        margin={{ top: 12, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="rgba(68, 56, 46, 0.14)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          tick={{
                            fontSize: 11,
                            fill: '#57534e',
                            fontFamily: 'var(--font-ibm-plex-mono), monospace',
                          }}
                          axisLine={{ stroke: 'rgba(68, 56, 46, 0.18)' }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{
                            fontSize: 11,
                            fill: '#57534e',
                            fontFamily: 'var(--font-ibm-plex-mono), monospace',
                          }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          content={<VelocityTooltip unit={unit} />}
                          cursor={{ fill: 'rgba(28, 25, 23, 0.05)' }}
                        />
                        {avgVelocity > 0 && (
                          <ReferenceLine
                            y={avgVelocity}
                            stroke="#57534e"
                            strokeDasharray="4 4"
                            label={{
                              value: `Avg ${avgVelocity}`,
                              position: 'right',
                              fill: '#57534e',
                              fontSize: 10,
                            }}
                          />
                        )}
                        <Bar
                          dataKey={committedKey}
                          fill="rgba(120, 113, 108, 0.42)"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={36}
                        />
                        <Bar
                          dataKey={completedKey}
                          fill="#1c1917"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={36}
                        />
                        <Line
                          type="monotone"
                          dataKey={rollingKey}
                          stroke="#047857"
                          strokeWidth={2.25}
                          dot={{ r: 3.5, fill: '#047857', stroke: '#ffffff', strokeWidth: 1.5 }}
                          isAnimationActive={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section
                  aria-label="Completion rate chart"
                  className="xl:col-span-4 glass-panel rounded-3xl p-5"
                >
                  <div className="mb-4">
                    <h2 className="text-sm font-semibold text-stone-900">
                      Completion Rate Trend
                    </h2>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Percentage of sprint commitment finished
                    </p>
                  </div>

                  <div className="w-full h-[290px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={displayedData}
                        margin={{ top: 12, right: 12, left: -18, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="completionAreaFill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#047857"
                              stopOpacity={0.22}
                            />
                            <stop
                              offset="95%"
                              stopColor="#047857"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="rgba(68, 56, 46, 0.14)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          tick={{
                            fontSize: 11,
                            fill: '#57534e',
                            fontFamily: 'var(--font-ibm-plex-mono), monospace',
                          }}
                          axisLine={{ stroke: 'rgba(68, 56, 46, 0.18)' }}
                          tickLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tickFormatter={(v) => `${v}%`}
                          tick={{
                            fontSize: 11,
                            fill: '#57534e',
                            fontFamily: 'var(--font-ibm-plex-mono), monospace',
                          }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip content={<CompletionTooltip unit={unit} />} />
                        <Area
                          type="monotone"
                          dataKey={rateKey}
                          stroke="#047857"
                          strokeWidth={2}
                          fill="url(#completionAreaFill)"
                          dot={{ r: 3.5, fill: '#047857', stroke: '#ffffff', strokeWidth: 1.5 }}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Sprint-by-Sprint Breakdown Table */}
              <section
                aria-label="Sprint breakdown"
                className="glass-panel rounded-3xl overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-stone-900/10 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900">
                      Sprint-by-Sprint Breakdown
                    </h2>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Select any sprint to inspect its stories on the board
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-900/10 text-stone-500">
                        <th className="py-2.5 px-5 font-medium">Sprint</th>
                        <th className="py-2.5 px-4 font-medium text-right">
                          Stories
                        </th>
                        <th className="py-2.5 px-4 font-medium text-right">
                          Committed
                        </th>
                        <th className="py-2.5 px-4 font-medium text-right">
                          Completed
                        </th>
                        <th className="py-2.5 px-4 font-medium text-right">
                          Remaining
                        </th>
                        <th className="py-2.5 px-4 font-medium text-right">
                          Rate
                        </th>
                        <th className="py-2.5 px-5 font-medium text-right">
                          Board
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-900/8">
                      {displayedData.map((row) => (
                        <tr
                          key={row.name}
                          onClick={() => onSelectSprintOnBoard(row.name)}
                          className="hover:bg-white/45 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-5 font-semibold text-stone-900 whitespace-nowrap">
                            {row.name}
                            {row.isActive && (
                              <span className="ml-2 font-normal text-[11px] text-stone-500">
                                · Active
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-700">
                            {row.completedStories}/{row.totalStories}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-700">
                            {row.committedPts} pts
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-stone-900">
                            {row.completedPts} pts
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-600">
                            {row.remainingPts} pts
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {row.completionRatePct}%
                          </td>
                          <td className="py-3 px-5 text-right">
                            <span className="inline-flex items-center gap-1 text-stone-700 hover:text-stone-950 font-medium">
                              Open
                              <ArrowRight
                                className="w-3 h-3"
                                aria-hidden="true"
                              />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
