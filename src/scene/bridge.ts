import * as T from 'three/webgpu';
import { screenUV, texture } from 'three/tsl';
import { Rng } from '../game/rng';
import type { Beam } from '../game/stratagems';
import { Person } from './crew';
import { paintBanner, paintBeam, paintCabinet, paintDisplay, paintGlow, paintStripes } from './displays';
import { still as frozen } from './eaglebay';
import { stencil } from './gear';
import { Pods, type PodMark } from './pods';
import { LOOKS, PlanetPainter, horizonAt } from './planet';

export interface BeamMark { id: number; /** Yellow is where they wait for Frank. */ beam: Beam | 'yellow'; x: number; active: boolean }
export interface ViewRect { x: number; y: number; w: number; h: number }

const BEAM_COLOR = { red: 0xff5a34, blue: 0x62bcff, yellow: 0xffd23e };
const SKY = { w: 72, h: 36, y: 2.6, z: -46 };
/** How many times taller the planet's picture is on the way out of the window. */
const DEEP = 2;
const WINDOW_Z = -12;
/** Which crew screen shows the mini-games: the middle station's left one. */
const MONITOR = 4;
const ZOOM_SECONDS = 0.95;
/** The hangar is behind you, with the Eagle's bay and the lift: you turn around in your seat and go back to the door that opens onto it. */
export const TURN_SECONDS = 1.9;
const DOOR = { z: 9, half: 2.35, top: 4.35 }, EYE = 2.05;
/** Where you end up, at the edge of the bay. Stage lays the bay out from here. */
export const LEDGE = { y: EYE, z: DOOR.z - 0.12 };
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The bridge as you see it from your seat: the crew pit below, the big
 * windows beyond it, the planet and its beams outside. Your own console is
 * the page itself, drawn over the bottom of this.
 */
