import { useEffect, useState } from 'react';
import { onCaption, type Caption } from './voice';

/** Who is talking, and what they say. Shown with the sound off too. */
export function Captions() {
  const [line, setLine] = useState<Caption | null>(null);
  useEffect(() => onCaption(setLine), []);
  if (!line) return null;
  return <p key={line.n} className={`caption ${line.who}`}><b>{line.name}</b> {line.text}</p>;
}
