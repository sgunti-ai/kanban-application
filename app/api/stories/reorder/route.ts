import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { reorderStoriesSchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  extractRequestedWorkspaceId,
  resolveWorkspaceContext,
} from '@/src/db/workspaces.ts';
import { reorderStoriesForWorkspace } from '@/src/db/stories.ts';

export async function POST(req: NextRequest) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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

  const parsed = reorderStoriesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid reorder payload.',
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

    const items = await reorderStoriesForWorkspace(
      ctx.workspace.id,
      user.id,
      parsed.data.storyId,
      parsed.data.targetStatus,
      parsed.data.orderedIds,
      {
        name: decoded.name ?? decoded.email?.split('@')[0] ?? 'Team Member',
        email: decoded.email ?? null,
        photoUrl: decoded.picture ?? null,
      },
      ctx.stages
    );

    if (!items) {
      return NextResponse.json({ error: 'Story not found.' }, { status: 404 });
    }

    return NextResponse.json({ stories: items });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('POST /api/stories/reorder error:', error);
    return NextResponse.json(
      { error: 'Unable to move story right now. Please try again.' },
      { status: 500 }
    );
  }
}
