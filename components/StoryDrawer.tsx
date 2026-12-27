'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckSquare,
  FileText,
  Loader2,
  MessageSquare,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import {
  STORY_POINT_OPTIONS,
  STORY_PRIORITIES,
  type BoardStage,
  type Story,
  type StoryInput,
  type StoryPriority,
  type StoryStatus,
  type StorySubtask,
} from '@/src/lib/types.ts';
import StoryActivitySection from './StoryActivitySection.tsx';
import StoryBreakdownSection from './StoryBreakdownSection.tsx';

interface StoryDrawerProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  stages: BoardStage[];
  initialStatus?: StoryStatus;
  initialSprint?: string | null;
  story?: Story | null;
  knownAssignees: string[];
  knownSprints: string[];
  onClose: () => void;
  onSave: (input: StoryInput, existingId?: number) => Promise<void>;
  onDelete: (storyId: number) => Promise<void>;
}

function StoryDrawerForm({
  mode,
  stages,
  initialStatus,
  initialSprint,
  story,
  knownAssignees,
  knownSprints,
  onClose,
  onSave,
  onDelete,
}: Omit<StoryDrawerProps, 'isOpen'>) {
  const defaultStage = stages[0]?.name ?? 'To Do';
  const [title, setTitle] = useState(
    mode === 'edit' && story ? story.title : ''
  );
  const [description, setDescription] = useState(
    mode === 'edit' && story ? (story.description ?? '') : ''
  );
  const [status, setStatus] = useState<StoryStatus>(
    mode === 'edit' && story ? story.status : (initialStatus ?? defaultStage)
  );
  const [assignee, setAssignee] = useState(
    mode === 'edit' && story ? (story.assignee ?? '') : ''
  );
  const [priority, setPriority] = useState<StoryPriority | ''>(
    mode === 'edit' && story ? (story.priority ?? '') : 'Medium'
  );
  const [sprint, setSprint] = useState(
    mode === 'edit' && story ? (story.sprint ?? '') : (initialSprint ?? '')
  );
  const [storyPoints, setStoryPoints] = useState<string>(
    mode === 'edit' && story && story.storyPoints != null
      ? String(story.storyPoints)
      : ''
  );
  const [dueDate, setDueDate] = useState(
    mode === 'edit' && story ? (story.dueDate ?? '') : ''
  );
  const [subtasks, setSubtasks] = useState<StorySubtask[]>(
    mode === 'edit' && story ? (story.subtasks ?? []) : []
  );
  const [acceptanceCriteria, setAcceptanceCriteria] = useState<string[]>(
    mode === 'edit' && story ? (story.acceptanceCriteria ?? []) : []
  );
  const [activeTab, setActiveTab] = useState<'details' | 'checklist' | 'activity'>('details');
  const [isAssisting, setIsAssisting] = useState(false);
  const [assistError, setAssistError] = useState<string | null>(null);
  const [assistResult, setAssistResult] = useState<{
    polishedDescription: string;
    suggestedPoints: number;
    rationale: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const titleInputRef = useRef<HTMLInputElement>(null);

  const totalChecklistItems = subtasks.length + acceptanceCriteria.length;
  const doneSubtasksCount = subtasks.filter((item) => item.done).length;

  const handleRunAssist = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle || isAssisting) return;
    setAssistError(null);
    setAssistResult(null);
    setIsAssisting(true);
    try {
      const res = await authFetch('/api/stories/assist', {
        method: 'POST',
        body: JSON.stringify({
          title: trimmedTitle,
          description: description.trim() ? description.trim() : null,
          priority: priority ? priority : null,
          subtasks: subtasks.map((s) => s.title).filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data?.error ?? 'Could not polish description and estimate points.'
        );
      }
      setAssistResult({
        polishedDescription: data.polishedDescription,
        suggestedPoints: data.suggestedPoints,
        rationale: data.rationale ?? '',
      });
    } catch (err) {
      setAssistError(
        err instanceof Error ? err.message : 'Unable to run AI assist.'
      );
    } finally {
      setIsAssisting(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setActiveTab('details');
      setError('Please enter a story title.');
      window.setTimeout(() => titleInputRef.current?.focus(), 40);
      return;
    }

    let parsedPoints: number | null = null;
    if (storyPoints.trim() !== '') {
      const n = Number(storyPoints);
      if (!Number.isInteger(n) || n < 0 || n > 100) {
        setActiveTab('details');
        setError('Story points must be a whole number between 0 and 100.');
        return;
      }
      parsedPoints = n;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSave(
        {
          title: trimmedTitle,
          description: description.trim() ? description.trim() : null,
          status,
          assignee: assignee.trim() ? assignee.trim() : null,
          priority: priority ? priority : null,
          sprint: sprint.trim() ? sprint.trim() : null,
          storyPoints: parsedPoints,
          dueDate: dueDate ? dueDate : null,
          subtasks: subtasks
            .map((item) => ({ ...item, title: item.title.trim() }))
            .filter((item) => item.title.length > 0),
          acceptanceCriteria: acceptanceCriteria
            .map((item) => item.trim())
            .filter((item) => item.length > 0),
        },
        mode === 'edit' && story ? story.id : undefined
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save the story. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!story) return;
    setError(null);
    setIsDeleting(true);
    try {
      await onDelete(story.id);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not delete the story. Please try again.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-drawer-heading"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/25 backdrop-blur-xs"
      />

      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="glass-modal relative w-full max-w-xl h-full border-l border-white/80 flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-300/45 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="story-drawer-heading"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {mode === 'create'
                ? 'New Story'
                : `Edit ${story?.storyKey ?? 'Story'}`}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Story sections"
          className="px-6 border-b border-slate-300/40 bg-white/35 flex items-center gap-1 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'details'}
            onClick={() => setActiveTab('details')}
            className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'details'
                ? 'text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Details</span>
            {activeTab === 'details' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'checklist'}
            onClick={() => setActiveTab('checklist')}
            className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'checklist'
                ? 'text-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Checklist &amp; AI</span>
            {totalChecklistItems > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {subtasks.length > 0
                  ? `${doneSubtasksCount}/${subtasks.length}`
                  : acceptanceCriteria.length}
              </span>
            )}
            {activeTab === 'checklist' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t" />
            )}
          </button>

          {mode === 'edit' && story && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'activity'}
              onClick={() => setActiveTab('activity')}
              className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'activity'
                  ? 'text-blue-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Activity</span>
              {activeTab === 'activity' && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t" />
              )}
            </button>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 flex flex-col"
        >
          <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {activeTab === 'details' && (
            <div className="flex flex-col gap-5">

          <div>
            <label
              htmlFor="story-title"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Title <span className="text-red-600">*</span>
            </label>
            <input
              ref={titleInputRef}
              id="story-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              placeholder="Summarize the story goal..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="story-description"
                className="block text-sm font-medium text-slate-800"
              >
                Description
              </label>
              <button
                type="button"
                onClick={() => void handleRunAssist()}
                disabled={!title.trim() || isAssisting}
                title={
                  title.trim()
                    ? 'Polish description and suggest story points with AI'
                    : 'Enter a story title first'
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
              >
                {isAssisting ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Refining...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>Polish &amp; Estimate</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id="story-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Add context, goal, or scope..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 resize-y"
            />
            {assistError && (
              <div
                role="alert"
                className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 flex items-start justify-between gap-2"
              >
                <span>{assistError}</span>
                <button
                  type="button"
                  onClick={() => setAssistError(null)}
                  className="p-0.5 text-red-500 hover:text-red-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {assistResult && (
              <div className="mt-2.5 rounded-lg border border-blue-200 bg-blue-50/50 p-3 flex flex-col gap-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-blue-900">
                      AI Suggestion ·{' '}
                      <span className="font-mono tabular-nums">
                        {assistResult.suggestedPoints} pts
                      </span>
                    </p>
                    {assistResult.rationale && (
                      <p className="text-slate-600 mt-0.5">
                        {assistResult.rationale}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAssistResult(null)}
                    aria-label="Dismiss AI suggestion"
                    className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-slate-800 bg-white rounded border border-blue-100 p-2.5 leading-relaxed">
                  {assistResult.polishedDescription}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDescription(assistResult.polishedDescription);
                      setStoryPoints(String(assistResult.suggestedPoints));
                      setAssistResult(null);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 cursor-pointer"
                  >
                    Apply Both
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDescription(assistResult.polishedDescription)
                    }
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                  >
                    Use Description
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setStoryPoints(String(assistResult.suggestedPoints))
                    }
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                  >
                    Use {assistResult.suggestedPoints} pts
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800 mb-1.5">
              Stage <span className="text-red-600">*</span>
            </span>
            <div
              className="grid gap-1 p-1 rounded-md bg-slate-100"
              style={{
                gridTemplateColumns: `repeat(${Math.min(Math.max(stages.length, 1), 4)}, minmax(0, 1fr))`,
              }}
            >
              {stages.map((stage) => {
                const option = stage.name;
                const active = status === option;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setStatus(option)}
                    className={`py-2 px-2 text-xs font-medium rounded transition-colors truncate cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="story-assignee"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Assignee
              </label>
              <input
                id="story-assignee"
                type="text"
                list="known-assignees-list"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                maxLength={100}
                placeholder="e.g. Maya Patel"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <datalist id="known-assignees-list">
                {knownAssignees.map((person) => (
                  <option key={person} value={person} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="story-due-date"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Due Date
              </label>
              <input
                id="story-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="story-sprint"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Sprint
            </label>
            <input
              id="story-sprint"
              type="text"
              list="known-sprints-list"
              value={sprint}
              onChange={(e) => setSprint(e.target.value)}
              maxLength={60}
              placeholder="Leave blank for Backlog, or e.g. Sprint 2"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <datalist id="known-sprints-list">
              {knownSprints.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800 mb-1.5">
              Story Points
            </span>
            <div className="grid grid-cols-7 gap-1 p-1 rounded-md bg-slate-100">
              <button
                type="button"
                onClick={() => setStoryPoints('')}
                className={`py-2 px-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  storyPoints === ''
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                None
              </button>
              {STORY_POINT_OPTIONS.map((pts) => {
                const valueStr = String(pts);
                const active = storyPoints === valueStr;
                return (
                  <button
                    key={pts}
                    type="button"
                    onClick={() => setStoryPoints(valueStr)}
                    className={`py-2 px-1 text-xs font-mono tabular-nums font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {pts}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800 mb-1.5">
              Priority
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-slate-100">
              <button
                type="button"
                onClick={() => setPriority('')}
                className={`py-2 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  priority === ''
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                None
              </button>
              {STORY_PRIORITIES.map((option) => {
                const active = priority === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setPriority(option)}
                    className={`py-2 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          </div>
          )}

          {activeTab === 'checklist' && (
            <div className="[&>div]:border-t-0 [&>div]:pt-0">
              <StoryBreakdownSection
                storyTitle={title}
                storyDescription={description}
                priority={priority}
                storyPoints={storyPoints}
                subtasks={subtasks}
                acceptanceCriteria={acceptanceCriteria}
                onChangeSubtasks={setSubtasks}
                onChangeAcceptanceCriteria={setAcceptanceCriteria}
              />
            </div>
          )}

          {activeTab === 'activity' && mode === 'edit' && story && (
            <div className="[&>section]:border-t-0 [&>section]:pt-0">
              <StoryActivitySection
                storyId={story.id}
                storyUpdatedAt={story.updatedAt}
              />
            </div>
          )}
          </div>

          <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-col gap-3 shrink-0">
            {mode === 'edit' && story && confirmingDelete && (
              <div className="rounded-md bg-red-50 border border-red-200 p-3 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-red-900">
                  Delete {story.storyKey} permanently?
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={isDeleting}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteConfirm}
                    disabled={isDeleting}
                    className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <div>
                {mode === 'edit' && story && !confirmingDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSaving || isDeleting}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isDeleting}
                  className="btn-chromium px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {isSaving
                    ? mode === 'create'
                      ? 'Creating...'
                      : 'Saving...'
                    : mode === 'create'
                      ? 'Create Story'
                      : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

export default function StoryDrawer({
  isOpen,
  mode,
  stages,
  initialStatus,
  initialSprint,
  story,
  knownAssignees,
  knownSprints,
  onClose,
  onSave,
  onDelete,
}: StoryDrawerProps) {
  const formKey = `${mode}-${story?.id ?? `${initialStatus ?? stages[0]?.name ?? 'default'}-${initialSprint ?? 'none'}`}`;
  return (
    <AnimatePresence>
      {isOpen && (
        <StoryDrawerForm
          key={formKey}
          mode={mode}
          stages={stages}
          initialStatus={initialStatus}
          initialSprint={initialSprint}
          story={story}
          knownAssignees={knownAssignees}
          knownSprints={knownSprints}
          onClose={onClose}
          onSave={onSave}
          onDelete={onDelete}
        />
      )}
    </AnimatePresence>
  );
}
