import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './LanguageExplorer.module.css';
import type { AgeGroupId } from '../engine/types';
import { timingFitsClip } from './ReadalongText';
import { WordTools } from './WordTools';
import { releaseMedia } from '../voice/releaseMedia';

type Locale = 'en' | 'af';
/** A language that can be shown next to the story's own language. */
export type CompareLanguage = 'en' | 'af' | 'de';
export type SecondLanguage = 'none' | CompareLanguage;
type TimedWords = { text: string; startMs: number; endMs: number; start?: number; end?: number }[];
export type LanguagePair = {
  sceneId: string;
  lineIndex: number;
  en: { text: string; audioUrl: string; words?: TimedWords };
  af: { text: string; audioUrl: string; words?: TimedWords };
  /** Optional German. Without audioUrl it is spoken by the browser's German voice. */
  de?: { text: string; audioUrl?: string; words?: TimedWords };
  links: { id?: string; en: string; af: string; enSpan?: { start: number; end: number }; afSpan?: { start: number; end: number } }[];
  soundSpelling?: Array<{
    id: string;
    word: string;
    ageGroups: AgeGroupId[];
    sound?: { groups: Array<{ text: string; clipUrl: string }>; blendClipUrl: string; wordClipUrl: string };
    spell?: Array<{ letter: string; clipUrl: string }>;
  }>;
};
type Props = {
  pair: LanguagePair;
  locale: Locale;
  /** The language shown next to the story language. Defaults to the other of English and Afrikaans. */
  second?: CompareLanguage;
  ageGroupId?: AgeGroupId;
  muted: boolean;
  onExplore: () => void;
  registerStop?: (stop: (() => void) | undefined) => void;
};

const order: CompareLanguage[] = ['en', 'af', 'de'];
const namesIn: Record<Locale, Record<CompareLanguage, string>> = {
  en: { en: 'English', af: 'Afrikaans', de: 'German' },
  af: { en: 'Engels', af: 'Afrikaans', de: 'Duits' },
};
const ownName: Record<CompareLanguage, string> = { en: 'English', af: 'Afrikaans', de: 'Deutsch' };
const replayLabel: Record<CompareLanguage, string> = { en: 'Replay English', af: 'Hoor Afrikaans weer', de: 'Deutsch noch einmal hören' };
const replayText: Record<CompareLanguage, string> = { en: 'Replay', af: 'Hoor weer', de: 'Noch einmal' };
const langTag: Record<CompareLanguage, string> = { en: 'en', af: 'af-ZA', de: 'de-DE' };
const speechAvailable = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
const voicePrefix: Record<CompareLanguage, string> = { en: 'en', af: 'af', de: 'de' };

/** Whether the device has a speech voice for this language. The API alone is not enough: Chrome or Firefox with only English voices would read German silently or in English. */
function readHasVoice(language: CompareLanguage): boolean {
  if (!speechAvailable()) return false;
  if (typeof speechSynthesis.getVoices !== 'function') return true; // cannot tell; keep the control usable
  return speechSynthesis.getVoices().some((voice) => voice.lang.toLowerCase().replace('_', '-').startsWith(voicePrefix[language]));
}

/** Chrome returns no voices until `voiceschanged`, so the answer is re-read when the list arrives. */
function useHasVoice(language: CompareLanguage | undefined): boolean {
  const [hasVoice, setHasVoice] = useState(() => language !== undefined && readHasVoice(language));
  useEffect(() => {
    if (!language) { setHasVoice(false); return; }
    const update = () => setHasVoice(readHasVoice(language));
    update();
    if (!speechAvailable() || typeof speechSynthesis.addEventListener !== 'function') return;
    speechSynthesis.addEventListener('voiceschanged', update);
    return () => speechSynthesis.removeEventListener('voiceschanged', update);
  }, [language]);
  return hasVoice;
}

/** Languages the explorer can show for this pair, in display order. */
export function comparedLanguages(pair: LanguagePair, locale: Locale, second: SecondLanguage): CompareLanguage[] | undefined {
  if (second === 'none' || second === locale || !pair[second]) return undefined;
  return order.filter((language) => language === locale || language === second);
}

