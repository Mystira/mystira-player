/**
 * Stops a Player-owned media element and releases its source so the download stops (Player audio spec, requirements 9.2
 * and 9.3). Handlers are cleared first, so the release itself reports nothing. Never starts playback.
 */
export function releaseMedia(element: HTMLMediaElement | undefined | null): void {
  if (!element) return;
  element.onended = null;
  element.onerror = null;
  element.pause();
  element.removeAttribute('src');
  element.load();
}
