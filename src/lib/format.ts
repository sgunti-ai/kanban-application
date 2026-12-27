import type { BoardStage, StoryPriority, StoryStatus } from '@/src/lib/types.ts';

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isStageDone(
  status: StoryStatus,
  stages?: BoardStage[]
): boolean {
  if (stages && stages.length > 0) {
    const matched = stages.find((s) => s.name === status);
    if (matched) return matched.isDone;
  }
  return status.toLowerCase() === 'done';
}

export function getDoneStageSet(stages?: BoardStage[]): Set<string> {
  if (stages && stages.length > 0) {
    const doneNames = stages.filter((s) => s.isDone).map((s) => s.name);
    if (doneNames.length > 0) return new Set(doneNames);
    return new Set([stages[stages.length - 1].name]);
  }
  return new Set(['Done']);
}

export function isDueOverdue(
  dueDate: string | null,
  status: StoryStatus,
  stages?: BoardStage[]
): boolean {
  if (!dueDate || isStageDone(status, stages)) return false;
  return dueDate < getTodayIso();
}

export function isDueSoon(
  dueDate: string | null,
  status: StoryStatus,
  stages?: BoardStage[]
): boolean {
  if (!dueDate || isStageDone(status, stages)) return false;
  const today = getTodayIso();
  if (dueDate < today) return false;
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const dueMs = Date.parse(`${dueDate}T00:00:00Z`);
  const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
  return diffDays >= 0 && diffDays <= 2;
}

export function formatShortDate(dueDate: string | null): string {
  if (!dueDate) return 'No due date';
  const parsed = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dueDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function priorityRank(priority: StoryPriority | null): number {
  if (priority === 'High') return 3;
  if (priority === 'Medium') return 2;
  if (priority === 'Low') return 1;
  return 0;
}

export function priorityTextClass(priority: StoryPriority | null): string {
  if (priority === 'High') return 'text-red-700';
  if (priority === 'Medium') return 'text-amber-700';
  if (priority === 'Low') return 'text-slate-600';
  return 'text-slate-400';
}

export function statusDescription(
  status: StoryStatus,
  stages?: BoardStage[]
): string {
  if (stages) {
    const found = stages.find((s) => s.name === status);
    if (found?.description) return found.description;
  }
  if (status === 'To Do') return 'Queued and ready to start';
  if (status === 'In Progress') return 'Actively being worked on';
  if (status === 'Review') return 'Ready for QA or peer review';
  if (status === 'Done') return 'Completed and verified';
  return 'Custom workflow stage';
}

export function formatRelativeTime(timestamp: string): string {
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return '';

  const diffSeconds = Math.floor((Date.now() - parsed.getTime()) / 1000);
  if (diffSeconds < 45) return 'Just now';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year:
      parsed.getFullYear() !== new Date().getFullYear()
        ? 'numeric'
        : undefined,
  });
}
