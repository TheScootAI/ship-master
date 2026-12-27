export interface Horn {
  /** Its recording: src/horns/<file>.mp3 */
  file: string;
  /** When each blast in the recording starts, and how long it lasts (seconds). The lamps blink along. */
  notes: [at: number, seconds: number][];
  /** The first blast is only a squeak. */
  soft?: boolean;
  /** It runs out of air. */
  broken?: boolean;
}

/** The horns that Frank has fitted to the FRV. His remarks about them (`drophonk` in lines.ts) are in the same order. */
export const HORNS: Horn[] = [
  { file: '0', notes: [[0, 0.1], [0.13, 0.1], [0.26, 0.1], [0.39, 0.34], [0.78, 0.2], [1.04, 0.1], [1.17, 0.1], [1.3, 0.1], [1.43, 0.34], [1.82, 0.75]] }, // six trumpets and an old folk tune
  { file: '1', notes: [[0, 0.8], [1.14, 0.9]] }, // ah-OOO-gah, twice
  { file: '2', notes: [[0, 0.42], [0.58, 1.8]] }, // off a train
  { file: '3', notes: [[0, 0.15], [0.19, 0.15], [0.38, 0.15], [0.57, 0.4], [1.02, 1.05]] }, // a salute
  { file: '4', notes: [[0, 0.17], [0.25, 0.17], [0.5, 1.3]] }, // a big air horn
  { file: '5', notes: [[0, 0.23], [0.95, 1.8]], soft: true }, // the old one goes meep. Then a cruise ship
];
/** What is left of it after the FRV was dropped from too high. */
export const SAD_HORN: Horn = { file: 'sad', notes: [[0, 0.16], [0.26, 1.9]], broken: true };

export const hornSeconds = (h: Horn): number => Math.max(...h.notes.map(([at, len]) => at + len));
/** Which blast is sounding this long after the start, or -1. */
export const noteAt = (h: Horn, since: number): number => h.notes.findIndex(([at, len]) => since >= at && since < at + len);
