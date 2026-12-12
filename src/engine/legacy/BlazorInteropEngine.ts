import { z } from 'zod';
import { EngineError, type AnswerSubmission, type Engine, type EngineErrorKind, type EngineRequestOptions, type StartSessionRequest, type Step } from '../types';
import { checkStep, isWithinPlayerPayloadLimits } from '../../schema/step';

export interface BlazorReference {
  invokeMethodAsync(method: string, ...args: unknown[]): Promise<unknown>;
}

// The Step itself is checked by `checkStep`, which keeps `presentation.requires` and checks capabilities before the node
// schema would drop fields it does not know. Parsing it here with a narrower schema would strip the declarations.
const ErrorSchema = z.object({ kind: z.enum(['network', 'auth', 'notFound', 'conflict', 'unsupported', 'server']), message: z.string(), currentStep: z.unknown().optional() });
const ReplySchema = z.union([z.object({ error: ErrorSchema }), z.object({ step: z.unknown() })]);

function stepOrUnsupported(raw: unknown): Step {
  const checked = checkStep(raw);
  if (!checked.ok) throw new EngineError('unsupported', checked.reason === 'unsupported' ? checked.message : 'The story host returned an unsupported scene.');
  return checked.step;
}

/** Calls only the host's authorized .NET object. The host maps private DTOs into presentation-safe Steps. */
export class BlazorInteropEngine implements Engine {
  constructor(private readonly host: BlazorReference) {}

  private async call(method: string, args: unknown[], options?: EngineRequestOptions): Promise<Step> {
    if (options?.signal?.aborted) throw new DOMException('Player request cancelled', 'AbortError');
    let raw: unknown;
    try { raw = await this.host.invokeMethodAsync(method, ...args); }
    catch { throw new EngineError('server', 'The story host could not complete this action.'); }
    if (options?.signal?.aborted) throw new DOMException('Player request cancelled', 'AbortError');
    if (!isWithinPlayerPayloadLimits(raw)) throw new EngineError('unsupported', 'The story host returned an oversized scene.');
    const reply = ReplySchema.safeParse(raw);
    if (!reply.success || ('step' in reply.data && reply.data.step === undefined)) throw new EngineError('unsupported', 'The story host returned an unsupported scene.');
    if ('error' in reply.data) {
      const { kind, message, currentStep } = reply.data.error;
      // A conflict's current Step is the host's authoritative scene; if the Player cannot show it, the result is
      // unsupported, so the Player stops answering the stale scene rather than keeping it on screen.
      if (currentStep !== undefined) {
        const current = checkStep(currentStep);
        if (!current.ok) throw new EngineError('unsupported', current.reason === 'unsupported' ? current.message : 'The story host returned an unsupported scene.');
        throw new EngineError(kind as EngineErrorKind, message, current.step);
      }
      throw new EngineError(kind as EngineErrorKind, message);
    }
    return stepOrUnsupported(reply.data.step);
  }

  startSession(request: StartSessionRequest, options?: EngineRequestOptions): Promise<Step> {
    return this.call('PlayerStartSession', [request], options);
  }
  resumeSession(sessionId: string, options?: EngineRequestOptions): Promise<Step> {
    return this.call('PlayerResumeSession', [sessionId], options);
  }
  respond(sessionId: string, submission: AnswerSubmission, options?: EngineRequestOptions): Promise<Step> {
    return this.call('PlayerRespond', [sessionId, submission], options);
  }
}
