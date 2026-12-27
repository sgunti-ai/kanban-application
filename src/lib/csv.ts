import type { Story } from '@/src/lib/types.ts';
import { getTodayIso } from '@/src/lib/format.ts';

function neutralizeFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function escapeCsvCell(raw: string | null | undefined): string {
  if (raw == null || raw === '') return '';
  const safe = neutralizeFormula(String(raw));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toIsoDateOnly(timestamp: string | null | undefined): string {
  if (!timestamp) return '';
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return timestamp;
  return parsed.toISOString().slice(0, 10);
}

const CSV_HEADERS = [
  'Story Key',
  'Title',
  'Description',
  'Status',
  'Priority',
  'Sprint',
  'Story Points',
  'Assignee',
  'Due Date',
  'Subtasks',
  'Acceptance Criteria',
  'Completed Date',
  'Created Date',
  'Updated Date',
];

export function serializeStoriesToCsv(stories: Story[]): string {
  const lines: string[] = [CSV_HEADERS.map(escapeCsvCell).join(',')];

  for (const story of stories) {
    const row = [
      story.storyKey,
      story.title,
      story.description ?? '',
      story.status,
      story.priority ?? '',
      story.sprint ?? 'Backlog',
      story.storyPoints != null ? String(story.storyPoints) : '',
      story.assignee ?? 'Unassigned',
      story.dueDate ?? '',
      story.subtasks.length > 0
        ? story.subtasks
            .map((t) => `${t.done ? '[x]' : '[ ]'} ${t.title}`)
            .join('; ')
        : '',
      story.acceptanceCriteria.length > 0
        ? story.acceptanceCriteria.join('; ')
        : '',
      toIsoDateOnly(story.completedAt),
      toIsoDateOnly(story.createdAt),
      toIsoDateOnly(story.updatedAt),
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadStoriesCsv(
  stories: Story[],
  options: { filtered?: boolean } = {}
): string {
  const csvContent = serializeStoriesToCsv(stories);
  const dateStamp = getTodayIso();
  const suffix = options.filtered ? 'filtered-' : '';
  const filename = `relayboard-stories-${suffix}${dateStamp}.csv`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return filename;
}
