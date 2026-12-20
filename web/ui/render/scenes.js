// Scene registry: one GLSL program per chapter id in packs/cosmos.json.
export { COMMON, ACCUM_VS } from "./common.js";
export { POST, BLOOM_DOWN, BLOOM_UP } from "./post.js";
import { EARLY } from "./scenes-early.js";
let MID = {}, LATE = {};
try { MID = (await import("./scenes-mid.js")).MID; } catch (e) { console.warn("mid scenes", e); }
try { LATE = (await import("./scenes-late.js")).LATE; } catch (e) { console.warn("late scenes", e); }
export const SCENES = { ...EARLY, ...MID, ...LATE };
