import { z } from 'zod';
import { NarrationSchema, RegionSchema } from './node-base';
import { MediaUrlSchema } from './media-url';

const FeedbackSchema = z.object({ hint: NarrationSchema.optional(), onWrong: z.array(NarrationSchema).optional(), revealAfter: z.number().int().min(1).optional() });
const CorrectPresentationSchema = z.object({ image: z.object({ imageUrl: MediaUrlSchema, alt: z.string().trim().min(1) }).strict().optional(), line: NarrationSchema }).strict();
const ChoiceOutcomeSchema = z.union([z.object({ onWrong: NarrationSchema }).strict(), z.object({ onCorrect: CorrectPresentationSchema }).strict()]);
const HotspotOutcomeSchema = z.object({ onWrong: NarrationSchema }).strict();
export const ContinueInteractionSchema = z.object({ type: z.literal('continue'), label: z.string().optional() });
export const TerminalInteractionSchema = z.object({ type: z.literal('terminal') }).strict();
export const ChoicesInteractionSchema = z.object({ type: z.literal('choices'), options: z.array(z.object({ id: z.string().min(1), label: z.string().trim().min(1), imageUrl: MediaUrlSchema.optional(), alt: z.string().optional(), icon: z.enum(['next', 'retry', 'look']).optional() })).min(2).max(4), local: z.object({ correctId: z.string(), feedback: FeedbackSchema.optional(), outcomes: z.record(z.string(), ChoiceOutcomeSchema).optional() }).optional() });
const MotionPoint = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).strict();
const HotspotRevealMotionSchema = z.object({
  imageUrl: MediaUrlSchema,
  from: MotionPoint, to: MotionPoint,
  width: z.number().positive().max(1), height: z.number().positive().max(1),
  durationMs: z.number().int().min(120).max(1500),
}).strict().refine(({ from, to, width, height }) =>
  (from.x !== to.x || from.y !== to.y) && [from, to].every(p => p.x + width <= 1 && p.y + height <= 1),
  'Reveal motion must stay within the picture and change position.');
export const HotspotsInteractionSchema = z.object({ type: z.literal('hotspots'), spots: z.array(z.object({ id: z.string().min(1), region: RegionSchema, label: z.string().trim().min(1), reveal: z.object({ text: z.string(), imageUrl: MediaUrlSchema.optional(), alt: z.string().optional(), motion: HotspotRevealMotionSchema.optional() }).optional() })).min(2).max(6), local: z.object({ correctId: z.string(), feedback: FeedbackSchema.optional(), outcomes: z.record(z.string(), HotspotOutcomeSchema).optional() }).optional() });
export const SequenceInteractionSchema = z.object({ type: z.literal('sequence'), items: z.array(z.object({ id: z.string().trim().min(1), label: z.string().trim().min(1), imageUrl: MediaUrlSchema.optional(), alt: z.string().trim().min(1).optional() }).refine((item) => !item.imageUrl || !!item.alt, 'Sequence images need alt text')).min(3).max(5), local: z.object({ order: z.array(z.string().trim().min(1)), feedback: FeedbackSchema.optional() }).optional() });
export const InspectInteractionSchema = z.object({ type: z.literal('inspect'), document: z.object({ kind: z.enum(['message', 'page', 'sign']), title: z.string().trim().min(1), parts: z.array(z.object({ id: z.string().trim().min(1), role: z.enum(['sender', 'heading', 'text', 'link', 'button', 'image', 'price', 'footer']), text: z.string().trim().min(1), imageUrl: MediaUrlSchema.optional(), alt: z.string().trim().min(1).optional() }).refine((part) => !part.imageUrl || !!part.alt, 'Inspect images need alt text')).min(3).max(8) }), minMarks: z.number().int().min(0).optional(), local: z.object({ flagged: z.array(z.string().trim().min(1)), feedback: FeedbackSchema.optional() }).optional() });
export const RollInteractionSchema = z.object({ type: z.literal('roll'), state: z.enum(['ready', 'resolved']), target: z.number().int().positive().optional(), result: z.object({ value: z.number().int().positive(), success: z.boolean(), message: z.string().trim().min(1) }).strict().optional() }).strict();
export const PatternInteractionSchema = z.object({ type: z.literal('pattern'), steps: z.array(z.object({ id: z.string().min(1), label: z.string().trim().min(1), icon: z.string().optional(), tone: z.number().optional() })).min(3).max(4), demo: z.array(z.string().min(1)).min(3).max(5), local: z.object({ order: z.array(z.string().min(1)).min(3).max(5), feedback: FeedbackSchema.optional() }).optional() });
export const KeypadInteractionSchema = z.object({ type: z.literal('keypad'), maxLength: z.number().int().min(1).max(8), reference: z.string().optional(), showCall: z.boolean().optional(), local: z.object({ value: z.string().regex(/^[0-9]{1,8}$/), feedback: FeedbackSchema.optional() }).optional() });
export const CountInteractionSchema = z.object({ type: z.literal('count'), targets: z.array(z.object({ id: z.string().min(1), region: RegionSchema, label: z.string().trim().min(1) })).min(2).max(6), local: z.object({ found: z.array(z.string()), feedback: FeedbackSchema.optional() }).optional() });
export const InteractionSchema = z.discriminatedUnion('type', [ContinueInteractionSchema, TerminalInteractionSchema, ChoicesInteractionSchema, HotspotsInteractionSchema, SequenceInteractionSchema, InspectInteractionSchema, RollInteractionSchema, PatternInteractionSchema, KeypadInteractionSchema, CountInteractionSchema]);
export type Interaction = z.infer<typeof InteractionSchema>;
export type InteractionType = Interaction['type'];
