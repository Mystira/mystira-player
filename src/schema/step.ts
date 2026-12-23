import { z } from 'zod';
import { NodeSchema, type Node } from './node';
import { MediaUrlSchema } from './media-url';
import type { Step } from '../engine/types';

/**
 * Presentation capabilities this Player renders, named `<name>@<major>` (staged scenes spec, requirement 3). The first
 * five are what the Player has always rendered; the next two are the Host feedback contract (requirement 13); `stage.shots@1`
 * (staged shots, `media.shots`) is reported since its gates passed: shared media URLs (#86) and browser and axe checks (#88).
 */
/** The single loaded picture is the sole coordinate plane; this is stricter than generic stage hotspots. */
export const PICTURE_BOX_HOTSPOTS = 'hotspots.picture-box@1' as const;

// Frozen at runtime as well as typed readonly: it is the single source of what this Player supports, and no caller can widen it.
export const PLAYER_CAPABILITIES = Object.freeze(['stage.picture@1', 'stage.layers@1', 'stage.cast@1', 'stage.hotspots@1', 'audio.clips@1', 'feedback.lines@1', 'speakers.bound@1', 'stage.shots@1', 'interactions.sequence@1', 'interactions.pattern@1', 'interactions.keypad@1', 'interactions.inspect@1', 'interactions.count@1', PICTURE_BOX_HOTSPOTS, 'hotspots.motion-reveal@1'] as const);
export type Capability = `${string}@${number}`;

const CapabilitySchema = z.string().regex(/^[a-z][a-z0-9.-]*@[1-9][0-9]*$/, 'Capabilities are named <name>@<major>');
const SessionPlayerSchema = z.object({ playerId: z.string(), type: z.enum(['Profile', 'Guest']), profileId: z.string().optional(), displayName: z.string(), avatarUrl: MediaUrlSchema.optional() });
const StepSchema = z.object({
  sessionId: z.string().min(1),
  version: z.string().min(1),
  ageGroupId: z.enum(['1-2', '3-5', '6-9', '10-12', '13-18', '19+']),
  players: z.array(SessionPlayerSchema).max(32),
  activePlayerId: z.string().optional(),
  node: z.unknown(),
  canGoBack: z.boolean().optional(),
  progress: z.object({ done: z.number().int().min(0), total: z.number().int().min(0) }).optional(),
  prefetch: z.array(MediaUrlSchema).max(128).optional(),
  presentation: z.object({ requires: z.array(CapabilitySchema).max(64) }).strict().optional(),
});

