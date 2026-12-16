import { z } from 'zod';
import { InteractionSchema, type InteractionType } from './interactions';
import { NarrationSchema, SceneBaseSchema } from './node-base';
import { MediaUrlSchema } from './media-url';
export { RegionSchema, NarrationSchema } from './node-base';
export type { Region } from './node-base';

const SceneNodeSchema = z.object({ type: z.literal('scene'), interaction: InteractionSchema }).merge(SceneBaseSchema);
const CheckNodeSchema = z.object({ type: z.literal('check'), question: NarrationSchema, interaction: InteractionSchema, attempt: z.union([z.literal(1), z.literal(2)]), scored: z.boolean() }).merge(SceneBaseSchema).extend({ task: z.never().optional(), reveal: z.never().optional() });
const ResearchNodeSchema = z.object({ type: z.literal('research'), step: z.enum(['where', 'find', 'verify', 'use']), source: z.object({ kind: z.enum(['character', 'picture', 'clip', 'chart', 'page']), label: z.string() }).optional(), yourAnswer: z.string().optional(), interaction: InteractionSchema }).merge(SceneBaseSchema);
const ResultNodeSchema = z.object({ type: z.literal('result'), correctFirstTry: z.number().int(), total: z.number().int(), key: z.object({ label: z.string(), iconUrl: MediaUrlSchema }).optional(), interaction: InteractionSchema }).merge(SceneBaseSchema);
const TerminalNodeSchema = z.object({ type: z.literal('terminal'), interaction: InteractionSchema }).merge(SceneBaseSchema);
const NodeUnionSchema = z.discriminatedUnion('type', [SceneNodeSchema, CheckNodeSchema, ResearchNodeSchema, ResultNodeSchema, TerminalNodeSchema]);
export type Node = z.infer<typeof NodeUnionSchema>;
export type SceneNode = z.infer<typeof SceneNodeSchema>;
export type CheckNode = z.infer<typeof CheckNodeSchema>;
export type ResearchNode = z.infer<typeof ResearchNodeSchema>;
export type ResultNode = z.infer<typeof ResultNodeSchema>;
export type TerminalNode = z.infer<typeof TerminalNodeSchema>;

/** Interactions that take an answer the child can try again after wrong feedback. */
const ANSWERABLE = new Set<InteractionType>(['choices', 'hotspots', 'sequence', 'inspect', 'pattern', 'keypad', 'count']);
function castIssues(characters: readonly { position: string }[], path: (string | number)[], ctx: z.RefinementCtx): void {
  const slots = new Set<string>();
  for (const character of characters) {
    if (slots.has(character.position)) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: `Duplicate character slot: ${character.position}` });
    slots.add(character.position);
  }
  if (characters.length > 3) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: 'A scene may have at most 3 characters' });
}
/** Cross-field rules for `media.shots` (staged scenes, shots). Nothing is clipped, sorted or repaired. */
function addShotInvariants(node: Node, ctx: z.RefinementCtx): void {
  const shots = node.media.shots;
  if (!shots) return;
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['media', 'shots', ...path], message });
  if (node.media.video) issue([], 'A node with shots must not have a video');
  const ids = new Set<string>();
  let previous = 0;
  shots.forEach((shot, i) => {
    if (ids.has(shot.id)) issue([i, 'id'], `Duplicate shot id: ${shot.id}`);
    ids.add(shot.id);
    if (shot.characters) castIssues(shot.characters, ['media', 'shots', i, 'characters'], ctx);
    if (shot.fromLine !== undefined) {
      if (i === 0) {
        if (shot.fromLine !== 0) issue([i, 'fromLine'], 'The first shot may only start at line 0');
      } else if (shot.fromLine <= previous) issue([i, 'fromLine'], 'fromLine must be greater than every earlier shot');
      else if (shot.fromLine >= node.lines.length) issue([i, 'fromLine'], 'fromLine must be below the number of lines');
      else previous = shot.fromLine;
    }
    // Ids inside one shot must be unique per kind: failure tracking and rendering key on them.
    for (const [kind, items] of [['layers', shot.layers], ['characters', shot.characters], ['overlays', shot.overlays]] as const) {
      const seen = new Set<string>();
      (items ?? []).forEach((item, j) => { if (seen.has(item.id)) issue([i, kind, j, 'id'], `Duplicate ${kind.slice(0, -1)} id in shot ${shot.id}: ${item.id}`); seen.add(item.id); });
    }
    // Shot media URLs (staged-scenes task 1.2, decision S5) are checked by the shared MediaUrlSchema in the shot,
    // layer, cast and overlay schemas (node-base.ts), not here.
  });
}

