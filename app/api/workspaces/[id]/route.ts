import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { updateWorkspaceSchema } from '@/src/lib/types.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  getWorkspaceDetailsForUser,
  resolveWorkspaceContext,
  updateWorkspaceSettings,
} from '@/src/db/workspaces.ts';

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
  const workspaceId = parsePositiveId(rawId);
  if (!workspaceId) {
    return NextResponse.json({ error: 'Invalid workspace ID.' }, { status: 400 });
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const details = await getWorkspaceDetailsForUser(user.id, workspaceId);
    if (!details) {
      return NextResponse.json({ error: 'Workspace not found.' }, { status: 404 });
    }

    return NextResponse.json({ workspace: details });
  } catch (error) {
    console.error('GET /api/workspaces/[id] error:', error);
    return NextResponse.json(
      { error: 'Unable to load workspace details.' },
      { status: 500 }
    );
  }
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
  const workspaceId = parsePositiveId(rawId);
  if (!workspaceId) {
    return NextResponse.json({ error: 'Invalid workspace ID.' }, { status: 400 });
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

  const parsed = updateWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid settings payload.' },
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
    if (ctx.role !== 'owner' && ctx.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only workspace owners and admins can update settings.' },
        { status: 403 }
      );
    }

    const updated = await updateWorkspaceSettings(workspaceId, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: 'Workspace not found.' }, { status: 404 });
    }

    const details = await getWorkspaceDetailsForUser(user.id, workspaceId);
    return NextResponse.json({ workspace: details });
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_ACCESS_DENIED') {
      return NextResponse.json(
        { error: 'You do not have access to this workspace.' },
        { status: 403 }
      );
    }
    console.error('PATCH /api/workspaces/[id] error:', error);
    return NextResponse.json(
      { error: 'Unable to update workspace settings.' },
      { status: 500 }
    );
  }
}
