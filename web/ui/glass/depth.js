// A shader material that writes the same kind of depth as the materials of three.js do when the renderer
// uses a logarithmic depth buffer. Without it a globe with a shader of its own hides nothing: the orbits
// and satellites behind the Earth shine through it.
import * as THREE from "three";

const before = (code, extra) => { const end = code.lastIndexOf("}"); return code.slice(0, end) + extra + code.slice(end); };
const VERTEX = "\n#ifdef USE_LOGDEPTHBUF\n  vDeep = 1.0 + gl_Position.w;\n#endif\n";
const FRAGMENT = "\n#ifdef USE_LOGDEPTHBUF\n  gl_FragDepth = log2(max(vDeep, 1e-6)) * logDepthBufFC * 0.5;\n#endif\n";

export class DeepShaderMaterial extends THREE.ShaderMaterial {
  constructor(o) {
    super({ ...o,
      vertexShader: `#ifdef USE_LOGDEPTHBUF\nvarying float vDeep;\n#endif\n${before(o.vertexShader, VERTEX)}`,
      fragmentShader: `#ifdef USE_LOGDEPTHBUF\nvarying float vDeep;\nuniform float logDepthBufFC;\n#endif\n${before(o.fragmentShader, FRAGMENT)}` });
  }
}
