import * as T from 'three/webgpu';
import { uniform, vec3 } from 'three/tsl';
import { Face, Person } from './crew';
import { drum } from './emplacement';
import { Form, RIG, TORSO, flank, pair, type Edge } from './forms';
import { SLAB } from './kodiak';
import { Batch, coating, type Coat } from './paint';

// General Brasch, after his poster on the Helldivers Wiki: cropped hair, a high collar, a long coat under brown-gray plates
// with yellow edges, and never without a cigar. One meter is one unit, feet at zero, facing away from you like everybody (toward -z).

const PLATE: Coat = { hex: 0x857972, rough: 0.42, metal: 0.4, scale: 0.35, worn: 0.35 }, DEEP: Coat = { hex: 0x2b2a2e, rough: 0.5, metal: 0.3, scale: 0.35, worn: 0.2 }, GOLD: Coat = { hex: 0xe0bd2a, rough: 0.4, metal: 0.25, scale: 0.35 };
/** Where the cigar sits between his teeth, in the frame of his head, and how long it is. */
export const TEETH = new T.Vector3(-0.018, 0.047, -0.128), ROLL = 0.15;

export class Brasch {
  readonly body = new T.Group();
  readonly person = new Person(1, false, true);
  readonly face = new Face(0x3a332c, false, 1, 1.1, 5);
  readonly cigar = new T.Group();
  /** How bright it glows, 0 to 1. */
  readonly ember = uniform(0.3);
  private tip = new T.Object3D();

  constructor() {
    const { person: p, body, cigar } = this;
    p.head.add(this.face.group); p.bare(); body.add(p.body); body.rotation.order = 'YXZ';
    p.wear({ coat: { hex: 0x6a5d56, rough: 0.86 }, suit: { hex: 0x45424a, rough: 0.9 }, trim: { hex: 0xd9b52a, rough: 0.5 }, dark: { hex: 0x1d1c1f, rough: 0.5 }, glove: { hex: 0x211f20, rough: 0.55 }, cuffs: { hex: 0x5a504b, rough: 0.5 } });
    const armor = new T.Mesh(this.plates(), coating(false)); armor.castShadow = armor.receiveShadow = true; armor.rotation.y = Math.PI; armor.scale.set(1.17, 1.05, 1.3); armor.position.set(0, 0.03, -0.004); p.head.parent!.add(armor);

    // The cigar. Its zero is the end between his teeth, and it points ahead.
    const b = new Batch(), along = (steps: [number, number][]) => drum(steps.map(([z, r]) => [r, z] as [number, number]), 14).rotateX(-Math.PI / 2);
    b.add({ hex: 0x5a3216, rough: 0.8, metal: 0 }, along([[0, 0], [0, 0.011], [0.02, 0.0145], [ROLL - 0.026, 0.0145]])); b.add({ hex: 0xd8a51c, rough: 0.4, metal: 0.4 }, along([[0.034, 0.0148], [0.034, 0.0156], [0.05, 0.0156], [0.05, 0.0148]])); b.add({ hex: 0xa8a49c, rough: 1, metal: 0 }, along([[ROLL - 0.026, 0.0147], [ROLL - 0.012, 0.0142], [ROLL - 0.006, 0.011]]));
    const roll = new T.Mesh(b.build(), coating(false)); roll.castShadow = true; cigar.add(roll);
    const m = new T.MeshBasicNodeMaterial(); m.colorNode = vec3(1.2, 0.16, 0.02).mul(this.ember.mul(7).add(1.6));
    const glow = new T.Mesh(new T.SphereGeometry(0.0125, 12, 8).scale(1, 1, 0.7), m); glow.position.z = -ROLL + 0.004; cigar.add(glow); this.tip.position.z = -ROLL; cigar.add(this.tip);
    body.add(cigar); this.smokes();
  }