function highlighted(text: string, phrase: string | undefined, range: { start: number; end: number } | undefined, activeWord: { index: number; start?: number; end?: number } | undefined) {
  const phraseStart = range?.start ?? (phrase ? text.toLowerCase().indexOf(phrase.toLowerCase()) : -1);
  const phraseEnd = range?.end ?? (phraseStart < 0 ? -1 : phraseStart + phrase!.length);
  let cursor = 0;
  const parts = [...text.matchAll(/\S+/gu)].map((match, index) => {
    const start = match.index;
    const end = start + match[0].length;
    const prefix = text.slice(cursor, start);
    cursor = end;
    const matched = phraseStart >= 0 && start < phraseEnd && end > phraseStart;
    const reading = activeWord && (activeWord.start !== undefined && activeWord.end !== undefined
      ? start < activeWord.end && end > activeWord.start : activeWord.index === index);
    return <span key={start}>{prefix}<span className={`${matched ? styles.matched : ''} ${reading ? styles.reading : ''}`}>{match[0]}</span></span>;
  });
  return <>{parts}{text.slice(cursor)}</>;
}

export function LanguageExplorer({ pair, locale, second, ageGroupId, muted, onExplore, registerStop }: Props) {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState<CompareLanguage>();
  const [elapsedMs, setElapsedMs] = useState(0);
  const [durationMs, setDurationMs] = useState<number>();
  const [selectedLink, setSelectedLink] = useState<number>();
  const audio = useRef<HTMLAudioElement | undefined>(undefined);
  const speaking = useRef<SpeechSynthesisUtterance | undefined>(undefined);
  const toolsStop = useRef<(() => void) | undefined>(undefined);
  const registerToolsStop = useCallback((stop: (() => void) | undefined) => { toolsStop.current = stop; }, []);
  const languages = comparedLanguages(pair, locale, second ?? (locale === 'af' ? 'en' : 'af'));
  // Only a language without a recorded clip depends on the device voice.
  const spokenLanguage = languages?.find((language) => !pair[language]?.audioUrl);
  const spokenHasVoice = useHasVoice(spokenLanguage);

  /** Stops this panel's own replay; word tools are stopped separately so they can start cleanly. */
  const stopComparison = useCallback(() => {
    // Releases the clip's source too, so a stopped replay stops downloading.
    releaseMedia(audio.current);
    audio.current = undefined;
    if (speaking.current) { speaking.current = undefined; if (speechAvailable()) speechSynthesis.cancel(); }
    setPlaying(undefined);
    setElapsedMs(0);
    setDurationMs(undefined);
  }, []);
  const stopReplay = useCallback(() => { stopComparison(); toolsStop.current?.(); }, [stopComparison]);

  useEffect(() => {
    registerStop?.(stopReplay);
    return () => { registerStop?.(undefined); stopReplay(); };
  }, [registerStop, stopReplay]);

  useEffect(() => { if (muted) stopReplay(); }, [muted, stopReplay]);

  useEffect(() => {
    stopReplay();
    setSelectedLink(undefined);
    setOpen(false);
  }, [pair, second, stopReplay]);

  function replay(language: CompareLanguage) {
    onExplore();
    stopReplay();
    const entry = pair[language];
    if (muted || !entry) return;
    if (!entry.audioUrl) {
      if (!speechAvailable() || !readHasVoice(language)) return;
      const utterance = new SpeechSynthesisUtterance(entry.text);
      utterance.lang = langTag[language];
      const done = () => { if (speaking.current === utterance) { speaking.current = undefined; setPlaying(undefined); } };
      utterance.onend = done;
      utterance.onerror = done;
      speaking.current = utterance;
      setPlaying(language);
      speechSynthesis.speak(utterance);
      return;
    }
    const sound = new Audio(entry.audioUrl);
    audio.current = sound;
    const measure = () => { if (audio.current === sound && Number.isFinite(sound.duration) && sound.duration > 0) setDurationMs(sound.duration * 1000); };
    sound.onloadedmetadata = measure;
    sound.onended = () => { if (audio.current === sound) setPlaying(undefined); };
    sound.onerror = () => { if (audio.current === sound) setPlaying(undefined); };
    sound.ontimeupdate = () => { if (audio.current === sound) { measure(); setElapsedMs(sound.currentTime * 1000); } };
    setPlaying(language);
    void sound.play().catch(() => { if (audio.current === sound) setPlaying(undefined); });
  }

  if (!languages) return null;
  const [firstLanguage, secondLanguage] = languages as [CompareLanguage, CompareLanguage];
  const names = namesIn[locale];
  const showsLinks = languages.includes('en') && languages.includes('af') && pair.links.length > 0;
  // Afrikaans word tools belong to an English-Afrikaans comparison only; never beside German (requirement 9.6).
  const showsWordTools = languages.includes('af') && !languages.includes('de') && !!pair.soundSpelling?.length;
  const selected = showsLinks && selectedLink !== undefined ? pair.links[selectedLink] : undefined;
  const activeWord = (language: CompareLanguage) => {
    if (playing !== language) return undefined;
    const words = pair[language]?.words;
    if (!timingFitsClip(words, durationMs)) return undefined;
    const index = words!.findIndex((word) => elapsedMs >= word.startMs && elapsedMs <= word.endMs);
    return index < 0 ? undefined : { index, ...words![index] };
  };
  return <section className={styles.explorer} aria-label={locale === 'af' ? 'Vergelyk tale' : 'Compare languages'}>
    <button type="button" aria-expanded={open} onClick={() => { if (!open) onExplore(); setOpen((value) => !value); if (open) stopReplay(); }}>
      {locale === 'af' ? `Vergelyk ${names[firstLanguage]} en ${names[secondLanguage]}` : `Compare ${names[firstLanguage]} and ${names[secondLanguage]}`}
    </button>
    {open && <div className={styles.content}>
      <p className={styles.hint}>{locale === 'af' ? 'Luister na dieselfde gedagte in albei tale.' : 'Hear the same idea in both languages.'}</p>
      <div className={styles.sentences}>
        {languages.map((language) => {
          const entry = pair[language]!;
          const voiced = !!entry.audioUrl || (language === spokenLanguage && spokenHasVoice);
          const canPlay = !muted && voiced;
          return <div className={styles.sentence} key={language} lang={langTag[language]}>
            <div className={styles.sentenceHead}><strong>{ownName[language]}</strong><button type="button" aria-label={replayLabel[language]} aria-pressed={playing === language} disabled={!canPlay} onClick={() => replay(language)}>{playing === language ? '◼' : '▶'} {replayText[language]}</button></div>
            <p>{highlighted(entry.text, language === 'de' ? undefined : selected?.[language], language === 'en' ? selected?.enSpan : language === 'af' ? selected?.afSpan : undefined, activeWord(language))}</p>
            {!voiced && <p className={styles.hint} lang={locale === 'af' ? 'af-ZA' : 'en'}>{locale === 'af' ? `Geen ${names[language]} stem op hierdie toestel nie.` : `No ${names[language]} voice on this device.`}</p>}
          </div>;
        })}
      </div>
      {showsLinks && <div className={styles.links}>
        <p>{locale === 'af' ? 'Tik ’n idee om te sien hoe dit vertaal.' : 'Tap an idea to see how it translates.'}</p>
        <div className={styles.linkList}>{pair.links.map((link, index) => <button type="button" key={link.id ?? `${link.en}:${link.af}`} aria-pressed={selectedLink === index} onClick={() => setSelectedLink((current) => current === index ? undefined : index)}>
          <span lang="en">{link.en}</span><span className={styles.srOnly}>{locale === 'af' ? ' beteken ' : ' means '}</span><span aria-hidden="true">↔</span><span lang="af-ZA">{link.af}</span>
        </button>)}</div>
      </div>}
      {showsWordTools && <WordTools items={pair.soundSpelling!} locale={locale} ageGroupId={ageGroupId} muted={muted} onStart={() => { onExplore(); stopComparison(); setSelectedLink(undefined); }} registerStop={registerToolsStop} />}
    </div>}
  </section>;
}
