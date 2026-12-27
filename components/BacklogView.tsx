'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { BoardStage, Story, StoryPriority } from '@/src/lib/types.ts';
import {
  STORY_PRIORITIES,
  STORY_POINT_OPTIONS,
} from '@/src/lib/types.ts';
import {
  isStageDone,
  priorityRank,
  priorityTextClass,
} from '@/src/lib/format.ts';

type BacklogSort = 'priority' | 'points-desc' | 'points-asc' | 'key';
type PriorityFilter = 'All' | StoryPriority | '__none__';

interface BacklogViewProps {
  stories: Story[];
  stages: BoardStage[];
  knownSprints: string[];
  activeSprint: string | null;
  isLoading: boolean;
  onSelectStory: (story: Story) => void;
  onAssignSprint: (story: Story, sprint: string | null) => Promise<void>;
  onBulkAssignSprint: (
    storyIds: number[],
    sprint: string | null
  ) => Promise<void>;
  onQuickCreateInSprint: (input: {
    title: string;
    sprint: string | null;
    priority: StoryPriority | null;
    storyPoints: number | null;
  }) => Promise<void>;
  onCreateSprint: (name: string) => void;
  onSetActiveSprint: (sprintName: string) => void;
  onOpenBoard: () => void;
}

const BACKLOG_VALUE = '__backlog__';

interface QuickAddFormProps {
  placeholder: string;
  submitLabel: string;
  onSubmit: (input: {
    title: string;
    priority: StoryPriority | null;
    storyPoints: number | null;
  }) => Promise<void>;
  autoFocus?: boolean;
  onCancel?: () => void;
}

