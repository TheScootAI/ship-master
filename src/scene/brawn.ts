import * as T from 'three/webgpu';
import { attribute, float, mix, positionGeometry, sin, smoothstep, uniform } from 'three/tsl';
import type { Person } from './crew';
import { flesh } from './people';

// Bare arms that grow: thin as a noodle at first, and in the end wider than a head. Out of the sleeve they are one skin over the bones of both arms,
// with one shape for the muscle and another one for a bent arm. In a hanging arm the front (-z) is the biceps and the back is the triceps.

/** Half of a grown arm's width, in meters, for what hangs beside it. */
export const THICK = 0.115;
const UPPER = 0.28, WRIST = -0.455, TOP = 0.075, RINGS = 46, SIDES = 26, SHOULDER = { x: 0.245, y: 1.4 };
const bump = (y: number, at: number, w: number) => Math.exp(-(((y - at) / w) ** 2)), faces = (a: number, to: number, k: number) => Math.max(0, Math.cos(a - to)) ** k;
/** How thick the arm is at a height, in one direction: 0 is out, a quarter turn is ahead. */
function thick(y: number, a: number, pump: number, flex: number): number {
  const F = Math.PI / 2, lower = Math.max(0, Math.min(1, (-0.2 - y) / 0.2)), cap = y > 0 ? Math.sqrt(Math.max(0.02, 1 - (y / TOP) ** 2)) : 1;
  let r = 0.031 - 0.003 * lower + 0.005 * bump(y, -UPPER, 0.025) + 0.02 * bump(y, 0.01, 0.05); // all elbow
  r += 1.2 * pump * (0.017 * bump(y, -0.13, 0.13) + 0.062 * bump(y, -0.155, 0.072) * faces(a, F, 1.1) + 0.056 * bump(y, -0.115, 0.082) * faces(a, -F - 0.35, 1) + 0.022 * bump(y, -0.17, 0.05) * faces(a, -F + 0.55, 2) + 0.05 * bump(y, -0.012, 0.055) * faces(a, 0, 0.7) + 0.026 * bump(y, 0, 0.05) * (faces(a, F, 1) + faces(a, -F, 1)) + 0.034 * bump(y, -0.345, 0.055) * faces(a, 0.5, 0.8) + 0.03 * bump(y, -0.35, 0.05) * faces(a, Math.PI, 0.8) + 0.008 * bump(y, -0.4, 0.07));
  r += flex * (0.036 * bump(y, -0.14, 0.055) * faces(a, F, 1.5) - 0.006 * bump(y, -0.235, 0.03) * faces(a, F, 1) + 0.01 * bump(y, -0.1, 0.06) * faces(a, -F, 1));
  return r * cap;
}

export class Brawn {
  readonly mesh: T.SkinnedMesh;
  /** How much they have been pumped up, 0 to 1 (a little more right after a rep), and how hard both are flexed. */
  readonly size = uniform(0); readonly sweat = uniform(0);
  constructor(person: Person, skin: number) {
    const shape = (pump: number, flex: number) => {
      const at: number[] = [];
      for (const s of [-1, 1]) for (let i = 0; i <= RINGS; i++) { const y = TOP + (WRIST - TOP) * (i / RINGS); for (let k = 0; k < SIDES; k++) { const a = (k / SIDES) * Math.PI * 2, r = thick(y, a, pump, flex); at.push(s * (SHOULDER.x + r * Math.cos(a) - 0.02 * Math.max(0, y) / TOP), SHOULDER.y + y, -r * Math.sin(a)); } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); return g;
    };
    const index: number[] = []; for (const h of [0, 1]) for (let i = 0; i < RINGS; i++) for (let k = 0; k < SIDES; k++) { const o = h * (RINGS + 1) * SIDES, a = o + i * SIDES + k, b = o + i * SIDES + ((k + 1) % SIDES), c = a + SIDES, d = b + SIDES; if (!h) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d); }
    const [thin, big, hard] = [shape(0, 0), shape(1, 0), shape(1, 1)]; for (const g of [thin, big, hard]) { g.setIndex(index); g.computeVertexNormals(); }
    const less = (a: T.BufferGeometry, b: T.BufferGeometry, k: string) => { const p = a.attributes[k].array as Float32Array, q = b.attributes[k].array as Float32Array; return new T.BufferAttribute(p.map((v, i) => v - q[i]), 3); };
    const n = thin.attributes.position.count, bone = new Uint8Array(n * 4), part = new Float32Array(n * 4), tone = new Float32Array(n), ramp = (a: number, b: number, v: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    for (let i = 0; i < n; i++) {
      const y = thin.attributes.position.getY(i) - SHOULDER.y, o = i < n / 2 ? 0 : 4; // the bones of each side: half a shoulder, upper arm, half an elbow, lower arm
      const sh = ramp(-0.07, 0.05, y), low = ramp(-UPPER - 0.005, -UPPER - 0.06, y), elb = ramp(-UPPER + 0.06, -UPPER + 0.005, y) * (1 - low);
      bone.set([o, o + 1, o + 2, o + 3], i * 4); part.set([sh, (1 - sh) * (1 - elb - low), elb, low], i * 4); tone[i] = 0.34 * bump(y, -UPPER, 0.035) + 0.16 * bump(y, 0, 0.06);
    }
    thin.setAttribute('skinIndex', new T.BufferAttribute(bone, 4)); thin.setAttribute('skinWeight', new T.BufferAttribute(part, 4)); thin.setAttribute('tone', new T.BufferAttribute(tone, 1));
    thin.morphTargetsRelative = true; thin.morphAttributes.position = [less(big, thin, 'position'), less(hard, big, 'position')]; thin.morphAttributes.normal = [less(big, thin, 'normal'), less(hard, big, 'normal')];
    thin.boundingSphere = new T.Sphere(new T.Vector3(0, 1.2, 0), 1.2);

    // Oil, and the veins that stand out on a big one.
    const m = flesh(skin) as T.MeshStandardNodeMaterial, p = positionGeometry, across = p.z.add(sin(p.y.mul(31)).mul(0.011)).add(sin(p.y.mul(67).add(p.x.sign())).mul(0.005)), vein = smoothstep(0.0045, 0.001, across.add(0.012).abs()).mul(smoothstep(1.02, 1.1, p.y)).mul(smoothstep(1.36, 1.3, p.y)).mul(this.size);
    m.colorNode = mix(m.colorNode as unknown as T.Node<'vec3'>, (m.colorNode as unknown as T.Node<'vec3'>).mul(0.62), vein.mul(0.55)) as never; m.roughnessNode = mix(float(0.56), float(0.3), this.sweat).add(attribute<'float'>('tone', 'float').mul(0.2));
    this.mesh = new T.SkinnedMesh(thin, m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.userData.soot = 0;
    const hang = [0, 1].flatMap((i) => { const s = i ? 1 : -1, at = new T.Matrix4().makeTranslation(-s * SHOULDER.x, -SHOULDER.y, 0), low = new T.Matrix4().makeTranslation(-s * SHOULDER.x, UPPER - SHOULDER.y, 0); return [at, at, low, low]; });
    person.body.add(this.mesh); this.mesh.bind(new T.Skeleton([...person.sleeve(0), ...person.sleeve(1)], hang), new T.Matrix4());
  }
  set(pump: number, flex: number, sweat = pump): void { const to = this.mesh.morphTargetInfluences!; to[0] = pump; to[1] = flex * pump; this.size.value = pump; this.sweat.value = sweat; }
}
