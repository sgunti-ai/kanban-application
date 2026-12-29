'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Check,
  ChevronDown,
  Download,
  Gauge,
  Kanban,
  Layers,
  LineChart,
  Loader2,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Table2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  authFetch,
  logOut,
  setActiveWorkspaceId,
  signInWithGoogle,
} from '@/src/lib/firebase.ts';
import {
  DEFAULT_BOARD_STAGES,
  DEFAULT_SPRINTS,
  type BoardStage,
  type Story,
  type StoryInput,
  type StoryPriority,
  type StoryStatus,
  type StorySubtask,
  type WorkspaceDetails,
  type WorkspaceSummary,
} from '@/src/lib/types.ts';
import { getInitials, getTodayIso, isStageDone } from '@/src/lib/format.ts';
import { downloadStoriesCsv } from '@/src/lib/csv.ts';
import SignInLanding from './SignInLanding.tsx';
import KanbanBoard from './KanbanBoard.tsx';
import BacklogView from './BacklogView.tsx';
import StoriesTable from './StoriesTable.tsx';
import MetricsView from './MetricsView.tsx';
import StoryDrawer from './StoryDrawer.tsx';
import BoardSettingsModal from './BoardSettingsModal.tsx';
import ImportCsvModal from './ImportCsvModal.tsx';
import WorkspaceSettingsView from './WorkspaceSettingsView.tsx';
import MultiSelectDropdown, {
  type MultiSelectOption,
} from './MultiSelectDropdown.tsx';
import DateRangeDropdown, {
  DEFAULT_DATE_RANGE,
  formatDateRangeLabel,
  isDateRangeActive,
  matchesDateRange,
  type DateRangeValue,
} from './DateRangeDropdown.tsx';
import TeamWorkloadWidget from './TeamWorkloadWidget.tsx';
import TeamCapacityView from './TeamCapacityView.tsx';
import SprintAnalyticsView from './SprintAnalyticsView.tsx';
import BoardFilterBar from './BoardFilterBar.tsx';

type ViewMode =
  | 'board'
  | 'backlog'
  | 'table'
  | 'analytics'
  | 'burndown'
  | 'capacity'
  | 'workload'
  | 'metrics'
  | 'settings';
type StatusFilter = 'All' | StoryStatus;

const UNASSIGNED_VALUE = '__unassigned__';
const NO_PRIORITY_VALUE = '__none__';
const NO_SPRINT_VALUE = '__no_sprint__';
const WORKSPACE_STORAGE_KEY = 'relayboard_active_workspace_id';

interface InvitePreview {
  token: string;
  workspaceId: number;
  workspaceName: string;
  role: 'admin' | 'member';
  email: string | null;
  accepted: boolean;
  expired: boolean;
}

