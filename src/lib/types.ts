import { z } from 'zod';

export interface BoardStage {
  id: string;
  name: string;
  description: string;
  isDone: boolean;
}

export const DEFAULT_BOARD_STAGES: BoardStage[] = [
  {
    id: 'to-do',
    name: 'To Do',
    description: 'Queued and ready to start',
    isDone: false,
  },
  {
    id: 'in-progress',
    name: 'In Progress',
    description: 'Actively being worked on',
    isDone: false,
  },
  {
    id: 'review',
    name: 'Review',
    description: 'Ready for QA or peer review',
    isDone: false,
  },
  {
    id: 'done',
    name: 'Done',
    description: 'Completed and verified',
    isDone: true,
  },
];

export const STORY_STATUSES = [
  'To Do',
  'In Progress',
  'Review',
  'Done',
] as const;

export type StoryStatus = string;

export const STORY_PRIORITIES = ['Low', 'Medium', 'High'] as const;
export type StoryPriority = (typeof STORY_PRIORITIES)[number];

export const DEFAULT_SPRINTS = ['Sprint 1', 'Sprint 2', 'Sprint 3'] as const;

export const STORY_POINT_OPTIONS = [1, 2, 3, 5, 8, 13] as const;

export const WORKSPACE_ROLES = ['owner', 'admin', 'member'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export const boardStageSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z
    .string()
    .trim()
    .min(1, 'Stage name is required')
    .max(36, 'Stage name must be 36 characters or fewer'),
  description: z
    .string()
    .trim()
    .max(100, 'Stage description must be 100 characters or fewer')
    .default(''),
  isDone: z.boolean().default(false),
});

export const storyStatusSchema = z
  .string()
  .trim()
  .min(1, 'Stage is required')
  .max(36, 'Stage name must be 36 characters or fewer');

export const storySubtaskSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z
    .string()
    .trim()
    .min(1, 'Subtask cannot be empty')
    .max(240, 'Subtask must be 240 characters or fewer'),
  done: z.boolean().default(false),
});

export interface StorySubtask {
  id: string;
  title: string;
  done: boolean;
}

export const acceptanceCriterionSchema = z
  .string()
  .trim()
  .min(1, 'Acceptance criterion cannot be empty')
  .max(300, 'Acceptance criterion must be 300 characters or fewer');

export const generateStoryDetailsSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Enter a story title before generating details.')
    .max(160, 'Title must be 160 characters or fewer'),
  description: z
    .string()
    .trim()
    .max(4000, 'Description must be 4000 characters or fewer')
    .nullable()
    .optional(),
  priority: z.enum(STORY_PRIORITIES).nullable().optional(),
  storyPoints: z.number().int().min(0).max(100).nullable().optional(),
});

export const assistStorySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Enter a story title before using AI assist.')
    .max(160, 'Title must be 160 characters or fewer'),
  description: z
    .string()
    .trim()
    .max(4000, 'Description must be 4000 characters or fewer')
    .nullable()
    .optional(),
  priority: z.enum(STORY_PRIORITIES).nullable().optional(),
  subtasks: z.array(z.string().trim().max(240)).max(20).optional(),
});

export const createStorySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Story title is required')
    .max(160, 'Title must be 160 characters or fewer'),
  description: z
    .string()
    .trim()
    .max(4000, 'Description must be 4000 characters or fewer')
    .nullable()
    .optional(),
  status: storyStatusSchema.default('To Do'),
  assignee: z
    .string()
    .trim()
    .max(100, 'Assignee name must be 100 characters or fewer')
    .nullable()
    .optional(),
  priority: z.enum(STORY_PRIORITIES).nullable().optional(),
  sprint: z
    .string()
    .trim()
    .max(60, 'Sprint name must be 60 characters or fewer')
    .nullable()
    .optional(),
  storyPoints: z
    .number()
    .int('Story points must be a whole number')
    .min(0, 'Story points cannot be negative')
    .max(100, 'Story points must be 100 or fewer')
    .nullable()
    .optional(),
  dueDate: z
    .union([
      z.string().regex(datePattern, 'Due date must use YYYY-MM-DD format'),
      z.literal(''),
      z.null(),
    ])
    .optional(),
  subtasks: z.array(storySubtaskSchema).max(50).optional(),
  acceptanceCriteria: z.array(acceptanceCriterionSchema).max(50).optional(),
});