export class BridgeScene {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(50, 1, 0.04, 100);
  private planet = new PlanetPainter();
  /** The same planet, painted much further down. Only for the flight to the windows, where the usual picture would end in mid-air. */
  private deep: { painter: PlanetPainter; map: T.CanvasTexture; mesh: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial> } | null = null;
  private outside!: T.Mesh;
  private sky: T.CanvasTexture;
  private beams = new Map<number, { group: T.Group; mats: T.Material[]; mark: BeamMark; born: number }>();
  private glow = new T.CanvasTexture(paintGlow());
  private beamTex = new T.CanvasTexture(paintBeam());
  private crew: { body: T.Object3D; head: T.Object3D; phase: number }[] = [];
  private monitor!: { mat: T.MeshBasicMaterial; face: T.Mesh; idle: T.Texture; halo: T.MeshBasicMaterial };
  private near = 0; // 0 in your seat, 1 with the monitor filling the view
  private behind = false; // on the way to the bay behind you, not to the monitor
  private leaves: T.Object3D[] = [];
  private portal!: T.Mesh;
  private spill = new T.PointLight(0xffe2a8, 0, 11, 1.2);
  private screens: { mat: T.MeshBasicMaterial; phase: number }[] = [];
  private pods = new Pods(this.glow);
  private alarm = new T.PointLight(0xff3a1c, 0, 14, 1.4);
  private hatch = new T.PointLight(0xffa25a, 0, 16, 1.3);
  private work = new T.PointLight(0xffd94a, 0, 9, 1.6);
  private dusk = new T.DirectionalLight(0x7fd0c6, 1.5);
  private haze = new T.MeshBasicMaterial({ map: this.glow, color: 0x2f7a74, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  private view: ViewRect = { x: 0, y: 0, w: 1, h: 1 };
  private size = { w: 1, h: 1 };
  private time = 0;
  private lastSky = -1;
  private jolt = 0;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };

  /** What you see of the bay through its door. Stage draws it, as large as the page. */
  readonly beyond = new T.RenderTarget(16, 16, { type: T.HalfFloatType, samples: 4 });

  constructor() {
    this.scene.background = new T.Color(0x020304);
    this.scene.fog = new T.Fog(0x071214, 7, 30);
    this.sky = new T.CanvasTexture(this.planet.canvas);
    this.sky.colorSpace = T.SRGBColorSpace;
    this.build();
  }

  resize(w: number, h: number, view: ViewRect): void {
    this.size = { w, h };
    this.view = view;
  }

  get zoomedIn(): boolean { return this.near === 1; }
  get zooming(): boolean { return this.near > 0 && this.near < 1; }

  /** The planet outside, by its biome. */
  biome: string | null = null;
  /** How far you have flown down the bridge and out toward the planet, 0 to 1, while the squad drops. */
  rush = 0;

  /** Whether the way there or back leads through the door behind you. */
  get turned(): boolean { return this.behind; }

  /** Moves toward the crew monitor, which shows `feed`, or with `behind` to the Eagle's bay, or back to your seat. */
  zoom(inside: boolean, dt: number, still: boolean, feed: T.Texture, behind = false): void {
    if (inside && this.near === 0) this.behind = behind;
    this.near = still ? +inside : Math.max(0, Math.min(1, this.near + ((inside ? 1 : -1) * dt) / (this.behind ? TURN_SECONDS : ZOOM_SECONDS)));
    if (!inside && this.near === 0) this.behind = false;
    const { mat, idle } = this.monitor, map = this.near > 0 && !this.behind ? feed : idle;
    if (mat.map !== map) mat.map = map;
  }

  lookToward(x: number, y: number): void { this.look.tx = x; this.look.ty = y; }

  setBeams(marks: BeamMark[]): void {
    for (const [id, b] of this.beams) if (!marks.some((m) => m.id === id)) {
      this.scene.remove(b.group);
      b.group.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose(); });
      b.mats.forEach((m) => m.dispose());
      this.beams.delete(id);
    }
    for (const m of marks) {
      const b = this.beams.get(m.id);
      if (b) b.mark = m; else this.addBeam(m);
    }
  }

  setPods(marks: PodMark[], still: boolean): void {
    const launched = this.pods.set(marks, (x) => this.footOf(x));
    if (launched && !still) { this.jolt = Math.max(this.jolt, 0.45); this.hatch.intensity = 40; }
  }

  pulse(kind: 'good' | 'bad' | 'slip'): void {
    if (kind === 'good') this.work.intensity = 26;
    if (kind === 'bad') { this.alarm.intensity = 60; this.jolt = 1; }
    if (kind === 'slip') this.alarm.intensity = Math.max(this.alarm.intensity, 9);
  }

  /** Puts another planet outside, by its biome. Its air colors the light that comes in. */
  visit(biome: string): void {
    const look = LOOKS[biome];
    if (!look) return;
    this.biome = biome;
    this.planet.look = look;
    this.lastSky = -1;
    const air = new T.Color().setRGB(look.air[0] / 255, look.air[1] / 255, look.air[2] / 255, T.SRGBColorSpace).getHSL({ h: 0, s: 0, l: 0 });
    this.dusk.color.setHSL(air.h, air.s * 0.8, 0.66);
    this.haze.color.setHSL(air.h, air.s, 0.17);
  }

  /** Swaps the planet outside for the one that goes on below the windows, and back. */
  private lookDown(on: boolean): void {
    this.outside.visible = !on;
    this.lastSky = -1;
    if (this.deep) { this.scene.remove(this.deep.mesh); this.deep.map.dispose(); this.deep.mesh.geometry.dispose(); this.deep.mesh.material.dispose(); this.deep = null; }
    if (!on) return;
    const painter = new PlanetPainter(DEEP), map = new T.CanvasTexture(painter.canvas);
    painter.look = this.planet.look;
    map.colorSpace = T.SRGBColorSpace;
    const mesh = new T.Mesh(new T.PlaneGeometry(SKY.w, SKY.h * DEEP), new T.MeshBasicMaterial({ map, fog: false }));
    mesh.position.set(0, SKY.y - SKY.h * (DEEP - 1) / 2, SKY.z); // the top stays where it was
    this.scene.add(mesh);
    this.deep = { painter, map, mesh };
  }

  /** Moves everything on by `dt` seconds. `still` leaves the room without any motion. */
  update(dt: number, still: boolean): void {
    this.time += still ? 0 : dt;
    const t = this.time;
    if (this.rush > 0 !== !!this.deep) this.lookDown(this.rush > 0);
    if (this.lastSky < 0 || t - this.lastSky > 0.1) {
      (this.deep?.painter ?? this.planet).paint(t); (this.deep?.map ?? this.sky).needsUpdate = true; this.lastSky = t;
    }
    this.alarm.intensity *= Math.exp(-dt * 2.2);
    this.work.intensity *= Math.exp(-dt * 3);
    this.hatch.intensity *= Math.exp(-dt * 2.5);
    this.pods.update(dt);
    this.jolt *= Math.exp(-dt * 5);

    for (const b of this.beams.values()) {
      const age = still ? 1 : Math.min(1, (t - b.born) / 0.5);
      const on = b.mark.active ? 1 : 0.42;
      const flick = still ? 1 : 0.92 + 0.08 * Math.sin(t * 9 + b.mark.id * 2);
      b.mats[0].opacity = on * flick * age;
      b.mats[1].opacity = on * 0.8 * flick * age;
      b.group.scale.y = 0.15 + 0.85 * age;
    }
    if (!still) {
      for (const c of this.crew) {
        c.head.rotation.y = 0.28 * Math.sin(t * 0.31 + c.phase) + 0.12 * Math.sin(t * 0.83 + c.phase * 2);
        c.head.rotation.x = 0.07 * Math.sin(t * 0.47 + c.phase);
        c.body.rotation.x = 0.07 + 0.02 * Math.sin(t * 0.9 + c.phase);
      }
      for (const s of this.screens) s.mat.color.setScalar(0.7 + 0.06 * Math.sin(t * 2.1 + s.phase) + 0.03 * Math.sin(t * 13 + s.phase * 3));
    }
    const close = this.behind ? 0 : this.near;
    if (close > 0) this.monitor.mat.color.setScalar(1);
    this.monitor.halo.opacity = 0.26 * (1 - Math.min(1, close * 1.6)); // up close the glow would only fog the picture

    this.look.x += (this.look.tx - this.look.x) * Math.min(1, dt * 3);
    this.look.y += (this.look.ty - this.look.y) * Math.min(1, dt * 3);
    const shake = this.jolt * 0.05;
    this.camera.position.set(
      this.look.x * 0.32 + 0.05 * Math.sin(t * 0.23) + shake * Math.sin(t * 61),
      2.05 - this.look.y * 0.12 + 0.025 * Math.sin(t * 0.37) + shake * Math.sin(t * 73), 0);
    this.camera.lookAt(this.look.x * 0.9, 1.62, WINDOW_Z);
    const open = this.behind ? smooth(0.34, 0.74, this.near) : 0;
    this.leaves.forEach((l, i) => { l.position.x = (i ? 1 : -1) * open * (DOOR.half + 0.25); });
    this.portal.visible = open > 0;
    this.spill.intensity = this.behind ? 9 * smooth(0, 0.25, this.near) + 17 * open : 0;
    if (this.behind && this.near > 0) {
      // Around over the right shoulder, and on your way before you have quite finished turning.
      const seat = this.camera.position, turn = smooth(0, 0.6, this.near), go = smooth(0.3, 1, this.near), pitch = Math.asin((1.62 - seat.y) / Math.hypot(WINDOW_Z, 1.62 - seat.y));
      seat.set(seat.x * (1 - go), T.MathUtils.lerp(seat.y, LEDGE.y, go) + 0.035 * Math.sin(go * Math.PI * 5) * (1 - go), LEDGE.z * go);
      this.camera.rotation.set(T.MathUtils.lerp(pitch, this.bay.pitch, smooth(0.2, 0.95, this.near)), -Math.PI * turn - this.look.x * 0.075 * (1 - turn), 0, 'YXZ');
    } else if (this.near > 0) {
      const { face } = this.monitor, n = this.near, ease = n * n * (3 - 2 * n);
      const at = face.getWorldPosition(new T.Vector3());
      const cover = Math.min((0.82 * this.focal()) / this.size.w, (0.56 * this.focal()) / this.size.h);
      const seat = this.camera.position.clone(), out = new T.Vector3(0, 0, 1).applyQuaternion(face.getWorldQuaternion(new T.Quaternion())), stop = at.clone().addScaledVector(out, cover);
      // Slides sideways first, so it passes beside the operator and not through them.
      this.camera.position.set(T.MathUtils.lerp(seat.x, stop.x, 1 - (1 - ease) ** 3), T.MathUtils.lerp(seat.y, stop.y, ease), T.MathUtils.lerp(seat.z, stop.z, ease));
      this.camera.lookAt(T.MathUtils.lerp(this.look.x * 0.9, at.x, ease), T.MathUtils.lerp(1.62, at.y - out.y, ease), T.MathUtils.lerp(WINDOW_Z, at.z - out.z, ease));
    }
    if (this.rush > 0) { // over the heads of the crew and out through the glass, so the sill is gone before the picture changes
      const seat = this.camera.position;
      seat.set(T.MathUtils.lerp(seat.x, 1.9, smooth(0, 0.9, this.rush)), seat.y + 1.15 * smooth(0, 0.7, this.rush), -15 * this.rush ** 2.2);
      this.camera.lookAt(T.MathUtils.lerp(0, 2.3, this.rush), T.MathUtils.lerp(1.62, 1.4, this.rush), WINDOW_Z - 14 * this.rush);
    }
    this.haze.opacity = 0.4 * (1 - smooth(0.45, 0.8, this.rush)); // you go right through it
    this.camera.rotateZ(0.006 * Math.sin(t * 0.19) + shake * 0.12 * Math.sin(t * 47));
    this.aim();
  }

  /** How the bay is being looked at: how far up, and with how long a lens in pixels. You arrive with the same. */
  bay = { pitch: 0, focal: 1 };

  /** Points the lens so the open part of the page looks down the bridge. */
  private aim(): void {
    const { w, h } = this.size, v = this.view, focal = this.behind ? this.focal() * (this.bay.focal / this.focal()) ** smooth(0.3, 1, this.near) : this.focal();
    const seat = (1 - this.near * this.near * (3 - 2 * this.near)) * (1 - smooth(0, 0.6, this.rush)); // the monitor ends up in the middle of the page
    this.camera.aspect = w / h;
    this.camera.fov = 2 * T.MathUtils.RAD2DEG * Math.atan(h / 2 / focal);
    this.camera.setViewOffset(w, h, (w / 2 - (v.x + v.w / 2)) * seat, (h / 2 - (v.y + v.h / 2)) * seat, w, h);
  }

  private focal(): number {
    const v = this.view;
    return Math.max(v.w * (v.w > v.h * 2.2 ? 0.7 : 0.92), v.h * 1.18);
  }

  private addBeam(m: BeamMark): void {
    const group = new T.Group();
    const color = BEAM_COLOR[m.beam];
    const mat = new T.MeshBasicMaterial({ map: this.beamTex, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const pool = new T.MeshBasicMaterial({ map: this.glow, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const tall = 22;
    const shaft = new T.Mesh(new T.PlaneGeometry(2.6, tall), mat);
    shaft.position.y = tall / 2;
    const foot = new T.Mesh(new T.PlaneGeometry(5.5, 1.5), pool);
    group.add(shaft, foot);
    group.position.copy(this.footOf(m.x));
    this.scene.add(group);
    this.beams.set(m.id, { group, mats: [mat, pool], mark: m, born: this.time });
  }

  /** Where a beam meets the ground. Beams keep to what you can see through the two middle windows, never behind the strut between them. */
  private footOf(x: number): T.Vector3 {
    const LEFT = 2.9, RIGHT = 4; // widths of the two clear stretches, measured on the glass
    const along = x * (LEFT + RIGHT);
    const glass = along < LEFT ? along - 4.4 : along - LEFT + 0.4;
    const across = 0.5 + (glass * (SKY.z + 1)) / WINDOW_Z / SKY.w;
    const down = horizonAt(across, SKY.w / SKY.h) + 0.035;
    return new T.Vector3((across - 0.5) * SKY.w, SKY.y + SKY.h * (0.5 - down), SKY.z + 1);
  }

  private build(): void {
    const { scene } = this;
    const box = (w: number, h: number, d: number, mat: T.Material, x: number, y: number, z: number, parent: T.Object3D = scene) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const metal = (color: number, roughness = 0.55, metalness = 0.35) => new T.MeshStandardMaterial({ color, roughness, metalness });
    const hull = metal(0x1b2022), dark = metal(0x0d1011), trim = metal(0x31383a, 0.4, 0.6), panel = metal(0x6f6a50, 0.7, 0.1), cloth = metal(0x15181a, 0.95, 0), chair = metal(0x22211c, 0.8, 0.1);
    const white = new T.MeshBasicMaterial({ color: 0xf4fbff });
    const lamp = new T.MeshBasicMaterial({ color: 0x2c3a3d });
    const orange = new T.MeshBasicMaterial({ color: 0xff7a2a });

    // Light: cold from the windows, warm from the screens.
    scene.add(new T.HemisphereLight(0x3c6a6c, 0x0a0a08, 0.55));
    this.dusk.position.set(4, 5, -14);
    scene.add(this.dusk);
    this.alarm.position.set(0, 4.4, -5);
    this.work.position.set(0, 1.4, -1.4);
    this.hatch.position.set(0, 5, -13.5);
    scene.add(this.alarm, this.work, this.hatch, this.pods.group);

    // Outside.
    const sky = new T.Mesh(new T.PlaneGeometry(SKY.w, SKY.h), new T.MeshBasicMaterial({ map: this.sky, fog: false }));
    sky.position.set(0, SKY.y, SKY.z);
    scene.add(this.outside = sky);
    const shipMat = new T.MeshBasicMaterial({ color: 0x0a1416, fog: false });
    for (const [x, y, z, s] of [[-9, 9.5, -40, 1], [11, 7.6, -43, 0.62], [3.5, 11, -44, 0.45]]) {
      const ship = new T.Group();
      box(4.4, 0.34, 0.7, shipMat, 0, 0, 0, ship); box(1.5, 0.75, 0.8, shipMat, 1.3, 0.2, 0, ship); box(0.5, 0.7, 0.3, shipMat, 1.5, 0.8, 0, ship); box(1.6, 0.16, 0.4, shipMat, -2.7, 0.02, 0, ship);
      for (let i = 0; i < 5; i++) box(0.07, 0.05, 0.05, white, -1.4 + i * 0.62, 0.1, 0.5, ship);
      ship.position.set(x, y, z); ship.scale.setScalar(s);
      scene.add(ship);
    }

    // The window wall: one plate with slanted openings cut through it.
    const wall = new T.Shape([[-12, -2], [12, -2], [12, 7.5], [-12, 7.5]].map(([x, y]) => new T.Vector2(x, y)));
    for (const pts of [
      [[-9.6, 1.35], [-5.5, 1.35], [-7.0, 5.6], [-9.6, 5.6]],
      [[-4.7, 1.35], [-1.55, 1.35], [0.75, 5.6], [-6.15, 5.6]],
      [[-0.65, 1.35], [4.7, 1.35], [6.15, 5.6], [1.6, 5.6]],
      [[5.5, 1.35], [9.6, 1.35], [9.6, 5.6], [7.0, 5.6]],
    ]) wall.holes.push(rounded(pts, 0.42));
    const wallMesh = new T.Mesh(new T.ExtrudeGeometry(wall, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 6 }), hull);
    wallMesh.position.z = WINDOW_Z;
    scene.add(wallMesh);
    // Haze lying along the sill, where the outside light spills in.
    const haze = new T.Mesh(new T.PlaneGeometry(22, 5), this.haze);
    haze.position.set(0.5, 1.6, WINDOW_Z + 1.6);
    scene.add(haze);

    // Shell of the room.
    box(24, 0.2, 14, dark, 0, -0.8, -6, scene);
    box(24, 0.3, 14, dark, 0, 6.4, -6, scene);
    for (const z of [-3.5, -6.5, -9.5]) { box(24, 0.35, 0.4, hull, 0, 5.95, z); for (const x of [-3.4, 3.4]) box(1.5, 0.04, 0.09, lamp, x, 5.76, z); }
    for (const s of [-1, 1]) { const side = box(0.4, 9, 14, dark, s * 8.2, 2.5, -6); side.rotation.y = s * 0.12; box(0.5, 7, 0.6, hull, s * 7.3, 2.8, -8.4); box(0.45, 7, 0.5, hull, s * 6.6, 2.8, -5.2); }

    // Cabinets under the windows.
    [-6.4, -2.45, 2.6, 6.2].forEach((x, i) => {
      const tex = new T.CanvasTexture(paintCabinet(40 + i));
      tex.colorSpace = T.SRGBColorSpace;
      const front = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.7 });
      box(1.15, 1.9, 0.5, hull, x, 0.35, WINDOW_Z + 0.95);
      const f = new T.Mesh(new T.PlaneGeometry(1.05, 1.8), front);
      f.position.set(x, 0.35, WINDOW_Z + 1.21);
      scene.add(f);
    });

    // Crew stations, two rows, everyone facing the windows.
    const r = new Rng(21);
    const kinds = ['map', 'rows', 'bars'] as const;
    let n = 0;
    const screen = (w: number, h: number, parent: T.Object3D, x: number, y: number, z: number, tilt: number) => {
      const tex = new T.CanvasTexture(paintDisplay(60 + n, kinds[n % 3]));
      tex.colorSpace = T.SRGBColorSpace;
      const mat = new T.MeshBasicMaterial({ map: tex });
      const g = new T.Group();
      box(w + 0.1, h + 0.1, 0.1, dark, 0, 0, -0.07, g);
      const face = new T.Mesh(new T.PlaneGeometry(w, h), mat);
      g.add(face);
      const light = new T.MeshBasicMaterial({ map: this.glow, color: 0x8a7a1c, transparent: true, opacity: 0.26, blending: T.AdditiveBlending, depthWrite: false });
      if (n === MONITOR) this.monitor = { mat, face, idle: tex, halo: light };
      const halo = new T.Mesh(new T.PlaneGeometry(w * 2.6, h * 2.8), light);
      halo.position.z = 0.05;
      g.add(halo);
      g.position.set(x, y, z); g.rotation.x = tilt;
      parent.add(g);
      this.screens.push({ mat, phase: n * 1.7 });
      n++;
    };
    const station = (x: number, z: number, turn: number, manned: boolean, y = -0.7) => {
      const s = new T.Group();
      box(1.9, 0.95, 0.75, panel, 0, 0.47, -0.55, s);
      box(1.94, 0.08, 0.95, trim, 0, 0.97, -0.5, s);
      box(1.7, 0.75, 0.12, hull, 0, 1.45, -0.95, s);
      screen(0.82, 0.56, s, -0.45, 1.6, -0.82, -0.08);
      screen(0.72, 0.56, s, 0.46, 1.6, -0.82, -0.08);
      screen(0.6, 0.26, s, -0.45, 1.14, -0.6, -0.75);
      screen(0.6, 0.26, s, 0.42, 1.14, -0.6, -0.75);
      box(0.09, 0.05, 0.03, orange, 0.75, 0.75, -0.16, s);
      // Seat and the person in it.
      box(0.56, 0.72, 0.12, chair, 0, 0.92, 0.62, s); box(0.56, 0.12, 0.5, chair, 0, 0.55, 0.36, s); box(0.1, 0.5, 0.1, dark, 0, 0.25, 0.36, s);
      if (manned) {
        const body = new T.Group();
        const torso = new T.Mesh(new T.CapsuleGeometry(0.21, 0.42, 4, 12), cloth);
        torso.scale.set(1.12, 1, 0.72); torso.position.y = 0.34;
        body.add(torso);
        for (const a of [-1, 1]) {
          const arm = new T.Mesh(new T.CapsuleGeometry(0.075, 0.42, 3, 8), cloth);
          arm.position.set(a * 0.29, 0.34, -0.14); arm.rotation.x = 0.85; arm.rotation.z = a * 0.12;
          body.add(arm);
        }
        const head = new T.Group();
        const skull = new T.Mesh(new T.SphereGeometry(0.125, 16, 12), cloth);
        skull.scale.set(0.92, 1.15, 1.05);
        const cap = new T.Mesh(new T.CylinderGeometry(0.135, 0.13, 0.09, 16), cloth);
        cap.position.y = 0.085;
        const band = new T.Mesh(new T.TorusGeometry(0.135, 0.018, 6, 20, Math.PI), trim);
        band.position.y = 0.02;
        const cup = new T.Mesh(new T.SphereGeometry(0.045, 8, 8), trim);
        cup.position.set(0.13, 0, 0);
        head.add(skull, cap, band, cup);
        head.position.y = 0.86;
        body.add(head);
        body.position.set(0, 0.72, 0.36);
        s.add(body);
        this.crew.push({ body, head, phase: r.next() * 9 });
      }
      s.position.set(x, y, z); s.rotation.y = turn;
      scene.add(s);
    };
    station(-4.3, -8.6, 0.24, true); station(0.15, -9.1, 0, true); station(4.3, -8.6, -0.24, false);
    station(-2.05, -5.7, 0.2, true, -1.05); station(2.15, -5.7, -0.2, true, -1.05);
    for (const [x, z, p] of [[-2.05, -5.9, 7], [2.15, -5.9, 7], [0.15, -9.3, 6], [-4.3, -8.8, 5], [4.3, -8.8, 5]]) {
      const l = new T.PointLight(0xffd23c, p, 4.2, 1.7);
      l.position.set(x, 1.05, z + 0.25);
      scene.add(l);
    }

    // One officer on their feet by the side wall.
    const officer = new T.Group();
    const coat = new T.Mesh(new T.CapsuleGeometry(0.22, 0.95, 4, 12), cloth);
    coat.scale.z = 0.7; coat.position.y = 0.95;
    const head = new T.Mesh(new T.SphereGeometry(0.125, 16, 12), cloth);
    head.scale.y = 1.15; head.position.y = 1.78;
    const cap = new T.Mesh(new T.CylinderGeometry(0.17, 0.135, 0.08, 18), dark);
    cap.position.y = 1.9;
    officer.add(coat, head, cap);
    officer.position.set(4.05, -0.45, -6.6);
    scene.add(officer);
    this.crew.push({ body: new T.Group(), head, phase: 4 });

    // Banners.
    const bannerTex: T.CanvasTexture = new T.CanvasTexture(paintBanner(() => { bannerTex.needsUpdate = true; }));
    bannerTex.colorSpace = T.SRGBColorSpace;
    bannerTex.anisotropy = 4;
    const banner = new T.MeshStandardMaterial({ map: bannerTex, roughness: 0.95, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.22 });
    for (const [x, z] of [[-4.55, -7.4], [5.0, -7.4]]) {
      const b = new T.Mesh(new T.PlaneGeometry(1.19, 3.8), banner);
      b.position.set(x, 4.1, z);
      scene.add(b);
    }

    // The rail of your gallery, with its light strip, between you and the pit.
    const rail = (y: number, rad: number) => { const m = new T.Mesh(new T.CylinderGeometry(rad, rad, 12, 8), trim); m.rotation.z = Math.PI / 2; m.position.set(0, y, -3.3); scene.add(m); };
    rail(0.92, 0.03); rail(0.62, 0.014); rail(0.38, 0.014);
    for (const x of [-4.4, -2.65, 0, 2.65, 4.4]) box(0.07, 0.95, 0.07, trim, x, 0.45, -3.3);
    box(12, 0.12, 0.5, hull, 0, -0.06, -3.2);
    for (let x = -5; x <= 5; x += 0.62) box(0.5, 0.02, 0.07, white, x, 0.015, -3.02);
    const strip = new T.PointLight(0xdff2ff, 2.2, 3.5, 1.6);
    strip.position.set(0, 0.2, -2.9);
    scene.add(strip);
    this.buildRear(hull, dark, trim, lamp, banner);
  }

  /** The part of the bridge behind your seat, up to the blast door of the Eagle's bay. */
  private buildRear(hull: T.Material, dark: T.Material, trim: T.Material, lamp: T.Material, banner: T.Material): void {
    const { scene } = this, { z, half, top } = DOOR, stripes = new T.CanvasTexture(paintStripes()), pale = new T.MeshBasicMaterial({ color: 0xffe9b8 }), warm = new T.MeshBasicMaterial({ color: 0xffa640 });
    const box = (w: number, h: number, d: number, mat: T.Material, x: number, y: number, at: number, parent: T.Object3D = scene) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, at); parent.add(m); return m; };
    stripes.colorSpace = T.SRGBColorSpace; stripes.wrapS = T.RepeatWrapping; stripes.anisotropy = 4;
    // Floor with a lit way to the door, roof, and walls that lean in.
    box(13, 0.12, 13, dark, 0, -0.06, 3.4);
    for (const s of [-1, 1]) { box(0.06, 0.02, 7.6, warm, s * 1.5, 0.012, 4.9); for (let i = 0; i < 5; i++) box(1.35, 0.03, 1.5, hull, s * 0.72, 0.005, 1.7 + i * 1.62); }
    box(13, 0.3, 11, dark, 0, 5.4, 4.6);
    for (const at of [2.2, 5.2, 8]) {
      box(11, 0.4, 0.45, hull, 0, 5.1, at);
      for (const s of [-1, 1]) { const rib = box(0.5, 6, 0.5, hull, s * 4.75, 2.5, at); rib.rotation.z = s * 0.16; box(1.5, 0.05, 0.12, pale, s * 1.9, 4.88, at); }
    }
    for (const s of [-1, 1]) {
      const side = box(0.3, 6.4, 11, dark, s * 5.15, 2.5, 4.4); side.rotation.z = s * 0.16;
      for (const at of [-1.75, 0.85, 2.9, 4.95]) { const tube = box(0.05, 2.6, 0.09, warm, s * 4.52, 2.9, at); tube.rotation.z = s * 0.16; }
      for (const at of [3.9, 6.6]) {
        const tex = new T.CanvasTexture(paintCabinet(60 + at * 10 + s)); tex.colorSpace = T.SRGBColorSpace;
        const face = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.7 }), front = new T.PlaneGeometry(1.3, 1.9);
        for (const there of at < 5 ? [at, -0.45] : [at, 1.7]) { // the same again beside your seat, or the camera turns past a black wall
          box(0.55, 2.1, 1.5, hull, s * 4.5, 1.05, there);
          const f = new T.Mesh(front, face); f.position.set(s * 4.21, 1.08, there); f.rotation.y = -s * Math.PI / 2; scene.add(f);
        }
      }
      const b = new T.Mesh(new T.PlaneGeometry(1.0, 3.2), banner); b.position.set(s * 3.45, 3.05, z - 0.42); b.rotation.y = Math.PI; scene.add(b);
    }
    // The wall, with the way through cut out of it.
    const wall = new T.Shape([[-7, -0.5], [7, -0.5], [7, 6], [-7, 6]].map(([x, y]) => new T.Vector2(x, y))), cut = [[-half, -0.02], [half, -0.02], [half, top - 1.1], [half - 1.1, top], [-half + 1.1, top], [-half, top - 1.1]];
    wall.holes.push(rounded(cut, 0.12));
    const w = new T.Mesh(new T.ExtrudeGeometry(wall, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 }), hull); w.position.z = z - 0.3; scene.add(w);
    // Warning stripes around it, and across the sill. A sign over it.
    const tape = (w: number, h: number, x: number, y: number, at: number, turn = 0, parent: T.Object3D = scene) => {
      const map = stripes.clone(); map.repeat.set(w / (h * 2), 1); map.needsUpdate = true;
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map, roughness: 0.75 })); m.rotation.set(0, Math.PI, turn); m.position.set(x, y, at); parent.add(m); return m;
    };
    for (const s of [-1, 1]) tape(3.1, 0.17, s * (half + 0.24), 1.6, z - 0.395, Math.PI / 2);
    tape(2.3, 0.17, 0, top + 0.24, z - 0.395);
    tape(half * 2 - 0.2, 0.42, 0, 0.026, z - 0.72).rotation.set(-Math.PI / 2, 0, 0);
    const sign = stencil('HANGAR BAY', 1.86, 0.34, '#f2dfa0'); sign.position.set(0, top + 0.62, z - 0.4); sign.rotation.y = Math.PI; scene.add(sign);
    for (const s of [-1, 1]) box(0.34, 0.12, 0.08, warm, s * 1.25, top + 0.62, z - 0.42);
    // The two halves of the door slide into the wall.
    for (const s of [-1, 1]) {
      const leaf = new T.Group();
      box(half + 0.02, top + 0.1, 0.16, trim, (s * half) / 2, top / 2, z + 0.12, leaf);
      for (const y of [0.7, 1.75, 2.8]) box(half - 0.5, 0.75, 0.06, hull, (s * half) / 2, y, z + 0.02, leaf);
      tape(top - 0.2, 0.2, s * 0.14, top / 2, z + 0.03, Math.PI / 2, leaf);
      scene.add(leaf); this.leaves.push(leaf);
    }
    const view = new T.MeshBasicNodeMaterial({ fog: false });
    view.colorNode = texture(this.beyond.texture, screenUV);
    this.portal = new T.Mesh(new T.PlaneGeometry(half * 2 + 0.3, top + 0.4).rotateY(Math.PI).translate(0, top / 2, z + 0.3), view);
    scene.add(this.portal);
    this.spill.position.set(0, 3, z - 1.6); scene.add(this.spill);
    // Two of the deck crew see you off.
    for (const s of [-1, 1]) { const p = new Person(s < 0 ? 1 : 3, true); p.salute(); p.body.position.set(s * 2.95, 0, z - 1.5); p.body.rotation.y = s * 0.35; scene.add(...frozen(p.body, 0.42)); }
  }
}

/** A closed path through the points with rounded corners. */
function rounded(pts: number[][], radius: number): T.Path {
  const p = new T.Path();
  const v = pts.map(([x, y]) => new T.Vector2(x, y));
  v.forEach((c, i) => {
    const a = v[(i + v.length - 1) % v.length], b = v[(i + 1) % v.length];
    const from = c.clone().add(a.clone().sub(c).setLength(radius)), to = c.clone().add(b.clone().sub(c).setLength(radius));
    if (i) p.lineTo(from.x, from.y); else p.moveTo(from.x, from.y);
    p.quadraticCurveTo(c.x, c.y, to.x, to.y);
  });
  p.closePath();
  return p;
}
