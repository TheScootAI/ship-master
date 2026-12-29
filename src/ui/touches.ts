/**
 * Phones sometimes never say that a finger was lifted: after a swipe from the edge, a notification, or a tap that came while the page was busy.
 * A game that still waits for that finger then takes no other. So whatever is left over once the glass is empty, or the page is left, is called off here.
 */
export function watchTouches(): void {
  const down = new Map<number, EventTarget>();
  const callOff = (id: number) => {
    const at = down.get(id);
    down.delete(id);
    at?.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: id, pointerType: 'touch' }));
  };
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && e.target) down.set(e.pointerId, e.target); }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => { down.delete((e as PointerEvent).pointerId); }, true);
  // The last finger is up. What belongs to it has been told by now, or never will be.
  const empty = (e: TouchEvent) => { if (!e.touches.length) { const left = [...down.keys()]; setTimeout(() => left.forEach(callOff), 0); } };
  addEventListener('touchend', empty, true);
  addEventListener('touchcancel', empty, true);
  // The only finger on the glass is the newest one. Any other is long gone.
  addEventListener('touchstart', (e) => { if (e.touches.length === 1) [...down.keys()].slice(0, -1).forEach(callOff); }, true);
  const leave = () => [...down.keys()].forEach(callOff);
  addEventListener('blur', leave);
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
}

/** Follows this finger wherever it goes, also outside the element. One that is already gone is called off above. */
export function follow(el: Element, id: number): void { try { el.setPointerCapture(id); } catch { /* it is gone */ } }
