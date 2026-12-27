'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Loader2,
  Minus,
  Trash2,
  X,
} from 'lucide-react';
import {
  STORY_PRIORITIES,
  type BoardStage,
  type Story,
  type StoryPriority,
  type StoryStatus,
} from '@/src/lib/types.ts';
import {
  formatShortDate,
  isDueOverdue,
  priorityRank,
  priorityTextClass,
} from '@/src/lib/format.ts';

interface BulkUpdatePatch {
  status?: StoryStatus;
  sprint?: string | null;
  assignee?: string | null;
  priority?: StoryPriority | null;
}

interface StoriesTableProps {
  stages: BoardStage[];
  stories: Story[];
  knownSprints: string[];
  knownAssignees: string[];
  isLoading: boolean;
  onSelectStory: (story: Story) => void;
  onStatusChange: (story: Story, status: StoryStatus) => void;
  onBulkUpdate: (storyIds: number[], patch: BulkUpdatePatch) => Promise<void>;
  onBulkDelete: (storyIds: number[]) => Promise<void>;
  onCreateStory: () => void;
}

type SortField =
  | 'storyKey'
  | 'title'
  | 'status'
  | 'priority'
  | 'sprint'
  | 'storyPoints'
  | 'assignee'
  | 'dueDate';

const NO_CHANGE = '__keep__';
const BACKLOG_VALUE = '__backlog__';
const UNASSIGNED_VALUE = '__unassigned__';
const CLEAR_PRIORITY_VALUE = '__none__';

