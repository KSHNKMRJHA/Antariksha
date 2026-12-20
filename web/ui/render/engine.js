// Antariksha Render — deterministic offline renderer for the cosmos documentary.
// Draws chapter `i` at time `t` (seconds) into the canvas. Nothing depends on wall-clock time,
// so the same (chapter, t) always gives the same frame, at any resolution.
import { COMMON, SCENES, POST, BLOOM_DOWN, BLOOM_UP, ACCUM_VS } from "./scenes.js";

const OS = "/data/openspace-0.22.1/sync/http";
export const TEXTURES = {
  tCMB: `${OS}/digitaluniverse_backgroundradiation_textures/2/cmb4k.jpg`,
  tEarth: `${OS}/earth_textures/3/earth_bluemarble.jpg`,
  tNight: `${OS}/earth_textures/3/earth_night.png`,
  tClouds: `${OS}/earth_textures/3/earth_clouds.jpg`,
  tMoon: `${OS}/userinterface_maps/1/moon.jpg`,
  tSky: `${OS}/milkyway_textures/2/DarkUniverse_mellinger_8k.jpg`,
};
const TEX_NAMES = Object.keys(TEXTURES);
// each clip ends with this many seconds of the next chapter's opening (0 turns it off)
export const TEASER = 0.7;
// where in the next chapter the teaser samples from: past its fade-in, so the shot reads clearly
const TEASER_OFFSET = 1.6;

export class Renderer {
  constructor(canvas, { width = 1920, height = 1080, spp = 1, shutter = 0.5, fps = 30, teaser = TEASER } = {}) {
    this.canvas = canvas;
    canvas.width = width; canvas.height = height;
    this.W = width; this.H = height; this.spp = spp; this.shutter = shutter; this.fps = fps; this.teaser = teaser;
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 is not available in this browser.");
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This GPU cannot render to float textures (EXT_color_buffer_float).");
    gl.getExtension("OES_texture_float_linear");
    this.gl = gl;
    this.programs = new Map();
    this.tex = {};
    this._quad();
    this.hdr = this._target(width, height);
    this.bloom = [];
    let w = width >> 1, h = height >> 1;
    for (let k = 0; k < 6 && w > 8 && h > 8; k++) { this.bloom.push(this._target(w, h)); w >>= 1; h >>= 1; }
    this.post = this._program(ACCUM_VS, POST);
    this.down = this._program(ACCUM_VS, BLOOM_DOWN);
    this.up = this._program(ACCUM_VS, BLOOM_UP);
  }

  async load(packUrl = "/packs/cosmos.json") {
    const res = await fetch(packUrl, { cache: "no-cache" });
    if (!res.ok) throw new Error(`Could not read ${packUrl}`);
    const pack = await res.json();
    this.pack = pack;
    this.chapters = pack.chapters.map((c, i) => ({ index: i, id: c.id, title: c.title?.en || c.id, duration: Number(c.duration) || 20 }));
    await Promise.all(TEX_NAMES.map((n) => this._loadTexture(n, TEXTURES[n])));
    return this.chapters;
  }

  frames(i) { return Math.round(this.chapters[i].duration * this.fps); }

