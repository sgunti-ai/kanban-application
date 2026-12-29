'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Gauge,
  RotateCcw,
  SlidersHorizontal,
  UserX,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BoardStage, Story } from '@/src/lib/types.ts';
import { getInitials, isStageDone } from '@/src/lib/format.ts';
import {
  ALL_SPRINTS_SCOPE,
  UNASSIGNED_ASSIGNEE_KEY,
  resolveDefaultActiveSprint,
} from './TeamWorkloadWidget.tsx';

type ChartView = 'allocation' | 'utilization';

interface TeamCapacityViewProps {
  workspaceId: number | null;
  stories: Story[];
  stages: BoardStage[];
  knownSprints: string[];
  knownAssignees: string[];
  activeSprint: string | null;
  isLoading?: boolean;
  onSelectStory: (story: Story) => void;
  onViewMemberOnBoard: (assigneeKey: string, sprintName: string | null) => void;
}

interface CapacityMemberRow {
  key: string;
  name: string;
  shortName: string;
  isUnassigned: boolean;
  targetPts: number;
  hasCustomTarget: boolean;
  donePts: number;
  activePts: number;
  todoPts: number;
  totalPts: number;
  utilizationPct: number;
  deltaPts: number; // positive = headroom, negative = overloaded
  storyCount: number;
  unestimatedCount: number;
  status: 'over' | 'near' | 'balanced' | 'available' | 'unassigned';
  stories: Story[];
}

interface StoredCapacityConfig {
  defaultTarget: number;
  overrides: Record<string, number>;
}

const DEFAULT_CAPACITY_PTS = 13;

function readStoredCapacity(workspaceId: number | null): StoredCapacityConfig {
  if (typeof window === 'undefined' || workspaceId === null) {
    return { defaultTarget: DEFAULT_CAPACITY_PTS, overrides: {} };
  }
  try {
    const raw = window.localStorage.getItem(
      `relayboard:memberCapacity:${workspaceId}`
    );
    if (!raw) return { defaultTarget: DEFAULT_CAPACITY_PTS, overrides: {} };
    const parsed = JSON.parse(raw) as Partial<StoredCapacityConfig>;
    const defaultTarget =
      typeof parsed.defaultTarget === 'number' &&
      Number.isFinite(parsed.defaultTarget) &&
      parsed.defaultTarget >= 1 &&
      parsed.defaultTarget <= 200
        ? Math.round(parsed.defaultTarget)
        : DEFAULT_CAPACITY_PTS;
    const overrides: Record<string, number> = {};
    if (parsed.overrides && typeof parsed.overrides === 'object') {
      for (const [k, v] of Object.entries(parsed.overrides)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 200) {
          overrides[k] = Math.round(v);
        }
      }
    }
    return { defaultTarget, overrides };
  } catch {
    return { defaultTarget: DEFAULT_CAPACITY_PTS, overrides: {} };
  }
}

function writeStoredCapacity(
  workspaceId: number | null,
  config: StoredCapacityConfig
): void {
  if (typeof window === 'undefined' || workspaceId === null) return;
  try {
    window.localStorage.setItem(
      `relayboard:memberCapacity:${workspaceId}`,
      JSON.stringify(config)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function getShortDisplayName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '—';
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 12);
  return `${parts[0]} ${parts[1][0]?.toUpperCase() ?? ''}.`;
}

function getUtilizationBarColor(status: CapacityMemberRow['status']): string {
  switch (status) {
    case 'over':
      return '#be123c'; // rose-700
    case 'near':
      return '#b45309'; // amber-700
    case 'balanced':
      return '#0f766e'; // teal-700
    case 'available':
      return '#44403c'; // stone-700
    default:
      return '#a8a29e'; // stone-400
  }
}

function getStatusBadge(status: CapacityMemberRow['status']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'over':
      return {
        label: 'Overloaded',
        className: 'bg-rose-500/12 text-rose-800 border-rose-500/25',
      };
    case 'near':
      return {
        label: 'Near Limit',
        className: 'bg-amber-500/14 text-amber-900 border-amber-500/30',
      };
    case 'balanced':
      return {
        label: 'Balanced',
        className: 'bg-emerald-500/12 text-emerald-800 border-emerald-500/25',
      };
    case 'available':
      return {
        label: 'Available',
        className: 'bg-stone-900/6 text-stone-700 border-stone-900/14',
      };
    default:
      return {
        label: 'Needs Owner',
        className: 'bg-stone-200/75 text-stone-700 border-stone-400/35',
      };
  }
}

