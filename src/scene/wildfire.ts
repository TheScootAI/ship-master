import * as T from 'three/webgpu';
import { Fn, mix, positionWorld, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { NapalmRun } from '../game/napalm';
import { mottle } from './daylight';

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
      // Two layers of noise, drawn out the way flames lean and racing up through each other, each pushed about by a slow third.
      const at = positionWorld.xz, push = texture(mottle, at.add(vec2(time.mul(0.7), time.mul(1.6))).div(38)).rg.sub(0.5);
      const flames = (size: number, rise: number, bend: number) => texture(mottle, vec2(at.x.div(size), at.y.add(time.mul(rise)).div(size * 2.3)).add(push.mul(bend)));
      const tall = flames(19, 6, 0.34).r, small = flames(9, 9.5, 0.5).g;
      // The edge is torn by the same flames.
      const edge = (x: number, y: number) => texture(this.map, uv().add(push.mul(0.07)).add(vec2(x, y).div(CELLS))).r;
      const body = edge(1.3, 0.5).add(edge(-0.5, 1.3)).add(edge(-1.3, -0.5)).add(edge(0.5, -1.3)).div(4);
      const fuel = smoothstep(0.06, 0.72, body.add(tall.sub(0.5).mul(0.9))).mul(smoothstep(0.02, 0.3, body));
      const hot = tall.mul(small).mul(3).add(push.x.mul(0.45)).sub(0.14).mul(fuel);
      const color = mix(vec3(0.42, 0.045, 0.008), mix(vec3(1.15, 0.27, 0.025), vec3(1.9, 1.05, 0.36), smoothstep(0.72, 1.15, hot)), smoothstep(0.3, 0.72, hot));
      const cover = fuel.mul(0.68); // it hides most of the ground, or a pale road would shine through
      return vec4(color.mul(smoothstep(0.08, 0.42, hot)).add(vec3(0.13, 0.018, 0.003).mul(fuel)).div(cover.max(0.01)), cover);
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
