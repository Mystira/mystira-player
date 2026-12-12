import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './LanguageExplorer.module.css';
import type { AgeGroupId } from '../engine/types';
import type { LanguagePair } from './LanguageExplorer';
import { releaseMedia } from '../voice/releaseMedia';

export type SoundSpellingItem = NonNullable<LanguagePair['soundSpelling']>[number];
type Exercise = { id: string; kind: 'sound' | 'spell'; step: number };
type Props = {
  items: SoundSpellingItem[];
  locale: 'en' | 'af';
  ageGroupId?: AgeGroupId;
  muted: boolean;
  /** Called before any clip plays, so the host can stop narration and other replays. */
  onStart: () => void;
  registerStop?: (stop: (() => void) | undefined) => void;
};

/** Optional Afrikaans "Sound it out" and "Spell" controls. They play clips only; they never answer or advance. */
export function WordTools({ items, locale, ageGroupId, muted, onStart, registerStop }: Props) {
  const [exercise, setExercise] = useState<Exercise>();
  const [unavailable, setUnavailable] = useState<string>();
  const audio = useRef<HTMLAudioElement | undefined>(undefined);
  const visible = ageGroupId ? items.filter((item) => item.ageGroups.includes(ageGroupId)) : [];

  const stop = useCallback(() => {
    // Releases the clip's source too, so a stopped exercise stops downloading.
    releaseMedia(audio.current);
    audio.current = undefined;
    setExercise(undefined);
  }, []);

  useEffect(() => {
    registerStop?.(stop);
    return () => { registerStop?.(undefined); stop(); };
  }, [registerStop, stop]);
  useEffect(() => { if (muted) { stop(); setUnavailable(undefined); } }, [muted, stop]);
  useEffect(() => { stop(); setUnavailable(undefined); }, [items, stop]);
  useEffect(() => {
    if (exercise && !items.some((item) => item.id === exercise.id && ageGroupId && item.ageGroups.includes(ageGroupId))) stop();
  }, [ageGroupId, exercise, items, stop]);

  function play(item: SoundSpellingItem, kind: Exercise['kind']) {
    onStart();
    stop();
    setUnavailable(undefined);
    if (muted) return;
    const clips = kind === 'sound' && item.sound
      ? [...item.sound.groups.map((group) => group.clipUrl), item.sound.blendClipUrl, item.sound.wordClipUrl]
      : item.spell?.map((letter) => letter.clipUrl) ?? [];
    const fail = (sound: HTMLAudioElement) => { if (audio.current === sound) { stop(); setUnavailable(item.id); } };
    const playPart = (index: number) => {
      if (index >= clips.length) { setExercise(undefined); return; }
      const sound = new Audio(clips[index]);
      audio.current = sound;
      setExercise({ id: item.id, kind, step: index });
      sound.onended = () => { if (audio.current === sound) playPart(index + 1); };
      sound.onerror = () => fail(sound);
      void sound.play().catch(() => fail(sound));
    };
    playPart(0);
  }

  if (!visible.length) return null;
  return <div className={styles.soundSpelling}>
    {visible.map((item) => <div key={item.id} className={styles.wordTools}>
      <strong lang="af-ZA">{item.word}</strong>
      {item.sound && <button type="button" disabled={muted} aria-pressed={exercise?.id === item.id && exercise.kind === 'sound'} onClick={() => play(item, 'sound')}>{locale === 'af' ? 'Klink dit uit' : 'Sound it out'}</button>}
      {item.spell && <button type="button" disabled={muted} aria-pressed={exercise?.id === item.id && exercise.kind === 'spell'} onClick={() => play(item, 'spell')}>{locale === 'af' ? 'Spel' : 'Spell'}</button>}
      {/* One status region per word, always present, so a screen reader announces changes reliably. */}
      <span role="status">{exercise?.id === item.id ? exercise.kind === 'sound'
        ? exercise.step < (item.sound?.groups.length ?? 0) ? `${item.sound?.groups[exercise.step]?.text} · ${item.sound?.groups.map((group) => group.text).join(' · ')}`
          : exercise.step === item.sound?.groups.length ? (locale === 'af' ? 'Saamgevoeg' : 'Blend') : (locale === 'af' ? 'Hele woord' : 'Whole word')
        : `Letter ${item.spell?.[exercise.step]?.letter}`
        : unavailable === item.id ? (locale === 'af' ? 'Hierdie klank is nie nou beskikbaar nie.' : 'This sound is not available right now.') : ''}</span>
    </div>)}
  </div>;
}