export const updateStorySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Story title is required')
    .max(160, 'Title must be 160 characters or fewer')
    .optional(),
  description: z
    .string()
    .trim()
    .max(4000, 'Description must be 4000 characters or fewer')
    .nullable()
    .optional(),
  status: storyStatusSchema.optional(),
  assignee: z
    .string()
    .trim()
    .max(100, 'Assignee name must be 100 characters or fewer')
    .nullable()
    .optional(),
  priority: z.enum(STORY_PRIORITIES).nullable().optional(),
  sprint: z
    .string()
    .trim()
    .max(60, 'Sprint name must be 60 characters or fewer')
    .nullable()
    .optional(),
  storyPoints: z
    .number()
    .int('Story points must be a whole number')
    .min(0, 'Story points cannot be negative')
    .max(100, 'Story points must be 100 or fewer')
    .nullable()
    .optional(),
  dueDate: z
    .union([
      z.string().regex(datePattern, 'Due date must use YYYY-MM-DD format'),
      z.literal(''),
      z.null(),
    ])
    .optional(),
  subtasks: z.array(storySubtaskSchema).max(50).optional(),
  acceptanceCriteria: z.array(acceptanceCriterionSchema).max(50).optional(),
  position: z.number().int().min(0).optional(),
});

export const reorderStoriesSchema = z.object({
  storyId: z.number().int().positive(),
  targetStatus: storyStatusSchema,
  orderedIds: z.array(z.number().int().positive()).max(500),
});

export const bulkStoriesSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update'),
    storyIds: z.array(z.number().int().positive()).min(1).max(200),
    patch: z.object({
      status: storyStatusSchema.optional(),
      sprint: z.string().trim().max(60).nullable().optional(),
      assignee: z.string().trim().max(100).nullable().optional(),
      priority: z.enum(STORY_PRIORITIES).nullable().optional(),
    }),
  }),
  z.object({
    action: z.literal('delete'),
    storyIds: z.array(z.number().int().positive()).min(1).max(200),
  }),
]);

export const importStoriesSchema = z.object({
  stories: z
    .array(createStorySchema)
    .min(1, 'At least one story is required to import')
    .max(200, 'You can import up to 200 stories at a time'),
});

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Workspace name is required')
    .max(80, 'Workspace name must be 80 characters or fewer'),
});

export const updateWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Workspace name is required')
    .max(80, 'Workspace name must be 80 characters or fewer')
    .optional(),
  stages: z.array(boardStageSchema).min(2, 'At least 2 board stages are required').max(8, 'Maximum 8 board stages allowed').optional(),
  stageMappings: z.record(z.string(), z.string()).optional(),
});

export const createInviteSchema = z.object({
  email: z
    .union([z.string().trim().email('Enter a valid email address'), z.literal(''), z.null()])
    .optional(),
  role: z.enum(['admin', 'member']).default('member'),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'member']),
});

export interface Story {
  id: number;
  workspaceId: number | null;
  storyKey: string;
  title: string;
  description: string | null;
  status: StoryStatus;
  assignee: string | null;
  priority: StoryPriority | null;
  sprint: string | null;
  storyPoints: number | null;
  dueDate: string | null;
  subtasks: StorySubtask[];
  acceptanceCriteria: string[];
  position: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoryInput {
  title: string;
  description?: string | null;
  status: StoryStatus;
  assignee?: string | null;
  priority?: StoryPriority | null;
  sprint?: string | null;
  storyPoints?: number | null;
  dueDate?: string | null;
  subtasks?: StorySubtask[];
  acceptanceCriteria?: string[];
}

export const STORY_ACTIVITY_TYPES = ['comment', 'activity'] as const;
export type StoryActivityType = (typeof STORY_ACTIVITY_TYPES)[number];

export const createCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment must be 2000 characters or fewer'),
});

export const updateCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment must be 2000 characters or fewer'),
});

export interface StoryActivityItem {
  id: number;
  storyId: number;
  entryType: StoryActivityType;
  authorName: string;
  authorEmail: string | null;
  authorPhotoUrl: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceSummary {
  id: number;
  name: string;
  role: WorkspaceRole;
  stages: BoardStage[];
  memberCount: number;
  createdAt: string;
}

export interface WorkspaceMember {
  id: number;
  userId: number;
  role: WorkspaceRole;
  name: string;
  email: string;
  photoUrl: string | null;
  joinedAt: string;
}

export interface WorkspaceInvite {
  id: number;
  token: string;
  email: string | null;
  role: 'admin' | 'member';
  expiresAt: string;
  createdAt: string;
}

export interface WorkspaceDetails extends WorkspaceSummary {
  members: WorkspaceMember[];
  pendingInvites: WorkspaceInvite[];
}
