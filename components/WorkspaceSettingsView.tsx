'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Users,
  Columns3,
  X,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import type {
  BoardStage,
  Story,
  WorkspaceDetails,
  WorkspaceSummary,
} from '@/src/lib/types.ts';
import { getInitials } from '@/src/lib/format.ts';

interface WorkspaceSettingsViewProps {
  workspace: WorkspaceSummary;
  stories: Story[];
  onWorkspaceUpdated: (updated: WorkspaceDetails) => void;
  onNotice: (message: string) => void;
}

export default function WorkspaceSettingsView({
  workspace,
  stories,
  onWorkspaceUpdated,
  onNotice,
}: WorkspaceSettingsViewProps) {
  const [settingsTab, setSettingsTab] = useState<'members' | 'stages'>(
    'members'
  );
  const [details, setDetails] = useState<WorkspaceDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Rename state
  const [workspaceName, setWorkspaceName] = useState(workspace.name);
  const [isRenaming, setIsRenaming] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member');
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Stage editor state
  const [draftStages, setDraftStages] = useState<BoardStage[]>(
    workspace.stages.map((s) => ({ ...s }))
  );
  const [stageMappings, setStageMappings] = useState<Record<string, string>>(
    {}
  );
  const [newStageName, setNewStageName] = useState('');
  const [newStageDesc, setNewStageDesc] = useState('');
  const [isSavingStages, setIsSavingStages] = useState(false);

  const canManage = workspace.role === 'owner' || workspace.role === 'admin';
  const isOwner = workspace.role === 'owner';

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const res = await authFetch(`/api/workspaces/${workspace.id}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error ?? 'Could not load workspace settings.');
        }
        if (!cancelled) {
          setDetails(data.workspace);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load workspace settings.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [workspace.id]);

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = workspaceName.trim();
    if (!trimmed || !canManage) return;
    setIsRenaming(true);
    setError(null);
    try {
      const res = await authFetch(`/api/workspaces/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not rename workspace.');
      }
      setDetails(data.workspace);
      setWorkspaceName(data.workspace.name);
      onWorkspaceUpdated(data.workspace);
      onNotice('Workspace name saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed.');
    } finally {
      setIsRenaming(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || isCreatingInvite) return;
    setIsCreatingInvite(true);
    setError(null);
    try {
      const res = await authFetch(`/api/workspaces/${workspace.id}/invites`, {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim() || null,
          role: inviteRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not create invite link.');
      }
      setDetails((prev) =>
        prev
          ? {
              ...prev,
              pendingInvites: [...prev.pendingInvites, data.invite],
            }
          : prev
      );
      setInviteEmail('');
      onNotice('Invite link created');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite creation failed.');
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleCopyInvite = async (token: string) => {
    const url = `${window.location.origin}/?invite=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      onNotice('Invite link copied to clipboard');
      window.setTimeout(() => {
        setCopiedToken((prev) => (prev === token ? null : prev));
      }, 2400);
    } catch {
      onNotice('Copy failed — select and copy the link manually');
    }
  };

  const handleRevokeInvite = async (inviteId: number) => {
    setError(null);
    try {
      const res = await authFetch(
        `/api/workspaces/${workspace.id}/invites/${inviteId}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not revoke invite.');
      }
      setDetails((prev) =>
        prev
          ? {
              ...prev,
              pendingInvites: prev.pendingInvites.filter(
                (item) => item.id !== inviteId
              ),
            }
          : prev
      );
      onNotice('Invite revoked');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke invite.');
    }
  };

  const handleRoleChange = async (
    memberId: number,
    nextRole: 'admin' | 'member'
  ) => {
    setError(null);
    try {
      const res = await authFetch(
        `/api/workspaces/${workspace.id}/members/${memberId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ role: nextRole }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not update role.');
      }
      setDetails((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.map((m) =>
                m.id === memberId ? { ...m, role: nextRole } : m
              ),
            }
          : prev
      );
      onNotice('Member role updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    setError(null);
    try {
      const res = await authFetch(
        `/api/workspaces/${workspace.id}/members/${memberId}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not remove member.');
      }
      setDetails((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.filter((m) => m.id !== memberId),
              memberCount: Math.max(1, prev.memberCount - 1),
            }
          : prev
      );
      onNotice('Member removed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  const handleAddStage = () => {
    const trimmed = newStageName.trim();
    if (!trimmed) return;
    if (draftStages.length >= 8) {
      setError('A board can have at most 8 stages.');
      return;
    }
    if (
      draftStages.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      setError('A stage with that name already exists.');
      return;
    }
    setError(null);
    const id =
      trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-') +
      '-' +
      Math.random().toString(36).slice(2, 5);
    // Insert just before the first Done stage for a natural workflow order
    const doneIdx = draftStages.findIndex((s) => s.isDone);
    const nextStage: BoardStage = {
      id,
      name: trimmed.slice(0, 36),
      description: newStageDesc.trim().slice(0, 100),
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
    // Track original DB stage name mapping cleanly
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
      setError('At least 2 board stages are required.');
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
    setDraftStages(remaining);
  };

  const handleSaveStages = async () => {
    if (!canManage || isSavingStages) return;
    const trimmedStages = draftStages.map((s) => ({
      ...s,
      name: s.name.trim(),
      description: s.description.trim(),
    }));
    if (trimmedStages.some((s) => !s.name)) {
      setError('Every stage must have a name.');
      return;
    }
    const lowerSet = new Set(trimmedStages.map((s) => s.name.toLowerCase()));
    if (lowerSet.size !== trimmedStages.length) {
      setError('Stage names must be unique.');
      return;
    }
    setError(null);
    setIsSavingStages(true);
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
      setDetails(data.workspace);
      setDraftStages(
        (data.workspace.stages as BoardStage[]).map((s) => ({ ...s }))
      );
      setStageMappings({});
      onWorkspaceUpdated(data.workspace);
      onNotice('Board stages updated');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save board stages.'
      );
    } finally {
      setIsSavingStages(false);
    }
  };

  const storyCountByStage = (stageName: string) =>
    stories.filter((s) => s.status === stageName).length;

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800"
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

      {/* Workspace Name */}
      <section className="glass-panel rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Workspace Profile
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Your role:{' '}
          <span className="font-medium text-slate-700 capitalize">
            {workspace.role}
          </span>
        </p>
        <form
          onSubmit={handleRename}
          className="mt-4 flex flex-col sm:flex-row sm:items-center gap-2.5 max-w-md"
        >
          <input
            type="text"
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            disabled={!canManage}
            maxLength={80}
            aria-label="Workspace name"
            className="flex-1 min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
          {canManage && (
            <button
              type="submit"
              disabled={
                !workspaceName.trim() ||
                workspaceName.trim() === workspace.name ||
                isRenaming
              }
              className="btn-chromium px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {isRenaming ? 'Saving...' : 'Save Name'}
            </button>
          )}
        </form>
      </section>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSettingsTab('members')}
          className={`relative inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
            settingsTab === 'members'
              ? 'text-blue-700'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4" aria-hidden="true" />
          <span>Members &amp; Invites</span>
          {details && (
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {details.members.length}
            </span>
          )}
          {settingsTab === 'members' && (
            <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSettingsTab('stages')}
          className={`relative inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
            settingsTab === 'stages'
              ? 'text-blue-700'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Columns3 className="w-4 h-4" aria-hidden="true" />
          <span>Board Stages</span>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {draftStages.length}
          </span>
          {settingsTab === 'stages' && (
            <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t" />
          )}
        </button>
      </div>

      {settingsTab === 'members' && (
        <div className="flex flex-col gap-5">
          {canManage && (
            <section className="glass-panel rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Invite Team Members
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Generate a shareable link that lets teammates join this shared
                workspace. Optionally restrict the invite to a single email.
              </p>

              <form
                onSubmit={handleCreateInvite}
                className="mt-4 flex flex-col sm:flex-row sm:items-center gap-2.5"
              >
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Restrict to email (optional)..."
                  aria-label="Invite email address"
                  className="flex-1 min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <select
                  aria-label="Invite role"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as 'member' | 'admin')
                  }
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer"
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={isCreatingInvite}
                  className="btn-chromium inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {isCreatingInvite ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Create Invite Link</span>
                </button>
              </form>

              {details && details.pendingInvites.length > 0 && (
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <p className="text-xs font-medium text-slate-600 mb-2.5">
                    Pending Invites
                  </p>
                  <ul className="divide-y divide-slate-100">
                    {details.pendingInvites.map((invite) => {
                      const copied = copiedToken === invite.token;
                      return (
                        <li
                          key={invite.id}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-slate-800">
                              {invite.email ?? 'Anyone with link'}
                            </span>
                            <span
                              aria-hidden="true"
                              className="mx-2 text-slate-300"
                            >
                              ·
                            </span>
                            <span className="capitalize text-slate-500">
                              {invite.role}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleCopyInvite(invite.token)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
                            >
                              {copied ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy Link</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRevokeInvite(invite.id)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="Revoke invite"
                              title="Revoke invite"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          )}

          <section className="glass-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Workspace Members
              </h3>
            </div>
            {isLoading || !details ? (
              <div className="p-6 text-xs text-slate-500">
                Loading members...
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {details.members.map((member) => (
                  <li
                    key={member.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {member.photoUrl ? (
                        <Image
                          src={member.photoUrl}
                          alt={member.name}
                          width={32}
                          height={32}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center shrink-0">
                          {getInitials(member.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {member.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {member.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {member.role === 'owner' ? (
                        <span className="text-xs font-medium text-slate-500 px-2 py-1">
                          Owner
                        </span>
                      ) : isOwner ? (
                        <select
                          aria-label={`Change role for ${member.name}`}
                          value={member.role}
                          onChange={(e) =>
                            void handleRoleChange(
                              member.id,
                              e.target.value as 'admin' | 'member'
                            )
                          }
                          className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded px-2 py-1 cursor-pointer"
                        >
                          <option value="member">Member</option>
                          <option value="admin">Admin</option>
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-slate-500 capitalize px-2 py-1">
                          {member.role}
                        </span>
                      )}

                      {canManage && member.role !== 'owner' && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(member.id)}
                          aria-label={`Remove ${member.name}`}
                          title={`Remove ${member.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {settingsTab === 'stages' && (
        <section className="glass-panel rounded-2xl p-5 flex flex-col gap-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Configurable Board Stages
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize the columns shown on your Kanban board, reorder stages,
              and pick which stage marks stories as complete.
            </p>
          </div>

          <ul className="flex flex-col gap-2">
            {draftStages.map((stage, index) => {
              const count = storyCountByStage(stage.name);
              return (
                <li
                  key={stage.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!canManage || index === 0}
                      onClick={() => handleMoveStage(index, -1)}
                      aria-label={`Move ${stage.name} up`}
                      className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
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
                      className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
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
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 disabled:bg-slate-100 focus:border-blue-600 focus:outline-none"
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
                      placeholder="Short description..."
                      aria-label="Stage description"
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 disabled:bg-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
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
                      <span>Done stage</span>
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

          {canManage && (
            <>
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <input
                  type="text"
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  maxLength={36}
                  placeholder="New stage name (e.g. Blocked, QA)..."
                  aria-label="New stage name"
                  className="flex-1 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  value={newStageDesc}
                  onChange={(e) => setNewStageDesc(e.target.value)}
                  maxLength={100}
                  placeholder="Description (optional)"
                  aria-label="New stage description"
                  className="flex-1 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddStage}
                  disabled={!newStageName.trim() || draftStages.length >= 8}
                  className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Stage</span>
                </button>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveStages()}
                  disabled={isSavingStages}
                  className="btn-chromium inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {isSavingStages && (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  )}
                  <span>Save Stages</span>
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
