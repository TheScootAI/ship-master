import type { Stratagem } from '../game/stratagems';

// Icons load by file name. Drop a file with the same name into src/icons to replace one.
const files = import.meta.glob<string>('../icons/*.svg', { eager: true, query: '?url', import: 'default' });

export const iconFor = (s: { icon: string }): string | undefined => files[`../icons/${s.icon}`];

export const initials = (s: Stratagem): string =>
  s.name.split(/[\s-]+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join('');
