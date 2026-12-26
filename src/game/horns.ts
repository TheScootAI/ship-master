export interface Horn {
  /** When each note starts, how long it lasts (seconds), and its pitches (Hz). */
  notes: [at: number, seconds: number, ...pitches: number[]][];
  /** The pitch swoops up to the last note, and falls to this share of it at the end. */
  bend?: number;
  /** A rattle in the note, this many times a second. */
  growl?: number;
  /** The first note is this much quieter. */
  soft?: number;
}

/** The horns that Frank has fitted to the FRV. His remarks about them (`drophonk` in lines.ts) are in the same order. */
export const HORNS: Horn[] = [
  { notes: [[0, 0.09, 349], [0.13, 0.09, 349], [0.26, 0.09, 349], [0.39, 0.3, 466, 349], [0.78, 0.18, 587, 466], [1.04, 0.09, 349], [1.17, 0.09, 349], [1.3, 0.09, 349], [1.43, 0.3, 466, 349], [1.82, 0.6, 587, 466]] }, // six trumpets and an old folk tune
  { notes: [[0, 0.3, 175], [0.3, 1.2, 392]], bend: 0.5, growl: 34 }, // ah-OOO-gah
  { notes: [[0, 0.45, 311, 370, 415, 494, 622], [0.58, 1.5, 311, 370, 415, 494, 622]] }, // five chimes off a train
  { notes: [[0, 0.16, 294, 370], [0.2, 0.16, 294, 370], [0.4, 0.16, 294, 370], [0.6, 0.4, 370, 440], [1.04, 1, 440, 587, 740]] }, // a salute
  { notes: [[0, 0.17, 415, 523], [0.24, 0.17, 415, 523], [0.48, 1.4, 415, 523]] }, // one for a stadium
  { notes: [[0, 0.16, 1250], [0.9, 1.5, 139, 175, 208, 277, 349, 415]], soft: 0.12 }, // the old one goes beep. Then the new one
];

export const hornSeconds = (h: Horn): number => Math.max(...h.notes.map(([at, len]) => at + len));
/** Which note is sounding this long after the start, or -1. */
export const noteAt = (h: Horn, since: number): number => h.notes.findIndex(([at, len]) => since >= at && since < at + len);
