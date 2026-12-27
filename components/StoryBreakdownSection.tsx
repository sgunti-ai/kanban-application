'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Plus, Sparkles, X } from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import type { StoryPriority, StorySubtask } from '@/src/lib/types.ts';

interface StoryBreakdownSectionProps {
  storyTitle: string;
  storyDescription: string;
  priority: StoryPriority | '';
  storyPoints: string;
  subtasks: StorySubtask[];
  acceptanceCriteria: string[];
  onChangeSubtasks: (next: StorySubtask[]) => void;
  onChangeAcceptanceCriteria: (next: string[]) => void;
}

function createLocalSubtaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `st-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function StoryBreakdownSection({
  storyTitle,
  storyDescription,
  priority,
  storyPoints,
  subtasks,
  acceptanceCriteria,
  onChangeSubtasks,
  onChangeAcceptanceCriteria,
}: StoryBreakdownSectionProps) {
  const [newSubtask, setNewSubtask] = useState('');
  const [newCriterion, setNewCriterion] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [showModeChoice, setShowModeChoice] = useState(false);

  const hasExisting = subtasks.length > 0 || acceptanceCriteria.length > 0;
  const doneCount = subtasks.filter((item) => item.done).length;
  const canGenerate = storyTitle.trim().length > 0 && !isGenerating;

  const handleAddSubtask = () => {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    onChangeSubtasks([
      ...subtasks,
      { id: createLocalSubtaskId(), title: trimmed.slice(0, 240), done: false },
    ]);
    setNewSubtask('');
  };

  const handleToggleSubtask = (id: string) => {
    onChangeSubtasks(
      subtasks.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      )
    );
  };

  const handleEditSubtask = (id: string, title: string) => {
    onChangeSubtasks(
      subtasks.map((item) => (item.id === id ? { ...item, title } : item))
    );
  };

  const handleRemoveSubtask = (id: string) => {
    onChangeSubtasks(subtasks.filter((item) => item.id !== id));
  };

  const handleAddCriterion = () => {
    const trimmed = newCriterion.trim();
    if (!trimmed) return;
    onChangeAcceptanceCriteria([
      ...acceptanceCriteria,
      trimmed.slice(0, 300),
    ]);
    setNewCriterion('');
  };

  const handleEditCriterion = (index: number, value: string) => {
    onChangeAcceptanceCriteria(
      acceptanceCriteria.map((item, idx) => (idx === index ? value : item))
    );
  };

  const handleRemoveCriterion = (index: number) => {
    onChangeAcceptanceCriteria(
      acceptanceCriteria.filter((_, idx) => idx !== index)
    );
  };

  const runGenerate = async (applyMode: 'replace' | 'append') => {
    const trimmedTitle = storyTitle.trim();
    if (!trimmedTitle) {
      setAiError('Enter a story title first so AI knows what to break down.');
      return;
    }

    let parsedPoints: number | null = null;
    if (storyPoints.trim() !== '') {
      const n = Number(storyPoints);
      if (Number.isInteger(n) && n >= 0 && n <= 100) {
        parsedPoints = n;
      }
    }

    setShowModeChoice(false);
    setAiError(null);
    setAiNotice(null);
    setIsGenerating(true);

    try {
      const res = await authFetch('/api/stories/generate-details', {
        method: 'POST',
        body: JSON.stringify({
          title: trimmedTitle,
          description: storyDescription.trim() ? storyDescription.trim() : null,
          priority: priority ? priority : null,
          storyPoints: parsedPoints,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data?.error ??
            'Could not generate subtasks and acceptance criteria. Please try again.'
        );
      }

      const incomingSubtasks: StorySubtask[] = Array.isArray(data.subtasks)
        ? data.subtasks
            .filter(
              (item: unknown): item is StorySubtask =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as StorySubtask).title === 'string' &&
                (item as StorySubtask).title.trim().length > 0
            )
            .map((item: StorySubtask) => ({
              id:
                typeof item.id === 'string' && item.id.trim()
                  ? item.id.trim()
                  : createLocalSubtaskId(),
              title: item.title.trim(),
              done: false,
            }))
        : [];

      const incomingCriteria: string[] = Array.isArray(data.acceptanceCriteria)
        ? data.acceptanceCriteria
            .filter(
              (item: unknown): item is string =>
                typeof item === 'string' && item.trim().length > 0
            )
            .map((item: string) => item.trim())
        : [];

      if (applyMode === 'replace') {
        onChangeSubtasks(incomingSubtasks);
        onChangeAcceptanceCriteria(incomingCriteria);
        setAiNotice(
          `Generated ${incomingSubtasks.length} subtasks and ${incomingCriteria.length} acceptance criteria.`
        );
      } else {
        const existingSubtaskKeys = new Set(
          subtasks.map((s) => s.title.trim().toLowerCase())
        );
        const dedupedSubtasks = incomingSubtasks.filter(
          (s) => !existingSubtaskKeys.has(s.title.toLowerCase())
        );

        const existingCriteriaKeys = new Set(
          acceptanceCriteria.map((c) => c.trim().toLowerCase())
        );
        const dedupedCriteria = incomingCriteria.filter(
          (c) => !existingCriteriaKeys.has(c.toLowerCase())
        );

        onChangeSubtasks([...subtasks, ...dedupedSubtasks]);
        onChangeAcceptanceCriteria([
          ...acceptanceCriteria,
          ...dedupedCriteria,
        ]);
        setAiNotice(
          `Added ${dedupedSubtasks.length} subtasks and ${dedupedCriteria.length} acceptance criteria.`
        );
      }
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to generate suggestions right now.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateClick = () => {
    if (!storyTitle.trim()) {
      setAiError('Enter a story title first so AI knows what to break down.');
      return;
    }
    if (hasExisting) {
      setAiError(null);
      setAiNotice(null);
      setShowModeChoice((prev) => !prev);
      return;
    }
    void runGenerate('replace');
  };

  return (
    <div className="border-t border-slate-200 pt-5 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">
            Subtasks &amp; Acceptance Criteria
          </h3>
          {hasExisting && (
            <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
              {doneCount}/{subtasks.length} subtasks done ·{' '}
              {acceptanceCriteria.length}{' '}
              {acceptanceCriteria.length === 1 ? 'criterion' : 'criteria'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleGenerateClick}
          disabled={!canGenerate}
          title={
            storyTitle.trim()
              ? 'Generate subtasks and acceptance criteria with Gemini AI'
              : 'Enter a story title to enable AI generation'
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 hover:border-blue-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Generating...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Generate with AI</span>
            </>
          )}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {showModeChoice && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
          >
            <span className="text-xs text-slate-700">
              Replace existing items or append new AI suggestions?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void runGenerate('append')}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Append
              </button>
              <button
                type="button"
                onClick={() => void runGenerate('replace')}
                className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors cursor-pointer"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => setShowModeChoice(false)}
                aria-label="Cancel"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}

        {aiError && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 flex items-start justify-between gap-2 text-xs text-red-800"
          >
            <span>{aiError}</span>
            <button
              type="button"
              onClick={() => setAiError(null)}
              aria-label="Dismiss AI error"
              className="p-0.5 text-red-500 hover:text-red-800 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}

        {aiNotice && !aiError && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-800"
          >
            <span>{aiNotice}</span>
            <button
              type="button"
              onClick={() => setAiNotice(null)}
              aria-label="Dismiss notice"
              className="p-0.5 text-emerald-600 hover:text-emerald-900 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtasks */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700">Subtasks</span>
          {subtasks.length > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {doneCount}/{subtasks.length} done
            </span>
          )}
        </div>

        {subtasks.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {subtasks.map((task) => (
              <li
                key={task.id}
                className="group flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600/20"
              >
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={() => handleToggleSubtask(task.id)}
                  aria-label={`Mark subtask "${task.title}" as ${
                    task.done ? 'incomplete' : 'complete'
                  }`}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600/30 shrink-0 cursor-pointer"
                />
                <input
                  type="text"
                  value={task.title}
                  onChange={(e) => handleEditSubtask(task.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                    }
                  }}
                  maxLength={240}
                  aria-label="Subtask title"
                  className={`flex-1 min-w-0 bg-transparent text-xs focus:outline-none ${
                    task.done ? 'line-through text-slate-400' : 'text-slate-800'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => handleRemoveSubtask(task.id)}
                  aria-label={`Remove subtask "${task.title}"`}
                  className="p-1 text-slate-400 hover:text-red-600 opacity-60 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newSubtask}
            onChange={(e) => setNewSubtask(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddSubtask();
              }
            }}
            maxLength={240}
            placeholder="Add a subtask..."
            aria-label="New subtask"
            className="flex-1 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <button
            type="button"
            onClick={handleAddSubtask}
            disabled={!newSubtask.trim()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 hover:text-slate-900 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Acceptance Criteria */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700">
            Acceptance Criteria
          </span>
          {acceptanceCriteria.length > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {acceptanceCriteria.length}
            </span>
          )}
        </div>

        {acceptanceCriteria.length > 0 && (
          <ol className="flex flex-col gap-1.5">
            {acceptanceCriteria.map((criterion, index) => (
              <li
                key={`ac-${index}`}
                className="group flex items-start gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600/20"
              >
                <span className="font-mono text-[11px] tabular-nums text-slate-400 pt-0.5 shrink-0 select-none">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <input
                  type="text"
                  value={criterion}
                  onChange={(e) => handleEditCriterion(index, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                    }
                  }}
                  maxLength={300}
                  aria-label={`Acceptance criterion ${index + 1}`}
                  className="flex-1 min-w-0 bg-transparent text-xs text-slate-800 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveCriterion(index)}
                  aria-label={`Remove acceptance criterion ${index + 1}`}
                  className="p-1 text-slate-400 hover:text-red-600 opacity-60 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ol>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newCriterion}
            onChange={(e) => setNewCriterion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCriterion();
              }
            }}
            maxLength={300}
            placeholder="Add an acceptance criterion..."
            aria-label="New acceptance criterion"
            className="flex-1 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <button
            type="button"
            onClick={handleAddCriterion}
            disabled={!newCriterion.trim()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 hover:text-slate-900 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>
    </div>
  );
}
