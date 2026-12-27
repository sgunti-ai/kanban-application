import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { getOrCreateUser } from '@/src/db/users.ts';
import {
  acceptWorkspaceInvite,
  getInvitePreviewByToken,
} from '@/src/db/workspaces.ts';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { token } = await context.params;
  if (!token || token.length < 10 || token.length > 120) {
    return NextResponse.json({ error: 'Invalid invite token.' }, { status: 400 });
  }

  try {
    const preview = await getInvitePreviewByToken(token);
    if (!preview) {
      return NextResponse.json({ error: 'Invite link not found.' }, { status: 404 });
    }
    return NextResponse.json({ invite: preview });
  } catch (error) {
    console.error('GET /api/invites/[token] error:', error);
    return NextResponse.json(
      { error: 'Unable to inspect invite link right now.' },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { token } = await context.params;
  if (!token || token.length < 10 || token.length > 120) {
    return NextResponse.json({ error: 'Invalid invite token.' }, { status: 400 });
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const result = await acceptWorkspaceInvite(token, user);
    return NextResponse.json({ joined: result });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'INVITE_NOT_FOUND') {
        return NextResponse.json(
          { error: 'Invite link not found.' },
          { status: 404 }
        );
      }
      if (error.message === 'INVITE_ALREADY_USED') {
        return NextResponse.json(
          { error: 'This invite link has already been used.' },
          { status: 409 }
        );
      }
      if (error.message === 'INVITE_EXPIRED') {
        return NextResponse.json(
          { error: 'This invite link has expired. Ask an admin for a new one.' },
          { status: 410 }
        );
      }
      if (error.message === 'INVITE_EMAIL_MISMATCH') {
        return NextResponse.json(
          {
            error:
              'This invite link is restricted to a different email address.',
          },
          { status: 403 }
        );
      }
    }
    console.error('POST /api/invites/[token] error:', error);
    return NextResponse.json(
      { error: 'Unable to join workspace right now.' },
      { status: 500 }
    );
  }
}