function CapacityTooltip({
  active,
  payload,
  mode,
}: {
  active?: boolean;
  payload?: Array<{ payload?: CapacityMemberRow }>;
  mode: ChartView;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const row = payload[0].payload;

  return (
    <div className="glass-modal rounded-2xl px-3.5 py-2.5 text-xs min-w-[215px]">
      <div className="flex items-center justify-between gap-4 mb-1.5">
        <span className="font-semibold text-stone-900">{row.name}</span>
        <span className="font-mono text-[11px] tabular-nums text-stone-500">
          {row.storyCount} {row.storyCount === 1 ? 'story' : 'stories'}
        </span>
      </div>

      {mode === 'allocation' ? (
        <div className="space-y-0.5 text-stone-600">
          <div className="flex items-center justify-between gap-5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-700" />
              Done
            </span>
            <span className="font-mono tabular-nums text-stone-900">
              {row.donePts} pts
            </span>
          </div>
          <div className="flex items-center justify-between gap-5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-stone-800" />
              In Progress / Review
            </span>
            <span className="font-mono tabular-nums text-stone-900">
              {row.activePts} pts
            </span>
          </div>
          <div className="flex items-center justify-between gap-5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-stone-400" />
              To Do
            </span>
            <span className="font-mono tabular-nums text-stone-900">
              {row.todoPts} pts
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-5 text-stone-600">
          <span>Capacity Used</span>
          <span className="font-mono tabular-nums font-semibold text-stone-900">
            {row.utilizationPct}%
          </span>
        </div>
      )}

      <div className="mt-1.5 pt-1.5 border-t border-stone-900/10 flex items-center justify-between gap-5 text-[11px]">
        <span className="text-stone-500">
          {row.isUnassigned ? 'Total Unassigned' : `Allocated / Target`}
        </span>
        <span className="font-mono tabular-nums font-semibold text-stone-900">
          {row.isUnassigned
            ? `${row.totalPts} pts`
            : `${row.totalPts} / ${row.targetPts} pts`}
        </span>
      </div>

      {!row.isUnassigned && (
        <div className="mt-0.5 flex items-center justify-between gap-5 text-[11px]">
          <span className="text-stone-500">
            {row.deltaPts < 0 ? 'Over capacity' : 'Remaining capacity'}
          </span>
          <span
            className={`font-mono tabular-nums font-semibold ${
              row.deltaPts < 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {row.deltaPts < 0
              ? `+${Math.abs(row.deltaPts)} pts over`
              : `${row.deltaPts} pts free`}
          </span>
        </div>
      )}
    </div>
  );
}

export default function TeamCapacityView({
  workspaceId,
  stories,
  stages,
  knownSprints,
  knownAssignees,
  activeSprint,
  isLoading = false,
  onSelectStory,
  onViewMemberOnBoard,
}: TeamCapacityViewProps) {
  const [manualSprint, setManualSprint] = useState<string | null>(null);
  const [chartView, setChartView] = useState<ChartView>('allocation');
  const [expandedMemberKey, setExpandedMemberKey] = useState<string | null>(
    null
  );
  const [capacityConfig, setCapacityConfig] = useState<StoredCapacityConfig>(
    () => readStoredCapacity(workspaceId)
  );

  const availableSprints = useMemo(() => {
    const set = new Set<string>();
    for (const s of knownSprints) {
      if (s.trim()) set.add(s.trim());
    }
    for (const story of stories) {
      const s = story.sprint?.trim();
      if (s) set.add(s);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [knownSprints, stories]);

  const effectiveSprint = useMemo(() => {
    if (
      manualSprint &&
      (manualSprint === ALL_SPRINTS_SCOPE ||
        availableSprints.includes(manualSprint))
    ) {
      return manualSprint;
    }
    if (activeSprint && availableSprints.includes(activeSprint)) {
      return activeSprint;
    }
    return resolveDefaultActiveSprint(stories, availableSprints);
  }, [manualSprint, activeSprint, availableSprints, stories]);

  const sprintStories = useMemo(() => {
    if (effectiveSprint === ALL_SPRINTS_SCOPE) return stories;
    return stories.filter(
      (story) => (story.sprint?.trim() || '') === effectiveSprint
    );
  }, [stories, effectiveSprint]);

  const updateDefaultTarget = (raw: number) => {
    const next = Math.max(1, Math.min(200, Math.round(raw)));
    if (!Number.isFinite(next)) return;
    setCapacityConfig((prev) => {
      const updated = { ...prev, defaultTarget: next };
      writeStoredCapacity(workspaceId, updated);
      return updated;
    });
  };

  const updateMemberOverride = (memberKey: string, value: string) => {
    setCapacityConfig((prev) => {
      const nextOverrides = { ...prev.overrides };
      const trimmed = value.trim();
      if (!trimmed) {
        delete nextOverrides[memberKey];
      } else {
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed) || parsed < 1) return prev;
        nextOverrides[memberKey] = Math.min(200, Math.round(parsed));
      }
      const updated = { ...prev, overrides: nextOverrides };
      writeStoredCapacity(workspaceId, updated);
      return updated;
    });
  };

  const resetAllOverrides = () => {
    setCapacityConfig((prev) => {
      const updated: StoredCapacityConfig = {
        defaultTarget: prev.defaultTarget,
        overrides: {},
      };
      writeStoredCapacity(workspaceId, updated);
      return updated;
    });
  };

  const { rows, chartData, summary } = useMemo(() => {
    const firstStageName = stages[0]?.name ?? 'To Do';
    const byMember = new Map<
      string,
      {
        name: string;
        isUnassigned: boolean;
        donePts: number;
        activePts: number;
        todoPts: number;
        totalPts: number;
        storyCount: number;
        unestimatedCount: number;
        stories: Story[];
      }
    >();

    // Seed known team members so available teammates (0 pts) are also visible
    for (const member of knownAssignees) {
      const trimmed = member.trim();
      if (!trimmed) continue;
      if (!byMember.has(trimmed)) {
        byMember.set(trimmed, {
          name: trimmed,
          isUnassigned: false,
          donePts: 0,
          activePts: 0,
          todoPts: 0,
          totalPts: 0,
          storyCount: 0,
          unestimatedCount: 0,
          stories: [],
        });
      }
    }

    for (const story of sprintStories) {
      const assigneeTrimmed = story.assignee?.trim();
      const isUnassigned = !assigneeTrimmed;
      const key = isUnassigned ? UNASSIGNED_ASSIGNEE_KEY : assigneeTrimmed;
      const name = isUnassigned ? 'Unassigned' : assigneeTrimmed;

      const entry = byMember.get(key) ?? {
        name,
        isUnassigned,
        donePts: 0,
        activePts: 0,
        todoPts: 0,
        totalPts: 0,
        storyCount: 0,
        unestimatedCount: 0,
        stories: [],
      };

      const pts =
        typeof story.storyPoints === 'number' && story.storyPoints >= 0
          ? story.storyPoints
          : 0;
      const isUnestimated = story.storyPoints == null;

      entry.storyCount += 1;
      entry.totalPts += pts;
      entry.stories.push(story);
      if (isUnestimated) {
        entry.unestimatedCount += 1;
      }

      if (isStageDone(story.status, stages)) {
        entry.donePts += pts;
      } else if (story.status !== firstStageName) {
        entry.activePts += pts;
      } else {
        entry.todoPts += pts;
      }

      byMember.set(key, entry);
    }

    const builtRows: CapacityMemberRow[] = Array.from(byMember.entries())
      .map(([key, entry]) => {
        const hasCustomTarget =
          !entry.isUnassigned && capacityConfig.overrides[key] !== undefined;
        const targetPts = entry.isUnassigned
          ? 0
          : (capacityConfig.overrides[key] ?? capacityConfig.defaultTarget);
        const utilizationPct =
          !entry.isUnassigned && targetPts > 0
            ? Math.round((entry.totalPts / targetPts) * 100)
            : 0;
        const deltaPts = entry.isUnassigned ? 0 : targetPts - entry.totalPts;

        let status: CapacityMemberRow['status'];
        if (entry.isUnassigned) {
          status = 'unassigned';
        } else if (entry.totalPts > targetPts) {
          status = 'over';
        } else if (utilizationPct >= 85) {
          status = 'near';
        } else if (entry.totalPts > 0) {
          status = 'balanced';
        } else {
          status = 'available';
        }

        return {
          key,
          name: entry.name,
          shortName: entry.isUnassigned
            ? 'Unassigned'
            : getShortDisplayName(entry.name),
          isUnassigned: entry.isUnassigned,
          targetPts,
          hasCustomTarget,
          donePts: entry.donePts,
          activePts: entry.activePts,
          todoPts: entry.todoPts,
          totalPts: entry.totalPts,
          utilizationPct,
          deltaPts,
          storyCount: entry.storyCount,
          unestimatedCount: entry.unestimatedCount,
          status,
          stories: entry.stories,
        };
      })
      .sort((a, b) => {
        if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
        return (
          b.totalPts - a.totalPts ||
          b.utilizationPct - a.utilizationPct ||
          a.name.localeCompare(b.name)
        );
      });

    const assignedRows = builtRows.filter((r) => !r.isUnassigned);
    const unassignedRow = builtRows.find((r) => r.isUnassigned) ?? null;

    const totalCapacityPts = assignedRows.reduce(
      (sum, r) => sum + r.targetPts,
      0
    );
    const totalAllocatedPts = assignedRows.reduce(
      (sum, r) => sum + r.totalPts,
      0
    );
    const totalDonePts = assignedRows.reduce((sum, r) => sum + r.donePts, 0);
    const unassignedPts = unassignedRow?.totalPts ?? 0;
    const unassignedStories = unassignedRow?.storyCount ?? 0;
    const headroomPts = totalCapacityPts - totalAllocatedPts;
    const overallUtilizationPct =
      totalCapacityPts > 0
        ? Math.round((totalAllocatedPts / totalCapacityPts) * 100)
        : 0;
    const overloadedCount = assignedRows.filter(
      (r) => r.status === 'over'
    ).length;
    const balancedCount = assignedRows.filter(
      (r) => r.status === 'balanced' || r.status === 'near'
    ).length;
    const unestimatedTotal = builtRows.reduce(
      (sum, r) => sum + r.unestimatedCount,
      0
    );

    const chartRows =
      chartView === 'utilization' ? assignedRows : builtRows;

    return {
      rows: builtRows,
      chartData: chartRows,
      summary: {
        memberCount: assignedRows.length,
        totalCapacityPts,
        totalAllocatedPts,
        totalDonePts,
        unassignedPts,
        unassignedStories,
        headroomPts,
        overallUtilizationPct,
        overloadedCount,
        balancedCount,
        unestimatedTotal,
      },
    };
  }, [sprintStories, knownAssignees, stages, capacityConfig, chartView]);

  const overrideCount = Object.keys(capacityConfig.overrides).length;
  const activeSprintLabel =
    effectiveSprint === ALL_SPRINTS_SCOPE ? 'All Sprints' : effectiveSprint;
  const boardSprintTarget =
    effectiveSprint === ALL_SPRINTS_SCOPE ? null : effectiveSprint;

  const allocationMaxDomain = useMemo(() => {
    const maxAssigned = chartData.reduce(
      (max, r) => Math.max(max, r.totalPts, r.targetPts),
      capacityConfig.defaultTarget
    );
    return Math.max(10, Math.ceil(maxAssigned * 1.15));
  }, [chartData, capacityConfig.defaultTarget]);

  const utilizationMaxDomain = useMemo(() => {
    const maxPct = chartData.reduce(
      (max, r) => Math.max(max, r.utilizationPct),
      100
    );
    return Math.max(120, Math.ceil(maxPct / 20) * 20);
  }, [chartData]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-[104px] rounded-2xl glass-panel animate-pulse" />
        <div className="h-[340px] rounded-2xl glass-panel animate-pulse" />
        <div className="h-[220px] rounded-2xl glass-panel animate-pulse" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Control Strip: Sprint Selector + Chart Mode Toggle + Default Capacity */}
      <div className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600">
            <Gauge className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
            <span>Sprint:</span>
          </div>
          <select
            aria-label="Select sprint for team capacity"
            value={effectiveSprint}
            onChange={(e) => setManualSprint(e.target.value)}
            className="glass-input rounded-full px-3 py-1.5 text-xs font-semibold text-stone-900 cursor-pointer"
          >
            {availableSprints.map((sprintName) => (
              <option key={sprintName} value={sprintName}>
                {sprintName}
                {sprintName === activeSprint ? ' (Active)' : ''}
              </option>
            ))}
            <option value={ALL_SPRINTS_SCOPE}>All Sprints</option>
          </select>

          <span
            aria-hidden="true"
            className="hidden sm:block w-px h-4 bg-stone-900/12"
          />

          <div className="inline-flex items-center gap-2">
            <SlidersHorizontal
              className="w-3.5 h-3.5 text-stone-500 shrink-0"
              aria-hidden="true"
            />
            <label
              htmlFor="default-member-capacity"
              className="text-xs text-stone-600 whitespace-nowrap"
            >
              Target per member:
            </label>
            <div className="inline-flex items-center gap-1">
              <input
                id="default-member-capacity"
                type="number"
                min={1}
                max={200}
                value={capacityConfig.defaultTarget}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) updateDefaultTarget(val);
                }}
                className="glass-input w-16 rounded-full px-2.5 py-1 text-center text-xs font-mono font-semibold tabular-nums text-stone-900"
              />
              <span className="text-xs text-stone-500">pts</span>
            </div>
            {overrideCount > 0 && (
              <button
                type="button"
                onClick={resetAllOverrides}
                title="Reset individual member capacity overrides"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-stone-700 hover:text-stone-950 hover:bg-white/60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset {overrideCount} custom</span>
              </button>
            )}
          </div>
        </div>

        <div className="spatial-dark-pill inline-flex items-center rounded-full p-1">
          <button
            type="button"
            onClick={() => setChartView('allocation')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
              chartView === 'allocation'
                ? 'bg-stone-950 text-white shadow-sm'
                : 'text-white/80 hover:text-white'
            }`}
          >
            Points by Stage
          </button>
          <button
            type="button"
            onClick={() => setChartView('utilization')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
              chartView === 'utilization'
                ? 'bg-stone-950 text-white shadow-sm'
                : 'text-white/80 hover:text-white'
            }`}
          >
            Utilization %
          </button>
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="glass-panel grid grid-cols-2 lg:grid-cols-4 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-stone-900/10 overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-stone-600">Allocated Points</p>
          <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-bold font-mono tabular-nums text-stone-900">
              {summary.totalAllocatedPts}
            </span>
            <span className="text-xs font-mono tabular-nums text-stone-500">
              / {summary.totalCapacityPts} pts ({summary.overallUtilizationPct}
              %)
            </span>
          </div>
          <p className="text-[11px] text-stone-500 mt-1">
            {summary.totalDonePts} pts already done in {activeSprintLabel}
          </p>
        </div>

        <div className="p-5 border-l border-stone-900/10 lg:border-l-0">
          <p className="text-xs font-medium text-stone-600">Team Capacity</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-stone-900">
              {summary.totalCapacityPts} pts
            </span>
          </div>
          <p className="text-[11px] text-stone-500 mt-1">
            Across {summary.memberCount}{' '}
            {summary.memberCount === 1 ? 'member' : 'members'} (default{' '}
            {capacityConfig.defaultTarget} pts)
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-stone-600">
            {summary.headroomPts < 0 ? 'Over-Allocated' : 'Remaining Headroom'}
          </p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                summary.headroomPts < 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {summary.headroomPts < 0
                ? `+${Math.abs(summary.headroomPts)} pts`
                : `${summary.headroomPts} pts`}
            </span>
          </div>
          <p className="text-[11px] text-stone-500 mt-1">
            {summary.headroomPts < 0
              ? 'Exceeds combined sprint target'
              : 'Available before hitting sprint cap'}
          </p>
        </div>

        <div className="p-5 border-l border-stone-900/10 lg:border-l-0">
          <p className="text-xs font-medium text-stone-600">Balance Status</p>
          <div className="mt-1.5 flex items-center gap-2">
            {summary.overloadedCount > 0 ? (
              <>
                <AlertTriangle
                  className="w-5 h-5 text-rose-700 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-2xl font-bold font-mono tabular-nums text-rose-700">
                  {summary.overloadedCount}
                </span>
                <span className="text-xs text-stone-600">over target</span>
              </>
            ) : (
              <>
                <CheckCircle2
                  className="w-5 h-5 text-emerald-700 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-lg font-semibold text-stone-900">
                  Healthy
                </span>
              </>
            )}
          </div>
          <p className="text-[11px] text-stone-500 mt-1">
            {summary.unassignedStories > 0
              ? `${summary.unassignedStories} unassigned (${summary.unassignedPts} pts)`
              : summary.unestimatedTotal > 0
                ? `${summary.unestimatedTotal} unestimated stories`
                : `${summary.balancedCount} actively loaded`}
          </p>
        </div>
      </div>

      {/* Unassigned Sprint Work Warning */}
      {summary.unassignedStories > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-50/75 backdrop-blur-md px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <UserX
              className="w-4 h-4 text-amber-800 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="text-xs text-amber-950">
              <strong className="font-mono tabular-nums">
                {summary.unassignedStories}
              </strong>{' '}
              unassigned {summary.unassignedStories === 1 ? 'story' : 'stories'}{' '}
              in <strong>{activeSprintLabel}</strong> (
              <strong className="font-mono tabular-nums">
                {summary.unassignedPts} pts
              </strong>
              ) still need an owner before capacity is fully balanced.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onViewMemberOnBoard(UNASSIGNED_ASSIGNEE_KEY, boardSprintTarget)
            }
            className="btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Assign on Board</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Recharts Allocation Visualization */}
      <section className="glass-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
              <BarChart3
                className="w-4 h-4 text-stone-600"
                aria-hidden="true"
              />
              <span>
                {chartView === 'allocation'
                  ? `Story Point Allocation — ${activeSprintLabel}`
                  : `Member Capacity Utilization — ${activeSprintLabel}`}
              </span>
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">
              {chartView === 'allocation'
                ? 'Stacked story points by stage compared to the dashed sprint target line.'
                : 'Percentage of each team member’s personal target currently committed.'}
            </p>
          </div>

          {chartView === 'allocation' ? (
            <div className="flex flex-wrap items-center gap-3.5 text-[11px] text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-700" />
                Done
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-stone-800" />
                Active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-stone-400" />
                To Do
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0 border-t-2 border-dashed border-rose-700" />
                Target ({capacityConfig.defaultTarget} pts)
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3.5 text-[11px] text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-700" />
                Balanced
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-700" />
                Near limit (85%+)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-700" />
                Overloaded (&gt;100%)
              </span>
            </div>
          )}
        </div>

        {chartData.length === 0 ? (
          <div className="py-14 text-center text-xs text-stone-600">
            No team members or stories found in {activeSprintLabel}. Assign
            stories to teammates and add story points to visualize capacity.
          </div>
        ) : (
          <div className="w-full h-[310px]">
            <ResponsiveContainer width="100%" height="100%">
              {chartView === 'allocation' ? (
                <BarChart
                  data={chartData}
                  margin={{ top: 14, right: 20, left: 0, bottom: 8 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(68,56,46,0.14)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fill: '#44403c', fontSize: 12 }}
                    axisLine={{ stroke: 'rgba(68,56,46,0.18)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, allocationMaxDomain]}
                    tick={{ fill: '#57534e', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit=" pts"
                    width={52}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.28)' }}
                    content={<CapacityTooltip mode="allocation" />}
                  />
                  <ReferenceLine
                    y={capacityConfig.defaultTarget}
                    stroke="#be123c"
                    strokeDasharray="5 4"
                    strokeWidth={1.5}
                  />
                  <Bar
                    dataKey="donePts"
                    stackId="pts"
                    fill="#047857"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={54}
                  />
                  <Bar
                    dataKey="activePts"
                    stackId="pts"
                    fill="#292524"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={54}
                  />
                  <Bar
                    dataKey="todoPts"
                    stackId="pts"
                    fill="#a8a29e"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={54}
                  />
                </BarChart>
              ) : (
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 10, right: 28, left: 10, bottom: 8 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(68,56,46,0.14)"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    domain={[0, utilizationMaxDomain]}
                    tick={{ fill: '#57534e', fontSize: 11 }}
                    axisLine={{ stroke: 'rgba(68,56,46,0.18)' }}
                    tickLine={false}
                    unit="%"
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={96}
                    tick={{ fill: '#292524', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.28)' }}
                    content={<CapacityTooltip mode="utilization" />}
                  />
                  <ReferenceLine
                    x={100}
                    stroke="#be123c"
                    strokeDasharray="5 4"
                    strokeWidth={1.5}
                    label={{
                      value: '100%',
                      position: 'top',
                      fill: '#be123c',
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                  <Bar
                    dataKey="utilizationPct"
                    radius={[0, 6, 6, 0]}
                    maxBarSize={28}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={getUtilizationBarColor(entry.status)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Per-Member Allocation & Editable Capacity Table */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-900/10 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-stone-900">
              Member Capacity Breakdown
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">
              Adjust individual targets for part-time capacity or click a row to
              inspect assigned stories.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-stone-500">
            {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {rows.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-stone-600">
            No stories or members to display yet.
          </div>
        ) : (
          <div className="divide-y divide-stone-900/8">
            {rows.map((member) => {
              const badge = getStatusBadge(member.status);
              const isExpanded = expandedMemberKey === member.key;
              const barDenom = member.isUnassigned
                ? Math.max(member.totalPts, 1)
                : Math.max(member.targetPts, member.totalPts, 1);
              const donePct = (member.donePts / barDenom) * 100;
              const activePct = (member.activePts / barDenom) * 100;
              const todoPct = (member.todoPts / barDenom) * 100;
              const targetMarkerPct =
                !member.isUnassigned && member.totalPts > member.targetPts
                  ? (member.targetPts / barDenom) * 100
                  : null;

              return (
                <div key={member.key} className="transition-colors">
                  <div className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center gap-3 hover:bg-white/30">
                    {/* Member Name + Expand Toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedMemberKey((prev) =>
                          prev === member.key ? null : member.key
                        )
                      }
                      aria-expanded={isExpanded}
                      className="flex items-center gap-3 min-w-0 lg:w-60 shrink-0 text-left cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className={`w-8 h-8 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                          member.isUnassigned
                            ? 'bg-stone-200/80 text-stone-600 border border-dashed border-stone-400/70'
                            : 'bg-stone-900 text-white'
                        }`}
                      >
                        {member.isUnassigned ? (
                          <UserX className="w-3.5 h-3.5" />
                        ) : (
                          getInitials(member.name)
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-stone-900 truncate">
                            {member.name}
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 text-stone-400 shrink-0 transition-transform ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </div>
                        <p className="text-[11px] font-mono tabular-nums text-stone-500">
                          {member.storyCount}{' '}
                          {member.storyCount === 1 ? 'story' : 'stories'}
                          {member.unestimatedCount > 0
                            ? ` · ${member.unestimatedCount} unest.`
                            : ''}
                        </p>
                      </div>
                    </button>

                    {/* Visual Stacked Capacity Bar */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums mb-1">
                        <span className="text-stone-700 font-semibold">
                          {member.totalPts} pts
                          {!member.isUnassigned && (
                            <span className="font-normal text-stone-500">
                              {' '}
                              / {member.targetPts} target ({member.utilizationPct}
                              %)
                            </span>
                          )}
                        </span>
                        <span className="text-stone-500">
                          {member.donePts} done · {member.activePts} active ·{' '}
                          {member.todoPts} queued
                        </span>
                      </div>

                      <div className="relative h-2.5 w-full rounded-full bg-stone-900/8 overflow-hidden flex">
                        {donePct > 0 && (
                          <div
                            style={{ width: `${donePct}%` }}
                            className="h-full bg-emerald-700 transition-all duration-200"
                          />
                        )}
                        {activePct > 0 && (
                          <div
                            style={{ width: `${activePct}%` }}
                            className={`h-full transition-all duration-200 ${
                              member.status === 'over'
                                ? 'bg-rose-700'
                                : 'bg-stone-800'
                            }`}
                          />
                        )}
                        {todoPct > 0 && (
                          <div
                            style={{ width: `${todoPct}%` }}
                            className={`h-full transition-all duration-200 ${
                              member.status === 'over'
                                ? 'bg-rose-400'
                                : 'bg-stone-400'
                            }`}
                          />
                        )}
                        {targetMarkerPct !== null && (
                          <span
                            aria-hidden="true"
                            style={{ left: `${targetMarkerPct}%` }}
                            className="absolute top-0 bottom-0 w-0.5 bg-white shadow-xs"
                          />
                        )}
                      </div>
                    </div>

                    {/* Inline Target Override + Status Badge + Jump to Board */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
                      {!member.isUnassigned && (
                        <label
                          className="inline-flex items-center gap-1 text-[11px] text-stone-600"
                          title={`Override target capacity for ${member.name}`}
                        >
                          <span className="sr-only">
                            Target points for {member.name}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={200}
                            placeholder={String(capacityConfig.defaultTarget)}
                            value={
                              capacityConfig.overrides[member.key] !== undefined
                                ? String(capacityConfig.overrides[member.key])
                                : ''
                            }
                            onChange={(e) =>
                              updateMemberOverride(member.key, e.target.value)
                            }
                            className={`glass-input w-14 rounded-lg px-2 py-1 text-center text-xs font-mono tabular-nums text-stone-900 ${
                              member.hasCustomTarget
                                ? 'ring-1 ring-stone-900/25 font-semibold'
                                : ''
                            }`}
                          />
                          <span className="text-stone-500">cap</span>
                        </label>
                      )}

                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${badge.className}`}
                      >
                        {badge.label}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          onViewMemberOnBoard(member.key, boardSprintTarget)
                        }
                        className="btn-glass inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer"
                      >
                        <span>Board</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Expandable Assigned Stories List */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden bg-white/32 border-t border-stone-900/6"
                      >
                        {member.stories.length === 0 ? (
                          <p className="px-5 py-3 text-xs text-stone-500">
                            No stories assigned in {activeSprintLabel}. This
                            teammate has full capacity available.
                          </p>
                        ) : (
                          <div className="px-5 py-2.5 grid grid-cols-1 md:grid-cols-2 gap-2">
                            {member.stories.map((story) => (
                              <button
                                key={story.id}
                                type="button"
                                onClick={() => onSelectStory(story)}
                                className="flex items-center justify-between gap-3 rounded-xl bg-white/65 hover:bg-white/95 border border-stone-900/8 px-3 py-2 text-left transition-colors cursor-pointer"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-[10px] font-semibold text-stone-500 shrink-0">
                                      {story.storyKey}
                                    </span>
                                    <span className="text-xs font-medium text-stone-900 truncate">
                                      {story.title}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-stone-500 mt-0.5">
                                    {story.status}
                                    {story.priority
                                      ? ` · ${story.priority}`
                                      : ''}
                                  </p>
                                </div>
                                <span className="font-mono text-xs font-semibold tabular-nums text-stone-800 shrink-0">
                                  {story.storyPoints != null
                                    ? `${story.storyPoints} pts`
                                    : '—'}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
