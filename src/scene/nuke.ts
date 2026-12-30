import * as T from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { HaulRun } from '../game/haul';
import type { LoadRun } from '../game/load';
import type { Point } from '../game/parts';
import { block, finish, plate, rect, stencil, turned, type Kit } from './gear';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const up = (steps: [number, number][], sides = 40) => turned(steps, 0, 0, sides).rotateZ(Math.PI / 2); // through [height, radius] steps, from the bottom to the top
const at = (...list: [number, number][]): Point[] => list.map(([x, y]) => ({ x, y }));
const mirror = (o: Point[]) => o.map((p) => ({ x: -p.x, y: p.y })).reverse();
const R = 0.8, W = 512, H = 232;

const PURPLE = finish(0x59547a, { rough: 0.34, metal: 0.72, worn: 0.35, bare: 0xa7a3c4 }), BRASS = finish(0xd09a22, { rough: 0.36, metal: 0.5, worn: 0.4, bare: 0xfbe6ae }), BAND = finish(0x1d1a26, { rough: 0.55, metal: 0.4, worn: 0.35 });

/** The mood of the bomb: what it has on its screen, and the color of its lamp. */
interface Mood { shock: number; armed: boolean; /** Somebody has been nice to it. */ calmed?: boolean; count: number; beeped: number }

/**
 * The B-100, after the pictures on the Helldivers Wiki: a can the color of a bruise in a brass frame, with a lantern on
 * top and a screen that says how long you have. This one says how it feels about you first.
 */
export class Nuke {
  readonly group = new T.Group();
  private canvas = document.createElement('canvas');
  private map: T.CanvasTexture;
  private said = '';
  private lamp = new T.Color(1, 1, 1); private marks = new T.Color(1, 1, 1);
  private halo: T.Mesh | null = null;
  /** 0 takes the glow away, for when somebody stands close to it. */
  near = 1;

