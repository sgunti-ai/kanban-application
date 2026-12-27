'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Users } from 'lucide-react';
import type { BoardStage, Story } from '@/src/lib/types.ts';
import { getInitials, isStageDone } from '@/src/lib/format.ts';

export const ALL_SPRINTS_SCOPE = '__all_sprints__';
export const UNASSIGNED_ASSIGNEE_KEY = '__unassigned__';

interface TeamWorkloadWidgetProps {
  stories: Story[];
  stages?: BoardStage[];
  knownSprints: string[];
  activeSprintFilter?: string | null;
  selectedAssignees?: string[];
  onToggleAssignee?: (assigneeValue: string) => void;
  isLoading?: boolean;
  defaultExpanded?: boolean;
  standalone?: boolean;
}

interface MemberWorkload {
  key: string;
  name: string;
  isUnassigned: boolean;
  toDoPts: number;
  inProgressPts: number;
  donePts: number;
  totalPts: number;
  storyCount: number;
  unestimatedCount: number;
}

export function resolveDefaultActiveSprint(
  stories: Story[],
  knownSprints: string[]
): string {
  const bySprint = new Map<
    string,
    { inProgress: number; open: number; total: number }
  >();

  for (const story of stories) {
    const sprintName = story.sprint?.trim();
    if (!sprintName) continue;
    const stats = bySprint.get(sprintName) ?? {
      inProgress: 0,
      open: 0,
      total: 0,
    };
    stats.total += 1;
    if (story.status === 'In Progress') stats.inProgress += 1;
    if (story.status !== 'Done') stats.open += 1;
    bySprint.set(sprintName, stats);
  }

  if (bySprint.size === 0) {
    return ALL_SPRINTS_SCOPE;
  }

  const ordered = Array.from(
    new Set([...knownSprints, ...Array.from(bySprint.keys())])
  ).filter((s) => bySprint.has(s));

  const withInProgress = ordered.find(
    (s) => (bySprint.get(s)?.inProgress ?? 0) > 0
  );
  if (withInProgress) return withInProgress;

  const withOpen = ordered.find((s) => (bySprint.get(s)?.open ?? 0) > 0);
  if (withOpen) return withOpen;

  return ordered[0] ?? ALL_SPRINTS_SCOPE;
}

