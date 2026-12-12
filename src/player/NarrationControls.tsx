import type { NarrationStatus } from '../voice/narrationMachine';

type Props = {
  status: NarrationStatus;
  afrikaans: boolean;
  onPause: () => void;
  onResume: () => void;
  /** Tries a blocked clip again. Called only when the Play control is activated. */
  onPlay: () => void;
};

/** Pause while a recorded clip plays, Resume while it is paused, Play when the browser blocked it, nothing otherwise. */
export function NarrationControls({ status, afrikaans, onPause, onResume, onPlay }: Props) {
  if (status === 'blocked') return <button type="button" onClick={onPlay}>{afrikaans ? 'Speel' : 'Play'}</button>;
  if (status !== 'playing' && status !== 'paused') return null;
  const playing = status === 'playing';
  // One button whose label changes, so keyboard focus stays on it between Pause and Resume.
  return <button type="button" onClick={playing ? onPause : onResume}>{playing ? afrikaans ? 'Pouseer' : 'Pause' : afrikaans ? 'Gaan voort' : 'Resume'}</button>;
}
