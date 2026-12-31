import * as T from 'three/webgpu';
import { uniform } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Person } from './crew';
import { demolition } from './demolition';
import { RIG, TORSO, cowl, mirrored, scarf, type Suit } from './forms';
import { kodiak } from './kodiak';
import { Batch, coating } from './paint';
import type { Palette } from './people';
import { scout } from './scout';
import { shadow } from './shadow';

// Who has an outfit of their own, and how it gets to the places where they have another body than on the lift.

export const SUITS: Readonly<Record<string, Suit>> = { Axeboy: kodiak, Ballgame68: demolition, Almo: scout, UncleBob: shadow };
const kept = new Map<string, T.BufferGeometry>(), once = (key: string, make: () => T.BufferGeometry) => { let g = kept.get(key); if (!g) kept.set(key, (g = make())); return g; };
const part = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
/** Somebody's helmet by itself. The neck is at zero, it is 0.3 high, and it faces +z. */
export function helmetOf(name: string): T.Group {
  const suit = SUITS[name], all = new T.Group();
  if (!kept.has(name + ' helmet')) { const b = new Batch(), g = new Batch(); suit.helmet(b, g); kept.set(name + ' helmet', b.build()); kept.set(name + ' glass', g.build()); }
  all.add(part(kept.get(name + ' helmet')!, coating(false)), part(kept.get(name + ' glass')!, mirrored(suit.visor))); return all;
}
/** The armor over their chest and shoulders, in the measures of the chest of `Trooper`: over other clothes, or `whole`, with sleeves and a neck in it. */
export function chestOf(name: string, whole = false): T.Mesh {
  return part(once(name + whole, () => {
    const suit = SUITS[name], b = new Batch(); suit.chest(b, false);
    if (whole) { b.add(suit.cloth, TORSO.tube(-0.1, 0.38, 16, 40, 0.004)); b.add(suit.neck, TORSO.tube(0.375, 0.6, 8, 40)); }
    return mergeGeometries([b.build(), ...[-1, 1].map((s) => { const p = new Batch(); suit.pad(p, s, whole); if (whole) suit.arm(s, p, new Batch(), new Batch()); return p.build().translate(s * RIG.shoulder[0], RIG.shoulder[1], RIG.shoulder[2]); })])!;
  }), coating(false));
}
/** The cape around a neck, in any color. */
export function shawl(hex: number): T.Mesh { const c = new T.Color(hex); return new T.Mesh(cowl(), scarf(uniform(new T.Vector3(c.r, c.g, c.b)))); }

/** How big a helmet is and how high it sits on `caped` and on `soldier`. */
export const ON_CAPED = [1.12, -0.03] as const, ON_SOLDIER = [1.12, -0.04] as const;
/** For a squad that looks alike: whoever has an outfit of their own gets the helmet, the armor and the colors of it, and everybody else keeps what they have. */
export class Favorites {
  private own: Palette[];
  private kits = Object.keys(SUITS).map((name) => ({ name, top: helmetOf(name), plates: chestOf(name), palette: SUITS[name].palette }));
  constructor(private squad: Person[], scale: number, y: number) {
    this.own = squad.map((p) => p.colors);
    for (const { top, plates, palette } of this.kits) {
      squad.forEach((p, i) => { p.wear({ ...this.own[i], ...palette }); }); // so all of them are ready
      top.rotation.y = plates.rotation.y = Math.PI; top.scale.setScalar(scale); top.position.y = y; plates.scale.set(1.06, 1.04, 1.06); plates.position.set(0, 0.035, -0.012);
    }
    this.wear(Object.keys(SUITS)); // also seen by whoever warms the place up
  }
  /** Who stands where. */
  wear(names: readonly string[]): void {
    this.squad.forEach((p, i) => {
      const kit = this.kits.find((k) => k.name === names[i]); p.wear(kit ? { ...this.own[i], ...kit.palette } : this.own[i]);
      for (const { top, plates } of this.kits) { top.parent === p.head && top.removeFromParent(); plates.parent === p.head.parent && plates.removeFromParent(); }
      for (const o of p.head.children) o.visible = !kit; for (const o of p.head.parent!.children) if (o.userData.usual) o.visible = !kit;
    });
    for (const { name, top, plates } of this.kits) { // whoever is not here stays in the place, hidden, so that it is cleared away with it
      const at = names.indexOf(name), on = this.squad[Math.max(0, at)].head; top.visible = plates.visible = at >= 0; on.add(top); on.parent!.add(plates);
    }
  }
}
