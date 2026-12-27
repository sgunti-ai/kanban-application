import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  resolveWorkspaceContext,
  revokeWorkspaceInvite,
} from '@/src/db/workspaces.ts';

function parsePositiveId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; inviteId: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawWsId, inviteId: rawInviteId } = await context.params;
  const workspaceId = parsePositiveId(rawWsId);
  const inviteId = parsePositiveId(rawInviteId);
  if (!workspaceId || !inviteId) {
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
        { error: 'Only workspace owners and admins can revoke invites.' },
        { status: 403 }
      );
    }

    const removed = await revokeWorkspaceInvite(workspaceId, inviteId);
    if (!removed) {
      return NextResponse.json({ error: 'Invite not found.' }, { status: 404 });
    }

    return NextResponse.json({ revoked: true, id: inviteId });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('DELETE /api/workspaces/[id]/invites/[inviteId] error:', error);
    return NextResponse.json(
      { error: 'Unable to revoke invite right now.' },
      { status: 500 }
    );
  }
}
