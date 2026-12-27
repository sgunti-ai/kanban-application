import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/src/lib/auth-server.ts';
import { getGeminiClient } from '@/src/lib/gemini.ts';
import {
  generateStoryDetailsSchema,
  type StorySubtask,
} from '@/src/lib/types.ts';

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    subtasks: {
      type: 'array',
      description:
        '4 to 6 concise, concrete, actionable implementation subtasks needed to complete the story.',
      items: { type: 'string' },
    },
    acceptanceCriteria: {
      type: 'array',
      description:
        '3 to 5 concise, testable acceptance criteria written as observable outcomes.',
      items: { type: 'string' },
    },
  },
  required: ['subtasks', 'acceptanceCriteria'],
} as const;

interface RawAiPayload {
  subtasks?: unknown;
  acceptanceCriteria?: unknown;
}

function getErrorDetails(error: unknown): { status?: number; message: string } {
  if (!error || typeof error !== 'object') {
    return { message: String(error ?? 'Unknown error') };
  }
  const errObj = error as { status?: unknown; code?: unknown; message?: unknown };
  const status =
    typeof errObj.status === 'number'
      ? errObj.status
      : typeof errObj.code === 'number'
        ? errObj.code
        : undefined;
  const message =
    typeof errObj.message === 'string' ? errObj.message : 'Unknown error';
  return { status, message };
}

function isTransientError(error: unknown): boolean {
  const { status, message } = getErrorDetails(error);
  if (status === 503 || status === 500 || status === 502 || status === 504) {
    return true;
  }
  return /ECONNRESET|ETIMEDOUT|fetch failed|UNAVAILABLE/i.test(message);
}

function cleanStringArray(value: unknown, maxLen: number, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of value) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim().slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }

  return out;
}

async function runGeneration(prompt: string): Promise<string> {
  const ai = getGeminiClient();

  const request = {
    model: 'gemini-helium',
    store: false,
    system_instruction:
      'You are an experienced software engineering lead breaking down agile user stories. Return strictly structured JSON containing 4 to 6 concrete engineering subtasks (imperative verbs, no numbering prefixes, under 120 characters each) and 3 to 5 clear, testable acceptance criteria (observable behavior, no bullet prefixes, under 160 characters each). Tailor specificity directly to the provided story title, description, priority, and point estimate.',
    input: prompt,
    generation_config: {
      thinking_level: 'low' as const,
    },
    response_format: {
      type: 'text' as const,
      mime_type: 'application/json' as const,
      schema: RESPONSE_SCHEMA,
    },
  };

  try {
    const interaction = await ai.interactions.create(request);
    return interaction.output_text ?? '';
  } catch (err) {
    if (!isTransientError(err)) throw err;
    await new Promise((resolve) => setTimeout(resolve, 750));
    const retryInteraction = await ai.interactions.create(request);
    return retryInteraction.output_text ?? '';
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

  const parsed = generateStoryDetailsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Please provide a valid story title.',
      },
      { status: 400 }
    );
  }

  const { title, description, priority, storyPoints } = parsed.data;
  const promptParts = [`Story Title: ${title}`];
  if (description) {
    promptParts.push(`Description: ${description}`);
  }
  if (priority) {
    promptParts.push(`Priority: ${priority}`);
  }
  if (storyPoints != null) {
    promptParts.push(`Estimated Story Points: ${storyPoints}`);
  }

  try {
    const rawText = await runGeneration(promptParts.join('\n'));
    if (!rawText.trim()) {
      return NextResponse.json(
        {
          error:
            'AI returned an empty response. Please refine the story description and try again.',
        },
        { status: 502 }
      );
    }

    let jsonPayload: RawAiPayload;
    try {
      jsonPayload = JSON.parse(rawText) as RawAiPayload;
    } catch {
      return NextResponse.json(
        {
          error:
            'AI returned an unexpected format. Please try generating again.',
        },
        { status: 502 }
      );
    }

    const subtaskTitles = cleanStringArray(jsonPayload.subtasks, 240, 8);
    const acceptanceCriteria = cleanStringArray(
      jsonPayload.acceptanceCriteria,
      300,
      8
    );

    if (subtaskTitles.length === 0 && acceptanceCriteria.length === 0) {
      return NextResponse.json(
        {
          error:
            'Could not generate subtasks or acceptance criteria from this input. Try adding more detail to the description.',
        },
        { status: 502 }
      );
    }

    const subtasks: StorySubtask[] = subtaskTitles.map((subtaskTitle) => ({
      id: crypto.randomUUID(),
      title: subtaskTitle,
      done: false,
    }));

    return NextResponse.json({ subtasks, acceptanceCriteria });
  } catch (error) {
    const { status, message } = getErrorDetails(error);
    if (message === 'MISSING_GEMINI_API_KEY') {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to generate subtasks and acceptance criteria.',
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
          error:
            'Gemini API quota reached. Please wait a moment and try again.',
        },
        { status: 429 }
      );
    }

    console.error('POST /api/stories/generate-details error:', error);
    return NextResponse.json(
      {
        error:
          'Unable to generate subtasks and acceptance criteria right now. Please try again.',
      },
      { status: 502 }
    );
  }
}
