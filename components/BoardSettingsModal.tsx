'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import type {
  BoardStage,
  Story,
  WorkspaceDetails,
  WorkspaceSummary,
} from '@/src/lib/types.ts';

interface BoardSettingsModalProps {
  isOpen: boolean;
  workspace: WorkspaceSummary;
  stories: Story[];
  onClose: () => void;
  onWorkspaceUpdated: (updated: WorkspaceDetails) => void;
  onOpenFullSettings: () => void;
  onNotice: (message: string) => void;
}

const QUICK_STAGE_PRESETS = [
  { name: 'Review', description: 'Ready for QA or peer review' },
  { name: 'QA', description: 'Verification and testing' },
  { name: 'Blocked', description: 'Waiting on external dependency' },
];

function BoardSettingsModalForm({
  workspace,
  stories,
  onClose,
  onWorkspaceUpdated,
  onOpenFullSettings,
  onNotice,
}: Omit<BoardSettingsModalProps, 'isOpen'>) {
  const [draftStages, setDraftStages] = useState<BoardStage[]>(() =>
    workspace.stages.map((s) => ({ ...s }))
  );
  const [stageMappings, setStageMappings] = useState<Record<string, string>>(
    {}
  );
  const [newStageName, setNewStageName] = useState('');
  const [newStageDesc, setNewStageDesc] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const newStageInputRef = useRef<HTMLInputElement>(null);
  const stageSeqRef = useRef(1);
  const canManage = workspace.role === 'owner' || workspace.role === 'admin';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isSaving]);

  const storyCountByStage = (stageName: string) =>
    stories.filter((s) => s.status === stageName).length;

  const originalStoryCount = (stageId: string) => {
    const original = workspace.stages.find((s) => s.id === stageId);
    if (!original) return 0;
    return storyCountByStage(original.name);
  };

  const addStage = (name: string, description: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (draftStages.length >= 8) {
      setError('A board can have at most 8 workflow stages.');
      return;
    }
    if (
      draftStages.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      setError(`A stage named "${trimmed}" already exists.`);
      return;
    }
    setError(null);
    const baseSlug =
      trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || 'stage';
    let id = baseSlug;
    while (draftStages.some((s) => s.id === id)) {
      id = `${baseSlug}-${stageSeqRef.current++}`;
    }
    const doneIdx = draftStages.findIndex((s) => s.isDone);
    const nextStage: BoardStage = {
      id,
      name: trimmed.slice(0, 36),
      description: description.trim().slice(0, 100),
      isDone: false,
    };
    const nextList = [...draftStages];
    if (doneIdx >= 0) {
      nextList.splice(doneIdx, 0, nextStage);
    } else {
      nextList.push(nextStage);
    }
    setDraftStages(nextList);
    setNewStageName('');
    setNewStageDesc('');
  };

  const handleRenameStage = (id: string, nextName: string) => {
    const prevStage = draftStages.find((s) => s.id === id);
    if (!prevStage) return;
    const oldName = prevStage.name;
    setDraftStages((prev) =>
      prev.map((s) => (s.id === id ? { ...s, name: nextName } : s))
    );
    const original = workspace.stages.find((s) => s.id === id);
    if (original && nextName.trim()) {
      setStageMappings((prev) => ({
        ...prev,
        [original.name]: nextName.trim(),
      }));
    } else if (oldName && nextName.trim()) {
      setStageMappings((prev) => ({ ...prev, [oldName]: nextName.trim() }));
    }
  };

  const handleMoveStage = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= draftStages.length) return;
    const copy = [...draftStages];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, item);
    setDraftStages(copy);
  };

  const handleRemoveStage = (id: string) => {
    if (draftStages.length <= 2) {
      setError('At least 2 workflow stages are required.');
      return;
    }
    const target = draftStages.find((s) => s.id === id);
    const remaining = draftStages.filter((s) => s.id !== id);
    if (target) {
      const original = workspace.stages.find((s) => s.id === id);
      const fallbackName = remaining[0]?.name ?? 'To Do';
      if (original) {
        setStageMappings((prev) => ({
          ...prev,
          [original.name]: fallbackName,
        }));
      }
    }
    if (!remaining.some((s) => s.isDone)) {
      remaining[remaining.length - 1] = {
        ...remaining[remaining.length - 1],
        isDone: true,
      };
    }
    setError(null);
    setDraftStages(remaining);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || isSaving) return;

    const trimmedStages = draftStages.map((s) => ({
      ...s,
      name: s.name.trim(),
      description: s.description.trim(),
    }));

    if (trimmedStages.some((s) => !s.name)) {
      setError('Every workflow stage needs a name.');
      return;
    }

    const lowerSet = new Set(trimmedStages.map((s) => s.name.toLowerCase()));
    if (lowerSet.size !== trimmedStages.length) {
      setError('Stage names must be unique.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const res = await authFetch(`/api/workspaces/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stages: trimmedStages,
          stageMappings,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not save board stages.');
      }
      onWorkspaceUpdated(data.workspace);
      onNotice('Board stages updated');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save board stages.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const availablePresets = QUICK_STAGE_PRESETS.filter(
    (preset) =>
      !draftStages.some(
        (s) => s.name.toLowerCase() === preset.name.toLowerCase()
      )
  );

  const removedOriginalStages = workspace.stages.filter(
    (orig) => !draftStages.some((d) => d.id === orig.id)
  );

  const hasChanges =
    JSON.stringify(
      draftStages.map((s) => ({
        id: s.id,
        name: s.name.trim(),
        description: s.description.trim(),
        isDone: s.isDone,
      }))
    ) !==
    JSON.stringify(
      workspace.stages.map((s) => ({
        id: s.id,
        name: s.name.trim(),
        description: s.description.trim(),
        isDone: s.isDone,
      }))
    );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="board-settings-modal-title"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={() => {
          if (!isSaving) onClose();
        }}
        className="fixed inset-0 bg-slate-900/25 backdrop-blur-xs"
      />

      <motion.form
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 6 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        onSubmit={handleSave}
        className="glass-modal relative z-10 w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-300/45 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2
              id="board-settings-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              Board Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize, reorder, add, or remove workflow columns for{' '}
              <span className="font-medium text-slate-700">
                {workspace.name}
              </span>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close board settings"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-red-800"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="p-0.5 text-red-600 hover:text-red-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!canManage && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              You have member access. Only workspace owners and admins can
              modify board stages.
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2.5">
              <p className="text-xs font-semibold text-slate-700">
                Workflow Stages
              </p>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {draftStages.length} / 8 columns
              </span>
            </div>

            <ul className="flex flex-col gap-2">
              {draftStages.map((stage, index) => {
                const count = originalStoryCount(stage.id);
                return (
                  <li
                    key={stage.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5"
                  >
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={!canManage || index === 0}
                        onClick={() => handleMoveStage(index, -1)}
                        aria-label={`Move ${stage.name} up`}
                        title="Move left"
                        className="p-1 text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          !canManage || index === draftStages.length - 1
                        }
                        onClick={() => handleMoveStage(index, 1)}
                        aria-label={`Move ${stage.name} down`}
                        title="Move right"
                        className="p-1 text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={stage.name}
                        disabled={!canManage}
                        onChange={(e) =>
                          handleRenameStage(stage.id, e.target.value)
                        }
                        maxLength={36}
                        aria-label="Stage name"
                        placeholder="Stage name"
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 disabled:bg-slate-100 disabled:text-slate-600 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      />
                      <input
                        type="text"
                        value={stage.description}
                        disabled={!canManage}
                        onChange={(e) =>
                          setDraftStages((prev) =>
                            prev.map((s) =>
                              s.id === stage.id
                                ? { ...s, description: e.target.value }
                                : s
                            )
                          )
                        }
                        maxLength={100}
                        placeholder="Column hint..."
                        aria-label="Stage description"
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      />
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-1 sm:pl-0">
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 whitespace-nowrap">
                        {count} {count === 1 ? 'story' : 'stories'}
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 whitespace-nowrap cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stage.isDone}
                          disabled={!canManage}
                          onChange={(e) =>
                            setDraftStages((prev) =>
                              prev.map((s) =>
                                s.id === stage.id
                                  ? { ...s, isDone: e.target.checked }
                                  : s
                              )
                            )
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 cursor-pointer"
                        />
                        <span>Done</span>
                      </label>
                      {canManage && (
                        <button
                          type="button"
                          disabled={draftStages.length <= 2}
                          onClick={() => handleRemoveStage(stage.id)}
                          aria-label={`Remove ${stage.name} stage`}
                          title="Remove stage"
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {removedOriginalStages.length > 0 && canManage && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-3 flex flex-col gap-2">
              <p className="text-xs font-medium text-amber-900">
                Reassign stories from removed stages
              </p>
              {removedOriginalStages.map((orig) => {
                const count = storyCountByStage(orig.name);
                const mappedTarget =
                  stageMappings[orig.name] &&
                  draftStages.some((d) => d.name === stageMappings[orig.name])
                    ? stageMappings[orig.name]
                    : (draftStages[0]?.name ?? '');
                return (
                  <div
                    key={orig.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800"
                  >
                    <span>
                      <span className="font-medium">{orig.name}</span>{' '}
                      <span className="font-mono tabular-nums">
                        ({count} {count === 1 ? 'story' : 'stories'})
                      </span>{' '}
                      →
                    </span>
                    <select
                      aria-label={`Move stories from ${orig.name} to`}
                      value={mappedTarget}
                      onChange={(e) =>
                        setStageMappings((prev) => ({
                          ...prev,
                          [orig.name]: e.target.value,
                        }))
                      }
                      className="rounded border border-amber-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 cursor-pointer"
                    >
                      {draftStages.map((target) => (
                        <option key={target.id} value={target.name}>
                          {target.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}

          {canManage && (
            <div className="pt-4 border-t border-slate-100 flex flex-col gap-3">
              {availablePresets.length > 0 && draftStages.length < 8 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Quick add:</span>
                  {availablePresets.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => addStage(preset.name, preset.description)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-blue-300 hover:text-blue-700 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  ref={newStageInputRef}
                  type="text"
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addStage(newStageName, newStageDesc);
                    }
                  }}
                  maxLength={36}
                  placeholder="New stage name..."
                  aria-label="New stage name"
                  className="flex-1 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  value={newStageDesc}
                  onChange={(e) => setNewStageDesc(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addStage(newStageName, newStageDesc);
                    }
                  }}
                  maxLength={100}
                  placeholder="Short description (optional)"
                  aria-label="New stage description"
                  className="flex-1 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => addStage(newStageName, newStageDesc)}
                  disabled={!newStageName.trim() || draftStages.length >= 8}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Stage</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-300/45 bg-white/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullSettings();
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
          >
            Members &amp; workspace settings
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="btn-glass px-3.5 py-2 text-xs font-medium rounded-lg cursor-pointer"
            >
              {canManage ? 'Cancel' : 'Close'}
            </button>
            {canManage && (
              <button
                type="submit"
                disabled={isSaving || !hasChanges}
                className="btn-chromium inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isSaving ? 'Saving...' : 'Save Stages'}</span>
              </button>
            )}
          </div>
        </div>
      </motion.form>
    </div>
  );
}

export default function BoardSettingsModal({
  isOpen,
  workspace,
  stories,
  onClose,
  onWorkspaceUpdated,
  onOpenFullSettings,
  onNotice,
}: BoardSettingsModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <BoardSettingsModalForm
          key={`${workspace.id}-${workspace.stages.map((s) => `${s.id}:${s.name}:${s.isDone}`).join('|')}`}
          workspace={workspace}
          stories={stories}
          onClose={onClose}
          onWorkspaceUpdated={onWorkspaceUpdated}
          onOpenFullSettings={onOpenFullSettings}
          onNotice={onNotice}
        />
      )}
    </AnimatePresence>
  );
}
