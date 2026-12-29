// The crew on their own, close up: URL=http://localhost:4602/tests/people.html node tests/jet.mjs crew heads,looks,1.stroll 900. Not part of the game.
import * as T from 'three/webgpu';
import { Cabin } from '../src/scene/cabin';
import { reflections } from '../src/scene/contact';
import { Face, Person } from '../src/scene/crew';
import { complexion, headShape, LOOKS } from '../src/scene/people';

const SKINS = [0x8d5a3b, 0xc98f6b, 0x5b3a28, 0xe0ac86, 0xcf9674, 0xd29a7c, 0x7d4e33], HAIRS = [0x17120f, 0x4a2f1c, 0x120d0a, 0xa5592a, 0xb9b4a6, 0x9a9890, 0x8a857c];
const IRIS = [0x5a3a20, 0x59656a, 0x3a2614, 0x5b6844, 0x626b70, 0x5f5a48, 0x4a3018];
function head(i: number, near = true, tash = false): T.Mesh { const g = headShape(i, tash, near).clone(); g.deleteAttribute('skinIndex'); const m = new T.Mesh(g, complexion()); m.userData = { skin: new T.Color(SKINS[i]), hair: new T.Color(HAIRS[i]), iris: new T.Color(IRIS[i]), stubble: 0.5, gaze: new T.Vector2(), soot: 0 }; return m; }
/** `pose@who[v|c][s][z]` with a vest or a coat, sooty, or close up; +N or -N turns it, in tenths. Several of them with a + between. */
function someone(what: string): Person {
  const [pose, rest = '1'] = what.split('@'), who = +rest[0], p = new Person(who, rest.includes('v'), rest.includes('c')), f = new Face([0x17120f, 0x4a2f1c, 0x120d0a, 0xa5592a][who], who % 2 === 1, who), any = p as unknown as Record<string, (...n: number[]) => void>;
  p.head.add(f.group); f.set(0, 0); const [name, ...n] = pose.split(':'); any[name](...n.map(Number)); if (rest.includes('s')) p.soot(true); return p;
}

async function shoot(names: string[], w: number): Promise<string[]> {
  const canvas = document.createElement('canvas'), renderer = new T.WebGPURenderer({ canvas, antialias: true });
  document.body.replaceChildren(canvas);
  await renderer.init();
  renderer.setSize(w, w, false); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
  const out: string[] = [];
  for (const name of names) {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(20, 1, 0.05, 50);
    scene.background = new T.Color(0x6b7476); scene.environment = reflections(); scene.environmentIntensity = 0.7;
    const sun = new T.DirectionalLight(0xfff0dd, 3.2), rim = new T.DirectionalLight(0x9fc0ff, 1.2);
    sun.position.set(-2.4, 3.4, -3.4); rim.position.set(3, 2, 2.5); scene.add(sun, rim);
    const add = (o: T.Object3D, x: number, y: number, turn = 0) => { o.position.set(x, y, 0); o.rotation.y = turn; scene.add(o); return o; };
    let eye = [0, 0, -2.6], at = [0, 0, 0];
    if (name === 'heads') { for (let i = 0; i < 7; i++) add(head(i, true, i % 2 === 0), 0.42 - (i % 4) * 0.28, 0.16 - Math.floor(i / 4) * 0.36, i % 3 === 1 ? 0.5 : i % 3 === 2 ? -0.4 : 0); add(head(1, false), -0.42, -0.2); eye = [0, 0.05, -3.2]; }
    if (name === 'looks') LOOKS.forEach((_, i) => { const h = head(i === 4 ? 3 : 1, true, i % 2 === 1); h.morphTargetInfluences![i] = 1; add(h, 0.36 - (i % 3) * 0.32, 0.12 - Math.floor(i / 3) * 0.36, 0.2); });
    if (name.startsWith('face')) { add(head(+name[4], true, name[5] === 't'), 0, -0.09, 0.35); eye = [0, 0, -1.25]; }
    if (name.startsWith('side')) { add(head(+name[4], true, name[5] === 't'), 0, -0.09, 1.5); eye = [0, 0, -1.25]; }
    if (name.startsWith('back')) { add(head(+name[4], true, name[5] === 't'), 0, -0.09, 2.6); eye = [0, 0, -1.25]; }
    const crew = /^crew(\d*)_(.*)$/.exec(name);
    if (crew) { const list = crew[2].split('+'), turn = +(crew[1] || 0) / 10; list.forEach((w, i) => add(someone(w).body, ((list.length - 1) / 2 - i) * 0.95, 0, turn)); eye = [0, 1.1, -Math.max(6, 2.75 * list.length)]; at = [0, 0.95, 0]; const floor = new T.Mesh(new T.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x585c5e, roughness: 0.8 })); floor.receiveShadow = true; scene.add(floor); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); sun.shadow.normalBias = 0.02; }
    const frank = /^frank_(\w+?)_([\d.]+)(s?)$/.exec(name); // Frank in his seat: frank_tea_0.2, frank_song_1, frank_flight_0, and with an s when he is caught
    if (frank) {
      const c = new Cabin() as unknown as { scene: T.Scene; frank: { pose(p: object, t: number): void }; act(...a: unknown[]): { pose: object }; flight(...a: unknown[]): { pose: object } }, t = +frank[2], land = { phase: 'land', time: t, since: 0 };
      c.frank.pose((frank[1] === 'flight' ? c.flight(null, t) : frank[1] === 'land' ? c.flight(land, t) : c.act(frank[1], t, 0.5, !!frank[3])).pose, t + 0.5);
      camera.fov = 12; camera.updateProjectionMatrix(); camera.position.set(0, 0.66, 2.6); camera.lookAt(0, 0.69, 0); camera.updateMatrixWorld();
      await renderer.renderAsync(c.scene, camera); await new Promise((r) => setTimeout(r, 500)); await renderer.renderAsync(c.scene, camera); out.push(canvas.toDataURL('image/png')); continue;
    }
    const zoom = /^zoom(\d*)_([\d.]+)_(.*?)(?:\*([\d.]+))?$/.exec(name);
    if (zoom) { add(someone(zoom[3]).body, 0, 0, +(zoom[1] || 0) / 10); eye = [0, +zoom[2] + 0.1, -2.6 / +(zoom[4] || 1)]; at = [0, +zoom[2], 0]; }
    camera.position.set(eye[0], eye[1], eye[2]); camera.lookAt(at[0], at[1], at[2]); camera.updateMatrixWorld();
    await renderer.renderAsync(scene, camera); await new Promise((r) => setTimeout(r, 400)); await renderer.renderAsync(scene, camera);
    out.push(canvas.toDataURL('image/png'));
  }
  return out;
}
Object.assign(window, { shoot, ready: true });
