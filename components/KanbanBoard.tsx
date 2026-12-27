'use client';

import React, { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import type {
  BoardStage,
  Story,
  StoryStatus,
  StorySubtask,
} from '@/src/lib/types.ts';
import { statusDescription } from '@/src/lib/format.ts';
import StoryCard from './StoryCard.tsx';

interface KanbanBoardProps {
  stages: BoardStage[];
  stories: Story[];
  isLoading: boolean;
  hasActiveFilters: boolean;
  onSelectStory: (story: Story) => void;
  onAddInColumn: (status: StoryStatus) => void;
  onQuickCreate: (status: StoryStatus, title: string) => Promise<void>;
  onMoveStory: (
    storyId: number,
    targetStatus: StoryStatus,
    orderedIds: number[]
  ) => void;
  onUpdateSubtasks: (story: Story, subtasks: StorySubtask[]) => Promise<void>;
  onClearFilters: () => void;
}

export default function KanbanBoard({
  stages,
  stories,
  isLoading,
  hasActiveFilters,
  onSelectStory,
  onAddInColumn,
  onQuickCreate,
  onMoveStory,
  onUpdateSubtasks,
  onClearFilters,
}: KanbanBoardProps) {
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<StoryStatus | null>(
    null
  );
  const [dragOverCardId, setDragOverCardId] = useState<number | null>(null);

  const [quickAddStage, setQuickAddStage] = useState<string | null>(null);
  const [quickAddTitle, setQuickAddTitle] = useState('');
  const [isQuickCreating, setIsQuickCreating] = useState(false);

  const grouped: Record<string, Story[]> = {};
  for (const stage of stages) {
    grouped[stage.name] = [];
  }

  for (const story of stories) {
    if (grouped[story.status]) {
      grouped[story.status].push(story);
    } else if (stages.length > 0) {
      grouped[stages[0].name].push(story);
    }
  }

  for (const stage of stages) {
    grouped[stage.name].sort((a, b) => a.position - b.position || a.id - b.id);
  }

  const resetDragState = () => {
    setDraggingId(null);
    setDragOverColumn(null);
    setDragOverCardId(null);
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    story: Story
  ) => {
    setDraggingId(story.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(story.id));
  };

  const getDraggedStoryId = (e: React.DragEvent): number | null => {
    if (draggingId !== null) return draggingId;
    const raw = e.dataTransfer.getData('text/plain');
    if (/^\d+$/.test(raw)) return Number(raw);
    return null;
  };

  const commitDrop = (
    movedId: number,
    targetStatus: StoryStatus,
    beforeCardId: number | null
  ) => {
    const movedStory = stories.find((s) => s.id === movedId);
    if (!movedStory) return;

    const currentTargetIds = (grouped[targetStatus] ?? [])
      .filter((s) => s.id !== movedId)
      .map((s) => s.id);

    if (beforeCardId !== null) {
      const insertIndex = currentTargetIds.indexOf(beforeCardId);
      if (insertIndex >= 0) {
        currentTargetIds.splice(insertIndex, 0, movedId);
      } else {
        currentTargetIds.push(movedId);
      }
    } else {
      currentTargetIds.push(movedId);
    }

    const originalTargetIds = (grouped[targetStatus] ?? []).map((s) => s.id);
    const sameOrder =
      movedStory.status === targetStatus &&
      originalTargetIds.length === currentTargetIds.length &&
      originalTargetIds.every((id, idx) => id === currentTargetIds[idx]);

    if (!sameOrder) {
      onMoveStory(movedId, targetStatus, currentTargetIds);
    }
  };

  const handleColumnDragOver = (
    e: React.DragEvent<HTMLElement>,
    status: StoryStatus
  ) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== status) {
      setDragOverColumn(status);
    }
  };

  const handleColumnDrop = (
    e: React.DragEvent<HTMLElement>,
    status: StoryStatus
  ) => {
    e.preventDefault();
    const movedId = getDraggedStoryId(e);
    if (movedId !== null) {
      commitDrop(movedId, status, null);
    }
    resetDragState();
  };

  const handleCardDragOver = (
    e: React.DragEvent<HTMLDivElement>,
    targetStory: Story
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== targetStory.status) {
      setDragOverColumn(targetStory.status);
    }
    if (dragOverCardId !== targetStory.id && draggingId !== targetStory.id) {
      setDragOverCardId(targetStory.id);
    }
  };

  const handleCardDrop = (
    e: React.DragEvent<HTMLDivElement>,
    targetStory: Story
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const movedId = getDraggedStoryId(e);
    if (movedId !== null) {
      commitDrop(movedId, targetStory.status, targetStory.id);
    }
    resetDragState();
  };

  const handleQuickMove = (story: Story, nextStatus: StoryStatus) => {
    const nextIds = [...(grouped[nextStatus] ?? []).map((s) => s.id), story.id];
    onMoveStory(story.id, nextStatus, nextIds);
  };

  const submitQuickAdd = async (stageName: string) => {
    const trimmed = quickAddTitle.trim();
    if (!trimmed || isQuickCreating) return;
    setIsQuickCreating(true);
    try {
      await onQuickCreate(stageName, trimmed);
      setQuickAddTitle('');
    } finally {
      setIsQuickCreating(false);
    }
  };

  const useHorizontalScroll = stages.length > 4;
  const gridClass =
    stages.length <= 2
      ? 'grid grid-cols-1 md:grid-cols-2 gap-4 items-start'
      : stages.length === 3
        ? 'grid grid-cols-1 md:grid-cols-3 gap-4 items-start'
        : stages.length === 4
          ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start'
          : 'flex gap-4 items-start overflow-x-auto pb-3';

  if (isLoading) {
    return (
      <div className={gridClass} aria-label="Loading board columns">
        {stages.map((stage) => (
          <div
            key={stage.id}
            className={`glass-column rounded-2xl p-3.5 ${
              useHorizontalScroll ? 'w-[300px] shrink-0' : ''
            }`}
          >
            <div className="flex items-center justify-between px-1 mb-3.5">
              <div className="h-4 w-24 rounded bg-white/70" />
              <div className="h-4 w-6 rounded bg-white/60" />
            </div>
            <div className="flex flex-col gap-3">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="glass-card rounded-xl p-4"
                >
                  <div className="h-3 w-16 rounded bg-slate-200/70 mb-3" />
                  <div className="h-4 w-4/5 rounded bg-slate-200/90 mb-2" />
                  <div className="h-3 w-full rounded bg-slate-200/60 mb-1.5" />
                  <div className="mt-4 pt-2.5 border-t border-slate-200/60 flex justify-between">
                    <div className="h-3 w-20 rounded bg-slate-200/60" />
                    <div className="h-3 w-14 rounded bg-slate-200/60" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={gridClass}>
      {stages.map((stage) => {
        const status = stage.name;
        const items = grouped[status] ?? [];
        const isColumnHighlighted =
          dragOverColumn === status && draggingId !== null;
        const isQuickAdding = quickAddStage === status;

        return (
          <section
            key={stage.id}
            aria-label={`${status} column`}
            onDragOver={(e) => handleColumnDragOver(e, status)}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                if (dragOverColumn === status) {
                  setDragOverColumn(null);
                }
                setDragOverCardId(null);
              }
            }}
            onDrop={(e) => handleColumnDrop(e, status)}
            className={`rounded-2xl p-3 transition-all duration-150 min-h-[340px] flex flex-col ${
              useHorizontalScroll ? 'w-[300px] shrink-0' : ''
            } ${isColumnHighlighted ? 'glass-column-drop' : 'glass-column'}`}
          >
            <div className="flex items-center justify-between gap-2 px-1 pb-2.5 mb-2.5 border-b border-stone-900/10">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    {status}
                  </h2>
                  <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                    {items.length}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {statusDescription(status, stages)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setQuickAddStage(isQuickAdding ? null : status);
                  setQuickAddTitle('');
                }}
                aria-label={`Quick add story to ${status}`}
                title={`Quick add story to ${status}`}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/75 transition-colors shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {isQuickAdding && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitQuickAdd(status);
                }}
                className="mb-2.5 glass-card rounded-2xl p-2.5 flex flex-col gap-2 ring-1 ring-stone-900/25"
              >
                <input
                  type="text"
                  autoFocus
                  value={quickAddTitle}
                  onChange={(e) => setQuickAddTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setQuickAddStage(null);
                      setQuickAddTitle('');
                    }
                  }}
                  maxLength={160}
                  placeholder={`New story in ${status}...`}
                  aria-label={`Quick story title for ${status}`}
                  className="w-full text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none px-1 py-0.5"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAddStage(null);
                      setQuickAddTitle('');
                      onAddInColumn(status);
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                  >
                    Full form
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddStage(null);
                        setQuickAddTitle('');
                      }}
                      aria-label="Cancel quick add"
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="submit"
                      disabled={!quickAddTitle.trim() || isQuickCreating}
                      className="btn-chromium inline-flex items-center gap-1 px-3 py-1 text-[11px] font-medium rounded-full disabled:opacity-50 cursor-pointer"
                    >
                      {isQuickCreating && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="flex flex-col gap-2.5 flex-1">
              {items.length === 0 ? (
                <div className="flex-1 rounded-2xl border border-dashed border-stone-900/20 bg-white/30 backdrop-blur-sm p-5 flex flex-col items-center justify-center text-center min-h-[150px]">
                  <p className="text-xs font-medium text-stone-800">
                    {hasActiveFilters
                      ? `No matching stories in ${status}`
                      : `No stories in ${status}`}
                  </p>
                  <p className="text-xs text-stone-600 mt-1 max-w-[200px]">
                    {hasActiveFilters
                      ? 'Adjust your filters or add a new story here.'
                      : 'Drag a story into this column or add one above.'}
                  </p>
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="mt-3 text-xs font-medium text-stone-900 hover:underline cursor-pointer"
                    >
                      Clear filters
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddStage(status);
                        setQuickAddTitle('');
                      }}
                      className="btn-glass mt-3 inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium rounded-full cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add story</span>
                    </button>
                  )}
                </div>
              ) : (
                items.map((story) => (
                  <StoryCard
                    key={story.id}
                    story={story}
                    stages={stages}
                    isDragging={draggingId === story.id}
                    isDropTargetBefore={
                      draggingId !== null && dragOverCardId === story.id
                    }
                    onSelect={onSelectStory}
                    onDragStart={handleDragStart}
                    onDragEnd={resetDragState}
                    onDragOverCard={handleCardDragOver}
                    onDropOnCard={handleCardDrop}
                    onQuickMove={handleQuickMove}
                    onUpdateSubtasks={onUpdateSubtasks}
                  />
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
