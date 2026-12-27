/* The nudge to put the game on the Home Screen, where it runs without the browser's bars. Like early.js
   it is plain JavaScript that the build pastes into the page, right behind it. An iPhone only lets you
   do this by hand and has moved the buttons twice, so the steps depend on the browser. Android may
   offer its own question, and then a tap on the nudge asks it. */
(() => {
  const nudge = document.getElementById('ftl-home'), sheet = document.getElementById('home-steps');
  const ua = navigator.userAgent, pad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), apple = pad || /iPhone|iPod/.test(ua);
  const there = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  if (there || window.top !== window || !(apple || /Android/.test(ua))) return;

  const icon = (d, kind = '') => `<svg class="${kind}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const LINES = icon('M4 7.5h16M4 12h16M4 16.5h10'), SHARE = icon('M12 15V3.5M8 7l4-4 4 4M8.5 10H6v11h12V10h-2.5'), MORE = icon('M6 9.5l6 6 6-6'), ADD = icon('M4 4h16v16H4zM12 8v8M8 12h8'), CHECK = icon('M5 12.5l4.5 4.5L19 7.5');
  const DOTS = icon('M5 12h.01M12 12h.01M19 12h.01', 'dots'), UPRIGHT = icon('M12 5v.01M12 12v.01M12 19v.01', 'dots'), TABS = icon('M4 8h12v12H4zM8 8V4h12v12h-4');
  /** Safari's bar at the bottom, with the button to look for lit up. */
  const bar = (left, right) => `<span class="safari ${right === DOTS ? 'right' : 'left'}" aria-hidden="true"><i>${left}</i><b>${location.hostname}</b><i>${right}</i></span>`;
  const share = [SHARE, 'Tap Share'], more = [MORE, 'Tap View More', 'See Add to Home Screen already? Skip this.'], add = [ADD, 'Tap Add to Home Screen, then Add', 'Leave Open as Web App on.'];
  const skip = 'Is there a Share button in the bar? Go to step 2.';
  const safari = Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 27);

  function steps() {
    if (!apple) return [[UPRIGHT, 'Open your browser’s menu', 'In Chrome it is the three dots at the top right.'], [ADD, 'Tap Add to Home screen', 'It may be called Install app.']];
    if (!/Safari\//.test(ua) || /FBA[NV]|Instagram|GSA\//.test(ua)) return [[SHARE, 'Open this page in Safari', 'This app cannot add it for you.'], [LINES, 'Tap the lines beside the address, then Share'], more, add];
    if (/CriOS/.test(ua)) return [[SHARE, 'Tap Share at the end of the address bar'], more, add];
    if (/FxiOS|EdgiOS|OPiOS|OPT\//.test(ua)) return [[LINES, 'Open the browser’s menu and tap Share'], more, add];
    if (pad) return [[SHARE, 'Tap Share at the top, beside the address', 'No Share button? It is in the menu beside the address.'], more, add];
    if (safari < 26) return [[SHARE, 'Tap Share in the bar below'], [ADD, 'Scroll down and tap Add to Home Screen'], [CHECK, 'Tap Add at the top']];
    return [safari > 26 ? [LINES, 'Tap the lines left of the address', skip, bar(LINES, TABS)] : [DOTS, 'Tap the dots right of the address', skip, bar(LINES, DOTS)], share, more, add];
  }

  let ask = null; // Android's own question, if it has one
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; });
  addEventListener('appinstalled', () => { nudge.hidden = true; show(false); });

  function show(open) {
    sheet.hidden = !open;
    if (open) sheet.querySelector('button').focus({ preventScroll: true }); else nudge.focus({ preventScroll: true });
  }
  nudge.hidden = false;
  nudge.addEventListener('click', () => {
    if (ask) { ask.prompt(); ask = null; return; }
    let slips = 0;
    try { slips = JSON.parse(localStorage.getItem('ship-master'))?.slips ?? 0; } catch { /* private mode */ }
    sheet.querySelector('ol').innerHTML = steps().map(([picture, what, note, drawing]) => `<li><i>${picture}</i><span><b>${what}</b>${note ? `<small>${note}</small>` : ''}${drawing ?? ''}</span></li>`).join('');
    sheet.querySelector('.kept').hidden = !(apple && slips > 0);
    show(true);
  });
  sheet.querySelector('button').addEventListener('click', () => show(false));
  sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(false); });
})();