/** Bound Host data before Zod walks nested values, including fields its schemas would strip. */
export function isWithinPlayerPayloadLimits(raw: unknown): boolean {
  const pending: { value: unknown; depth: number; leaving?: boolean }[] = [{ value: raw, depth: 0 }];
  const active = new WeakSet<object>();
  const encoder = new TextEncoder();
  let bytes = 0;
  let count = 0;
  try {
    while (pending.length) {
      const pendingEntry = pending.pop()!;
      const { value, depth } = pendingEntry;
      if (pendingEntry.leaving) {
        active.delete(value as object);
        continue;
      }
      if (++count > 20_000 || depth > 64) return false;
      if (typeof value === 'string') {
        if (value.length > 65_536) return false;
        bytes += encoder.encode(value).byteLength;
      } else if (typeof value === 'object' && value !== null) {
        if (active.has(value)) return false;
        active.add(value);
        const isArray = Array.isArray(value);
        const prototype = Object.getPrototypeOf(value);
        if (isArray ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return false;
        if (isArray && value.length > 4_096) return false;
        const keys = Reflect.ownKeys(value).filter((key) => !isArray || key !== 'length');
        if (!isArray && keys.length > 512) return false;
        pending.push({ value, depth, leaving: true });
        for (const key of keys) {
          if (typeof key !== 'string') return false;
          const property = Object.getOwnPropertyDescriptor(value, key);
          if (!property?.enumerable || !('value' in property)) return false;
          bytes += encoder.encode(key).byteLength;
          pending.push({ value: property.value, depth: depth + 1 });
        }
      } else {
        bytes += 8;
      }
      if (bytes > 2_097_152) return false;
    }
    return true;
  } catch {
    // A hostile proxy or getter is invalid Host data, never a renderable Step.
    return false;
  }
}

/** Fields that exist only under a capability. A Step that sends one must also list it in `presentation.requires`. */
function impliedCapabilities(node: Record<string, unknown>): Capability[] {
  const needs: Capability[] = [];
  const has = (value: unknown, key: string) => typeof value === 'object' && value !== null && key in value;
  if ('feedback' in node && node.feedback !== undefined) needs.push('feedback.lines@1');
  const media = node.media;
  if (typeof media === 'object' && media !== null && 'shots' in media && (media as Record<string, unknown>).shots !== undefined) needs.push('stage.shots@1');
  if (has(node.task, 'speakerId') || has(node.question, 'speakerId')) needs.push('speakers.bound@1');
  return needs;
}

export type StepCheck =
  | { ok: true; step: Step }
  | { ok: false; reason: 'unsupported'; sceneId: string | undefined; missing: string[]; message: string }
  | { ok: false; reason: 'invalid'; sceneId: string | undefined; message: string };

/**
 * Checks a Step from any Engine before the Player renders it (staged scenes spec, requirements 1.4, 1.5, 3.2 and 13.12).
 * An unknown or unsupported required capability is `unsupported`. A capability field the Step did not declare is
 * `invalid`: the Player rejects it rather than letting the schema drop it, so a Host never loses meaning silently.
 */
export function checkStep(raw: unknown, supported: readonly string[] = PLAYER_CAPABILITIES): StepCheck {
  if (!isWithinPlayerPayloadLimits(raw)) return { ok: false, reason: 'invalid', sceneId: undefined, message: 'Step exceeds Player payload limits.' };
  const sceneId = typeof raw === 'object' && raw !== null && typeof (raw as { node?: { id?: unknown } }).node?.id === 'string' ? (raw as { node: { id: string } }).node.id : undefined;
  const shell = StepSchema.safeParse(raw);
  if (!shell.success) return { ok: false, reason: 'invalid', sceneId, message: issues(shell.error) };
  const requires = shell.data.presentation?.requires ?? [];
  const missing = requires.filter((name) => !supported.includes(name));
  if (missing.length) return { ok: false, reason: 'unsupported', sceneId, missing, message: `Unsupported capability: ${missing.join(', ')}` };
  const rawNode = typeof shell.data.node === 'object' && shell.data.node !== null ? shell.data.node as Record<string, unknown> : {};
  const undeclared = impliedCapabilities(rawNode).filter((name) => !requires.includes(name));
  if (undeclared.length) return { ok: false, reason: 'invalid', sceneId, message: `Step uses ${undeclared.join(', ')} without listing it in presentation.requires` };
  const node = NodeSchema.safeParse(shell.data.node);
  if (!node.success) return { ok: false, reason: 'invalid', sceneId, message: issues(node.error) };
  if (requires.includes('interactions.count@1')
    && (node.data.interaction.type !== 'count' || !requires.includes(PICTURE_BOX_HOTSPOTS))) {
    return { ok: false, reason: 'invalid', sceneId, message: 'Strict Count requires both Count and picture-box capabilities.' };
  }
  if (requires.includes(PICTURE_BOX_HOTSPOTS)) {
    const { media, interaction, ...scene } = node.data;
    if (scene.type !== 'scene' && scene.type !== 'check') {
      return { ok: false, reason: 'invalid', sceneId, message: 'Picture-box hotspots require a scene or check.' };
    }
    const hostHotspots = interaction.type === 'hotspots' && !interaction.local
      && interaction.spots.every((spot) => spot.region.shape === 'rect' && !spot.reveal);
    const hostCount = interaction.type === 'count' && requires.includes('interactions.count@1') && !interaction.local
      && interaction.targets.every((target) => target.region.shape === 'rect');
    if (!hostHotspots && !hostCount) {
      return { ok: false, reason: 'invalid', sceneId, message: 'Picture-box interactions require host-judged named rectangles without replacement images.' };
    }
    if (!media.imageUrl || !media.alt?.trim() || media.video || media.shots || media.layers?.length
      || scene.characters.length || scene.overlays.length || scene.autoAdvance) {
      return { ok: false, reason: 'invalid', sceneId, message: 'Picture-box hotspots require one static picture with alt text and no automatic advance.' };
    }
    if (scene.accessiblePrompt && !(scene.type === 'check' ? scene.question?.text : scene.task?.text)?.trim()) {
      return { ok: false, reason: 'invalid', sceneId, message: 'An accessible picture-box prompt requires a displayed instruction.' };
    }
  }
  const interaction = node.data.interaction;
  const motionSpots = interaction.type === 'hotspots' ? interaction.spots.filter(spot => spot.reveal?.motion) : [];
  if (requires.includes('hotspots.motion-reveal@1') || motionSpots.length) {
    if (!requires.includes('hotspots.motion-reveal@1') || interaction.type !== 'hotspots' || !interaction.local
      || node.data.type !== 'scene' || node.data.autoAdvance || !node.data.media.imageUrl || node.data.media.video
      || node.data.media.shots || requires.includes(PICTURE_BOX_HOTSPOTS) || motionSpots.length !== 1
      || interaction.local.correctId !== motionSpots[0]?.id || !motionSpots[0]?.reveal?.text.trim()) {
      return { ok: false, reason: 'invalid', sceneId, message: 'Motion reveal requires one tagged practice hotspot on a static picture.' };
    }
  }
  const { presentation, ...rest } = shell.data;
  return { ok: true, step: { ...rest, node: node.data as Node, ...(presentation ? { presentation } : {}) } as Step };
}

function issues(error: z.ZodError): string {
  return error.issues.slice(0, 3).map((issue) => `${issue.path.join('.') || 'step'}: ${issue.message}`).join('; ');
}
