import { useState } from 'react';
import styles from './Player.module.css';

type Props = { maxLength: number; reference?: string; disabled: boolean; onEdit: () => void; onDone: (value: string) => void };

export function KeypadView({ maxLength, reference, disabled, onEdit, onDone }: Props) {
  const [value, setValue] = useState('');
  const add = (digit: string) => {
    if (disabled || value.length >= maxLength) return;
    onEdit();
    setValue(value + digit);
  };
  const backspace = () => { if (disabled) return; onEdit(); setValue(value.slice(0, -1)); };
  const clear = () => { if (disabled) return; onEdit(); setValue(''); };
  return <section className={styles.keypad} aria-label="Story keypad">
    <h2>{reference || 'Enter the story code'}</h2>
    <p className={styles.answerPanelText} aria-label={`${value.length} of ${maxLength} digits entered`}>{'●'.repeat(value.length)}{'○'.repeat(maxLength - value.length)}</p>
    <div className={styles.keypadDigits} role="group" aria-label="Digits">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((digit) => <button key={digit} type="button" disabled={disabled || value.length >= maxLength} onClick={() => add(digit)}>{digit}</button>)}
    </div>
    <div className={styles.actions}>
      <button type="button" disabled={disabled || value.length === 0} onClick={backspace}>Backspace</button>
      <button type="button" disabled={disabled || value.length === 0} onClick={clear}>Clear</button>
      <button type="button" disabled={disabled || value.length === 0} onClick={() => onDone(value)}>Done</button>
    </div>
    <p className={styles.answerPanelText}>No real call is made from this story keypad.</p>
  </section>;
}
