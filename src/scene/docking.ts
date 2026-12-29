import * as T from 'three/webgpu';
import { Fn, float, mix, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mottle } from './daylight';
import { MOUTH } from './destroyer';
import { fiery, orbit, plated, shipShade } from './heavens';
import { Pelican } from './pelican';
import { smooth } from './planet';

/**
 * Your ship from outside while the squad comes home: Frank flies in from the planet, turns in front of the hangar,
 * glides in and the door rolls down behind him. It plays while the hangar is built, so it has to be cheap: the
 * ship is one mesh, the planet is one shader, and nothing in here casts a shadow.
 */

/** Seconds: Frank passes you, stops in front of the way in, is through it, stands, and the door is down. */
export const DOCK = { near: 0.9, stop: 4.3, inside: 6.6, stands: 7.1, shut: 8.3, end: 8.7 };
/** Meters to the ship's own measure. */
const SMALL = 0.062;
/** The sun is on the side that you see. */
const SUN = new T.Vector3(0.66, 0.5, -0.3).normalize();
const { x: X, y: Y, z: Z, half: H, tall: K } = MOUTH, FLOOR = Y - K;
/** The blue of space in the picture. */
const DEEP = new T.Vector3(0.0035, 0.0085, 0.026);
/** Seconds before and after that say where he is going, so that he rolls into a turn instead of snapping into it. */
const WINDOW = 0.28;
const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z);

/** Where Frank flies, with a time for each place. Past you, along the deck, around, a stop, and in. */
const PATH: [t: number, at: T.Vector3][] = [
  [-1, V(4.9, 4.4, -23)], [0, V(4.35, 4.5, -19.4)], [1, V(3.45, 3.5, -14.2)], [2, V(3.1, 1.75, -8.6)], [3, V(3.75, 0.65, -4)], [3.7, V(4.2, 0.05, -1.1)], [DOCK.stop, V(4.12, -0.24, 0.5)], [4.9, V(3.95, -0.3, 0.36)],
  [5.7, V(3.05, -0.4, 0.43)], [DOCK.inside, V(1.78, -0.45, Z)], [DOCK.stands, V(1.72, FLOOR + 0.075, Z)], [30, V(1.72, FLOOR + 0.075, Z)],
];
/** Where you are and where you look: over the bow first, and then down to the way in. */
const EYE: [t: number, eye: T.Vector3, to: T.Vector3][] = [
  [0, V(5.6, 7.4, -21.6), V(0.35, 0.5, -4.6)], [1.8, V(5.3, 5.6, -16.2), V(1.0, 0.35, -2.7)], [4.2, V(6.35, 2.1, -7.6), V(3, -0.1, 0.3)], [6.4, V(6.15, 0.8, -2.5), V(2.1, -0.25, 0.36)], [9, V(6.25, 0.72, -1.45), V(1.85, -0.2, 0.36)], [40, V(8.6, 2.2, -4.2), V(1.6, 0, 0)],
];
/** Smoothly through a list of places. */
function along<R extends [number, ...T.Vector3[]]>(list: R[], n: number, t: number, out: T.Vector3): T.Vector3 {
  const last = list.length - 1; let i = 0; while (i < last - 1 && t >= list[i + 1][0]) i++;
  const p = (k: number) => list[Math.max(0, Math.min(last, k))], q = (k: number) => p(k)[n] as T.Vector3, [a, b] = [p(i)[0], p(i + 1)[0]], d = b - a, k = Math.max(0, Math.min(1, (t - a) / d));
  const slope = (j: number) => { const l = p(j - 1), r = p(j + 1), gap = r[0] - l[0]; return j <= 0 || j >= last ? V(0, 0, 0) : (r[n] as T.Vector3).clone().sub(l[n] as T.Vector3).multiplyScalar(d / gap); };
  const k2 = k * k, k3 = k2 * k;
  return out.set(0, 0, 0).addScaledVector(q(i), 2 * k3 - 3 * k2 + 1).addScaledVector(slope(i), k3 - 2 * k2 + k).addScaledVector(q(i + 1), 3 * k2 - 2 * k3).addScaledVector(slope(i + 1), k3 - k2);
}