export default function TeamWorkloadWidget({
  stories,
  stages,
  knownSprints,
  activeSprintFilter = null,
  selectedAssignees = [],
  onToggleAssignee,
  isLoading = false,
  defaultExpanded = true,
  standalone = false,
}: TeamWorkloadWidgetProps) {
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
    return resolveDefaultActiveSprint(stories, availableSprints);
  }, [activeSprintFilter, manualSprint, availableSprints, stories]);

  const sprintStories = useMemo(() => {
    if (effectiveSprint === ALL_SPRINTS_SCOPE) return stories;
    return stories.filter(
      (story) => (story.sprint?.trim() || '') === effectiveSprint
    );
  }, [stories, effectiveSprint]);

  const { members, totals, maxMemberPts } = useMemo(() => {
    const map = new Map<string, MemberWorkload>();
    let totalPts = 0;
    let donePts = 0;
    let inProgressPts = 0;
    let toDoPts = 0;
    let unestimatedCount = 0;

    for (const story of sprintStories) {
      const assigneeTrimmed = story.assignee?.trim();
      const isUnassigned = !assigneeTrimmed;
      const key = isUnassigned ? UNASSIGNED_ASSIGNEE_KEY : assigneeTrimmed;
      const name = isUnassigned ? 'Unassigned' : assigneeTrimmed;

      const pts =
        typeof story.storyPoints === 'number' && story.storyPoints >= 0
          ? story.storyPoints
          : 0;
      const isUnestimated = story.storyPoints == null;

      const entry = map.get(key) ?? {
        key,
        name,
        isUnassigned,
        toDoPts: 0,
        inProgressPts: 0,
        donePts: 0,
        totalPts: 0,
        storyCount: 0,
        unestimatedCount: 0,
      };

      entry.storyCount += 1;
      entry.totalPts += pts;
      if (isUnestimated) {
        entry.unestimatedCount += 1;
        unestimatedCount += 1;
      }

      const firstStageName = stages?.[0]?.name ?? 'To Do';
      if (isStageDone(story.status, stages)) {
        entry.donePts += pts;
        donePts += pts;
      } else if (story.status !== firstStageName) {
        entry.inProgressPts += pts;
        inProgressPts += pts;
      } else {
        entry.toDoPts += pts;
        toDoPts += pts;
      }

      totalPts += pts;
      map.set(key, entry);
    }

    const sortedMembers = Array.from(map.values()).sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
      return (
        b.totalPts - a.totalPts ||
        b.storyCount - a.storyCount ||
        a.name.localeCompare(b.name)
      );
    });

    const highestPts = sortedMembers.reduce(
      (max, member) => Math.max(max, member.totalPts),
      0
    );

    const completionPct =
      totalPts > 0 ? Math.round((donePts / totalPts) * 100) : 0;

    return {
      members: sortedMembers,
      totals: {
        totalPts,
        donePts,
        inProgressPts,
        toDoPts,
        storyCount: sprintStories.length,
        unestimatedCount,
        completionPct,
      },
      maxMemberPts: highestPts,
    };
  }, [sprintStories, stages]);

  const activeSprintLabel =
    effectiveSprint === ALL_SPRINTS_SCOPE ? 'All Sprints' : effectiveSprint;

  const selectedSet = useMemo(
    () => new Set(selectedAssignees),
    [selectedAssignees]
  );

  if (isLoading) {
    return (
      <div
        aria-label="Loading team workload"
        className={`${standalone ? 'h-[320px]' : 'mb-5 h-[104px]'} rounded-xl border border-slate-200 bg-white p-4 animate-pulse`}
      />
    );
  }

  return (
    <div className={standalone ? 'flex flex-col gap-6' : ''}>
      {standalone && (
        <div className="glass-panel grid grid-cols-2 lg:grid-cols-4 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-300/40 overflow-hidden">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Total Assigned</p>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {totals.totalPts} pts
            </p>
          </div>
          <div className="p-5 border-l border-slate-200 lg:border-l-0">
            <p className="text-xs font-medium text-slate-500">Done</p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
                {totals.donePts} pts
              </span>
              {totals.totalPts > 0 && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {totals.completionPct}%
                </span>
              )}
            </div>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">In Progress</p>
            <p className="mt-1.5 text-2xl font-semibold text-blue-700 font-mono tabular-nums">
              {totals.inProgressPts} pts
            </p>
          </div>
          <div className="p-5 border-l border-slate-200 lg:border-l-0">
            <p className="text-xs font-medium text-slate-500">To Do</p>
            <p className="mt-1.5 text-2xl font-semibold text-slate-700 font-mono tabular-nums">
              {totals.toDoPts} pts
            </p>
          </div>
        </div>
      )}

      <section
        aria-label="Team workload summary"
        className={`${standalone ? '' : 'mb-5 '}glass-panel rounded-2xl overflow-hidden`}
      >
      <div className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 min-w-0">
            <Users
              className="w-4 h-4 text-slate-500 shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Team Workload
            </h2>
          </div>

          <span aria-hidden="true" className="text-slate-300 text-xs">
            ·
          </span>

          {syncedFromFilter ? (
            <span className="text-xs font-medium text-blue-700 whitespace-nowrap">
              {activeSprintLabel}
            </span>
          ) : (
            <select
              aria-label="Select active sprint for workload summary"
              value={effectiveSprint}
              onChange={(e) => setManualSprint(e.target.value)}
              className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 hover:border-slate-300 focus:border-blue-600 focus:outline-none cursor-pointer"
            >
              {availableSprints.map((sprintName) => (
                <option key={sprintName} value={sprintName}>
                  {sprintName}
                </option>
              ))}
              <option value={ALL_SPRINTS_SCOPE}>All Sprints</option>
            </select>
          )}
        </div>

        <div className="flex items-center gap-4 ml-auto">
          <div className="flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap">
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {totals.totalPts} pts
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-600">
              {totals.donePts} done
              {totals.totalPts > 0 ? ` (${totals.completionPct}%)` : ''}
            </span>
            {totals.unestimatedCount > 0 && (
              <span className="hidden md:inline text-slate-400">
                <span aria-hidden="true" className="mr-2 text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  {totals.unestimatedCount}
                </span>{' '}
                unestimated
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
            className="overflow-hidden border-t border-slate-100"
          >
            {members.length === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-slate-500">
                No stories assigned to {activeSprintLabel} yet. Assign a sprint
                and story points to see workload distribution.
              </div>
            ) : (
              <div className="px-4 sm:px-5 py-3.5">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-2.5">
                  {members.map((member) => {
                    const isSelected = selectedSet.has(member.key);
                    const interactive = Boolean(onToggleAssignee);
                    const barScaleDenom =
                      maxMemberPts > 0 ? maxMemberPts : 1;
                    const doneWidth =
                      member.donePts > 0
                        ? (member.donePts / barScaleDenom) * 100
                        : 0;
                    const activeWidth =
                      member.inProgressPts > 0
                        ? (member.inProgressPts / barScaleDenom) * 100
                        : 0;
                    const todoWidth =
                      member.toDoPts > 0
                        ? (member.toDoPts / barScaleDenom) * 100
                        : 0;

                    const inner = (
                      <>
                        <div className="flex items-center justify-between gap-3 mb-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-full text-[10px] font-semibold flex items-center justify-center shrink-0 ${
                                member.isUnassigned
                                  ? 'bg-slate-100 text-slate-500 border border-dashed border-slate-300'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                              aria-hidden="true"
                            >
                              {member.isUnassigned
                                ? '—'
                                : getInitials(member.name)}
                            </span>
                            <span
                              className={`text-xs font-medium truncate ${
                                member.isUnassigned
                                  ? 'text-slate-500'
                                  : 'text-slate-800'
                              }`}
                            >
                              {member.name}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                              {member.storyCount}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums shrink-0 whitespace-nowrap">
                            <span className="font-semibold text-slate-900">
                              {member.totalPts} pts
                            </span>
                            {member.unestimatedCount > 0 && (
                              <span
                                className="text-[11px] text-slate-400"
                                title={`${member.unestimatedCount} unestimated ${
                                  member.unestimatedCount === 1
                                    ? 'story'
                                    : 'stories'
                                }`}
                              >
                                ({member.unestimatedCount} est. missing)
                              </span>
                            )}
                          </div>
                        </div>

                        <div
                          className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex"
                          role="img"
                          aria-label={`${member.name}: ${member.donePts} done, ${member.inProgressPts} in progress, ${member.toDoPts} to do story points`}
                        >
                          {doneWidth > 0 && (
                            <div
                              style={{ width: `${doneWidth}%` }}
                              className="h-full bg-emerald-600 transition-all duration-200"
                            />
                          )}
                          {activeWidth > 0 && (
                            <div
                              style={{ width: `${activeWidth}%` }}
                              className="h-full bg-blue-600 transition-all duration-200"
                            />
                          )}
                          {todoWidth > 0 && (
                            <div
                              style={{ width: `${todoWidth}%` }}
                              className="h-full bg-slate-300 transition-all duration-200"
                            />
                          )}
                        </div>

                        <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>{member.donePts} done</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{member.inProgressPts} active</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{member.toDoPts} queued</span>
                        </div>
                      </>
                    );

                    if (interactive) {
                      return (
                        <button
                          key={member.key}
                          type="button"
                          onClick={() => onToggleAssignee?.(member.key)}
                          title={
                            isSelected
                              ? `Remove ${member.name} filter`
                              : `Filter board by ${member.name}`
                          }
                          className={`text-left rounded-lg px-2.5 py-2 -mx-2.5 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-600/25'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          {inner}
                        </button>
                      );
                    }

                    return (
                      <div key={member.key} className="px-2.5 py-2 -mx-2.5">
                        {inner}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-xs bg-emerald-600"
                        aria-hidden="true"
                      />
                      Done
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-xs bg-blue-600"
                        aria-hidden="true"
                      />
                      In Progress
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-xs bg-slate-300"
                        aria-hidden="true"
                      />
                      To Do
                    </span>
                  </div>

                  {onToggleAssignee && (
                    <span className="text-slate-400">
                      {standalone
                        ? 'Click a team member to view their stories on the Board'
                        : 'Click a team member to filter stories'}
                    </span>
                  )}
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
