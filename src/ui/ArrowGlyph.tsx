import type { Arrow } from '../game/stratagems';

const TURN: Record<Arrow, number> = { up: 0, right: 90, down: 180, left: 270 };

/** Drawn, not typed, so it looks the same in every phone's font. */
export function ArrowGlyph({ dir }: { dir: Arrow }) {
  return (
    <svg className="glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path transform={`rotate(${TURN[dir]} 12 12)`} d="M12 2.5 21.5 12.5h-5.7V21H8.2v-8.500H2.500z" fill="currentColor" />
    </svg>
  );
}