export default function StoriesTable({
  stages,
  stories,
  knownSprints,
  knownAssignees,
  isLoading,
  onSelectStory,
  onStatusChange,
  onBulkUpdate,
  onBulkDelete,
  onCreateStory,
}: StoriesTableProps) {
  const [sortField, setSortField] = useState<SortField>('status');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const lastClickedIndexRef = useRef<number | null>(null);

  // Staged bulk edit fields (applied atomically in one request)
  const [bulkStatus, setBulkStatus] = useState<string>(NO_CHANGE);
  const [bulkSprint, setBulkSprint] = useState<string>(NO_CHANGE);
  const [bulkAssignee, setBulkAssignee] = useState<string>(NO_CHANGE);
  const [bulkPriority, setBulkPriority] = useState<string>(NO_CHANGE);

  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const stageOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    stages.forEach((stage, idx) => map.set(stage.name, idx));
    return map;
  }, [stages]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'priority' ? 'desc' : 'asc');
    }
  };

  const sorted = useMemo(() => {
    const copy = [...stories];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'storyKey') {
        cmp = a.id - b.id;
      } else if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title);
      } else if (sortField === 'status') {
        cmp =
          (stageOrderMap.get(a.status) ?? 99) -
            (stageOrderMap.get(b.status) ?? 99) || a.position - b.position;
      } else if (sortField === 'priority') {
        cmp = priorityRank(a.priority) - priorityRank(b.priority);
      } else if (sortField === 'sprint') {
        cmp = (a.sprint ?? 'zzz').localeCompare(b.sprint ?? 'zzz');
      } else if (sortField === 'storyPoints') {
        cmp = (a.storyPoints ?? -1) - (b.storyPoints ?? -1);
      } else if (sortField === 'assignee') {
        cmp = (a.assignee ?? 'zzz').localeCompare(b.assignee ?? 'zzz');
      } else if (sortField === 'dueDate') {
        cmp = (a.dueDate ?? '9999-99-99').localeCompare(
          b.dueDate ?? '9999-99-99'
        );
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [stories, sortField, sortDir, stageOrderMap]);

  const visibleIdSet = useMemo(
    () => new Set(sorted.map((s) => s.id)),
    [sorted]
  );

  const activeSelectedIds = useMemo(
    () => Array.from(selectedIds).filter((id) => visibleIdSet.has(id)),
    [selectedIds, visibleIdSet]
  );

  const activeSelectedPoints = useMemo(() => {
    const idSet = new Set(activeSelectedIds);
    return sorted.reduce(
      (sum, story) => sum + (idSet.has(story.id) ? (story.storyPoints ?? 0) : 0),
      0
    );
  }, [sorted, activeSelectedIds]);

  const allSelected =
    sorted.length > 0 && activeSelectedIds.length === sorted.length;
  const someSelected =
    activeSelectedIds.length > 0 && activeSelectedIds.length < sorted.length;

  const stagedChangeCount =
    (bulkStatus !== NO_CHANGE ? 1 : 0) +
    (bulkSprint !== NO_CHANGE ? 1 : 0) +
    (bulkAssignee !== NO_CHANGE ? 1 : 0) +
    (bulkPriority !== NO_CHANGE ? 1 : 0);

  const resetStagedFields = () => {
    setBulkStatus(NO_CHANGE);
    setBulkSprint(NO_CHANGE);
    setBulkAssignee(NO_CHANGE);
    setBulkPriority(NO_CHANGE);
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
    resetStagedFields();
    setConfirmBulkDelete(false);
  };

  const toggleAll = () => {
    if (allSelected) {
      clearSelection();
    } else {
      setSelectedIds(new Set(sorted.map((s) => s.id)));
      lastClickedIndexRef.current = null;
    }
  };

  const toggleRow = (id: number, index: number, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIndexRef.current !== null) {
        const start = Math.min(lastClickedIndexRef.current, index);
        const end = Math.max(lastClickedIndexRef.current, index);
        const shouldSelect = !prev.has(id);
        for (let i = start; i <= end; i += 1) {
          const rowId = sorted[i]?.id;
          if (rowId === undefined) continue;
          if (shouldSelect) next.add(rowId);
          else next.delete(rowId);
        }
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    lastClickedIndexRef.current = index;
  };

  const applyStagedBulkUpdate = async () => {
    if (activeSelectedIds.length === 0 || stagedChangeCount === 0 || bulkBusy) {
      return;
    }
    const patch: BulkUpdatePatch = {};
    if (bulkStatus !== NO_CHANGE) {
      patch.status = bulkStatus;
    }
    if (bulkSprint !== NO_CHANGE) {
      patch.sprint = bulkSprint === BACKLOG_VALUE ? null : bulkSprint;
    }
    if (bulkAssignee !== NO_CHANGE) {
      patch.assignee = bulkAssignee === UNASSIGNED_VALUE ? null : bulkAssignee;
    }
    if (bulkPriority !== NO_CHANGE) {
      patch.priority =
        bulkPriority === CLEAR_PRIORITY_VALUE
          ? null
          : (bulkPriority as StoryPriority);
    }

    setBulkBusy(true);
    try {
      await onBulkUpdate(activeSelectedIds, patch);
      clearSelection();
    } finally {
      setBulkBusy(false);
    }
  };

  const applyBulkDelete = async () => {
    if (activeSelectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBulkDelete(activeSelectedIds);
      clearSelection();
    } finally {
      setBulkBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-300/40 bg-white/40 h-10" />
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-12 px-4 border-b border-slate-200/50 flex items-center gap-4"
          >
            <div className="h-3 w-12 bg-slate-200/80 rounded" />
            <div className="h-3.5 w-64 bg-slate-200/80 rounded" />
            <div className="h-3 w-20 bg-slate-200/60 rounded ml-auto" />
          </div>
        ))}
      </div>
    );
  }

  if (stories.length === 0) {
    return (
      <div className="glass-panel rounded-2xl py-16 px-6 text-center">
        <h3 className="text-sm font-semibold text-slate-900">
          No stories to display
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          Create your first story or adjust active filters to populate this
          table.
        </p>
        <button
          type="button"
          onClick={onCreateStory}
          className="btn-chromium mt-4 px-4 py-2 text-sm font-medium rounded-lg cursor-pointer"
        >
          New Story
        </button>
      </div>
    );
  }

  const renderSortButton = (
    label: string,
    field: SortField,
    alignRight = false
  ) => (
    <button
      type="button"
      onClick={() => toggleSort(field)}
      className={`inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer ${
        alignRight ? 'ml-auto' : ''
      }`}
    >
      <span>{label}</span>
      <ArrowUpDown className="w-3 h-3 text-slate-400" aria-hidden="true" />
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <AnimatePresence>
        {activeSelectedIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            role="region"
            aria-label="Bulk edit selected stories"
            className="glass-panel rounded-2xl px-4 py-3 flex flex-col gap-3 ring-1 ring-blue-400/40"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs">
                {bulkBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                )}
                <span className="font-semibold text-blue-950 font-mono tabular-nums">
                  {activeSelectedIds.length} selected
                </span>
                <span aria-hidden="true" className="text-blue-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-blue-800">
                  {activeSelectedPoints} pts
                </span>
                <span className="hidden sm:inline text-slate-500">
                  (Shift+click to select a range)
                </span>
              </div>

              <button
                type="button"
                onClick={clearSelection}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear selection</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bulk edit stage"
                value={bulkStatus}
                disabled={bulkBusy}
                onChange={(e) => setBulkStatus(e.target.value)}
                className={`text-xs font-medium bg-white border rounded-md px-2.5 py-1.5 focus:border-blue-600 focus:outline-none cursor-pointer ${
                  bulkStatus !== NO_CHANGE
                    ? 'border-blue-500 text-blue-900 ring-1 ring-blue-500/20'
                    : 'border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <option value={NO_CHANGE}>Stage: No change</option>
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.name}>
                    Stage: {stage.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Bulk edit sprint"
                value={bulkSprint}
                disabled={bulkBusy}
                onChange={(e) => setBulkSprint(e.target.value)}
                className={`text-xs font-medium bg-white border rounded-md px-2.5 py-1.5 focus:border-blue-600 focus:outline-none cursor-pointer ${
                  bulkSprint !== NO_CHANGE
                    ? 'border-blue-500 text-blue-900 ring-1 ring-blue-500/20'
                    : 'border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <option value={NO_CHANGE}>Sprint: No change</option>
                <option value={BACKLOG_VALUE}>Sprint: Backlog (Unassign)</option>
                {knownSprints.map((sp) => (
                  <option key={sp} value={sp}>
                    Sprint: {sp}
                  </option>
                ))}
              </select>

              <select
                aria-label="Bulk edit assignee"
                value={bulkAssignee}
                disabled={bulkBusy}
                onChange={(e) => setBulkAssignee(e.target.value)}
                className={`text-xs font-medium bg-white border rounded-md px-2.5 py-1.5 focus:border-blue-600 focus:outline-none cursor-pointer ${
                  bulkAssignee !== NO_CHANGE
                    ? 'border-blue-500 text-blue-900 ring-1 ring-blue-500/20'
                    : 'border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <option value={NO_CHANGE}>Assignee: No change</option>
                <option value={UNASSIGNED_VALUE}>Assignee: Unassigned</option>
                {knownAssignees.map((person) => (
                  <option key={person} value={person}>
                    Assignee: {person}
                  </option>
                ))}
              </select>

              <select
                aria-label="Bulk edit priority"
                value={bulkPriority}
                disabled={bulkBusy}
                onChange={(e) => setBulkPriority(e.target.value)}
                className={`text-xs font-medium bg-white border rounded-md px-2.5 py-1.5 focus:border-blue-600 focus:outline-none cursor-pointer ${
                  bulkPriority !== NO_CHANGE
                    ? 'border-blue-500 text-blue-900 ring-1 ring-blue-500/20'
                    : 'border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <option value={NO_CHANGE}>Priority: No change</option>
                {STORY_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    Priority: {priority}
                  </option>
                ))}
                <option value={CLEAR_PRIORITY_VALUE}>Priority: None</option>
              </select>

              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                {stagedChangeCount > 0 && (
                  <button
                    type="button"
                    onClick={resetStagedFields}
                    disabled={bulkBusy}
                    className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Reset
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void applyStagedBulkUpdate()}
                  disabled={stagedChangeCount === 0 || bulkBusy}
                  className="btn-chromium inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                >
                  {bulkBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    Apply
                    {stagedChangeCount > 0 ? ` (${stagedChangeCount})` : ''}
                  </span>
                </button>

                {confirmBulkDelete ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void applyBulkDelete()}
                      disabled={bulkBusy}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      disabled={bulkBusy}
                      className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(true)}
                    disabled={bulkBusy}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left min-w-[960px]">
            <thead>
              <tr className="border-b border-slate-300/45 bg-white/45 h-10">
                <th className="pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected;
                    }}
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Select all visible stories"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600/30 cursor-pointer"
                  />
                </th>
                <th className="px-3 font-medium w-24">
                  {renderSortButton('Key', 'storyKey')}
                </th>
                <th className="px-4 font-medium">
                  {renderSortButton('Story Title', 'title')}
                </th>
                <th className="px-4 font-medium w-36">
                  {renderSortButton('Stage', 'status')}
                </th>
                <th className="px-4 font-medium w-28">
                  {renderSortButton('Priority', 'priority')}
                </th>
                <th className="px-4 font-medium w-32">
                  {renderSortButton('Sprint', 'sprint')}
                </th>
                <th className="px-4 font-medium w-24 text-right">
                  {renderSortButton('Points', 'storyPoints', true)}
                </th>
                <th className="px-4 font-medium w-40">
                  {renderSortButton('Assignee', 'assignee')}
                </th>
                <th className="px-4 font-medium w-36 text-right">
                  {renderSortButton('Due Date', 'dueDate', true)}
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((story, idx) => {
                const overdue = isDueOverdue(
                  story.dueDate,
                  story.status,
                  stages
                );
                const isSelected = selectedIds.has(story.id);
                return (
                  <tr
                    key={story.id}
                    onClick={() => onSelectStory(story)}
                    className={`border-b border-slate-100 last:border-b-0 transition-colors cursor-pointer h-11 ${
                      isSelected ? 'bg-blue-50/45' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td
                      className="pl-4 pr-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRow(story.id, idx, e.shiftKey);
                        }}
                        aria-label={`Select ${story.storyKey}`}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600/30 cursor-pointer"
                      />
                    </td>
                    <td className="px-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {story.storyKey}
                    </td>
                    <td className="px-4 text-sm font-medium text-slate-900 max-w-[340px] truncate">
                      {story.title}
                    </td>
                    <td className="px-4" onClick={(e) => e.stopPropagation()}>
                      <select
                        aria-label={`Change stage for ${story.storyKey}`}
                        value={story.status}
                        onChange={(e) =>
                          onStatusChange(story, e.target.value as StoryStatus)
                        }
                        className="text-xs font-medium text-slate-800 bg-transparent border border-slate-200 rounded px-2 py-1 hover:border-slate-300 focus:border-blue-600 focus:outline-none cursor-pointer"
                      >
                        {stages.map((stage) => (
                          <option key={stage.id} value={stage.name}>
                            {stage.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 whitespace-nowrap">
                      {story.priority ? (
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${priorityTextClass(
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
                      ) : (
                        <span className="text-xs text-slate-400">None</span>
                      )}
                    </td>
                    <td className="px-4 text-xs whitespace-nowrap truncate max-w-[140px]">
                      {story.sprint ? (
                        <span className="text-slate-600">{story.sprint}</span>
                      ) : (
                        <span className="text-slate-400">Backlog</span>
                      )}
                    </td>
                    <td className="px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {story.storyPoints != null ? (
                        <span className="text-slate-700 font-medium">
                          {story.storyPoints}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 text-xs text-slate-600 whitespace-nowrap truncate max-w-[160px]">
                      {story.assignee ?? 'Unassigned'}
                    </td>
                    <td className="px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {story.dueDate ? (
                        <span
                          className={`inline-flex items-center justify-end gap-1 ${
                            overdue
                              ? 'text-red-700 font-medium'
                              : 'text-slate-500'
                          }`}
                        >
                          {overdue && (
                            <AlertCircle
                              className="w-3 h-3"
                              aria-hidden="true"
                            />
                          )}
                          <span>{formatShortDate(story.dueDate)}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">None</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
