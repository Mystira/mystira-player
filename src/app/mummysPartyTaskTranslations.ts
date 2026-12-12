import taskCopy from './mummysPartyTaskTranslations.json';

export type DemoTaskLanguage = 'af' | 'de' | 'es-MX' | 'fr' | 'zu';
export type DemoTaskTranslations = Partial<Record<DemoTaskLanguage, string>>;

type TaskCopy = { en: string; translations: DemoTaskTranslations };
const tasks = taskCopy as Record<string, TaskCopy>;

/** Provisional demo text only. Exact English copy and scene ID must match; no audio is bound here. */
export function mummysPartyTaskTranslation(sceneId: string, exactTaskText: string): DemoTaskTranslations | undefined {
  const task = tasks[sceneId];
  return task?.en === exactTaskText ? task.translations : undefined;
}
