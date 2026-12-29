import type {
  BoardStage,
  StoryInput,
  StoryPriority,
  StorySubtask,
} from '@/src/lib/types.ts';

export type ImportFieldKey =
  | 'title'
  | 'description'
  | 'status'
  | 'priority'
  | 'sprint'
  | 'storyPoints'
  | 'assignee'
  | 'dueDate'
  | 'subtasks'
  | 'acceptanceCriteria';

export interface ImportFieldDef {
  key: ImportFieldKey;
  label: string;
  required?: boolean;
  hint: string;
}

export const IMPORT_FIELDS: ImportFieldDef[] = [
  {
    key: 'title',
    label: 'Title',
    required: true,
    hint: 'Story title or summary',
  },
  {
    key: 'description',
    label: 'Description',
    hint: 'Details, body, or notes',
  },
  {
    key: 'status',
    label: 'Stage / Status',
    hint: 'Column or workflow state',
  },
  {
    key: 'priority',
    label: 'Priority',
    hint: 'High, Medium, Low (maps Jira/Linear labels)',
  },
  {
    key: 'sprint',
    label: 'Sprint',
    hint: 'Sprint or iteration name (blank = Backlog)',
  },
  {
    key: 'storyPoints',
    label: 'Story Points',
    hint: 'Whole number 0–100',
  },
  {
    key: 'assignee',
    label: 'Assignee',
    hint: 'Owner name or email',
  },
  {
    key: 'dueDate',
    label: 'Due Date',
    hint: 'YYYY-MM-DD or MM/DD/YYYY',
  },
  {
    key: 'subtasks',
    label: 'Subtasks',
    hint: 'Separated by ; or newline ([x] for done)',
  },
  {
    key: 'acceptanceCriteria',
    label: 'Acceptance Criteria',
    hint: 'Separated by ; or newline',
  },
];

export type ColumnMapping = Partial<Record<ImportFieldKey, number>>;

export interface ParsedCsvData {
  headers: string[];
  rows: string[][];
}

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_STORIES = 200;

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, CRLF/LF,
 * quoted fields, escaped quotes (""), and embedded newlines.
 */
export function parseCsvText(rawText: string): ParsedCsvData {
  const text = rawText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell.trim());
      currentCell = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push(currentRow);
      }
      currentRow = [];
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      currentCell = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push(currentRow);
      }
      currentRow = [];
    } else {
      currentCell += ch;
    }
  }

  // Flush final cell/row
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      records.push(currentRow);
    }
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].map((h, idx) => h || `Column ${idx + 1}`);
  const colCount = headers.length;
  const rows = records.slice(1).map((row) => {
    const normalized = row.slice(0, colCount);
    while (normalized.length < colCount) {
      normalized.push('');
    }
    return normalized;
  });

  return { headers, rows };
}

const FIELD_HEADER_ALIASES: Record<ImportFieldKey, string[]> = {
  title: [
    'title',
    'summary',
    'story title',
    'story',
    'name',
    'issue',
    'issue summary',
    'task',
    'task name',
    'card name',
    'card',
    'subject',
  ],
  description: [
    'description',
    'details',
    'body',
    'notes',
    'desc',
    'issue description',
    'story description',
  ],
  status: [
    'status',
    'stage',
    'state',
    'column',
    'list',
    'list name',
    'workflow',
    'workflow stage',
    'board column',
  ],
  priority: ['priority', 'urgency', 'severity', 'importance', 'prio'],
  sprint: ['sprint', 'iteration', 'cycle', 'milestone', 'release', 'backlog'],
  storyPoints: [
    'story points',
    'story point estimate',
    'story point',
    'points',
    'estimate',
    'sp',
    'pts',
    'size',
  ],
  assignee: [
    'assignee',
    'owner',
    'assigned to',
    'member',
    'members',
    'developer',
    'responsible',
  ],
  dueDate: [
    'due date',
    'due',
    'target date',
    'deadline',
    'end date',
    'date due',
  ],
  subtasks: ['subtasks', 'sub-tasks', 'sub tasks', 'checklist', 'tasks'],
  acceptanceCriteria: [
    'acceptance criteria',
    'criteria',
    'ac',
    'definition of done',
    'dod',
  ],
};

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function autoMapColumns(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const usedCols = new Set<number>();
  const normalizedHeaders = headers.map(normalizeHeader);

  // Pass 1: exact alias matches
  for (const field of IMPORT_FIELDS) {
    const aliases = FIELD_HEADER_ALIASES[field.key];
    const exactIdx = normalizedHeaders.findIndex(
      (h, idx) => !usedCols.has(idx) && aliases.includes(h)
    );
    if (exactIdx >= 0) {
      mapping[field.key] = exactIdx;
      usedCols.add(exactIdx);
    }
  }

  // Pass 2: substring matches for remaining fields
  for (const field of IMPORT_FIELDS) {
    if (mapping[field.key] !== undefined) continue;
    const aliases = FIELD_HEADER_ALIASES[field.key];
    const partialIdx = normalizedHeaders.findIndex(
      (h, idx) =>
        !usedCols.has(idx) &&
        aliases.some((alias) => alias.length >= 4 && h.includes(alias))
    );
    if (partialIdx >= 0) {
      mapping[field.key] = partialIdx;
      usedCols.add(partialIdx);
    }
  }

  return mapping;
}

