import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { createCommentSchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  extractRequestedWorkspaceId,
  resolveWorkspaceContext,
} from '@/src/db/workspaces.ts';
import {
  createStoryCommentForWorkspace,
  getStoryActivityForWorkspace,
} from '@/src/db/comments.ts';

function parsePositiveId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const storyId = parsePositiveId(rawId);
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

    const items = await getStoryActivityForWorkspace(ctx.workspace.id, storyId);
    if (!items) {
      return NextResponse.json({ error: 'Story not found.' }, { status: 404 });
    }

    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('GET /api/stories/[id]/comments error:', error);
    return NextResponse.json(
      { error: 'Unable to load activity right now. Please try again.' },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const storyId = parsePositiveId(rawId);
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

  const parsed = createCommentSchema.safeParse(body);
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

    const item = await createStoryCommentForWorkspace(
      ctx.workspace.id,
      user.id,
      storyId,
      {
        name: decoded.name ?? decoded.email?.split('@')[0] ?? 'Team Member',
        email: decoded.email ?? null,
        photoUrl: decoded.picture ?? null,
      },
      parsed.data.body
    );

    if (!item) {
      return NextResponse.json({ error: 'Story not found.' }, { status: 404 });
    }

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('POST /api/stories/[id]/comments error:', error);
    return NextResponse.json(
      { error: 'Unable to post comment right now. Please try again.' },
      { status: 500 }
    );
  }
}