function QuickAddRow({
  placeholder,
  submitLabel,
  onSubmit,
  autoFocus = false,
  onCancel,
}: QuickAddFormProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<StoryPriority>('Medium');
  const [points, setPoints] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || isSaving) return;
    setIsSaving(true);
    try {
      await onSubmit({
        title: trimmed,
        priority,
        storyPoints: points ? Number(points) : null,
      });
      setTitle('');
      setPoints('');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="px-5 py-3 bg-white/45 border-t border-slate-300/35 flex flex-col sm:flex-row sm:items-center gap-2"
    >
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        autoFocus={autoFocus}
        maxLength={160}
        placeholder={placeholder}
        aria-label={placeholder}
        className="flex-1 min-w-0 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
      />
      <div className="flex items-center gap-2 shrink-0">
        <select
          aria-label="Priority"
          value={priority}
          onChange={(e) => setPriority(e.target.value as StoryPriority)}
          className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer"
        >
          {STORY_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          aria-label="Story points"
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-mono text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer"
        >
          <option value="">Pts</option>
          {STORY_POINT_OPTIONS.map((pt) => (
            <option key={pt} value={String(pt)}>
              {pt}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!title.trim() || isSaving}
          className="btn-chromium inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{submitLabel}</span>
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </form>
  );
}

export default function BacklogView({
  stories,
  stages,
  knownSprints,
  activeSprint,
  isLoading,
  onSelectStory,
  onAssignSprint,
  onBulkAssignSprint,
  onQuickCreateInSprint,
  onCreateSprint,
  onSetActiveSprint,
  onOpenBoard,
}: BacklogViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('All');
  const [sortBy, setSortBy] = useState<BacklogSort>('priority');

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isBulkMoving, setIsBulkMoving] = useState(false);
  const [busyStoryId, setBusyStoryId] = useState<number | null>(null);

  const [addingSprintOpen, setAddingSprintOpen] = useState(false);
  const [newSprintName, setNewSprintName] = useState('');
  const [sprintError, setSprintError] = useState<string | null>(null);

  const [collapsedSprints, setCollapsedSprints] = useState<
    Record<string, boolean>
  >({});
  const [activePreviewExpanded, setActivePreviewExpanded] = useState(false);
  const [inlineAddTarget, setInlineAddTarget] = useState<string | null>(null);

  const sortStories = useMemo(() => {
    return (list: Story[]) => {
      const copy = [...list];
      copy.sort((a, b) => {
        if (sortBy === 'priority') {
          return (
            priorityRank(b.priority) - priorityRank(a.priority) ||
            a.position - b.position ||
            a.id - b.id
          );
        }
        if (sortBy === 'points-desc') {
          return (
            (b.storyPoints ?? -1) - (a.storyPoints ?? -1) ||
            priorityRank(b.priority) - priorityRank(a.priority)
          );
        }
        if (sortBy === 'points-asc') {
          return (
            (a.storyPoints ?? 999) - (b.storyPoints ?? 999) ||
            priorityRank(b.priority) - priorityRank(a.priority)
          );
        }
        return a.storyKey.localeCompare(b.storyKey, undefined, {
          numeric: true,
        });
      });
      return copy;
    };
  }, [sortBy]);

  const matchesFilters = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return (story: Story) => {
      if (priorityFilter !== 'All') {
        if (priorityFilter === '__none__') {
          if (story.priority != null) return false;
        } else if (story.priority !== priorityFilter) {
          return false;
        }
      }
      if (tokens.length > 0) {
        const hay = [
          story.storyKey,
          story.title,
          story.description ?? '',
          story.assignee ?? '',
          story.sprint ?? '',
        ]
          .join(' ')
          .toLowerCase();
        for (const token of tokens) {
          if (!hay.includes(token)) return false;
        }
      }
      return true;
    };
  }, [searchQuery, priorityFilter]);

  const {
    unassignedAll,
    unassignedFiltered,
    futureSprints,
    futureAllCount,
    futureAllPoints,
    activeSprintStories,
    activeSprintPoints,
    activeSprintDonePoints,
    needsEstimateCount,
  } = useMemo(() => {
    const unassigned: Story[] = [];
    const bySprint = new Map<string, Story[]>();
    for (const sp of knownSprints) {
      bySprint.set(sp, []);
    }

    const activeList: Story[] = [];
    for (const story of stories) {
      const sp = story.sprint?.trim();
      if (!sp) {
        unassigned.push(story);
      } else if (activeSprint && sp === activeSprint) {
        activeList.push(story);
      } else {
        const bucket = bySprint.get(sp) ?? [];
        bucket.push(story);
        bySprint.set(sp, bucket);
      }
    }

    const futureNames = knownSprints.filter((sp) => sp !== activeSprint);
    const futureGroups = futureNames.map((name) => {
      const all = bySprint.get(name) ?? [];
      const filtered = sortStories(all.filter(matchesFilters));
      const pts = all.reduce((sum, s) => sum + (s.storyPoints ?? 0), 0);
      return { name, all, filtered, pts };
    });

    const futureCount = futureGroups.reduce((s, g) => s + g.all.length, 0);
    const futurePts = futureGroups.reduce((s, g) => s + g.pts, 0);

    const activePts = activeList.reduce(
      (sum, s) => sum + (s.storyPoints ?? 0),
      0
    );
    const activeDonePts = activeList.reduce(
      (sum, s) => sum + (isStageDone(s.status, stages) ? (s.storyPoints ?? 0) : 0),
      0
    );

    const unestimated = stories.filter(
      (s) =>
        (!s.sprint?.trim() || s.sprint.trim() !== activeSprint) &&
        s.storyPoints == null
    ).length;

    return {
      unassignedAll: unassigned,
      unassignedFiltered: sortStories(unassigned.filter(matchesFilters)),
      futureSprints: futureGroups,
      futureAllCount: futureCount,
      futureAllPoints: futurePts,
      activeSprintStories: sortStories(activeList),
      activeSprintPoints: activePts,
      activeSprintDonePoints: activeDonePts,
      needsEstimateCount: unestimated,
    };
  }, [stories, knownSprints, activeSprint, stages, sortStories, matchesFilters]);

  const unassignedPoints = useMemo(
    () => unassignedAll.reduce((sum, s) => sum + (s.storyPoints ?? 0), 0),
    [unassignedAll]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedStories = useMemo(
    () => stories.filter((s) => selectedSet.has(s.id)),
    [stories, selectedSet]
  );
  const selectedPoints = useMemo(
    () => selectedStories.reduce((sum, s) => sum + (s.storyPoints ?? 0), 0),
    [selectedStories]
  );

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectGroup = (groupStories: Story[]) => {
    const ids = groupStories.map((s) => s.id);
    if (ids.length === 0) return;
    const allSelected = ids.every((id) => selectedSet.has(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleMoveSingle = async (story: Story, target: string) => {
    const nextSprint = target === BACKLOG_VALUE ? null : target;
    if ((story.sprint?.trim() || null) === nextSprint) return;
    setBusyStoryId(story.id);
    try {
      await onAssignSprint(story, nextSprint);
    } finally {
      setBusyStoryId(null);
    }
  };

  const handleBulkMove = async (target: string) => {
    if (selectedIds.length === 0 || isBulkMoving) return;
    const nextSprint = target === BACKLOG_VALUE ? null : target;
    setIsBulkMoving(true);
    try {
      await onBulkAssignSprint(selectedIds, nextSprint);
      setSelectedIds([]);
    } finally {
      setIsBulkMoving(false);
    }
  };

  const handleCreateSprintSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSprintName.trim();
    if (!trimmed) return;
    if (
      knownSprints.some((s) => s.toLowerCase() === trimmed.toLowerCase())
    ) {
      setSprintError(`"${trimmed}" already exists.`);
      return;
    }
    setSprintError(null);
    onCreateSprint(trimmed);
    setNewSprintName('');
    setAddingSprintOpen(false);
    setInlineAddTarget(trimmed);
  };

  const hasFilters = searchQuery.trim().length > 0 || priorityFilter !== 'All';

  const renderStoryRow = (
    story: Story,
    currentSprintValue: string | null,
    showPullToActive: boolean
  ) => {
    const stageObj = stages.find((s) => s.name === story.status);
    const isBusy = busyStoryId === story.id;
    const isChecked = selectedSet.has(story.id);

    return (
      <li
        key={story.id}
        onClick={() => onSelectStory(story)}
        className={`px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors cursor-pointer ${
          isChecked ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <input
            type="checkbox"
            checked={isChecked}
            onClick={(e) => e.stopPropagation()}
            onChange={() => toggleSelect(story.id)}
            aria-label={`Select ${story.storyKey}`}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600/20 cursor-pointer shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                {story.storyKey}
              </span>
              <span className="text-sm font-medium text-slate-900 truncate">
                {story.title}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500">
              <span>{stageObj?.name ?? story.status}</span>
              {story.priority && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 font-medium ${priorityTextClass(
                      story.priority
                    )}`}
                  >
                    {story.priority === 'High' && (
                      <ArrowUp className="w-3 h-3" aria-hidden="true" />
                    )}
                    {story.priority === 'Medium' && (
                      <Minus className="w-3 h-3" aria-hidden="true" />
                    )}
                    {story.priority === 'Low' && (
                      <ArrowDown className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{story.priority}</span>
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span
                className={`font-mono tabular-nums ${
                  story.storyPoints == null
                    ? 'text-amber-700'
                    : 'text-slate-600'
                }`}
              >
                {story.storyPoints != null
                  ? `${story.storyPoints} pts`
                  : 'Unestimated'}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>{story.assignee ?? 'Unassigned'}</span>
            </div>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-2 pl-7 md:pl-0 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {isBusy && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
          )}

          {showPullToActive && activeSprint && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleMoveSingle(story, activeSprint)}
              title={`Move ${story.storyKey} to active ${activeSprint}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <span>Send to {activeSprint}</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          )}

          <select
            aria-label={`Assign ${story.storyKey} sprint`}
            value={currentSprintValue ?? BACKLOG_VALUE}
            disabled={isBusy}
            onChange={(e) => void handleMoveSingle(story, e.target.value)}
            className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 hover:border-slate-300 focus:border-blue-600 focus:outline-none cursor-pointer"
          >
            <option value={BACKLOG_VALUE}>Unassigned Backlog</option>
            {knownSprints.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
                {activeSprint === sp ? ' (Active)' : ''}
              </option>
            ))}
          </select>
        </div>
      </li>
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="glass-panel grid grid-cols-2 lg:grid-cols-4 rounded-2xl h-24 animate-pulse" />
        <div className="glass-panel rounded-2xl h-56 animate-pulse" />
        <div className="glass-panel rounded-2xl h-48 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* KPI strip */}
      <div className="glass-panel grid grid-cols-2 lg:grid-cols-4 rounded-2xl divide-y lg:divide-y-0 divide-x-0 lg:divide-x divide-slate-300/40 overflow-hidden">
        <div className="p-5 border-r border-slate-200 lg:border-r-0">
          <p className="text-xs font-medium text-slate-500">
            Unassigned Backlog
          </p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {unassignedAll.length}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {unassignedPoints} pts
            </span>
          </div>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Future Sprints</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {futureAllCount}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {futureAllPoints} pts
            </span>
          </div>
        </div>

        <div className="p-5 border-r border-slate-200 lg:border-r-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 truncate">
              Active{activeSprint ? `: ${activeSprint}` : ''}
            </p>
            <button
              type="button"
              onClick={onOpenBoard}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer"
            >
              Board
            </button>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {activeSprintStories.length}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {activeSprintDonePoints}/{activeSprintPoints} pts done
            </span>
          </div>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Needs Estimate</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-amber-700 font-mono tabular-nums">
              {needsEstimateCount}
            </span>
            <span className="text-xs text-slate-500">off-board</span>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative w-full lg:max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search backlog or future sprints..."
              aria-label="Search backlog stories"
              className="w-full rounded-md border border-slate-200 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear backlog search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as PriorityFilter)
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer"
            >
              <option value="All">All priorities</option>
              {STORY_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="__none__">No priority</option>
            </select>

            <select
              aria-label="Sort backlog stories"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as BacklogSort)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer"
            >
              <option value="priority">Sort: Priority</option>
              <option value="points-desc">Sort: Points (High–Low)</option>
              <option value="points-asc">Sort: Points (Low–High)</option>
              <option value="key">Sort: Story Key</option>
            </select>

            {knownSprints.length > 0 && (
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 pl-1">
                <span className="whitespace-nowrap">Active sprint</span>
                <select
                  aria-label="Active sprint on Kanban board"
                  value={activeSprint ?? ''}
                  onChange={(e) => {
                    if (e.target.value) onSetActiveSprint(e.target.value);
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                >
                  {knownSprints.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => {
                setAddingSprintOpen((prev) => !prev);
                setSprintError(null);
              }}
              className="btn-glass inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Sprint</span>
            </button>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPriorityFilter('All');
                }}
                className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <AnimatePresence>
          {addingSprintOpen && (
            <motion.form
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              onSubmit={handleCreateSprintSubmit}
              className="rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
            >
              <div className="flex-1 min-w-0">
                <input
                  type="text"
                  value={newSprintName}
                  onChange={(e) => {
                    setNewSprintName(e.target.value);
                    setSprintError(null);
                  }}
                  autoFocus
                  maxLength={40}
                  placeholder="Future sprint name (e.g., Sprint 4, Q1 Release)..."
                  aria-label="New future sprint name"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
                {sprintError && (
                  <p className="text-xs text-red-700 mt-1">{sprintError}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  disabled={!newSprintName.trim()}
                  className="btn-chromium px-3.5 py-1.5 text-xs font-medium rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Create Sprint
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingSprintOpen(false);
                    setNewSprintName('');
                    setSprintError(null);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {selectedIds.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="text-xs font-medium text-blue-950 flex items-center gap-2">
                <span className="font-mono tabular-nums">
                  {selectedIds.length} selected
                </span>
                <span aria-hidden="true" className="text-blue-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-blue-800">
                  {selectedPoints} pts
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeSprint && (
                  <button
                    type="button"
                    disabled={isBulkMoving}
                    onClick={() => void handleBulkMove(activeSprint)}
                    className="btn-chromium inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {isBulkMoving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Move to {activeSprint}</span>
                  </button>
                )}
                <select
                  aria-label="Bulk move selected stories to sprint"
                  defaultValue=""
                  disabled={isBulkMoving}
                  onChange={(e) => {
                    const val = e.target.value;
                    e.target.value = '';
                    if (val) void handleBulkMove(val);
                  }}
                  className="text-xs font-medium text-slate-700 bg-white border border-blue-200 rounded-md px-2.5 py-1.5 cursor-pointer"
                >
                  <option value="">Move to...</option>
                  <option value={BACKLOG_VALUE}>Unassigned Backlog</option>
                  {knownSprints.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                      {activeSprint === sp ? ' (Active)' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2 py-1 text-xs font-medium text-blue-800 hover:text-blue-950 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Future Sprints */}
      {futureSprints.length > 0 && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Future Sprints
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {futureSprints.length}{' '}
              {futureSprints.length === 1 ? 'sprint' : 'sprints'} planned
            </span>
          </div>

          {futureSprints.map((group) => {
            const isCollapsed = collapsedSprints[group.name] === true;
            const groupAllChecked =
              group.filtered.length > 0 &&
              group.filtered.every((s) => selectedSet.has(s.id));
            const isAddingHere = inlineAddTarget === group.name;

            return (
              <section
                key={group.name}
                className="glass-panel rounded-2xl overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedSprints((prev) => ({
                          ...prev,
                          [group.name]: !prev[group.name],
                        }))
                      }
                      aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${group.name}`}
                      className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    {!isCollapsed && group.filtered.length > 0 && (
                      <input
                        type="checkbox"
                        checked={groupAllChecked}
                        onChange={() => toggleSelectGroup(group.filtered)}
                        aria-label={`Select all stories in ${group.name}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 cursor-pointer shrink-0"
                      />
                    )}
                    <h3 className="text-sm font-semibold text-slate-900">
                      {group.name}
                    </h3>
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      {group.all.length}{' '}
                      {group.all.length === 1 ? 'story' : 'stories'} ·{' '}
                      {group.pts} pts
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCollapsedSprints((prev) => ({
                          ...prev,
                          [group.name]: false,
                        }));
                        setInlineAddTarget((prev) =>
                          prev === group.name ? null : group.name
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 hover:text-slate-900 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Story</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetActiveSprint(group.name)}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                    >
                      Set Active
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <>
                    {group.filtered.length === 0 ? (
                      <div className="px-5 py-7 text-center">
                        <p className="text-xs text-slate-500">
                          {group.all.length === 0
                            ? `No stories queued for ${group.name} yet.`
                            : `No stories in ${group.name} match your current filters.`}
                        </p>
                      </div>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {group.filtered.map((story) =>
                          renderStoryRow(story, group.name, true)
                        )}
                      </ul>
                    )}

                    {isAddingHere && (
                      <QuickAddRow
                        autoFocus
                        placeholder={`Add story to ${group.name}...`}
                        submitLabel={`Add to ${group.name}`}
                        onCancel={() => setInlineAddTarget(null)}
                        onSubmit={async (payload) => {
                          await onQuickCreateInSprint({
                            ...payload,
                            sprint: group.name,
                          });
                        }}
                      />
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Unassigned Backlog */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {unassignedFiltered.length > 0 && (
              <input
                type="checkbox"
                checked={
                  unassignedFiltered.length > 0 &&
                  unassignedFiltered.every((s) => selectedSet.has(s.id))
                }
                onChange={() => toggleSelectGroup(unassignedFiltered)}
                aria-label="Select all unassigned backlog stories"
                className="h-4 w-4 rounded border-slate-300 text-blue-600 cursor-pointer shrink-0"
              />
            )}
            <div>
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Unassigned Backlog
                </h2>
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  {unassignedAll.length}{' '}
                  {unassignedAll.length === 1 ? 'story' : 'stories'} ·{' '}
                  {unassignedPoints} pts
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Kept off the active Kanban board until you assign them to a
                sprint.
              </p>
            </div>
          </div>
        </div>

        {unassignedFiltered.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              {unassignedAll.length === 0
                ? 'No unassigned backlog stories'
                : 'No backlog stories match your filters'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {unassignedAll.length === 0
                ? 'Capture upcoming work below to keep it separated from your active sprint.'
                : 'Try adjusting your search or priority filter.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {unassignedFiltered.map((story) =>
              renderStoryRow(story, null, true)
            )}
          </ul>
        )}

        <QuickAddRow
          placeholder="Add story to unassigned backlog..."
          submitLabel="Add to Backlog"
          onSubmit={async (payload) => {
            await onQuickCreateInSprint({
              ...payload,
              sprint: null,
            });
          }}
        />
      </section>

      {/* Active Sprint Snapshot (collapsed by default) */}
      {activeSprint && (
        <section className="glass-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActivePreviewExpanded((prev) => !prev)}
              className="flex items-center gap-2 text-left cursor-pointer"
            >
              {activePreviewExpanded ? (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-400" />
              )}
              <span className="text-xs font-semibold text-slate-700">
                Currently on Board: {activeSprint}
              </span>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {activeSprintStories.length}{' '}
                {activeSprintStories.length === 1 ? 'story' : 'stories'} ·{' '}
                {activeSprintPoints} pts
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenBoard}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <span>Open Kanban Board</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {activePreviewExpanded && (
            <div className="border-t border-slate-100">
              {activeSprintStories.length === 0 ? (
                <div className="px-5 py-6 text-xs text-slate-500 text-center">
                  No stories assigned to {activeSprint} yet. Move stories up
                  from your Backlog or Future Sprints above.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {activeSprintStories.map((story) =>
                    renderStoryRow(story, activeSprint, false)
                  )}
                </ul>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