  /** Render chapter i at time t seconds; result is in the canvas. */
  render(i, t) {
    const gl = this.gl, ch = this.chapters[i];
    // 1) scene into the HDR target, accumulating sub-frames for motion blur.
    //    In the last TEASER seconds the next chapter's opening cuts in, so each clip ends on a preview of what comes next.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fb);
    gl.viewport(0, 0, this.W, this.H);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const next = this.teaser > 0 && i + 1 < this.chapters.length ? this.chapters[i + 1] : null;
    const t0 = ch.duration - this.teaser;
    const m = next ? Math.min(Math.max((t - t0) / 0.12, 0), 1) : 0;   // a fast, clearly visible cut-in
    let prog = null;
    if (m < 1) { prog = this._sceneProgram(ch.id); this._pass(prog, ch, t, 1 - m); }
    if (m > 0) { const pn = this._sceneProgram(next.id); this._pass(pn, next, TEASER_OFFSET + (t - t0), m); prog = prog || pn; }
    gl.disable(gl.BLEND);
    // 2) bloom chain
    let src = this.hdr;
    gl.useProgram(this.down.p);
    this.bloom.forEach((dst, k) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
      this._u(this.down, "uSrc", 0, "i"); this._u(this.down, "uTexel", [1 / src.w, 1 / src.h]); this._u(this.down, "uFirst", k === 0 ? 1 : 0);
      this._draw(); src = dst;
    });
    gl.useProgram(this.up.p);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let k = this.bloom.length - 1; k > 0; k--) {
      const s = this.bloom[k], d = this.bloom[k - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, d.fb); gl.viewport(0, 0, d.w, d.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.tex);
      this._u(this.up, "uSrc", 0, "i"); this._u(this.up, "uTexel", [1 / s.w, 1 / s.h]);
      this._draw();
    }
    gl.disable(gl.BLEND);
    // 3) film finish to the canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.W, this.H);
    gl.useProgram(this.post.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hdr.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloom[0].tex);
    this._u(this.post, "uHdr", 0, "i"); this._u(this.post, "uBloom", 1, "i");
    this._u(this.post, "uRes", [this.W, this.H]);
    this._u(this.post, "uFrame", Math.round(t * this.fps) + i * 100000);
    this._u(this.post, "uExposure", prog.exposure);
    this._u(this.post, "uBloomK", prog.bloom);
    this._draw();
  }

  _pass(prog, ch, t, weight) {
    const gl = this.gl;
    gl.useProgram(prog.p);
    this._bindTextures(prog);
    const n = Math.max(1, this.spp | 0);
    for (let k = 0; k < n; k++) {
      const dt = n > 1 ? ((k + 0.5) / n - 0.5) * (this.shutter / this.fps) : 0;
      const tt = Math.min(Math.max(t + dt, 0), ch.duration);
      this._u(prog, "uRes", [this.W, this.H]);
      this._u(prog, "uT", tt);
      this._u(prog, "uP", tt / ch.duration);
      this._u(prog, "uDur", ch.duration);
      this._u(prog, "uW", weight / n);
      this._u(prog, "uSub", k);
      this._draw();
    }
  }

  finish() { this.gl.finish(); }

  // ── internals ──────────────────────────────────────────────────────────
  _sceneProgram(id) {
    if (this.programs.has(id)) return this.programs.get(id);
    const sc = SCENES[id];
    if (!sc) throw new Error(`No scene for chapter "${id}"`);
    const prog = this._program(ACCUM_VS, COMMON + sc.glsl + `
void main(){vec2 uv=(gl_FragCoord.xy-.5*uRes)/uRes.y;uv.x+=COMP_SHIFT;
 vec3 c=scene(uv);c=max(c,vec3(0));o=vec4(c*uW,1.);}`);
    prog.exposure = sc.exposure ?? 1; prog.bloom = sc.bloom ?? 0.08;
    this.programs.set(id, prog);
    return prog;
  }

  _program(vs, fs) {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        const lines = src.split("\n");
        const m = /0:(\d+)/.exec(log || ""); const ln = m ? +m[1] : 0;
        throw new Error("Shader error: " + log + "\n" + lines.slice(Math.max(0, ln - 3), ln + 2).join("\n"));
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "aPos");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("Link error: " + gl.getProgramInfoLog(p));
    return { p, loc: {} };
  }

  _u(prog, name, v, kind) {
    const gl = this.gl;
    let l = prog.loc[name];
    if (l === undefined) l = prog.loc[name] = gl.getUniformLocation(prog.p, name);
    if (l === null) return;
    if (kind === "i") gl.uniform1i(l, v);
    else if (Array.isArray(v)) (v.length === 2 ? gl.uniform2fv : gl.uniform3fv).call(gl, l, v);
    else gl.uniform1f(l, v);
  }

  _bindTextures(prog) {
    const gl = this.gl;
    TEX_NAMES.forEach((n, k) => {
      gl.activeTexture(gl.TEXTURE0 + k);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[n] || null);
      this._u(prog, n, k, "i");
    });
  }

  _quad() {
    const gl = this.gl;
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  _draw() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  _target(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  _loadTexture(name, url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const gl = this.gl, t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        this.tex[name] = t; resolve(true);
      };
      img.onerror = () => { console.warn("texture missing", url); resolve(false); };
      img.src = url;
    });
  }
}
