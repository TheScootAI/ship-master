import { createRoot } from 'react-dom/client';
import './style.css';
import { App } from './ui/App';
import { watchTouches } from './ui/touches';

// No pinch zoom, text selection or long-press menus while playing.
for (const e of ['gesturestart', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(e, (ev) => { if (!(ev.target instanceof HTMLTextAreaElement)) ev.preventDefault(); });
watchTouches();

createRoot(document.getElementById('root')!).render(<App />);
