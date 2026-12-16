import { useState } from 'react';
import type { Interaction } from '../schema/interactions';
import styles from './Player.module.css';

type Pattern = Extract<Interaction, { type: 'pattern' }>;
type Props = { steps: Pattern['steps']; demo: Pattern['demo']; disabled: boolean; onEdit: () => void; onDone: (stepIds: string[]) => void };

export function PatternView({ steps, demo, disabled, onEdit, onDone }: Props) {
  const [entered, setEntered] = useState<string[]>([]);
  const [announcement, setAnnouncement] = useState('Watch the labelled pattern, then repeat it.');
  const label = (id: string) => steps.find((step) => step.id === id)?.label ?? id;
  const add = (id: string) => {
    if (disabled || entered.length >= demo.length) return;
    onEdit();
    const next = [...entered, id];
    setEntered(next);
    setAnnouncement(`${label(id)} added at position ${next.length}.`);
  };
  const undo = () => {
    if (disabled || entered.length === 0) return;
    onEdit();
    setAnnouncement(`${label(entered.at(-1)!)} removed.`);
    setEntered(entered.slice(0, -1));
  };
  return <section className={styles.pattern} aria-label="Repeat the pattern">
    <h2>Watch the pattern</h2>
    <ol aria-label="Pattern to repeat">{demo.map((id, index) => <li key={`${index}:${id}`}>{label(id)}</li>)}</ol>
    <h3>Your pattern</h3>
    <ol aria-label="Your pattern">{entered.map((id, index) => <li key={`${index}:${id}`}>{label(id)}</li>)}</ol>
    <div className={styles.patternPads} role="group" aria-label="Pattern pads">
      {steps.map((step) => <button key={step.id} type="button" disabled={disabled || entered.length >= demo.length} onClick={() => add(step.id)}>{step.label}</button>)}
    </div>
    <p role="status" aria-live="polite">{announcement}</p>
    <div className={styles.actions}>
      <button type="button" disabled={disabled || entered.length === 0} onClick={undo}>Undo</button>
      <button type="button" disabled={disabled || entered.length !== demo.length} onClick={() => onDone([...entered])}>Done</button>
    </div>
  </section>;
}
