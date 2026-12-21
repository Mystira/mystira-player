import { describe, expect, it, vi } from 'vitest';
import { BlazorInteropEngine } from './BlazorInteropEngine';
import { EngineError } from '../types';
import fixture from '../../schema/fixtures/feedback-steps.v1.proposed.json';
const feedbackStep = () => structuredClone((fixture.steps as unknown as { case: string; step: Record<string, unknown> }[]).find((item) => item.case.startsWith('practice: wrong try'))!.step);

const step = {
  sessionId: 'session-1', version: '2', ageGroupId: '6-9', players: [], canGoBack: false,
  node: { id: 'sniff', type: 'scene', media: {}, characters: [], speakers: [], lines: [], overlays: [], interaction: { type: 'roll', state: 'resolved', target: 3, result: { value: 2, success: false, message: 'A gentle miss.' } } },
};

describe('BlazorInteropEngine', () => {
  it('forwards the complete idempotent submission to the authorized host and validates its step', async () => {
    const invokeMethodAsync = vi.fn().mockResolvedValue({ step });
    const engine = new BlazorInteropEngine({ invokeMethodAsync });
    const submission = { answerRequestId: 'stable-request', nodeId: 'sniff', version: '1', answer: { kind: 'roll' as const }, playerId: 'guest-1' };
    expect(await engine.respond('session-1', submission)).toMatchObject(step);
    expect(invokeMethodAsync).toHaveBeenCalledWith('PlayerRespond', 'session-1', submission);
    expect(invokeMethodAsync).toHaveBeenCalledTimes(1);
  });

  it('rejects an oversized Host reply before parsing can discard unknown fields', async () => {
    const engine = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ step, ignored: 'x'.repeat(65_537) }) });
    await expect(engine.resumeSession('session-1')).rejects.toEqual(new EngineError('unsupported', 'The story host returned an oversized scene.'));
  });

  it('rejects an oversized conflict currentStep before exposing it for refresh', async () => {
    const currentStep = { ...step, node: { ...step.node, ignored: 'x'.repeat(65_537) } };
    const engine = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ error: { kind: 'conflict', message: 'Scene moved', currentStep } }) });
    await expect(engine.resumeSession('session-1')).rejects.toEqual(new EngineError('unsupported', 'The story host returned an oversized scene.'));
  });

  it('keeps presentation.requires and Host feedback from the host, instead of stripping them', async () => {
    const hostStep = feedbackStep();
    const engine = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ step: hostStep }) });
    const result = await engine.resumeSession('synthetic-session');
    expect(result.presentation).toEqual({ requires: ['speakers.bound@1', 'feedback.lines@1'] });
    expect(result.node.feedback?.lines.map((line) => line.speakerId)).toEqual(['ghost', 'caller']);
  });
  it('rejects a host Step that requires an unsupported capability even when it carries no capability field', async () => {
    const engine = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ step: { ...step, presentation: { requires: ['stage.clock@1'] } } }) });
    await expect(engine.resumeSession('session-1')).rejects.toMatchObject({ kind: 'unsupported', message: 'Unsupported capability: stage.clock@1' });
  });
  it('reports a conflict whose current Step the Player cannot show as unsupported, not as a conflict', async () => {
    const engine = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ error: { kind: 'conflict', message: 'Scene moved', currentStep: { ...step, presentation: { requires: ['stage.clock@1'] } } } }) });
    await expect(engine.resumeSession('session-1')).rejects.toMatchObject({ kind: 'unsupported', message: 'Unsupported capability: stage.clock@1' });
    const invalid = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ error: { kind: 'conflict', message: 'Scene moved', currentStep: { ...step, node: { ...step.node, lines: undefined } } } }) });
    await expect(invalid.resumeSession('session-1')).rejects.toMatchObject({ kind: 'unsupported' });
  });  it('preserves a host conflict step for authoritative refresh', async () => {
    const engine = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ error: { kind: 'conflict', message: 'Scene moved', currentStep: step } }) });
    await expect(engine.resumeSession('session-1')).rejects.toMatchObject({ kind: 'conflict', currentStep: step });
  });

  it('rejects malformed host steps and does not invoke an aborted request', async () => {
    const invokeMethodAsync = vi.fn().mockResolvedValue({ step: { ...step, node: { ...step.node, interaction: { type: 'roll', state: 'resolved' } } } });
    const engine = new BlazorInteropEngine({ invokeMethodAsync });
    await expect(engine.resumeSession('session-1')).rejects.toMatchObject({ kind: 'unsupported' });
    const controller = new AbortController();
    controller.abort();
    await expect(engine.resumeSession('session-1', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(invokeMethodAsync).toHaveBeenCalledTimes(1);
  });

  it('accepts only the declared Sequence capability and keeps exact checked answer authority', async () => {
    const sequence = { ...step,
      presentation: { requires: ['interactions.sequence@1'] },
      node: { ...step.node, type: 'check', question: { text: 'Order these' }, attempt: 1, scored: true,
        interaction: { type: 'sequence', items: [{ id: 'b', label: 'Second' }, { id: 'a', label: 'First' }, { id: 'c', label: 'Third' }] } } };
    const invokeMethodAsync = vi.fn().mockResolvedValue({ step: sequence });
    const engine = new BlazorInteropEngine({ invokeMethodAsync });
    expect(await engine.resumeSession('session-1')).toMatchObject(sequence);
    const submission = { answerRequestId: 'order-request', nodeId: 'sniff', version: '2',
      answer: { kind: 'sequence' as const, itemIds: ['a', 'b', 'c'] } };
    expect(await engine.respond('session-1', submission)).toMatchObject(sequence);
    expect(invokeMethodAsync).toHaveBeenCalledTimes(2);
    expect(invokeMethodAsync).toHaveBeenLastCalledWith('PlayerRespond', 'session-1', submission);
    invokeMethodAsync.mockResolvedValue({ step: { ...sequence, presentation: { requires: ['interactions.sequence@2'] } } });
    await expect(engine.resumeSession('session-1')).rejects.toMatchObject({
      kind: 'unsupported', message: 'Unsupported capability: interactions.sequence@2',
    });
  });


  it('contains .NET exceptions without exposing host data', async () => {
    const engine = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockRejectedValue(new Error('private server detail')) });
    await expect(engine.resumeSession('session-1')).rejects.toEqual(new EngineError('server', 'The story host could not complete this action.'));
  });
});
