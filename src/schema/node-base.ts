import { z } from 'zod';
import { MediaUrlSchema } from './media-url';
const RegionShapeSchema = z.union([
  z.object({ shape: z.literal('rect'), x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1) }),
  z.object({ shape: z.literal('circle'), x: z.number().min(0).max(1), y: z.number().min(0).max(1), r: z.number().min(0).max(1) }),
]);
/**
 * The one rule for a tap region, as fractions of the picture (staged-scenes requirement 8.5): it has size and lies wholly
 * inside the picture. The Player rejects anything else rather than clip or move it. Exact comparisons, as in
 * `scripts/check-content.py` and the Story/Host bound validation (#5684), so every boundary agrees.
 */
export function regionInsidePicture(region: z.infer<typeof RegionShapeSchema>): boolean {
  if (region.shape === 'rect') return region.w > 0 && region.h > 0 && region.x + region.w <= 1 && region.y + region.h <= 1;
  return region.r > 0 && region.x - region.r >= 0 && region.y - region.r >= 0 && region.x + region.r <= 1 && region.y + region.r <= 1;
}
/** A tap region: hotspot spots, count targets and hub doors all parse through this, so they share one rule. */
export const RegionSchema = RegionShapeSchema.refine(regionInsidePicture, { message: 'Region must have size and lie inside the picture' });
export type Region = z.infer<typeof RegionSchema>;
/** `speakerId` (capability `speakers.bound@1`) names who says a task or question; it must be one of the node's speakers. */
export const NarrationSchema = z.object({ text: z.string(), audioUrl: MediaUrlSchema.optional(), speakerId: z.string().min(1).optional(), wordTimings: z.array(z.object({ word: z.string(), startMs: z.number(), endMs: z.number() })).max(4_096).optional() });
/** One line of Host-selected feedback. */
export const FeedbackLineSchema = z.object({ speakerId: z.string().min(1), text: z.string().trim().min(1), audioUrl: MediaUrlSchema.optional() }).strict();
/**
 * Feedback the Host chose for the try just submitted (capability `feedback.lines@1`). `answerId` is what the child
 * answered, never the correct answer. Only the selected lines reach the Player: no alternatives and no rule.
 */
export const NodeFeedbackSchema = z.object({ outcome: z.enum(['wrong', 'correct']), answerId: z.string().min(1).optional(), lines: z.array(FeedbackLineSchema).min(1).max(4) }).strict();
export const StageLayerSchema = z.object({ id: z.string(), imageUrl: MediaUrlSchema, alt: z.string(), left: z.number().min(0).max(100), bottom: z.number().min(0).max(100), width: z.number().min(0).max(100), height: z.number().min(0).max(100).optional(), overlay: z.boolean().optional() });
export type StageLayer = z.infer<typeof StageLayerSchema>;
export const NodeCharacterSchema = z.object({ id: z.string(), imageUrl: MediaUrlSchema, alt: z.string(), position: z.enum(['left', 'center', 'right']), pose: z.string().optional(), reactions: z.array(z.enum(['jump', 'startle', 'wave'])).optional() });
export const OverlaySchema = z.object({ id: z.string(), text: z.string(), anchor: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }), align: z.enum(['start', 'center', 'end']), style: z.enum(['caption', 'callout', 'label']), maxWidth: z.number().optional(), narration: NarrationSchema.optional() });
/**
 * One picture of a staged scene (capability `stage.shots@1`). A field a shot omits falls back to the node's own value,
 * never to the previous shot. `fromLine` binds the cut to a spoken line; a shot without it changes only by the child's
 * "Next picture". Strict: an unknown key makes the Step invalid rather than being dropped.
 */
export const StepShotSchema = z.object({
  id: z.string().min(1), imageUrl: MediaUrlSchema, alt: z.string().min(1),
  layers: z.array(StageLayerSchema).max(128).optional(), characters: z.array(NodeCharacterSchema).max(32).optional(), overlays: z.array(OverlaySchema).max(128).optional(),
  fromLine: z.number().int().min(0).optional(),
}).strict();
export type StepShot = z.infer<typeof StepShotSchema>;
export const SceneBaseSchema = z.object({
  id: z.string(), title: z.string().optional(),
  media: z.object({ imageUrl: MediaUrlSchema.optional(), alt: z.string().optional(), video: z.object({ url: MediaUrlSchema, posterUrl: MediaUrlSchema.optional(), onEnd: z.enum(['advance', 'stop']), skippable: z.boolean() }).optional(), layers: z.array(StageLayerSchema).max(128).optional(), shots: z.array(StepShotSchema).min(1).max(128).optional() }),
  characters: z.array(NodeCharacterSchema).max(32),
  speakers: z.array(z.object({ id: z.string(), name: z.string(), avatarUrl: MediaUrlSchema.optional(), colour: z.string().regex(/^#[0-9A-Fa-f]{6}$/), voice: z.object({ pitch: z.number(), rate: z.number() }).optional() })).max(128),
  lines: z.array(z.object({ speakerId: z.union([z.string(), z.literal('narrator')]), text: z.string(), audioUrl: MediaUrlSchema.optional(), wordTimings: z.array(z.object({ word: z.string(), startMs: z.number(), endMs: z.number() })).max(4_096).optional() })).max(256),
  task: NarrationSchema.optional(), accessiblePrompt: z.string().trim().min(1).optional(), overlays: z.array(OverlaySchema).max(128),
  feedback: NodeFeedbackSchema.optional(),
  music: z.object({ profile: z.string() }).optional(), exitAllowed: z.boolean().optional(), rationale: z.object({ differs: z.boolean(), text: z.string() }).optional(), slot: z.string().optional(), autoAdvance: z.boolean().optional(),
});
