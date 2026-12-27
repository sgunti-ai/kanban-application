'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Activity,
  MessageSquare,
  Pencil,
  Send,
  Trash2,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import type { StoryActivityItem } from '@/src/lib/types.ts';
import { formatRelativeTime, getInitials } from '@/src/lib/format.ts';

type ActivityFilter = 'all' | 'comment' | 'activity';

interface StoryActivitySectionProps {
  storyId: number;
  storyUpdatedAt: string;
}

export default function StoryActivitySection({
  storyId,
  storyUpdatedAt,
}: StoryActivitySectionProps) {
  const [items, setItems] = useState<StoryActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [draft, setDraft] = useState('');
  const [isPosting, setIsPosting] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [isDeletingId, setIsDeletingId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadActivity = async () => {
      try {
        const res = await authFetch(`/api/stories/${storyId}/comments`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(data?.error ?? 'Unable to load activity.');
        }
        setItems(Array.isArray(data.items) ? data.items : []);
        setLoadError(null);
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load activity right now.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadActivity();

    return () => {
      cancelled = true;
    };
  }, [storyId, storyUpdatedAt]);

  const counts = useMemo(() => {
    let comments = 0;
    let activity = 0;
    for (const item of items) {
      if (item.entryType === 'comment') comments += 1;
      else activity += 1;
    }
    return { all: items.length, comment: comments, activity };
  }, [items]);

  const visibleItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((item) => item.entryType === filter);
  }, [items, filter]);

  const handlePostComment = async () => {
    const trimmed = draft.trim();
    if (!trimmed || isPosting) return;

    setActionError(null);
    setIsPosting(true);
    try {
      const res = await authFetch(`/api/stories/${storyId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not post comment.');
      }
      if (data.item) {
        setItems((prev) => [data.item as StoryActivityItem, ...prev]);
      }
      setDraft('');
      if (filter === 'activity') {
        setFilter('all');
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not post comment. Please try again.'
      );
    } finally {
      setIsPosting(false);
    }
  };

  const handleStartEdit = (item: StoryActivityItem) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setEditDraft(item.body);
  };

  const handleSaveEdit = async (commentId: number) => {
    const trimmed = editDraft.trim();
    if (!trimmed || isSavingEdit) return;

    setActionError(null);
    setIsSavingEdit(true);
    try {
      const res = await authFetch(
        `/api/stories/${storyId}/comments/${commentId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ body: trimmed }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not update comment.');
      }
      if (data.item) {
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === commentId ? (data.item as StoryActivityItem) : entry
          )
        );
      }
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not update comment. Please try again.'
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    setActionError(null);
    setIsDeletingId(commentId);
    try {
      const res = await authFetch(
        `/api/stories/${storyId}/comments/${commentId}`,
        {
          method: 'DELETE',
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not delete comment.');
      }
      setItems((prev) => prev.filter((entry) => entry.id !== commentId));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not delete comment. Please try again.'
      );
    } finally {
      setIsDeletingId(null);
    }
  };

  const tabs: Array<{ id: ActivityFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'comment', label: 'Comments', count: counts.comment },
    { id: 'activity', label: 'History', count: counts.activity },
  ];

  return (
    <section
      aria-label="Story discussion and activity log"
      className="mt-6 pt-5 border-t border-slate-200 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2">
          <MessageSquare
            className="w-4 h-4 text-slate-500 shrink-0"
            aria-hidden="true"
          />
          <h3 className="text-sm font-semibold text-slate-900">
            Discussion &amp; Activity
          </h3>
        </div>

        <div
          role="tablist"
          aria-label="Filter discussion and activity"
          className="inline-flex items-center gap-1 p-0.5 rounded-md bg-slate-100"
        >
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {actionError}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor={`story-comment-input-${storyId}`} className="sr-only">
          Add a comment
        </label>
        <textarea
          id={`story-comment-input-${storyId}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handlePostComment();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder="Add a comment or status update for the team..."
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 resize-y"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400">
            Ctrl/Cmd + Enter to post
          </span>
          <button
            type="button"
            onClick={() => void handlePostComment()}
            disabled={!draft.trim() || isPosting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <Send className="w-3 h-3" aria-hidden="true" />
            <span>{isPosting ? 'Posting...' : 'Post Comment'}</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2.5 py-2" aria-label="Loading activity">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-14 rounded-lg bg-slate-100/80 animate-pulse"
            />
          ))}
        </div>
      ) : loadError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
          {loadError}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 py-6 px-4 text-center text-xs text-slate-500">
          {filter === 'comment'
            ? 'No comments yet. Start a discussion with your team above.'
            : filter === 'activity'
              ? 'No recorded changes yet. Edits and column moves appear here automatically.'
              : 'No comments or activity yet. Post a note above or update the story to start the log.'}
        </div>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {visibleItems.map((item) => {
            if (item.entryType === 'activity') {
              return (
                <li
                  key={item.id}
                  className="flex items-start gap-2.5 px-1 py-1 text-xs text-slate-500"
                >
                  <Activity
                    className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0 leading-relaxed">
                    <span className="font-medium text-slate-700">
                      {item.authorName}
                    </span>{' '}
                    <span>{item.body}</span>
                    <span
                      aria-hidden="true"
                      className="mx-1.5 text-slate-300"
                    >
                      ·
                    </span>
                    <time
                      dateTime={item.createdAt}
                      title={new Date(item.createdAt).toLocaleString()}
                      className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap"
                    >
                      {formatRelativeTime(item.createdAt)}
                    </time>
                  </div>
                </li>
              );
            }

            const isEditing = editingId === item.id;
            const isConfirmingDelete = confirmDeleteId === item.id;
            const wasEdited = item.updatedAt !== item.createdAt;

            return (
              <li
                key={item.id}
                className="group rounded-lg border border-slate-200 bg-slate-50/40 px-3.5 py-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.authorPhotoUrl ? (
                      <Image
                        src={item.authorPhotoUrl}
                        alt={item.authorName}
                        width={24}
                        height={24}
                        referrerPolicy="no-referrer"
                        className="w-6 h-6 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <span
                        className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 text-[10px] font-semibold flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        {getInitials(item.authorName)}
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {item.authorName}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 text-xs">
                        ·
                      </span>
                      <time
                        dateTime={item.createdAt}
                        title={new Date(item.createdAt).toLocaleString()}
                        className="font-mono text-[11px] tabular-nums text-slate-500 whitespace-nowrap"
                      >
                        {formatRelativeTime(item.createdAt)}
                      </time>
                      {wasEdited && (
                        <span className="text-[11px] text-slate-400">
                          (edited)
                        </span>
                      )}
                    </div>
                  </div>

                  {!isEditing && !isConfirmingDelete && (
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        aria-label="Edit comment"
                        title="Edit comment"
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setConfirmDeleteId(item.id);
                        }}
                        aria-label="Delete comment"
                        title="Delete comment"
                        className="p-1 rounded text-slate-400 hover:text-red-700 hover:bg-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="mt-2.5 flex flex-col gap-2">
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      rows={2}
                      maxLength={2000}
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 resize-y"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditDraft('');
                        }}
                        disabled={isSavingEdit}
                        className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded border border-slate-200 bg-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(item.id)}
                        disabled={!editDraft.trim() || isSavingEdit}
                        className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        {isSavingEdit ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                    {item.body}
                  </p>
                )}

                {isConfirmingDelete && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-red-800">
                      Delete this comment?
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={isDeletingId === item.id}
                        className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteComment(item.id)}
                        disabled={isDeletingId === item.id}
                        className="px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                      >
                        {isDeletingId === item.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
