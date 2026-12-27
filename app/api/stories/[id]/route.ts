import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { updateStorySchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  extractRequestedWorkspaceId,
  resolveWorkspaceContext,
} from '@/src/db/workspaces.ts';
import {
  deleteStoryForWorkspace,
  updateStoryForWorkspace,
} from '@/src/db/stories.ts';

function parseStoryId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const storyId = parseStoryId(rawId);
  if (!storyId) {
    return NextResponse.json({ error: 'Invalid story ID.' }, { status: 400 });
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

  const parsed = updateStorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid update payload.',
        issues: parsed.error.issues,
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

    const updated = await updateStoryForWorkspace(
      ctx.workspace.id,
      user.id,
      storyId,
      {
        ...parsed.data,
        sprint:
          parsed.data.sprint !== undefined
            ? parsed.data.sprint
              ? parsed.data.sprint
              : null
            : undefined,
        dueDate:
          parsed.data.dueDate !== undefined
            ? parsed.data.dueDate
              ? parsed.data.dueDate
              : null
            : undefined,
      },
      {
        name: decoded.name ?? decoded.email?.split('@')[0] ?? 'Team Member',
        email: decoded.email ?? null,
        photoUrl: decoded.picture ?? null,
      },
      ctx.stages
    );

    if (!updated) {
      return NextResponse.json({ error: 'Story not found.' }, { status: 404 });
    }

    return NextResponse.json({ story: updated });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('PATCH /api/stories/[id] error:', error);
    return NextResponse.json(
      { error: 'Unable to update story right now. Please try again.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const storyId = parseStoryId(rawId);
  if (!storyId) {
    return NextResponse.json({ error: 'Invalid story ID.' }, { status: 400 });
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

    const deleted = await deleteStoryForWorkspace(ctx.workspace.id, storyId);
    if (!deleted) {
      return NextResponse.json({ error: 'Story not found.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: storyId });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('DELETE /api/stories/[id] error:', error);
    return NextResponse.json(
      { error: 'Unable to delete story right now. Please try again.' },
      { status: 500 }
    );
  }
}
