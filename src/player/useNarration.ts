import { useEffect, useState, useSyncExternalStore } from 'react';
import { NarrationPlayer, type NarrationPlayerOptions } from '../voice/NarrationPlayer';

/**
 * One `NarrationPlayer` for the calling component, stopped on unmount. Re-renders only when the snapshot changes.
 * `options` are read on the first render only.
 */
export function useNarration(options?: NarrationPlayerOptions) {
  const [player] = useState(() => new NarrationPlayer(options));
  const narration = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  useEffect(() => () => player.stop(), [player]);
  return { narration, playLine: player.playLine, pause: player.pause, pauseNarration: player.pauseNarration, resume: player.resume, retry: player.retry, seek: player.seek, stop: player.stop, subscribe: player.subscribe, getSnapshot: player.getSnapshot };
}