export function suggestStageForStatus(
  rawStatus: string,
  stages: BoardStage[],
  fallbackStageName: string
): string {
  const trimmed = rawStatus.trim();
  if (!trimmed) return fallbackStageName;

  const lower = trimmed.toLowerCase();

  // Exact match
  const exact = stages.find((s) => s.name.toLowerCase() === lower);
  if (exact) return exact.name;

  const doneStage = stages.find((s) => s.isDone) ?? stages[stages.length - 1];
  const firstStage = stages[0];
  const progressStage = stages.find((s) =>
    /progress|doing|active|wip|develop/i.test(s.name)
  );
  const reviewStage = stages.find((s) =>
    /review|qa|test|verify|approval/i.test(s.name)
  );

  if (
    /^(done|closed|completed?|resolved|finished|shipped|released|accepted|archived)$/.test(
      lower
    )
  ) {
    return doneStage?.name ?? fallbackStageName;
  }

  if (
    /review|in review|code review|qa|testing|test|pr\b|verification|approval/.test(
      lower
    )
  ) {
    return reviewStage?.name ?? progressStage?.name ?? fallbackStageName;
  }

  if (
    /progress|doing|active|wip|started|working|building|implement|dev/.test(
      lower
    )
  ) {
    return progressStage?.name ?? fallbackStageName;
  }

  if (
    /to ?do|backlog|open|new|ready|planned|icebox|selected|unstarted|triage/.test(
      lower
    )
  ) {
    return firstStage?.name ?? fallbackStageName;
  }

  return fallbackStageName;
}

export function normalizePriority(raw: string): StoryPriority | null {
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === 'none' || lower === 'n/a' || lower === '-') {
    return null;
  }
  if (/^(highest|critical|urgent|blocker|high|p0|p1|sev ?0|sev ?1)$/.test(lower)) {
    return 'High';
  }
  if (/^(medium|med|normal|moderate|standard|p2|sev ?2)$/.test(lower)) {
    return 'Medium';
  }
  if (/^(low|lowest|minor|trivial|nice to have|p3|p4|sev ?3|sev ?4)$/.test(lower)) {
    return 'Low';
  }
  if (lower.includes('high') || lower.includes('urgent') || lower.includes('crit')) {
    return 'High';
  }
  if (lower.includes('med') || lower.includes('norm')) {
    return 'Medium';
  }
  if (lower.includes('low') || lower.includes('minor')) {
    return 'Low';
  }
  return null;
}

export function normalizeSprint(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower === 'backlog' ||
    lower === 'unassigned' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === '-'
  ) {
    return null;
  }
  return trimmed.slice(0, 60);
}

export function normalizeStoryPoints(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Math.round(Number(match[0]));
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(100, num);
}

