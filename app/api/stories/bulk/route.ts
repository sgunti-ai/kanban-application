import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { bulkStoriesSchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  extractRequestedWorkspaceId,
  resolveWorkspaceContext,
} from '@/src/db/workspaces.ts';
import {
  bulkDeleteStoriesForWorkspace,
  bulkUpdateStoriesForWorkspace,
} from '@/src/db/stories.ts';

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

  const parsed = bulkStoriesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid bulk action payload.',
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

    if (parsed.data.action === 'delete') {
      const deletedIds = await bulkDeleteStoriesForWorkspace(
        ctx.workspace.id,
        parsed.data.storyIds
      );
      return NextResponse.json({ deletedIds });
    }

    const updated = await bulkUpdateStoriesForWorkspace(
      ctx.workspace.id,
      user.id,
      parsed.data.storyIds,
      parsed.data.patch,
      {
        name: decoded.name ?? decoded.email?.split('@')[0] ?? 'Team Member',
        email: decoded.email ?? null,
        photoUrl: decoded.picture ?? null,
      },
      ctx.stages
    );

    return NextResponse.json({ stories: updated });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('POST /api/stories/bulk error:', error);
    return NextResponse.json(
      { error: 'Unable to apply bulk changes right now. Please try again.' },
      { status: 500 }
    );
  }
}
