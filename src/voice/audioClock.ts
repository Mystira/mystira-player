/**
 * Calls `onFrame` once per animation frame until the returned stop function runs.
 * The caller reads `audio.currentTime` inside `onFrame`; nothing here keeps its own time.
 * Without `requestAnimationFrame` it does nothing, and the caller relies on `timeupdate`.
 */
export function startAudioClock(onFrame: () => void): () => void {
  if (typeof requestAnimationFrame !== "function") return () => {};
  let active = true;
  let handle = 0;
  const frame = () => {
    if (!active) return;
    onFrame();
    handle = requestAnimationFrame(frame);
  };
  handle = requestAnimationFrame(frame);
  return () => {
    active = false;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
  };
}
