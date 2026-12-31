/* The loading screen. This is the only code that runs before the game has arrived, so it is plain
   JavaScript with nothing imported: the build pastes it into the page ahead of everything else, with
   the list of planets put in. The game talks to it through `window.ftl` (see src/boot/ftl.ts). */
(() => {
  const el = (id) => document.getElementById(id);
  const cover = el('ftl'), go = el('ftl-go'), sky = el('ftl-sky');
  const wanted = new URLSearchParams(location.search).get('planet'); // for tests and pictures
  const planets = __PLANETS__;
  const planet = planets.find((p) => p.name === wanted) || planets[Math.floor(Math.random() * planets.length)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A phone on its side. An iPhone gives a page no way to stay upright, so the game waits under #turn-back. Not a tablet, not a computer,
  // and not half of a split screen, which is about as wide as it is high.
  const tilted = window.tilted = matchMedia('(pointer: coarse) and (max-height: 500px) and (min-aspect-ratio: 13/10)');
  const tilt = () => document.documentElement.classList.toggle('tilted', tilted.matches);
  tilt(); tilted.addEventListener('change', tilt);
  const JUMP = still ? 0.35 : 2.75; // seconds from the tap to the flash

  let target = 0, shown = 0, jumpedAt = 0, ready = false, over = false;
  const ftl = window.ftl = {
    planet,
    /** How much has been done, 0 to 1. It never goes back. */
    load(n) { target = Math.max(target, Math.min(1, n)); },
    /** The button works. */
    get ready() { return ready; },
    get jumping() { return jumpedAt > 0 && !over; },
    /** Takes the screen away. The game calls this when the bridge is behind it. */
    clear() { over = true; cover.classList.add('gone'); setTimeout(() => { cover.remove(); free(); }, still ? 50 : 650); },
  };

  el('ftl-name').textContent = planet.name;
  el('ftl-line').textContent = planet.line;
  el('ftl-sector').textContent = `${planet.sector} Sector, occupied by Automatons`;
  go.addEventListener('click', () => {
    if (!ready || jumpedAt) return;
    jumpedAt = performance.now();
    cover.classList.add('jumping');
    dispatchEvent(new Event('ftl-jump'));
    setTimeout(() => dispatchEvent(new Event('ftl-arrive')), JUMP * 1000);
  });

  // The picture: a map projection of the planet over the stars, and then the jump.
  const gl = sky.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  const HEAD = '#version 300 es\nprecision highp float;\n';
  const COMMON = `uniform vec2 size, mid; uniform float radius, time, load, warp, seed;`;
  const FLAT = HEAD + `void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;
  const HOLO = HEAD + COMMON + `
    out vec4 color;
    float hash(vec3 p) { p = fract(p * vec3(.3183099, .3678794, .2945243) + vec3(.71, .113, .419)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float height(vec3 p) { float a = .5, s = 0.; p = p * 1.75 + seed; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
    vec3 turn(vec3 n) { // tilted a little toward you, and spinning
      n.yz = mat2(.94, .34, -.34, .94) * n.yz;
      float a = time * .11 + 1.; return vec3(cos(a) * n.x + sin(a) * n.z, n.y, cos(a) * n.z - sin(a) * n.x);
    }
    float line(float v, float w) { float d = abs(fract(v - .5) - .5) / max(fwidth(v), 1e-4); return 1. - smoothstep(w - .6, w + .6, d); }
    float grid(vec3 q) {
      float lat = asin(clamp(q.y, -1., 1.)) * 5.7296, lon = atan(q.x, q.z) * 3.8197;
      float across = abs(fract(lon - .5) - .5) / max(min(fwidth(lon), fwidth(fract(lon + .5))), 1e-4); // no seam at the date line
      return max(line(lat, .5), (1. - smoothstep(0., 1.1, across)) * smoothstep(1., .93, abs(q.y)));
    }
    const vec3 AMBER = vec3(1., .765, .2), RED = vec3(1., .2, .07), BLUE = vec3(.3, .58, 1.);
    void main() {
      vec2 at = gl_FragCoord.xy, p = (at - mid) / radius;
      float px = 1. / radius, off = smoothstep(0., .62, warp);
      vec3 c = vec3(.012, .015, .017) + vec3(.028, .024, .008) * exp(-dot(p, p) * .5);
      // Switching off, the projection tears into its lines.
      vec2 h = p;
      float row = floor(at.y / 3.), tear = hash(vec3(row * .13, floor(time * 24.), 3.)) - .5;
      h.x += tear * off * off * 1.6; h.y *= 1. + off * .5;
      float d = length(h), on = (1. - off) * (1. - .5 * step(.35, off) * step(.5, fract(time * 17.)));
      if (on > .001) {
        vec3 g = vec3(0.);
        float sweep = load * 2.3 - 1.15; // the scan climbs from pole to pole as things load
        if (d < 1.) {
          float z = sqrt(1. - d * d);
          vec3 n = vec3(h, z), q = turn(n), back = turn(vec3(h, -z));
          vec3 leaning = vec3(n.x, .97 * n.y - .24 * n.z, 0.);
          float known = smoothstep(.012, -.012, leaning.y - sweep), edge = leaning.y - sweep;
          float e = height(q), land = smoothstep(.485, .5, e), v = e * 26.;
          float slope = height(q + vec3(.03, .035, .0)) - e;
          float sun = clamp(.42 + dot(n, vec3(-.5, .45, .55)) * .75, .1, 1.1);
          float map = mix(.045 + .1 * line(v, .45), .2 + (e - .5) * 1.1 + .52 * line(v, .7) - slope * 5., land);
          map = max(map, 0.) + .6 * smoothstep(.012, 0., abs(e - .4925)); // the coast
          g += AMBER * map * sun * known * mix(.55, 1., smoothstep(0., .35, z));
          g += AMBER * grid(q) * (.1 + .16 * (1. - known)) + AMBER * grid(back) * .05;
          // Where the Automatons are.
          float hot = 0.;
          for (int i = 0; i < 9; i++) {
            float k = float(i), y = 1. - (k + .5) / 4.5, a = k * 2.4 + seed;
            vec3 s = vec3(cos(a) * sqrt(1. - y * y), y * .8, sin(a) * sqrt(1. - y * y)); s = normalize(s);
            float m = acos(clamp(dot(q, s), -1., 1.)), beat = fract(time * .45 + hash(vec3(k, seed, 1.)));
            hot += smoothstep(.034 + px, .034 - px, m) * 1.5 + exp(-m * m * 90.) * .55
              + (1. - beat) * smoothstep(.016 + px, .004, abs(m - .03 - beat * .17)) * .8;
          }
          g = mix(g, g * .55, clamp(hot, 0., 1.) * known) + RED * hot * known;
          g += vec3(1., .93, .6) * (exp(-abs(edge) * 130.) * 1.1 + exp(-abs(edge) * 16.) * .28) * smoothstep(1.02, .97, load);
          g += AMBER * pow(1. - z, 3.2) * .62;
        } else g += AMBER * exp((1. - d) * 9.) * .2;
        // The dial around it.
        float a = atan(h.x, h.y) / 6.28318; a = a < 0. ? a + 1. : a;
        float tick = abs(fract(a * 90.) - .5) / 90. * 6.28318 * d, big = step(mod(floor(a * 90.), 10.), .5);
        float reach = smoothstep(1.13 - px, 1.13 + px, d) * smoothstep(1.165 + big * .025 + px, 1.165 + big * .025 - px, d);
        g += AMBER * reach * smoothstep(.0075 + px, .0075 - px, tick) * (a < load ? 1.05 : .17);
        g += AMBER * smoothstep(1.6 * px, .4 * px, abs(d - 1.105)) * (a < load ? .7 : .13);
        g *= .86 + .14 * sin(at.y * 2.0944); // projected in lines
        g *= .965 + .035 * sin(time * 31.) * sin(time * 7.3);
        c += g * on * (1. + off * 1.6);
      }
      if (warp > 0.) {
        float s = smoothstep(.95, 2.35, warp), r = length(p), a = atan(p.y, p.x);
        vec3 ring = vec3(cos(a) * 5., sin(a) * 5., log(r + .02) * 1.1 - warp * warp * 1.7);
        float shaft = pow(noise(ring * vec3(2.2, 2.2, .8)) * .65 + noise(ring * vec3(6., 6., 1.3) + 9.) * .45, 3.2);
        c += BLUE * shaft * s * 1.5 * smoothstep(.02, .9, r);
        c += vec3(.5, .72, 1.) * s * s * .09 / (r * r + .035 / (s + .05));
        float burst = smoothstep(2.2, 2.7, warp); // light runs out from the middle until it is all there is
        c += vec3(.82, .92, 1.) * burst * (4.5 * exp(-r * r * mix(6., .05, burst)) + burst * burst * 3.);
      }
      c = 1. - exp(-c * 1.5);
      color = vec4(c + (hash(vec3(at, fract(time))) - .5) / 128., 1.);
    }`;
  // Stars are real points in space ahead of the ship, drawn as long as they move during one exposure.
  const STARS = HEAD + COMMON + `
    uniform float travel, speed; out vec3 tint; out vec2 spot; out float half_;
    float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
    void main() {
      float id = float(gl_VertexID / 6); int k = gl_VertexID % 6;
      vec2 corner = vec2(k == 0 || k == 3 || k == 5 ? 0. : 1., k == 0 || k == 1 || k == 3 ? -1. : 1.);
      float a = hash(id) * 6.28318, far = .1 + 1.25 * sqrt(hash(id + .37));
      vec2 way = vec2(cos(a), sin(a)) * far * max(size.x, size.y) * .62;
      float z = fract(hash(id + .71) - travel) + .03, tail = z + speed * .075;
      vec2 head = way / z * .32, end = way / tail * .32, run = head - end;
      float len = length(run), wide = (.62 + 1.2 * pow(hash(id + .13), 6.)) * size.y / 850. * mix(1., 1.35, smoothstep(0., 2., speed)) * clamp(.4 / z, .75, 2.2);
      vec2 dir = len > .001 ? run / len : normalize(way), side = vec2(-dir.y, dir.x);
      vec2 at = mid + mix(end - dir * wide * 1.5, head + dir * wide * 1.5, corner.x) + side * corner.y * wide * 1.5;
      half_ = len / wide / 2. + 1.5; spot = vec2((corner.x * 2. - 1.) * half_, corner.y * 1.5);
      float fade = smoothstep(1.03, .75, z) * smoothstep(.03, .07, z);
      vec3 hue = mix(vec3(1., .86, .7), vec3(.75, .87, 1.), hash(id + .53));
      tint = mix(hue, vec3(.6, .79, 1.), min(1., speed)) * fade * mix(.45 + .75 * hash(id + .9), 1., min(1., speed)) * mix(1., .75, min(1., speed * .5));
      gl_Position = vec4(at / size * 2. - 1., 0., 1.);
    }`;
  const DOT = HEAD + `in vec3 tint; in vec2 spot; in float half_; out vec4 color;
    void main() { float x = max(0., abs(spot.x) - (half_ - 1.5)); color = vec4(tint * exp(-(x * x + spot.y * spot.y) * 2.2) * mix(.35, 1., smoothstep(-half_, half_, spot.x)), 1.); }`;

  let programs = null;
  try { programs = gl && [link(FLAT, HOLO), link(STARS, DOT)]; } catch (e) { console.warn(e); }
  if (!programs) cover.classList.add('plain');
  function link(vs, fs) {
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Loading picture: ' + gl.getProgramInfoLog(p) + gl.getShaderInfoLog(gl.getAttachedShaders(p)[1]));
    const at = {};
    for (const n of ['size', 'mid', 'radius', 'time', 'load', 'warp', 'seed', 'travel', 'speed']) at[n] = gl.getUniformLocation(p, n);
    return { p, at };
  }
  function free() { gl?.getExtension('WEBGL_lose_context')?.loseContext(); programs = null; }

  const seed = [...planet.name].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) % 997, 7) / 9.97;
  let ratio = Math.min(devicePixelRatio || 1, 2), last = 0, travel = 0, slow = 0, said = '';
  const began = performance.now();
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

  function frame(now) {
    if (over && !programs) return;
    requestAnimationFrame(frame);
    const gap = last ? (now - last) / 1000 : 0, dt = Math.min(0.05, gap);
    last = now;
    // Runs up smoothly to what is really done, so a big piece arriving does not make it jump.
    shown = Math.min(target, shown + dt * Math.max(0.25, (target - shown) * 5));
    const text = shown < 1 ? `Charging FTL drive, ${Math.floor(shown * 100)}%` : `FTL to ${planet.name}`;
    if (text !== said) {
      go.firstElementChild.textContent = said = text;
      go.style.setProperty('--load', shown);
      if (shown >= 1) { ready = true; go.disabled = false; cover.classList.add('ready'); }
    }
    if (programs) draw((now - began) / 1000, jumpedAt ? (now - jumpedAt) / 1000 : 0, dt, shown);
    // A struggling phone gets a softer picture instead of a slower one.
    slow = gap > 0.03 && gap < 0.2 && !still ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 16 && ratio > 1) { ratio = Math.max(1, ratio * 0.75); slow = 0; }
  }

  function draw(time, warp, dt, load) {
    const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
    if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; }
    const hole = el('ftl-map').getBoundingClientRect();
    const radius = (Math.min(hole.width, hole.height) / 2 / 1.2) * ratio;
    const speed = still ? 0 : 0.012 + 3.4 * smooth(0.15, 2.4, warp) ** 1.9;
    travel = (travel + speed * dt) % 1000;
    if (still) { time = 4; warp = 0; }
    gl.viewport(0, 0, w, h);
    for (const [i, { p, at }] of programs.entries()) {
      gl.useProgram(p);
      gl.uniform2f(at.size, w, h);
      gl.uniform2f(at.mid, (hole.left + hole.width / 2) * ratio, h - (hole.top + hole.height / 2) * ratio);
      gl.uniform1f(at.radius, radius); gl.uniform1f(at.time, time); gl.uniform1f(at.load, load); gl.uniform1f(at.warp, warp); gl.uniform1f(at.seed, seed);
      gl.uniform1f(at.travel, travel); gl.uniform1f(at.speed, speed);
      if (i) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.TRIANGLES, 0, 6 * 1000); gl.disable(gl.BLEND); }
      else gl.drawArrays(gl.TRIANGLE_STRIP, 0, 3);
    }
  }
  /** For tests/loading.mjs, which looks at chosen moments: how far it has loaded and how long ago the jump began. */
  ftl.look = (time, load, warp) => { shown = target = load; travel = 0; for (let t = 0; t < warp; t += 1 / 60) travel += (0.012 + 3.4 * smooth(0.15, 2.4, t) ** 1.9) / 60; draw(time, warp, 0, load); return sky.toDataURL('image/png'); };
  requestAnimationFrame(frame);
})();
