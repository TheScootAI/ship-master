/**
 * Once a frame: the bar and the seconds at the top of a mini-game's screen. Without a time limit there
 * is nothing to count, so both go. `hurry` is how many seconds before the end they turn red.
 */
export function showClock(root: HTMLElement, bar: HTMLElement, clock: HTMLElement, left: number, seconds: number, hurry = 0): void {
  const timed = seconds < Infinity;
  root.classList.toggle('untimed', !timed);
  root.classList.toggle('hurry', left < hurry);
  if (!timed) return;
  bar.style.transform = `scaleX(${left / seconds})`;
  clock.textContent = left.toFixed(1);
}
