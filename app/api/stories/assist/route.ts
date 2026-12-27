import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { getGeminiClient } from '@/src/lib/gemini.ts';
import { assistStorySchema, STORY_POINT_OPTIONS } from '@/src/lib/types.ts';

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    polishedDescription: {
      type: 'string',
      description:
        'A crisp, clear, well-structured engineering story description (2-4 sentences max) capturing context, goal, and scope without fluff.',
    },
    suggestedPoints: {
      type: 'integer',
      description:
        'Recommended Fibonacci story point estimate. Must be one of: 1, 2, 3, 5, 8, 13.',
    },
    rationale: {
      type: 'string',
      description:
        'One concise sentence explaining why that story point estimate fits the complexity and scope.',
    },
  },
  required: ['polishedDescription', 'suggestedPoints', 'rationale'],
} as const;

function snapToFibonacci(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 3;
  let closest: number = STORY_POINT_OPTIONS[0];
  let bestDiff = Math.abs(num - closest);
  for (const opt of STORY_POINT_OPTIONS) {
    const diff = Math.abs(num - opt);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = opt;
    }
  }
  return closest;
}

function getErrorDetails(error: unknown): { status?: number; message: string } {
  if (!error || typeof error !== 'object') {
    return { message: String(error ?? 'Unknown error') };
  }
  const errObj = error as { status?: unknown; code?: unknown; message?: unknown };
  return {
    status:
      typeof errObj.status === 'number'
        ? errObj.status
        : typeof errObj.code === 'number'
          ? errObj.code
          : undefined,
    message: typeof errObj.message === 'string' ? errObj.message : 'Unknown error',
  };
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

  const parsed = assistStorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload.' },
      { status: 400 }
    );
  }

  const { title, description, priority, subtasks } = parsed.data;
  const parts = [`Story Title: ${title}`];
  if (description) parts.push(`Current Description: ${description}`);
  if (priority) parts.push(`Priority: ${priority}`);
  if (subtasks && subtasks.length > 0) {
    parts.push(`Existing Subtasks: ${subtasks.join('; ')}`);
  }

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a pragmatic engineering lead refining agile user stories. Return strictly JSON with: (1) polishedDescription — rewrite or draft a crisp, unambiguous 2–4 sentence description stating user/system goal, concrete scope, and key edge cases (no headings or bullet bloat); (2) suggestedPoints — pick the most realistic Fibonacci estimate from [1, 2, 3, 5, 8, 13] (1 = tiny config/copy change, 2 = simple isolated tweak, 3 = standard feature/fix, 5 = multi-part feature, 8 = complex integration or schema change, 13 = major cross-cutting effort); (3) rationale — one brief sentence explaining the estimate.',
      input: parts.join('\n'),
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
    });

    const rawText = interaction.output_text ?? '';
    if (!rawText.trim()) {
      return NextResponse.json(
        { error: 'AI returned an empty response. Please try again.' },
        { status: 502 }
      );
    }

    const payload = JSON.parse(rawText) as {
      polishedDescription?: unknown;
      suggestedPoints?: unknown;
      rationale?: unknown;
    };

    const polishedDescription =
      typeof payload.polishedDescription === 'string'
        ? payload.polishedDescription.trim().slice(0, 4000)
        : '';
    const rationale =
      typeof payload.rationale === 'string'
        ? payload.rationale.trim().slice(0, 280)
        : '';
    const suggestedPoints = snapToFibonacci(payload.suggestedPoints);

    if (!polishedDescription) {
      return NextResponse.json(
        { error: 'Could not generate a description suggestion. Try again.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      polishedDescription,
      suggestedPoints,
      rationale,
    });
  } catch (error) {
    const { status, message } = getErrorDetails(error);
    if (message === 'MISSING_GEMINI_API_KEY') {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use AI polish and estimation.',
        },
        { status: 503 }
      );
    }
    if (status === 403 || /API_KEY_INVALID|permission/i.test(message)) {
      return NextResponse.json(
        {
          error:
            'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
        },
        { status: 403 }
      );
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
      return NextResponse.json(
        {
          error: 'Gemini API quota reached. Please wait a moment and try again.',
        },
        { status: 429 }
      );
    }
    console.error('POST /api/stories/assist error:', error);
    return NextResponse.json(
      { error: 'Unable to run AI assist right now. Please try again.' },
      { status: 502 }
    );
  }
}