export class Docking {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(46, 1, 0.05, 4000);
  private sky = orbit(SUN, 0.9);
  private craft = new Pelican();
  private shut = uniform(0);
  private warn = uniform(0);
  private glow = uniform(1);
  private lamp = uniform(0);
  private beads: { m: T.Mesh; n: number; s: number }[] = [];
  private puffs: { m: T.Mesh; seen: T.UniformNode<'float', number> }[] = [];
  /** The planet they come from. */
  biome: string | null = null;

  constructor() {
    const { scene, sky, craft } = this, ship = sky.hull();
    sky.dome.rotation.y = Math.PI; // its seam is behind you
    scene.add(sky.dome, ship, craft.group);
    craft.dress((near) => { const m = new T.MeshBasicNodeMaterial(); m.fragmentNode = plated(SUN, { size: 5, near, shade: shipShade(SUN), at: positionWorld }); return m; }); // the ship throws its shadow on him too
    craft.group.scale.setScalar(SMALL);

    // The door: it rolls down in front of the light, so that is all you see of what is behind it.
    const door = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
    door.fragmentNode = Fn(() => {
      const edge = float(Y + K).sub(this.shut.mul(K * 2)), up = positionWorld.y.sub(edge); up.lessThan(0).discard();
      const rib = up.div(0.062).fract(), body = vec3(0.17, 0.18, 0.2).mul(smoothstep(0, 0.5, rib).mul(smoothstep(1, 0.86, rib)).mul(0.75).add(0.3)), hazard = smoothstep(0.46, 0.54, positionWorld.z.add(up).div(0.13).fract().sub(0.5).abs().mul(2));
      return vec4(mix(mix(vec3(0.7, 0.46, 0.02), vec3(0.03), hazard), body, smoothstep(0.085, 0.09, up)).mul(texture(mottle, positionWorld.zy.mul(0.9)).r.mul(0.7).add(0.65)), 1);
    })();
    const leaf = new T.Mesh(new T.PlaneGeometry(H * 2, K * 2).rotateY(Math.PI / 2).translate(X - 0.05, Y, Z), door); scene.add(leaf);

    // The light that comes out: a glow around the way in, and a beam over the first few meters of the way.
    const halo = fiery(new T.MeshBasicNodeMaterial({ side: T.DoubleSide })); halo.fragmentNode = Fn(() => { const q = uv().sub(0.5).mul(vec2(4.4, 3.4)), off = vec2(q.x.abs().sub(H).max(0), q.y.abs().sub(K).max(0)).length(); return vec4(vec3(0.17, 0.27, 0.55).mul(off.mul(-5).exp()).mul(smoothstep(0, 0.04, off)).mul(0.34).mul(this.glow), 0); })();
    const h = new T.Mesh(new T.PlaneGeometry(4.4, 3.4).rotateY(Math.PI / 2).translate(X + 0.06, Y, Z), halo); h.renderOrder = 4; scene.add(h);
    const beam = fiery(new T.MeshBasicNodeMaterial({ side: T.DoubleSide })); beam.fragmentNode = Fn(() => { const out = uv().x, side = uv().y.sub(0.5).abs().mul(2); return vec4(vec3(0.4, 0.55, 1).mul(out.oneMinus().pow(2)).mul(smoothstep(1, 0.35, side)).mul(0.05).mul(this.glow), 0); })();
    for (const q of [-1, 0, 1]) { const g = new T.PlaneGeometry(2.1, K * 1.9).translate(1.05, 0, 0).rotateY(-q * 0.13).translate(X, Y, Z + q * H * 0.55), m = new T.Mesh(g, beam); m.renderOrder = 5; scene.add(m); }

    // Lights along the way in that run toward it, and one big one on each side that turns while the door moves.
    const ball = new T.SphereGeometry(0.011, 8, 6);
    for (let n = 0; n < 4; n++) for (const s of [-1, 1]) { const m = new T.Mesh(ball, fiery(new T.MeshBasicNodeMaterial())); m.position.set(X + 0.16 + n * 0.42, Y - K - 0.02 - n * 0.015, Z + s * (H + 0.02 + n * 0.05)); scene.add(m); this.beads.push({ m, n, s }); }
    const spin = new T.MeshBasicNodeMaterial(); spin.colorNode = mix(vec3(0.2, 0.07, 0.01), vec3(6, 2.1, 0.22), this.warn);
    for (const s of [-1, 1]) { const m = new T.Mesh(new T.SphereGeometry(0.036, 12, 10), spin); m.position.set(X + 0.05, Y + K + 0.1, Z + s * (H + 0.06)); scene.add(m); }

    const dark = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); dark.fragmentNode = Fn(() => vec4(vec3(0.004, 0.006, 0.012), smoothstep(1, 0.25, uv().sub(0.5).length().mul(2)).mul(this.under)))();
    this.shade = new T.Mesh(new T.PlaneGeometry(1.15, 0.95).rotateX(-Math.PI / 2), dark); this.shade.renderOrder = 6; scene.add(this.shade);