  private plates(): T.BufferGeometry {
    const b = new Batch(), out = (l: Edge, r: Edge, s: number): [Edge, Edge] => flank(s, (k) => Math.PI / 2 + (typeof l === 'number' ? l : l(k)), (k) => Math.PI / 2 + (typeof r === 'number' ? r : r(k)));
    // Two halves over the chest that lean toward the middle, and a yellow line under them.
    b.add(DEEP, TORSO.plate(0.06, 0.4, -1.5, 1.5, 0.014, { n: 8, m: 22, soft: 0.005 }));
    b.add(PLATE, ...pair((s) => [TORSO.plate((k) => 0.2 - 0.05 * (s > 0 ? 1 - k : k), 0.372, ...flank(s, 0.05, (k) => 1.12 - 0.25 * k), 0.034, { n: 9, m: 11, soft: 0.007 }), TORSO.plate(0.085, (k) => 0.18 - 0.05 * (s > 0 ? 1 - k : k), ...flank(s, 0.09, 0.8), 0.026, { n: 5, m: 9, soft: 0.005 })]));
    b.add(GOLD, ...pair((s) => [TORSO.plate((k) => 0.187 - 0.05 * (s > 0 ? 1 - k : k), (k) => 0.199 - 0.05 * (s > 0 ? 1 - k : k), ...flank(s, 0.05, 1.12), 0.038, { n: 1, m: 12, soft: 0.001 }), TORSO.plate(0.19, 0.37, ...flank(s, (k) => 1.1 - 0.25 * k, (k) => 1.15 - 0.25 * k), 0.036, { n: 6, m: 1, soft: 0.001 })]));
    b.add(PLATE, TORSO.plate(0.12, 0.4, Math.PI - 1.3, Math.PI + 1.3, 0.024, { n: 8, m: 16, soft: 0.006 }));
    // What he got for the first war, and for the one before that.
    [0xc8311e, 0x2c66b8, 0xe8e4d6, 0x3d8a3a].forEach((hex, i) => { b.add({ hex, rough: 0.7, metal: 0, scale: 0.35 }, TORSO.plate(0.318, 0.336, 0.2 + i * 0.11, 0.3 + i * 0.11, 0.045, { n: 1, m: 2, soft: 0.001 })); });
    b.add(GOLD, TORSO.plate(0.296, 0.312, 0.2, 0.63, 0.045, { n: 1, m: 6, soft: 0.001 }));
    // Slabs on the shoulders, with the same yellow edge.
    for (const s of [-1, 1]) {
      const p = [DEEP, PLATE, GOLD, GOLD], g = [SLAB.plate(-0.146, -0.05, ...out(-1.2, 1.2, s), 0.006, { n: 4, m: 14, soft: 0.004 }), SLAB.plate(-0.095, 0.11, ...out(-1.7, 1.7, s), 0.016, { n: 11, m: 22, soft: 0.007 }), SLAB.plate(-0.108, -0.093, ...out(-1.7, 1.7, s), 0.018, { n: 1, m: 22, soft: 0.001 }), SLAB.plate(-0.02, 0.05, ...out(-0.12, 0.12, s), 0.021, { n: 3, m: 3, soft: 0.002 })];
      g.forEach((q, i) => b.add(p[i], q.translate(s * RIG.shoulder[0] * 0.92, RIG.shoulder[1] + 0.012, 0)));
    }
    // A collar that stands up.
    const collar = new Form([[0.42, 0.105, 0.09, 0.098], [0.47, 0.083, 0.08, 0.088], [0.525, 0.079, 0.082, 0.09]]);
    b.add({ hex: 0x3a3331, rough: 0.8, metal: 0, scale: 0.35 }, collar.plate(0.425, 0.522, 0.12, 2 * Math.PI - 0.12, 0.004, { n: 6, m: 30, soft: 0.003 })); b.add(GOLD, collar.plate(0.516, 0.525, 0.12, 2 * Math.PI - 0.12, 0.006, { n: 1, m: 30, soft: 0.001 }));
    return b.build();
  }

  /** Between his teeth. `talk` 0 to 1 makes it bob. */
  smokes(talk = 0, t = 0): void {
    const { cigar, person: p } = this; p.head.add(cigar);
    cigar.position.copy(TEETH); cigar.rotation.set(0.06 + 0.12 * talk * Math.sin(t * 13), 0.85, 0);
  }
  /** The further away, the bigger the cigar, or nobody would see it coming. */
  far(away: number): void { this.cigar.scale.setScalar(1.5 + 0.085 * Math.min(12, away)); }
  /** Between the fingers of his right hand, which is at `at` in the world: it points down and ahead. */
  offers(at: T.Vector3, down: number): void { const { cigar, body } = this; body.add(cigar); body.updateWorldMatrix(true, false); cigar.position.copy(body.worldToLocal(at.clone())); cigar.rotation.set(-down, 0, 0); }
  /** Where it glows, in the world. */
  end(out = new T.Vector3()): T.Vector3 { this.tip.updateWorldMatrix(true, false); return this.tip.getWorldPosition(out); }
}