function addNodeInvariants(node: Node, ctx: z.RefinementCtx): void {
  if ((node.type === 'terminal') !== (node.interaction.type === 'terminal')) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'type'], message: 'Terminal interaction is only valid on a terminal node' });
  if (node.interaction.type === 'roll') {
    if (node.interaction.state === 'resolved' && !node.interaction.result) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'result'], message: 'Resolved roll needs a result' });
    if (node.interaction.state === 'ready' && node.interaction.result) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'result'], message: 'Ready roll cannot carry a result' });
  }
  castIssues(node.characters, ['characters'], ctx);
  addShotInvariants(node, ctx);
  // Bound speakers (speakers.bound@1) and feedback lines must name one of the node's speakers.
  const speakerIds = new Set(node.speakers.map((speaker) => speaker.id));
  const bound: [readonly (string | number)[], string | undefined][] = [
    [['task', 'speakerId'], node.task?.speakerId],
    [['question', 'speakerId'], node.type === 'check' ? node.question.speakerId : undefined],
    ...(node.feedback?.lines ?? []).map((line, index): [readonly (string | number)[], string] => [['feedback', 'lines', index, 'speakerId'], line.speakerId]),
  ];
  for (const [path, id] of bound) if (id !== undefined && !speakerIds.has(id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...path], message: `Unknown speaker: ${id}` });
  if (node.feedback) {
    // Feedback answers a try on this node; a check is judged by the Engine and returns a separate teaching scene.
    if (node.type === 'check') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['feedback'], message: 'Check nodes must not carry feedback' });
    if (node.feedback.outcome === 'correct' && node.interaction.type !== 'continue') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['feedback', 'outcome'], message: 'Correct feedback must leave only Next' });
    // Wrong feedback leaves the child an answer to try again; continue, terminal and roll offer none.
    if (node.feedback.outcome === 'wrong' && !ANSWERABLE.has(node.interaction.type)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['feedback', 'outcome'], message: 'Wrong feedback must leave the question answerable' });
  }
  if (node.interaction.type === 'choices' || node.interaction.type === 'hotspots') {
    const items = node.interaction.type === 'choices' ? node.interaction.options : node.interaction.spots;
    const ids = items.map((item) => item.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction'], message: 'Answer IDs must be unique' });
    if (node.interaction.local) {
      if (!ids.includes(node.interaction.local.correctId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local', 'correctId'], message: 'Correct ID must match an answer' });
      for (const [id, outcome] of Object.entries(node.interaction.local.outcomes ?? {})) {
        if (!ids.includes(id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local', 'outcomes', id], message: 'Outcome ID must match an answer' });
        if ('onCorrect' in outcome && id !== node.interaction.local.correctId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local', 'outcomes', id], message: 'Correct presentation must match the correct answer' });
        if ('onWrong' in outcome && id === node.interaction.local.correctId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local', 'outcomes', id], message: 'Wrong feedback cannot match the correct answer' });
      }
    }
    // Hotspot regions are checked by RegionSchema (regionInsidePicture in node-base.ts), the one rule for every tap region.
  }
  if (node.interaction.type === 'sequence') {
    const ids = node.interaction.items.map((item) => item.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'items'], message: 'Sequence item IDs must be unique' });
    const order = node.interaction.local?.order;
    if (order && (order.length !== ids.length || new Set(order).size !== ids.length || order.some((id) => !ids.includes(id)))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local', 'order'], message: 'Practice order must contain every sequence item exactly once' });
    }
  }
  if (node.interaction.type === 'inspect') {
    const ids = node.interaction.document.parts.map((part) => part.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'document', 'parts'], message: 'Inspect part IDs must be unique' });
    if ((node.interaction.minMarks ?? 1) > ids.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'minMarks'], message: 'Minimum marks exceeds the number of parts' });
    const flagged = node.interaction.local?.flagged;
    if (flagged && (new Set(flagged).size !== flagged.length || flagged.some((id) => !ids.includes(id)))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local', 'flagged'], message: 'Practice flags must identify unique document parts' });
    if (flagged && flagged.length < (node.interaction.minMarks ?? 1)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local', 'flagged'], message: 'Practice flags must meet the minimum marks' });
  }
  if (node.interaction.type === 'pattern') {
    const ids = node.interaction.steps.map((step) => step.id);
    if (new Set(ids).size !== ids.length || node.interaction.demo.some((id) => !ids.includes(id))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction'], message: 'Pattern IDs must identify visible pads' });
    if (node.interaction.local && (node.interaction.local.order.length !== node.interaction.demo.length || node.interaction.local.order.some((id) => !ids.includes(id)))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local'], message: 'Practice pattern must identify visible pads' });
  }
  if (node.interaction.type === 'keypad' && node.interaction.local && node.interaction.local.value.length > node.interaction.maxLength) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local'], message: 'Practice code exceeds keypad limit' });
  if (node.interaction.type === 'count') {
    const ids = node.interaction.targets.map((target) => target.id);
    if (new Set(ids).size !== ids.length || node.interaction.local && (new Set(node.interaction.local.found).size !== node.interaction.local.found.length || node.interaction.local.found.some((id) => !ids.includes(id)))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction'], message: 'Count IDs must identify unique visible targets' });
  }
  if (node.type !== 'check') return;
  if ('local' in node.interaction && node.interaction.local !== undefined) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'local'], message: 'Check nodes must not carry a local answer block' });
  if (node.interaction.type === 'hotspots' && node.interaction.spots.some((spot) => spot.reveal !== undefined)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'spots'], message: 'Check nodes must not carry reveal content' });
  if (node.attempt === 2 && node.scored) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scored'], message: 'A check at attempt 2 must not be scored' });
}
export const NodeSchema = NodeUnionSchema.superRefine(addNodeInvariants);
export const validateNode = NodeSchema;
export function createNodeValidator(enabled: InteractionType[]) {
  const allowed = new Set<InteractionType>(['continue', 'terminal', ...enabled]);
  return NodeSchema.superRefine((node, ctx) => {
    if (!allowed.has(node.interaction.type)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['interaction', 'type'], message: `Unsupported interaction: ${node.interaction.type}` });
  });
}
