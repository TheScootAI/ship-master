import * as T from 'three/webgpu';
import { Fn, attribute, positionWorld, screenUV, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Beam } from '../game/stratagems';
import { Person } from './crew';
import { reflections } from './contact';
import { CABINETS, GLASS, SCREENS, STATIONS, WINDOW_Z, front, inset, rear, rounded, seat } from './deck';
import { paintBanner, paintBeam, paintCabinet, paintDisplay, paintGlow, paintScreen, paintStripes, type Show } from './displays';
import { still as frozen } from './eaglebay';
import { patches, stencil } from './gear';
import { SKY, Space } from './outside';
import { coating } from './paint';
import { Pods, type PodMark } from './pods';
import { LOOKS, horizonAt } from './planet';
import { once } from './target';

export interface BeamMark { id: number; /** Yellow is where they wait for Frank. */ beam: Beam | 'yellow'; x: number; active: boolean }
export interface ViewRect { x: number; y: number; w: number; h: number }

const BEAM_COLOR = { red: 0xff5a34, blue: 0x62bcff, yellow: 0xffd23e };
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
  /** The planet outside, and the fleet over it. */
  readonly space = new Space();
  private beams = new Map<number, { group: T.Group; mats: T.Material[]; mark: BeamMark; born: number }>();
  private glow = new T.CanvasTexture(paintGlow());
  private beamTex = new T.CanvasTexture(paintBeam());
  private crew: { who: Person; seed: number }[] = [];
  private monitor!: { mat: T.MeshBasicMaterial; face: T.Mesh; idle: T.Texture; halo: T.MeshBasicMaterial };
  private near = 0; // 0 in your seat, 1 with the monitor filling the view
  private behind = false; // on the way to the bay behind you, not to the monitor
  private leaves: T.Object3D[] = [];
  private portal!: T.Mesh;
  private spill = new T.PointLight(0xffe2a8, 0, 11, 1.2);
  private clock = uniform(0);
  /** How often the shadows are still drawn again. While it loads, the room comes in pieces. */
  private fresh = 24;
  private air = uniform(new T.Color(0x7fd0c6));
  private dust!: T.Mesh;
  private soft = new T.HemisphereLight(0x3c6a6c, 0x0a0a08, 0.5);
  private pods = new Pods(this.glow);
  private alarm = new T.PointLight(0xff3a1c, 0, 14, 1.4);
  private hatch = new T.PointLight(0xffa25a, 0, 16, 1.3);
  private work = new T.PointLight(0xffd94a, 0, 9, 1.6);
  private dusk = new T.DirectionalLight(0x7fd0c6, 2.2);
  private haze = new T.MeshBasicMaterial({ map: this.glow, color: 0x2f7a74, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  private view: ViewRect = { x: 0, y: 0, w: 1, h: 1 };
  private size = { w: 1, h: 1 };
  private time = 0;
  private jolt = 0;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };

  /** What you see of the bay through its door. Stage draws it, as large as the page. */
  readonly beyond = once(new T.RenderTarget(16, 16, { type: T.HalfFloatType, samples: 4 }));

  constructor() {
    this.scene.background = new T.Color(0x020304);
    this.scene.fog = new T.Fog(0x071214, 7, 30);
    this.build();
  }

  resize(w: number, h: number, view: ViewRect): void {
    this.size = { w, h };
    this.view = view;
  }

  get zoomedIn(): boolean { return this.near === 1; }
  get zooming(): boolean { return this.near > 0 && this.near < 1; }
  /** At the console, and not on the way to or from anything. */
  get seated(): boolean { return this.near === 0; }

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

  /** Does this with the room as it is once you have gone through the door behind you, wherever you are. Not while the bridge is on the page. */
  aside<R>(what: () => R): R {
    const { near, behind } = this, { mat, idle } = this.monitor, { map } = mat;
    this.near = 1; this.behind = true; mat.map = idle;
    this.update(0, true);
    try { return what(); } finally { this.near = near; this.behind = behind; mat.map = map; }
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
    this.space.visit(look);
    const air = new T.Color().setRGB(look.air[0] / 255, look.air[1] / 255, look.air[2] / 255, T.SRGBColorSpace).getHSL({ h: 0, s: 0, l: 0 });
    this.dusk.color.setHSL(air.h, air.s * 0.8, 0.66);
    this.haze.color.setHSL(air.h, air.s, 0.17);
    this.air.value.copy(this.dusk.color); this.soft.color.setHSL(air.h, air.s * 0.6, 0.33);
  }

  /** Moves everything on by `dt` seconds. `still` leaves the room without any motion. */
  update(dt: number, still: boolean): void {
    this.time += still ? 0 : dt;
    const t = this.time;
    if (this.fresh > 0) { this.fresh--; this.dusk.shadow.needsUpdate = true; }
    this.clock.value = t; this.space.near = this.rush > 0; this.space.time = t;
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
      if (!this.behind || this.near < 0.6) for (const c of this.crew) c.who.operate(t, c.seed);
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
    this.dust.visible = this.rush < 0.7;
    this.haze.opacity = 0.3 * (1 - smooth(0.45, 0.8, this.rush)); // you go right through it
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
    const { scene } = this, picture = (c: HTMLCanvasElement) => Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace, anisotropy: 4 });

    // Light: cold from the windows, through their frames and onto the floor, and warm from the screens.
    scene.environment = reflections(); scene.environmentIntensity = 0.16;
    scene.add(this.soft);
    const { dusk } = this;
    dusk.position.set(3.4, 8.4, -19); dusk.target.position.set(-0.6, -0.9, -6.2);
    dusk.castShadow = true; dusk.shadow.mapSize.set(1024, 1024); dusk.shadow.bias = -0.002; dusk.shadow.normalBias = 0.03; dusk.shadow.radius = 2.5;
    Object.assign(dusk.shadow.camera, { left: -10, right: 10, top: 7, bottom: -13, near: 4, far: 38 });
    dusk.shadow.autoUpdate = false; dusk.shadow.needsUpdate = true; // nothing that is in this light moves
    scene.add(dusk, dusk.target);
    this.alarm.position.set(0, 4.4, -5);
    this.work.position.set(0, 1.4, -1.4);
    this.hatch.position.set(0, 5, -13.5);
    scene.add(this.alarm, this.work, this.hatch, this.pods.group, this.space.group);

    const steel = coating(true), room = new T.Mesh(front(), steel);
    room.castShadow = room.receiveShadow = true; scene.add(room);

    // Haze lying along the sill, where the outside light spills in, and the light itself in the air.
    const haze = new T.Mesh(new T.PlaneGeometry(22, 5), this.haze);
    haze.position.set(0.5, 1.6, WINDOW_Z + 1.6);
    scene.add(haze, this.shafts());
    // A breath of dust and a few reflections on the glass.
    const glass = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), at = positionWorld;
    glass.colorNode = Fn(() => { const streak = patches(vec2(at.x.mul(0.05).add(at.y.mul(0.11)), at.y.mul(0.03).sub(at.x.mul(0.02)))), smear = patches(at.xy.mul(0.4)), low = smoothstep(3.4, 1.3, at.y); return vec3(0.5, 0.8, 0.82).mul(streak.mul(0.02).add(smear.mul(0.008))).add(vec3(0.9, 0.62, 0.1).mul(low.mul(smear).mul(0.03))); })();
    const pane = new T.Mesh(new T.PlaneGeometry(20, 4.6), glass); pane.position.set(0, 3.45, WINDOW_Z + 0.05); scene.add(pane);

    // Cabinets under the windows, all in one picture.
    this.cabinets(CABINETS.map((x, i) => ({ seed: 40 + i, size: [1.05, 1.8], place: new T.Matrix4().setPosition(x, 0.35, WINDOW_Z + 1.24) })));

    // Crew stations, two rows, everyone facing the windows. Their screens share one picture too, but the one that shows the mini-games.
    const kinds: Show[] = ['log', 'bars', 'wave', 'codes', 'ship', 'globe', 'bars', 'log', 'radar', 'map', 'codes', 'wave', 'map', 'log', 'wave', 'radar', 'ship', 'codes', 'bars', 'log'];
    const CELL = { w: 320, h: 216 }, sheet = document.createElement('canvas'), ink = sheet.getContext('2d')!, faces: T.BufferGeometry[] = [], halos: T.BufferGeometry[] = [];
    sheet.width = CELL.w * 4; sheet.height = CELL.h * STATIONS.length;
    STATIONS.forEach((s, j) => SCREENS.forEach(({ w, h, at: [x, y, z], tilt }, i) => {
      const n = j * 4 + i, place = seat(s).multiply(new T.Matrix4().makeRotationX(tilt).setPosition(x, y, z)), face = new T.PlaneGeometry(w, h), tall = Math.round(Math.min(CELL.h, (CELL.w * h) / w));
      halos.push(new T.PlaneGeometry(w * 2.6, h * 2.8).translate(0, 0, 0.05).applyMatrix4(place));
      if (n === MONITOR) {
        const idle = picture(paintDisplay(60 + n, kinds[n])), mat = new T.MeshBasicMaterial({ map: idle }), mesh = new T.Mesh(face, mat), light = new T.MeshBasicMaterial({ map: this.glow, color: 0x8a7a1c, transparent: true, opacity: 0.26, blending: T.AdditiveBlending, depthWrite: false });
        mesh.applyMatrix4(place); mesh.position.addScaledVector(new T.Vector3(0, 0, 1).transformDirection(place), 0.002); scene.add(mesh, new T.Mesh(halos.pop()!, light));
        this.monitor = { mat, face: mesh, idle, halo: light };
        return;
      }
      paintScreen(ink, 60 + n, kinds[n], i * CELL.w, j * CELL.h, CELL.w, tall);
      const uv = face.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, (i * CELL.w + 1 + uv.getX(k) * (CELL.w - 2)) / sheet.width, 1 - (j * CELL.h + 1 + (1 - uv.getY(k)) * (tall - 2)) / sheet.height);
      faces.push(face.applyMatrix4(place));
    }));
    const lit = new T.MeshBasicNodeMaterial(), t = this.clock;
    lit.colorNode = Fn(() => { const q = uv(), who = q.mul(vec2(4, STATIONS.length)).floor().dot(vec2(1.7, 6.1)), line = q.y.mul(sheet.height * 0.7).sub(t.mul(9)).sin().mul(0.05).add(0.95), sweep = q.y.mul(STATIONS.length).add(t.mul(0.23)).add(who).fract().pow(14).mul(0.35), beat = t.mul(2.1).add(who).sin().mul(0.05).add(t.mul(13).add(who.mul(3)).sin().mul(0.02)).add(0.92); return texture(picture(sheet), q).rgb.mul(line.mul(beat).add(sweep)).mul(1.15); })();
    scene.add(new T.Mesh(mergeGeometries(faces)!, lit));
    scene.add(new T.Mesh(mergeGeometries(halos)!, new T.MeshBasicMaterial({ map: this.glow, color: 0x8a7a1c, transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false })));
    STATIONS.forEach((s, i) => {
      if (!s.manned) return;
      const p = new Person(i), m = seat(s);
      p.operate(0, i * 2.3); p.body.position.set(0, 0.76, 0.4).applyMatrix4(m); p.body.rotation.y = s.turn; scene.add(p.body);
      p.body.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      this.crew.push({ who: p, seed: i * 2.3 });
    });
    for (const [x, z, p] of [[-1.95, -6.3, 5], [2.05, -6.3, 5], [0.15, -9.75, 5], [-4.15, -9.2, 4]]) {
      const l = new T.PointLight(0xffd23c, p * 0.5, 4.2, 1.7);
      l.position.set(x, 0.62 - (z + 6.3) * 0.12, z);
      scene.add(l);
    }
    // And a little from behind you, or they would be nothing but holes in the light of their screens.
    const behind = new T.DirectionalLight(0xa8c4d6, 0.75); behind.position.set(-3, 5, 4); behind.target.position.set(0.5, 0, -7); scene.add(behind, behind.target);
    // One officer on their feet by the side wall, looking out.
    const officer = new Person(4); officer.stand(); officer.body.position.set(4.05, -0.68, -7.7); officer.body.rotation.y = -0.22;
    for (const o of frozen(officer.body, 0.8)) { o.castShadow = o.receiveShadow = true; scene.add(o); }

    // Banners.
    const bannerTex: T.CanvasTexture = new T.CanvasTexture(paintBanner(() => { bannerTex.needsUpdate = true; }));
    bannerTex.colorSpace = T.SRGBColorSpace;
    bannerTex.anisotropy = 4;
    const banner = new T.MeshStandardMaterial({ map: bannerTex, roughness: 0.95, side: T.DoubleSide, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.16 });
    for (const [x, z] of [[-4.55, -7.4], [5.0, -7.4]]) { const b = new T.Mesh(hanging(1.19, 3.8), banner); b.position.set(x, 4.1, z); scene.add(b); }
    this.buildRear(steel, banner);
  }

  /** The light of the windows in the air of the room: walls of nothing that start at their frames and fade out. */
  private shafts(): T.Mesh {
    const way = this.dusk.target.position.clone().sub(this.dusk.position).normalize().multiplyScalar(7.5), at: number[] = [], far: number[] = [];
    for (const pts of GLASS.slice(1, 3)) for (const d of [0.03]) { const edge = rounded(inset(pts, d), 0.35).getPoints(5); for (let i = 0; i + 1 < edge.length; i++) { const [a, b] = [edge[i], edge[i + 1]], p = (v: T.Vector2, k: number) => at.push(v.x + way.x * k, v.y + way.y * k, WINDOW_Z + 0.6 + way.z * k); p(a, 0); p(b, 0); p(b, 1); p(a, 0); p(b, 1); p(a, 1); far.push(0, 0, 1, 0, 1, 1); } }
    const g = new T.BufferGeometry(), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }), k = attribute('far', 'float') as unknown as T.Node<'float'>;
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setAttribute('far', new T.Float32BufferAttribute(far, 1));
    m.colorNode = Fn(() => this.air.mul(k.oneMinus().pow(1.7)).mul(smoothstep(0, 0.12, k)).mul(patches(positionWorld.xy.mul(0.09).add(vec2(this.clock.mul(0.006), positionWorld.z.mul(0.07)))).mul(0.7).add(0.3)).mul(0.04))();
    const mesh = new T.Mesh(g, m); mesh.renderOrder = 2; this.dust = mesh; return mesh;
  }

  /** Cabinet fronts with rows of small lamps. */
  private cabinets(list: { seed: number; size: [number, number]; place: T.Matrix4 }[]): void {
    const W = 256, H = 448, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = W * list.length; c.height = H;
    const all = list.map(({ seed, size, place }, i) => { g.drawImage(paintCabinet(seed), i * W, 0); const f = new T.PlaneGeometry(...size), uv = f.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (i + 0.004 + uv.getX(k) * 0.992) / list.length); return f.applyMatrix4(place); });
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    this.scene.add(new T.Mesh(mergeGeometries(all)!, new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.45 })));
  }

  /** The part of the bridge behind your seat, up to the blast door of the Eagle's bay. */
  private buildRear(steel: T.Material, banner: T.Material): void {
    const { scene } = this, { z, half, top } = DOOR, stripes = new T.CanvasTexture(paintStripes()), made = rear();
    stripes.colorSpace = T.SRGBColorSpace; stripes.wrapS = T.RepeatWrapping; stripes.anisotropy = 4;
    scene.add(Object.assign(new T.Mesh(made.room, steel), { receiveShadow: true }));
    this.cabinets([-1, 1].flatMap((s) => [3.9, -0.45, 6.6, 1.7].map((at, i) => ({ seed: 60 + i * 4 + s, size: [1.3, 1.9] as [number, number], place: new T.Matrix4().makeRotationY((-s * Math.PI) / 2).setPosition(s * 4.21, 1.08, at) }))));
    for (const s of [-1, 1]) { const b = new T.Mesh(hanging(1, 3.2), banner); b.position.set(s * 3.45, 3.05, z - 0.46); b.rotation.y = Math.PI; scene.add(b); }
    // Warning stripes around the door, and across the sill. A sign over it.
    const tape = (w: number, h: number, x: number, y: number, at: number, turn = 0, parent: T.Object3D = scene) => {
      const map = stripes.clone(); map.repeat.set(w / (h * 2), 1); map.needsUpdate = true;
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map, roughness: 0.75 })); m.rotation.set(0, Math.PI, turn); m.position.set(x, y, at); parent.add(m); return m;
    };
    for (const s of [-1, 1]) tape(3.1, 0.17, s * (half + 0.24), 1.6, z - 0.395, Math.PI / 2);
    tape(2.3, 0.17, 0, top + 0.24, z - 0.395);
    tape(half * 2 - 0.2, 0.42, 0, 0.026, z - 0.72).rotation.set(-Math.PI / 2, 0, 0);
    const sign = stencil('HANGAR BAY', 1.86, 0.34, '#f2dfa0'); sign.position.set(0, top + 0.62, z - 0.425); sign.rotation.y = Math.PI; scene.add(sign);
    // The two halves of the door slide into the wall.
    [-1, 1].forEach((s, i) => { const leaf = new T.Group(); leaf.add(Object.assign(new T.Mesh(made.leaves[i], steel), { receiveShadow: true })); tape(top - 0.2, 0.2, s * 0.14, top / 2, z + 0.03, Math.PI / 2, leaf); scene.add(leaf); this.leaves.push(leaf); });
    const view = new T.MeshBasicNodeMaterial({ fog: false });
    view.colorNode = texture(this.beyond.texture, screenUV);
    this.portal = new T.Mesh(new T.PlaneGeometry(half * 2 + 0.3, top + 0.4).rotateY(Math.PI).translate(0, top / 2, z + 0.3), view);
    scene.add(this.portal);
    this.spill.position.set(0, 3, z - 1.6); scene.add(this.spill);
    // Two of the deck crew see you off.
    for (const s of [-1, 1]) { const p = new Person(s < 0 ? 1 : 3, true); p.salute(); p.body.position.set(s * 2.95, 0, z - 1.5); p.body.rotation.y = s * 0.35; scene.add(...frozen(p.body, 0.42)); }
  }
}

/** A flag that hangs in soft folds. */
function hanging(w: number, h: number): T.BufferGeometry {
  const g = new T.PlaneGeometry(w, h, 14, 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w, y = 0.5 - p.getY(i) / h; p.setZ(i, (Math.sin(x * 9 + y * 1.5) * 0.045 + Math.sin(x * 17 + 1) * 0.015) * (0.35 + y * 0.8)); }
  g.computeVertexNormals(); return g;
}
