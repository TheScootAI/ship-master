/**
 * Phones sometimes never say that a finger was lifted: after a swipe from the edge, a notification, or a tap that came while the page was busy.
 * A game that still waits for that finger then takes no other. So whatever is left over once the glass is empty, or the page is left, is called off here.
 */
export function watchTouches(): void {
  const down = new Map<number, EventTarget>();
  const tell = (type: 'pointerup' | 'pointercancel', id: number, spot?: { clientX: number; clientY: number }) => {
    const at = down.get(id);
    down.delete(id);
    at?.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', clientX: spot?.clientX, clientY: spot?.clientY }));
  };
  const callOff = (id: number) => tell('pointercancel', id);
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && e.target) down.set(e.pointerId, e.target); }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => { down.delete((e as PointerEvent).pointerId); }, true);
  // The last finger is up. What belongs to it has been told by now, or never will be.
  const empty = (e: TouchEvent) => {
    if (e.touches.length) return;
    const left = [...down.keys()], [spot] = e.changedTouches, lifted = e.type === 'touchend' && left.length === 1; // it did come up, so a tap is still a tap
    setTimeout(() => left.forEach((id) => (lifted ? tell('pointerup', id, spot) : callOff(id))), 0);
  };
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
