import { useEffect, useRef, useState, type RefObject } from 'react';
import { onCaption, type Caption } from './voice';

const LEAST = 12.5; // pixels: the smallest that the words may get

/** On the desk the words get one screen, and no more: a long line is set smaller until it fits. Elsewhere the box grows with them. */
export function useFit(words: string | undefined): RefObject<HTMLParagraphElement | null> {
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = box.current, text = el?.querySelector<HTMLElement>('.words');
    if (!el || !text) return;
    const fit = () => {
      text.style.fontSize = '';
      const { paddingTop, paddingBottom } = getComputedStyle(el), room = el.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) + 1;
      for (let size = parseFloat(getComputedStyle(text).fontSize); text.offsetHeight > room && size > LEAST;) text.style.fontSize = `${size -= 0.5}px`;
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [words]);
  return box;
}

/** Who is talking, and what they say. Shown with the sound off too. On the bridge it is on the caller's screen, so the windows stay clear. */
export function Captions() {
  const [line, setLine] = useState<Caption | null>(null);
  useEffect(() => onCaption(setLine), []);
  const box = useFit(line ? `${line.n}` : undefined);
  if (!line) return null;
  return <p ref={box} key={line.n} className={`caption ${line.who}`}><span className="words"><b>{line.name}</b> {line.text}</span></p>;
}
