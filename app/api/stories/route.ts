import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { createStorySchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  extractRequestedWorkspaceId,
  resolveWorkspaceContext,
} from '@/src/db/workspaces.ts';
import {
  createStoryForWorkspace,
  getStoriesForWorkspace,
  seedStarterStoriesIfNeeded,
} from '@/src/db/stories.ts';

export async function GET(req: NextRequest) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const requestedWsId = extractRequestedWorkspaceId(
      req.headers.get('x-workspace-id'),
      req.nextUrl.searchParams.get('workspaceId')
    );
    const ctx = await resolveWorkspaceContext(user, requestedWsId);

    await seedStarterStoriesIfNeeded(ctx.workspace.id, user.id);
    const items = await getStoriesForWorkspace(ctx.workspace.id);
    return NextResponse.json({
      stories: items,
      workspaceId: ctx.workspace.id,
      stages: ctx.stages,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('GET /api/stories error:', error);
    return NextResponse.json(
      { error: 'Unable to load stories right now. Please try again.' },
      { status: 500 }
    );
  }
}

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

  const parsed = createStorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid story payload.',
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

    const validStage = ctx.stages.find((s) => s.name === parsed.data.status);
    const resolvedStatus = validStage ? validStage.name : ctx.stages[0].name;

    const story = await createStoryForWorkspace(
      ctx.workspace.id,
      user.id,
      {
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        status: resolvedStatus,
        assignee: parsed.data.assignee ?? null,
        priority: parsed.data.priority ?? null,
        sprint: parsed.data.sprint ? parsed.data.sprint : null,
        storyPoints:
          parsed.data.storyPoints !== undefined ? parsed.data.storyPoints : null,
        dueDate: parsed.data.dueDate ? parsed.data.dueDate : null,
        subtasks: parsed.data.subtasks ?? [],
        acceptanceCriteria: parsed.data.acceptanceCriteria ?? [],
      },
      {
        name: decoded.name ?? decoded.email?.split('@')[0] ?? 'Team Member',
        email: decoded.email ?? null,
        photoUrl: decoded.picture ?? null,
      },
      ctx.stages
    );

    return NextResponse.json({ story }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('POST /api/stories error:', error);
    return NextResponse.json(
      { error: 'Unable to create story right now. Please try again.' },
      { status: 500 }
    );
  }
}
