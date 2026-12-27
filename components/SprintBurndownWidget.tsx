'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Area,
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
import { ChevronDown, TrendingDown } from 'lucide-react';
import type { BoardStage, Story } from '@/src/lib/types.ts';
import { getTodayIso, isStageDone } from '@/src/lib/format.ts';
import {
  ALL_SPRINTS_SCOPE,
  resolveDefaultActiveSprint,
} from './TeamWorkloadWidget.tsx';

interface SprintBurndownWidgetProps {
  stories: Story[];
  stages?: BoardStage[];
  knownSprints: string[];
  activeSprintFilter?: string | null;
  preferredSprint?: string | null;
  isLoading?: boolean;
  defaultExpanded?: boolean;
  standalone?: boolean;
}

interface BurndownPoint {
  isoDate: string;
  label: string;
  ideal: number;
  remaining: number | null;
  completedOnDay: number;
  isToday: boolean;
  isFuture: boolean;
}

function parseIsoUtc(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

function addDaysUtc(isoDate: string, days: number): string {
  const date = parseIsoUtc(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function diffDaysUtc(startIso: string, endIso: string): number {
  const ms = parseIsoUtc(endIso).getTime() - parseIsoUtc(startIso).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function formatAxisDay(isoDate: string): string {
  const parsed = parseIsoUtc(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function toDateOnlyIso(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function getStoryCompletionIso(
  story: Story,
  stages?: BoardStage[]
): string | null {
  if (!isStageDone(story.status, stages)) return null;
  return (
    toDateOnlyIso(story.completedAt) ??
    toDateOnlyIso(story.dueDate) ??
    toDateOnlyIso(story.updatedAt)
  );
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function BurndownTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: BurndownPoint }>;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const pt = payload[0].payload;
  const paceDelta =
    pt.remaining !== null ? roundOneDecimal(pt.remaining - pt.ideal) : null;

  return (
    <div className="glass-modal rounded-2xl px-3.5 py-2.5 text-xs">
      <div className="flex items-center justify-between gap-4 mb-1.5">
        <span className="font-semibold text-stone-900">{pt.label}</span>
        {pt.isToday && (
          <span className="text-[11px] font-medium text-stone-900">Today</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-5 text-stone-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-0.5 bg-stone-500 rounded-full" />
          Ideal remaining
        </span>
        <span className="font-mono tabular-nums text-stone-900">
          {pt.ideal} pts
        </span>
      </div>

      {pt.remaining !== null && (
        <div className="flex items-center justify-between gap-5 text-stone-600 mt-0.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-stone-900 rounded-full" />
            Actual remaining
          </span>
          <span className="font-mono tabular-nums font-semibold text-stone-900">
            {pt.remaining} pts
          </span>
        </div>
      )}

      {pt.completedOnDay > 0 && (
        <div className="flex items-center justify-between gap-5 text-stone-600 mt-0.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-emerald-600" />
            Completed
          </span>
          <span className="font-mono tabular-nums text-emerald-700">
            -{pt.completedOnDay} pts
          </span>
        </div>
      )}

      {paceDelta !== null && (
        <div className="mt-1.5 pt-1.5 border-t border-stone-900/10 flex items-center justify-between gap-5 text-[11px]">
          <span className="text-stone-500">vs. ideal</span>
          <span
            className={`font-mono tabular-nums font-medium ${
              paceDelta <= 0 ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {paceDelta === 0
              ? 'On pace'
              : paceDelta < 0
                ? `${Math.abs(paceDelta)} pts ahead`
                : `${paceDelta} pts behind`}
          </span>
        </div>
      )}
    </div>
  );
}

export default function SprintBurndownWidget({
  stories,
  stages,
  knownSprints,
  activeSprintFilter = null,
  preferredSprint = null,
  isLoading = false,
  defaultExpanded = true,
  standalone = false,
}: SprintBurndownWidgetProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [manualSprint, setManualSprint] = useState<string | null>(null);
  const isExpanded = standalone || expanded;

  const syncedFromFilter = Boolean(activeSprintFilter);

  const availableSprints = useMemo(() => {
    const set = new Set<string>();
    for (const sprintName of knownSprints) {
      if (sprintName.trim()) set.add(sprintName.trim());
    }
    for (const story of stories) {
      const s = story.sprint?.trim();
      if (s) set.add(s);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [stories, knownSprints]);

  const effectiveSprint = useMemo(() => {
    if (activeSprintFilter) return activeSprintFilter;
    if (
      manualSprint &&
      (manualSprint === ALL_SPRINTS_SCOPE ||
        availableSprints.includes(manualSprint))
    ) {
      return manualSprint;
    }
    if (preferredSprint && availableSprints.includes(preferredSprint)) {
      return preferredSprint;
    }
    return resolveDefaultActiveSprint(stories, availableSprints);
  }, [activeSprintFilter, manualSprint, preferredSprint, availableSprints, stories]);

  const sprintStories = useMemo(() => {
    if (effectiveSprint === ALL_SPRINTS_SCOPE) return stories;
    return stories.filter(
      (story) => (story.sprint?.trim() || '') === effectiveSprint
    );
  }, [stories, effectiveSprint]);

  const model = useMemo(() => {
    const todayIso = getTodayIso();
    const totalPoints = sprintStories.reduce(
      (sum, story) =>
        sum + (typeof story.storyPoints === 'number' && story.storyPoints > 0 ? story.storyPoints : 0),
      0
    );

    const completionByDay = new Map<string, number>();
    const dueDates: string[] = [];
    const activityDates: string[] = [];
    let completedPoints = 0;

    for (const story of sprintStories) {
      const pts =
        typeof story.storyPoints === 'number' && story.storyPoints > 0
          ? story.storyPoints
          : 0;
      const dueIso = toDateOnlyIso(story.dueDate);
      if (dueIso) {
        dueDates.push(dueIso);
        activityDates.push(dueIso);
      }

      const completionIso = getStoryCompletionIso(story, stages);
      if (completionIso) {
        completedPoints += pts;
        activityDates.push(completionIso);
        completionByDay.set(
          completionIso,
          (completionByDay.get(completionIso) ?? 0) + pts
        );
      }

      const createdIso = toDateOnlyIso(story.createdAt);
      if (createdIso) {
        activityDates.push(createdIso);
      }
    }

    const remainingPoints = Math.max(0, totalPoints - completedPoints);

    // Derive a clean sprint timeline anchored on real due/completion dates
    const sortedDue = [...dueDates].sort();
    const sortedActivity = [...activityDates].sort();

    let endIso =
      sortedDue.length > 0
        ? sortedDue[sortedDue.length - 1]
        : addDaysUtc(todayIso, 6);

    if (endIso < todayIso) {
      endIso = todayIso;
    }

    let startIso =
      sortedActivity.length > 0 ? sortedActivity[0] : addDaysUtc(endIso, -13);

    // Keep sprint window readable (between 10 and 42 days)
    const rawSpan = diffDaysUtc(startIso, endIso);
    if (rawSpan < 9) {
      startIso = addDaysUtc(endIso, -13);
    } else if (rawSpan > 41) {
      startIso = addDaysUtc(endIso, -41);
    }

    // Ensure any completed story date is visible inside the chart range
    const earliestCompletion = Array.from(completionByDay.keys()).sort()[0];
    if (earliestCompletion && earliestCompletion < startIso) {
      const adjustedSpan = diffDaysUtc(earliestCompletion, endIso);
      startIso =
        adjustedSpan <= 41
          ? addDaysUtc(earliestCompletion, -1)
          : addDaysUtc(endIso, -41);
    }

    // Count points completed before the visible start date as already burned down
    let burnedBeforeStart = 0;
    for (const [iso, pts] of completionByDay.entries()) {
      if (iso < startIso) {
        burnedBeforeStart += pts;
      }
    }

    const totalDays = Math.max(1, diffDaysUtc(startIso, endIso));
    const points: BurndownPoint[] = [];
    let runningCompleted = burnedBeforeStart;
    let todayPoint: BurndownPoint | null = null;

    for (let i = 0; i <= totalDays; i++) {
      const iso = addDaysUtc(startIso, i);
      const completedOnDay = completionByDay.get(iso) ?? 0;
      const isFuture = iso > todayIso;
      const isToday = iso === todayIso;

      if (!isFuture) {
        runningCompleted += completedOnDay;
      }

      const ideal = roundOneDecimal(
        Math.max(0, totalPoints * (1 - i / totalDays))
      );
      const remaining = isFuture
        ? null
        : Math.max(0, totalPoints - runningCompleted);

      const point: BurndownPoint = {
        isoDate: iso,
        label: formatAxisDay(iso),
        ideal,
        remaining,
        completedOnDay: isFuture ? 0 : completedOnDay,
        isToday,
        isFuture,
      };

      if (isToday) {
        todayPoint = point;
      }

      points.push(point);
    }

    const idealNow =
      todayPoint?.ideal ??
      (todayIso < startIso ? totalPoints : 0);
    const paceDelta = roundOneDecimal(remainingPoints - idealNow);

    return {
      totalPoints,
      completedPoints,
      remainingPoints,
      startLabel: formatAxisDay(startIso),
      endLabel: formatAxisDay(endIso),
      todayLabel: todayPoint?.label ?? null,
      paceDelta,
      points,
    };
  }, [sprintStories, stages]);

  const activeSprintLabel =
    effectiveSprint === ALL_SPRINTS_SCOPE ? 'All Sprints' : effectiveSprint;

  if (isLoading) {
    return (
      <div
        aria-label="Loading sprint burndown chart"
        className={`${standalone ? 'h-[440px]' : 'mb-5 h-[290px]'} glass-panel rounded-2xl p-4 animate-pulse`}
      />
    );
  }

  const paceLabel =
    model.totalPoints === 0
      ? null
      : model.remainingPoints === 0
        ? 'Complete'
        : Math.abs(model.paceDelta) < 0.5
          ? 'On pace'
          : model.paceDelta < 0
            ? `${Math.abs(model.paceDelta)} pts ahead`
            : `${model.paceDelta} pts behind`;

  const paceTextClass =
    model.remainingPoints === 0 || model.paceDelta < -0.5
      ? 'text-emerald-700'
      : Math.abs(model.paceDelta) < 0.5
        ? 'text-slate-600'
        : 'text-amber-700';

  const xTickInterval = Math.max(
    0,
    Math.ceil(model.points.length / 8) - 1
  );

  return (
    <div className={standalone ? 'flex flex-col gap-6' : ''}>
      {standalone && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="glass-panel rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-stone-600">Total Scope</p>
            <p className="mt-1.5 text-2xl font-bold text-stone-900 font-mono tabular-nums">
              {model.totalPoints} pts
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-stone-600">Completed</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
              {model.completedPoints} pts
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-stone-600">Remaining</p>
            <p className="mt-1.5 text-2xl font-bold text-stone-900 font-mono tabular-nums">
              {model.remainingPoints} pts
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-stone-600">Sprint Pace</p>
            <p className={`mt-1.5 text-lg font-bold ${paceTextClass}`}>
              {paceLabel ?? 'No estimates'}
            </p>
          </div>
        </div>
      )}

      <section
        aria-label="Sprint burndown chart"
        className={`${standalone ? '' : 'mb-5 '}glass-panel rounded-2xl overflow-hidden`}
      >
      <div className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 min-w-0">
            <TrendingDown
              className="w-4 h-4 text-stone-600 shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-stone-900 whitespace-nowrap">
              Sprint Burndown
            </h2>
          </div>

          <span aria-hidden="true" className="text-stone-400 text-xs">
            ·
          </span>

          {syncedFromFilter ? (
            <span className="text-xs font-semibold text-stone-900 whitespace-nowrap">
              {activeSprintLabel}
            </span>
          ) : (
            <select
              aria-label="Select sprint for burndown chart"
              value={effectiveSprint}
              onChange={(e) => setManualSprint(e.target.value)}
              className="glass-input text-xs font-medium text-stone-900 rounded-full px-3 py-1 cursor-pointer"
            >
              {availableSprints.map((sprintName) => (
                <option key={sprintName} value={sprintName}>
                  {sprintName}
                </option>
              ))}
              <option value={ALL_SPRINTS_SCOPE}>All Sprints</option>
            </select>
          )}

          {model.totalPoints > 0 && (
            <span className="hidden md:inline text-xs font-mono tabular-nums text-stone-500 whitespace-nowrap">
              {model.startLabel} – {model.endLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 ml-auto">
          <div className="flex items-center gap-2 text-xs text-stone-600 whitespace-nowrap">
            <span className="font-mono tabular-nums font-semibold text-stone-900">
              {model.remainingPoints} pts left
            </span>
            <span aria-hidden="true" className="text-stone-400">
              ·
            </span>
            <span className="font-mono tabular-nums text-stone-600">
              {model.completedPoints}/{model.totalPoints} done
            </span>
            {paceLabel && (
              <span className={`hidden sm:inline font-medium ${paceTextClass}`}>
                <span aria-hidden="true" className="mr-2 text-stone-400 font-normal">
                  ·
                </span>
                {paceLabel}
              </span>
            )}
          </div>

          {!standalone && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={isExpanded}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>{isExpanded ? 'Hide' : 'Show'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  isExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-stone-900/10"
          >
            {model.totalPoints === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-stone-600">
                No estimated story points in {activeSprintLabel} yet. Add story
                points to stories in this sprint to track burndown against the
                ideal guideline.
              </div>
            ) : (
              <div className="px-4 sm:px-5 pt-4 pb-5">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-stone-700 mb-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-3 h-0.5 bg-stone-900 rounded-full"
                      aria-hidden="true"
                    />
                    Actual remaining
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-3.5 border-t border-dashed border-stone-500"
                      aria-hidden="true"
                    />
                    Ideal guideline
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs bg-emerald-600/75"
                      aria-hidden="true"
                    />
                    Points completed daily
                  </span>
                </div>

                <div className={standalone ? 'w-full h-[340px]' : 'w-full h-[220px]'}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={model.points}
                      margin={{ top: 14, right: 12, left: -18, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="burndownAreaFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#1c1917"
                            stopOpacity={0.18}
                          />
                          <stop
                            offset="95%"
                            stopColor="#1c1917"
                            stopOpacity={0.01}
                          />
                        </linearGradient>
                      </defs>

                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(68, 56, 46, 0.16)"
                        vertical={false}
                      />

                      <XAxis
                        dataKey="label"
                        interval={xTickInterval}
                        tick={{
                          fontSize: 11,
                          fill: '#57534e',
                          fontFamily: 'var(--font-ibm-plex-mono), monospace',
                        }}
                        axisLine={{ stroke: 'rgba(68, 56, 46, 0.2)' }}
                        tickLine={false}
                      />

                      <YAxis
                        allowDecimals={false}
                        domain={[0, model.totalPoints]}
                        tick={{
                          fontSize: 11,
                          fill: '#57534e',
                          fontFamily: 'var(--font-ibm-plex-mono), monospace',
                        }}
                        axisLine={false}
                        tickLine={false}
                      />

                      <Tooltip
                        content={<BurndownTooltip />}
                        cursor={{ fill: 'rgba(28, 25, 23, 0.06)' }}
                      />

                      {model.todayLabel && (
                        <ReferenceLine
                          x={model.todayLabel}
                          stroke="#57534e"
                          strokeDasharray="3 3"
                          label={{
                            value: 'Today',
                            position: 'top',
                            fill: '#44403c',
                            fontSize: 10,
                          }}
                        />
                      )}

                      <Bar
                        dataKey="completedOnDay"
                        fill="rgba(5, 150, 105, 0.65)"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={18}
                      />

                      <Line
                        type="linear"
                        dataKey="ideal"
                        stroke="#78716c"
                        strokeWidth={1.5}
                        strokeDasharray="5 5"
                        dot={false}
                        activeDot={{
                          r: 3,
                          fill: '#57534e',
                          stroke: '#ffffff',
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive={false}
                      />

                      <Area
                        type="stepAfter"
                        dataKey="remaining"
                        stroke="#1c1917"
                        strokeWidth={2.25}
                        fill="url(#burndownAreaFill)"
                        connectNulls={false}
                        dot={false}
                        activeDot={{
                          r: 4,
                          fill: '#1c1917',
                          stroke: '#ffffff',
                          strokeWidth: 2,
                        }}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
    </div>
  );
}
