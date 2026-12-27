import crypto from 'node:crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  stories,
  storyActivity,
  users,
  workspaceInvites,
  workspaceMembers,
  workspaces,
  type UserRow,
  type WorkspaceRow,
} from './schema.ts';
import {
  DEFAULT_BOARD_STAGES,
  type BoardStage,
  type WorkspaceDetails,
  type WorkspaceInvite,
  type WorkspaceMember,
  type WorkspaceRole,
  type WorkspaceSummary,
} from '../lib/types.ts';

function normalizeStages(raw: unknown): BoardStage[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_BOARD_STAGES.map((s) => ({ ...s }));
  }
  const seen = new Set<string>();
  const cleaned: BoardStage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BoardStage>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    cleaned.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) ||
            `stage-${cleaned.length + 1}`,
      name,
      description:
        typeof obj.description === 'string' ? obj.description.trim() : '',
      isDone: Boolean(obj.isDone),
    });
  }
  if (cleaned.length === 0) {
    return DEFAULT_BOARD_STAGES.map((s) => ({ ...s }));
  }
  if (!cleaned.some((s) => s.isDone)) {
    cleaned[cleaned.length - 1] = {
      ...cleaned[cleaned.length - 1],
      isDone: true,
    };
  }
  return cleaned;
}

export function extractRequestedWorkspaceId(
  headerValue: string | null | undefined,
  queryValue?: string | null
): number | null {
  const raw = (headerValue ?? queryValue ?? '').trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function listWorkspacesForUser(
  userId: number
): Promise<WorkspaceSummary[]> {
  try {
    const memberships = await db
      .select({
        workspace: workspaces,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(asc(workspaces.createdAt), asc(workspaces.id));

    if (memberships.length === 0) {
      return [];
    }

    const countsRows = await db
      .select({
        workspaceId: workspaceMembers.workspaceId,
        count: sql<number>`count(*)::int`,
      })
      .from(workspaceMembers)
      .groupBy(workspaceMembers.workspaceId);

    const countMap = new Map(countsRows.map((r) => [r.workspaceId, r.count]));

    return memberships.map(({ workspace, role }) => ({
      id: workspace.id,
      name: workspace.name,
      role: role as WorkspaceRole,
      stages: normalizeStages(workspace.stages),
      memberCount: countMap.get(workspace.id) ?? 1,
      createdAt:
        workspace.createdAt instanceof Date
          ? workspace.createdAt.toISOString()
          : String(workspace.createdAt),
    }));
  } catch (error) {
    console.error('Failed to list workspaces:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function ensureDefaultWorkspaceForUser(
  user: UserRow
): Promise<WorkspaceSummary> {
  const existing = await listWorkspacesForUser(user.id);
  if (existing.length > 0) {
    // Also attach any orphaned stories created before workspace migration
    await db
      .update(stories)
      .set({ workspaceId: existing[0].id })
      .where(and(eq(stories.userId, user.id), isNull(stories.workspaceId)));
    await db
      .update(storyActivity)
      .set({ workspaceId: existing[0].id })
      .where(
        and(
          eq(storyActivity.userId, user.id),
          isNull(storyActivity.workspaceId)
        )
      );
    return existing[0];
  }

  try {
    return await db.transaction(async (tx) => {
      // Double-check inside transaction to avoid races
      const recheck = await tx
        .select({ workspace: workspaces, role: workspaceMembers.role })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
        .where(eq(workspaceMembers.userId, user.id))
        .orderBy(asc(workspaces.createdAt), asc(workspaces.id))
        .limit(1);

      if (recheck.length > 0) {
        const ws = recheck[0].workspace;
        return {
          id: ws.id,
          name: ws.name,
          role: recheck[0].role as WorkspaceRole,
          stages: normalizeStages(ws.stages),
          memberCount: 1,
          createdAt:
            ws.createdAt instanceof Date
              ? ws.createdAt.toISOString()
              : String(ws.createdAt),
        };
      }

      const defaultName = user.displayName?.trim()
        ? `${user.displayName.trim().split(/\s+/)[0]}'s Workspace`
        : 'Team Workspace';

      const [created] = await tx
        .insert(workspaces)
        .values({
          name: defaultName,
          ownerId: user.id,
          stages: DEFAULT_BOARD_STAGES.map((s) => ({ ...s })),
          hasSeeded: user.hasSeeded,
          nextStoryNumber: Math.max(1, user.nextStoryNumber),
        })
        .returning();

      await tx.insert(workspaceMembers).values({
        workspaceId: created.id,
        userId: user.id,
        role: 'owner',
      });

      await tx
        .update(stories)
        .set({ workspaceId: created.id })
        .where(and(eq(stories.userId, user.id), isNull(stories.workspaceId)));

      await tx
        .update(storyActivity)
        .set({ workspaceId: created.id })
        .where(
          and(
            eq(storyActivity.userId, user.id),
            isNull(storyActivity.workspaceId)
          )
        );

      return {
        id: created.id,
        name: created.name,
        role: 'owner' as WorkspaceRole,
        stages: normalizeStages(created.stages),
        memberCount: 1,
        createdAt:
          created.createdAt instanceof Date
            ? created.createdAt.toISOString()
            : String(created.createdAt),
      };
    });
  } catch (error) {
    console.error('Failed to ensure default workspace:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export interface VerifiedWorkspaceContext {
  workspace: WorkspaceRow;
  stages: BoardStage[];
  role: WorkspaceRole;
}

export async function resolveWorkspaceContext(
  user: UserRow,
  requestedWorkspaceId?: number | null
): Promise<VerifiedWorkspaceContext> {
  const defaultWs = await ensureDefaultWorkspaceForUser(user);
  const targetId = requestedWorkspaceId ?? defaultWs.id;

  const [membership] = await db
    .select({
      workspace: workspaces,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(
      and(
        eq(workspaceMembers.userId, user.id),
        eq(workspaceMembers.workspaceId, targetId)
      )
    )
    .limit(1);

  if (membership) {
    return {
      workspace: membership.workspace,
      stages: normalizeStages(membership.workspace.stages),
      role: membership.role as WorkspaceRole,
    };
  }

  // Fallback safely only when no specific workspace was explicitly requested
  if (requestedWorkspaceId) {
    throw new Error('WORKSPACE_ACCESS_DENIED');
  }

  const [fallback] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, defaultWs.id))
    .limit(1);

  return {
    workspace: fallback,
    stages: normalizeStages(fallback.stages),
    role: defaultWs.role,
  };
}

export async function createWorkspaceForUser(
  userId: number,
  name: string
): Promise<WorkspaceSummary> {
  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(workspaces)
        .values({
          name: name.trim(),
          ownerId: userId,
          stages: DEFAULT_BOARD_STAGES.map((s) => ({ ...s })),
          hasSeeded: true,
          nextStoryNumber: 1,
        })
        .returning();

      await tx.insert(workspaceMembers).values({
        workspaceId: created.id,
        userId,
        role: 'owner',
      });

      return {
        id: created.id,
        name: created.name,
        role: 'owner' as WorkspaceRole,
        stages: normalizeStages(created.stages),
        memberCount: 1,
        createdAt:
          created.createdAt instanceof Date
            ? created.createdAt.toISOString()
            : String(created.createdAt),
      };
    });
  } catch (error) {
    console.error('Failed to create workspace:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getWorkspaceDetailsForUser(
  userId: number,
  workspaceId: number
): Promise<WorkspaceDetails | null> {
  const [membership] = await db
    .select({
      workspace: workspaces,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(
      and(
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.workspaceId, workspaceId)
      )
    )
    .limit(1);

  if (!membership) return null;

  const memberRows = await db
    .select({
      id: workspaceMembers.id,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      joinedAt: workspaceMembers.joinedAt,
      displayName: users.displayName,
      email: users.email,
      photoUrl: users.photoUrl,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(workspaceMembers.userId, users.id))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.joinedAt), asc(workspaceMembers.id));

  const members: WorkspaceMember[] = memberRows.map((row) => ({
    id: row.id,
    userId: row.userId,
    role: row.role as WorkspaceRole,
    name: row.displayName?.trim() || row.email.split('@')[0] || 'Team Member',
    email: row.email,
    photoUrl: row.photoUrl ?? null,
    joinedAt:
      row.joinedAt instanceof Date
        ? row.joinedAt.toISOString()
        : String(row.joinedAt),
  }));

  const inviteRows = await db
    .select()
    .from(workspaceInvites)
    .where(
      and(
        eq(workspaceInvites.workspaceId, workspaceId),
        isNull(workspaceInvites.acceptedAt)
      )
    )
    .orderBy(asc(workspaceInvites.createdAt));

  const nowMs = Date.now();
  const pendingInvites: WorkspaceInvite[] = inviteRows
    .filter((row) => new Date(row.expiresAt).getTime() > nowMs)
    .map((row) => ({
      id: row.id,
      token: row.token,
      email: row.email ?? null,
      role: (row.role === 'admin' ? 'admin' : 'member') as 'admin' | 'member',
      expiresAt:
        row.expiresAt instanceof Date
          ? row.expiresAt.toISOString()
          : String(row.expiresAt),
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }));

  return {
    id: membership.workspace.id,
    name: membership.workspace.name,
    role: membership.role as WorkspaceRole,
    stages: normalizeStages(membership.workspace.stages),
    memberCount: members.length,
    createdAt:
      membership.workspace.createdAt instanceof Date
        ? membership.workspace.createdAt.toISOString()
        : String(membership.workspace.createdAt),
    members,
    pendingInvites,
  };
}

export async function updateWorkspaceSettings(
  workspaceId: number,
  input: {
    name?: string;
    stages?: BoardStage[];
    stageMappings?: Record<string, string>;
  }
): Promise<WorkspaceRow | null> {
  return await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (!existing) return null;

    const patch: Partial<typeof workspaces.$inferInsert> = {};
    if (input.name !== undefined) {
      patch.name = input.name.trim();
    }

    if (input.stages !== undefined) {
      const normalized = normalizeStages(input.stages);
      patch.stages = normalized;

      const validNames = new Set(normalized.map((s) => s.name));
      const fallbackStage = normalized[0].name;

      // Apply explicit rename/delete mappings first
      if (input.stageMappings) {
        for (const [oldName, newName] of Object.entries(input.stageMappings)) {
          if (!oldName || oldName === newName) continue;
          const target = validNames.has(newName) ? newName : fallbackStage;
          await tx
            .update(stories)
            .set({ status: target, updatedAt: new Date() })
            .where(
              and(
                eq(stories.workspaceId, workspaceId),
                eq(stories.status, oldName)
              )
            );
        }
      }

      // Safety net: move any stories still referencing a removed stage name
      const distinctRows = await tx
        .selectDistinct({ status: stories.status })
        .from(stories)
        .where(eq(stories.workspaceId, workspaceId));

      for (const row of distinctRows) {
        if (!validNames.has(row.status)) {
          await tx
            .update(stories)
            .set({ status: fallbackStage, updatedAt: new Date() })
            .where(
              and(
                eq(stories.workspaceId, workspaceId),
                eq(stories.status, row.status)
              )
            );
        }
      }
    }

    if (Object.keys(patch).length === 0) {
      return existing;
    }

    const [updated] = await tx
      .update(workspaces)
      .set(patch)
      .where(eq(workspaces.id, workspaceId))
      .returning();

    return updated ?? null;
  });
}

export async function createWorkspaceInvite(
  workspaceId: number,
  createdByUserId: number,
  options: { email?: string | null; role: 'admin' | 'member' }
): Promise<WorkspaceInvite> {
  const token = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const email = options.email?.trim() ? options.email.trim().toLowerCase() : null;

  const [row] = await db
    .insert(workspaceInvites)
    .values({
      workspaceId,
      token,
      email,
      role: options.role,
      createdByUserId,
      expiresAt,
    })
    .returning();

  return {
    id: row.id,
    token: row.token,
    email: row.email ?? null,
    role: row.role === 'admin' ? 'admin' : 'member',
    expiresAt:
      row.expiresAt instanceof Date
        ? row.expiresAt.toISOString()
        : String(row.expiresAt),
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
  };
}

export async function revokeWorkspaceInvite(
  workspaceId: number,
  inviteId: number
): Promise<boolean> {
  const deleted = await db
    .delete(workspaceInvites)
    .where(
      and(
        eq(workspaceInvites.id, inviteId),
        eq(workspaceInvites.workspaceId, workspaceId)
      )
    )
    .returning({ id: workspaceInvites.id });

  return deleted.length > 0;
}

export async function getInvitePreviewByToken(token: string) {
  const [row] = await db
    .select({
      invite: workspaceInvites,
      workspaceName: workspaces.name,
    })
    .from(workspaceInvites)
    .innerJoin(workspaces, eq(workspaceInvites.workspaceId, workspaces.id))
    .where(eq(workspaceInvites.token, token))
    .limit(1);

  if (!row) return null;

  const expired = new Date(row.invite.expiresAt).getTime() <= Date.now();
  return {
    token: row.invite.token,
    workspaceId: row.invite.workspaceId,
    workspaceName: row.workspaceName,
    role: row.invite.role === 'admin' ? 'admin' : 'member',
    email: row.invite.email ?? null,
    accepted: Boolean(row.invite.acceptedAt),
    expired,
    expiresAt:
      row.invite.expiresAt instanceof Date
        ? row.invite.expiresAt.toISOString()
        : String(row.invite.expiresAt),
  };
}

export async function acceptWorkspaceInvite(
  token: string,
  user: UserRow
): Promise<{ workspaceId: number; workspaceName: string; role: WorkspaceRole }> {
  return await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        invite: workspaceInvites,
        workspaceName: workspaces.name,
      })
      .from(workspaceInvites)
      .innerJoin(workspaces, eq(workspaceInvites.workspaceId, workspaces.id))
      .where(eq(workspaceInvites.token, token))
      .limit(1);

    if (!row) {
      throw new Error('INVITE_NOT_FOUND');
    }
    if (row.invite.acceptedAt) {
      throw new Error('INVITE_ALREADY_USED');
    }
    if (new Date(row.invite.expiresAt).getTime() <= Date.now()) {
      throw new Error('INVITE_EXPIRED');
    }
    if (
      row.invite.email &&
      row.invite.email.toLowerCase() !== user.email.toLowerCase()
    ) {
      throw new Error('INVITE_EMAIL_MISMATCH');
    }

    const [existingMember] = await tx
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, row.invite.workspaceId),
          eq(workspaceMembers.userId, user.id)
        )
      )
      .limit(1);

    let role: WorkspaceRole =
      row.invite.role === 'admin' ? 'admin' : 'member';

    if (existingMember) {
      role = existingMember.role as WorkspaceRole;
    } else {
      await tx.insert(workspaceMembers).values({
        workspaceId: row.invite.workspaceId,
        userId: user.id,
        role,
      });
    }

    await tx
      .update(workspaceInvites)
      .set({
        acceptedByUserId: user.id,
        acceptedAt: new Date(),
      })
      .where(eq(workspaceInvites.id, row.invite.id));

    return {
      workspaceId: row.invite.workspaceId,
      workspaceName: row.workspaceName,
      role,
    };
  });
}

export async function updateWorkspaceMemberRole(
  workspaceId: number,
  memberId: number,
  role: 'admin' | 'member'
): Promise<boolean> {
  const [target] = await db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.id, memberId),
        eq(workspaceMembers.workspaceId, workspaceId)
      )
    )
    .limit(1);

  if (!target || target.role === 'owner') {
    return false;
  }

  await db
    .update(workspaceMembers)
    .set({ role })
    .where(eq(workspaceMembers.id, memberId));

  return true;
}

export async function removeWorkspaceMember(
  workspaceId: number,
  memberId: number
): Promise<{ removed: boolean; userId?: number }> {
  const [target] = await db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.id, memberId),
        eq(workspaceMembers.workspaceId, workspaceId)
      )
    )
    .limit(1);

  if (!target || target.role === 'owner') {
    return { removed: false };
  }

  await db.delete(workspaceMembers).where(eq(workspaceMembers.id, memberId));
  return { removed: true, userId: target.userId };
}
