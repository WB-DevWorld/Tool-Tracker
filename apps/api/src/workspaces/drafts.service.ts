import { Injectable, Logger } from '@nestjs/common';
import { AiModelError, AiOutputError, AiService } from '@nestjs/ai';
import { APICallError } from 'ai';

import { aiKey } from '../ai.js';

import {
  type Draft,
  type DraftKind,
  DailyLimit,
  checkDraft,
  instructions,
  schemas,
} from './drafts.js';
import { Problem } from './problem.js';
import { WorkspacesService } from './workspaces.service.js';

const PER_PERSON = 20;
const EVERYONE = 200;
// Retries included: the tracker's proxy stops waiting after 30 seconds.
const ANSWER_WITHIN = 27_000;

// Reads pasted text into a draft the person checks before saving. The text is
// sent to the model provider and is not stored or logged here.
@Injectable()
export class DraftsService {
  private readonly logger = new Logger(DraftsService.name);
  private readonly limit = new DailyLimit(PER_PERSON, EVERYONE);

  constructor(
    private readonly workspaces: WorkspacesService,
    private readonly ai: AiService,
  ) {}

  status() {
    return { enabled: !!aiKey() };
  }

  async draft(
    workspaceId: string,
    userId: string,
    kind: DraftKind,
    text: string,
  ): Promise<Draft> {
    await this.workspaces.editor(workspaceId, userId);
    if (!aiKey())
      throw new Problem(503, 'AI_OFF', 'Fill from text is not set up.');
    if (!this.limit.take(userId))
      throw new Problem(429, 'AI_LIMIT', "Today's limit has been reached.");
    const today = new Date().toISOString().slice(0, 10);
    try {
      const { object } = await this.ai.generateObject({
        label: 'fill-from-text',
        schema: schemas[kind],
        instructions: instructions(kind, today),
        prompt: `<text>\n${text}\n</text>`,
        abortSignal: AbortSignal.timeout(ANSWER_WITHIN),
      });
      return checkDraft(object, text, today);
    } catch (error) {
      throw this.explain(error, userId);
    }
  }

  // Turns a provider failure into something the person can act on. The log
  // gets the kind of failure, never the text.
  private explain(error: unknown, userId: string) {
    if (error instanceof AiOutputError)
      return new Problem(422, 'AI_UNREADABLE', 'The text could not be read.');
    const late =
      error instanceof Error && /^(Abort|Timeout)Error$/u.test(error.name);
    if (!late && !(error instanceof AiModelError)) return error;
    this.limit.giveBack(userId);
    const cause =
      error instanceof AiModelError && APICallError.isInstance(error.cause)
        ? error.cause
        : null;
    const status = cause?.statusCode;
    const setup =
      status === 401 ||
      status === 402 ||
      status === 403 ||
      (status === 400 && /credit balance|billing/iu.test(cause?.message ?? ''));
    this.logger.error(
      `Fill from text failed: ${status ? `HTTP ${status}` : 'no answer'}${setup ? '. Check the ANTHROPIC_API_KEY and its credit' : ''}`,
    );
    return setup
      ? new Problem(503, 'AI_SETUP', 'Fill from text needs attention.')
      : new Problem(503, 'AI_BUSY', 'The AI service is busy.');
  }
}
