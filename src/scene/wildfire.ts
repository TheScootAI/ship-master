import * as T from 'three/webgpu';
import { Fn, mix, positionWorld, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { NapalmRun } from '../game/napalm';
import { billow, mottle } from './daylight';

const CELLS = 56; // the most a side of the burning square can have
const FLARES = 0.3; // seconds a spot takes to burn at full height

/**
 * The napalm's fire: one sheet laid over the ground, however much of it burns.
 * A small picture says where, and the flames are cut out of moving noise.
 */
export class Wildfire {
  private heat = new Uint8Array(CELLS * CELLS);
  private map = new T.DataTexture(this.heat, CELLS, CELLS, T.RedFormat);
  readonly mesh: T.Mesh<T.PlaneGeometry>;

  constructor() {
    this.map.magFilter = this.map.minFilter = T.LinearFilter;
    this.map.unpackAlignment = 1;
    this.map.needsUpdate = true;
    const m = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    m.fragmentNode = Fn(() => {
      // Fire from above: lumps that boil up and slide with the wind, with dark smoke in the cracks between them. Two sizes, each pushed about by slow noise.
      const at = positionWorld.xz, wind = vec2(time.mul(-1.1), time.mul(1.9)), push = texture(mottle, at.add(wind.mul(0.6)).div(31)).rg.sub(0.5), quick = texture(mottle, at.add(wind.mul(2.3)).div(11)).gr.sub(0.5);
      const big = texture(billow, at.add(wind).div(17).add(push.mul(0.22))), small = texture(billow, vec2(at.y, at.x).add(wind.yx.mul(2.1)).div(8.3).add(quick.mul(0.2))), lump = big.b.mul(0.58).add(small.b.mul(0.42)), lick = texture(mottle, vec2(at.x.div(5), at.y.add(time.mul(9)).div(13)).add(push.mul(0.5))).g;
      // The edge is torn by the same flames.
      const edge = (x: number, y: number) => texture(this.map, uv().add(push.mul(0.07)).add(quick.mul(0.02)).add(vec2(x, y).div(CELLS))).r;
      const body = edge(1.3, 0.5).add(edge(-0.5, 1.3)).add(edge(-1.3, -0.5)).add(edge(0.5, -1.3)).div(4);
      const fuel = smoothstep(0.1, 0.62, body.add(lump.sub(0.5).mul(0.8)).add(lick.sub(0.5).mul(0.4))).mul(smoothstep(0.02, 0.3, body));
      const hot = lump.mul(1.5).add(lick.sub(0.5).mul(0.8)).add(push.x.mul(1.1)).sub(0.52).mul(fuel);
      // Where the fuel is nearly gone the flames open up, and the ground glows between them.
      const gap = smoothstep(0.46, 0.3, texture(mottle, at.add(wind.mul(0.22)).div(23)).r.mul(0.6).add(big.b.mul(0.4))).mul(fuel), spark = smoothstep(0.8, 0.95, texture(mottle, at.div(1.9).add(quick.mul(0.12))).g).mul(texture(mottle, at.div(7).add(time.mul(0.11))).r);
      const color = mix(vec3(0.3, 0.03, 0.006), mix(vec3(1.25, 0.27, 0.022), vec3(2, 1.05, 0.34), smoothstep(0.7, 1.1, hot)), smoothstep(0.26, 0.66, hot));
      // It lights the ground well beyond its edge.
      const wide = edge(4.5, 1.5).add(edge(-1.5, 4.5)).add(edge(-4.5, -1.5)).add(edge(1.5, -4.5)).div(4), light = wide.mul(fuel.oneMinus()).mul(lick.mul(0.5).add(0.6));
      const cover = fuel.mul(gap.mul(-0.55).add(0.8)).max(light.mul(0.16)); // it hides most of the ground, or a pale road would shine through
      return vec4(color.mul(smoothstep(0.08, 0.42, hot)).mul(gap.mul(-0.8).add(1)).add(vec3(0.13, 0.018, 0.003).mul(fuel)).add(vec3(2.2, 0.55, 0.06).mul(spark).mul(fuel)).add(vec3(0.2, 0.052, 0.008).mul(light)).div(cover.max(0.01)), cover);
    })();
    this.mesh = new T.Mesh(new T.PlaneGeometry(CELLS, CELLS, CELLS, CELLS).rotateX(-Math.PI / 2), m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
  }

  /** Lays the sheet over this run's circle. */
  begin(run: NapalmRun, heightAt: (x: number, z: number) => number): void {
    this.heat.fill(0);
    this.map.needsUpdate = true;
    const p = this.mesh.geometry.attributes.position as T.BufferAttribute, x = run.corner.x - run.width / 2 + CELLS / 2, z = run.corner.y - run.height / 2 + CELLS / 2;
    this.mesh.position.set(x, 0, z);
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(x + p.getX(i), z + p.getZ(i)) + 0.55);
    p.needsUpdate = true;
  }

  update(run: NapalmRun): void {
    this.mesh.visible = run.landed.length > 0;
    let changed = false;
    for (let j = 0; j < run.side; j++) for (let i = 0; i < run.side; i++) {
      const k = (CELLS - 1 - j) * CELLS + i, v = Math.max(0, Math.min(1, (run.time - run.lit[j * run.side + i]) / FLARES)) * 255; // pictures start at the bottom
      if (this.heat[k] === Math.floor(v)) continue;
      this.heat[k] = v;
      changed = true;
    }
    if (changed) this.map.needsUpdate = true;
  }
}