export default function KanbanWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspace, setActiveWorkspace] =
    useState<WorkspaceSummary | null>(null);
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [creatingWsOpen, setCreatingWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [isCreatingWs, setIsCreatingWs] = useState(false);

  const [pendingInvite, setPendingInvite] = useState<InvitePreview | null>(
    null
  );
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [isJoiningInvite, setIsJoiningInvite] = useState(false);

  const [stories, setStories] = useState<Story[]>([]);
  const [isLoadingStories, setIsLoadingStories] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('board');
  const [boardScope, setBoardScope] = useState<'active' | 'all'>('active');
  const [activeSprintChoice, setActiveSprintChoice] = useState<string | null>(
    null
  );
  const [customSprints, setCustomSprints] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [priorityFilters, setPriorityFilters] = useState<string[]>([]);
  const [assigneeFilters, setAssigneeFilters] = useState<string[]>([]);
  const [sprintFilters, setSprintFilters] = useState<string[]>([]);
  const [dateRange, setDateRange] = useState<DateRangeValue>(DEFAULT_DATE_RANGE);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [boardSettingsOpen, setBoardSettingsOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [drawerInitialStatus, setDrawerInitialStatus] =
    useState<StoryStatus>('To Do');
  const [drawerInitialSprint, setDrawerInitialSprint] = useState<string | null>(
    null
  );
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);

  const stages: BoardStage[] = useMemo(
    () =>
      activeWorkspace?.stages?.length
        ? activeWorkspace.stages
        : DEFAULT_BOARD_STAGES,
    [activeWorkspace]
  );

  const canImportCsv =
    activeWorkspace?.role === 'owner' || activeWorkspace?.role === 'admin';

  const showNotice = useCallback((message: string) => {
    setNotice(message);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const fetchStoriesForWorkspace = useCallback(async (wsId: number) => {
    setActiveWorkspaceId(wsId);
    setIsLoadingStories(true);
    setBoardError(null);
    if (typeof window !== 'undefined') {
      try {
        const storedActive = window.localStorage.getItem(
          `relayboard:activeSprint:${wsId}`
        );
        setActiveSprintChoice(storedActive || null);
        const rawCustom = window.localStorage.getItem(
          `relayboard:customSprints:${wsId}`
        );
        const parsed = rawCustom ? JSON.parse(rawCustom) : [];
        setCustomSprints(
          Array.isArray(parsed)
            ? parsed.filter((x): x is string => typeof x === 'string')
            : []
        );
      } catch {
        setActiveSprintChoice(null);
        setCustomSprints([]);
      }
    }
    try {
      const res = await authFetch(`/api/stories?workspaceId=${wsId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Unable to load stories.');
      }
      setStories(Array.isArray(data.stories) ? data.stories : []);
      if (Array.isArray(data.stages) && data.stages.length > 0) {
        setActiveWorkspace((prev) =>
          prev && prev.id === wsId ? { ...prev, stages: data.stages } : prev
        );
      }
    } catch (err) {
      setBoardError(
        err instanceof Error
          ? err.message
          : 'Unable to load stories. Please try again.'
      );
    } finally {
      setIsLoadingStories(false);
    }
  }, []);

  const loadWorkspacesAndStories = useCallback(
    async (preferredWorkspaceId?: number | null) => {
      setIsLoadingStories(true);
      setBoardError(null);
      try {
        const res = await authFetch('/api/workspaces');
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error ?? 'Unable to load workspaces.');
        }
        const list: WorkspaceSummary[] = Array.isArray(data.workspaces)
          ? data.workspaces
          : [];
        setWorkspaces(list);

        if (list.length === 0) {
          setIsLoadingStories(false);
          return;
        }

        let storedId: number | null = preferredWorkspaceId ?? null;
        if (!storedId && typeof window !== 'undefined') {
          const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
          if (raw && /^\d+$/.test(raw)) storedId = Number(raw);
        }

        const chosen =
          list.find((ws) => ws.id === storedId) ?? list[0];

        setActiveWorkspace(chosen);
        setActiveWorkspaceId(chosen.id);
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(WORKSPACE_STORAGE_KEY, String(chosen.id));
        }
        await fetchStoriesForWorkspace(chosen.id);
      } catch (err) {
        setBoardError(
          err instanceof Error
            ? err.message
            : 'Unable to load workspace. Please try again.'
        );
        setIsLoadingStories(false);
      }
    },
    [fetchStoriesForWorkspace]
  );

  // Check for invite token in URL after sign-in
  const checkInviteFromUrl = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('invite')?.trim();
    if (!token) return;
    try {
      const res = await authFetch(`/api/invites/${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) {
        setInviteError(data?.error ?? 'Invite link is invalid or expired.');
        return;
      }
      setPendingInvite(data.invite);
      setInviteError(null);
    } catch {
      setInviteError('Could not check invite link right now.');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        void loadWorkspacesAndStories();
        void checkInviteFromUrl();
      } else {
        setWorkspaces([]);
        setActiveWorkspace(null);
        setActiveWorkspaceId(null);
        setStories([]);
        setBoardError(null);
        setPendingInvite(null);
      }
    });
    return () => unsub();
  }, [loadWorkspacesAndStories, checkInviteFromUrl]);

  const clearInviteUrlParam = () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.toString());
  };

  const handleJoinInvite = async () => {
    if (!pendingInvite || isJoiningInvite) return;
    setIsJoiningInvite(true);
    setInviteError(null);
    try {
      const res = await authFetch(
        `/api/invites/${encodeURIComponent(pendingInvite.token)}`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not join workspace.');
      }
      const joinedId = data.joined?.workspaceId as number | undefined;
      setPendingInvite(null);
      clearInviteUrlParam();
      await loadWorkspacesAndStories(joinedId ?? null);
      showNotice(`Joined ${data.joined?.workspaceName ?? 'workspace'}`);
    } catch (err) {
      setInviteError(
        err instanceof Error ? err.message : 'Could not join workspace.'
      );
    } finally {
      setIsJoiningInvite(false);
    }
  };

  const handleSelectWorkspace = async (ws: WorkspaceSummary) => {
    setWsMenuOpen(false);
    if (ws.id === activeWorkspace?.id) return;
    setActiveWorkspace(ws);
    setActiveWorkspaceId(ws.id);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, String(ws.id));
    }
    setStatusFilter('All');
    setPriorityFilters([]);
    setAssigneeFilters([]);
    setSprintFilters([]);
    setSearchQuery('');
    setViewMode((prev) => (prev === 'settings' ? 'settings' : 'board'));
    await fetchStoriesForWorkspace(ws.id);
    showNotice(`Switched to ${ws.name}`);
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWsName.trim();
    if (!trimmed || isCreatingWs) return;
    setIsCreatingWs(true);
    setBoardError(null);
    try {
      const res = await authFetch('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not create workspace.');
      }
      const created: WorkspaceSummary = data.workspace;
      setWorkspaces((prev) => [...prev, created]);
      setNewWsName('');
      setCreatingWsOpen(false);
      setWsMenuOpen(false);
      await handleSelectWorkspace(created);
    } catch (err) {
      setBoardError(
        err instanceof Error ? err.message : 'Could not create workspace.'
      );
    } finally {
      setIsCreatingWs(false);
    }
  };

  const handleWorkspaceUpdated = (updated: WorkspaceDetails) => {
    const summary: WorkspaceSummary = {
      id: updated.id,
      name: updated.name,
      role: updated.role,
      stages: updated.stages,
      memberCount: updated.memberCount,
      createdAt: updated.createdAt,
    };
    setActiveWorkspace(summary);
    setWorkspaces((prev) =>
      prev.map((ws) => (ws.id === updated.id ? summary : ws))
    );
    // Refresh stories in case stages were renamed or deleted
    void fetchStoriesForWorkspace(updated.id);
  };

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code !== 'auth/popup-closed-by-user') {
        setAuthError(
          'Sign-in could not be completed. Please allow popups and try again.'
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logOut();
    } catch {
      setBoardError('Could not sign out right now. Please try again.');
    }
  };

  const knownAssignees = useMemo(() => {
    const set = new Set<string>();
    for (const story of stories) {
      const name = story.assignee?.trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [stories]);

  const knownSprints = useMemo(() => {
    const set = new Set<string>([...DEFAULT_SPRINTS, ...customSprints]);
    for (const story of stories) {
      const sprintName = story.sprint?.trim();
      if (sprintName) set.add(sprintName);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [stories, customSprints]);

  const activeSprint = useMemo(() => {
    if (activeSprintChoice && knownSprints.includes(activeSprintChoice)) {
      return activeSprintChoice;
    }
    // Prefer the first sprint with open (non-done) stories
    for (const sprintName of knownSprints) {
      const hasOpen = stories.some(
        (s) => s.sprint?.trim() === sprintName && !isStageDone(s.status, stages)
      );
      if (hasOpen) return sprintName;
    }
    // Fallback to the first sprint with any story
    for (const sprintName of knownSprints) {
      if (stories.some((s) => s.sprint?.trim() === sprintName)) {
        return sprintName;
      }
    }
    return knownSprints[0] ?? null;
  }, [activeSprintChoice, knownSprints, stories, stages]);

  const handleSetActiveSprint = useCallback(
    (sprintName: string) => {
      setActiveSprintChoice(sprintName);
      setBoardScope('active');
      setSprintFilters([]);
      if (activeWorkspace && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `relayboard:activeSprint:${activeWorkspace.id}`,
            sprintName
          );
        } catch {
          // ignore storage quota errors
        }
      }
      showNotice(`Active sprint set to ${sprintName}`);
    },
    [activeWorkspace, showNotice]
  );

  const handleCreateSprint = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setCustomSprints((prev) => {
        if (prev.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
          return prev;
        }
        const next = [...prev, trimmed];
        if (activeWorkspace && typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(
              `relayboard:customSprints:${activeWorkspace.id}`,
              JSON.stringify(next)
            );
          } catch {
            // ignore storage errors
          }
        }
        return next;
      });
      showNotice(`Created sprint ${trimmed}`);
    },
    [activeWorkspace, showNotice]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const stage of stages) {
      counts[stage.name] = 0;
    }
    for (const story of stories) {
      counts[story.status] = (counts[story.status] ?? 0) + 1;
    }
    return counts;
  }, [stories, stages]);

  const activeBoardStoryCount = useMemo(() => {
    if (!activeSprint) return stories.length;
    return stories.filter((s) => s.sprint?.trim() === activeSprint).length;
  }, [stories, activeSprint]);

  const backlogCount = useMemo(() => {
    if (!activeSprint) return stories.filter((s) => !s.sprint?.trim()).length;
    return stories.filter((s) => s.sprint?.trim() !== activeSprint).length;
  }, [stories, activeSprint]);

  const sprintOptions = useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    let noSprint = 0;

    for (const story of stories) {
      const name = story.sprint?.trim();
      if (name) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      } else {
        noSprint += 1;
      }
    }

    const opts: MultiSelectOption[] = knownSprints.map((sprintName) => ({
      value: sprintName,
      label: sprintName,
      count: counts.get(sprintName) ?? 0,
    }));

    if (noSprint > 0 || sprintFilters.includes(NO_SPRINT_VALUE)) {
      opts.push({
        value: NO_SPRINT_VALUE,
        label: 'Backlog (No sprint)',
        count: noSprint,
      });
    }

    return opts;
  }, [stories, knownSprints, sprintFilters]);

  const filteredStories = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const prioritySet = new Set(priorityFilters);
    const assigneeSet = new Set(assigneeFilters);
    const sprintSet = new Set(sprintFilters);
    const todayIso = getTodayIso();

    return stories.filter((story) => {
      if (statusFilter !== 'All' && story.status !== statusFilter) return false;

      if (prioritySet.size > 0) {
        const storyPriorityKey = story.priority ?? NO_PRIORITY_VALUE;
        if (!prioritySet.has(storyPriorityKey)) return false;
      }

      if (assigneeSet.size > 0) {
        const storyAssigneeKey = story.assignee?.trim() || UNASSIGNED_VALUE;
        if (!assigneeSet.has(storyAssigneeKey)) return false;
      }

      if (sprintSet.size > 0) {
        const storySprintKey = story.sprint?.trim() || NO_SPRINT_VALUE;
        if (!sprintSet.has(storySprintKey)) return false;
      }

      if (!matchesDateRange(story, dateRange, todayIso)) return false;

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
    });
  }, [
    stories,
    statusFilter,
    priorityFilters,
    assigneeFilters,
    sprintFilters,
    dateRange,
    searchQuery,
  ]);

  const dateRangeActive = isDateRangeActive(dateRange);

  const hasActiveFilters =
    statusFilter !== 'All' ||
    priorityFilters.length > 0 ||
    assigneeFilters.length > 0 ||
    sprintFilters.length > 0 ||
    dateRangeActive ||
    searchQuery.trim().length > 0;

  const clearFilters = () => {
    setStatusFilter('All');
    setPriorityFilters([]);
    setAssigneeFilters([]);
    setSprintFilters([]);
    setDateRange(DEFAULT_DATE_RANGE);
    setSearchQuery('');
  };

  const removeAssigneeFilter = (value: string) => {
    setAssigneeFilters((prev) => prev.filter((item) => item !== value));
  };

  const removePriorityFilter = (value: string) => {
    setPriorityFilters((prev) => prev.filter((item) => item !== value));
  };

  const removeSprintFilter = (value: string) => {
    setSprintFilters((prev) => prev.filter((item) => item !== value));
  };

  const toggleAssigneeFilter = (assigneeValue: string) => {
    setAssigneeFilters((prev) =>
      prev.includes(assigneeValue)
        ? prev.filter((item) => item !== assigneeValue)
        : [...prev, assigneeValue]
    );
  };

  const activeSprintFilter =
    sprintFilters.length === 1 && sprintFilters[0] !== NO_SPRINT_VALUE
      ? sprintFilters[0]
      : null;

  const isBoardScopedToActive =
    viewMode === 'board' &&
    boardScope === 'active' &&
    sprintFilters.length === 0 &&
    Boolean(activeSprint);

  const boardStories = useMemo(() => {
    if (!isBoardScopedToActive || !activeSprint) return filteredStories;
    return filteredStories.filter(
      (story) => story.sprint?.trim() === activeSprint
    );
  }, [filteredStories, isBoardScopedToActive, activeSprint]);

  const handleExportCsv = () => {
    if (filteredStories.length === 0) return;

    const orderMap = new Map<string, number>();
    stages.forEach((s, idx) => orderMap.set(s.name, idx));

    const ordered = [...filteredStories].sort(
      (a, b) =>
        (orderMap.get(a.status) ?? 99) - (orderMap.get(b.status) ?? 99) ||
        a.position - b.position ||
        a.id - b.id
    );

    downloadStoriesCsv(ordered, { filtered: hasActiveFilters });
    showNotice(
      `Exported ${ordered.length} ${ordered.length === 1 ? 'story' : 'stories'} to CSV`
    );
  };

  const openCreateDrawer = (
    initialStatus?: StoryStatus,
    initialSprintOverride?: string | null
  ) => {
    setDrawerMode('create');
    setDrawerInitialStatus(initialStatus ?? stages[0]?.name ?? 'To Do');
    if (initialSprintOverride !== undefined) {
      setDrawerInitialSprint(initialSprintOverride);
    } else if (viewMode === 'backlog') {
      setDrawerInitialSprint(null);
    } else {
      setDrawerInitialSprint(
        activeSprintFilter ?? (boardScope === 'active' ? activeSprint : null)
      );
    }
    setSelectedStory(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (story: Story) => {
    setDrawerMode('edit');
    setSelectedStory(story);
    setDrawerOpen(true);
  };

  const handleSaveStory = async (input: StoryInput, existingId?: number) => {
    if (existingId) {
      const res = await authFetch(`/api/stories/${existingId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Failed to update story.');
      }
      setStories((prev) =>
        prev.map((item) => (item.id === existingId ? data.story : item))
      );
      showNotice(`Saved ${data.story.storyKey}`);
    } else {
      const res = await authFetch('/api/stories', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Failed to create story.');
      }
      setStories((prev) => [...prev, data.story]);
      showNotice(`Created ${data.story.storyKey}`);
    }
  };

  const handleQuickCreateStory = async (
    status: StoryStatus,
    title: string,
    sprint: string | null = activeSprintFilter ??
      (boardScope === 'active' ? activeSprint : null)
  ) => {
    await handleSaveStory({
      title,
      status,
      sprint,
    });
  };

  const handleQuickCreateInSprint = async (input: {
    title: string;
    sprint: string | null;
    priority: StoryPriority | null;
    storyPoints: number | null;
  }) => {
    await handleSaveStory({
      title: input.title,
      status: stages[0]?.name ?? 'To Do',
      sprint: input.sprint,
      priority: input.priority,
      storyPoints: input.storyPoints,
    });
  };

  const handleDeleteStory = async (storyId: number) => {
    const target = stories.find((s) => s.id === storyId);
    const res = await authFetch(`/api/stories/${storyId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error ?? 'Failed to delete story.');
    }
    setStories((prev) => prev.filter((item) => item.id !== storyId));
    showNotice(target ? `Deleted ${target.storyKey}` : 'Story deleted');
  };

  const handleMoveStory = async (
    storyId: number,
    targetStatus: StoryStatus,
    orderedIds: number[]
  ) => {
    const snapshot = stories;
    const movedStory = stories.find((s) => s.id === storyId);
    if (!movedStory) return;

    setBoardError(null);

    setStories((prev) => {
      const orderMap = new Map<number, number>();
      orderedIds.forEach((id, idx) => orderMap.set(id, idx));
      return prev.map((item) => {
        if (orderMap.has(item.id)) {
          return {
            ...item,
            status: targetStatus,
            position: orderMap.get(item.id)!,
          };
        }
        return item;
      });
    });

    try {
      const res = await authFetch('/api/stories/reorder', {
        method: 'POST',
        body: JSON.stringify({ storyId, targetStatus, orderedIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Unable to update story status.');
      }
      if (Array.isArray(data.stories)) {
        setStories(data.stories);
      }
      if (movedStory.status !== targetStatus) {
        showNotice(`Moved ${movedStory.storyKey} to ${targetStatus}`);
      }
    } catch (err) {
      setStories(snapshot);
      setBoardError(
        err instanceof Error
          ? err.message
          : 'Could not save the new story position.'
      );
    }
  };

  const handleTableStatusChange = async (story: Story, status: StoryStatus) => {
    if (story.status === status) return;
    const snapshot = stories;
    setBoardError(null);
    setStories((prev) =>
      prev.map((item) => (item.id === story.id ? { ...item, status } : item))
    );

    try {
      const res = await authFetch(`/api/stories/${story.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Unable to update status.');
      }
      setStories((prev) =>
        prev.map((item) => (item.id === story.id ? data.story : item))
      );
      showNotice(`Moved ${story.storyKey} to ${status}`);
    } catch (err) {
      setStories(snapshot);
      setBoardError(
        err instanceof Error ? err.message : 'Unable to update status.'
      );
    }
  };

  const handleUpdateSubtasks = async (
    story: Story,
    nextSubtasks: StorySubtask[]
  ) => {
    const previousSubtasks = story.subtasks ?? [];
    setBoardError(null);
    setStories((prev) =>
      prev.map((item) =>
        item.id === story.id ? { ...item, subtasks: nextSubtasks } : item
      )
    );

    try {
      const res = await authFetch(`/api/stories/${story.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ subtasks: nextSubtasks }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Unable to update subtasks.');
      }
      setStories((prev) =>
        prev.map((item) => (item.id === story.id ? data.story : item))
      );
    } catch (err) {
      setStories((prev) =>
        prev.map((item) =>
          item.id === story.id ? { ...item, subtasks: previousSubtasks } : item
        )
      );
      setBoardError(
        err instanceof Error ? err.message : 'Unable to update subtasks.'
      );
    }
  };

  const handleAssignSprint = async (story: Story, sprint: string | null) => {
    setBoardError(null);
    const res = await authFetch(`/api/stories/${story.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ sprint }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBoardError(data?.error ?? 'Unable to update sprint.');
      return;
    }
    setStories((prev) =>
      prev.map((item) => (item.id === story.id ? data.story : item))
    );
    showNotice(
      sprint
        ? `Moved ${story.storyKey} to ${sprint}`
        : `Moved ${story.storyKey} to Backlog`
    );
  };

  const handleBulkUpdate = async (
    storyIds: number[],
    patch: {
      status?: StoryStatus;
      sprint?: string | null;
      assignee?: string | null;
      priority?: StoryPriority | null;
    }
  ) => {
    setBoardError(null);
    const res = await authFetch('/api/stories/bulk', {
      method: 'POST',
      body: JSON.stringify({ action: 'update', storyIds, patch }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBoardError(data?.error ?? 'Could not apply bulk updates.');
      return;
    }
    const updatedMap = new Map<number, Story>(
      (data.stories ?? []).map((s: Story) => [s.id, s])
    );
    setStories((prev) =>
      prev.map((item) => updatedMap.get(item.id) ?? item)
    );
    showNotice(
      `Updated ${storyIds.length} ${storyIds.length === 1 ? 'story' : 'stories'}`
    );
  };

  const handleBulkDelete = async (storyIds: number[]) => {
    setBoardError(null);
    const res = await authFetch('/api/stories/bulk', {
      method: 'POST',
      body: JSON.stringify({ action: 'delete', storyIds }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBoardError(data?.error ?? 'Could not delete selected stories.');
      return;
    }
    const removedSet = new Set<number>(data.deletedIds ?? storyIds);
    setStories((prev) => prev.filter((item) => !removedSet.has(item.id)));
    showNotice(
      `Deleted ${removedSet.size} ${removedSet.size === 1 ? 'story' : 'stories'}`
    );
  };

  if (!authReady) {
    return (
      <div className="min-h-screen chromium-canvas flex items-center justify-center px-6">
        <div className="spatial-capsule rounded-full px-5 py-2.5 text-sm font-medium text-white/95">
          Loading workspace...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInLanding
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        error={authError}
      />
    );
  }

  const firstName =
    user.displayName?.trim().split(/\s+/)[0] ||
    user.email?.split('@')[0] ||
    'Team';

  const navItems: Array<{
    id: ViewMode;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'board', label: 'Board', shortLabel: 'Board', icon: Kanban },
    {
      id: 'backlog',
      label: 'Backlog',
      shortLabel: 'Backlog',
      icon: Layers,
      count: backlogCount,
    },
    { id: 'table', label: 'Table', shortLabel: 'Table', icon: Table2 },
    {
      id: 'analytics',
      label: 'Sprint Analytics',
      shortLabel: 'Analytics',
      icon: LineChart,
    },
    {
      id: 'capacity',
      label: 'Team Capacity',
      shortLabel: 'Capacity',
      icon: Gauge,
    },
    {
      id: 'workload',
      label: 'Team Workload',
      shortLabel: 'Workload',
      icon: Users,
    },
    { id: 'metrics', label: 'Metrics', shortLabel: 'Metrics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
  ];

  const isBoardOrTable = viewMode === 'board' || viewMode === 'table';

  const viewLabel =
    viewMode === 'board'
      ? 'Board'
      : viewMode === 'backlog'
        ? 'Backlog'
        : viewMode === 'table'
          ? 'Table'
          : viewMode === 'analytics' || viewMode === 'burndown'
            ? 'Sprint Analytics'
            : viewMode === 'capacity'
              ? 'Team Capacity'
              : viewMode === 'workload'
                ? 'Team Workload'
                : viewMode === 'settings'
                  ? 'Settings'
                  : 'Metrics';

  const viewSubtitle =
    viewMode === 'board'
      ? activeSprint && boardScope === 'active'
        ? `Tracking ${activeBoardStoryCount} active stories in ${activeSprint}`
        : `See every story move from backlog to done`
      : viewMode === 'backlog'
        ? 'Prioritize unassigned and future sprint stories'
        : viewMode === 'table'
          ? 'Bulk edit stages, sprints, assignees, and priorities'
          : viewMode === 'analytics' || viewMode === 'burndown'
            ? 'Track velocity, completed points, and day-by-day active sprint burndown'
            : viewMode === 'capacity'
              ? 'Visualize story point allocation and balance workload for the active sprint'
              : viewMode === 'workload'
                ? 'Balance story points and capacity across teammates'
                : viewMode === 'settings'
                  ? 'Manage workspace members, invites, and workflow stages'
                  : 'Overview of team throughput, priorities, and completion';

  const mobileDrawerContent = (
    <div className="flex flex-col h-full glass-chrome border-r border-white/60">
      <div className="px-4 py-4 border-b border-stone-900/10 flex flex-col gap-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0">
            RelayBoard
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 rounded-full text-stone-600 hover:bg-white/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setWsMenuOpen((prev) => !prev)}
            className="glass-input w-full flex items-center justify-between gap-2 px-3 py-2 rounded-full text-xs font-medium text-stone-900 cursor-pointer"
          >
            <span className="truncate">
              {activeWorkspace?.name ?? 'Loading...'}
            </span>
            <ChevronDown
              className="w-3.5 h-3.5 text-stone-500 shrink-0"
              aria-hidden="true"
            />
          </button>

          {wsMenuOpen && (
            <div className="glass-modal absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl py-1.5">
              {workspaces.map((ws) => {
                const selected = ws.id === activeWorkspace?.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => void handleSelectWorkspace(ws)}
                    className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-white/70 cursor-pointer ${
                      selected
                        ? 'font-semibold text-stone-950'
                        : 'text-stone-700'
                    }`}
                  >
                    <span className="truncate">{ws.name}</span>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
              <div className="my-1 border-t border-stone-900/10" />
              <button
                type="button"
                onClick={() => {
                  setWsMenuOpen(false);
                  setCreatingWsOpen(true);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-stone-700 hover:text-stone-950 hover:bg-white/70 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New Workspace</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-5">
        <nav aria-label="Views" className="flex flex-col gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setViewMode(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-full text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-700 hover:bg-white/55 hover:text-stone-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono text-xs text-stone-500 tabular-nums">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col gap-1">
          <p className="px-3 mb-1 text-xs font-medium text-stone-500">
            Workflow Stages
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('All');
              setViewMode((prev) =>
                prev === 'board' || prev === 'table' ? prev : 'board'
              );
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-full text-sm transition-colors cursor-pointer ${
              statusFilter === 'All' &&
              (viewMode === 'board' || viewMode === 'table')
                ? 'bg-white text-stone-900 font-medium shadow-sm'
                : 'text-stone-700 hover:bg-white/55'
            }`}
          >
            <span className="truncate">All Stories</span>
            <span className="font-mono text-xs text-stone-500 tabular-nums">
              {stories.length}
            </span>
          </button>

          {stages.map((stage) => (
            <button
              key={stage.id}
              type="button"
              onClick={() => {
                setStatusFilter(stage.name);
                setViewMode((prev) =>
                  prev === 'board' || prev === 'table' ? prev : 'board'
                );
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-full text-sm transition-colors cursor-pointer ${
                statusFilter === stage.name &&
                (viewMode === 'board' || viewMode === 'table')
                  ? 'bg-white text-stone-900 font-medium shadow-sm'
                  : 'text-stone-700 hover:bg-white/55'
              }`}
            >
              <span className="truncate">{stage.name}</span>
              <span className="font-mono text-xs text-stone-500 tabular-nums">
                {statusCounts[stage.name] ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="p-3 border-t border-stone-900/10 shrink-0">
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-full text-xs font-medium text-stone-700 hover:text-stone-950 hover:bg-white/60 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen chromium-canvas px-3 sm:px-5 lg:px-7 pt-3 sm:pt-4 pb-24 flex flex-col">
      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-stone-950/35 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-68 max-w-[82vw] h-full z-10"
            >
              {mobileDrawerContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="w-full max-w-[1440px] mx-auto flex flex-col gap-4 flex-1">
        {/* Top Floating Spatial Capsule Bar */}
        <header className="spatial-capsule rounded-full h-14 px-2.5 sm:px-3.5 flex items-center justify-between gap-3 sticky top-3 z-40">
          {/* Left: Mobile trigger + Avatar + Welcome + Workspace switcher */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0 relative">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:bg-white/20 transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setWsMenuOpen((prev) => !prev)}
              aria-label="Switch workspace"
              className="flex items-center gap-2.5 pr-2 py-1 rounded-full hover:bg-white/15 transition-colors cursor-pointer min-w-0"
            >
              {user.photoURL ? (
                <Image
                  src={user.photoURL}
                  alt={user.displayName ?? user.email ?? 'User profile'}
                  width={36}
                  height={36}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover ring-2 ring-white/75 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-white text-stone-900 text-xs font-semibold flex items-center justify-center ring-2 ring-white/70 shrink-0">
                  {getInitials(user.displayName ?? user.email)}
                </div>
              )}
              <div className="flex items-center gap-1.5 min-w-0 text-left">
                <span className="text-sm font-semibold text-white whitespace-nowrap truncate">
                  Welcome, {firstName}
                </span>
                <span
                  aria-hidden="true"
                  className="hidden md:inline text-white/45 text-xs"
                >
                  ·
                </span>
                <span className="hidden md:inline text-xs font-medium text-white/80 truncate max-w-[140px]">
                  {activeWorkspace?.name ?? 'RelayBoard'}
                </span>
                <ChevronDown
                  className="w-3.5 h-3.5 text-white/75 shrink-0"
                  aria-hidden="true"
                />
              </div>
            </button>

            {wsMenuOpen && (
              <div className="glass-modal absolute left-0 top-full mt-2.5 w-60 z-40 rounded-2xl py-1.5">
                <p className="px-3.5 py-1 text-[11px] font-medium text-stone-500">
                  Workspaces
                </p>
                {workspaces.map((ws) => {
                  const selected = ws.id === activeWorkspace?.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => void handleSelectWorkspace(ws)}
                      className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-white/65 cursor-pointer ${
                        selected
                          ? 'font-semibold text-stone-950'
                          : 'text-stone-700'
                      }`}
                    >
                      <span className="truncate">{ws.name}</span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
                <div className="my-1 border-t border-stone-900/10" />
                <button
                  type="button"
                  onClick={() => {
                    setWsMenuOpen(false);
                    setCreatingWsOpen(true);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-stone-700 hover:text-stone-950 hover:bg-white/65 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWsMenuOpen(false);
                    void handleSignOut();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-stone-600 hover:text-stone-950 hover:bg-white/65 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>

          {/* Center: Recessed Smoked-Glass Search Pill */}
          <div className="hidden md:flex flex-1 max-w-md mx-2">
            <div className="spatial-dark-pill w-full rounded-full h-9 px-3 flex items-center gap-2.5">
              <Search
                className="w-3.5 h-3.5 text-white/75 shrink-0"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!isBoardOrTable) {
                    setViewMode('board');
                  }
                }}
                placeholder="Search stories, assignees, or keys..."
                aria-label="Search stories by keyword"
                className="w-full bg-transparent text-xs text-white placeholder:text-white/65 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="p-0.5 rounded-full text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Circular glass action controls */}
          <div className="flex items-center gap-2 shrink-0">
            {activeWorkspace &&
              (viewMode === 'board' ||
                viewMode === 'backlog' ||
                viewMode === 'table') && (
                <button
                  type="button"
                  onClick={() => setBoardSettingsOpen(true)}
                  title="Customize board workflow stages"
                  aria-label="Board Settings"
                  className="w-9 h-9 rounded-full bg-white/18 hover:bg-white/30 text-white flex items-center justify-center border border-white/25 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                </button>
              )}

            <button
              type="button"
              onClick={() =>
                openCreateDrawer(
                  statusFilter === 'All' ? stages[0]?.name : statusFilter
                )
              }
              title="Create new story"
              aria-label="New Story"
              className="w-9 h-9 rounded-full bg-white text-stone-900 hover:bg-stone-100 flex items-center justify-center shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Main Spatial Row: Floating Left Icon Rail + Main Frosted Glass Window */}
        <div className="flex items-start gap-4 flex-1 min-w-0">
          {/* Detached Floating Vertical Icon Rail */}
          <aside
            aria-label="Primary navigation"
            className="hidden lg:flex flex-col items-center gap-1.5 spatial-capsule rounded-full py-2.5 px-2 sticky top-22 z-30 shrink-0"
          >
            {navItems
              .filter((item) => item.id !== 'settings')
              .map((item) => {
              const Icon = item.icon;
              const active = viewMode === item.id;
              return (
                <div key={item.id} className="relative group">
                  <button
                    type="button"
                    onClick={() => setViewMode(item.id)}
                    aria-label={item.label}
                    aria-current={active ? 'page' : undefined}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-stone-900 shadow-md'
                        : 'text-white/85 hover:text-white hover:bg-white/18'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                  </button>
                  <span
                    role="tooltip"
                    className="pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-3 px-2.5 py-1 rounded-lg bg-white text-stone-900 text-xs font-semibold shadow-lg whitespace-nowrap z-40"
                  >
                    {item.label}
                  </span>
                </div>
              );
            })}

            <div className="w-5 h-px bg-white/25 my-1" aria-hidden="true" />

            <div className="relative group">
              <button
                type="button"
                onClick={() => setViewMode('settings')}
                aria-label="Settings"
                aria-current={viewMode === 'settings' ? 'page' : undefined}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                  viewMode === 'settings'
                    ? 'bg-white text-stone-900 shadow-md'
                    : 'text-white/85 hover:text-white hover:bg-white/18'
                }`}
              >
                <Settings className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
              <span
                role="tooltip"
                className="pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-3 px-2.5 py-1 rounded-lg bg-white text-stone-900 text-xs font-semibold shadow-lg whitespace-nowrap z-40"
              >
                Settings
              </span>
            </div>

            <div className="relative group">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign Out"
                className="w-10 h-10 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/18 transition-all cursor-pointer"
              >
                <LogOut className="w-[17px] h-[17px]" aria-hidden="true" />
              </button>
              <span
                role="tooltip"
                className="pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-3 px-2.5 py-1 rounded-lg bg-white text-stone-900 text-xs font-semibold shadow-lg whitespace-nowrap z-40"
              >
                Sign Out
              </span>
            </div>
          </aside>

          {/* Main Floating Frosted Glass Window */}
          <main className="spatial-window rounded-[28px] p-4 sm:p-6 lg:p-7 flex-1 min-w-0 min-h-[calc(100vh-8.5rem)]">
            {/* Window Header Row (matches "Reports" + subtitle | dark segmented toggle + Export CSV) */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 mb-5 border-b border-stone-900/10">
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-[30px] font-bold tracking-tight text-stone-900 leading-tight">
                  {viewLabel}
                </h1>
                <p className="text-xs sm:text-sm text-stone-700 mt-1">
                  {viewSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {viewMode === 'board' && activeSprint && (
                  <div className="spatial-dark-pill inline-flex items-center rounded-full p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setBoardScope('active');
                        setSprintFilters([]);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                        boardScope === 'active' && sprintFilters.length === 0
                          ? 'bg-stone-950 text-white shadow-sm'
                          : 'text-white/85 hover:text-white'
                      }`}
                    >
                      {activeSprint}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoardScope('all')}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                        boardScope === 'all' || sprintFilters.length > 0
                          ? 'bg-stone-950 text-white shadow-sm'
                          : 'text-white/85 hover:text-white'
                      }`}
                    >
                      All sprints
                    </button>
                  </div>
                )}

                {canImportCsv && (isBoardOrTable || viewMode === 'backlog') && (
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(true)}
                    disabled={isLoadingStories}
                    className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Import CSV</span>
                  </button>
                )}

                {isBoardOrTable && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={isLoadingStories || filteredStories.length === 0}
                    className="spatial-dark-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>
                )}

                {viewMode === 'board' && backlogCount > 0 && boardScope === 'active' && (
                  <button
                    type="button"
                    onClick={() => setViewMode('backlog')}
                    className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span className="font-mono tabular-nums">
                      {backlogCount}
                    </span>
                    <span>in backlog</span>
                  </button>
                )}
              </div>
            </div>

            {(pendingInvite || inviteError) && (
              <div className="mb-5 glass-panel rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  {pendingInvite ? (
                    <>
                      <p className="text-sm font-semibold text-stone-900">
                        You&apos;ve been invited to join{' '}
                        {pendingInvite.workspaceName}
                      </p>
                      <p className="text-xs text-stone-600 mt-0.5">
                        Role:{' '}
                        <span className="capitalize">{pendingInvite.role}</span>
                        {pendingInvite.email
                          ? ` · Restricted to ${pendingInvite.email}`
                          : ''}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm font-medium text-red-800">
                      {inviteError}
                    </p>
                  )}
                  {pendingInvite && inviteError && (
                    <p className="text-xs text-red-700 mt-1">{inviteError}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pendingInvite &&
                    !pendingInvite.expired &&
                    !pendingInvite.accepted && (
                      <button
                        type="button"
                        onClick={() => void handleJoinInvite()}
                        disabled={isJoiningInvite}
                        className="btn-chromium inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full disabled:opacity-60 cursor-pointer"
                      >
                        {isJoiningInvite && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Join Workspace</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      setPendingInvite(null);
                      setInviteError(null);
                      clearInviteUrlParam();
                    }}
                    className="px-3 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {boardError && (
              <div
                role="alert"
                className="mb-5 rounded-2xl border border-red-300/70 bg-red-50/85 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-4 text-sm text-red-900"
              >
                <span>{boardError}</span>
                <button
                  type="button"
                  onClick={() => setBoardError(null)}
                  aria-label="Dismiss error"
                  className="p-1 text-red-700 hover:text-red-950 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isBoardOrTable && (
              <div className="relative z-30 mb-5 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex md:hidden relative w-full">
                    <Search
                      className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search stories, descriptions, or keys..."
                      aria-label="Search stories"
                      className="glass-input w-full rounded-full pl-9 pr-9 py-2 text-sm text-stone-900 placeholder:text-stone-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-stone-500 hover:text-stone-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Compact Workflow Stage Quick Filters */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStatusFilter('All')}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                        statusFilter === 'All'
                          ? 'bg-stone-900 text-white shadow-xs'
                          : 'bg-white/55 text-stone-700 hover:bg-white/80 hover:text-stone-900'
                      }`}
                    >
                      All{' '}
                      <span className="font-mono tabular-nums opacity-75 ml-0.5">
                        {stories.length}
                      </span>
                    </button>
                    {stages.map((stage) => (
                      <button
                        key={stage.id}
                        type="button"
                        onClick={() => setStatusFilter(stage.name)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                          statusFilter === stage.name
                            ? 'bg-stone-900 text-white shadow-xs'
                            : 'bg-white/55 text-stone-700 hover:bg-white/80 hover:text-stone-900'
                        }`}
                      >
                        {stage.name}{' '}
                        <span className="font-mono tabular-nums opacity-75 ml-0.5">
                          {statusCounts[stage.name] ?? 0}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <MultiSelectDropdown
                      label="Sprint"
                      options={sprintOptions}
                      selectedValues={sprintFilters}
                      onChange={setSprintFilters}
                      searchable={knownSprints.length > 5}
                      searchPlaceholder="Find sprint..."
                      align="left"
                    />

                    <DateRangeDropdown
                      value={dateRange}
                      onChange={setDateRange}
                      align="right"
                    />

                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:text-stone-950 underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                </div>

              {hasActiveFilters && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="font-mono tabular-nums text-slate-500">
                    Showing{' '}
                    {viewMode === 'board'
                      ? boardStories.length
                      : filteredStories.length}{' '}
                    of {stories.length}{' '}
                    {stories.length === 1 ? 'story' : 'stories'}
                    {isBoardScopedToActive && activeSprint
                      ? ` (${activeSprint})`
                      : ''}
                  </span>

                  {statusFilter !== 'All' && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setStatusFilter('All')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                      >
                        <span>Stage: {statusFilter}</span>
                        <X className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </>
                  )}

                  {assigneeFilters.map((value) => {
                    const label =
                      value === UNASSIGNED_VALUE ? 'Unassigned' : value;
                    return (
                      <React.Fragment key={`assignee-${value}`}>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={() => removeAssigneeFilter(value)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          <span>Assignee: {label}</span>
                          <X className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </React.Fragment>
                    );
                  })}

                  {priorityFilters.map((value) => {
                    const label =
                      value === NO_PRIORITY_VALUE ? 'No priority' : value;
                    return (
                      <React.Fragment key={`priority-${value}`}>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={() => removePriorityFilter(value)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          <span>Priority: {label}</span>
                          <X className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </React.Fragment>
                    );
                  })}

                  {sprintFilters.map((value) => {
                    const label =
                      value === NO_SPRINT_VALUE ? 'Backlog' : value;
                    return (
                      <React.Fragment key={`sprint-${value}`}>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSprintFilter(value)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          <span>Sprint: {label}</span>
                          <X className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        </button>
                      </React.Fragment>
                    );
                  })}

                  {dateRangeActive && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setDateRange(DEFAULT_DATE_RANGE)}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                      >
                        <span>Due: {formatDateRangeLabel(dateRange)}</span>
                        <X className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </>
                  )}

                  {searchQuery.trim() && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                      >
                        <span>Keyword: &ldquo;{searchQuery.trim()}&rdquo;</span>
                        <X className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {isBoardOrTable && (
            <BoardFilterBar
              stories={stories}
              knownAssignees={knownAssignees}
              filteredCount={
                viewMode === 'board'
                  ? boardStories.length
                  : filteredStories.length
              }
              selectedAssignees={assigneeFilters}
              selectedPriorities={priorityFilters}
              onChangeAssignees={setAssigneeFilters}
              onChangePriorities={setPriorityFilters}
            />
          )}

          {viewMode === 'board' && (
            <KanbanBoard
              stages={stages}
              stories={boardStories}
              isLoading={isLoadingStories}
              hasActiveFilters={hasActiveFilters}
              onSelectStory={openEditDrawer}
              onAddInColumn={openCreateDrawer}
              onQuickCreate={(status, title) =>
                handleQuickCreateStory(status, title)
              }
              onMoveStory={handleMoveStory}
              onUpdateSubtasks={handleUpdateSubtasks}
              onClearFilters={clearFilters}
            />
          )}

          {viewMode === 'backlog' && (
            <BacklogView
              stories={stories}
              stages={stages}
              knownSprints={knownSprints}
              activeSprint={activeSprint}
              isLoading={isLoadingStories}
              onSelectStory={openEditDrawer}
              onAssignSprint={handleAssignSprint}
              onBulkAssignSprint={(storyIds, sprint) =>
                handleBulkUpdate(storyIds, { sprint })
              }
              onQuickCreateInSprint={handleQuickCreateInSprint}
              onCreateSprint={handleCreateSprint}
              onSetActiveSprint={handleSetActiveSprint}
              onOpenBoard={() => setViewMode('board')}
            />
          )}

          {viewMode === 'table' && (
            <StoriesTable
              stages={stages}
              stories={filteredStories}
              knownSprints={knownSprints}
              knownAssignees={knownAssignees}
              isLoading={isLoadingStories}
              onSelectStory={openEditDrawer}
              onStatusChange={handleTableStatusChange}
              onBulkUpdate={handleBulkUpdate}
              onBulkDelete={handleBulkDelete}
              onCreateStory={() => openCreateDrawer(stages[0]?.name)}
            />
          )}

          {(viewMode === 'analytics' || viewMode === 'burndown') && (
            <SprintAnalyticsView
              key={viewMode}
              stories={stories}
              stages={stages}
              knownSprints={knownSprints}
              activeSprint={activeSprint}
              activeSprintFilter={activeSprintFilter}
              initialTab={viewMode === 'burndown' ? 'burndown' : 'velocity'}
              isLoading={isLoadingStories}
              onSelectSprintOnBoard={(sprintName) => {
                setBoardScope('all');
                setSprintFilters([sprintName]);
                setViewMode('board');
              }}
            />
          )}

          {viewMode === 'capacity' && (
            <TeamCapacityView
              key={activeWorkspace?.id ?? 'default'}
              workspaceId={activeWorkspace?.id ?? null}
              stories={stories}
              stages={stages}
              knownSprints={knownSprints}
              knownAssignees={knownAssignees}
              activeSprint={activeSprint}
              isLoading={isLoadingStories}
              onSelectStory={openEditDrawer}
              onViewMemberOnBoard={(assigneeKey, sprintName) => {
                setAssigneeFilters([assigneeKey]);
                if (sprintName) {
                  setBoardScope('all');
                  setSprintFilters([sprintName]);
                } else {
                  setBoardScope('all');
                  setSprintFilters([]);
                }
                setViewMode('board');
              }}
            />
          )}

          {viewMode === 'workload' && (
            <TeamWorkloadWidget
              stories={stories}
              stages={stages}
              knownSprints={knownSprints}
              activeSprintFilter={activeSprintFilter}
              selectedAssignees={assigneeFilters}
              onToggleAssignee={(assigneeValue) => {
                toggleAssigneeFilter(assigneeValue);
                setViewMode('board');
              }}
              isLoading={isLoadingStories}
              standalone
            />
          )}

          {viewMode === 'metrics' && (
            <MetricsView
              stories={stories}
              stages={stages}
              isLoading={isLoadingStories}
              onNavigateToBoard={(status) => {
                setStatusFilter(status);
                setViewMode('board');
              }}
            />
          )}

          {viewMode === 'settings' && activeWorkspace && (
            <WorkspaceSettingsView
              key={activeWorkspace.id}
              workspace={activeWorkspace}
              stories={stories}
              onWorkspaceUpdated={handleWorkspaceUpdated}
              onNotice={showNotice}
            />
          )}
          </main>
        </div>
      </div>

      {/* Bottom Floating Spatial Capsule Navigation Dock */}
      <nav
        aria-label="Workspace dock"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-1.5rem)]"
      >
        <div className="spatial-capsule rounded-full p-1.5 flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setViewMode(item.id)}
                className={`relative px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-stone-900'
                    : 'text-white/85 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="spatial-dock-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-white shadow-sm"
                  />
                )}
                <span className="relative z-10">{item.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() =>
              openCreateDrawer(
                statusFilter === 'All' ? stages[0]?.name : statusFilter
              )
            }
            aria-label="Quick create story"
            title="New Story"
            className="ml-1 w-9 h-9 rounded-full bg-white text-stone-900 hover:bg-stone-100 shadow-sm flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </nav>

      {/* Create Workspace Modal */}
      <AnimatePresence>
        {creatingWsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCreatingWsOpen(false)}
              className="absolute inset-0 bg-slate-900/25 backdrop-blur-xs"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              onSubmit={(e) => void handleCreateWorkspace(e)}
              className="glass-modal relative w-full max-w-sm rounded-2xl p-5 flex flex-col gap-4"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Create Workspace
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Start a new shared board and invite teammates.
                </p>
              </div>
              <input
                type="text"
                autoFocus
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                maxLength={80}
                placeholder="e.g. Mobile App Team"
                aria-label="New workspace name"
                className="glass-input w-full rounded-lg px-3 py-2 text-sm text-slate-900"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingWsOpen(false)}
                  className="btn-glass px-3.5 py-2 text-xs font-medium rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newWsName.trim() || isCreatingWs}
                  className="btn-chromium inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {isCreatingWs && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Create</span>
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      <StoryDrawer
        isOpen={drawerOpen}
        mode={drawerMode}
        stages={stages}
        initialStatus={drawerInitialStatus}
        initialSprint={drawerInitialSprint}
        story={selectedStory}
        knownAssignees={knownAssignees}
        knownSprints={knownSprints}
        onClose={() => setDrawerOpen(false)}
        onSave={handleSaveStory}
        onDelete={handleDeleteStory}
      />

      {activeWorkspace && (
        <BoardSettingsModal
          isOpen={boardSettingsOpen}
          workspace={activeWorkspace}
          stories={stories}
          onClose={() => setBoardSettingsOpen(false)}
          onWorkspaceUpdated={handleWorkspaceUpdated}
          onOpenFullSettings={() => setViewMode('settings')}
          onNotice={showNotice}
        />
      )}

      {canImportCsv && activeWorkspace && (
        <ImportCsvModal
          key={activeWorkspace.id}
          isOpen={importModalOpen}
          stages={stages}
          onClose={() => setImportModalOpen(false)}
          onImported={(created) => {
            setStories((prev) => [...prev, ...created]);
            showNotice(
              `Imported ${created.length} ${created.length === 1 ? 'story' : 'stories'}`
            );
            setImportModalOpen(false);
          }}
        />
      )}

      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-20 right-5 z-40 spatial-capsule rounded-full text-white px-4 py-2 text-xs font-medium shadow-xl"
          >
            {notice}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
