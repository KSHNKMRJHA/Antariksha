// The Earth behind the helper: day side, city lights, clouds and air, drawn by one WebGL2 shader.
// It turns slowly, and on the download screen it moves into the middle of the progress rings.
"use strict";
(() => {
  const canvas = document.getElementById("sky"), gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
  if (!gl) return document.documentElement.classList.add("no-earth");

  const VERTEX = `#version 300 es
  void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;
  const FRAGMENT = `#version 300 es
  precision highp float;
  uniform vec2 size; uniform vec3 globe; uniform float turn, drift, ready, day, scale; uniform vec3 sun;
  uniform sampler2D ground, lights, clouds; out vec4 color;
  const float PI = 3.14159265;

  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 stars(vec2 p) {
    vec3 c = vec3(0.);
    for (float i = 0.; i < 2.; i++) {
      float cell = (18. + 22. * i) * scale; vec2 id = floor(p / cell), at = fract(p / cell) - .5;
      float h = hash(id + 91. * i), bright = pow(hash(id + 7.7), 9.);
      vec2 off = (vec2(hash(id + 3.1), hash(id + 5.3)) - .5) * .8;
      float d = length(at - off) * cell / scale;
      c += step(.55, h) * mix(vec3(.72, .82, 1.), vec3(1., .9, .75), hash(id + 1.9)) * (.16 + bright * 1.3) * exp(-d * d * (1.9 - bright));
    }
    return c;
  }

  void main() {
    vec2 p = gl_FragCoord.xy - globe.xy; p /= globe.z;
    float r = length(p), edge = 1.5 / globe.z;
    vec3 space = mix(vec3(.008, .012, .03), vec3(.012, .02, .05), gl_FragCoord.y / size.y) + stars(gl_FragCoord.xy);
    space = mix(space, mix(vec3(.60, .73, .90), vec3(.36, .55, .80), gl_FragCoord.y / size.y), day);

    // the air around the globe, brightest towards the Sun
    vec2 out2 = p / max(r, 1e-4); float side = dot(vec3(out2, 0.), sun);
    float lit = smoothstep(-.55, .75, side), h = max(r - 1., 0.);
    vec3 air = vec3(.25, .52, 1.) * (exp(-h * 26.) * .95 + exp(-h * 7.) * .22) * (lit * 1.05 + .05);
    color = vec4(space + air * mix(1., .55, day) * mix(.4, 1., ready), 1.);
    if (r > 1. + edge) return;

    vec3 n = vec3(p, sqrt(max(1. - r * r, 0.)));
    float tilt = .36, c = cos(tilt), s = sin(tilt);                    // look down on the northern half
    vec3 g = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s);
    float lat = asin(clamp(g.y, -1., 1.)), lon = atan(g.x, g.z);
    vec2 uv = vec2(fract((lon + turn) / (2. * PI) + .5), .5 - lat / PI);
    // The longitude jumps from 1 to 0 in the Pacific; without the rounding the jump would show as a seam.
    vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x -= round(dx.x); dy.x -= round(dy.x);
    vec3 land = pow(textureGrad(ground, uv, dx, dy).rgb, vec3(2.2));
    float city = textureGrad(lights, uv, dx, dy).r;
    vec2 cv = vec2(uv.x + drift, uv.y);
    float cloud = smoothstep(.14, .95, textureGrad(clouds, cv, dx, dy).r);
    vec2 toSun = vec2(dot(sun, normalize(vec3(g.z, 0., -g.x) + 1e-5)), sun.y) * vec2(.0016, -.0016);
    float shadow = smoothstep(.16, .95, textureGrad(clouds, cv + toSun, dx, dy).r);

    float light = dot(n, sun), noon = smoothstep(-.10, .32, light);
    float sea = smoothstep(.004, .03, land.b - land.r) * smoothstep(.22, .05, land.g);
    vec3 warm = mix(vec3(1., .42, .16), vec3(1., .97, .92), smoothstep(-.02, .38, light));
    vec3 surface = land * 2.1 * (1. - .55 * shadow);
    vec3 half_ = normalize(sun + vec3(0., 0., 1.)); float shine = max(dot(n, half_), 0.);
    surface += sea * (1. - cloud) * (pow(shine, 90.) * vec3(1., .86, .62) * .75 + pow(shine, 14.) * vec3(.10, .17, .24));
    vec3 lit3 = mix(surface, vec3(.95), cloud * .92) * warm * max(light * 1.15 + .03, 0.) * noon;
    vec3 night = (pow(city, 1.7) * vec3(1., .66, .30) * 2.1 + land * .02 + vec3(.0015, .003, .008)) * (1. - cloud * .75) + cloud * vec3(.004, .006, .011);
    vec3 e = lit3 + night * (1. - smoothstep(-.14, .12, light));
    float rim = pow(1. - n.z, 2.6);
    e += vec3(.20, .47, 1.) * rim * (smoothstep(-.28, .55, light) * 1.05 + .02);                     // air seen from the side
    e += vec3(1., .36, .10) * rim * .35 * exp(-pow((light - .02) * 9., 2.));                          // dusk
    e = pow(1. - exp(-e * 1.55), vec3(1. / 2.2));
    color.rgb = mix(color.rgb, e, smoothstep(1. + edge, 1. - edge, r) * ready);
    color.rgb += (hash(gl_FragCoord.xy) - .5) / 255.;                                                  // no bands in the dark
  }`;

  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return document.documentElement.classList.add("no-earth"); }
    gl.attachShader(program, s);
  }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const at = (name) => gl.getUniformLocation(program, name);
  const U = Object.fromEntries(["size", "globe", "turn", "drift", "ready", "day", "scale", "sun"].map((n) => [n, at(n)]));

  let loaded = 0;
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  ["ground:day", "lights:night", "clouds:clouds"].forEach((pair, unit) => {
    const [name, file] = pair.split(":"), image = new Image();
    gl.uniform1i(at(name), unit);
    image.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      loaded++;
    };
    image.src = `earth-${file}.jpg`;
  });

  // Where the globe belongs: beside the panel, or inside the progress rings.
  function place() {
    const w = innerWidth, h = innerHeight, rings = document.querySelector(".dial svg").getBoundingClientRect();
    if (document.body.dataset.view === "work" && rings.width) return [rings.left + rings.width / 2, rings.top + rings.height / 2, rings.width * 0.325];
    const panel = document.querySelector(`#${document.body.dataset.view || "setup"} .panel`)?.getBoundingClientRect();
    const free = panel && panel.left > 200 ? panel.left : w;
    return free < w ? [free * 0.36, h * 0.6, Math.max(free * 0.62, h * 0.44)] : [w * 0.5, h * 1.02, w * 0.62];
  }

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let now = null, ready = 0, day = 0, last = 0, slow = 0, stamp = "";
  const start = performance.now();
  function draw(t) {
    requestAnimationFrame(draw);
    if (t - last < 30) return;                                           // about 30 pictures a second is plenty
    if (loaded === 3 && !document.hidden) slow = slow > 25 ? slow : t - last > 90 ? slow + 1 : Math.max(0, slow - 1); // no graphics card: keep it still
    const dt = Math.min((t - last) / 1000, 0.1), still = calm.matches || slow > 25; last = t;
    const target = place(), k = still ? 1 : 1 - Math.exp(-dt * 4.2);
    now = now ? now.map((v, i) => v + (target[i] - v) * k) : target;
    const wantDay = document.documentElement.dataset.theme === "day" ? 1 : 0;
    day += (wantDay - day) * (still ? 1 : 1 - Math.exp(-dt * 5));
    if (loaded === 3) ready = still ? 1 : Math.min(1, ready + dt / 0.9);
    const scale = Math.min(devicePixelRatio || 1, 1.75), w = Math.round(innerWidth * scale), h = Math.round(innerHeight * scale);
    const key = [w, h, ...now.map(Math.round), wantDay, ready].join();
    if (still && key === stamp) return; stamp = key;                     // nothing moves: nothing to draw
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const s = still ? 0 : (t - start) / 1000, angle = 2.35 + 0.12 * Math.sin(s / 60);
    const sun = [Math.cos(angle) * 0.86, Math.sin(angle) * 0.62, 0.46 + 0.55 * day], length = Math.hypot(...sun);
    gl.viewport(0, 0, w, h);
    gl.uniform2f(U.size, w, h); gl.uniform3f(U.globe, now[0] * scale, h - now[1] * scale, now[2] * scale);
    gl.uniform1f(U.turn, 1.36 + s * 0.012); gl.uniform1f(U.drift, 0.42 + s * 0.0002);   // India first
    gl.uniform1f(U.ready, ready * ready * (3 - 2 * ready)); gl.uniform1f(U.day, day); gl.uniform1f(U.scale, scale);
    gl.uniform3f(U.sun, ...sun.map((v) => v / length));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  requestAnimationFrame(draw);
})();
