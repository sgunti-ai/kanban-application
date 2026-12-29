import { and, asc, eq, inArray, max, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  stories,
  storyActivity,
  workspaces,
  type StoryRow,
} from './schema.ts';
import type { ActivityActor } from './comments.ts';
import type {
  BoardStage,
  Story,
  StoryInput,
  StoryPriority,
  StoryStatus,
  StorySubtask,
} from '../lib/types.ts';
import { formatShortDate, isStageDone } from '../lib/format.ts';

function buildActivityActor(actor?: ActivityActor): ActivityActor {
  return {
    name: actor?.name?.trim() || 'Team Member',
    email: actor?.email ?? null,
    photoUrl: actor?.photoUrl ?? null,
  };
}

function normalizeSubtasks(raw: unknown): StorySubtask[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is StorySubtask =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as StorySubtask).id === 'string' &&
        typeof (item as StorySubtask).title === 'string'
    )
    .map((item) => ({
      id: item.id.trim(),
      title: item.title.trim(),
      done: Boolean(item.done),
    }))
    .filter((item) => item.id.length > 0 && item.title.length > 0);
}

function normalizeCriteria(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function serializeStory(row: StoryRow): Story {
  return {
    id: row.id,
    workspaceId: row.workspaceId ?? null,
    storyKey: row.storyKey,
    title: row.title,
    description: row.description,
    status: row.status as StoryStatus,
    assignee: row.assignee,
    priority: (row.priority as StoryPriority | null) ?? null,
    sprint: row.sprint ?? null,
    storyPoints: row.storyPoints ?? null,
    dueDate: row.dueDate,
    subtasks: normalizeSubtasks(row.subtasks),
    acceptanceCriteria: normalizeCriteria(row.acceptanceCriteria),
    position: row.position,
    completedAt: row.completedAt
      ? row.completedAt instanceof Date
        ? row.completedAt.toISOString()
        : String(row.completedAt)
      : null,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : String(row.updatedAt),
  };
}

function addDaysIso(daysFromNow: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date.toISOString().slice(0, 10);
}

function addDaysDate(daysFromNow: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date;
}

export async function seedStarterStoriesIfNeeded(
  workspaceId: number,
  ownerUserId: number
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const claimed = await tx
        .update(workspaces)
        .set({ hasSeeded: true, nextStoryNumber: 8 })
        .where(
          and(eq(workspaces.id, workspaceId), eq(workspaces.hasSeeded, false))
        )
        .returning({ id: workspaces.id });

      if (claimed.length === 0) {
        return;
      }

      const existing = await tx
        .select({ id: stories.id })
        .from(stories)
        .where(eq(stories.workspaceId, workspaceId))
        .limit(1);

      if (existing.length > 0) {
        return;
      }

      const starterRows = [
        {
          storyKey: 'ST-1',
          userId: ownerUserId,
          workspaceId,
          title: 'Design onboarding checklist for new workspaces',
          description:
            'Outline the three setup steps shown after a team creates its first board, including member invites and default workflow states.',
          status: 'To Do',
          assignee: 'Maya Patel',
          priority: 'High',
          sprint: 'Sprint 2',
          storyPoints: 5,
          dueDate: addDaysIso(3),
          position: 0,
        },
        {
          storyKey: 'ST-2',
          userId: ownerUserId,
          workspaceId,
          title: 'Add CSV export for sprint retrospective reports',
          description:
            'Allow project leads to export filtered stories with status, assignee, priority, and due date columns for weekly reviews.',
          status: 'To Do',
          assignee: 'David Kim',
          priority: 'Medium',
          sprint: 'Sprint 2',
          storyPoints: 3,
          dueDate: addDaysIso(6),
          position: 1,
        },
        {
          storyKey: 'ST-3',
          userId: ownerUserId,
          workspaceId,
          title: 'Document REST API pagination parameters',
          description:
            'Clarify cursor behavior, default page limits, and rate-limit headers in the developer portal.',
          status: 'To Do',
          assignee: 'Hannah Morales',
          priority: 'Low',
          sprint: null,
          storyPoints: 2,
          dueDate: addDaysIso(10),
          position: 2,
        },
        {
          storyKey: 'ST-4',
          userId: ownerUserId,
          workspaceId,
          title: 'Optimize dashboard query indexes for large boards',
          description:
            'Verify composite indexing on status and position columns so boards with over 500 stories stay responsive.',
          status: 'In Progress',
          assignee: 'James Carter',
          priority: 'High',
          sprint: 'Sprint 1',
          storyPoints: 8,
          dueDate: addDaysIso(1),
          position: 0,
        },
        {
          storyKey: 'ST-5',
          userId: ownerUserId,
          workspaceId,
          title: 'Keyboard navigation for story quick-edit drawer',
          description:
            'Ensure Escape closes the drawer, focus returns to the originating card, and Tab stays trapped inside the form.',
          status: 'Review',
          assignee: 'Maya Patel',
          priority: 'Medium',
          sprint: 'Sprint 1',
          storyPoints: 3,
          dueDate: addDaysIso(4),
          position: 0,
        },
        {
          storyKey: 'ST-6',
          userId: ownerUserId,
          workspaceId,
          title: 'Configure automated backups for production database',
          description:
            'Enable daily snapshot scheduling with 14-day retention and verify restore instructions with engineering.',
          status: 'Done',
          assignee: 'James Carter',
          priority: 'High',
          sprint: 'Sprint 1',
          storyPoints: 5,
          dueDate: addDaysIso(-2),
          completedAt: addDaysDate(-2),
          position: 0,
        },
        {
          storyKey: 'ST-7',
          userId: ownerUserId,
          workspaceId,
          title: 'Audit color contrast on secondary metadata labels',
          description:
            'Updated muted date and assignee text tokens across light surfaces to exceed WCAG AA 4.5:1 ratio.',
          status: 'Done',
          assignee: 'Hannah Morales',
          priority: 'Low',
          sprint: 'Sprint 1',
          storyPoints: 1,
          dueDate: addDaysIso(-4),
          completedAt: addDaysDate(-4),
          position: 1,
        },
      ];

      await tx.insert(stories).values(starterRows);
    });
  } catch (error) {
    console.error('Failed to seed starter stories:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getStoriesForWorkspace(
  workspaceId: number
): Promise<Story[]> {
  try {
    const rows = await db
      .select()
      .from(stories)
      .where(eq(stories.workspaceId, workspaceId))
      .orderBy(asc(stories.position), asc(stories.id));

    return rows.map(serializeStory);
  } catch (error) {
    console.error('Failed to load stories:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function createStoryForWorkspace(
  workspaceId: number,
  authorUserId: number,
  input: StoryInput,
  actor?: ActivityActor,
  stages?: BoardStage[]
): Promise<Story> {
  try {
    const resolvedActor = buildActivityActor(actor);
    const created = await db.transaction(async (tx) => {
      const [wsCounter] = await tx
        .update(workspaces)
        .set({
          nextStoryNumber: sql`${workspaces.nextStoryNumber} + 1`,
        })
        .where(eq(workspaces.id, workspaceId))
        .returning({ nextStoryNumber: workspaces.nextStoryNumber });

      const storyNum = (wsCounter?.nextStoryNumber ?? 2) - 1;
      const storyKey = `ST-${storyNum}`;

      const [maxPosRow] = await tx
        .select({ maxPos: max(stories.position) })
        .from(stories)
        .where(
          and(
            eq(stories.workspaceId, workspaceId),
            eq(stories.status, input.status)
          )
        );

      const nextPos = maxPosRow?.maxPos != null ? maxPosRow.maxPos + 1 : 0;
      const now = new Date();
      const done = isStageDone(input.status, stages);

      const [row] = await tx
        .insert(stories)
        .values({
          storyKey,
          userId: authorUserId,
          workspaceId,
          title: input.title,
          description: input.description ? input.description : null,
          status: input.status,
          assignee: input.assignee ? input.assignee : null,
          priority: input.priority ?? null,
          sprint: input.sprint ? input.sprint : null,
          storyPoints:
            input.storyPoints !== undefined ? input.storyPoints : null,
          dueDate: input.dueDate ? input.dueDate : null,
          subtasks: normalizeSubtasks(input.subtasks),
          acceptanceCriteria: normalizeCriteria(input.acceptanceCriteria),
          position: nextPos,
          completedAt: done ? now : null,
          updatedAt: now,
        })
        .returning();

      await tx.insert(storyActivity).values({
        storyId: row.id,
        userId: authorUserId,
        workspaceId,
        entryType: 'activity',
        authorName: resolvedActor.name,
        authorEmail: resolvedActor.email,
        authorPhotoUrl: resolvedActor.photoUrl,
        body: `created this story in ${input.status}`,
        createdAt: now,
        updatedAt: now,
      });

      return row;
    });

    return serializeStory(created);
  } catch (error) {
    console.error('Failed to create story:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function updateStoryForWorkspace(
  workspaceId: number,
  actorUserId: number,
  storyId: number,
  input: Partial<StoryInput> & { position?: number },
  actor?: ActivityActor,
  stages?: BoardStage[]
): Promise<Story | null> {
  try {
    const [existing] = await db
      .select()
      .from(stories)
      .where(
        and(eq(stories.id, storyId), eq(stories.workspaceId, workspaceId))
      )
      .limit(1);

    if (!existing) {
      return null;
    }

    const now = new Date();
    const patch: Partial<typeof stories.$inferInsert> = {
      updatedAt: now,
    };
    const changes: string[] = [];

    if (input.title !== undefined && input.title !== existing.title) {
      patch.title = input.title;
      changes.push('updated the title');
    }
    if (input.description !== undefined) {
      const nextDesc = input.description ? input.description : null;
      if (nextDesc !== existing.description) {
        patch.description = nextDesc;
        changes.push('updated the description');
      }
    }
    if (input.status !== undefined) {
      patch.status = input.status;
      if (input.status !== existing.status) {
        changes.push(
          `changed status from ${existing.status} to ${input.status}`
        );
      }
      const nextDone = isStageDone(input.status, stages);
      const prevDone = isStageDone(existing.status, stages);
      if (nextDone && !prevDone) {
        patch.completedAt = now;
      } else if (!nextDone && prevDone) {
        patch.completedAt = null;
      }
    }
    if (input.assignee !== undefined) {
      const nextAssignee = input.assignee ? input.assignee : null;
      if (nextAssignee !== existing.assignee) {
        patch.assignee = nextAssignee;
        changes.push(
          nextAssignee
            ? `assigned to ${nextAssignee}`
            : 'removed the assignee'
        );
      }
    }
    if (input.priority !== undefined) {
      const nextPriority = input.priority ?? null;
      if (nextPriority !== existing.priority) {
        patch.priority = nextPriority;
        changes.push(
          nextPriority
            ? `set priority to ${nextPriority}`
            : 'cleared priority'
        );
      }
    }
    if (input.sprint !== undefined) {
      const nextSprint = input.sprint ? input.sprint : null;
      if (nextSprint !== existing.sprint) {
        patch.sprint = nextSprint;
        changes.push(
          nextSprint ? `moved to ${nextSprint}` : 'moved to Backlog'
        );
      }
    }
    if (input.storyPoints !== undefined) {
      const nextPoints = input.storyPoints ?? null;
      if (nextPoints !== existing.storyPoints) {
        patch.storyPoints = nextPoints;
        changes.push(
          nextPoints != null
            ? `set story points to ${nextPoints} pts`
            : 'cleared story points'
        );
      }
    }
    if (input.dueDate !== undefined) {
      const nextDueDate = input.dueDate ? input.dueDate : null;
      if (nextDueDate !== existing.dueDate) {
        patch.dueDate = nextDueDate;
        changes.push(
          nextDueDate
            ? `set due date to ${formatShortDate(nextDueDate)}`
            : 'cleared due date'
        );
      }
    }
    if (input.subtasks !== undefined) {
      const prevSubtasks = normalizeSubtasks(existing.subtasks);
      const nextSubtasks = normalizeSubtasks(input.subtasks);
      if (JSON.stringify(prevSubtasks) !== JSON.stringify(nextSubtasks)) {
        patch.subtasks = nextSubtasks;
        const doneCount = nextSubtasks.filter((t) => t.done).length;
        changes.push(
          nextSubtasks.length === 0
            ? 'cleared subtasks'
            : `updated subtasks (${doneCount}/${nextSubtasks.length} done)`
        );
      }
    }
    if (input.acceptanceCriteria !== undefined) {
      const prevCriteria = normalizeCriteria(existing.acceptanceCriteria);
      const nextCriteria = normalizeCriteria(input.acceptanceCriteria);
      if (JSON.stringify(prevCriteria) !== JSON.stringify(nextCriteria)) {
        patch.acceptanceCriteria = nextCriteria;
        changes.push(
          nextCriteria.length === 0
            ? 'cleared acceptance criteria'
            : `updated acceptance criteria (${nextCriteria.length} ${
                nextCriteria.length === 1 ? 'item' : 'items'
              })`
        );
      }
    }
    if (input.position !== undefined) {
      patch.position = input.position;
    } else if (input.status !== undefined && input.status !== existing.status) {
      const [maxPosRow] = await db
        .select({ maxPos: max(stories.position) })
        .from(stories)
        .where(
          and(
            eq(stories.workspaceId, workspaceId),
            eq(stories.status, input.status)
          )
        );
      patch.position = maxPosRow?.maxPos != null ? maxPosRow.maxPos + 1 : 0;
    }

    const [updated] = await db
      .update(stories)
      .set(patch)
      .where(
        and(eq(stories.id, storyId), eq(stories.workspaceId, workspaceId))
      )
      .returning();

    if (updated && changes.length > 0) {
      const resolvedActor = buildActivityActor(actor);
      await db.insert(storyActivity).values(
        changes.map((message) => ({
          storyId,
          userId: actorUserId,
          workspaceId,
          entryType: 'activity',
          authorName: resolvedActor.name,
          authorEmail: resolvedActor.email,
          authorPhotoUrl: resolvedActor.photoUrl,
          body: message,
          createdAt: now,
          updatedAt: now,
        }))
      );
    }

    return updated ? serializeStory(updated) : null;
  } catch (error) {
    console.error('Failed to update story:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function deleteStoryForWorkspace(
  workspaceId: number,
  storyId: number
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(stories)
      .where(
        and(eq(stories.id, storyId), eq(stories.workspaceId, workspaceId))
      )
      .returning({ id: stories.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete story:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function reorderStoriesForWorkspace(
  workspaceId: number,
  actorUserId: number,
  storyId: number,
  targetStatus: StoryStatus,
  orderedIds: number[],
  actor?: ActivityActor,
  stages?: BoardStage[]
): Promise<Story[] | null> {
  try {
    const resolvedActor = buildActivityActor(actor);
    return await db.transaction(async (tx) => {
      const [story] = await tx
        .select({ id: stories.id })
        .from(stories)
        .where(
          and(eq(stories.id, storyId), eq(stories.workspaceId, workspaceId))
        )
        .limit(1);

      if (!story) {
        return null;
      }

      const uniqueIds = Array.from(new Set(orderedIds));
      if (!uniqueIds.includes(storyId)) {
        uniqueIds.push(storyId);
      }

      const existingRows = await tx
        .select({
          id: stories.id,
          status: stories.status,
          completedAt: stories.completedAt,
        })
        .from(stories)
        .where(
          and(
            eq(stories.workspaceId, workspaceId),
            inArray(stories.id, uniqueIds)
          )
        );

      const existingMap = new Map(existingRows.map((r) => [r.id, r]));
      const validOrderedIds = uniqueIds.filter((id) => existingMap.has(id));
      const now = new Date();
      const targetDone = isStageDone(targetStatus, stages);

      for (let i = 0; i < validOrderedIds.length; i++) {
        const current = existingMap.get(validOrderedIds[i]);
        const nextCompletedAt = targetDone
          ? (current?.completedAt ?? now)
          : null;

        await tx
          .update(stories)
          .set({
            status: targetStatus,
            position: i,
            completedAt: nextCompletedAt,
            updatedAt: now,
          })
          .where(
            and(
              eq(stories.id, validOrderedIds[i]),
              eq(stories.workspaceId, workspaceId)
            )
          );

        if (current && current.status !== targetStatus) {
          await tx.insert(storyActivity).values({
            storyId: validOrderedIds[i],
            userId: actorUserId,
            workspaceId,
            entryType: 'activity',
            authorName: resolvedActor.name,
            authorEmail: resolvedActor.email,
            authorPhotoUrl: resolvedActor.photoUrl,
            body: `changed status from ${current.status} to ${targetStatus}`,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      const allRows = await tx
        .select()
        .from(stories)
        .where(eq(stories.workspaceId, workspaceId))
        .orderBy(asc(stories.position), asc(stories.id));

      return allRows.map(serializeStory);
    });
  } catch (error) {
    console.error('Failed to reorder stories:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function bulkUpdateStoriesForWorkspace(
  workspaceId: number,
  actorUserId: number,
  storyIds: number[],
  patch: {
    status?: StoryStatus;
    sprint?: string | null;
    assignee?: string | null;
    priority?: StoryPriority | null;
  },
  actor?: ActivityActor,
  stages?: BoardStage[]
): Promise<Story[]> {
  const uniqueIds = Array.from(new Set(storyIds));
  const resolvedActor = buildActivityActor(actor);

  return await db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(stories)
      .where(
        and(
          eq(stories.workspaceId, workspaceId),
          inArray(stories.id, uniqueIds)
        )
      );

    const now = new Date();
    const updatedStories: Story[] = [];

    for (const existing of existingRows) {
      const dbPatch: Partial<typeof stories.$inferInsert> = { updatedAt: now };
      const changes: string[] = [];

      if (patch.status !== undefined && patch.status !== existing.status) {
        dbPatch.status = patch.status;
        const nextDone = isStageDone(patch.status, stages);
        const prevDone = isStageDone(existing.status, stages);
        if (nextDone && !prevDone) dbPatch.completedAt = now;
        else if (!nextDone && prevDone) dbPatch.completedAt = null;
        changes.push(`changed status from ${existing.status} to ${patch.status}`);
      }

      if (patch.sprint !== undefined) {
        const nextSprint = patch.sprint ? patch.sprint : null;
        if (nextSprint !== existing.sprint) {
          dbPatch.sprint = nextSprint;
          changes.push(
            nextSprint ? `moved to ${nextSprint}` : 'moved to Backlog'
          );
        }
      }

      if (patch.assignee !== undefined) {
        const nextAssignee = patch.assignee ? patch.assignee : null;
        if (nextAssignee !== existing.assignee) {
          dbPatch.assignee = nextAssignee;
          changes.push(
            nextAssignee
              ? `assigned to ${nextAssignee}`
              : 'removed the assignee'
          );
        }
      }

      if (patch.priority !== undefined) {
        const nextPriority = patch.priority ?? null;
        if (nextPriority !== existing.priority) {
          dbPatch.priority = nextPriority;
          changes.push(
            nextPriority
              ? `set priority to ${nextPriority}`
              : 'cleared priority'
          );
        }
      }

      if (changes.length > 0) {
        const [updated] = await tx
          .update(stories)
          .set(dbPatch)
          .where(
            and(
              eq(stories.id, existing.id),
              eq(stories.workspaceId, workspaceId)
            )
          )
          .returning();

        if (updated) {
          updatedStories.push(serializeStory(updated));
          await tx.insert(storyActivity).values(
            changes.map((message) => ({
              storyId: existing.id,
              userId: actorUserId,
              workspaceId,
              entryType: 'activity',
              authorName: resolvedActor.name,
              authorEmail: resolvedActor.email,
              authorPhotoUrl: resolvedActor.photoUrl,
              body: message,
              createdAt: now,
              updatedAt: now,
            }))
          );
        }
      } else {
        updatedStories.push(serializeStory(existing));
      }
    }

    return updatedStories;
  });
}

export async function bulkDeleteStoriesForWorkspace(
  workspaceId: number,
  storyIds: number[]
): Promise<number[]> {
  const uniqueIds = Array.from(new Set(storyIds));
  const deleted = await db
    .delete(stories)
    .where(
      and(
        eq(stories.workspaceId, workspaceId),
        inArray(stories.id, uniqueIds)
      )
    )
    .returning({ id: stories.id });

  return deleted.map((row) => row.id);
}

export async function importStoriesForWorkspace(
  workspaceId: number,
  authorUserId: number,
  inputs: StoryInput[],
  actor?: ActivityActor,
  stages?: BoardStage[]
): Promise<Story[]> {
  if (inputs.length === 0) return [];

  const resolvedActor = buildActivityActor(actor);
  const now = new Date();
  const fallbackStage = stages?.[0]?.name ?? 'To Do';

  const stageByLower = new Map<string, string>();
  for (const stage of stages ?? []) {
    stageByLower.set(stage.name.toLowerCase(), stage.name);
  }

  return db.transaction(async (tx) => {
    // Atomically reserve a contiguous block of story key numbers for this workspace
    const [wsCounter] = await tx
      .update(workspaces)
      .set({
        nextStoryNumber: sql`${workspaces.nextStoryNumber} + ${inputs.length}`,
      })
      .where(eq(workspaces.id, workspaceId))
      .returning({ nextStoryNumber: workspaces.nextStoryNumber });

    if (!wsCounter) {
      throw new Error('Workspace not found');
    }

    const startNum = wsCounter.nextStoryNumber - inputs.length;

    // Fetch current max position per status so imported stories append to each column
    const positionRows = await tx
      .select({
        status: stories.status,
        maxPos: max(stories.position),
      })
      .from(stories)
      .where(eq(stories.workspaceId, workspaceId))
      .groupBy(stories.status);

    const nextPosByStatus = new Map<string, number>();
    for (const row of positionRows) {
      const next = row.maxPos === null || row.maxPos === undefined ? 0 : Number(row.maxPos) + 1;
      nextPosByStatus.set(row.status, next);
    }

    const rowsToInsert = inputs.map((input, idx) => {
      const requestedStatus = (input.status ?? '').trim();
      const canonicalStatus =
        stageByLower.get(requestedStatus.toLowerCase()) ?? fallbackStage;

      const position = nextPosByStatus.get(canonicalStatus) ?? 0;
      nextPosByStatus.set(canonicalStatus, position + 1);

      const dueDate =
        input.dueDate && input.dueDate.trim().length > 0
          ? input.dueDate.trim()
          : null;
      const done = isStageDone(canonicalStatus, stages);

      return {
        storyKey: `ST-${startNum + idx}`,
        userId: authorUserId,
        workspaceId,
        title: input.title.trim().slice(0, 160),
        description: input.description?.trim().slice(0, 4000) || null,
        status: canonicalStatus,
        assignee: input.assignee?.trim().slice(0, 100) || null,
        priority: input.priority ?? null,
        sprint: input.sprint?.trim().slice(0, 60) || null,
        storyPoints:
          typeof input.storyPoints === 'number' &&
          Number.isFinite(input.storyPoints)
            ? Math.max(0, Math.min(100, Math.round(input.storyPoints)))
            : null,
        dueDate,
        subtasks: normalizeSubtasks(input.subtasks ?? []),
        acceptanceCriteria: normalizeCriteria(input.acceptanceCriteria ?? []),
        position,
        completedAt: done ? now : null,
        createdAt: now,
        updatedAt: now,
      };
    });

    const inserted = await tx.insert(stories).values(rowsToInsert).returning();

    if (inserted.length > 0) {
      await tx.insert(storyActivity).values(
        inserted.map((row) => ({
          storyId: row.id,
          userId: authorUserId,
          workspaceId,
          entryType: 'activity',
          authorName: resolvedActor.name,
          authorEmail: resolvedActor.email,
          authorPhotoUrl: resolvedActor.photoUrl,
          body: 'imported this story from CSV',
          createdAt: now,
          updatedAt: now,
        }))
      );
    }

    return inserted.map(serializeStory);
  });
}

