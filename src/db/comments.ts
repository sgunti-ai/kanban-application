import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { stories, storyActivity, type StoryActivityRow } from './schema.ts';
import type { StoryActivityItem, StoryActivityType } from '../lib/types.ts';

export interface ActivityActor {
  name: string;
  email?: string | null;
  photoUrl?: string | null;
}

function serializeActivity(row: StoryActivityRow): StoryActivityItem {
  return {
    id: row.id,
    storyId: row.storyId,
    entryType: row.entryType as StoryActivityType,
    authorName: row.authorName,
    authorEmail: row.authorEmail ?? null,
    authorPhotoUrl: row.authorPhotoUrl ?? null,
    body: row.body,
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

export async function getStoryActivityForWorkspace(
  workspaceId: number,
  storyId: number
): Promise<StoryActivityItem[] | null> {
  try {
    const [story] = await db
      .select({ id: stories.id })
      .from(stories)
      .where(
        and(eq(stories.id, storyId), eq(stories.workspaceId, workspaceId))
      )
      .limit(1);

    if (!story) {
      return null;
    }

    const rows = await db
      .select()
      .from(storyActivity)
      .where(
        and(
          eq(storyActivity.storyId, storyId),
          eq(storyActivity.workspaceId, workspaceId)
        )
      )
      .orderBy(desc(storyActivity.createdAt), desc(storyActivity.id));

    return rows.map(serializeActivity);
  } catch (error) {
    console.error('Failed to load story activity:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function createStoryCommentForWorkspace(
  workspaceId: number,
  authorUserId: number,
  storyId: number,
  actor: ActivityActor,
  body: string
): Promise<StoryActivityItem | null> {
  try {
    const [story] = await db
      .select({ id: stories.id })
      .from(stories)
      .where(
        and(eq(stories.id, storyId), eq(stories.workspaceId, workspaceId))
      )
      .limit(1);

    if (!story) {
      return null;
    }

    const now = new Date();
    const [row] = await db
      .insert(storyActivity)
      .values({
        storyId,
        userId: authorUserId,
        workspaceId,
        entryType: 'comment',
        authorName: actor.name.trim() || 'Team Member',
        authorEmail: actor.email ?? null,
        authorPhotoUrl: actor.photoUrl ?? null,
        body,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return serializeActivity(row);
  } catch (error) {
    console.error('Failed to create story comment:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function updateStoryCommentForWorkspace(
  workspaceId: number,
  actorUserId: number,
  storyId: number,
  commentId: number,
  body: string,
  canModerate = false
): Promise<StoryActivityItem | null> {
  try {
    const conditions = [
      eq(storyActivity.id, commentId),
      eq(storyActivity.storyId, storyId),
      eq(storyActivity.workspaceId, workspaceId),
      eq(storyActivity.entryType, 'comment'),
    ];
    if (!canModerate) {
      conditions.push(eq(storyActivity.userId, actorUserId));
    }

    const [updated] = await db
      .update(storyActivity)
      .set({
        body,
        updatedAt: new Date(),
      })
      .where(and(...conditions))
      .returning();

    return updated ? serializeActivity(updated) : null;
  } catch (error) {
    console.error('Failed to update story comment:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function deleteStoryCommentForWorkspace(
  workspaceId: number,
  actorUserId: number,
  storyId: number,
  commentId: number,
  canModerate = false
): Promise<boolean> {
  try {
    const conditions = [
      eq(storyActivity.id, commentId),
      eq(storyActivity.storyId, storyId),
      eq(storyActivity.workspaceId, workspaceId),
      eq(storyActivity.entryType, 'comment'),
    ];
    if (!canModerate) {
      conditions.push(eq(storyActivity.userId, actorUserId));
    }

    const deleted = await db
      .delete(storyActivity)
      .where(and(...conditions))
      .returning({ id: storyActivity.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete story comment:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}
