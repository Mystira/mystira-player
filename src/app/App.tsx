import { useEffect, useMemo, useState } from 'react';
import { Player } from '../player/Player';
import type { Engine, Profile, StartSessionRequest, Step } from '../engine/types';
import { loadLocalDemo } from './localDemo';
import styles from './App.module.css';
import type { LanguagePairLookup } from './mummysPartyLanguageStudy';
import { mummysPartyTaskTranslation } from './mummysPartyTaskTranslations';
import { mummysPartyIdleReminder } from './mummysPartyIdleReminders';
import { semanticOnlyDemoObjects } from './mummysPartyDemoHitRects';

const textChoiceScenes = new Set(['zoe_s2_05']);
const afrikaansPlateChoiceScenes = new Set(['q1_where', 'q1_find']);

export function App() {
  const search = new URLSearchParams(window.location.search);
  const requestedStory = search.get('story');
  const mummyParty = requestedStory === 'mummys-party' || (!requestedStory && import.meta.env.VITE_DEFAULT_STORY === 'mummys-party');
  const locale = mummyParty && search.get('lang') === 'af' ? 'af' : 'en';
  const requestedSecond = search.get('second');
  const secondLanguage = requestedSecond === null ? undefined : requestedSecond === 'en' || requestedSecond === 'af' || requestedSecond === 'de' ? requestedSecond : 'none';
  const afrikaans = locale === 'af';
  const [demo, setDemo] = useState<{ engine: Engine; activityId: string; isDemoMode?: boolean; fullLesson?: boolean; languagePair?: LanguagePairLookup; sceneForProfile?: (sceneId: string, profileId: string) => string | undefined; piecesForProfile?: (profileId: string) => { id: string; title: string; startSceneId: string }[]; assessment?: { engine: Engine; activityId: string; profiles: Profile[]; sequenceProfiles: Profile[]; inspectProfiles: Profile[]; entries: { practice?: string; assessment?: string; followUp?: string; sequence?: string; inspect?: string } } }>();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileId, setProfileId] = useState<string>();
  const [entryPoint, setEntryPoint] = useState('lesson');
  const [notesEnabled, setNotesEnabled] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string>();
  const [sessionKey, setSessionKey] = useState(0);
  const [startNodeId, setStartNodeId] = useState<string>();
  const [currentStep, setCurrentStep] = useState<Step>();
  const [completedPieces, setCompletedPieces] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    loadLocalDemo(mummyParty ? 'mummys-party' : 'pumpkin-gate', locale).then(async (loaded) => {
      const available = await loaded.engine.listProfiles?.() ?? [];
      if (!active) return;
      setDemo(loaded);
      setProfiles(available);
      setProfileId(available[0]?.profileId);
    }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load the preview.'); });
    return () => { active = false; };
  }, [mummyParty, locale]);

  const assessmentMode = entryPoint !== 'lesson' && demo?.assessment;
  const activeEngine = assessmentMode ? demo.assessment!.engine : demo?.engine;
  const visibleProfiles = assessmentMode ? entryPoint === 'sequence' ? demo.assessment!.sequenceProfiles : entryPoint === 'inspect' ? demo.assessment!.inspectProfiles : demo.assessment!.profiles : profiles;
  const startRequest: StartSessionRequest | undefined = useMemo(() => demo ? {
    activityId: assessmentMode ? demo.assessment!.activityId : demo.activityId,
    players: profileId ? [{ type: 'Profile', profileId }] : [],
    ...(assessmentMode ? { startNodeId: entryPoint === 'practice' ? demo.assessment!.entries.practice : entryPoint === 'sequence' ? demo.assessment!.entries.sequence : entryPoint === 'inspect' ? demo.assessment!.entries.inspect : entryPoint === 'assessment' ? demo.assessment!.entries.assessment : demo.assessment!.entries.followUp }
      : startNodeId ? { startNodeId } : {}),
  } : undefined, [demo, profileId, entryPoint, startNodeId, assessmentMode]);
  const pieceChoices = entryPoint === 'lesson' && profileId ? demo?.piecesForProfile?.(profileId) ?? [] : [];
  const chooseProfile = (target: string) => {
    const sceneId = currentStep && currentStep.node.type !== 'result' ? currentStep.node.id : startNodeId;
    const mapped = !assessmentMode && sceneId ? demo?.sceneForProfile?.(sceneId, target) : undefined;
    setStartNodeId(mapped);
    setProfileId(target);
    setCompletedPieces([]);
    setCurrentStep(undefined);
    if (!assessmentMode && !mapped && demo?.piecesForProfile?.(target)?.length) setStarted(false);
    setSessionKey((key) => key + 1);
  };
  const chooseEntryPoint = (next: string) => {
    const available = next === 'lesson' ? profiles : next === 'sequence' ? demo?.assessment?.sequenceProfiles ?? [] : next === 'inspect' ? demo?.assessment?.inspectProfiles ?? [] : demo?.assessment?.profiles ?? [];
    setStartNodeId(undefined);
    setEntryPoint(next);
    setProfileId(available.some((profile) => profile.profileId === profileId) ? profileId : available[0]?.profileId);
    setCompletedPieces([]);
    setCurrentStep(undefined);
    setStarted(false);
    setSessionKey((key) => key + 1);
  };

  return <main className={styles.shell} lang={locale}>
    {demo?.isDemoMode && <aside className={styles.controls} aria-label="Demo controls">
      {mummyParty && <label>{afrikaans ? 'Taal' : 'Language'} <select name="language" aria-label={afrikaans ? 'Taal' : 'Language'} value={locale} onChange={(event) => { const url = new URL(window.location.href); url.searchParams.set('lang', event.target.value); window.location.assign(url.toString()); }}><option value="en">English</option><option value="af">Afrikaans</option></select></label>}
      {mummyParty ? <fieldset className={styles.profileChoices}><legend>{afrikaans ? 'Kies ’n kind' : 'Choose a child'}</legend>{visibleProfiles.map((profile) => <button key={profile.profileId} type="button" aria-pressed={profileId === profile.profileId} onClick={() => chooseProfile(profile.profileId)}>{profile.displayName}</button>)}</fieldset>
        : <label>{afrikaans ? 'Kind' : 'Child'} <select name="child" value={profileId ?? ''} onChange={(event) => chooseProfile(event.target.value)}>{visibleProfiles.map((profile) => <option key={profile.profileId} value={profile.profileId}>{profile.displayName}</option>)}</select></label>}
      {mummyParty ? <fieldset className={styles.journeyChoices}><legend>{afrikaans ? 'Kies waar jy wil begin' : 'Choose where to begin'}</legend>
        <button type="button" aria-pressed={entryPoint === 'lesson'} onClick={() => chooseEntryPoint('lesson')}>1 · {afrikaans ? 'Les' : 'Lesson'}</button>
        {!afrikaans && <><button type="button" aria-pressed={entryPoint === 'assessment'} disabled={!demo.assessment?.entries.assessment} onClick={() => chooseEntryPoint('assessment')}>2 · Assessment</button>
          <button type="button" aria-pressed={entryPoint === 'follow-up'} disabled={!demo.assessment?.entries.followUp} onClick={() => chooseEntryPoint('follow-up')}>3 · Follow-up</button>
          <span className={styles.journeyDivider}>Try an interaction:</span>
          <button type="button" aria-pressed={entryPoint === 'practice'} disabled={!demo.assessment?.entries.practice} onClick={() => chooseEntryPoint('practice')}>Choice practice</button>
          <button type="button" aria-pressed={entryPoint === 'sequence'} disabled={!demo.assessment?.entries.sequence} onClick={() => chooseEntryPoint('sequence')}>Sequence</button>
          <button type="button" aria-pressed={entryPoint === 'inspect'} disabled={!demo.assessment?.entries.inspect} onClick={() => chooseEntryPoint('inspect')}>Inspect</button></>}
      </fieldset> : <label>{afrikaans ? 'Beginpunt' : 'Entry point'} <select name="entry-point" value={entryPoint} onChange={(event) => chooseEntryPoint(event.target.value)}><option value="lesson">{afrikaans ? 'Les' : 'Lesson'}</option>{!afrikaans && <><option value="practice" disabled={!demo.assessment?.entries.practice}>Choice practice · Spec 2</option><option value="sequence" disabled={!demo.assessment?.entries.sequence}>Sequence · Spec 3</option><option value="inspect" disabled={!demo.assessment?.entries.inspect}>Inspect · Spec 4</option><option value="assessment" disabled={!demo.assessment?.entries.assessment}>Assessment · Spec 2</option><option value="follow-up" disabled={!demo.assessment?.entries.followUp}>Follow-up assessment · Spec 2</option></>}</select></label>}
      {!afrikaans && <label><input type="checkbox" name="grown-up-notes" checked={notesEnabled} onChange={(event) => setNotesEnabled(event.target.checked)} /> Grown-up notes</label>}
      {pieceChoices.length > 0 && <fieldset><legend>{afrikaans ? 'Kies ’n lesdeel' : 'Choose a lesson piece'}</legend>{pieceChoices.map((piece) => <span key={piece.id}><button type="button" aria-pressed={startNodeId === piece.startSceneId} onClick={() => { setStartNodeId(piece.startSceneId); setCurrentStep(undefined); setStarted(true); setSessionKey((key) => key + 1); }}>{piece.title}</button>{completedPieces.includes(piece.id) && <small>{afrikaans ? ' Voltooi' : ' Complete'}</small>}</span>)}</fieldset>}
      {pieceChoices.length > 0 && completedPieces.length === pieceChoices.length && <p role="status">{afrikaans ? 'Les voltooi' : 'Lesson complete'}</p>}
    </aside>}
    {!started ? <section className={styles.welcome}>
      <p className={styles.kicker}>Mystira Player</p>
      <h1>{mummyParty ? afrikaans ? 'Die Mummie se Partytjie' : 'The Mummy’s Party' : 'The Pumpkin Gate'}</h1>
      <p>{mummyParty ? afrikaans ? 'Soek brandgevare en maak die partytjie veilig.' : 'Spot fire hazards, make a plan, and get out safely.' : demo?.fullLesson ? 'Learn five ways to check what is true.' : 'A welcoming path through the Manor.'}</p>
      {afrikaans && <p>Hierdie voorskou dek die eerste les. Die openingsvideo se klank is nog Engels; die Afrikaanse onderskrif wys hieronder.</p>}
      <button type="button" disabled={!demo || (pieceChoices.length > 0 && !startNodeId && !mummyParty)} onClick={() => setStarted(true)}>{afrikaans ? 'Begin die les' : entryPoint === 'assessment' && assessmentMode ? 'Start assessment' : demo?.fullLesson ? 'Start lesson' : 'Start preview'}</button>
      {error && <p role="alert">{error}</p>}
    </section> : demo && activeEngine && startRequest && <Player key={sessionKey} engine={activeEngine} startRequest={startRequest} locale={locale} languagePair={demo.languagePair} taskTranslation={mummyParty ? mummysPartyTaskTranslation : undefined} idleHint={mummyParty ? mummysPartyIdleReminder : undefined} secondLanguage={secondLanguage} notesEnabled={notesEnabled} isDemoMode={demo.isDemoMode} initialGesture slotGuide={mummyParty} immersive={mummyParty} hotspotAsChoices={mummyParty ? (sceneId) => textChoiceScenes.has(sceneId) || (afrikaans && afrikaansPlateChoiceScenes.has(sceneId)) : undefined} hotspotAsChoiceIds={mummyParty ? (sceneId) => semanticOnlyDemoObjects[sceneId] ?? [] : undefined} onStep={(step) => { setCurrentStep(step); if (entryPoint === 'lesson' && step.node.id === 'story-end' && startNodeId) { const piece = pieceChoices.find((item) => item.startSceneId === startNodeId); if (piece) setCompletedPieces((done) => done.includes(piece.id) ? done : [...done, piece.id]); } }} />}
  </main>;
}
