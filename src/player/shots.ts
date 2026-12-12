import type { Node } from '../schema/node';
import type { StepShot } from '../schema/node-base';

/**
 * UI-local state for a staged node's current shot (not content, so no Zod schema). The index only rises within a visit.
 * `cause` says why it last moved: `land` is the child arriving on a shot, `cut` is a real cut within a visit.
 */
export type ShotState = { key: string; version: string; index: number; armed: boolean; cause: 'cut' | 'land'; consumedLine?: number };

export type ShotInput = {
  shots: readonly StepShot[] | undefined;
  sessionId: string;
  nodeId: string;
  version: string;
  /** True only when the Host selected feedback on the node (`node.feedback`). Local feedback never counts. */
  hasFeedback: boolean;
  lineIndex: number;
};

/**
 * One line-driven step: the next shot becomes current only when its `fromLine` has been reached, and never more than
 * one shot per call. A shot is never skipped: if the lines ran ahead (the child was held on a shot without `fromLine`),
 * each later shot still shows in order, one per line change or "Next picture" press (requirement 4.1).
 */
export function advanceByLine(shots: readonly StepShot[], from: number, lineIndex: number): number {
  if (from >= shots.length - 1) return from;
  const next = shots[from + 1]!.fromLine;
  return next !== undefined && next <= lineIndex ? from + 1 : from;
}

/**
 * Works out the current shot state. Pure; returns the same reference when nothing changes. Rules, in order:
 * 1 no shots: undefined. 2 new visit (first visit, Back, Resume): first shot, or last when the node carries Host
 * feedback. 3 same node, new version: last shot. 4 Host feedback: last shot. 5 armed: follow the line, unless a Next picture press already consumed this line (consumedLine).
 */
export function reconcileShots(prev: ShotState | undefined, input: ShotInput): ShotState | undefined {
  const { shots, sessionId, nodeId, version, hasFeedback, lineIndex } = input;
  if (!shots) return undefined;
  const last = shots.length - 1;
  // JSON-encoded so that no id text can make two different visits collide (a ':' join could).
  const key = JSON.stringify([sessionId, nodeId]);
  if (!prev || prev.key !== key) return { key, version, index: hasFeedback ? last : 0, armed: false, cause: 'land' };
  if (prev.version !== version) return { key, version, index: last, armed: false, cause: 'land' };
  if (hasFeedback) return prev.index === last ? prev : { ...prev, index: last, cause: 'land' };
  if (prev.armed && prev.consumedLine !== lineIndex) {
    const index = advanceByLine(shots, prev.index, lineIndex);
    // The line is used up by this cut, so a further pending shot waits for the next line change or a Next picture press.
    return index === prev.index ? prev : { ...prev, index, cause: 'cut', consumedLine: lineIndex };
  }
  return prev;
}

export type ResolvedShot = {
  id: string;
  imageUrl: string;
  alt: string;
  layers: NonNullable<Node['media']['layers']>;
  characters: Node['characters'];
  overlays: Node['overlays'];
};

/** A field the shot omits comes from the node, never from the previous shot. An explicit `[]` means none. */
export function resolveShot(node: Pick<Node, 'media' | 'characters' | 'overlays'>, shot: StepShot): ResolvedShot {
  return {
    id: shot.id, imageUrl: shot.imageUrl, alt: shot.alt,
    layers: shot.layers ?? node.media.layers ?? [],
    characters: shot.characters ?? node.characters,
    overlays: shot.overlays ?? node.overlays,
  };
}

/** True while a hotspot node's last picture has not loaded: the labelled list stands in and no tap layer is drawn. */
export function holdsHotspots(input: { staged: ResolvedShot | undefined; interactionType: string | undefined; pictureReplaced: boolean; plateSrc: string | undefined }): boolean {
  return !!input.staged && input.interactionType === 'hotspots' && !input.pictureReplaced && input.plateSrc !== input.staged.imageUrl;
}
