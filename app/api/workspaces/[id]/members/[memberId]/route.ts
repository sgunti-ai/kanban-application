import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { updateMemberRoleSchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  removeWorkspaceMember,
  resolveWorkspaceContext,
  updateWorkspaceMemberRole,
} from '@/src/db/workspaces.ts';

function parsePositiveId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; memberId: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawWsId, memberId: rawMemberId } = await context.params;
  const workspaceId = parsePositiveId(rawWsId);
  const memberId = parsePositiveId(rawMemberId);
  if (!workspaceId || !memberId) {
    return NextResponse.json({ error: 'Invalid identifier.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = updateMemberRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid role.' },
      { status: 400 }
    );
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const ctx = await resolveWorkspaceContext(user, workspaceId);
    if (ctx.role !== 'owner') {
      return NextResponse.json(
        { error: 'Only the workspace owner can change member roles.' },
        { status: 403 }
      );
    }

    const updated = await updateWorkspaceMemberRole(
      workspaceId,
      memberId,
      parsed.data.role
    );
    if (!updated) {
      return NextResponse.json(
        { error: 'Member not found or cannot modify workspace owner.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ updated: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('PATCH /api/workspaces/[id]/members/[memberId] error:', error);
    return NextResponse.json(
      { error: 'Unable to update member role right now.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; memberId: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawWsId, memberId: rawMemberId } = await context.params;
  const workspaceId = parsePositiveId(rawWsId);
  const memberId = parsePositiveId(rawMemberId);
  if (!workspaceId || !memberId) {
    return NextResponse.json({ error: 'Invalid identifier.' }, { status: 400 });
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const ctx = await resolveWorkspaceContext(user, workspaceId);
    if (ctx.role !== 'owner' && ctx.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only workspace owners and admins can remove members.' },
        { status: 403 }
      );
    }

    const result = await removeWorkspaceMember(workspaceId, memberId);
    if (!result.removed) {
      return NextResponse.json(
        { error: 'Member not found or cannot remove workspace owner.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ removed: true, id: memberId });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('DELETE /api/workspaces/[id]/members/[memberId] error:', error);
    return NextResponse.json(
      { error: 'Unable to remove member right now.' },
      { status: 500 }
    );
  }
}
