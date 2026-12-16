import type { Interaction } from '../schema/interactions';

type ChoiceLocal = NonNullable<Extract<Interaction, { type: 'choices' }>['local']>;
type HotspotLocal = NonNullable<Extract<Interaction, { type: 'hotspots' }>['local']>;
type SequenceLocal = NonNullable<Extract<Interaction, { type: 'sequence' }>['local']>;
type InspectLocal = NonNullable<Extract<Interaction, { type: 'inspect' }>['local']>;
type PatternLocal = NonNullable<Extract<Interaction, { type: 'pattern' }>['local']>;
type KeypadLocal = NonNullable<Extract<Interaction, { type: 'keypad' }>['local']>;
type CountLocal = NonNullable<Extract<Interaction, { type: 'count' }>['local']>;

export function practiceFeedback(local: ChoiceLocal | HotspotLocal | SequenceLocal | InspectLocal | PatternLocal | KeypadLocal | CountLocal, selectedId: string, wrongTries: number) {
  const keyed = 'outcomes' in local ? local.outcomes?.[selectedId] : undefined;
  const message = keyed && 'onWrong' in keyed ? keyed.onWrong
    : local.feedback?.onWrong?.[wrongTries - 1] ?? local.feedback?.hint ?? { text: 'Not yet. Try again.' };
  return { message, revealTarget: wrongTries >= (local.feedback?.revealAfter ?? 3) };
}
