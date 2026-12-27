import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { updateCommentSchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  extractRequestedWorkspaceId,
  resolveWorkspaceContext,
} from '@/src/db/workspaces.ts';
import {
  deleteStoryCommentForWorkspace,
  updateStoryCommentForWorkspace,
} from '@/src/db/comments.ts';

function parsePositiveId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; commentId: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawStoryId, commentId: rawCommentId } = await context.params;
  const storyId = parsePositiveId(rawStoryId);
  const commentId = parsePositiveId(rawCommentId);
  if (!storyId || !commentId) {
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

  const parsed = updateCommentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid comment payload.',
      },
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

    const requestedWsId = extractRequestedWorkspaceId(
      req.headers.get('x-workspace-id')
    );
    const ctx = await resolveWorkspaceContext(user, requestedWsId);
    const canModerate = ctx.role === 'owner' || ctx.role === 'admin';

    const updated = await updateStoryCommentForWorkspace(
      ctx.workspace.id,
      user.id,
      storyId,
      commentId,
      parsed.data.body,
      canModerate
    );

    if (!updated) {
      return NextResponse.json(
        { error: 'Comment not found or you do not have permission to edit it.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ item: updated });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('PATCH /api/stories/[id]/comments/[commentId] error:', error);
    return NextResponse.json(
      { error: 'Unable to update comment right now. Please try again.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; commentId: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawStoryId, commentId: rawCommentId } = await context.params;
  const storyId = parsePositiveId(rawStoryId);
  const commentId = parsePositiveId(rawCommentId);
  if (!storyId || !commentId) {
    return NextResponse.json({ error: 'Invalid identifier.' }, { status: 400 });
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const requestedWsId = extractRequestedWorkspaceId(
      req.headers.get('x-workspace-id')
    );
    const ctx = await resolveWorkspaceContext(user, requestedWsId);
    const canModerate = ctx.role === 'owner' || ctx.role === 'admin';

    const deleted = await deleteStoryCommentForWorkspace(
      ctx.workspace.id,
      user.id,
      storyId,
      commentId,
      canModerate
    );
    if (!deleted) {
      return NextResponse.json(
        { error: 'Comment not found or you do not have permission to delete it.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id: commentId });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error(
      'DELETE /api/stories/[id]/comments/[commentId] error:',
      error
    );
    return NextResponse.json(
      { error: 'Unable to delete comment right now. Please try again.' },
      { status: 500 }
    );
  }
}