    // What he looks with: a lamp on the nose, and small puffs from the side while he lines it up.
    const flare = fiery(new T.MeshBasicNodeMaterial({ side: T.DoubleSide })); flare.fragmentNode = Fn(() => { const r = uv().sub(0.5).length().mul(2); return vec4(vec3(1, 0.93, 0.78).mul(r.mul(-7).exp()).mul(smoothstep(1, 0.5, r)).mul(this.lamp), 0); })();
    this.light = new T.Mesh(new T.PlaneGeometry(1, 1), flare); this.light.renderOrder = 14; scene.add(this.light);
    for (let i = 0; i < 6; i++) {
      const seen = uniform(0), m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide }); m.fragmentNode = Fn(() => { const q = uv().sub(0.5), n = texture(mottle, q.mul(0.7).add(i * 0.23)).r; return vec4(vec3(0.75, 0.8, 0.9), smoothstep(0.5, 0.05, q.length().add(n.oneMinus().mul(0.3))).mul(seen)); })();
      const p = new T.Mesh(new T.PlaneGeometry(1, 1), m); p.renderOrder = 13; scene.add(p); this.puffs.push({ m: p, seen });
    }
  }
  private light: T.Mesh;
  private shade: T.Mesh;
  /** How dark it is under him: it comes in with him and gets sharper as he comes down. */
  private under = uniform(0);

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 46 : 32;
    this.camera.updateProjectionMatrix();
  }

  private at = V(0, 0, 0); private was = V(0, 0, 0); private then = V(0, 0, 0); private to = V(0, 0, 0);
  /** `t` seconds in. After the end it only drifts, for as long as it takes. */
  update(t: number, still = false): void {
    const { craft, camera, sky, at, was, then } = this;
    sky.hold(t, { biome: this.biome, high: 0.15, dust: 0.05, from: 0.45, blue: DEEP, tall: 0.6 });
    along(EYE, 1, still ? 5 : t, camera.position); along(EYE, 2, still ? 5 : t, this.to); camera.lookAt(this.to);
    sky.dome.position.copy(camera.position);

    // Frank. His nose follows the way he goes until he stops, and then it points into the ship. He leans into every turn.
    along(PATH, 1, t, at); along(PATH, 1, t - WINDOW, was); along(PATH, 1, t + WINDOW, then);
    const way = then.clone().sub(was).divideScalar(2 * WINDOW), push = then.clone().sub(at).sub(at.clone().sub(was)).divideScalar(WINDOW * WINDOW), line = smooth(2.7, DOCK.stop - 0.1, t), fast = (Math.atan2(-way.x, -way.z) + 2 * Math.PI) % (2 * Math.PI), nose = Math.PI / 2; // looking at -x
    let yaw = fast + (nose - fast) * line; const over = still ? 0 : smooth(-0.05, 0.25, t - DOCK.stop + 0.2) * Math.exp(-Math.max(0, t - DOCK.stop + 0.2) * 2.4) * Math.sin(Math.max(0, t - DOCK.stop + 0.2) * 6.2); yaw += 0.17 * over;
    const right = V(Math.cos(yaw), 0, -Math.sin(yaw)), ahead = V(-Math.sin(yaw), 0, -Math.cos(yaw)), calm = 1 - smooth(DOCK.inside, DOCK.stands, t);
    const g = craft.group; g.position.copy(at); g.position.y += still ? 0 : (0.014 * Math.sin(t * 2.7) + 0.008 * Math.sin(t * 6.1)) * calm;
    g.rotation.set((Math.max(-0.4, Math.min(0.4, -push.dot(ahead) * 0.05)) + 0.05 * way.y) * calm, yaw, (Math.max(-0.6, Math.min(0.6, -push.dot(right) * 0.09)) - 0.16 * over) * calm);
    const hover = smooth(1.5, DOCK.stop - 0.5, t);
    craft.pose(hover, still ? 0 : 0.1 * over, (1.5 - 0.7 * hover) * (1 - smooth(DOCK.stands - 0.1, DOCK.stands + 0.5, t)));
    this.under.value = 0.85 * (1 - smooth(X - 0.1, X + 0.5, at.x)) * (1 - 0.55 * smooth(0.05, 0.35, at.y - FLOOR)); this.shade.position.set(Math.min(at.x, X - 0.6), FLOOR + 0.008, at.z);
    this.lamp.value = smooth(2.2, 3, t) * (1 - smooth(DOCK.stands, DOCK.stands + 0.4, t));
    this.light.position.set(0, -1.1, -7.6).multiplyScalar(SMALL).applyQuaternion(g.quaternion).add(g.position); this.light.quaternion.copy(camera.quaternion); this.light.scale.setScalar(0.5 + 0.9 * Math.max(0, camera.position.clone().sub(g.position).normalize().dot(ahead)));

    this.shut.value = smooth(DOCK.stands + 0.1, DOCK.shut, t); this.glow.value = 1 - this.shut.value;
    const moving = t > DOCK.stop - 0.4 && t < DOCK.shut + 0.2; this.warn.value = moving ? (still ? 1 : 0.5 + 0.5 * Math.sin(t * 9)) : 0;
    for (const { m, n } of this.beads) { const k = still ? 0.6 : Math.max(0, 1 - ((t * 1.7 + n / 4) % 1) * 2.4), on = 1 - smooth(DOCK.inside - 0.7, DOCK.inside, t); (m.material as T.MeshBasicNodeMaterial).color.setRGB(6 * k * on, 2.7 * k * on, 0.45 * k * on); m.visible = k * on > 0.01; }
    this.puffs.forEach(({ m, seen }, i) => {
      const from = DOCK.stop - 0.12 + Math.floor(i / 2) * 0.42, age = t - from, side = i % 4 < 2 ? 1 : -1; m.visible = !still && age > 0 && age < 0.6;
      if (!m.visible) return;
      m.position.set(side * (6.2 + age * 16), 1.2 + (i % 2) * 1.1, 0.6 + (i % 2) * 1.4).multiplyScalar(SMALL).applyQuaternion(g.quaternion).add(g.position); m.quaternion.copy(camera.quaternion); m.scale.setScalar(0.1 + age * 0.75); seen.value = 0.5 * (1 - age / 0.6) ** 1.6;
    });
  }

  /** Everything at once, so that all of it gets built. */
  showEverything(): void { this.update(DOCK.stands + 0.6); for (const { m } of this.puffs) m.visible = true; this.scene.traverse((o) => { o.frustumCulled = false; }); }
  dispose(): void { this.scene.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); (o.material as T.Material).dispose(); } }); }
}
