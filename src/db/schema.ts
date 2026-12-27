import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  DEFAULT_BOARD_STAGES,
  type BoardStage,
  type StorySubtask,
} from '../lib/types.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  hasSeeded: boolean('has_seeded').notNull().default(false),
  nextStoryNumber: integer('next_story_number').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  stages: jsonb('stages')
    .$type<BoardStage[]>()
    .notNull()
    .default(DEFAULT_BOARD_STAGES),
  hasSeeded: boolean('has_seeded').notNull().default(false),
  nextStoryNumber: integer('next_story_number').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('workspace_members_ws_user_uidx').on(
      table.workspaceId,
      table.userId
    ),
    index('workspace_members_user_idx').on(table.userId),
  ]
);

export const workspaceInvites = pgTable(
  'workspace_invites',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    token: text('token').notNull().unique(),
    email: text('email'),
    role: text('role').notNull().default('member'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    acceptedByUserId: integer('accepted_by_user_id').references(
      () => users.id,
      { onDelete: 'set null' }
    ),
    acceptedAt: timestamp('accepted_at'),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('workspace_invites_ws_idx').on(table.workspaceId)]
);

export const stories = pgTable(
  'stories',
  {
    id: serial('id').primaryKey(),
    storyKey: text('story_key').notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id').references(() => workspaces.id, {
      onDelete: 'cascade',
    }),
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').notNull().default('To Do'),
    assignee: text('assignee'),
    priority: text('priority'),
    dueDate: text('due_date'),
    sprint: text('sprint'),
    storyPoints: integer('story_points'),
    subtasks: jsonb('subtasks').$type<StorySubtask[]>().notNull().default([]),
    acceptanceCriteria: jsonb('acceptance_criteria')
      .$type<string[]>()
      .notNull()
      .default([]),
    position: integer('position').notNull().default(0),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('stories_user_status_pos_idx').on(
      table.userId,
      table.status,
      table.position
    ),
    index('stories_workspace_status_pos_idx').on(
      table.workspaceId,
      table.status,
      table.position
    ),
  ]
);

export const storyActivity = pgTable(
  'story_activity',
  {
    id: serial('id').primaryKey(),
    storyId: integer('story_id')
      .references(() => stories.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id').references(() => workspaces.id, {
      onDelete: 'cascade',
    }),
    entryType: text('entry_type').notNull().default('comment'),
    authorName: text('author_name').notNull(),
    authorEmail: text('author_email'),
    authorPhotoUrl: text('author_photo_url'),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('story_activity_story_created_idx').on(
      table.storyId,
      table.createdAt
    ),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  stories: many(stories),
  activities: many(storyActivity),
  memberships: many(workspaceMembers),
  ownedWorkspaces: many(workspaces),
}));

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  owner: one(users, {
    fields: [workspaces.ownerId],
    references: [users.id],
  }),
  members: many(workspaceMembers),
  invites: many(workspaceInvites),
  stories: many(stories),
}));

export const workspaceMembersRelations = relations(
  workspaceMembers,
  ({ one }) => ({
    workspace: one(workspaces, {
      fields: [workspaceMembers.workspaceId],
      references: [workspaces.id],
    }),
    user: one(users, {
      fields: [workspaceMembers.userId],
      references: [users.id],
    }),
  })
);

export const workspaceInvitesRelations = relations(
  workspaceInvites,
  ({ one }) => ({
    workspace: one(workspaces, {
      fields: [workspaceInvites.workspaceId],
      references: [workspaces.id],
    }),
  })
);

export const storiesRelations = relations(stories, ({ one, many }) => ({
  owner: one(users, {
    fields: [stories.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [stories.workspaceId],
    references: [workspaces.id],
  }),
  activities: many(storyActivity),
}));

export const storyActivityRelations = relations(storyActivity, ({ one }) => ({
  story: one(stories, {
    fields: [storyActivity.storyId],
    references: [stories.id],
  }),
  author: one(users, {
    fields: [storyActivity.userId],
    references: [users.id],
  }),
}));

export type UserRow = typeof users.$inferSelect;
export type WorkspaceRow = typeof workspaces.$inferSelect;
export type WorkspaceMemberRow = typeof workspaceMembers.$inferSelect;
export type WorkspaceInviteRow = typeof workspaceInvites.$inferSelect;
export type StoryRow = typeof stories.$inferSelect;
export type StoryActivityRow = typeof storyActivity.$inferSelect;