export function normalizeDueDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Already YYYY-MM-DD or starts with YYYY-MM-DD (ISO timestamp)
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    const d = new Date(`${candidate}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return candidate;
  }

  // MM/DD/YYYY or M/D/YYYY
  const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (usMatch) {
    const year =
      usMatch[3].length === 2 ? `20${usMatch[3]}` : usMatch[3].padStart(4, '0');
    const month = usMatch[1].padStart(2, '0');
    const day = usMatch[2].padStart(2, '0');
    const mNum = Number(month);
    const dNum = Number(day);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      const candidate = `${year}-${month}-${day}`;
      const d = new Date(`${candidate}T00:00:00Z`);
      if (!Number.isNaN(d.getTime())) return candidate;
    }
  }

  // Fallback native parse
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getUTCFullYear();
    if (year >= 1990 && year <= 2100) {
      return parsed.toISOString().slice(0, 10);
    }
  }

  return null;
}

export function normalizeSubtasks(raw: string, rowIndex: number): StorySubtask[] {
  if (!raw.trim()) return [];
  const parts = raw
    .split(/[;\r\n]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 50);

  return parts
    .map((part, idx) => {
      const doneMatch = part.match(/^\[(x|X)\]\s*(.+)$/);
      const todoMatch = part.match(/^\[\s?\]\s*(.+)$/);
      const done = Boolean(doneMatch);
      const title = (doneMatch?.[2] ?? todoMatch?.[1] ?? part)
        .trim()
        .slice(0, 240);
      if (!title) return null;
      return {
        id: `imp-${rowIndex}-${idx + 1}`,
        title,
        done,
      };
    })
    .filter((item): item is StorySubtask => item !== null);
}

export function normalizeAcceptanceCriteria(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(/[;\r\n]+/)
    .map((p) => p.trim().slice(0, 400))
    .filter(Boolean)
    .slice(0, 50);
}

export interface AlignedImportResult {
  validStories: StoryInput[];
  skippedRows: number;
  truncatedRows: number;
}

export function alignCsvRowsToStories(
  rows: string[][],
  mapping: ColumnMapping,
  stageMap: Record<string, string>,
  stages: BoardStage[],
  defaultStageName: string
): AlignedImportResult {
  const validStories: StoryInput[] = [];
  let skippedRows = 0;
  let truncatedRows = 0;

  const getCell = (row: string[], field: ImportFieldKey): string => {
    const colIdx = mapping[field];
    if (colIdx === undefined || colIdx < 0) return '';
    return (row[colIdx] ?? '').trim();
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const title = getCell(row, 'title').slice(0, 160);
    if (!title) {
      skippedRows += 1;
      continue;
    }

    if (validStories.length >= MAX_IMPORT_STORIES) {
      truncatedRows += 1;
      continue;
    }

    const rawStatus = getCell(row, 'status');
    const statusKey = rawStatus.trim().toLowerCase();
    const mappedStage =
      (rawStatus ? stageMap[statusKey] : undefined) ||
      suggestStageForStatus(rawStatus, stages, defaultStageName);

    const safeStage = stages.some((s) => s.name === mappedStage)
      ? mappedStage
      : defaultStageName;

    const rawAssignee = getCell(row, 'assignee');
    const assignee =
      rawAssignee && rawAssignee.toLowerCase() !== 'unassigned'
        ? rawAssignee.slice(0, 100)
        : null;

    const description = getCell(row, 'description').slice(0, 4000) || null;
    const priority = normalizePriority(getCell(row, 'priority'));
    const sprint = normalizeSprint(getCell(row, 'sprint'));
    const storyPoints = normalizeStoryPoints(getCell(row, 'storyPoints'));
    const dueDate = normalizeDueDate(getCell(row, 'dueDate'));
    const subtasks = normalizeSubtasks(getCell(row, 'subtasks'), i);
    const acceptanceCriteria = normalizeAcceptanceCriteria(
      getCell(row, 'acceptanceCriteria')
    );

    validStories.push({
      title,
      description,
      status: safeStage,
      assignee,
      priority,
      sprint,
      storyPoints,
      dueDate,
      subtasks,
      acceptanceCriteria,
    });
  }

  return { validStories, skippedRows, truncatedRows };
}

export function downloadCsvTemplate(stages: BoardStage[]): void {
  const firstStage = stages[0]?.name ?? 'To Do';
  const secondStage = stages[1]?.name ?? firstStage;
  const doneStage = stages.find((s) => s.isDone)?.name ?? 'Done';

  const csv = [
    'Title,Description,Status,Priority,Sprint,Story Points,Assignee,Due Date,Subtasks,Acceptance Criteria',
    `"Build user profile editor","Allow members to update display name and avatar",${firstStage},High,Sprint 3,5,"Maya Patel",2027-01-15,"[ ] Build form; [ ] Upload avatar","Changes persist on refresh; Errors shown inline"`,
    `"Improve search response time","Add index for story key lookups",${secondStage},Medium,Sprint 3,3,"David Kim",2027-01-18,"[x] Benchmark query; [ ] Add index","Search responds under 150ms"`,
    `"Document release checklist","Steps for staging and production rollouts",${doneStage},Low,Backlog,2,"Hannah Morales",2027-01-22,"","Published in team handbook"`,
  ].join('\r\n');

  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'relayboard-import-template.csv';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
