'use client';

import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import type {
  BoardStage,
  Story,
  StoryPriority,
  StoryStatus,
  StorySubtask,
} from '@/src/lib/types.ts';
import {
  formatShortDate,
  isDueOverdue,
  isDueSoon,
  priorityTextClass,
} from '@/src/lib/format.ts';

interface StoryCardProps {
  story: Story;
  stages: BoardStage[];
  isDragging: boolean;
  isDropTargetBefore: boolean;
  onSelect: (story: Story) => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>, story: Story) => void;
  onDragEnd: () => void;
  onDragOverCard: (e: React.DragEvent<HTMLDivElement>, story: Story) => void;
  onDropOnCard: (e: React.DragEvent<HTMLDivElement>, story: Story) => void;
  onQuickMove: (story: Story, nextStatus: StoryStatus) => void;
  onUpdateSubtasks: (story: Story, subtasks: StorySubtask[]) => Promise<void>;
}

function PriorityLabel({ priority }: { priority: StoryPriority | null }) {
  if (!priority) {
    return null;
  }
  const colorClass = priorityTextClass(priority);
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${colorClass}`}
    >
      {priority === 'High' && <ArrowUp className="w-3 h-3" aria-hidden="true" />}
      {priority === 'Medium' && (
        <Minus className="w-3 h-3" aria-hidden="true" />
      )}
      {priority === 'Low' && (
        <ArrowDown className="w-3 h-3" aria-hidden="true" />
      )}
      <span>{priority}</span>
    </span>
  );
}

export default function StoryCard({
  story,
  stages,
  isDragging,
  isDropTargetBefore,
  onSelect,
  onDragStart,
  onDragEnd,
  onDragOverCard,
  onDropOnCard,
  onQuickMove,
  onUpdateSubtasks,
}: StoryCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const seqRef = useRef(1);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const overdue = isDueOverdue(story.dueDate, story.status, stages);
  const dueSoon = isDueSoon(story.dueDate, story.status, stages);
  const subtasks = story.subtasks ?? [];
  const totalSubtasks = subtasks.length;
  const doneSubtasks = totalSubtasks
    ? subtasks.filter((t) => t.done).length
    : 0;
  const progressPct =
    totalSubtasks > 0 ? Math.round((doneSubtasks / totalSubtasks) * 100) : 0;

  const currentIndex = stages.findIndex((s) => s.name === story.status);
  const nextStage =
    currentIndex >= 0 && currentIndex < stages.length - 1
      ? stages[currentIndex + 1]
      : null;

  const nextLabel = nextStage
    ? nextStage.isDone
      ? 'Done'
      : nextStage.name === 'In Progress'
        ? 'Start'
        : nextStage.name
    : '';

  const handleToggleExpand = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const nextOpen = !expanded;
    setExpanded(nextOpen);
    if (nextOpen && totalSubtasks === 0) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const handleToggleSubtask = async (subtaskId: string) => {
    if (isSaving) return;
    const nextSubtasks = subtasks.map((t) =>
      t.id === subtaskId ? { ...t, done: !t.done } : t
    );
    setIsSaving(true);
    try {
      await onUpdateSubtasks(story, nextSubtasks);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    if (isSaving) return;
    const nextSubtasks = subtasks.filter((t) => t.id !== subtaskId);
    setIsSaving(true);
    try {
      await onUpdateSubtasks(story, nextSubtasks);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed || isSaving || subtasks.length >= 50) return;

    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sub-${story.id}-${Date.now()}-${seqRef.current++}`;

    const nextSubtasks: StorySubtask[] = [
      ...subtasks,
      { id, title: trimmed, done: false },
    ];
    setNewSubtaskTitle('');
    setIsSaving(true);
    try {
      await onUpdateSubtasks(story, nextSubtasks);
    } finally {
      setIsSaving(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className="relative"
      onDragOver={(e) => onDragOverCard(e, story)}
      onDrop={(e) => onDropOnCard(e, story)}
    >
      {isDropTargetBefore && (
        <div
          aria-hidden="true"
          className="h-0.5 bg-stone-900 rounded-full -mt-1.5 mb-1.5 transition-opacity"
        />
      )}

      <div
        draggable={!expanded}
        onDragStart={(e) => onDragStart(e, story)}
        onDragEnd={onDragEnd}
        onClick={() => onSelect(story)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(story);
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={`Edit story ${story.storyKey}: ${story.title}`}
        className={`group glass-card rounded-2xl p-4 text-left ${
          expanded ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        } transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-1 ${
          isDragging ? 'opacity-40 ring-2 ring-stone-500 scale-[0.98]' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-xs text-stone-500 tabular-nums shrink-0">
              {story.storyKey}
            </span>
            {story.priority && (
              <>
                <span aria-hidden="true" className="text-stone-300 text-xs">
                  ·
                </span>
                <PriorityLabel priority={story.priority} />
              </>
            )}
            {story.sprint && (
              <>
                <span aria-hidden="true" className="text-stone-300 text-xs">
                  ·
                </span>
                <span className="text-xs text-stone-500 truncate">
                  {story.sprint}
                </span>
              </>
            )}
          </div>

          {nextStage && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickMove(story, nextStage.name);
              }}
              title={`Move to ${nextStage.name}`}
              aria-label={`Move ${story.storyKey} to ${nextStage.name}`}
              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center gap-1 text-[11px] font-medium text-stone-700 hover:text-stone-950 px-2 py-0.5 rounded-full hover:bg-stone-900/8 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{nextLabel}</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <h3 className="text-sm font-semibold text-stone-900 leading-snug break-words">
          {story.title}
        </h3>

        {story.description && (
          <p className="mt-1.5 text-xs text-stone-600 leading-relaxed line-clamp-2 break-words">
            {story.description}
          </p>
        )}

        <div className="mt-3 pt-2.5 border-t border-stone-900/10 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-stone-600 truncate">
              {story.assignee ? story.assignee : 'Unassigned'}
            </span>
            {story.storyPoints != null && (
              <>
                <span aria-hidden="true" className="text-stone-300 shrink-0">
                  ·
                </span>
                <span className="font-mono tabular-nums text-stone-500 whitespace-nowrap shrink-0">
                  {story.storyPoints} pts
                </span>
              </>
            )}

            {totalSubtasks > 0 ? (
              <>
                <span aria-hidden="true" className="text-stone-300 shrink-0">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleToggleExpand}
                  aria-expanded={expanded}
                  aria-label={`${expanded ? 'Collapse' : 'Expand'} subtasks for ${story.storyKey} (${doneSubtasks} of ${totalSubtasks} complete)`}
                  title={`${doneSubtasks} of ${totalSubtasks} subtasks completed`}
                  className={`inline-flex items-center gap-1 font-mono tabular-nums px-1.5 py-0.5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    expanded
                      ? 'bg-stone-900 text-white'
                      : doneSubtasks === totalSubtasks
                        ? 'text-emerald-700 hover:bg-emerald-600/10'
                        : 'text-stone-600 hover:bg-stone-900/8 hover:text-stone-900'
                  }`}
                >
                  <CheckSquare className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {doneSubtasks}/{totalSubtasks}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${
                      expanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleToggleExpand}
                aria-expanded={expanded}
                aria-label={`Add subtask to ${story.storyKey}`}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center gap-0.5 text-[11px] font-medium text-stone-500 hover:text-stone-900 px-1.5 py-0.5 rounded-md hover:bg-stone-900/8 transition-opacity whitespace-nowrap shrink-0 cursor-pointer ml-0.5"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Subtask</span>
              </button>
            )}
          </div>

          {story.dueDate && (
            <span
              className={`inline-flex items-center gap-1 font-mono tabular-nums whitespace-nowrap shrink-0 ${
                overdue
                  ? 'text-red-700 font-medium'
                  : dueSoon
                    ? 'text-amber-700 font-medium'
                    : 'text-stone-500'
              }`}
            >
              {overdue ? (
                <AlertCircle className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Calendar className="w-3 h-3" aria-hidden="true" />
              )}
              <span>
                {overdue
                  ? `Overdue · ${formatShortDate(story.dueDate)}`
                  : formatShortDate(story.dueDate)}
              </span>
            </span>
          )}
        </div>

        {/* Expandable Inline Subtask Checklist */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="overflow-hidden cursor-default"
            >
              <div className="mt-2.5 pt-2.5 border-t border-stone-900/10 flex flex-col gap-2">
                {/* Progress bar */}
                {totalSubtasks > 0 && (
                  <div className="flex items-center gap-2">
                    <div
                      role="progressbar"
                      aria-valuenow={progressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Subtask completion progress"
                      className="flex-1 h-1 rounded-full bg-stone-900/10 overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          progressPct === 100
                            ? 'bg-emerald-600'
                            : 'bg-stone-900'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-stone-500 shrink-0">
                      {progressPct}%
                    </span>
                  </div>
                )}

                {/* Checklist rows */}
                {totalSubtasks > 0 ? (
                  <ul className="flex flex-col gap-1 max-h-52 overflow-y-auto pr-0.5">
                    {subtasks.map((task) => (
                      <li
                        key={task.id}
                        className="group/item flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-stone-900/5 transition-colors"
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={task.done}
                          aria-label={`Mark "${task.title}" as ${task.done ? 'incomplete' : 'complete'}`}
                          onClick={() => void handleToggleSubtask(task.id)}
                          disabled={isSaving}
                          className={`mt-0.5 w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60 ${
                            task.done
                              ? 'bg-stone-900 border-stone-900 text-white'
                              : 'bg-white/85 border-stone-400/70 hover:border-stone-700'
                          }`}
                        >
                          {task.done && (
                            <Check className="w-2.5 h-2.5" strokeWidth={3} />
                          )}
                        </button>
                        <span
                          onClick={() => void handleToggleSubtask(task.id)}
                          className={`flex-1 text-xs leading-snug break-words cursor-pointer select-none ${
                            task.done
                              ? 'line-through text-stone-400'
                              : 'text-stone-800'
                          }`}
                        >
                          {task.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSubtask(task.id)}
                          disabled={isSaving}
                          aria-label={`Delete subtask "${task.title}"`}
                          className="opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 p-0.5 rounded text-stone-400 hover:text-red-700 transition-opacity shrink-0 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-stone-500 px-1">
                    Break this story down into quick trackable steps.
                  </p>
                )}

                {/* Inline quick-add subtask */}
                {subtasks.length < 50 && (
                  <form
                    onSubmit={(e) => void handleAddSubtask(e)}
                    className="flex items-center gap-1.5 pt-0.5"
                  >
                    <input
                      ref={inputRef}
                      type="text"
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          if (newSubtaskTitle) {
                            setNewSubtaskTitle('');
                          } else {
                            setExpanded(false);
                          }
                        }
                      }}
                      maxLength={240}
                      placeholder="Add subtask..."
                      aria-label={`Add subtask for ${story.storyKey}`}
                      className="flex-1 min-w-0 glass-input rounded-lg px-2 py-1 text-xs text-stone-900 placeholder:text-stone-400"
                    />
                    <button
                      type="submit"
                      disabled={!newSubtaskTitle.trim() || isSaving}
                      aria-label="Add subtask"
                      className="w-6 h-6 rounded-lg bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-35 flex items-center justify-center shrink-0 transition-opacity cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </form>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