  /** `glow` is a picture of a glow, for where it is seen from far away. */
  constructor(k: Kit, glow?: T.Texture) {
    const { group, canvas } = this, add = (m: T.Material, ...parts: T.BufferGeometry[]) => { const o = new T.Mesh(mergeGeometries(parts)!, m); o.castShadow = o.receiveShadow = true; group.add(o); return o; };
    // The can, in one piece: a foot, the drum with two grooves, a shoulder in steps, and the neck of the lantern.
    add(PURPLE, up([[-1.42, 0], [-1.42, 0.62], [-1.34, 0.72], [-1.22, 0.74], [-1.2, R], [-0.42, R], [-0.4, R - 0.03], [-0.36, R - 0.03], [-0.34, R], [0.72, R], [0.76, R + 0.035], [0.84, R + 0.035], [0.88, R - 0.01], [1.0, 0.6], [1.02, 0.54], [1.09, 0.5], [1.18, 0.35], [1.2, 0]]));
    add(BAND, up([[0.42, R - 0.02], [0.43, R + 0.03], [0.67, R + 0.03], [0.68, R - 0.02]]), up([[-0.98, R - 0.02], [-0.97, R + 0.03], [-0.73, R + 0.03], [-0.72, R - 0.02]]), plate(rect(0, -0.24, 0.92, 1.02, 0.12), 0.22, -0.55, 0.03),
      plate(at([-1.12, -1.06], [-0.94, -1.2], [-0.74, -1.2], [-0.74, -0.52], [-0.94, -0.36], [-1.12, -0.5]), 0.62, 0.02, 0.03), block(-1.1, -0.8, 0.18, 0.05, 0.3, 0.3, 0.015)); // the odd box low on one side
    // Two brass brackets hold it. Each reaches around the front at the top and at the bottom.
    const arm = at([-1.0, -1.12], [-0.86, -1.27], [-0.26, -1.27], [-0.26, -1.17], [-0.42, -1.1], [-0.52, -0.98], [-0.52, -0.72], [-0.74, -0.58], [-0.74, -0.46], [-0.7, -0.42], [-0.7, -0.02], [-0.74, 0.02], [-0.74, 0.16], [-0.52, 0.3], [-0.52, 0.62], [-0.42, 0.74], [-0.26, 0.8], [-0.26, 0.9], [-0.86, 0.9], [-1.0, 0.75], [-1.0, 0.36], [-0.92, 0.28], [-0.92, -0.58], [-1.0, -0.66]);
    const lip = at([-0.95, 0.42], [-0.86, 0.42], [-0.86, 0.72], [-0.8, 0.79], [-0.5, 0.79], [-0.5, 0.85], [-0.83, 0.85], [-0.95, 0.72]), sill = lip.map((p) => ({ x: p.x, y: -0.37 - p.y })).reverse(); // a dark groove along the outside of each corner
    add(k.black, ...[lip, sill].flatMap((o) => [plate(o, 0.02, 0.692, 0), plate(mirror(o), 0.02, 0.692, 0)]));
    add(BAND, up([[1.44, 0.28], [1.45, 0.335], [1.5, 0.345], [1.505, 0.3], [1.55, 0.3], [1.555, 0.335], [1.6, 0.34], [1.605, 0.3], [1.65, 0.3], [1.66, 0], ]));
    add(BRASS, plate(arm, 0.17, 0.6, 0.035), plate(mirror(arm), 0.17, 0.6, 0.035), ...[-1, 1].flatMap((s) => [block(s * 0.92, 0.66, 0.05, 0.13, 0.3, 1.05, 0.03), block(s * 0.92, -1.02, 0.05, 0.13, 0.3, 1.05, 0.03)]),
      up([[1.5, 0.3], [1.505, 0.325], [1.545, 0.325], [1.55, 0.3]]), up([[1.6, 0.3], [1.605, 0.32], [1.64, 0.3], [1.66, 0.2], [1.665, 0]]), up([[1.12, 0.36], [1.13, 0.41], [1.19, 0.41], [1.2, 0.3]])); // and the cap of the lantern
    add(k.steel, ...[0.58, -0.14, -0.86].flatMap((y) => [block(1.03, y, 0.12, 0.13, 0.3, 0.3, 0.03), block(1.06, y, 0.3, 0.09, 0.2, 0.1, 0.02), turned([[-0.18, 0], [-0.18, 0.045], [0.18, 0.045], [0.18, 0]], 0, 0, 12).rotateZ(Math.PI / 2).translate(1.05, y, -0.08)]),
      ...[-1, 1].flatMap((s) => [0.8, -1.17].map((y) => turned([[0, 0], [0, 0.045], [0.03, 0.045], [0.036, 0]], 0, 0, 10).rotateY(-Math.PI / 2).translate(s * 0.68, y - 0.05 * Math.sign(y), 0.68))));
    add(k.black, ...[-0.05, -0.3].map((y) => block(0, y, R - 0.005, 0.07, 0.14, 0.04, 0.012).rotateY(-0.72)));
    // The lantern: eight white windows between their bars.
    const lamp = new T.MeshBasicNodeMaterial(); lamp.colorNode = uniform(this.lamp); // a plain color from outside, like the edges of the cut-outs in the bay: the same shader
    const panes = add(lamp, up([[1.2, 0], [1.2, 0.27], [1.45, 0.27], [1.45, 0]], 24)); panes.castShadow = false;
    add(BAND, ...Array.from({ length: 8 }, (_, i) => block(0, 1.32, 0.275, 0.045, 0.27, 0.035, 0.008).rotateY((i * Math.PI) / 4 + 0.39)));
    // Small orange arrows on both bands. They light up when it does.
    const arrow = new T.MeshBasicNodeMaterial(); arrow.colorNode = uniform(this.marks);
    add(arrow, ...[0.55, -0.85].flatMap((y) => [-0.52, 0.62].map((a) => new T.CircleGeometry(0.075, 3).toNonIndexed().rotateZ(Math.PI).translate(0, y, R + 0.034).rotateY(a)))).castShadow = false;
    // The screen, in a frame with cut corners.
    const frame = rect(0, 0, 0.47, 0.265, 0.09), hole = rect(0, 0, 0.375, 0.175, 0.05), y = 0.09, lean = (o: T.Object3D) => { o.position.set(0, y, R + 0.015); };
    lean(add(BRASS, plate(frame, 0.13, 0, 0.035, [hole.slice().reverse()]))); lean(add(k.black, plate(rect(0, 0, 0.43, 0.22, 0.05), 0.05, -0.02, 0)));
    canvas.width = W; canvas.height = H;
    this.map = new T.CanvasTexture(canvas); this.map.colorSpace = T.SRGBColorSpace; this.map.anisotropy = 4;
    const face = new T.Mesh(new T.PlaneGeometry(0.76, 0.76 * (H / W)), new T.MeshBasicMaterial({ map: this.map, color: new T.Color(1.7, 1.7, 1.7) })); lean(face); face.position.z += 0.012; group.add(face);
    const warn = stencil('NOT FOR CHILDREN UNDER 12', 0.74, 0.075, '#e9d9a8'); warn.position.set(0, -0.3, R + 0.004); group.add(warn);
    if (glow) { this.halo = new T.Mesh(new T.PlaneGeometry(3.4, 3.4), new T.MeshBasicMaterial({ map: glow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); this.halo.position.set(0, 1.34, 0.4); this.halo.renderOrder = 5; group.add(this.halo); }
    this.paint('OK', '#8fe3b0');
  }

  private paint(text: string, ink: string, signs = false): void {
    const key = text + ink + signs;
    if (key === this.said) return;
    this.said = key;
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${text.length > 3 ? 168 : 206}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    g.fillText(text, W / 2, H * 0.54, signs ? 270 : W - 50);
    if (signs) for (const x of [66, W - 66]) { g.lineWidth = 11; g.lineJoin = 'round'; g.strokeStyle = ink; g.beginPath(); g.moveTo(x, 74); g.lineTo(x + 46, 158); g.lineTo(x - 46, 158); g.closePath(); g.stroke(); g.fillRect(x - 5, 100, 10, 30); g.fillRect(x - 5, 137, 10, 10); }
    g.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
    this.map.needsUpdate = true;
  }

  /** Two eyes and a mouth. */
  private smile(ink: string): void {
    if (this.said === 'smile') return;
    this.paint(' ', ink); this.said = 'smile';
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = g.strokeStyle = ink; g.lineWidth = 20; g.lineCap = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 78, 78, 17, 26, 0, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.ellipse(W / 2, 112, 122, 70, 0, 0.16 * Math.PI, 0.84 * Math.PI); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
    this.map.needsUpdate = true;
  }

  /** `front` turns its glow to whoever looks. */
  show({ shock, armed, calmed, count, beeped }: Mood, t: number, still: boolean, camera?: T.Camera): void {
    if (armed) {
      const on = Math.exp(-Math.max(0, beeped) * 5), zero = count <= 0;
      this.paint(count > 3 || Number.isInteger(count) ? String(Math.ceil(count)) : count.toFixed(1), '#ff5a3c', count > 3 || Number.isInteger(count));
      this.light(zero ? 1.6 : still ? 0.8 : 0.2 + 1.1 * on, 1.6, 0.1, 0.04, zero ? 2 : 0.5 + 1.5 * on);
    } else {
      if (calmed) this.smile('#8fe3b0'); else this.paint(shock < 0.2 ? 'OK' : shock < 0.55 ? 'HEY' : 'STOP', shock < 0.2 ? '#8fe3b0' : shock < 0.55 ? '#ffd057' : '#ff8a3c');
      const nervous = still ? 0 : Math.max(0, shock - 0.2) * 0.5 * Math.sin(t * (9 + shock * 26));
      this.light(0.72 + nervous, 1, 1 - 0.45 * shock, 0.95 - 0.8 * shock, 0.35 + shock * 0.6);
    }
    if (camera && this.halo) { this.halo.quaternion.copy(this.group.getWorldQuaternion(new T.Quaternion()).invert()).multiply(camera.quaternion); }
  }
  private light(k: number, r: number, g: number, b: number, marks: number): void {
    this.lamp.setRGB(r * k * 2.6, g * k * 2.6, b * k * 2.6); this.marks.setRGB(1.5 * marks, 0.42 * marks, 0.06 * marks);
    (this.halo?.material as T.MeshBasicMaterial | undefined)?.color.setRGB(r * k * 0.5 * this.near, g * k * 0.5 * this.near, b * k * 0.5 * this.near);
  }
  /** What to show on the way to the pod. */
  follow(run: HaulRun, still: boolean, camera?: T.Camera): void { this.show({ shock: run.shock, armed: run.armed, calmed: run.calmed, count: run.count, beeped: run.beeped }, run.time, still, camera); }
  /** And in it. */
  lie(run: LoadRun, still: boolean): void { const b = run.bomb; this.show({ shock: 0, armed: !!b?.armed, calmed: b?.calmed, count: b?.count ?? 10, beeped: b?.beeped ?? 9 }, run.time, still); }
}
