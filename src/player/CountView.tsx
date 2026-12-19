import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Interaction } from '../schema/interactions';
import type { PlacedHotspot } from './hotspotLayout';
import styles from './Player.module.css';

type Count = Extract<Interaction, { type: 'count' }>;
type Props = { targets: Count['targets']; stage: RefObject<HTMLDivElement | null>; pictureArea?: CSSProperties; placements?: PlacedHotspot[]; disabled: boolean; onEdit: () => void; onDone: (targetIds: string[]) => void };

export function CountView({ targets, stage, pictureArea, placements, disabled, onEdit, onDone }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [stageElement, setStageElement] = useState<HTMLDivElement | null>(null);
  useEffect(() => { setStageElement(stage.current); }, [stage]);
  const toggle = (id: string) => {
    if (disabled) return;
    onEdit();
    setSelected(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  };
  return <>
    {stageElement && pictureArea && placements && createPortal(<div className={styles.tapLayer} style={pictureArea}>{placements.map((placed) => { const target = targets.find((item) => item.id === placed.id)!; return <button key={target.id} type="button" className={styles.countSpot} style={{ left: `${placed.left * 100}%`, top: `${placed.top * 100}%`, width: `${placed.width * 100}%`, height: `${placed.height * 100}%`, ...(target.region.shape === 'circle' ? { borderRadius: '50%' } : {}) }} aria-label={`On picture: ${target.label}`} aria-pressed={selected.includes(target.id)} disabled={disabled} onClick={() => toggle(target.id)} />; })}</div>, stageElement)}
    <section className={styles.count} aria-label="Count picture items">
    <p className={styles.answerPanelText} role="status" aria-live="polite">{selected.length} selected</p>
    <div className={styles.countTargets} role="group" aria-label="Picture item list, keyboard alternative">
      {targets.map((target) => <button key={target.id} type="button" aria-pressed={selected.includes(target.id)} disabled={disabled} onClick={() => toggle(target.id)}>{target.label}</button>)}
    </div>
    <div className={styles.actions}>
      <button type="button" disabled={disabled} onClick={() => onDone(targets.filter((target) => selected.includes(target.id)).map((target) => target.id))}>Done</button>
    </div>
    </section>
  </>;
}
