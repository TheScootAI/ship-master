import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GunKind } from '../game/parry';
import { AXIS, Autocannon, LONG } from './autocannon';
import { drum } from './emplacement';
import * as flame from './flamesentry';
import { block, kit } from './gear';
import * as laser from './lasersentry';
import { Batch, type Coat } from './paint';
import * as rocket from './rocketsentry';
import { GUN, Sentry } from './sentry';

// The ship's own sentries as they stand around the shield test, all from the models they have elsewhere, and all about chest high.

const DARK: Coat = { hex: 0x2f3437, rough: 0.5, metal: 0.45, worn: 1 }, STEEL: Coat = { hex: 0xa9afb0, rough: 0.3, metal: 0.9 }, BLACK: Coat = { hex: 0x141718, rough: 0.7, metal: 0.2 }, YELLOW: Coat = { hex: 0xd6a81c, rough: 0.5, metal: 0.1 };
/** What stands still, what turns, and what tips as well, the last two around a spot `up` over the floor. The shot leaves at `muzzle`, in the frame of the head, toward -z. */
export interface RingGun { foot: T.BufferGeometry; yoke: T.BufferGeometry; head: T.BufferGeometry; /** When it has a paint of its own. */ paint?: T.Material; up: number; muzzle: T.Vector3 }

export function ringGuns(): Record<GunKind, RingGun> {
  const mg = new Sentry(kit()).shapes(), k = 0.385, up = GUN.up * k, at = { foot: mg.foot.scale(k, k, k), yoke: mg.yoke.scale(k, k, k).translate(0, -up, 0) };
  const L = 1.75, high = 0.56, post = new Batch(); post.add({ ...DARK, hex: 0x596064, metal: 0.3 }, drum([[0.44, 0], [0.44, 0.04], [0.4, 0.07], [0.3, 0.1], [0.27, 0.18], [0.16, 0.22], [0, 0.22]], 8), drum([[0.13, 0.2], [0.13, high]], 28)); post.add(STEEL, drum([[0.095, 0.5], [0.095, high + 0.06]], 24)); post.add(YELLOW, drum([[0.132, 0.42], [0.132, 0.46]], 28)); for (let i = 0; i < 4; i++) post.add(BLACK, block(0, 0.075, 0.33, 0.16, 0.05, 0.12, 0.01).rotateY((i * Math.PI) / 2 + 0.4));
  const neck = new Batch(); neck.add(DARK, drum([[0.17, -0.1], [0.19, -0.08], [0.19, -0.03], [0.17, -0.02], [0, -0.02]], 30).translate(0, -0.08 * L, 0)); const beam = mergeGeometries([laser.yoke(), laser.barrel()]).translate(0, 0, -laser.TURNS).scale(L, L, L);
  // The autocannon is as long as a car, which is too long in here: the middle of its barrel stays at home.
  const ac = new Autocannon(), q = 0.72, cut = 1.55, bits = (o: T.Object3D, y: number, short = false) => { const found: T.Mesh[] = []; o.traverse((m) => { if (m instanceof T.Mesh && !(o === ac.turns && ac.tips.getObjectById(m.id))) found.push(m); }); const g = found[0].geometry.clone(), at = g.attributes.position; if (short) for (let i = 0; i < at.count; i++) if (at.getZ(i) > 2.3) at.setZ(i, at.getZ(i) - cut); return { g: g.translate(0, y, 0).rotateY(Math.PI).scale(q, q, q), m: found[0].material as T.Material }; }, [low, mid, top] = [bits(ac.foot, 0), bits(ac.turns, -AXIS), bits(ac.tips, 0, true)];
  const R = 0.8, turn = (g: T.BufferGeometry, y = 0) => g.translate(0, -y, 0).rotateY(Math.PI).scale(R, R, R), tray = mergeGeometries([rocket.cradleShape(), rocket.trayShape(), ...Array.from({ length: 16 }, (_, i) => { const [x, y] = rocket.tube(i); return rocket.tipShape().translate(x, y, rocket.MUZZLE.z); })]);
  return {
    machinegun: { ...at, head: mg.gun.scale(k, k, k), up, muzzle: new T.Vector3(0, 0.05 * k, -GUN.out * k) },
    laser: { foot: post.build(), yoke: neck.build(), head: beam, up: high + 0.145, muzzle: new T.Vector3(0, 0, -(laser.LONG + laser.TURNS) * L) },
    flame: { foot: flame.foot(), yoke: flame.yoke(), head: flame.head(), up: flame.UP, muzzle: new T.Vector3(...flame.MUZZLE) },
    autocannon: { foot: low.g, yoke: mid.g, head: top.g, paint: low.m, up: AXIS * q, muzzle: new T.Vector3(0, 0, -(LONG - cut) * q) },
    rocket: { foot: turn(rocket.footShape()), yoke: turn(rocket.headShape(), rocket.TOP.y), head: turn(tray), up: rocket.TOP.y * R, muzzle: new T.Vector3(0, 0, -rocket.MUZZLE.z * R) },
  };
}
