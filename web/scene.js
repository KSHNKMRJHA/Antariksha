import * as THREE from "three";
import { DeepShaderMaterial } from "/ui/glass/depth.js";
import { createLens, glass } from "/ui/glass/lens.js";
import { clock } from "/ui/glass/clock.js";
import { cityLights, exoLayout, exoSystem, onEllipse, showerAt } from "/ui/real.js";
import { stand, steady, sunward, turns, helio, moonKm } from "/ui/glass/turn.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { letGoWhenUp } from "/ui/glass/edge.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const ORBIT_CATEGORY = { mercury:"planets",venus:"planets",earth:"planets",mars:"planets",jupiter:"planets",saturn:"planets",uranus:"planets",neptune:"planets",ceres:"dwarfs",pluto:"dwarfs",haumea:"dwarfs",makemake:"dwarfs",eris:"dwarfs",orcus:"dwarfs",quaoar:"dwarfs",gonggong:"dwarfs",sedna:"dwarfs",vesta:"smallBodies",halley:"smallBodies" };
const ORBIT_AU = { mercury:.39,venus:.72,earth:1,mars:1.52,vesta:2.36,ceres:2.77,jupiter:5.2,saturn:9.58,uranus:19.2,neptune:30.05,orcus:39.12,pluto:39.48,haumea:42.91,quaoar:43.47,makemake:45.26,gonggong:67.28,eris:68.15,halley:17.93,sedna:532.3 };
const PALETTE = { sun:0xffd37c,mercury:0xb7a79c,venus:0xf2bd7c,earth:0x65bfff,moon:0xd8deeb,mars:0xf17f68,vesta:0xc8c5d4,ceres:0xbcb3aa,jupiter:0xe2b184,saturn:0xe8d09e,uranus:0x89d9d8,neptune:0x718fe8,orcus:0x9db4d2,pluto:0xd9a38f,haumea:0xdff0ff,quaoar:0xd4a89c,makemake:0xe8b48e,gonggong:0xdf8e7f,eris:0xedf2fc,sedna:0xe37e69,halley:0x94e4c6 };
const AU_TO_SCENE = 1;
const EARTH_RADIUS_KM = 6371;
const EARTH_VIEW_RADIUS = 2;
const EARTH_REACH = 3.2e6;          // the farthest step back at Earth: past the orbit of Neptune
const SCALE = au => Math.max(0,au) * AU_TO_SCENE;
const DISPLAY_RADII_AU = { sun:.14,mercury:.025,venus:.042,earth:.045,moon:.014,mars:.036,vesta:.020,ceres:.024,jupiter:.18,saturn:.15,uranus:.095,neptune:.092,orcus:.023,pluto:.028,haumea:.026,quaoar:.024,makemake:.026,gonggong:.025,eris:.029,sedna:.024,halley:.014 };
const MOON_CALLOUT_OFFSET = new THREE.Vector3(.075,.035,.02);
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const Q_J2000_TO_ECLIPTIC = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().set(
    1, 0, 0, 0,
    0, 0.917482062, 0.397777156, 0,
    0, -0.397777156, 0.917482062, 0,
    0, 0, 0, 1
  )
);
const Q_J2000_TO_GALACTIC = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().set(
    -0.054875539, -0.483834992, 0.873437105, 0,
    -0.867666136, 0.455983795, 0.19807639, 0,
    -0.494109454, -0.746982249, -0.444829594, 0,
    0, 0, 0, 1
  )
);
const Q_GALACTIC_TO_J2000 = Q_J2000_TO_GALACTIC.clone().invert();

const OPENSPACE = "/data/openspace-0.22.1";
const SKY_TEXTURES = {
  visible: { url: `${OPENSPACE}/sync/http/milkyway_textures/2/DarkUniverse_mellinger_4k.jpg`, urlHigh: `${OPENSPACE}/sync/http/milkyway_textures/2/DarkUniverse_mellinger_8k.jpg`, label: "Visible Milky Way · Mellinger", intensity: .72 },
  milkyway: { url: `${OPENSPACE}/sync/http/digitaluniverse_multiwavelength_milkyway_textures/1/mwHalpha-f.png`, label: "Deep sky · H-alpha survey", intensity: .56 },
  planck: { url: `${OPENSPACE}/sync/http/digitaluniverse_backgroundradiation_textures/2/cmb4k.jpg`, label: "Cosmic microwave · Planck", intensity: .5 },
  cobe: { url: `${OPENSPACE}/sync/http/digitaluniverse_backgroundradiation_textures/2/403322main_COBEallsky_full.png`, label: "Cosmic microwave · COBE", intensity: .5 },
};
const SKY_MOODS = {
  night: { color: "#02040b", exposure: 1.1, label: "Deep night" },
  midnight: { color: "#040a1c", exposure: 1.15, label: "Midnight blue" },
  violet: { color: "#0a0618", exposure: 1.15, label: "Violet dark" },
  warm: { color: "#100a08", exposure: 1.1, label: "Warm ember" },
  daylight: { color: "#8fb9df", exposure: .92, label: "Daylight blue" },
};
const PLANET_MAPS = {
  earth: `${OPENSPACE}/sync/http/earth_textures/2/earth_bluemarble.jpg`,
  mercury: `${OPENSPACE}/sync/http/userinterface_maps/1/mercury.jpg`,
  venus: `${OPENSPACE}/sync/http/venus_textures/2/venus.jpg`,
  moon: `${OPENSPACE}/sync/http/userinterface_maps/1/moon.jpg`,
  mars: `${OPENSPACE}/sync/http/mars_textures/3/mars.png`,
  jupiter: `${OPENSPACE}/sync/http/userinterface_maps/1/jupiter.jpg`,
  saturn: `${OPENSPACE}/sync/http/saturn_textures/4/saturn.jpg`,
  uranus: `${OPENSPACE}/sync/http/uranus_textures/1/uranus.jpg`,
  neptune: `${OPENSPACE}/sync/http/neptune_textures/1/neptune.jpg`,
  orcus: `${OPENSPACE}/sync/http/userinterface_maps/1/charon.jpg`,
  pluto: `${OPENSPACE}/sync/http/userinterface_maps/1/pluto.jpg`,
  haumea: `${OPENSPACE}/sync/http/enceladus_textures/1/enceladus.jpg`,
  quaoar: `${OPENSPACE}/sync/http/userinterface_maps/1/pluto.jpg`,
  makemake: `${OPENSPACE}/sync/http/userinterface_maps/1/mars.jpg`,
  gonggong: `${OPENSPACE}/sync/http/userinterface_maps/1/mars.jpg`,
  eris: `${OPENSPACE}/sync/http/userinterface_maps/1/pluto.jpg`,
  sedna: `${OPENSPACE}/sync/http/userinterface_maps/1/mars.jpg`,
  ceres: "/data/worldmaps/ceres.png",
  vesta: "/data/worldmaps/vesta.png",
};
const DETAIL_PLANET_MAPS = {
  mars: `${OPENSPACE}/sync/http/mars_textures/3/mars.png`,
  jupiter: `${OPENSPACE}/sync/http/jupiter_textures/3/jupiter_juno_cassini.png`,
};
const ZODIAC_SIGNS = [
  ["Aries", "♈\uFE0E", 0], ["Taurus", "♉\uFE0E", 30], ["Gemini", "♊\uFE0E", 60], ["Cancer", "♋\uFE0E", 90],
  ["Leo", "♌\uFE0E", 120], ["Virgo", "♍\uFE0E", 150], ["Libra", "♎\uFE0E", 180], ["Scorpio", "♏\uFE0E", 210],
  ["Sagittarius", "♐\uFE0E", 240], ["Capricorn", "♑\uFE0E", 270], ["Aquarius", "♒\uFE0E", 300], ["Pisces", "♓\uFE0E", 330],
];
const EXTRA_ASSETS = {
  sunSurface: `${OPENSPACE}/sync/http/sun_textures/4/sun.jpg`,
  sunGlare: `${OPENSPACE}/sync/http/sun_textures/4/darkuniverse_glare.png`,
  sunHalo: `${OPENSPACE}/sync/http/sun_textures/4/halo.png`,
  venusClouds: `${OPENSPACE}/sync/http/venus_textures/2/venus_clouds.jpg`,
  earthDay: `${OPENSPACE}/sync/http/earth_textures/3/earth_bluemarble.jpg`,
  earthNight: `${OPENSPACE}/sync/http/earth_textures/3/earth_night.png`,
  earthClouds: `${OPENSPACE}/sync/http/earth_textures/3/earth_clouds.jpg`,
  earthReflectance: `${OPENSPACE}/sync/http/earth_textures/3/earth_reflectance.png`,
  earthHeight: `${OPENSPACE}/sync/http/earth_textures/3/earth_bluemarble_height.jpg`,
  marsNormal: `${OPENSPACE}/sync/http/mars_textures/3/normalMap.png`,
  saturnRingColor: `${OPENSPACE}/sync/http/saturn_textures/4/color_original_single.png`,
  saturnRingAlpha: `${OPENSPACE}/sync/http/saturn_textures/4/trans_original_single.png`,
  phobosModel: `${OPENSPACE}/sync/http/phobos_model/1/Phobos_1_1000.glb`,
  deimosModel: `${OPENSPACE}/sync/http/deimos_model/1/Deimos_1_1000.glb`,
  moonIo: `${OPENSPACE}/sync/http/io_textures/1/io.jpg`,
  moonEuropa: `${OPENSPACE}/sync/http/userinterface_maps/1/europa.jpg`,
  moonGanymede: `${OPENSPACE}/sync/http/ganymede_textures/1/ganymede.jpg`,
  moonCallisto: `${OPENSPACE}/sync/http/userinterface_maps/1/callisto.jpg`,
  moonTitan: `${OPENSPACE}/sync/http/userinterface_maps/1/titan.jpg`,
  moonEnceladus: `${OPENSPACE}/sync/http/enceladus_textures/1/enceladus.jpg`,
  moonMimas: `${OPENSPACE}/sync/http/mimas_textures/1/mimas.jpg`,
  moonTethys: `${OPENSPACE}/sync/http/tethys_textures/1/tethys.jpg`,
  moonDione: `${OPENSPACE}/sync/http/dione_textures/1/dione.jpg`,
  moonRhea: `${OPENSPACE}/sync/http/rhea_textures/1/rhea.jpg`,
  moonIapetus: `${OPENSPACE}/sync/http/iapetus_textures/1/iapetus.jpg`,
  moonMiranda: `${OPENSPACE}/sync/http/userinterface_maps/1/miranda.jpg`,
  moonAriel: `${OPENSPACE}/sync/http/userinterface_maps/1/ariel.jpg`,
  moonUmbriel: `${OPENSPACE}/sync/http/userinterface_maps/1/umbriel.jpg`,
  moonTitania: `${OPENSPACE}/sync/http/userinterface_maps/1/titania.jpg`,
  moonOberon: `${OPENSPACE}/sync/http/userinterface_maps/1/oberon.jpg`,
  moonTriton: `${OPENSPACE}/sync/http/triton_textures/1/Triton_Voyager2_ClrMosaic_GlobalFill_600m.png`,
  moonCharon: `${OPENSPACE}/sync/http/userinterface_maps/1/charon.jpg`,
  eclipticBand: `${OPENSPACE}/sync/http/ecliptic_band_textures/3/ecliptic.png`,
  eclipticLine: `${OPENSPACE}/sync/http/ecliptic_band_textures/3/eclipticWhite.png`,
  starGlare: `${OPENSPACE}/sync/http/stars_textures/1/glare.png`,
  starHalo: `${OPENSPACE}/sync/http/stars_textures/1/halo.png`,
  milkyWayDisk: `${OPENSPACE}/sync/http/digitaluniverse_milkyway_textures/2/eso9845d-processed.png`,
  milkyWayHalo: `${OPENSPACE}/sync/http/milkyway_volume_data/1/halo.png`,
  exoTarget: `${OPENSPACE}/sync/http/digitaluniverse_exoplanets_textures/2/target-white.png`,
  exoHalo: `${OPENSPACE}/sync/http/exoplanets_textures/2/halo.png`,
  exoSun: `${OPENSPACE}/sync/http/exoplanets_textures/2/sun.jpg`,
  exoDisc: `${OPENSPACE}/sync/http/exoplanets_textures/2/disc_texture.png`,
  habZone: `${OPENSPACE}/sync/http/habitable_zone_textures/1/hot_to_cold_faded.png`,
  tullyTexturesBase: `${OPENSPACE}/sync/http/digitaluniverse_tully_textures/3/`,
  pointNebulae: `${OPENSPACE}/sync/http/digitaluniverse_planetarynebulae_textures/1/point3.png`,
  pointPulsars: `${OPENSPACE}/sync/http/digitaluniverse_pulsars_textures/1/point3.png`,
  pointOpenClusters: `${OPENSPACE}/sync/http/digitaluniverse_openclusters_textures/1/point3.png`,
  pointGlobularClusters: `${OPENSPACE}/sync/http/digitaluniverse_globularclusters_textures/1/point3.png`,
  pointSupernova: `${OPENSPACE}/sync/http/digitaluniverse_supernovaremnants_textures/1/point3.png`,
};

/** Saturn's ring picture says how much light passes through: white is a gap. An alpha map wants the opposite. */
export function ringTransparency(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <alphamap_fragment>", "diffuseColor.a *= 1.0 - texture2D(alphaMap, vAlphaMapUv).g;");
  };
  material.customProgramCacheKey = () => "ring-transparency";
}

export function createSolarScene(host, { onSelect, onSelectPoint, onSelectCard, onSelectInfo, onReady, onFailure, onModelError, onModelStatus, onSkyCoordinates, onFreeCamera, onSelectNone } = {}) {
  let renderer, lens, scene, camera, controls, raycaster, pointer, resizeObserver;
  let worldGroup, skyAnchor, starPoints, skyCatalogStars, sun, sunCorona, sunGlow, sunFlare, sunGroup, asteroidBelt, trojanBelt, kuiperBelt, eclipticGroup, oortGroup, moonConnector;
  let universeGroup, earthGroup, satelliteCloud, satelliteFleetMesh, satelliteOrbitsGroup, selectedSatGroup, spacecraftGroup, modelStageGroup, skyDome, constellationGroup, meteorGroup;
  let focusGroup, focusSprite, focusRingSprite, focus3DRoot, satelliteSelection;
  let universeMesh, pointRecords = [], satelliteRecords = [], featuredSatelliteLabels = [], orbitLines = [], trajectoryLine;
  let skyStarRecords = [], skyStarPickAttr = null, skyConstellationAbbrMap = {}, activeConstAbbrs = null;
  let galaxyInstancedMeshes = [];
  let constellationCache = null;
  const constellationOptions = { figures: true, boundaries: true, artwork: false, zodiacOnly: false, artOpacity: 0.35, artMode: "all", artFocus: null };
  let artGroup = null;
  let atlasMode = "solar";
  let catalogStyle = "illustrated";
  let renderStyle = "reference";
  let modelOpacity = 1;
  let spacecraftEnabled = false;
  let moonCallout = true;
  let selectedSpacecraftModel = "iss-model", spacecraftGeneration = 0;
  let modelLoadGeneration = 0;
  let skyStyle = "visible";
  let labelDensity = "balanced";
  let skyMood = "night";
  let roomLights = [], sunLamp = null;
  let orbitsAt=0;                 // the moment whose Earth-fixed axes the orbits are drawn in
  let stoodAt=NaN;
  const Q_RING=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
  let beyond=null,beyondAt=NaN,beyondFrom=NaN;
  const KM=EARTH_VIEW_RADIUS/EARTH_RADIUS_KM,AU_KM=149597870.7,TURN_EQ=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),23.4392911*Math.PI/180);
  const BEYOND={sun:[695700,0xffd37c],mercury:[2439.7,0xb7a79c],venus:[6051.8,0xf2bd7c],mars:[3389.5,0xf17f68],jupiter:[69911,0xe2b184],saturn:[58232,0xe8d09e],uranus:[25362,0x89d9d8],neptune:[24622,0x718fe8]};
  const tmpZero=new THREE.Vector3();
  const earthSun = new THREE.Vector3(1, 0, 0);
  // A satellite behind the Earth, inside its shadow, gets no sunlight and is drawn darker.
  const satelliteShade = { uSunward: { value: earthSun }, uShade: { value: 1 }, uEarthR: { value: EARTH_VIEW_RADIUS } };
  const SHADE_GLSL = `uniform vec3 uSunward; uniform float uShade; uniform float uEarthR;
    float inShade(vec3 p) { float d = dot(p, uSunward); return uShade > 0.5 && d < 0.0 && length(p - d * uSunward) < uEarthR ? 0.22 : 1.0; }`;
  let skyBrightness = 1;
  let manualMode = false;
  let lastSkyCoordinate = 0;
  let selectedUniverseIndex = -1;
  let activePointerLabel = null, freeWay = 0, freeAt = -1e9, braking = false, freeStood = false;
  const GLIDE = .065;
  const TAP_ON_MS = 250;          // a button held for less before the pointer moves on was a tap
  const skyTextures = new Map();
  const extraLabels = new Map();
  let extraLabelSerial = 0;
  const spacecraftLoads = new Set();
  const localTextures = new Map();
  const catalogSprites = new Map();
  const subModelTemplates = new Map();
  const orbitingMoons = [];
  const moonOrbitRings = [];
  // Orbit display controls: global switch is layerState.orbits; these refine it.
  const orbitPrefs = { categories:{ planets:true, dwarfs:true, smallBodies:true, moons:true, satellites:true }, hidden:new Set() };
  function orbitBodyVisible(id, category){
    if(layerState.orbits===false) return false;
    const cat = category || ORBIT_CATEGORY[id] || "smallBodies";
    if(orbitPrefs.categories[cat]===false) return false;
    return !orbitPrefs.hidden.has(id);
  }
  function setOrbitVisibility(prefs={}){
    if(prefs.categories) Object.assign(orbitPrefs.categories, prefs.categories);
    if(prefs.hidden) orbitPrefs.hidden = new Set(prefs.hidden);
    applyLayerVisibility();
  }
  const animatedSpinners = [];
  const animatedExoPlanets = [];
  let worldRecords = [];
  let worldMeshes = [];
  let sceneDecorations = [];
  let vectors = new Map();
  let meshById = new Map();
  let labelById = new Map();
  let selectedId = null;
  let selectedPoint = null;
  // Selecting and flying are separate: one click selects and leaves the camera alone; a second
  // click at the same place flies to what the first one chose (an opening card may cover it by then).
  const DOUBLE_CLICK_MS = 420, DOUBLE_CLICK_PX = 12;
  const VISIBLE_DOT_PX = 4;
  let firstTap = null, secondTap = false, tapDown = null;
  const windowListeners = new AbortController();
  let selectMark = null;       // ring on a selected point or star the camera has not flown to
  let freeCamera = false, lastAnchorAt = 0, lastWheel = 0;
  let roamed = true;           // free camera: the user has moved it since the last arrival
  let visitRange = 0;          // how far from the object the last flight ended
  let looking = false, lookRange = 1, rangeBeforePress = 0;
  let released = false;        // a click on empty space let go of the object: drags no longer turn around it
  let freeHintShown = false;
  let running = !reducedMotion.matches;
  let cameraFlight = null;
  const studioFrameHooks = new Set();
  // Held while a full-screen Studio surface (Cosmic History) covers the map: no point drawing a scene
  // nobody sees, and on an integrated GPU it competes with that surface's own WebGL and video.
  let renderHeld=false;
  let highDetailEnabled = true;
  let currentUniverseCatalog = "stars";
  let currentUniverseMaxRadius = 0;
  // The constellations and the zodiac are the sky as seen from the Sun. From elsewhere the stars stand differently:
  // 3 parsecs (10 light years) away the typical bright star has moved by 2 degrees, 8 parsecs (26 light years) away by 5,
  // and every tenth by 18 or more (data/gaia/hipparcos.csv.gz). So the map fades between these two and is gone beyond.
  const MILKY_TRUE_PC = 300, MILKY_GONE_PC = 3000;     // the picture of the Milky Way, seen from the Sun, in parsecs
const MAP_TRUE_PC = 3, MAP_GONE_PC = 8;
  let universeUnitPc = 1, skyMap = 1, skyPicture = 1;
  let placeGroup = null, turnedAt = 0;
  let modelPlace = "stars", modelTurn = true;           // what stands behind a spacecraft in 3D, and whether it turns by itself
  const layerState = {
    labels:true, orbits:true, trajectory:false,
    asteroidBelt:true, kuiperBelt:true, trojans:true, eclipticBand:false, oortCloud:true,
    starfield:true,
    constellations:true, constellationLabels:true, constellationStars:true, catalogPoints:true, referenceGrid:true,
    earth:true, clouds:true, satellitePoints:true, satelliteOrbits:true, spacecraft:false,
    modelGrid:true, meteor:false
  };
  let disposed = false;
  let firstFrame = true;
  const labelWrites=[],hide=el=>{if(!el.classList.contains("is-hidden"))labelWrites.push(()=>el.classList.add("is-hidden"));};   // label changes, written together at the end of a picture
  const REST_AFTER=3000,REST_FPS=30;
  for(const type of ["pointerdown","pointermove","pointerup","wheel","keydown","keyup","touchstart","touchmove"])
    window.addEventListener(type,()=>{glass.stirred=performance.now();},{passive:true,capture:true});
  // Maps of moons: a copy of 2048 pixels from afar, NASA's own file once the moon is big in the picture.
  const FAR_COPY=/^.*\/(Triton_Voyager2_ClrMosaic_GlobalFill_600m|rhea|dione|enceladus|iapetus|mimas|tethys|io)\.(png|jpg)$/;
  const farMoons=[];let farLooked=0;
  let lastDrawn = 0;
  const labels = document.querySelector("#sceneLabels");
  const canvasHolder = host;
  const ray = new THREE.Raycaster();
  const clickOrigin = { x:0, y:0 };
  const loaderCache = { gltf:null, fbx:null };
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const Q_IDENTITY = new THREE.Quaternion();
  const skyTurnWas = new THREE.Quaternion();
  const nightLamps = { value: 1.55 };      // the same for every Earth; dark before there were electric lamps
  const tmpColor = new THREE.Color();
  let spaceTint = null, exposure = 1;
  const tmpVecA = new THREE.Vector3();
  const tmpVecB = new THREE.Vector3();
  const skyStage=new THREE.Scene(),skyEye=new THREE.PerspectiveCamera();
  let ridden = null, rodeTo = null;   // the satellite that the camera goes along with, and where it was
  const tmpVecC = new THREE.Vector3();
  const tmpMat4 = new THREE.Matrix4();
  const tmpDummy = new THREE.Object3D();
  let universePickAttribute = null;
  const METEOR_SHOWERS = {
    quadrantids:{name:"Quadrantids",month:"January",ra:230,dec:49,cardId:"shower/quadrantids"},
    lyrids:{name:"Lyrids",month:"April",ra:271,dec:34,cardId:"shower/lyrids"},
    "eta-aquariids":{name:"Eta Aquariids",month:"May",ra:338,dec:-1,cardId:"shower/aquariids"},
    "delta-aquariids":{name:"Delta Aquariids",month:"July",ra:340,dec:-16,cardId:"shower/deltaaquariids"},
    perseids:{name:"Perseids",month:"August",ra:48,dec:58,cardId:"shower/perseids"},
    orionids:{name:"Orionids",month:"October",ra:95,dec:16,cardId:"shower/orionids"},
    leonids:{name:"Leonids",month:"November",ra:152,dec:22,cardId:"shower/leonids"},
    "puppid-velids":{name:"Puppid-Velids",month:"December",ra:123,dec:-45,cardId:"shower/puppidvelids"},
    geminids:{name:"Geminids",month:"December",ra:112,dec:33,cardId:"shower/geminids"},
    ursids:{name:"Ursids",month:"December",ra:217,dec:76,cardId:"shower/ursids"},
  };

  try {
    renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true, logarithmicDepthBuffer:true, powerPreference:"high-performance" });
    renderer.setPixelRatio(glass.pixelRatio(canvasHolder.clientWidth || innerWidth, canvasHolder.clientHeight || innerHeight));
    renderer.setSize(Math.max(1, canvasHolder.clientWidth || innerWidth), Math.max(1, canvasHolder.clientHeight || innerHeight), false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.className = "three-canvas";
    renderer.domElement.setAttribute("aria-label","Interactive 3D cosmic atlas. Drag to orbit, scroll to zoom, and click an object to inspect it, double-click to fly to it.");
    canvasHolder.appendChild(renderer.domElement);

    lens = createLens(renderer,{ sun:out=>{
      // where the Sun stands on the screen: it lights the edge of the glass
      if(!sun||atlasMode!=="solar") return null;
      const p=sun.getWorldPosition(tmpVecA).project(camera);
      return p.z<1?out.set(p.x*.5+.5,p.y*.5+.5):out.set(.5-p.x*.5,.5-p.y*.5);
    } });
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(43, (canvasHolder.clientWidth || innerWidth)/(canvasHolder.clientHeight || innerHeight), .0002, 8000);
    camera.position.set(0,40,88);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = GLIDE;
    controls.enablePan = true;
    controls.minDistance = .002;
    controls.maxDistance = 1400;
    controls.minPolarAngle = .04;
    controls.maxPolarAngle = Math.PI - .04;
    controls.autoRotate = running;
    controls.autoRotateSpeed = .09;
    controls.target.set(0,0,0);
    controls.addEventListener("change",updateCameraClip);
    controls.update();
    updateCameraClip();

    const ambient = new THREE.AmbientLight(0xc4d0ff,.46), hemisphere = new THREE.HemisphereLight(0xaec2ff,0x1d233a,.68);
    scene.add(ambient,hemisphere);
    // Zero distance decay so outer gas/ice giants and dwarf planets remain crisp solid globes
    const key = sunLamp = new THREE.PointLight(0xffe7bd,3.2,0,0);
    key.position.set(0,0,0);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x90adff,.72);
    fill.position.set(-10,18,14);
    scene.add(fill);
    roomLights = [[ambient,.46,.09],[hemisphere,.68,.10],[fill,.72,0]];

    worldGroup = new THREE.Group();
    scene.add(worldGroup);
    skyAnchor = new THREE.Group();
    scene.add(skyAnchor);
    starPoints = createStars();
    skyAnchor.add(starPoints);
    constellationGroup = new THREE.Group();
    constellationGroup.userData.layer = "constellations";
    constellationGroup.visible = layerState.constellations;
    skyAnchor.add(constellationGroup);
    meteorGroup = new THREE.Group();
    meteorGroup.userData.layer = "meteor";
    meteorGroup.visible = layerState.meteor;
    skyAnchor.add(meteorGroup);
    setSkyBackground(skyStyle);
    createFocusMarker();
    asteroidBelt = createBelt(1400, 2.08, 3.28, .22, 0xbcb0c0, .011, true);
    asteroidBelt.userData.layer = "asteroidBelt";
    worldGroup.add(asteroidBelt);
    trojanBelt = createTrojanBelt();
    trojanBelt.userData.layer = "trojans";
    trojanBelt.visible = layerState.trojans;
    worldGroup.add(trojanBelt);
    kuiperBelt = createBelt(1600, 30.2, 49.5, 4.4, 0x9ec0e6, .024, false);
    kuiperBelt.userData.layer = "kuiperBelt";
    worldGroup.add(kuiperBelt);
    eclipticGroup = createEclipticBand();
    eclipticGroup.userData.layer = "eclipticBand";
    eclipticGroup.visible = layerState.eclipticBand;
    skyAnchor.add(eclipticGroup);
    const solarZodiacPts = [];
    for (let i = 0; i <= 180; i++) { const a = i / 180 * Math.PI * 2; solarZodiacPts.push(new THREE.Vector3(Math.cos(a) * 48, 0, -Math.sin(a) * 48)); }
    const solarZodiacTicks = [];
    for (let s = 0; s < 12; s++) { const a = THREE.MathUtils.degToRad(s * 30); solarZodiacTicks.push(new THREE.Vector3(Math.cos(a) * 45.5, 0, -Math.sin(a) * 45.5), new THREE.Vector3(Math.cos(a) * 50.5, 0, -Math.sin(a) * 50.5)); }
    const solarZodiacGroup = new THREE.Group();
    solarZodiacGroup.userData.layer = "eclipticBand";
    solarZodiacGroup.visible = layerState.eclipticBand;
    solarZodiacGroup.add(
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(solarZodiacPts), new THREE.LineBasicMaterial({ color: 0xffd57a, transparent: true, opacity: 0.68, depthWrite: false })),
      new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(solarZodiacTicks), new THREE.LineBasicMaterial({ color: 0xffd57a, transparent: true, opacity: 0.55, depthWrite: false }))
    );
    worldGroup.add(solarZodiacGroup);
    oortGroup = createOortCloud();
    oortGroup.userData.layer = "oortCloud";
    oortGroup.visible = layerState.oortCloud;
    worldGroup.add(oortGroup);
    createSun();
    createOrbitGuides();
    universeGroup = new THREE.Group();
    universeGroup.visible = false;
    scene.add(universeGroup);
    createEarthView();
    modelStageGroup = new THREE.Group();
    modelStageGroup.visible = false;
    scene.add(modelStageGroup);
    const stage = new THREE.Mesh(new THREE.CircleGeometry(4.6,96),new THREE.MeshBasicMaterial({color:0x11172b,transparent:true,opacity:.52,side:THREE.DoubleSide}));
    stage.rotation.x = -Math.PI/2;
    stage.position.y = -3.1;
    stage.userData.modelStageBase = true;
    stage.userData.layer = "modelGrid";
    const stageGuide = createGrid(4.6);
    stageGuide.position.y = -3.09;
    stageGuide.userData.modelStageBase = true;
    stageGuide.userData.layer = "modelGrid";
    const stageInner = createGrid(2.3);
    stageInner.position.y = -3.085;
    stageInner.userData.modelStageBase = true;
    stageInner.userData.layer = "modelGrid";
    modelStageGroup.add(stage,stageGuide,stageInner);
    const lampGroup = new THREE.Group();
    lampGroup.userData.modelStageBase = true; lampGroup.name = "modelLamps";
    lampGroup.add(new THREE.HemisphereLight(0xc8dcff,0x19142c,1.45));
    const rimLight = new THREE.DirectionalLight(0x89a7ff,3.2);
    rimLight.position.set(-6,6,-7);
    const warmLight = new THREE.DirectionalLight(0xffd7a3,3.0);
    warmLight.position.set(7,4,8);
    lampGroup.add(rimLight,warmLight);
    modelStageGroup.add(lampGroup);

    raycaster = ray;
    pointer = new THREE.Vector2();
    renderer.domElement.addEventListener("pointerdown", event => { cameraFlight=null; clickOrigin.x=event.clientX; clickOrigin.y=event.clientY; });
    renderer.domElement.addEventListener("wheel",()=>{cameraFlight=null;},{passive:true});
    letGoWhenUp(renderer.domElement,windowListeners.signal);
    window.addEventListener("pointerdown",event=>{secondTap=false;tapDown={x:event.clientX,y:event.clientY};},{capture:true,signal:windowListeners.signal});
    window.addEventListener("pointerup",event=>{
      const tapped=firstTap;firstTap=null;
      if(!tapped||event.button!==0||event.timeStamp-tapped.at>DOUBLE_CLICK_MS)return;
      const moved=(from)=>Math.hypot(event.clientX-from.x,event.clientY-from.y);
      if(moved(tapped)>DOUBLE_CLICK_PX||(tapDown&&moved(tapDown)>6))return;
      secondTap=true;
      tapped.fly();
    },{capture:true,signal:windowListeners.signal});
    // A touchpad makes "tap, then move on" into a held button. On a small planet or a name that is a choice, and the view stays.
    let pressed=null;
    renderer.domElement.addEventListener("pointerdown",event=>{pressed=event.isTrusted&&event.pointerType==="mouse"&&event.button===0&&atlasMode==="solar"?{id:smallWorldAt(event),at:event.timeStamp,x:event.clientX,y:event.clientY}:null;},true);
    window.addEventListener("pointermove",event=>{
      if(!event.isTrusted||event.pointerType!=="mouse")return;
      if(!event.buttons){                         // a pointer that moves freely: the view stands still under it, so that names can be reached
        pressed=null;
        freeWay+=Math.abs(event.movementX)+Math.abs(event.movementY);
        if(freeWay>10){freeAt=performance.now();braking=braking||!freeStood;freeStood=true;}
        return;
      }
      freeWay=0;braking=freeStood=false;
      if(!pressed?.id||Math.hypot(event.clientX-pressed.x,event.clientY-pressed.y)<=6)return;
      const {id,at}=pressed;pressed=null;
      if(event.timeStamp-at>=TAP_ON_MS)return;
      renderer.domElement.dispatchEvent(new PointerEvent("pointercancel",{pointerId:event.pointerId,pointerType:"mouse",isPrimary:true,bubbles:true}));
      stopGlide(1);undoAnchor();tapBody(event,id);
    },{capture:true,signal:windowListeners.signal});
    // names lie over the view: a drag that begins on one turns the view as well, and a name is let go when the button is
    window.addEventListener("pointermove",event=>{
      const name=activePointerLabel;
      if(!name||!event.isTrusted||event.pointerType!=="mouse")return;
      if(!event.buttons){activePointerLabel=null;return;}
      const from={clientX:Number(name.dataset.px),clientY:Number(name.dataset.py)};
      if(event.buttons!==1||Math.hypot(event.clientX-from.clientX,event.clientY-from.clientY)<=14)return;
      activePointerLabel=null;
      if(event.timeStamp-Number(name.dataset.pt)<TAP_ON_MS){name._lastTriggerAt=performance.now();name._choose(event);return;}
      renderer.domElement.dispatchEvent(new PointerEvent("pointerdown",{...from,pointerId:event.pointerId,pointerType:"mouse",isPrimary:true,bubbles:true,cancelable:true,button:0,buttons:1,ctrlKey:event.ctrlKey,shiftKey:event.shiftKey,metaKey:event.metaKey}));
    },{capture:true,signal:windowListeners.signal});
    // the second click belongs to the view, not to a button that opened under the pointer
    window.addEventListener("click",event=>{if(secondTap){secondTap=false;event.preventDefault();event.stopPropagation();}},{capture:true,signal:windowListeners.signal});
    // Free camera: before each drag or scroll, set the turning point at the depth of what is under the pointer
    renderer.domElement.addEventListener("pointerdown",anchorFreeCamera,true);
    // names lie over the view: scrolling on one still moves the camera
    labels?.addEventListener("wheel",event=>{event.preventDefault();renderer.domElement.dispatchEvent(new WheelEvent("wheel",event));},{passive:false});
    renderer.domElement.addEventListener("wheel",event=>{const way=Math.sign(event.deltaY);if(event.timeStamp-lastAnchorAt>250||way!==lastWheel)anchorFreeCamera(event);lastAnchorAt=event.timeStamp;lastWheel=way;},{capture:true,passive:true});
    renderer.domElement.addEventListener("pointerup", event => {
      if (secondTap) return;
      if (Math.hypot(event.clientX-clickOrigin.x,event.clientY-clickOrigin.y)>6) return;
      undoAnchor();
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX-rect.left)/rect.width)*2-1;
      pointer.y = -((event.clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);
      if(atlasMode==="solar"){
        const hit = raycaster.intersectObjects(worldMeshes,false)[0];
        if (hit) { tapBody(event,hit.object.userData.objectId); return; }
        const fallbackId = pickSolarMeshOnScreen(event, 24);
        if (fallbackId) { tapBody(event,fallbackId); return; }
        if (skyStarPickAttr && skyCatalogStars?.visible) {
          const sIdx = pickScreenPoint(skyStarRecords, skyStarPickAttr, event, nearbyObject() ? 6 : 14, skyAnchor);
          if (sIdx >= 0 && skyStarRecords[sIdx]) {
            const st = skyStarRecords[sIdx];
            releaseCamera();
            tap(event, () => onSelectCard?.(st.cardId || null, st), () => focusSkyDirection(st.vec, st.name || st.constAbbr || "Catalog star"));
            return;
          }
        }
        clickEmptySpace(event);
        return;
      }
      if(atlasMode==="universe"&&universePickAttribute){
        const index = pickScreenPoint(pointRecords,universePickAttribute,event,18,null,pointRecords.length>20000 ? visibleReach(event) : null);
        if(index>=0&&pointRecords[index])tapUniverseRecord(event,pointRecords[index]);
        else clickEmptySpace(event);
      }else if(atlasMode==="satellites"&&satelliteCloud){
        const index = pickScreenPoint(satelliteRecords,satelliteCloud.geometry.getAttribute("position"),event,16,earthGroup);
        if(index>=0&&satelliteRecords[index])tapSatelliteRecord(event,satelliteRecords[index]);
        else clickEmptySpace(event);
      }
    });
    renderer.domElement.addEventListener("pointermove", event => {
      if (!renderer.domElement) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX-rect.left)/rect.width)*2-1;
      pointer.y = -((event.clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);
      // the arrow stays an arrow: a hand would say that the view is being held
      const solarHit = !event.buttons && atlasMode==="solar" && (raycaster.intersectObjects(worldMeshes,false).length || pickSolarMeshOnScreen(event));
      renderer.domElement.style.cursor = event.buttons ? "grabbing" : solarHit ? "pointer" : "default";
      const now = performance.now();
      if(now-lastSkyCoordinate>80){
        lastSkyCoordinate = now;
        const direction = raycaster.ray.direction.clone();
        if(skyAnchor)direction.applyQuaternion(skyAnchor.quaternion.clone().invert());
        const dec = Math.asin(THREE.MathUtils.clamp(direction.y,-1,1))*180/Math.PI;
        const ra = ((Math.atan2(-direction.z,direction.x)*180/Math.PI)+360)%360;
        onSkyCoordinates?.({ra,dec});
      }
    });
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvasHolder);
    window.addEventListener("resize",resize);
    reducedMotion.addEventListener?.("change", event => setMotion(!event.matches));
    animate();
  } catch (error) {
    console.error("3D scene could not initialize",error);
    onFailure?.(error);
  }

  function cachedTexture(url, key = url, srgb = true) {
    if (localTextures.has(key)) return localTextures.get(key);
    const texture = new THREE.TextureLoader().load(url, loaded => {
      loaded.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      loaded.anisotropy = Math.min(renderer?.capabilities?.getMaxAnisotropy?.() || 1, 8);
      loaded.needsUpdate = true;
    });
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    localTextures.set(key, texture);
    return texture;
  }

  function localTexturesHas(texture){for(const value of localTextures.values())if(value===texture)return true;return false;}

  function updateCameraClip(){
    if(!camera||!controls)return;
    const distance = Math.max(.002,looking ? lookRange : camera.position.distanceTo(controls.target));
    camera.near = Math.max(.00002,distance*.00004);
    camera.far = atlasMode==="satellites" ? 1.2e7 : Math.max(12000,distance*14+5500);
    controls.zoomSpeed = atlasMode==="satellites" ? THREE.MathUtils.clamp(1+Math.log10(Math.max(1,distance/30))*1.6,1,6) : 1;
    camera.updateProjectionMatrix();
  }

  /** The planet or moon under the pointer, if it is small in the picture: a big one is a place to turn the view from. */
  function smallWorldAt(event) {
    const id = pickSolarMeshOnScreen(event, 16), mesh = id && worldMeshes.find(m => m.userData?.objectId === id);
    if (!mesh) return null;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const v = new THREE.Vector3(), far = camera.position.distanceTo(mesh.getWorldPosition(v));
    const across = mesh.geometry.boundingSphere.radius * mesh.getWorldScale(v).x / Math.max(1e-9, far) * renderer.domElement.clientHeight / Math.tan(THREE.MathUtils.degToRad(camera.fov * .5));
    return across < 60 ? id : null;
  }
  /** What is left of the last drag fades by this share. */
  function stopGlide(share) {
    controls._sphericalDelta.theta *= 1 - share; controls._sphericalDelta.phi *= 1 - share;
    controls._panOffset.multiplyScalar(1 - share);
  }

  function pickSolarMeshOnScreen(event, threshold = 24){
    const rect = renderer.domElement.getBoundingClientRect();
    const px = event.clientX - rect.left, py = event.clientY - rect.top;
    let bestId = null, bestDist = threshold * threshold;
    const v = new THREE.Vector3();
    for(const mesh of worldMeshes){
      if(!mesh || !mesh.userData?.objectId) continue;
      mesh.getWorldPosition(v).project(camera);
      if(v.z < -1 || v.z > 1) continue;
      const x = (v.x * .5 + .5) * rect.width, y = (-v.y * .5 + .5) * rect.height;
      const d = (x - px) ** 2 + (y - py) ** 2;
      if(d < bestDist){ bestDist = d; bestId = mesh.userData.objectId; }
    }
    return bestId;
  }

  /** Run `select` now; `fly` runs if the same place is clicked again at once. */
  function tap(event, select, fly) {
    if (event?.type === "pointerup") firstTap = { at: event.timeStamp, x: event.clientX, y: event.clientY, fly };
    select();
  }
  function tapBody(event, id) { released = false; tap(event, () => onSelect?.(id), () => focus(id)); }
  function tapUniverseRecord(event, record) {
    released = false;
    tap(event, () => { markUniverseRecord(record); onSelectPoint?.(record); }, () => focusUniverseRecord(record));
  }
  function tapSatelliteRecord(event, record) {
    released = false;
    tap(event, () => {
      const index = satelliteRecords.findIndex(item => item.id === record.id);
      if (index >= 0) markSatellitePoint(index);
      onSelectPoint?.(record);
    }, () => focusSatelliteRecord(record));
  }

  function clearSelectMark() {
    if (selectMark) selectMark.visible = false;
    setExtraLabels("selected", []);
  }
  function selectRingTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(64, 64, 54, 0, Math.PI * 2); ctx.stroke();
    return new THREE.CanvasTexture(canvas);
  }
  function placeSelectMark(parent, position) {
    if (!selectMark) {
      selectMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: selectRingTexture(), color: 0xffd98a, transparent: true, opacity: .95, depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
      selectMark.scale.setScalar(.055);
      selectMark.renderOrder = 953;
    }
    parent.add(selectMark);
    selectMark.position.copy(position);
    selectMark.visible = true;
  }
  /** Ring a direction in the sky (a selected star, constellation or radiant). */
  function markSkyDirection(direction) {
    clearSelectMark();
    if (direction && skyAnchor) placeSelectMark(skyAnchor, direction.clone().normalize().multiplyScalar(90));
  }
  function markUniverseRecord(record) {
    clearSelectMark();
    const index = pointRecords.indexOf(record);
    const position = index >= 0 && universePickAttribute ? new THREE.Vector3().fromBufferAttribute(universePickAttribute, index)
      : Number.isFinite(record.x) ? new THREE.Vector3(record.x, record.z, -record.y) : null;
    if (!position) return;
    // the visited object already wears its own ring and name
    if (focusGroup?.visible && focusGroup.position.distanceToSquared(position) < 1e-12) return;
    placeSelectMark(scene, position);
    setExtraLabels("selected", [{ key: "selected", name: record.properName || record.displayName || record.name || record.catalogLabel || "Catalog object", type: record.catalogLabel || "Selected", position, parent: null, priority: -1, keepR: 20, record }]);
  }

  function setFreeCamera(on) {
    endLook();
    const next = Boolean(on) && atlasMode !== "models";
    if (next === freeCamera || !controls) return freeCamera;
    freeCamera = next;
    roamed = true;
    controls.zoomToCursor = freeCamera;
    if (freeCamera) cameraFlight = null;
    onFreeCamera?.(freeCamera);
    return freeCamera;
  }
  /** Before a flight to an object: it ends `distance` away, and from there the camera is free to leave. */
  function flyFreely(distance) {
    setFreeCamera(true);
    roamed = released = false;
    visitRange = distance;
    if (!freeHintShown) {
      freeHintShown = true;
      onSelectInfo?.("Drag the object to turn it, drag the sky beside it to look around, scroll to move away.");
    }
  }

  /** Let go of the object the camera turns around. The view stays as it is. */
  function releaseCamera() {
    if (!nearbyObject() && controls.target.lengthSq() < 1e-6) return false;   // the overview turns around its centre
    setFreeCamera(true);
    roamed = released = true;
    return true;
  }
  function clickEmptySpace(event) {
    if (event.button !== 0) return;
    onSelectNone?.();
    if (releaseCamera()) onSelectInfo?.("Free: drag to look around, scroll to move.");
  }

  /** Look around from where the camera is: the turning point sits just in front of it. */
  function startLook(forward) {
    lookRange = camera.position.distanceTo(controls.target);
    looking = true;
    controls.minDistance = lookRange * .001;
    controls.target.copy(camera.position).addScaledVector(forward, lookRange * .001);
    controls.rotateSpeed = -camera.fov / 360 * 1.6;   // the sky follows the pointer
  }
  function endLook() {
    if (!looking) return;
    looking = false;
    controls.rotateSpeed = 1;
    controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), lookRange);
  }

  /** The press was a click, not a drag: turn around the same point as before it. */
  function undoAnchor() {
    if (!freeCamera || !(rangeBeforePress > 0)) return;
    endLook();
    controls.minDistance = Math.min(controls.minDistance, rangeBeforePress);
    controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), rangeBeforePress);
    rangeBeforePress = 0;
  }

  /** What the camera is close to, if anything: its position, distance, size and how near the camera may come. */
  function nearbyObject() {
    if (atlasMode === "solar") {
      let best = null;
      for (const mesh of worldMeshes) {
        const id = mesh?.userData?.objectId;
        if (!id) continue;
        const radius = DISPLAY_RADII_AU[id] || .04, position = mesh.getWorldPosition(new THREE.Vector3());
        const distance = camera.position.distanceTo(position);
        if (distance < radius * 25 && (!best || distance / radius < best.distance / best.radius)) best = { position, distance, radius, grab: radius * (id === "saturn" ? 2.4 : 1.15), closest: radius * 1.15 };
      }
      return best;
    }
    const position = atlasMode === "universe" && focusGroup?.visible ? focusGroup.position.clone()
      : atlasMode === "satellites" && satelliteSelection?.visible ? satelliteSelection.getWorldPosition(new THREE.Vector3()) : null;
    if (!position) return null;
    const distance = camera.position.distanceTo(position);
    return distance < visitRange * 4 ? { position, distance, grab: distance * .2, closest: atlasMode === "universe" ? .00003 : .015 } : null;
  }

  /**
   * Free camera: choose the turning point before each drag or scroll. A drag that starts on an object turns
   * around it; one that starts on the sky beside a nearby object, or any drag after a click on empty space, looks around. Scrolling moves toward what is
   * under the pointer, or away from the nearby object.
   */
  function anchorFreeCamera(event) {
    if (!freeCamera) return;
    const wheel = event.type === "wheel", out = wheel && event.deltaY > 0;
    const drag = event.type === "pointerdown" && event.button === 0 && event.isPrimary && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    endLook();
    roamed = true;
    camera.updateMatrixWorld();
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1), camera);
    const near = nearbyObject(), range = camera.position.distanceTo(controls.target);
    if (!wheel) rangeBeforePress = range;
    let point = null, closest = .0005;
    if (near && (out || !(drag && released) && raycaster.ray.distanceToPoint(near.position) < near.grab)) {
      point = near.position; closest = near.closest;
    } else if (atlasMode === "solar") {
      const id = raycaster.intersectObjects(worldMeshes, false)[0]?.object.userData.objectId || pickSolarMeshOnScreen(event, drag ? 24 : 40);
      if (id && !(drag && near)) { point = meshById.get(id).getWorldPosition(new THREE.Vector3()); closest = (DISPLAY_RADII_AU[id] || .04) * 1.15; }
    } else if (atlasMode === "universe" && universePickAttribute) {
      const index = wheel ? pickScreenPoint(pointRecords, universePickAttribute, event, 24, null) : -1;
      if (index >= 0) point = new THREE.Vector3().fromBufferAttribute(universePickAttribute, index);
      closest = .00003;
    } else if (atlasMode === "satellites") {
      closest = .015;
      if (raycaster.ray.distanceSqToPoint(earthGroup.position) < 4) { point = earthGroup.position.clone(); closest = EARTH_VIEW_RADIUS * 1.03; }
    }
    if (drag && (near ? !point : released && range < camera.position.length() * .25)) { startLook(forward); return; }
    let depth = point ? point.sub(camera.position).dot(forward) : 0;
    if (out && near) depth = Math.max(near.distance, near.closest);
    // over empty space keep a useful step, so scrolling never stalls close to the turning point
    else if (!(depth > 0)) depth = wheel ? Math.max(range, camera.position.length() * .25) : range;
    if (!(depth > 0)) return;
    controls.minDistance = Math.min(closest, depth);
    controls.maxDistance = Math.max(controls.maxDistance, depth * 4);
    controls.target.copy(camera.position).addScaledVector(forward, depth);
  }

  function bindLabelClick(el, handler) {
    el._choose = handler;
    el.addEventListener("pointerdown", e => {
      e.stopPropagation();
      el.dataset.px = String(e.clientX);
      el.dataset.py = String(e.clientY);
      el.dataset.pt = String(e.timeStamp);
      activePointerLabel = el;
    });
    el.addEventListener("pointerup", e => {
      e.stopPropagation();
      if (activePointerLabel !== el) return;      // pressed somewhere else: a drag that ends here
      activePointerLabel = null;
      const dx = e.clientX - Number(el.dataset.px ?? e.clientX);
      const dy = e.clientY - Number(el.dataset.py ?? e.clientY);
      if (Math.hypot(dx, dy) <= 14) {
        el._lastTriggerAt = performance.now();
        if (!secondTap) handler(e);
      }
    });
    el.addEventListener("pointercancel", () => { if (activePointerLabel === el) activePointerLabel = null; });
    el.addEventListener("click", e => {
      e.stopPropagation();
      if (performance.now() - (el._lastTriggerAt || 0) > 250) {
        el._lastTriggerAt = performance.now();
        handler(e);
      }
    });
  }

  const swingTurn = new THREE.Quaternion(), swingFrom = new THREE.Vector3(), swingTo = new THREE.Vector3();
  const between = (from, to, k, out) => {
    const a = from.length(), b = to.length();
    swingFrom.copy(from).normalize(); swingTo.copy(to).normalize();
    swingTurn.identity().slerp(new THREE.Quaternion().setFromUnitVectors(swingFrom, swingTo), k);
    return out.copy(swingFrom).applyQuaternion(swingTurn).multiplyScalar(a * Math.pow(b / a, k));
  };
  /** Flies in an arc around a centre and turns the view on the way, instead of going straight through it. */
  function swing(flight, k) {
    const { around, startPosition: p, endPosition: q, startTarget: s, endTarget: t } = flight;
    between(p.clone().sub(around), q.clone().sub(around), k, camera.position).add(around);
    between(s.clone().sub(p), t.clone().sub(q), k, controls.target).add(camera.position);
  }

  function focusSkyDirection(skyLocalDir, labelName = "") {
    if (!camera || !controls || !skyAnchor) return;
    endLook();
    const worldDir = skyLocalDir.clone().normalize().applyQuaternion(skyAnchor.quaternion).normalize();
    const dist = Math.max(4, camera.position.distanceTo(controls.target));
    // around the Sun and at Earth the camera goes to the near side and looks out, so that nothing stands in the way
    const outside = atlasMode === "solar" || atlasMode === "satellites", centre = outside ? new THREE.Vector3() : controls.target.clone();
    const reach = atlasMode === "satellites" ? 9 : outside ? THREE.MathUtils.clamp(dist, 6, 60) : -dist;
    const endPos = centre.clone().addScaledVector(worldDir, reach);
    cameraFlight = {
      started: performance.now(),
      duration: outside ? 1700 : 900,
      startPosition: camera.position.clone(),
      endPosition: endPos,
      startTarget: controls.target.clone(),
      endTarget: outside ? endPos.clone().addScaledVector(worldDir, 3) : controls.target.clone(),
      around: outside ? centre : null,
    };
    if (labelName) onSelectInfo?.(`Centered toward ${labelName}`);
  }

  /**
   * Tens of thousands of stars leave no empty space 18 px wide. There a click has to land on a dot that
   * is large enough to see; the faint rest can be picked after zooming in, when their dots have grown.
   * Same size as in the vertex shader of the points.
   */
  function visibleReach(event){
    const sizes = universeMesh?.geometry?.getAttribute("aSize"), scale = universeMesh?.material?.uniforms?.uPerspectiveScale?.value;
    if(!sizes||!scale)return null;
    const margin = event.pointerType==="touch" ? 9 : 4;
    return (index,depth) => {
      const size = sizes.getX(index)*scale/Math.max(.02,depth);
      return size<VISIBLE_DOT_PX ? 0 : Math.min(18,size*.3+margin);
    };
  }

  function pickScreenPoint(records, attribute, event, threshold = 16, localParent = null, reachOf = null){
    if(!attribute||!camera||!records.length)return -1;
    const rect = renderer.domElement.getBoundingClientRect();
    const px = event.clientX-rect.left, py = event.clientY-rect.top;
    const vector = new THREE.Vector3();
    if(localParent)localParent.updateWorldMatrix(true,false);
    let best = -1, bestDistance = threshold*threshold;
    const step = records.length>250000 ? Math.max(1,Math.floor(records.length/250000)) : 1;
    for(let index=0; index<records.length; index+=step){
      vector.fromBufferAttribute(attribute,index);
      if(localParent)vector.applyMatrix4(localParent.matrixWorld);
      vector.project(camera);
      if(vector.z<-1||vector.z>1)continue;
      const x = (vector.x*.5+.5)*rect.width, y = (-vector.y*.5+.5)*rect.height;
      const distance = (x-px)**2+(y-py)**2;
      if(distance<bestDistance){
        if(reachOf){
          const depth = vector.fromBufferAttribute(attribute,index).applyMatrix4(camera.matrixWorldInverse).z*-1;
          if(distance>reachOf(index,depth)**2)continue;
        }
        bestDistance=distance;best=index;
      }
    }
    return best;
  }

  function createSun() {
    const group = new THREE.Group();
    const sunTex = cachedTexture(EXTRA_ASSETS.sunSurface, "extra:sunSurface", true);
    const material = new THREE.MeshBasicMaterial({ map: sunTex, color: 0xffebba, toneMapped: false });
    sun = new THREE.Mesh(new THREE.SphereGeometry(DISPLAY_RADII_AU.sun, 64, 40), material);
    sun.userData.objectId = "sun";
    sun.userData.isPlanetCore = true;
    const corona = new THREE.Mesh(
      new THREE.SphereGeometry(DISPLAY_RADII_AU.sun*1.36, 36, 24),
      new DeepShaderMaterial({
        vertexShader:`varying vec3 vN;varying vec3 vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
        fragmentShader:`varying vec3 vN;varying vec3 vV;void main(){float rim=pow(clamp(abs(dot(normalize(vN),normalize(vV))),0.0,1.0),2.6);gl_FragColor=vec4(1.0,.64,.22,rim*.55);}`,
        transparent:true,side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
      })
    );
    corona.userData.isAtmosphere = true;
    sunCorona = corona;
    sunFlare = new THREE.Sprite(new THREE.SpriteMaterial({
      map:cachedTexture(EXTRA_ASSETS.sunGlare,"extra:sunGlare",true),
      color:0xffdca0,transparent:true,opacity:.48,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false
    }));
    sunFlare.scale.set(DISPLAY_RADII_AU.sun*3.6,DISPLAY_RADII_AU.sun*3.6,1);
    sunFlare.userData.isHalo = true;
    sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map:cachedTexture(EXTRA_ASSETS.sunHalo,"extra:sunHalo",true),
      color:0xffc66e,transparent:true,opacity:.32,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false
    }));
    sunGlow.scale.set(DISPLAY_RADII_AU.sun*2.6,DISPLAY_RADII_AU.sun*2.6,1);
    sunGlow.userData.isHalo = true;
    group.add(corona,sun,sunFlare,sunGlow);
    group.userData.objectId = "sun";
    scene.add(group);
    sunGroup = group;
    worldMeshes.push(sun);
    meshById.set("sun",group);
  }

  function createOrbitGuides() {
    for (const [id,au] of Object.entries(ORBIT_AU)) {
      const radius=SCALE(au);
      const points=[];
      for(let index=0;index<=240;index++){
        const angle=index/240*Math.PI*2;
        points.push(new THREE.Vector3(Math.cos(angle)*radius,.025,Math.sin(angle)*radius));
      }
      const geometry=new THREE.BufferGeometry().setFromPoints(points);
      const material=new THREE.LineDashedMaterial({color:id==="earth"?0xbcb1ff:0x8b91af,transparent:true,opacity:id==="earth"?.42:.21,dashSize:.22,gapSize:.17});
      const line=new THREE.Line(geometry,material);
      line.computeLineDistances();
      line.userData.objectId=`orbit-${id}`;
      line.userData.layer="orbits";line.userData.orbitBody=id;
      orbitLines.push(line);worldGroup.add(line);
    }
  }

  function clearLines(lines){
    for(const line of lines){line.parent?.remove(line);line.geometry?.dispose();line.material?.dispose();}
    lines.length=0;
  }

  function setOrbitTraces(paths){
    clearLines(orbitLines);
    const colors={earth:0xbcb1ff,mercury:0xb9aaa1,venus:0xf2bd79,mars:0xf17f68,vesta:0xc8c5d4,ceres:0xc4b7a8,jupiter:0xe9b282,saturn:0xf2d59b,uranus:0x98e5df,neptune:0x759cff,orcus:0x9db4d2,pluto:0xd6a795,haumea:0xdff0ff,quaoar:0xd4a89c,makemake:0xe8b48e,gonggong:0xdf8e7f,eris:0xedf2fc,sedna:0xe37e69,halley:0x94e4c6};
    for(const path of paths||[]){
      if(!path.points||path.points.length<2)continue;
      const points=path.points.map(([x,y,z])=>new THREE.Vector3(x,z,-y));
      const material=new THREE.LineBasicMaterial({color:colors[path.id]||0x8b91af,transparent:true,opacity:path.id==="earth"?.62:.32,depthWrite:false,toneMapped:false});
      const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),material);
      line.userData.objectId=`orbit-${path.id}`;line.userData.layer="orbits";line.userData.orbitBody=path.id;worldGroup.add(line);orbitLines.push(line);
    }
    applyLayerVisibility();
  }

  function setTrajectory(path){
    if(trajectoryLine){trajectoryLine.parent?.remove(trajectoryLine);trajectoryLine.geometry.dispose();trajectoryLine.material.dispose();trajectoryLine=null;}
    if(!path?.points||path.points.length<2)return;
    const points=path.points.map(([x,y,z])=>new THREE.Vector3(x,z,-y));
    trajectoryLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineDashedMaterial({color:0x68ecd0,transparent:true,opacity:.9,dashSize:.08,gapSize:.04,depthWrite:false,toneMapped:false}));
    trajectoryLine.computeLineDistances();trajectoryLine.userData.layer="trajectory";worldGroup.add(trajectoryLine);applyLayerVisibility();
  }

  function rebuildConstellations() {
    if (!constellationGroup) return;
    for (const child of [...constellationGroup.children]) {
      if (child === artGroup) continue;   // Studio: art plates persist and fade on their own
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
      for (const m of mats) {
        if (m.map && !localTexturesHas(m.map)) m.map.dispose();
        m.dispose();
      }
      constellationGroup.remove(child);
    }
    const data = constellationCache;
    if (!data) {
      setExtraLabels("constellation", []);
      return;
    }
    const labels = [];
    const zodiacOnly = Boolean(constellationOptions.zodiacOnly);
    const nextAbbrs = new Set();

    for (const record of data.lines || []) {
      const abbr = record.abbr || record.id;
      if (zodiacOnly && !record.zodiac) continue;
      if (abbr) nextAbbrs.add(abbr);
      if (record.label && record.centroid) {
        const pos = new THREE.Vector3(record.centroid[0], record.centroid[1], record.centroid[2]);
        const cCardId = record.cardId || skyConstellationAbbrMap[abbr] || null;
        labels.push({
          key: `constellation:${record.id}`,
          className: "constellation",
          name: record.name || record.id,
          type: record.zodiac ? "Zodiac constellation" : "Constellation",
          position: pos,
          parent: constellationGroup,
          priority: record.zodiac ? 2 : 2.5,
          allowCenter: true,
          keepR: 4,
          onClick: event => tap(event, () => {
            setConstellationArtFocus(abbr);
            markSkyDirection(pos);
            if (cCardId) onSelectCard?.(cCardId, { ...record, cardId: cCardId });
            else onSelectInfo?.(`${record.name || record.id} · double-click to turn toward it`);
          }, () => focusSkyDirection(pos, `${record.name || record.id}${record.zodiac ? " (Zodiac)" : ""}`)),
        });
      }
    }
    activeConstAbbrs = nextAbbrs;

    if (constellationOptions.boundaries) {
      const boundarySrc = (data.boundaries && data.boundaries.length) ? data.boundaries : (data.lines || []).filter(r => r.points);
      for (const record of boundarySrc) {
        if (!record.points || record.points.length < 2) continue;
        if (zodiacOnly && !record.zodiac) continue;
        const geometry = new THREE.BufferGeometry().setFromPoints(record.points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
        const color = record.zodiac && zodiacOnly ? 0xffd57a : record.zodiac ? 0xdcb8ff : 0x7384bd;
        const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: zodiacOnly ? 0.68 : (record.zodiac ? 0.48 : 0.3), depthTest: false, depthWrite: false, toneMapped: false }));
        line.renderOrder = -852;
        line.userData.layer = "constellations";
        constellationGroup.add(line);
      }
    }

    if (constellationOptions.figures && Array.isArray(data.figures)) {
      for (const record of data.figures) {
        if (!record.points || record.points.length < 2) continue;
        if (zodiacOnly && !record.zodiac) continue;
        const geometry = new THREE.BufferGeometry().setFromPoints(record.points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
        const color = record.zodiac ? 0xffd57a : 0xa9b8ff;
        const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: zodiacOnly ? 0.92 : (record.zodiac ? 0.78 : 0.52), depthTest: false, depthWrite: false, toneMapped: false }));
        line.renderOrder = -850;
        line.userData.layer = "constellations";
        constellationGroup.add(line);
      }
    }

    dimSkyMap();
    syncConstellationArt();
    setExtraLabels("constellation", labels);
    applyLayerVisibility();
  }

  // ── Studio: OpenSpace constellation art plates ─────────────────────────────
  // Each plate sits where OpenSpace puts it (direction + Rz·Ry·Rx orientation,
  // mapped to J2000 by the server as axisU/axisV), so the drawing lines up with
  // the real stars. The sky uses 512 px copies; the plate in focus swaps to the
  // 2048 px original. Plates fade instead of popping.
  const ART_RADIUS = 90;
  const artPlates = new Map();          // abbr -> { mesh, item, target }
  let artFull = null;                   // { abbr, texture } full-res plate in focus
  let artFadeRaf = 0;
  function ensureArtPlates() {
    const items = constellationCache?.artwork;
    if (!Array.isArray(items) || !constellationGroup) return;
    if (!artGroup) { artGroup = new THREE.Group(); artGroup.userData.layer = "constellations"; artGroup.renderOrder = -860; constellationGroup.add(artGroup); }
    if (!artGroup.parent) constellationGroup.add(artGroup);
    for (const item of items) {
      if (artPlates.has(item.id) || !item.position || !item.axisU || !item.axisV) continue;
      const half = ART_RADIUS * Math.tan((item.halfAngle || 20) * Math.PI / 180);
      const tex = cachedTexture(item.thumbUrl || item.imageUrl, `constellationArt:${item.id}`, true);
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: item.zodiac ? 0xffe3ad : 0xd2dcff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), mat);
      const u = new THREE.Vector3(...item.axisU).normalize(), v = new THREE.Vector3(...item.axisV).normalize();
      const n = new THREE.Vector3().crossVectors(u, v);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
      mesh.position.set(...item.position).setLength(ART_RADIUS);
      mesh.renderOrder = -860; mesh.visible = false;
      mesh.userData.layer = "constellations"; mesh.userData.artAbbr = item.id;
      artGroup.add(mesh);
      artPlates.set(item.id, { mesh, item, target: 0 });
    }
  }
  /** How much of the map of constellations and zodiac is true where the camera is: 1 near the Sun, 0 far from it. */
  function skyMapHere() {
    if (atlasMode !== "universe" || !camera) return 1;
    return 1 - THREE.MathUtils.smoothstep(camera.position.length() * universeUnitPc, MAP_TRUE_PC, MAP_GONE_PC);
  }
  /** How much of the sky picture is true here: the Milky Way looks the same for some hundred light years, then it does not.
      The afterglow of the Big Bang is around every place. */
  function skyPictureHere() {
    if (atlasMode !== "universe" || !camera || skyStyle === "planck" || skyStyle === "cobe") return 1;
    return 1 - THREE.MathUtils.smoothstep(camera.position.length() * universeUnitPc, MILKY_TRUE_PC, MILKY_GONE_PC);
  }
  function fadeSky(map, picture) {
    setSkyMap(map);
    if (picture === skyPicture) return;
    const shown = picture > 0;
    skyPicture = picture;
    if (!skyDome || shown !== skyDome.visible) applySkyVisual();
    else skyDome.material.opacity = (skyDome.userData.full ?? 1) * picture;
  }
  /** Stars as seen from the Sun: everywhere in the Solar System, and behind no place that is far from it. */
  function sharedStars() { return (atlasMode !== "models" || modelPlace !== "plain") && layerState.starfield && skyMap > 0; }
  function dimSkyMap() {
    for (const points of [starPoints, skyCatalogStars]) if (points) points.material.uniforms.uDim.value = skyMap;
    for (const group of [constellationGroup, eclipticGroup]) group?.traverse(part => {
      if (part.material && !part.userData.artAbbr) part.material.opacity = (part.material.userData.full ??= part.material.opacity) * skyMap;
    });
  }
  function setSkyMap(k) {
    if (k === skyMap) return;
    const turned = (k > 0) !== (skyMap > 0);
    skyMap = k;
    dimSkyMap();
    if (constellationOptions.artwork) syncConstellationArt();
    if (turned) applyLayerVisibility();
  }
  function artTargetFor(entry) { return artWanted(entry) * skyMap; }
  function artWanted(entry) {
    const o = constellationOptions;
    if (!o.artwork) return 0;
    const { item } = entry, focus = o.artFocus;
    if (o.zodiacOnly && !item.zodiac) return 0;
    if (o.artMode === "zodiac" && !item.zodiac) return 0;
    if (o.artMode === "focus") return item.id === focus ? Math.min(1, o.artOpacity * 2.4) : 0;
    if (focus) return item.id === focus ? Math.min(1, o.artOpacity * 2.4) : o.artOpacity * 0.55;
    return o.artOpacity;
  }
  function syncConstellationArt() {
    if (constellationOptions.artwork) ensureArtPlates();
    for (const entry of artPlates.values()) entry.target = artTargetFor(entry);
    swapArtFull(constellationOptions.artwork ? constellationOptions.artFocus : null);
    if (!artFadeRaf) artFadeRaf = requestAnimationFrame(stepArtFade);
  }
  let artFadeLast = 0;
  function stepArtFade(now) {
    artFadeRaf = 0;
    // Time-based (about 0.6 s to settle) so slow GPUs fade as fast as quick ones.
    const dt = artFadeLast ? Math.min(0.5, (now - artFadeLast) / 1000) : 1 / 60;
    const k = 1 - Math.exp(-dt * 7);
    let moving = false;
    for (const { mesh, target } of artPlates.values()) {
      const m = mesh.material, d = target - m.opacity;
      if (Math.abs(d) < 0.004) m.opacity = target; else { m.opacity += d * k; moving = true; }
      mesh.visible = m.opacity > 0.002;
    }
    if (moving) artFadeRaf = requestAnimationFrame(stepArtFade); else artFadeLast = 0;
    if (moving) artFadeLast = now;
  }
  function swapArtFull(abbr) {
    if (artFull?.abbr === abbr) return;
    if (artFull) {
      const old = artPlates.get(artFull.abbr);
      if (old) old.mesh.material.map = cachedTexture(old.item.thumbUrl || old.item.imageUrl, `constellationArt:${old.item.id}`, true);
      artFull.texture.dispose(); artFull = null;
    }
    const entry = abbr && artPlates.get(abbr);
    if (!entry) return;
    const full = { abbr, texture: null };
    artFull = full;
    full.texture = new THREE.TextureLoader().load(entry.item.imageUrl, (t) => {
      if (artFull !== full) { t.dispose(); return; }
      t.anisotropy = Math.min(renderer?.capabilities?.getMaxAnisotropy?.() || 1, 8);
      entry.mesh.material.map = t; entry.mesh.material.needsUpdate = true;
    });
    full.texture.colorSpace = THREE.SRGBColorSpace;
  }
  function setConstellationArtFocus(abbr) {
    const next = abbr ? String(abbr).toUpperCase() : null;
    if (constellationOptions.artFocus === next) return;
    constellationOptions.artFocus = next;
    syncConstellationArt();
  }

  function setConstellationLines(data) {
    constellationCache = data;
    rebuildConstellations();
  }

  function setConstellationOptions(opts = {}) {
    if ("figures" in opts) constellationOptions.figures = Boolean(opts.figures);
    if ("boundaries" in opts) constellationOptions.boundaries = Boolean(opts.boundaries);
    if ("artwork" in opts) constellationOptions.artwork = Boolean(opts.artwork);
    if ("zodiacOnly" in opts) constellationOptions.zodiacOnly = Boolean(opts.zodiacOnly);
    if ("artOpacity" in opts) constellationOptions.artOpacity = Math.max(0, Math.min(1, Number(opts.artOpacity) || 0));
    if ("artMode" in opts && ["all", "zodiac", "focus"].includes(opts.artMode)) constellationOptions.artMode = opts.artMode;
    if ("artFocus" in opts) constellationOptions.artFocus = opts.artFocus ? String(opts.artFocus).toUpperCase() : null;
    const onlyArt = Object.keys(opts).every(k => k.startsWith("art"));
    if (onlyArt) syncConstellationArt(); else rebuildConstellations();
  }
  function getConstellationArt() {
    const { artwork, artOpacity, artMode, artFocus } = constellationOptions;
    return { enabled: artwork, opacity: artOpacity, mode: artMode, focus: artFocus, focusName: artPlates.get(artFocus)?.item.name || artFocus, plates: artPlates.size, fullRes: artFull?.abbr || null,
      shown: [...artPlates.values()].filter(e => e.mesh.visible).map(e => e.item.id) };
  }

  /** Meteors burn up in the air of the Earth: they belong to the sky of a camera close to it. */
  function meteorsHere(){
    if(!camera)return false;
    if(atlasMode==="satellites")return camera.position.length()<EARTH_VIEW_RADIUS*60;
    if(atlasMode==="models")return modelPlace==="earth";
    const earth=atlasMode==="solar"&&meshById.get("earth");
    return Boolean(earth)&&camera.position.distanceTo(earth.getWorldPosition(tmpVecC))<.6;
  }
  function keepMeteors(){
    if(!meteorGroup||!layerState.meteor)return;
    meteorGroup.visible=meteorsHere();
    const id=meteorGroup.userData.shower;
    if(id&&showerAt(id,clock.t).text!==meteorGroup.userData.night)setMeteorShower(id);
  }

  function setMeteorShower(id, focusRadiant = false){
    if(!meteorGroup)return;
    for(const child of [...meteorGroup.children]){child.geometry?.dispose();child.material?.dispose();}
    meteorGroup.clear();
    meteorGroup.visible=id!=="off";
    layerState.meteor=id!=="off";
    if(!meteorGroup.visible){setExtraLabels("meteor",[]);return;}
    const shower=METEOR_SHOWERS[id];if(!shower)return;
    meteorGroup.userData.shower=id;meteorGroup.visible=meteorsHere();
    const night=meteorGroup.userData.night=showerAt(id,clock.t).text;
    const [ra,dec]=[shower.ra,shower.dec].map(THREE.MathUtils.degToRad);
    const center=new THREE.Vector3(Math.cos(dec)*Math.cos(ra),Math.sin(dec),-Math.cos(dec)*Math.sin(ra)).normalize();
    const count=200,positions=new Float32Array(count*6),colors=new Float32Array(count*6),meteors=[];
    let seed=id.split("").reduce((value,char)=>(value*33+char.charCodeAt(0))>>>0,5381);
    const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    const refUp=Math.abs(center.y)<0.95?new THREE.Vector3(0,1,0):new THREE.Vector3(1,0,0);
    const tangent=refUp.clone().cross(center).normalize(),bitangent=center.clone().cross(tangent).normalize();
    for(let index=0;index<count;index++){
      const az=random()*Math.PI*2;
      const outDir=tangent.clone().multiplyScalar(Math.cos(az)).addScaledVector(bitangent,Math.sin(az)).normalize();
      meteors.push({
        center,
        outDir,
        phase:random()*1.0,
        speed:0.22+random()*0.38,
        maxAngle:0.28+random()*0.44,
        trailAngle:0.045+random()*0.095,
      });
      // Bright cyan-white leading head fading to sapphire-violet tail
      colors[index*6]=0.35; colors[index*6+1]=0.55; colors[index*6+2]=1.0;
      colors[index*6+3]=0.96; colors[index*6+4]=0.98; colors[index*6+5]=1.0;
    }
    meteorGroup.userData.meteors=meteors;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));
    const lines=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.92,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
    lines.frustumCulled=false;
    lines.renderOrder=-840;
    lines.userData.layer="meteor";meteorGroup.add(lines);
    const flare=new THREE.Sprite(new THREE.SpriteMaterial({map:focusSpriteTexture("star"),color:0xd8f0ff,transparent:true,opacity:.78,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
    flare.position.copy(center.clone().multiplyScalar(90));
    flare.scale.setScalar(4.8);
    flare.renderOrder=-839;
    meteorGroup.add(flare);
    const ring=new THREE.Sprite(new THREE.SpriteMaterial({map:reticleTexture(),color:0x9fe6ff,transparent:true,opacity:.65,depthTest:false,depthWrite:false,toneMapped:false}));
    ring.position.copy(center.clone().multiplyScalar(90));
    ring.scale.setScalar(6.5);
    ring.renderOrder=-838;
    meteorGroup.add(ring);
    setExtraLabels("meteor",[{
      key:"meteor:radiant",className:"meteor",
      name:`${shower.name} radiant`,
      type:night,
      position:center.clone().multiplyScalar(90),parent:meteorGroup,priority:2,keepR:18,
      onClick:event=>tap(event,()=>{
        markSkyDirection(center);
        if(shower.cardId) onSelectCard?.(shower.cardId, shower);
        else onSelectInfo?.(`${shower.name} radiant · double-click to turn toward it`);
      },()=>focusSkyDirection(center, `${shower.name} meteor radiant`))
    }]);
    if(focusRadiant) focusSkyDirection(center, `${shower.name} meteor radiant`);
  }

  function setExtraLabels(group,items){
    const incoming=new Map();
    for(const item of items){
      const key=item.key||`${group}:${++extraLabelSerial}`;
      incoming.set(key,item);
    }
    for(const [key,entry] of [...extraLabels]){
      if(entry.group!==group)continue;
      if(!incoming.has(key)){
        entry.el.remove();
        extraLabels.delete(key);
      }
    }
    for(const [key,item] of incoming){
      const existing=extraLabels.get(key);
      if(existing){
        existing.position.copy(item.position);
        existing.parent=item.parent||null;
        existing.priority=item.priority??6;
        existing.keepR=item.keepR??9;
        existing.allowCenter=Boolean(item.allowCenter);
        existing.constAbbr=item.constAbbr||null;
        existing.record=item.record||null;
        existing.onClick=item.onClick||null;
        const b=existing.el.querySelector("b"),sm=existing.el.querySelector("small");
        if(b&&b.textContent!==(item.name||"Object"))b.textContent=item.name||"Object";
        if(sm&&sm.textContent!==(item.type||"Catalog object"))sm.textContent=item.type||"Catalog object";
        continue;
      }
      const el=document.createElement("button");
      el.type="button";el.tabIndex=-1;   // the layer is hidden from screen readers; names are reached by search
      el.className=`extra-label ${item.className||""}`.trim();
      const name=document.createElement("b");name.textContent=item.name||"Object";
      const type=document.createElement("small");type.textContent=item.type||"Catalog object";
      el.append(name,type);
      bindLabelClick(el,event=>{
        const cur=extraLabels.get(key);
        if(cur?.onClick){cur.onClick(event);return;}
        if(cur?.record){
          if(group==="universe"||group==="focus"||group==="selected")tapUniverseRecord(event,cur.record);
          else if(group.startsWith("satellite"))tapSatelliteRecord(event,cur.record);
          else onSelectPoint?.(cur.record);
        }
      });
      labels.appendChild(el);
      extraLabels.set(key,{
        el,group,position:item.position.clone(),parent:item.parent||null,
        priority:item.priority??6,keepR:item.keepR??9,allowCenter:Boolean(item.allowCenter),
        constAbbr:item.constAbbr||null,record:item.record||null,onClick:item.onClick||null
      });
    }
  }

  function setUniverseLabels(points,catalogId){
    const items=[];
    if(catalogId==="milky-way"){
      items.push({key:"universe:milkyway",name:"Milky Way Core",type:"Galactocentric bulge · ~8 kpc from Sun",position:new THREE.Vector3(8,0,0),priority:0,keepR:16});
      items.push({key:"universe:solar",name:"Solar System",type:"Local reference (0 kpc)",position:new THREE.Vector3(0,0,0),priority:1,keepR:14});
    }else{
      const named=points.filter(point=>point.properName).slice(0,18);
      const candidates=named.length?named:points.slice(0,10);
      for(const point of candidates){
        const name=point.properName||(/^[A-Za-z][A-Za-z0-9 +\-]+$/.test(point.name||"")?point.name:"");
        if(!name||/^(Point|Catalog|Object) /i.test(name))continue;
        items.push({key:`universe:${point.name}:${point.x}:${point.y}`,name,type:point.catalogLabel||catalogId,position:new THREE.Vector3(point.x,point.z,-point.y),priority:point.properName?1:6,keepR:point.properName?12:9,record:point});
      }
    }
    setExtraLabels("universe",items);
  }

  function setSkyBackground(style){
    skyStyle = SKY_TEXTURES[style] || style === "stars" ? style : "visible";
    if(skyStyle!=="stars")loadSkyTexture(skyStyle);
    applySkyVisual();
    starPoints.visible=sharedStars();
    if(skyCatalogStars)skyCatalogStars.visible=sharedStars();
  }

  function loadSkyTexture(style){
    const entry=SKY_TEXTURES[style];if(!entry)return;
    const useHigh=Boolean(highDetailEnabled&&entry.urlHigh&&(renderer?.capabilities?.maxTextureSize||4096)>=8192);
    const key=`${style}:${useHigh?"high":"base"}`;
    if(skyTextures.has(key)){
      if(skyStyle===style)applySkyVisual();
      return;
    }
    const url=useHigh?entry.urlHigh:entry.url;
    const texture=new THREE.TextureLoader().load(url,()=>{
      texture.anisotropy=Math.min(renderer?.capabilities?.getMaxAnisotropy?.()||1,8);
      texture.needsUpdate=true;
      if(skyStyle===style)applySkyVisual();
    },undefined,()=>onModelError?.(new Error(`Could not load local sky map: ${style}`)));
    texture.wrapS=THREE.RepeatWrapping;
    texture.wrapT=THREE.ClampToEdgeWrapping;
    texture.repeat.x=-1;
    texture.offset.x=1;
    texture.colorSpace=THREE.SRGBColorSpace;
    skyTextures.set(key,texture);
    skyTextures.set(style,texture);
  }

  function ensureSkyDome(){
    if(skyDome||!skyAnchor)return skyDome;
    const material=new THREE.MeshBasicMaterial({
      color:0xffffff,side:THREE.BackSide,transparent:true,opacity:.72,
      depthTest:false,depthWrite:false,toneMapped:false
    });
    skyDome=new THREE.Mesh(new THREE.SphereGeometry(4500,64,32),material);
    skyDome.quaternion.copy(Q_GALACTIC_TO_J2000);
    skyDome.renderOrder=-1000;
    skyDome.frustumCulled=false;
    skyAnchor.add(skyDome);
    return skyDome;
  }

  /** The brightness from Settings, on top of what the sky tone needs. */
  function applyExposure(){
    if(renderer)renderer.toneMappingExposure=THREE.MathUtils.clamp(exposure*(SKY_MOODS[skyMood]||SKY_MOODS.night).exposure,.3,3);
  }

  function applySkyVisual(){
    const mood=SKY_MOODS[skyMood]||SKY_MOODS.night;
    applyExposure();
    scene.background=new THREE.Color(mood.color);
    if(spaceTint)scene.background.lerp(tmpColor.set(spaceTint.color),spaceTint.amount*.9);
    scene.backgroundIntensity=1;
    if(skyStyle==="stars"||(atlasMode==="models"&&modelPlace==="plain")){
      if(skyDome)skyDome.visible=false;
      return;
    }
    const texture=skyTextures.get(skyStyle);
    if(texture?.image){
      const entry=SKY_TEXTURES[skyStyle];
      const dome=ensureSkyDome();
      dome.material.map=texture;
      dome.userData.full=THREE.MathUtils.clamp(skyBrightness*(entry?.intensity??.8),.12,.96);
      dome.material.opacity=dome.userData.full*skyPicture;
      dome.material.color.set(0xffffff);
      if(spaceTint)dome.material.color.lerp(tmpColor.set(spaceTint.glow),spaceTint.amount);
      dome.material.needsUpdate=true;
      dome.visible=skyPicture>0;
    }else if(skyDome){
      skyDome.visible=false;
    }
  }

  function setSkyBrightness(value){
    skyBrightness=THREE.MathUtils.clamp(Number(value)||1,.15,1.6);
    applySkyVisual();
  }

  /** The colour chosen in Settings also colours space: the dark between the stars and the Milky Way. */
  function setSpaceTint(tint){
    spaceTint=tint;
    applySkyVisual();
  }

  function setSkyMood(value){
    skyMood=SKY_MOODS[value]?value:"night";
    applySkyVisual();
  }

  /** The faint stars between the bright ones (magnitude 5.6 to 7.0): real ones, measured by Hipparcos (engine/gaia.py). */
  function setFaintStars(list){
    if(!starPoints||!list?.length)return;
    const count=list.length/4,positions=new Float32Array(count*3),colors=new Float32Array(count*3),sizes=new Float32Array(count);
    for(let i=0;i<count;i++){
      skyDirectionForRaDec(list[i*4],list[i*4+1]).multiplyScalar(4300).toArray(positions,i*3);
      bvToColor(list[i*4+3]).toArray(colors,i*3);
      sizes[i]=THREE.MathUtils.clamp(1.15+(7-list[i*4+2])*1.1,1.1,2.8);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.BufferAttribute(positions,3));
    geo.setAttribute("aColor",new THREE.BufferAttribute(colors,3));
    geo.setAttribute("aSize",new THREE.BufferAttribute(sizes,1));
    starPoints.geometry.dispose();starPoints.geometry=geo;
  }

  function createStars() {
    const geo=new THREE.BufferGeometry();
    for(const [name,size] of [["position",3],["aColor",3],["aSize",1]])geo.setAttribute(name,new THREE.BufferAttribute(new Float32Array(0),size));
    const material=new DeepShaderMaterial({
      uniforms:{uMap:{value:cachedTexture(EXTRA_ASSETS.starGlare,"extra:starGlare",true)},uPixelRatio:{value:Math.min(window.devicePixelRatio||1,2)},uOpacity:{value:0.46},uDim:{value:1}},
      vertexShader:`uniform float uPixelRatio;attribute vec3 aColor;attribute float aSize;varying vec3 vColor;void main(){vColor=aColor;gl_PointSize=aSize*uPixelRatio;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`uniform sampler2D uMap;uniform float uOpacity,uDim;varying vec3 vColor;void main(){vec4 texel=texture2D(uMap,gl_PointCoord);if(texel.a<.02)discard;gl_FragColor=vec4(vColor*texel.rgb,texel.a*uOpacity*uDim);}`,
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false
    });
    const points=new THREE.Points(geo,material);
    points.renderOrder=-900;
    points.frustumCulled=false;
    points.userData.skyStars=true;
    return points;
  }

  function skyDirectionForRaDec(raDeg, decDeg) {
    const ra = THREE.MathUtils.degToRad(Number(raDeg) || 0);
    const dec = THREE.MathUtils.degToRad(Number(decDeg) || 0);
    return new THREE.Vector3(Math.cos(dec) * Math.cos(ra), Math.sin(dec), -Math.cos(dec) * Math.sin(ra)).normalize();
  }

  function bvToColor(ci) {
    const bv = THREE.MathUtils.clamp(Number.isFinite(Number(ci)) ? Number(ci) : 0.35, -0.35, 1.85);
    if (bv < 0.0) return new THREE.Color(0x9fc2ff).lerp(new THREE.Color(0xeef3ff), (bv + 0.35) / 0.35);
    if (bv < 0.45) return new THREE.Color(0xeef3ff).lerp(new THREE.Color(0xfff7e6), bv / 0.45);
    if (bv < 1.0) return new THREE.Color(0xfff7e6).lerp(new THREE.Color(0xffd79b), (bv - 0.45) / 0.55);
    return new THREE.Color(0xffd79b).lerp(new THREE.Color(0xff9c66), (bv - 1.0) / 0.85);
  }

  function setSkyStars(data) {
    if (!data || !skyAnchor) return;
    skyConstellationAbbrMap = { ...skyConstellationAbbrMap, ...(data.abbrToCardId || {}) };
    if (skyCatalogStars) {
      skyAnchor.remove(skyCatalogStars);
      skyCatalogStars.geometry?.dispose();
      skyCatalogStars.material?.dispose();
      skyCatalogStars = null;
    }
    const rawStars = Array.isArray(data.stars) ? data.stars : [];
    const count = rawStars.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const R = 81.2;
    const records = [];
    for (let i = 0; i < count; i++) {
      const s = rawStars[i];
      const vec = skyDirectionForRaDec(s.ra, s.dec);
      const px = vec.x * R, py = vec.y * R, pz = vec.z * R;
      positions[i * 3] = px; positions[i * 3 + 1] = py; positions[i * 3 + 2] = pz;
      const col = bvToColor(s.ci);
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
      const mag = Number(s.mag ?? 5.5);
      sizes[i] = THREE.MathUtils.clamp((6.6 - mag) * (s.name ? 2.25 : 1.75), 1.8, 13.8);
      records.push({
        ...s,
        vec,
        worldPos: new THREE.Vector3(px, py, pz),
        cardId: s.cardId || skyConstellationAbbrMap[s.constAbbr] || null,
      });
    }
    skyStarRecords = records;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    skyStarPickAttr = geo.getAttribute("position");
    const material = new DeepShaderMaterial({
      uniforms: {
        uMap: { value: cachedTexture(EXTRA_ASSETS.starGlare, "extra:starGlare", true) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uOpacity: { value: 0.96 }, uDim: { value: skyMap },
      },
      vertexShader: `uniform float uPixelRatio;attribute vec3 aColor;attribute float aSize;varying vec3 vColor;void main(){vColor=aColor;gl_PointSize=aSize*uPixelRatio;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `uniform sampler2D uMap;uniform float uOpacity,uDim;varying vec3 vColor;void main(){vec4 texel=texture2D(uMap,gl_PointCoord);if(texel.a<.02)discard;gl_FragColor=vec4(vColor*texel.rgb,texel.a*uOpacity*uDim);}`,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    skyCatalogStars = new THREE.Points(geo, material);
    skyCatalogStars.renderOrder = -880;
    skyCatalogStars.frustumCulled = false;
    skyCatalogStars.userData.layer = "starfield";
    skyCatalogStars.visible = sharedStars();
    skyAnchor.add(skyCatalogStars);

    // Populate clean constellation star labels: guarantee brightest stars per constellation + top bright stars overall
    const byId = new Map();
    const constStarsObj = data.constellationStars || {};
    const recordById = new Map(records.map(r => [r.id, r]));
    for (const [abbr, list] of Object.entries(constStarsObj)) {
      for (const entry of (list || []).slice(0, 2)) {
        const matched = recordById.get(entry.id) || {
          ...entry,
          constAbbr: abbr,
          vec: skyDirectionForRaDec(entry.ra, entry.dec),
          worldPos: skyDirectionForRaDec(entry.ra, entry.dec).multiplyScalar(R),
        };
        if (matched.name && !byId.has(matched.id)) byId.set(matched.id, matched);
      }
    }
    const sortedNamed = records.filter(r => r.name && !r.isFallbackName).sort((a, b) => Number(a.mag) - Number(b.mag));
    for (const r of sortedNamed) {
      if (byId.size >= 260) break;
      if (!byId.has(r.id)) byId.set(r.id, r);
    }
    const labelItems = [...byId.values()].sort((a, b) => Number(a.mag) - Number(b.mag)).map(star => {
      const magNum = Number(star.mag ?? 4);
      const constCard = star.constCardId || skyConstellationAbbrMap[star.constAbbr] || null;
      const targetCard = star.cardId || constCard;
      const cleanName = star.isFallbackName
        ? String(star.name || "").replace(/\s*\(mag [^)]+\)/i, "").replace(/★#?/, "").trim()
        : star.name;
      return {
        key: `cstar:${star.id}`,
        className: "star-name",
        name: cleanName,
        type: `${star.constAbbr || "SKY"} · mag ${magNum.toFixed(1)}`,
        position: star.worldPos.clone(),
        parent: skyAnchor,
        priority: (star.isFallbackName ? 6.5 : 3) + THREE.MathUtils.clamp(magNum, -1.5, 6) * 0.55,
        keepR: Math.max(8, Math.round(13 - Math.min(Math.max(magNum, 0), 5))),
        allowCenter: false,
        constAbbr: star.constAbbr,
        record: star,
        onClick: event => tap(event,
          () => onSelectCard?.(targetCard, { ...star, name: cleanName, constCardId: constCard, cardId: targetCard }),
          () => focusSkyDirection(star.vec, cleanName)),
      };
    });
    setExtraLabels("constellationStar", labelItems);
    if (constellationCache) rebuildConstellations();
  }

  function createFocusMarker(){
    focusGroup=new THREE.Group();
    focusGroup.visible=false;
    focusGroup.renderOrder=950;
    scene.add(focusGroup);
    focus3DRoot=new THREE.Group();
    focusGroup.add(focus3DRoot);
    focusSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:focusSpriteTexture("star"),color:0xcfe0ff,transparent:true,opacity:.92,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
    focusSprite.renderOrder=951;
    focusGroup.add(focusSprite);
    focusRingSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:reticleTexture(),color:0xa8c8ff,transparent:true,opacity:.75,depthTest:false,depthWrite:false,toneMapped:false}));
    focusRingSprite.renderOrder=952;
    focusGroup.add(focusRingSprite);
  }

  function clearFocus3DRoot(){
    animatedExoPlanets.length=0;
    if(!focus3DRoot)return;
    for(const child of [...focus3DRoot.children]){
      focus3DRoot.remove(child);
      child.traverse?.(part=>{
        part.geometry?.dispose();
        const mats=Array.isArray(part.material)?part.material:part.material?[part.material]:[];
        for(const mat of mats){if(mat.map&&!localTexturesHas(mat.map))mat.map.dispose();mat.dispose();}
      });
    }
  }

  /** The measured orbits of one system. What nobody has measured is drawn with a broken line, and the card says what is a drawing. */
  function drawExoPlanets(root,system,size,hostStar,halo,record){
    if(system?.star?.temperature){
      const T=system.star.temperature,tint=bvToColor(THREE.MathUtils.clamp(8540/T-.865,-.35,1.85));
      hostStar.material.color.copy(tint);halo.material.color.copy(tint);
    }
    const count=Math.max(1,Number(record.planetCount)||1);
    const layout=exoLayout(system||{star:{},planets:Array.from({length:count},()=>({}))},size);
    if(layout.zone){
      const ring=new THREE.Mesh(makeRadialRingGeometry(layout.zone[0],layout.zone[1],96),new THREE.MeshBasicMaterial({map:cachedTexture(EXTRA_ASSETS.habZone,"extra:habZone",true),transparent:true,opacity:.48,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
      ring.rotation.x=-Math.PI/2;root.add(ring);
    }
    const spot=(r,angle)=>new THREE.Vector3(Math.cos(angle)*r,0,-Math.sin(angle)*r);
    const quickest=Math.min(...layout.planets.map(p=>p.periodDays||Infinity));
    layout.planets.forEach((p,i)=>{
      const known=Boolean(p.au&&layout.reach),r=known?0:size*(.3+.62*(i+1)/layout.planets.length);
      const at=M=>{if(!known)return spot(r,M);const [au,angle]=onEllipse(p,M);return spot(layout.reach(au),angle);};
      const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({length:145},(_,k)=>at(k/72*Math.PI))),
        known?new THREE.LineBasicMaterial({color:0x7ea8ff,transparent:true,opacity:.55,depthWrite:false}):new THREE.LineDashedMaterial({color:0x9a9fb5,transparent:true,opacity:.4,dashSize:size*.03,gapSize:size*.03,depthWrite:false}));
      if(!known)line.computeLineDistances();
      // size: larger planets larger, not to scale; colour: by kind (rock, icy, giant), nobody has seen them
      const earths=p.earthRadii||1.5,ball=new THREE.Mesh(new THREE.SphereGeometry(size*THREE.MathUtils.clamp(.014*Math.pow(earths,.42),.01,.042),20,14),new THREE.MeshBasicMaterial({color:earths<1.8?0xc9b09a:earths<6?0x8fc6da:0xe0bd92,toneMapped:false}));
      let M=i*2.1;ball.position.copy(at(M));root.add(line,ball);
      const pace=Number.isFinite(quickest)&&p.periodDays?.012*quickest/p.periodDays:0;      // the true ratio of their years
      if(pace)animatedExoPlanets.push({move(turns){M+=pace*turns;ball.position.copy(at(M));}});
    });
  }

  function buildFocus3DObject(record, catalogId, scaleRadius){
    clearFocus3DRoot();
    if(!focus3DRoot||!record)return;
    const baseSize=Math.max(.02,scaleRadius);
    if(catalogId==="exoplanets"){
      // 3D Host star + OpenSpace Habitable Zone + orbital disc + orbiting exoplanets
      const starGeo=new THREE.SphereGeometry(baseSize*.16,32,20);
      const starMat=new THREE.MeshBasicMaterial({map:cachedTexture(EXTRA_ASSETS.exoSun,"extra:exoSun",true),color:0xffe4b5,toneMapped:false});
      const hostStar=new THREE.Mesh(starGeo,starMat);
      const starHalo=new THREE.Sprite(new THREE.SpriteMaterial({map:cachedTexture(EXTRA_ASSETS.exoHalo,"extra:exoHalo",true),color:0xffd89e,transparent:true,opacity:.7,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
      starHalo.scale.setScalar(baseSize*.85);
      focus3DRoot.add(hostStar,starHalo);

      const root=focus3DRoot,mark=hostStar;
      exoSystem(record.name).then(system=>{if(mark.parent===root)drawExoPlanets(root,system,baseSize,hostStar,starHalo,record);});
      return;
    }
    if(catalogId==="stars"||catalogId==="brown-dwarfs"){
      const tint=colorIndex(record.colorIndex);
      const starSphere=new THREE.Mesh(
        new THREE.SphereGeometry(baseSize*.22,36,24),
        new THREE.MeshBasicMaterial({map:cachedTexture(EXTRA_ASSETS.sunSurface,"extra:sunSurface",true),color:tint.clone().lerp(new THREE.Color(0xffffff),.35),toneMapped:false})
      );
      const corona=new THREE.Mesh(
        new THREE.SphereGeometry(baseSize*.29,28,18),
        new THREE.MeshBasicMaterial({color:tint,transparent:true,opacity:.26,side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false})
      );
      focus3DRoot.add(starSphere,corona);
      return;
    }
    if(catalogId==="galaxies"&&record.textureFile){
      const tex=cachedTexture(`${EXTRA_ASSETS.tullyTexturesBase}${record.textureFile}`,`tully:${record.textureFile}`,true);
      const plane=new THREE.Mesh(
        new THREE.PlaneGeometry(baseSize*1.25,baseSize*1.25),
        new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:.95,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false})
      );
      if(Array.isArray(record.orientation)&&record.orientation.length===6){
        const u=new THREE.Vector3(record.orientation[0],record.orientation[2],-record.orientation[1]).normalize();
        const v=new THREE.Vector3(record.orientation[3],record.orientation[5],-record.orientation[4]).normalize();
        const n=new THREE.Vector3().crossVectors(u,v).normalize();
        if(n.lengthSq()>.1)plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u,v,n));
      }
      focus3DRoot.add(plane);
    }
  }

  function makeRadialRingGeometry(innerRadius, outerRadius, thetaSegments = 128) {
    const geometry = new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments, 2);
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    const span = Math.max(1e-6, outerRadius - innerRadius);
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      const u = THREE.MathUtils.clamp((r - innerRadius) / span, 0.002, 0.998);
      uv.setXY(i, u, 0.5);
    }
    uv.needsUpdate = true;
    return geometry;
  }

  function focusSpriteTexture(kind){
    if(catalogSprites.has(`focus:${kind}`))return catalogSprites.get(`focus:${kind}`);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
    const ctx=canvas.getContext("2d"),center=256;
    if(kind==="galaxy"){
      const halo=ctx.createRadialGradient(center,center,4,center,center,250);
      halo.addColorStop(0,"#fff");halo.addColorStop(.12,"#fff4d8");halo.addColorStop(.32,"#c4c8ff88");halo.addColorStop(.62,"#7f8cff2e");halo.addColorStop(1,"#6577ff00");
      ctx.fillStyle=halo;ctx.fillRect(0,0,512,512);
      ctx.save();ctx.translate(center,center);ctx.rotate(-.24);
      for(let arm=0;arm<4;arm++){
        ctx.save();ctx.rotate(arm*Math.PI/2);
        for(let pass=0;pass<24;pass++){
          const t=pass/23,radius=8+t*238,angle=t*4.8,w=4+t*34;
          const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius*.5;
          const dust=ctx.createRadialGradient(x,y,1,x,y,w);
          const alpha=.30*(1-t*.7);
          dust.addColorStop(0,`rgba(220,225,255,${alpha})`);
          dust.addColorStop(.35,`rgba(150,160,255,${alpha*.65})`);
          dust.addColorStop(.7,`rgba(255,186,160,${alpha*.25})`);
          dust.addColorStop(1,"rgba(90,100,255,0)");
          ctx.fillStyle=dust;ctx.fillRect(x-w,y-w*.55,w*2,w*1.1);
        }
        ctx.restore();
      }
      const core=ctx.createRadialGradient(center,center,2,center,center,78);
      core.addColorStop(0,"#fff");core.addColorStop(.18,"#fff6df");core.addColorStop(.5,"#ffd9a8cc");core.addColorStop(1,"#ffb26f00");
      ctx.fillStyle=core;ctx.beginPath();ctx.arc(center,center,78,0,Math.PI*2);ctx.fill();
      ctx.restore();
    }else if(kind==="nebula"){
      for(const [x,y,r,color] of [[210,250,170,"#d09bffb0"],[310,220,145,"#79b5ff9e"],[268,320,155,"#ff8fc28c"]]){
        const cloud=ctx.createRadialGradient(x,y,2,x,y,r);cloud.addColorStop(0,color);cloud.addColorStop(.55,color.replace(/b0|9e|8c/,"55"));cloud.addColorStop(1,"#728fff00");ctx.fillStyle=cloud;ctx.fillRect(x-r,y-r,r*2,r*2);
      }
      const core=ctx.createRadialGradient(center,center,2,center,center,80);core.addColorStop(0,"#fff");core.addColorStop(.2,"#fdf3ffff");core.addColorStop(1,"#d6b3ff00");ctx.fillStyle=core;ctx.fillRect(150,150,212,212);
    }else{
      const glow=ctx.createRadialGradient(center,center,1,center,center,245);
      glow.addColorStop(0,"#ffffff");glow.addColorStop(.05,"#fffdf4");glow.addColorStop(.15,"#ffeec8cc");glow.addColorStop(.38,"#b8ceff55");glow.addColorStop(.7,"#89a8ff1c");glow.addColorStop(1,"#8098ff00");
      ctx.fillStyle=glow;ctx.fillRect(0,0,512,512);
      ctx.save();ctx.translate(center,center);ctx.globalCompositeOperation="lighter";
      for(const angle of [0,Math.PI/2,Math.PI/5,Math.PI*4/5]){
        ctx.save();ctx.rotate(angle);const ray=ctx.createLinearGradient(-230,0,230,0);ray.addColorStop(0,"#ffffff00");ray.addColorStop(.48,"#eef5ffb0");ray.addColorStop(.5,"#ffffffdd");ray.addColorStop(.52,"#eef5ffb0");ray.addColorStop(1,"#ffffff00");ctx.fillStyle=ray;ctx.fillRect(-230,-2.2,460,4.4);ctx.restore();
      }
      ctx.restore();
    }
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    catalogSprites.set(`focus:${kind}`,texture);return texture;
  }

  function reticleTexture(){
    if(catalogSprites.has("reticle"))return catalogSprites.get("reticle");
    const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
    const ctx=canvas.getContext("2d");
    ctx.strokeStyle="rgba(190,215,255,.9)";ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(256,256,238,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle="rgba(150,190,255,.42)";ctx.lineWidth=1;
    ctx.beginPath();ctx.arc(256,256,216,0,Math.PI*2);ctx.stroke();
    for(let index=0;index<24;index++){
      const angle=index/24*Math.PI*2,inner=index%6===0?204:226,outer=238;
      ctx.strokeStyle=index%6===0?"rgba(220,235,255,.95)":"rgba(150,185,255,.55)";
      ctx.lineWidth=index%6===0?3:1.4;
      ctx.beginPath();ctx.moveTo(256+Math.cos(angle)*inner,256+Math.sin(angle)*inner);ctx.lineTo(256+Math.cos(angle)*outer,256+Math.sin(angle)*outer);ctx.stroke();
    }
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    catalogSprites.set("reticle",texture);return texture;
  }

  function createBelt(count = 1400, minAu = 2.08, maxAu = 3.28, ySpread = .22, baseColorHex = 0xbcb0c0, rockRadius = .011, kirkwood = true) {
    const baseGeo = new THREE.IcosahedronGeometry(rockRadius, 0);
    const posAttr = baseGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const n = 0.72 + ((i * 37) % 13) * 0.04;
      posAttr.setXYZ(i, posAttr.getX(i) * n * 1.2, posAttr.getY(i) * n * 0.78, posAttr.getZ(i) * n);
    }
    baseGeo.computeVertexNormals();
    const beltMat = new THREE.MeshStandardMaterial({ color: baseColorHex, roughness: 0.92, metalness: 0.08 });
    const mesh = new THREE.InstancedMesh(baseGeo, beltMat, count);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const baseColor = new THREE.Color(baseColorHex);
    for (let i = 0; i < count; i++) {
      let au = THREE.MathUtils.randFloat(minAu, maxAu);
      if (kirkwood && (Math.abs(au - 2.5) < 0.05 || Math.abs(au - 2.82) < 0.04 || Math.abs(au - 2.95) < 0.03)) {
        au += 0.14;
      }
      const radius = SCALE(au);
      const angle = Math.random() * Math.PI * 2;
      dummy.position.set(Math.cos(angle) * radius, THREE.MathUtils.randFloatSpread(ySpread), Math.sin(angle) * radius);
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI * 2, Math.random() * Math.PI);
      const s = 0.55 + Math.random() * 1.45;
      dummy.scale.set(s * 1.2, s * 0.85, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const shade = THREE.MathUtils.randFloat(0.62, 1.14);
      tint.copy(baseColor).multiplyScalar(shade);
      mesh.setColorAt(i, tint);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  function createTrojanBelt() {
    const count = 440;
    const baseGeo = new THREE.IcosahedronGeometry(0.015, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xa4b59e, roughness: 0.94, metalness: 0.04 });
    const mesh = new THREE.InstancedMesh(baseGeo, mat, count);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const baseRadius = SCALE(ORBIT_AU.jupiter);
    for (let i = 0; i < count; i++) {
      const lobe = i % 2 === 0 ? Math.PI / 3 : -Math.PI / 3;
      const angle = lobe + (Math.random() - 0.5) * 0.42;
      const r = baseRadius + (Math.random() - 0.5) * 0.55;
      dummy.position.set(Math.cos(angle) * r, THREE.MathUtils.randFloatSpread(0.32), Math.sin(angle) * r);
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      dummy.scale.setScalar(0.6 + Math.random() * 1.3);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.28 + Math.random() * 0.06, 0.22, 0.46 + Math.random() * 0.16);
      mesh.setColorAt(i, tint);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  function createEclipticBand() {
    const root = new THREE.Group();
    const bandTex = cachedTexture(EXTRA_ASSETS.eclipticBand, "extra:eclipticBand", true);
    bandTex.wrapS = THREE.RepeatWrapping;
    bandTex.wrapT = THREE.ClampToEdgeWrapping;
    // OpenSpace ecliptic.png is equirectangular (4800x2400) pre-mirrored for BackSide SphereGeometry
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(96, 96, 48),
      new THREE.MeshBasicMaterial({ map: bandTex, transparent: true, opacity: 0.92, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false })
    );
    sphere.renderOrder = -849;
    // 3D golden Zodiac belt ribbon + upper/lower edges + 12 sector ticks
    const beltRadius = 84;
    const beltRibbon = new THREE.Mesh(
      new THREE.CylinderGeometry(beltRadius, beltRadius, 5.4, 128, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffcf78, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
    );
    beltRibbon.renderOrder = -848;
    const makeCircle = (r, y, color, opacity) => {
      const pts = [];
      for (let i = 0; i <= 180; i++) { const a = i / 180 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false }));
      l.renderOrder = -847;
      return l;
    };
    const centerRing = makeCircle(beltRadius, 0, 0xffd57a, 0.78);
    const upperRing = makeCircle(beltRadius, 2.7, 0xc9b8ff, 0.34);
    const lowerRing = makeCircle(beltRadius, -2.7, 0xc9b8ff, 0.34);
    const tickPts = [];
    for (let s = 0; s < 12; s++) {
      const a = THREE.MathUtils.degToRad(s * 30);
      const x = Math.cos(a) * beltRadius, z = Math.sin(a) * beltRadius;
      tickPts.push(new THREE.Vector3(x, -3.2, z), new THREE.Vector3(x, 3.2, z));
    }
    const ticks = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(tickPts),
      new THREE.LineBasicMaterial({ color: 0xffd57a, transparent: true, opacity: 0.56, depthTest: false, depthWrite: false, toneMapped: false })
    );
    ticks.renderOrder = -846;
    root.add(sphere, beltRibbon, centerRing, upperRing, lowerRing, ticks);
    // Align Ecliptic XZ inside J2000 sky space so skyAnchor's Q_J2000_TO_ECLIPTIC leaves it planar in Solar view
    root.quaternion.copy(Q_J2000_TO_ECLIPTIC.clone().invert());
    return root;
  }

  function updateEclipticLabels() {
    if (!eclipticGroup || !layerState.eclipticBand || atlasMode === "models") {
      setExtraLabels("ecliptic", []);
      return;
    }
    // Place Zodiac sector labels on the Solar System ecliptic plane when in Solar view so they are visible across the full orbit view
    const beltRadius = atlasMode === "solar" ? 48 : 84;
    const parentGroup = atlasMode === "solar" ? worldGroup : eclipticGroup;
    const items = ZODIAC_SIGNS.map(([name, glyph, deg]) => {
      const a = THREE.MathUtils.degToRad(deg + 15);
      const pos = new THREE.Vector3(Math.cos(a) * beltRadius, 0, -Math.sin(a) * beltRadius);
      return {
        key: `ecliptic:${name}`,
        className: "ecliptic",
        name: `${glyph} ${name}`,
        type: `Zodiac sign, ${deg}° to ${deg + 30}°`,
        position: pos,
        parent: parentGroup,
        priority: 4,
        allowCenter: true,
        keepR: 2,
        onClick: event => tap(event, () => onSelectInfo?.(`${name}, the zodiac sign: ${deg}° to ${deg + 30}° of the Sun's path. The constellation of that name lies about one sign further. Double-click to go there`), () => {
          if (atlasMode === "solar") {
            setFreeCamera(false);
            const camDest = pos.clone().multiplyScalar(1.38).add(new THREE.Vector3(0, 14, 0));
            cameraFlight = {
              started: performance.now(),
              duration: 900,
              startPosition: camera.position.clone(),
              endPosition: camDest,
              startTarget: controls.target.clone(),
              endTarget: pos.clone(),
            };
            onSelectInfo?.(`${name}, zodiac sign (${deg}° to ${deg + 30}°)`);
          } else {
            const localInSky = pos.clone().applyQuaternion(eclipticGroup.quaternion);
            focusSkyDirection(localInSky, `${name}, zodiac sign`);
          }
        }),
      };
    });
    setExtraLabels("ecliptic", items);
  }

  function createOortCloud() {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const r = THREE.MathUtils.randFloat(92, 165);
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      positions[i*3] = r * s * Math.cos(theta);
      positions[i*3+1] = r * u;
      positions[i*3+2] = r * s * Math.sin(theta);
      colors[i*3] = 0.58; colors[i*3+1] = 0.72; colors[i*3+2] = 0.95;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    // without a picture a point is a square, and close to the camera a big one: round and soft, and never larger than a small dot
    const ice = new THREE.PointsMaterial({ map: dotTexture(), size: 0.5, vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false });
    ice.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace("#include <logdepthbuf_vertex>", `gl_PointSize = min(gl_PointSize, ${(5 * renderer.getPixelRatio()).toFixed(1)});\n#include <logdepthbuf_vertex>`); };
    const pts = new THREE.Points(geo, ice);
    const cagePts = [];
    for (let i = 0; i <= 96; i++) { const a = i/96*Math.PI*2; cagePts.push(new THREE.Vector3(Math.cos(a)*118, 0, Math.sin(a)*118)); }
    const cage = new THREE.Line(new THREE.BufferGeometry().setFromPoints(cagePts), new THREE.LineBasicMaterial({ color: 0x627ab8, transparent: true, opacity: 0.24, depthWrite: false }));
    const g = new THREE.Group();
    g.add(pts, cage);
    return g;
  }

  /** A round dot with a soft edge. */
  function dotTexture() {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d"), fade = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, "#ffffffff"); fade.addColorStop(0.6, "#ffffffff"); fade.addColorStop(1, "#ffffff00");
    context.fillStyle = fade; context.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }

  function glowTexture(color) {
    const canvas=document.createElement("canvas"); canvas.width=canvas.height=128;
    const context=canvas.getContext("2d");
    const gradient=context.createRadialGradient(64,64,2,64,64,64);
    gradient.addColorStop(0,color); gradient.addColorStop(.22,color+"bb"); gradient.addColorStop(.58,color+"33"); gradient.addColorStop(1,"#00000000");
    context.fillStyle=gradient; context.fillRect(0,0,128,128);
    const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; return texture;
  }

  function planetTexture(body) {
    if(PLANET_MAPS[body.id])return imageTexture(body.id);
    const canvas=document.createElement("canvas"); canvas.width=512; canvas.height=256;
    const ctx=canvas.getContext("2d");
    const c=new THREE.Color(body.color || PALETTE[body.id] || 0xb5b5c6);
    const hex=`#${c.getHexString()}`;
    const light=c.clone().offsetHSL(0,.08,.16);
    const dark=c.clone().offsetHSL(0,-.08,-.18);
    const gradient=ctx.createLinearGradient(0,0,0,256);
    gradient.addColorStop(0,`#${light.getHexString()}`); gradient.addColorStop(.49,hex); gradient.addColorStop(1,`#${dark.getHexString()}`);
    ctx.fillStyle=gradient; ctx.fillRect(0,0,512,256);
    for(let index=0;index<120;index++){
      const x=Math.random()*512,y=Math.random()*256,r=1+Math.random()*7;
      ctx.globalAlpha=Math.random()*.16; ctx.fillStyle=index%2?"#fff":"#17111f";
      ctx.beginPath(); ctx.ellipse(x,y,r*1.5,r,Math.random()*Math.PI,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha=1;
    const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; texture.wrapS=THREE.RepeatWrapping; return texture;
  }

  function imageTexture(id,detail=false){
    const key=detail&&DETAIL_PLANET_MAPS[id]?`${id}:detail`:id;
    return cachedTexture(detail&&DETAIL_PLANET_MAPS[id]?DETAIL_PLANET_MAPS[id]:PLANET_MAPS[id], key, true);
  }

  /** The relief map of Mars starts at longitude 0, the colour map at 180° W. */
  function marsRelief() {
    const texture = cachedTexture(EXTRA_ASSETS.marsNormal, "extra:marsNormal", false);
    texture.wrapS = THREE.RepeatWrapping;
    texture.offset.x = 0.5;
    return texture;
  }

  function createEarthShaderMaterial(sunDirection = null) {
    const dayTexture = cachedTexture(EXTRA_ASSETS.earthDay, "extra:earthDay", true);
    const nightTexture = cachedTexture(EXTRA_ASSETS.earthNight, "extra:earthNight", true);
    const specTexture = cachedTexture(EXTRA_ASSETS.earthReflectance, "extra:earthSpec", false);
    const heightTexture = cachedTexture(EXTRA_ASSETS.earthHeight, "extra:earthHeight", false);
    return new DeepShaderMaterial({
      uniforms: {
        dayMap: { value: dayTexture },
        nightMap: { value: nightTexture },
        specMap: { value: specTexture },
        heightMap: { value: heightTexture },
        sunDir: { value: sunDirection || new THREE.Vector3(1, 0, 0) },
        useOriginSun: { value: sunDirection ? 0.0 : 1.0 },
        nightBoost: nightLamps,
        uOpacity: { value: modelOpacity },
        uShowAtmosphere: { value: renderStyle === "reference" ? 1.0 : 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D dayMap;
        uniform sampler2D nightMap;
        uniform sampler2D specMap;
        uniform sampler2D heightMap;
        uniform vec3 sunDir;
        uniform float useOriginSun;
        uniform float nightBoost;
        uniform float uOpacity;
        uniform float uShowAtmosphere;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = useOriginSun > 0.5 ? normalize(-vWorldPos) : normalize(sunDir);
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Heightmap grazing-angle relief
          float hL = texture2D(heightMap, vUv - vec2(0.0008, 0.0)).r;
          float hR = texture2D(heightMap, vUv + vec2(0.0008, 0.0)).r;
          float hD = texture2D(heightMap, vUv - vec2(0.0, 0.0016)).r;
          float hU = texture2D(heightMap, vUv + vec2(0.0, 0.0016)).r;
          vec3 up = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 tangent = normalize(cross(up, N));
          vec3 bitangent = normalize(cross(N, tangent));
          vec3 bumpN = normalize(N + tangent * ((hL - hR) * 1.45) + bitangent * ((hD - hU) * 1.45));

          vec3 day = texture2D(dayMap, vUv).rgb;
          vec3 night = texture2D(nightMap, vUv).rgb * nightBoost;
          float diffuse = max(dot(bumpN, L), 0.0);
          float termBlend = smoothstep(-0.18, 0.24, dot(N, L));
          vec3 litDay = day * (0.28 + 0.95 * diffuse);
          vec3 color = mix(night + day * 0.06, litDay, termBlend);

          float ocean = texture2D(specMap, vUv).a;   // water is in the alpha channel; red holds the plants on land
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(bumpN, H), 0.0), 42.0) * ocean * termBlend;
          color += vec3(0.95, 0.96, 1.0) * spec * 0.42;

          float rim = pow(1.0 - abs(normalize(vViewNormal).z), 2.5);
          color += vec3(0.14, 0.38, 0.78) * rim * (0.14 + 0.24 * termBlend) * uShowAtmosphere;
          gl_FragColor = vec4(color, uOpacity);
        }
      `,
      transparent: renderStyle === "transparent",
      depthWrite: renderStyle !== "transparent",
    });
  }

  /**
   * core: radius of the globe inside; then it is air. It is brightest at the ground and thins out upwards,
   * for a camera above it and for one inside it, and only the side that the Sun shines on glows
   * (sun: its direction; without one the Sun is at the middle of the scene).
   */
  function createAtmosphereShell(radius, colorHex, opacity = 0.75, core = 0, sun = null) {
    const c = new THREE.Color(colorHex);
    const uniforms = { uColor: { value: c }, uOpacity: { value: opacity } };
    return new THREE.Mesh(
      new THREE.SphereGeometry(radius, core ? 96 : 56, core ? 64 : 36),
      new DeepShaderMaterial(core ? {
        uniforms: { ...uniforms, uAir: { value: new THREE.Vector2(core, radius) }, uSun: { value: sun || new THREE.Vector3() } },
        vertexShader: `uniform vec3 uSun;varying vec3 vP;varying vec3 vC;varying vec3 vS;void main(){vS=dot(uSun,uSun)>0.0?uSun:-modelMatrix[3].xyz;vec4 w=modelMatrix*vec4(position,1.0);float k=1.0/length(modelMatrix[0].xyz);vP=(w.xyz-modelMatrix[3].xyz)*k;vC=(cameraPosition-modelMatrix[3].xyz)*k;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader: `uniform vec3 uColor;uniform float uOpacity;uniform vec2 uAir;varying vec3 vP;varying vec3 vC;varying vec3 vS;void main(){vec3 d=normalize(vP-vC);float t=-dot(vC,d);vec3 low=vC+d*max(t,0.0);float thick=uAir.y-uAir.x,f=pow(clamp((uAir.y-length(low))/thick,0.0,1.0),1.8);if(t<0.0)f/=1.0-t/(thick*2.0);f*=mix(.06,1.0,smoothstep(-.22,.18,dot(normalize(low),normalize(vS))));gl_FragColor=vec4(uColor,f*uOpacity);}`,
        transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false
      } : {
        uniforms,
        vertexShader: `varying vec3 vN;varying vec3 vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
        fragmentShader: `uniform vec3 uColor;uniform float uOpacity;varying vec3 vN;varying vec3 vV;void main(){float f=pow(clamp(1.0-abs(dot(normalize(vN),normalize(vV))),0.0,1.0),2.6);gl_FragColor=vec4(uColor,f*uOpacity);}`,
        transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
  }

  function createSatelliteBusGeometry() {
    // Stylized 3D spacecraft (central bus + twin articulated solar array wings)
    const positions = [];
    const normals = [];
    const colors = [];
    const pushBox = (cx, cy, cz, sx, sy, sz, cr, cg, cb) => {
      const hx = sx * .5, hy = sy * .5, hz = sz * .5;
      const faces = [
        [[1,0,0],[ [hx,-hy,-hz],[hx,hy,-hz],[hx,hy,hz],[hx,-hy,hz] ]],
        [[-1,0,0],[ [-hx,-hy,hz],[-hx,hy,hz],[-hx,hy,-hz],[-hx,-hy,-hz] ]],
        [[0,1,0],[ [-hx,hy,hz],[hx,hy,hz],[hx,hy,-hz],[-hx,hy,-hz] ]],
        [[0,-1,0],[ [-hx,-hy,-hz],[hx,-hy,-hz],[hx,-hy,hz],[-hx,-hy,hz] ]],
        [[0,0,1],[ [-hx,-hy,hz],[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz] ]],
        [[0,0,-1],[ [hx,-hy,-hz],[-hx,-hy,-hz],[-hx,hy,-hz],[hx,hy,-hz] ]],
      ];
      for (const [n, pts] of faces) {
        for (const idx of [0,1,2, 0,2,3]) {
          positions.push(cx + pts[idx][0], cy + pts[idx][1], cz + pts[idx][2]);
          normals.push(n[0], n[1], n[2]);
          colors.push(cr, cg, cb);
        }
      }
    };
    // Gold foil main chassis
    pushBox(0, 0, 0, .28, .28, .38, 1.0, .82, .42);
    // Nadir instrument deck / Earth sensor
    pushBox(0, -.18, .05, .16, .08, .20, .85, .92, 1.0);
    // Left and right blue photovoltaic solar array wings
    pushBox(-.68, 0, 0, .86, .025, .28, .24, .62, 1.0);
    pushBox(.68, 0, 0, .86, .025, .28, .24, .62, 1.0);
    // Strut truss
    pushBox(0, 0, 0, .55, .04, .04, .82, .85, .9);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return geo;
  }

  function createLatLonGrid(radius) {
    const points = [];
    for (let latDeg = -60; latDeg <= 60; latDeg += 30) {
      const lat = THREE.MathUtils.degToRad(latDeg);
      const r = radius * Math.cos(lat), y = radius * Math.sin(lat);
      for (let i = 0; i < 96; i++) {
        const a0 = i / 96 * Math.PI * 2, a1 = (i + 1) / 96 * Math.PI * 2;
        points.push(r * Math.cos(a0), y, r * Math.sin(a0), r * Math.cos(a1), y, r * Math.sin(a1));
      }
    }
    for (let lonDeg = 0; lonDeg < 180; lonDeg += 30) {
      const lon = THREE.MathUtils.degToRad(lonDeg);
      for (let i = 0; i < 96; i++) {
        const b0 = i / 96 * Math.PI * 2, b1 = (i + 1) / 96 * Math.PI * 2;
        points.push(
          radius * Math.cos(b0) * Math.cos(lon), radius * Math.sin(b0), -radius * Math.cos(b0) * Math.sin(lon),
          radius * Math.cos(b1) * Math.cos(lon), radius * Math.sin(b1), -radius * Math.cos(b1) * Math.sin(lon)
        );
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x7da4e0, transparent: true, opacity: .16, depthWrite: false }));
  }

  function createEarthView(){
    earthGroup = new THREE.Group();
    earthGroup.visible = false;
    scene.add(earthGroup);

    const earthMaterial = createEarthShaderMaterial(earthSun);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(EARTH_VIEW_RADIUS, 96, 64), earthMaterial);
    globe.userData.objectId = "earth";
    globe.userData.layer = "earth";
    globe.userData.isPlanetCore = true;
    earthGroup.add(globe);

    const cloudTexture = cachedTexture(EXTRA_ASSETS.earthClouds, "extra:earthClouds", false);
    const clouds = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_VIEW_RADIUS + 0.018, 80, 52),
      new THREE.MeshStandardMaterial({ color: 0xffffff, alphaMap: cloudTexture, transparent: true, opacity: .82, depthWrite: false, roughness: .96, metalness: 0 })
    );
    clouds.userData.layer = "clouds";
    clouds.userData.isCloudLayer = true;
    earthGroup.add(clouds);

    const atmosphere = createAtmosphereShell(EARTH_VIEW_RADIUS + 0.16, 0x5b9dff, .75, EARTH_VIEW_RADIUS, earthSun);
    atmosphere.userData.layer = "earth";
    atmosphere.userData.isAtmosphere = true;
    earthGroup.add(atmosphere);

    const latLonGrid = createLatLonGrid(EARTH_VIEW_RADIUS + 0.012);
    latLonGrid.userData.layer = "referenceGrid";
    earthGroup.add(latLonGrid);

    satelliteOrbitsGroup = new THREE.Group();
    satelliteOrbitsGroup.userData.layer = "satelliteOrbits";
    earthGroup.add(satelliteOrbitsGroup);

    selectedSatGroup = new THREE.Group();
    selectedSatGroup.userData.layer = "satellitePoints";
    earthGroup.add(selectedSatGroup);

    const satShader = new DeepShaderMaterial({
      uniforms: {
        uMap: { value: glowTexture("#ffffff") },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        ...satelliteShade,
      },
      vertexShader: `
        uniform float uPixelRatio;
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        varying float vFar;
        ${SHADE_GLSL}
        void main() {
          vColor = aColor * inShade(mat3(modelMatrix) * position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.2, -mv.z);
          vFar = smoothstep(18.0, 160.0, dist);
          gl_PointSize = clamp(aSize * uPixelRatio * (8.5 / dist), mix(3.0, 1.4, vFar), 15.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vFar;
        void main() {
          vec4 texel = texture2D(uMap, gl_PointCoord);
          if (texel.a < 0.04) discard;
          gl_FragColor = vec4(vColor * texel.rgb, texel.a * mix(0.96, 0.10, vFar));
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    });
    satelliteCloud = new THREE.Points(new THREE.BufferGeometry(), satShader);
    satelliteCloud.userData.layer = "satellitePoints";
    earthGroup.add(satelliteCloud);

    // 3D Spacecraft Fleet (InstancedMesh bus + twin solar panels)
    const fleetGeo = createSatelliteBusGeometry();
    const fleetMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .52 });
    fleetMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, satelliteShade);
      shader.vertexShader = shader.vertexShader.replace("void main() {", `varying float vShade;\n${SHADE_GLSL}\nvoid main() {\n  vShade = inShade(mat3(modelMatrix) * instanceMatrix[3].xyz);`);
      shader.fragmentShader = shader.fragmentShader.replace("void main() {", "varying float vShade;\nvoid main() {").replace("#include <opaque_fragment>", "outgoingLight *= vShade;\n#include <opaque_fragment>");
    };
    satelliteFleetMesh = new THREE.InstancedMesh(fleetGeo, fleetMat, 360);
    satelliteFleetMesh.count = 0;
    satelliteFleetMesh.userData.layer = "satellitePoints";
    earthGroup.add(satelliteFleetMesh);

    satelliteSelection = new THREE.Sprite(new THREE.SpriteMaterial({map:reticleTexture(),color:0x9bf0d1,transparent:true,opacity:.92,depthTest:false,depthWrite:false,toneMapped:false}));
    satelliteSelection.scale.set(1.05,1.05,1);
    satelliteSelection.visible = false;
    satelliteSelection.renderOrder = 30;
    earthGroup.add(satelliteSelection);

    spacecraftGroup = new THREE.Group();
    spacecraftGroup.userData.layer = "spacecraft";
    spacecraftGroup.visible = false;
    earthGroup.add(spacecraftGroup);

    earthGroup.add(new THREE.AmbientLight(0x7489b0, .16));
    createBeyond();
    earthGroup.userData.clouds = clouds;
    earthGroup.userData.globe = globe;
  }

  function universeDensityColor(proxMpc) {
    // OpenSpace Tully LSS gradient: dense cluster orange -> intermediate aqua -> void emerald
    const t = THREE.MathUtils.clamp((Number(proxMpc) - 1) / 28, 0, 1);
    const orange = new THREE.Color(0xff9254);
    const aqua = new THREE.Color(0x5ae2ff);
    const green = new THREE.Color(0x66e89b);
    if (t < 0.45) return orange.lerp(aqua, t / 0.45);
    return aqua.lerp(green, (t - 0.45) / 0.55);
  }

  function disposeUniverseChildren() {
    for (const child of universeGroup.children) {
      child.traverse?.(part => {
        part.geometry?.dispose();
        const mats = Array.isArray(part.material) ? part.material : part.material ? [part.material] : [];
        for (const mat of mats) {
          if (mat.map && !localTexturesHas(mat.map) && !mat.userData?.sharedMap) mat.map.dispose();
          mat.dispose();
        }
      });
    }
    universeGroup.clear();
    universeMesh = null;
    galaxyInstancedMeshes = [];
  }

  function setUniverse(points,append=false,catalogId="stars",catalogMaxRadius=0,preserveCamera=false,units=""){
    if(units)universeUnitPc = /^mega/i.test(units) ? 1e6 : /^kilo/i.test(units) ? 1e3 : 1;
    currentUniverseCatalog = catalogId;
    currentUniverseMaxRadius = catalogMaxRadius;
    pointRecords = append ? [...pointRecords, ...points] : points;
    points = pointRecords;
    selectedUniverseIndex = -1;
    clearSelectMark();
    clearFocus3DRoot();
    if(focusGroup) focusGroup.visible = false;
    disposeUniverseChildren();

    const positions = new Float32Array(points.length * 3);
    const colors = new Float32Array(points.length * 3);
    const sizes = new Float32Array(points.length);
    let maxDistance = 1;
    for(const p of points) maxDistance = Math.max(maxDistance, Math.hypot(p.x, p.y, p.z));
    // A few stars lie ten times farther than the rest: the view opens on the sphere that holds half of them.
    const sceneExtent = catalogId === "stars" && catalogMaxRadius ? catalogMaxRadius : Math.max(maxDistance, catalogMaxRadius || 0, 1);

    for(let index=0; index<points.length; index++){
      const p = points[index];
      positions[index*3] = p.x;
      positions[index*3+1] = p.z;
      positions[index*3+2] = -p.y;
      let color;
      if(Number.isFinite(p.red) && Number.isFinite(p.green) && Number.isFinite(p.blue)){
        color = new THREE.Color().setRGB(Math.min(1, p.red * 1.24), Math.min(1, p.green * 1.24), Math.min(1, p.blue * 1.24));
      } else if (catalogId === "galaxies" && Number.isFinite(p.proxMpc)) {
        color = universeDensityColor(p.proxMpc);
      } else {
        color = colorIndex(p.colorIndex);
      }
      colors[index*3] = color.r;
      colors[index*3+1] = color.g;
      colors[index*3+2] = color.b;
      sizes[index] = catalogPointSize(catalogId, p);
    }

    const posAttr = new THREE.BufferAttribute(positions, 3);
    universePickAttribute = posAttr;

    if(catalogId === "galaxies" && catalogStyle === "illustrated" && points.length){
      // Batch real NOAO galaxy images from digitaluniverse_tully_textures by morphology texture
      const buckets = new Map();
      for (let index = 0; index < points.length; index++) {
        const texFile = points[index].textureFile || "ngc1232.png";
        let list = buckets.get(texFile);
        if (!list) { list = []; buckets.set(texFile, list); }
        list.push(index);
      }
      const planeGeo = new THREE.PlaneGeometry(1, 1);
      const baseScale = Math.max(.26, sceneExtent * .013);
      for (const [texFile, indices] of buckets) {
        const tex = cachedTexture(`${EXTRA_ASSETS.tullyTexturesBase}${texFile}`, `tully:${texFile}`, true);
        const mat = new THREE.MeshBasicMaterial({
          map: tex, color: 0xffffff, side: THREE.DoubleSide,
          transparent: true, opacity: .94 * (renderStyle === "transparent" ? modelOpacity : 1), depthWrite: false,
          blending: THREE.AdditiveBlending, toneMapped: false
        });
        mat.userData.baseOpacity = .94;
        const instanced = new THREE.InstancedMesh(planeGeo, mat, indices.length);
        for (let k = 0; k < indices.length; k++) {
          const idx = indices[k];
          const p = points[idx];
          tmpDummy.position.set(positions[idx*3], positions[idx*3+1], positions[idx*3+2]);
          if (Array.isArray(p.orientation) && p.orientation.length === 6) {
            tmpVecA.set(p.orientation[0], p.orientation[2], -p.orientation[1]).normalize();
            tmpVecB.set(p.orientation[3], p.orientation[5], -p.orientation[4]).normalize();
            tmpVecC.crossVectors(tmpVecA, tmpVecB).normalize();
            if (tmpVecC.lengthSq() > .1) tmpDummy.quaternion.setFromRotationMatrix(tmpMat4.makeBasis(tmpVecA, tmpVecB, tmpVecC));
            else tmpDummy.rotation.set(((idx*17)%100)/100*Math.PI, ((idx*31)%100)/100*Math.PI*2, ((idx*47)%100)/100*Math.PI);
          } else {
            tmpDummy.rotation.set(((idx*17)%100)/100*Math.PI, ((idx*31)%100)/100*Math.PI*2, ((idx*47)%100)/100*Math.PI);
          }
          const diamFactor = Number.isFinite(p.diamKpc) ? THREE.MathUtils.clamp(p.diamKpc / 22, .65, 2.2) : 1.0;
          tmpDummy.scale.setScalar(baseScale * diamFactor);
          tmpDummy.updateMatrix();
          instanced.setMatrixAt(k, tmpDummy.matrix);
          const tint = universeDensityColor(p.proxMpc ?? 12).lerp(new THREE.Color(0xffffff), .38);
          instanced.setColorAt(k, tint);
        }
        instanced.instanceMatrix.needsUpdate = true;
        if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
        instanced.userData.layer = "catalogPoints";
        universeGroup.add(instanced);
        galaxyInstancedMeshes.push(instanced);
      }
    } else {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", posAttr);
      geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
      geometry.computeBoundingSphere();
      universeMesh = new THREE.Points(geometry, makeCatalogMaterial(catalogId, sceneExtent));
      universeMesh.userData.layer = "catalogPoints";
      universeMesh.userData.records = points;
      universeGroup.add(universeMesh);
    }

    if(catalogId === "milky-way"){
      // OpenSpace real 2K Galactic spiral disk plane + 3D bulge centered at 8 kpc
      const diskTex = cachedTexture(EXTRA_ASSETS.milkyWayDisk, "extra:milkyWayDisk", true);
      const diskGeo = new THREE.PlaneGeometry(28.5, 28.5);
      const diskMat = new THREE.MeshBasicMaterial({
        map: diskTex, color: 0xe6eeff, transparent: true, opacity: .52 * (renderStyle === "transparent" ? modelOpacity : 1),
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
      });
      diskMat.userData.baseOpacity = .52;
      const diskMesh = new THREE.Mesh(diskGeo, diskMat);
      diskMesh.userData.milkyWayDisk = true;
      diskMesh.rotation.x = -Math.PI / 2;
      diskMesh.position.set(8.0, -0.025, 0);
      diskMesh.userData.layer = "catalogPoints";
      universeGroup.add(diskMesh);

      const coreGlowMat = new THREE.SpriteMaterial({
        map: cachedTexture(EXTRA_ASSETS.milkyWayHalo, "extra:milkyWayHalo", true),
        color: 0xffdfa8, transparent: true, opacity: .45 * (renderStyle === "transparent" ? modelOpacity : 1), depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
      });
      coreGlowMat.userData.baseOpacity = .45;
      const coreGlow = new THREE.Sprite(coreGlowMat);
      coreGlow.userData.milkyWayDisk = true;
      coreGlow.position.set(8.0, 0, 0);
      coreGlow.scale.set(14, 7, 1);
      coreGlow.userData.layer = "catalogPoints";
      universeGroup.add(coreGlow);

      // Sun local marker ring at origin (0,0,0)
      const sunRingPts = [];
      for (let i = 0; i <= 64; i++) { const a = i/64*Math.PI*2; sunRingPts.push(new THREE.Vector3(Math.cos(a)*.55, 0, Math.sin(a)*.55)); }
      const sunRing = new THREE.Line(new THREE.BufferGeometry().setFromPoints(sunRingPts), new THREE.LineBasicMaterial({ color: 0xffd16b, transparent: true, opacity: .85 }));
      sunRing.userData.layer = "catalogPoints";
      universeGroup.add(sunRing);
    }

    const grid = createGrid(sceneExtent);
    grid.userData.layer = "referenceGrid";
    universeGroup.add(grid);
    setUniverseLabels(points, catalogId);
    applyLayerVisibility();
    if(camera && controls){
      const distance = Math.max(12, sceneExtent * 2.55);
      camera.far = Math.max(8500, distance * 3.4, distance + maxDistance * 1.2);
      camera.updateProjectionMatrix();
      controls.maxDistance = Math.max(1000000, distance * 4);
      controls.minDistance = Math.max(.0005, sceneExtent * .0002);
      if(!append && !preserveCamera && atlasMode === "universe"){
        const destination = new THREE.Vector3(0, distance * .28, distance);
        if(cameraFlight){
          cameraFlight.started = performance.now();
          cameraFlight.startPosition = camera.position.clone();
          cameraFlight.endPosition = destination;
          cameraFlight.startTarget = controls.target.clone();
          cameraFlight.endTarget = new THREE.Vector3(0,0,0);
        }else{
          camera.position.copy(destination);
          controls.target.set(0,0,0);
          controls.update();
        }
      }
    }
  }

  function catalogPointSize(catalogId,record){
    if(catalogStyle==="simple"){
      if(catalogId==="stars")return THREE.MathUtils.clamp((8-Number(record.apparentMagnitude||6))*0.55,1.2,4.2);
      return catalogId==="milky-way"?1.4:2.6;
    }
    if(catalogId==="stars"){
      const magnitude=Number(record.apparentMagnitude);
      return THREE.MathUtils.clamp((8.4-(Number.isFinite(magnitude)?magnitude:6))*1.18,1.5,8.2);
    }
    if(catalogId==="exoplanets")return 2.4;
    if(catalogId==="exoplanet-candidates")return 2.0;
    if(catalogId==="milky-way")return 4.2;
    if(catalogId==="galaxies")return 9.5;
    if(catalogId==="quasars")return 8.5;
    if(catalogId==="pulsars")return 8.5;
    if(catalogId==="globular-clusters"||catalogId==="open-clusters")return 9.2;
    if(catalogId==="nebulae"||catalogId==="supernova-remnants")return 11.5;
    if(catalogId==="nearby-galaxies")return 11;
    return 3.0;
  }

  function colorIndex(value){
    const numeric=Number(value);
    const t=THREE.MathUtils.clamp(((Number.isFinite(numeric)?numeric:.65)+.4)/2.4,0,1);
    const stops=[[.24,.55,1],[.74,.86,1],[1,.96,.82],[1,.70,.38],[1,.36,.24]];
    const scaled=t*(stops.length-1),left=Math.floor(scaled),mix=scaled-left,a=stops[left],b=stops[Math.min(stops.length-1,left+1)];
    return new THREE.Color(a[0]+(b[0]-a[0])*mix,a[1]+(b[1]-a[1])*mix,a[2]+(b[2]-a[2])*mix);
  }

  function catalogTextureFor(catalogId){
    if(catalogStyle==="simple")return glowTexture("#ffffff");
    if(catalogId==="stars"||catalogId==="brown-dwarfs")return cachedTexture(EXTRA_ASSETS.starGlare,"extra:starGlare",true);
    if(catalogId==="milky-way")return cachedTexture(EXTRA_ASSETS.milkyWayHalo,"extra:milkyWayHalo",true);
    if(catalogId==="exoplanets"||catalogId==="exoplanet-candidates")return cachedTexture(EXTRA_ASSETS.exoHalo,"extra:exoHalo",true);
    if(catalogId==="nebulae")return cachedTexture(EXTRA_ASSETS.pointNebulae,"extra:pointNebulae",true);
    if(catalogId==="pulsars")return cachedTexture(EXTRA_ASSETS.pointPulsars,"extra:pointPulsars",true);
    if(catalogId==="open-clusters")return cachedTexture(EXTRA_ASSETS.pointOpenClusters,"extra:pointOpenClusters",true);
    if(catalogId==="globular-clusters")return cachedTexture(EXTRA_ASSETS.pointGlobularClusters,"extra:pointGlobularClusters",true);
    if(catalogId==="supernova-remnants")return cachedTexture(EXTRA_ASSETS.pointSupernova,"extra:pointSupernova",true);
    if(/galax/.test(catalogId))return focusSpriteTexture("galaxy");
    return glowTexture("#ffffff");
  }

  function makeCatalogMaterial(catalogId, sceneExtent = 100){
    const map = catalogTextureFor(catalogId);
    const refDist = Math.max(12, sceneExtent * 2.55);
    const scaleCoeff = catalogId === "milky-way" ? refDist * 1.15 : refDist * 1.05;
    const minPx = catalogId === "milky-way" ? 1.8 : 2.2;
    const maxPx = catalogStyle === "simple" ? 18.0 : catalogId === "milky-way" ? 42.0 : (catalogId === "exoplanets" || catalogId === "exoplanet-candidates") ? 22.0 : 88.0;
    const opacity = catalogId === "milky-way" ? 0.56 : 0.96;
    const effOpacity = opacity * (renderStyle === "transparent" ? modelOpacity : 1.0);
    const shaderMat = new DeepShaderMaterial({
      uniforms: {
        uMap: { value: map },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uOpacity: { value: effOpacity },
        uPerspectiveScale: { value: scaleCoeff },
        uMinPx: { value: minPx },
        uMaxPx: { value: maxPx },
        // The star picture fades to nothing when it is only a few pixels wide: small stars become plain round dots.
        uDots: { value: catalogId === "stars" ? 1 : 0 },
        // The more stars are loaded, the fainter each dot, so that the crowded middle does not burn out.
        uDotAlpha: { value: Math.min(0.5, 0.3 * Math.sqrt(50000 / Math.max(1, pointRecords.length))) },
      },
      vertexShader: `
        uniform float uPixelRatio;
        uniform float uPerspectiveScale;
        uniform float uMinPx;
        uniform float uMaxPx;
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        varying float vPx;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.02, -mv.z);
          float attenuated = aSize * (uPerspectiveScale / dist);
          gl_PointSize = clamp(attenuated * uPixelRatio, uMinPx * uPixelRatio, uMaxPx * uPixelRatio);
          vPx = gl_PointSize / uPixelRatio;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uOpacity;
        uniform float uDots;
        uniform float uDotAlpha;
        varying vec3 vColor;
        varying float vPx;
        void main() {
          vec4 texel = texture2D(uMap, gl_PointCoord);
          float small = uDots * (1.0 - smoothstep(5.0, 16.0, vPx));
          float dot_ = uDotAlpha * (1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5)));
          texel = mix(texel, vec4(1.0, 1.0, 1.0, max(dot_, texel.a)), small);
          if (texel.a < 0.015) discard;
          gl_FragColor = vec4(vColor * texel.rgb, texel.a * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    shaderMat.userData.baseOpacity = opacity;
    return shaderMat;
  }

  function setCatalogStyle(style){
    catalogStyle = style === "simple" ? "simple" : "illustrated";
    if(!pointRecords.length) return;
    setUniverse(pointRecords, false, currentUniverseCatalog, currentUniverseMaxRadius, true);
  }

  function focusUniversePoint(index){
    if(!universePickAttribute||!controls||!camera)return;
    cameraFlight=null;
    const attribute=universePickAttribute;
    if(!attribute||index>=attribute.count)return;
    endLook();clearSelectMark();
    const target=new THREE.Vector3().fromBufferAttribute(attribute,index);
    const extent=Math.max(1,currentUniverseMaxRadius);
    let distance;
    if(currentUniverseCatalog==="milky-way"){
      target.set(8,0,0);
      distance=Math.max(12,extent*1.45);
    }else{
      const nearest=nearestNeighborDistance(attribute,index);
      const illustrated=!/galax|cluster|nebula|remnant|quasar|pulsar|milky/.test(currentUniverseCatalog)||currentUniverseCatalog==="nearby-galaxies";
      distance=THREE.MathUtils.clamp(
        (Number.isFinite(nearest)?nearest*3.2:extent*.02)*(illustrated?1.15:1),
        extent*.00035,
        extent*.22
      );
    }
    const direction=camera.position.clone().sub(controls.target);
    if(direction.lengthSq()<1e-9)direction.set(0,.2,1);
    direction.normalize();
    if(reducedMotion.matches)distance*=1.05;
    selectedUniverseIndex=index;
    const record=pointRecords[index];
    const kind=currentUniverseCatalog==="milky-way"?"galaxy":/galax|cluster/.test(currentUniverseCatalog)?"galaxy":/nebula|remnant/.test(currentUniverseCatalog)?"nebula":/quasar|pulsar/.test(currentUniverseCatalog)?"beacon":"star";
    focusGroup.position.copy(target);
    focusGroup.visible=true;
    focusGroup.userData.kind=kind;
    focusGroup.userData.index=index;
    buildFocus3DObject(record, currentUniverseCatalog, distance * 0.25);
    applyRenderStyle();
    focusSprite.material.map=focusSpriteTexture(kind);
    focusSprite.material.color.set(kind==="galaxy"?0xbfd0ff:kind==="nebula"?0xd9b7ff:0xd6e4ff);
    focusSprite.material.needsUpdate=true;
    focusRingSprite.material.color.set(kind==="galaxy"?0x9fc0ff:0xa8c8ff);
    controls.minDistance=Math.max(.00003,Math.min(distance*.12,extent*.002));
    controls.maxDistance=Math.max(1000000,extent*8,distance*30);
    flyFreely(distance);
    cameraFlight={
      started:performance.now(),duration:760,
      startPosition:camera.position.clone(),
      endPosition:target.clone().add(direction.multiplyScalar(distance)),
      startTarget:controls.target.clone(),
      endTarget:target.clone()
    };
    updateFocusLabel(kind);
  }

  function nearestNeighborDistance(attribute,index){
    const x=attribute.getX(index),y=attribute.getY(index),z=attribute.getZ(index);
    let best=Infinity;
    const stride=Math.max(1,Math.floor(attribute.count/120000));
    for(let other=0;other<attribute.count;other+=stride){
      if(other===index)continue;
      const dx=attribute.getX(other)-x,dy=attribute.getY(other)-y,dz=attribute.getZ(other)-z;
      const distance=dx*dx+dy*dy+dz*dz;
      if(distance>0&&distance<best)best=distance;
    }
    return Math.sqrt(best);
  }

  function updateFocusLabel(kind){
    const record=pointRecords[selectedUniverseIndex];
    if(!record){setExtraLabels("focus",[]);return;}
    const label=record.properName||record.name||`${record.catalogLabel||"Catalog object"}`;
    setExtraLabels("focus",[{key:"focus",name:label,type:record.catalogLabel||kind,position:focusGroup.position.clone(),parent:null,priority:0,record}]);
  }

  function focusUniverseRecord(record){
    if(!record)return;
    const index=pointRecords.findIndex(point=>point===record||(record.id&&point.id===record.id)||(point.name===record.name&&point.x===record.x&&point.y===record.y&&point.z===record.z));
    if(index>=0){focusUniversePoint(index);return;}
    if(!controls||!camera||!Number.isFinite(record.x))return;
    cameraFlight=null;
    endLook();clearSelectMark();
    const target=new THREE.Vector3(record.x,record.z,-record.y);
    const extent=Math.max(1,currentUniverseMaxRadius,target.length());
    const distance=currentUniverseCatalog==="milky-way"?Math.max(12,extent*1.45):THREE.MathUtils.clamp(extent*.04,extent*.0008,extent*.24);
    const direction=camera.position.clone().sub(controls.target);
    if(direction.lengthSq()<1e-9)direction.set(0,.2,1);
    direction.normalize();
    selectedUniverseIndex=-1;
    const kind=currentUniverseCatalog==="milky-way"?"galaxy":/galax|cluster/.test(currentUniverseCatalog)?"galaxy":/nebula|remnant/.test(currentUniverseCatalog)?"nebula":/quasar|pulsar/.test(currentUniverseCatalog)?"beacon":"star";
    focusGroup.position.copy(target);
    focusGroup.visible=true;
    focusGroup.userData.kind=kind;
    buildFocus3DObject(record, currentUniverseCatalog, distance * 0.25);
    focusSprite.material.map=focusSpriteTexture(kind);
    focusSprite.material.color.set(kind==="galaxy"?0xbfd0ff:kind==="nebula"?0xd9b7ff:0xd6e4ff);
    focusSprite.material.needsUpdate=true;
    focusRingSprite.material.color.set(kind==="galaxy"?0x9fc0ff:0xa8c8ff);
    controls.minDistance=Math.max(.00003,Math.min(distance*.12,extent*.002));
    controls.maxDistance=Math.max(1000000,extent*8,distance*30);
    flyFreely(distance);
    cameraFlight={
      started:performance.now(),duration:760,
      startPosition:camera.position.clone(),
      endPosition:target.clone().add(direction.multiplyScalar(distance)),
      startTarget:controls.target.clone(),
      endTarget:target.clone()
    };
    const label=record.properName||record.displayName||record.name||`${record.catalogLabel||"Catalog object"}`;
    setExtraLabels("focus",[{key:"focus",name:label,type:record.catalogLabel||kind,position:focusGroup.position.clone(),parent:null,priority:0,record}]);
    applyRenderStyle();
  }

  function focusSatelliteRecord(record){
    const index=satelliteRecords.findIndex(item=>item.id===record.id);
    if(index>=0)focusSatellitePoint(index);
  }

  function createGrid(radius){
    const points=[];
    for(let i=0;i<=180;i++){const a=i/180*Math.PI*2;points.push(new THREE.Vector3(Math.cos(a)*radius,0,Math.sin(a)*radius));}
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0x625d83,transparent:true,opacity:.26}));
  }

  function satelliteLocalPosition(sat,out=new THREE.Vector3()){
    const lat=THREE.MathUtils.degToRad(sat.latitude),lon=THREE.MathUtils.degToRad(sat.longitude);
    const radius=EARTH_VIEW_RADIUS+Math.max(0,sat.altitudeKm)/EARTH_RADIUS_KM*EARTH_VIEW_RADIUS;
    return out.set(radius*Math.cos(lat)*Math.cos(lon),radius*Math.sin(lat),-radius*Math.cos(lat)*Math.sin(lon));
  }

  function satelliteColorForGroup(sat) {
    const group = (sat.group || "").toLowerCase();
    const starlink = group.includes("starlink");
    const station = /^iss$|tiangong|space station/.test(group) || /^(ISS|CSS) \(|TIANGONG/i.test(sat.name || "");
    const gps = /gps|galileo|glonass|beidou/.test(group);
    const geo = /geo/.test(group);
    if (station) return [1, .84, .42];
    if (starlink) return [.32, 1, .86];
    if (gps) return [.76, .68, 1];
    if (geo) return [.48, .76, 1];
    return [.58, .92, 1];
  }

  let fleetOf=[];                 // which records the small 3D satellites stand for
  function setSatellites(records,preserveCamera=true){
    satelliteRecords=records;
    const positions=new Float32Array(records.length*3);
    const colors=new Float32Array(records.length*3);
    const sizes=new Float32Array(records.length);
    records.forEach((sat,index)=>{
      satelliteLocalPosition(sat).toArray(positions,index*3);
      const color = satelliteColorForGroup(sat);
      colors[index*3]=color[0];colors[index*3+1]=color[1];colors[index*3+2]=color[2];
      const station = /^(ISS|CSS) \(|TIANGONG|^HST$/i.test(sat.name||"");
      sizes[index] = station ? 5.2 : 2.8;
    });
    satelliteCloud.geometry.dispose();
    satelliteCloud.geometry=new THREE.BufferGeometry();
    satelliteCloud.geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    satelliteCloud.geometry.setAttribute("aColor",new THREE.BufferAttribute(colors,3));
    satelliteCloud.geometry.setAttribute("aSize",new THREE.BufferAttribute(sizes,1));

    // Populate 3D oriented spacecraft buses for up to 360 visible/featured satellites
    if (satelliteFleetMesh) {
      const limit = Math.min(360, records.length);
      const fleetIndices = [];
      for (let i = 0; i < records.length && fleetIndices.length < limit; i++) {
        if (/^(ISS|CSS) \(|TIANGONG|^HST$/i.test(records[i].name || "")) fleetIndices.push(i);
      }
      if (fleetIndices.length < limit && records.length > 0) {
        const stride = Math.max(1, Math.floor(records.length / (limit - fleetIndices.length)));
        for (let i = 0; i < records.length && fleetIndices.length < limit; i += stride) {
          if (!fleetIndices.includes(i)) fleetIndices.push(i);
        }
      }
      const tint = new THREE.Color();
      let placed = 0;
      fleetOf = fleetIndices;
      for (const idx of fleetIndices) {
        const sat = records[idx];
        tmpVecA.set(positions[idx*3], positions[idx*3+1], positions[idx*3+2]);
        const up = tmpVecB.copy(tmpVecA).normalize();
        const fwd = tmpVecC.set(sat.vx || 0, sat.vz || 0, -(sat.vy || 0));
        if (fwd.lengthSq() < 1e-6) fwd.set(-Math.sin(THREE.MathUtils.degToRad(sat.longitude)), 0, -Math.cos(THREE.MathUtils.degToRad(sat.longitude)));
        fwd.normalize();
        const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
        const orthoUp = new THREE.Vector3().crossVectors(fwd, right).normalize();
        tmpDummy.position.copy(tmpVecA);
        tmpDummy.quaternion.setFromRotationMatrix(tmpMat4.makeBasis(right, orthoUp, fwd));
        const station = /^(ISS|CSS) \(|TIANGONG|^HST$/i.test(sat.name || "");
        const altScale = sat.altitudeKm > 15000 ? 0.085 : station ? 0.062 : 0.038;
        tmpDummy.scale.setScalar(altScale);
        tmpDummy.updateMatrix();
        satelliteFleetMesh.setMatrixAt(placed, tmpDummy.matrix);
        const rgb = satelliteColorForGroup(sat);
        tint.setRGB(rgb[0], rgb[1], rgb[2]);
        satelliteFleetMesh.setColorAt(placed, tint);
        placed++;
      }
      satelliteFleetMesh.count = placed;
      satelliteFleetMesh.instanceMatrix.needsUpdate = true;
      if (satelliteFleetMesh.instanceColor) satelliteFleetMesh.instanceColor.needsUpdate = true;
    }

    const selectedMatch=selectedPoint?.id?records.findIndex(item=>item.id===selectedPoint.id):-1;
    if(satelliteSelection&&selectedMatch>=0&&satelliteSelection.visible){
      const local=new THREE.Vector3(positions[selectedMatch*3],positions[selectedMatch*3+1],positions[selectedMatch*3+2]);
      satelliteSelection.position.copy(local);
      drawSelectedSatelliteGizmos(records[selectedMatch], local);
      setSelectedSatelliteOrbit(records[selectedMatch]);
      setExtraLabels("satellite:selected",[{key:"satellite:selected",name:records[selectedMatch].name,type:`${records[selectedMatch].group} · ${records[selectedMatch].altitudeKm.toFixed(0)} km`,position:local,parent:earthGroup,priority:0,record:records[selectedMatch]}]);
    }else if(satelliteSelection){
      satelliteSelection.visible=false;
      clearSelectedSatGroup();
      setExtraLabels("satellite:selected",[]);
    }
    if(spacecraftEnabled)placeSpacecraft();
    // Names on screen: the two stations and Hubble; a selection without them (one country, say) names ten of its own.
    const known=records.filter(sat=>/^(ISS \(ZARYA|CSS \(TIANHE)|TIANGONG|^HST$/i.test(sat.name||""));
    const featured=known.length?known.slice(0,4):records.length<=2000?records.filter((sat,index)=>index%Math.max(1,Math.ceil(records.length/10))===0):[];
    featuredSatelliteLabels=featured.map((sat,index)=>({
      key:`satellite:${sat.id}`,name:sat.name,type:`${sat.group} · ${sat.altitudeKm.toFixed(0)} km`,
      position:satelliteLocalPosition(sat),parent:earthGroup,priority:index,record:sat
    }));
    setExtraLabels("satellite",featuredSatelliteLabels.filter(label=>!satelliteSelection?.visible||label.name!==selectedPoint?.name));
    if(!preserveCamera){
      camera.position.copy(overHome());controls.target.set(0,0,0);
      controls.minDistance=.06;controls.maxDistance=EARTH_REACH;controls.update();
    }
  }

  function clearGroupMeshes(group) {
    if (!group) return;
    for (const child of [...group.children]) {
      group.remove(child);
      child.geometry?.dispose();
      child.material?.dispose();
    }
  }

  function clearSelectedSatGroup() {
    clearGroupMeshes(selectedSatGroup);
  }

  function buildFadeOrbitLine(pointsKmUnits, colorHex, baseAlpha = 0.42, highlight = false) {
    const count = pointsKmUnits.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const baseColor = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      const p = pointsKmUnits[i];
      positions[i*3] = p[0] * EARTH_VIEW_RADIUS;
      positions[i*3+1] = p[1] * EARTH_VIEW_RADIUS;
      positions[i*3+2] = p[2] * EARTH_VIEW_RADIUS;
      // Exponential orbital trail fade matching OpenSpace keplertrails_fs.glsl
      const frac = i / Math.max(1, count - 1);
      const fade = highlight ? (0.35 + 0.65 * Math.pow(1 - frac, 1.4)) : Math.pow(1 - frac, 2.2) * baseAlpha;
      colors[i*3] = baseColor.r * fade;
      colors[i*3+1] = baseColor.g * fade;
      colors[i*3+2] = baseColor.b * fade;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return new THREE.Line(geo, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: highlight ? 0.98 : 0.72,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    }));
  }

  /** One turn of a satellite, a smooth ellipse through where it is now (from its SGP4 place and speed). */
  function orbitCurve(index,steps){
    const d=orbiters.data,o=index*11,e=d[o+6],k=EARTH_VIEW_RADIUS/EARTH_RADIUS_KM,out=[];
    if(d[o+9]===0)return null;
    let E0=d[o+7]+e*Math.sin(d[o+7]);
    for(let n=6;n--;)E0-=(E0-e*Math.sin(E0)-d[o+7])/(1-e*Math.cos(E0));
    for(let i=0;i<=steps;i++){
      const E=E0-i/steps*Math.PI*2,c=Math.cos(E)-e,q=Math.sin(E);
      const x=d[o]*c+d[o+3]*q,y=d[o+1]*c+d[o+4]*q,z=d[o+2]*c+d[o+5]*q;
      out.push([x/EARTH_RADIUS_KM,z/EARTH_RADIUS_KM,-y/EARTH_RADIUS_KM]);
    }
    return out;
  }
  /** Orbits of the satellites on the screen: all of them in a short list, a fair sample of a long one. */
  function setSatelliteOrbits(epoch = clock.t, most = 90) {
    if (!satelliteOrbitsGroup) return;
    clearGroupMeshes(satelliteOrbitsGroup);
    orbitsAt = epoch;
    if (!satelliteRecords.length) return;
    if (orbiters?.records !== satelliteRecords) prepareOrbiters();
    const n = satelliteRecords.length, step = Math.max(1, n / most), chosen = new Set();
    satelliteRecords.forEach((sat, i) => { if (/^(ISS|CSS) \(|TIANGONG|^HST$/i.test(sat.name || "")) chosen.add(i); });
    for (let i = 0; i < n && chosen.size < most + 4; i += step) chosen.add(Math.floor(i));
    for (const i of chosen) {
      const sat = satelliteRecords[i], points = orbitCurve(i, sat.eccentricity > 0.2 ? 360 : 200);
      if (!points) continue;
      const featured = /^(ISS|CSS) \(|TIANGONG|^HST$/i.test(sat.name || ""), [r, g, b] = satelliteColorForGroup(sat);
      const line = buildFadeOrbitLine(points, new THREE.Color(r, g, b).getHex(), featured ? .78 : n <= most ? .5 : .34, featured);
      line.userData.layer = "satelliteOrbits";
      satelliteOrbitsGroup.add(line);
    }
    applyLayerVisibility();
  }

  // ── What lies beyond the satellites: the Moon, the Sun and the planets around Earth, at true size and distance ──
  const eclKm=(v,out=new THREE.Vector3())=>out.set(v[0],v[2],-v[1]).multiplyScalar(KM).applyQuaternion(TURN_EQ);
  function createBeyond(){
    beyond=new THREE.Group();beyond.visible=false;scene.add(beyond);
    const moon=new THREE.Mesh(new THREE.SphereGeometry(1737.4*KM,64,40),new THREE.MeshStandardMaterial({map:cachedTexture(PLANET_MAPS.moon,"moon",true),roughness:.95}));
    const thread=(color,opacity)=>new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false,toneMapped:false}));
    const moonPath=thread(0xdce3f5,.5);
    beyond.add(moon,moonPath);
    const bodies={},paths={};
    for(const [id,[km,color]] of Object.entries(BEYOND)){
      const material=id==="sun"?new THREE.MeshBasicMaterial({color:0xfff1c9,toneMapped:false}):new THREE.MeshStandardMaterial({map:cachedTexture(PLANET_MAPS[id],id,true),roughness:.9});
      const ball=new THREE.Mesh(new THREE.SphereGeometry(km*KM,48,32),material);
      const spark=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(`#${new THREE.Color(color).getHexString()}`),color,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,sizeAttenuation:false}));
      spark.scale.setScalar(id==="sun"?.09:.02);
      bodies[id]=new THREE.Group();bodies[id].add(ball,spark);bodies[id].userData.ball=ball;
      paths[id==="sun"?"earth":id]=thread(id==="sun"?PALETTE.earth:color,.34);
      beyond.add(bodies[id]);
    }
    for(const path of Object.values(paths))beyond.add(path);
    beyond.traverse(part=>{part.frustumCulled=false;});
    beyond.userData={moon,moonPath,bodies,paths};
    earthGroup.userData.beyond=beyond;
  }
  function placeBeyond(t){
    const {moon,moonPath,bodies,paths}=beyond.userData,away=camera.position.length();
    if(!(Math.abs(t-beyondAt)<500)){
      beyondAt=t;
      eclKm(moonKm(t),moon.position);
      stand("moon",t,moon.quaternion,true);
      const here=helio("earth",t),spot=(id,at,out)=>{const p=id==="sun"?[0,0,0]:helio(id,at);return eclKm(p.map((v,i)=>(v-here[i])*AU_KM),out);};
      for(const [id,group] of Object.entries(bodies)){spot(id,t,group.position);if(id!=="sun")stand(id,steady(id,t,clock.rate),group.userData.ball.quaternion,true);}
      if(!(Math.abs(t-beyondFrom)<864e5)){
        beyondFrom=t;
        const month=[];for(let i=-120;i<=120;i++)month.push(eclKm(moonKm(t+i/240*27.32*864e5)));
        moonPath.geometry.dispose();moonPath.geometry=new THREE.BufferGeometry().setFromPoints(month);
        const years={mercury:.241,venus:.615,earth:1,mars:1.881,jupiter:11.86,saturn:29.46,uranus:84.01,neptune:164.8};
        for(const [id,path] of Object.entries(paths)){
          const ring=[];for(let i=0;i<=360;i++)ring.push(eclKm(helio(id,t+i/360*years[id]*3.15576e10).map(v=>v*AU_KM)));
          path.geometry.dispose();path.geometry=new THREE.BufferGeometry().setFromPoints(ring);
        }
      }
      for(const path of Object.values(paths))path.position.copy(bodies.sun.position);
    }
    sunLamp.position.copy(bodies.sun.position);          // the light comes from where the Sun is
    beyond.visible=layerState.earth!==false;
    // each step outwards brings in what fits it, and lets go of what has become a dot
    const near=1-THREE.MathUtils.smoothstep(away,60,900);
    satelliteOrbitsGroup.visible=near>0&&layerState.satelliteOrbits!==false&&layerState.orbits!==false;
    for(const line of satelliteOrbitsGroup.children){line.userData.full??=line.material.opacity;line.material.opacity=line.userData.full*near;}
    if(satelliteFleetMesh)satelliteFleetMesh.visible=away<70&&layerState.satellitePoints!==false;
    moonPath.material.opacity=.5*THREE.MathUtils.smoothstep(away,14,60)*(1-THREE.MathUtils.smoothstep(away,6e3,3e4));
    for(const path of Object.values(paths))path.material.opacity=.36*THREE.MathUtils.smoothstep(away,4e3,3e4);
    const names=[];
    if(away<2.5e4)names.push({key:"beyond:moon",name:"Moon",type:`${Math.round(moon.position.length()/KM).toLocaleString("en-US")} km away`,position:moon.position,priority:0});
    if(away>900)names.push({key:"beyond:earth",name:"Earth",type:"with its satellites",position:tmpZero,priority:0});
    for(const [id,group] of Object.entries(bodies))names.push({key:`beyond:${id}`,name:id[0].toUpperCase()+id.slice(1),type:id==="sun"?`${(group.position.length()/KM/1e6).toFixed(1)} million km away`:"",position:group.position,priority:id==="sun"?0:7});
    setExtraLabels("beyond",names);
  }
  /** Where the camera starts at Earth: high over the place of the person at the screen. */
  function overHome(distance=9.8){
    const home=glass.home||{lat:20.6,lon:79},lat=THREE.MathUtils.clamp(home.lat,-50,50)*Math.PI/180,lon=home.lon*Math.PI/180;
    const q=stand("earth",clock.t,new THREE.Quaternion(),true);
    return new THREE.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon)).applyQuaternion(q).multiplyScalar(distance);
  }

  function drawSelectedSatelliteGizmos(sat, localPos) {
    clearSelectedSatGroup();
    if (!selectedSatGroup || !sat || !localPos) return;
    const gizmo = new THREE.Group();
    gizmo.userData.along = localPos.clone().normalize();
    selectedSatGroup.add(gizmo);
    const len = localPos.length() || EARTH_VIEW_RADIUS;
    const radialUnit = localPos.clone().divideScalar(len);
    const surfacePt = radialUnit.clone().multiplyScalar(EARTH_VIEW_RADIUS + 0.006);

    // 1. Sub-satellite nadir link to Earth surface
    const nadirLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([localPos, surfacePt]),
      new THREE.LineDashedMaterial({ color: 0x9bf0d1, transparent: true, opacity: .82, dashSize: .04, gapSize: .025 })
    );
    nadirLine.computeLineDistances();
    gizmo.add(nadirLine);

    // 2. Ground footprint visibility cone ring on Earth's surface
    const earthHorizonCos = THREE.MathUtils.clamp(EARTH_VIEW_RADIUS / len, 0.25, 0.996);
    const ringRadius = EARTH_VIEW_RADIUS * Math.sqrt(Math.max(0, 1 - earthHorizonCos * earthHorizonCos));
    const ringDist = EARTH_VIEW_RADIUS * earthHorizonCos;
    if (ringRadius > 0.02) {
      const footprintPts = [];
      for (let i = 0; i <= 72; i++) {
        const a = i / 72 * Math.PI * 2;
        footprintPts.push(new THREE.Vector3(Math.cos(a) * ringRadius, Math.sin(a) * ringRadius, 0));
      }
      const fpLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(footprintPts),
        new THREE.LineBasicMaterial({ color: 0x6be8d0, transparent: true, opacity: .68, depthWrite: false })
      );
      fpLine.position.copy(radialUnit.clone().multiplyScalar(ringDist));
      fpLine.lookAt(radialUnit.clone().multiplyScalar(len * 2));
      gizmo.add(fpLine);
    }

    // 3. Velocity tangent vector ray
    const velDir = new THREE.Vector3(sat.vx || 0, sat.vz || 0, -(sat.vy || 0));
    if (velDir.lengthSq() > 1e-6) {
      velDir.normalize();
      const arrowPts = [localPos, localPos.clone().addScaledVector(velDir, .36)];
      const velLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(arrowPts),
        new THREE.LineBasicMaterial({ color: 0xffd184, transparent: true, opacity: .9, depthWrite: false })
      );
      gizmo.add(velLine);
    }
  }

  /** The whole orbit of the chosen satellite. */
  function setSelectedSatelliteOrbit(sat = selectedPoint) {
    if (!selectedSatGroup) return;
    for (const child of [...selectedSatGroup.children]) {
      if (child.userData.selectedOrbitCurve) {
        selectedSatGroup.remove(child);
        child.geometry?.dispose();
        child.material?.dispose();
      }
    }
    const index = sat ? satelliteRecords.findIndex(item => item.id === sat.id) : -1;
    if (index < 0) return;
    if (orbiters?.records !== satelliteRecords) prepareOrbiters();
    const points = orbitCurve(index, 480);
    if (!points) return;
    const curve = buildFadeOrbitLine(points, 0x9bf0d1, 1.0, true);
    curve.userData.selectedOrbitCurve = true;
    curve.userData.at = satelliteRecords.epoch || clock.t;
    selectedSatGroup.add(curve);
  }

  function focusSatellitePoint(index){
    const attribute=satelliteCloud.geometry.getAttribute("position");
    if(!attribute||index>=attribute.count||!controls||!camera)return;
    cameraFlight=null;
    flyFreely(.42);
    const local=new THREE.Vector3().fromBufferAttribute(attribute,index);
    const target=earthGroup.localToWorld(local.clone());
    const direction=camera.position.clone().sub(controls.target);
    if(direction.lengthSq()<1e-9)direction.set(0,.2,1);
    direction.normalize();
    controls.minDistance=.015;
    cameraFlight={
      started:performance.now(),duration:650,
      startPosition:camera.position.clone(),
      endPosition:target.clone().add(direction.multiplyScalar(.42)),
      startTarget:controls.target.clone(),
      endTarget:target.clone()
    };
    markSatellitePoint(index);
    ridden=selectedPoint?.id||null;rodeTo=null;
  }

  /** Show a satellite as selected without moving the camera. */
  function markSatellitePoint(index){
    const local=new THREE.Vector3().fromBufferAttribute(satelliteCloud.geometry.getAttribute("position"),index);
    satelliteSelection.position.copy(local);
    satelliteSelection.scale.setScalar(.26);
    satelliteSelection.visible=true;
    const record=satelliteRecords[index];
    selectedPoint=record||null;
    if(record){
      drawSelectedSatelliteGizmos(record, local);
      setExtraLabels("satellite",featuredSatelliteLabels.filter(label=>label.name!==record.name));   // its own name is written beside its ring
      setExtraLabels("satellite:selected",[{key:"satellite:selected",name:record.name,type:`${record.group} · ${record.altitudeKm.toFixed(0)} km`,position:local,parent:earthGroup,priority:0,record}]);
    }
  }

  function setSpacecraftModels(enabled,modelId=selectedSpacecraftModel){
    if(modelId!==selectedSpacecraftModel){
      selectedSpacecraftModel=modelId;spacecraftGeneration++;
      for(const child of [...spacecraftGroup.children]){spacecraftGroup.remove(child);disposeModelObject(child);}
      spacecraftLoads.clear();
    }
    spacecraftEnabled=Boolean(enabled);
    layerState.spacecraft=spacecraftEnabled;
    spacecraftGroup.visible=spacecraftEnabled;
    if(spacecraftEnabled)placeSpacecraft();
  }

  // ── What stands behind a spacecraft in 3D ──
  // One sun lights the spacecraft and the worlds behind it from the same side.
  const PLACE_SUN = new THREE.Vector3(.62,.38,.69).normalize();
  const ball = (radius,map,at,extra={}) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius,160,96),new THREE.MeshStandardMaterial({map:cachedTexture(map,map,true),roughness:1,metalness:0,...extra}));
    m.position.set(...at);return m;
  };
  function saturnRings(radius){
    const inner=radius*1.239,outer=radius*2.27,geo=new THREE.RingGeometry(inner,outer,256,1),pos=geo.attributes.position,uv=geo.attributes.uv;
    for(let i=0;i<pos.count;i++)uv.setXY(i,(Math.hypot(pos.getX(i),pos.getY(i))-inner)/(outer-inner),.5);
    const mat=new THREE.MeshStandardMaterial({map:cachedTexture(EXTRA_ASSETS.saturnRingColor,"extra:saturnRingColor",true),alphaMap:cachedTexture(EXTRA_ASSETS.saturnRingAlpha,"extra:saturnRingAlpha",false),transparent:true,side:THREE.DoubleSide,depthWrite:false,roughness:1});
    ringTransparency(mat);
    const ring=new THREE.Mesh(geo,mat);ring.rotation.x=-Math.PI/2;return ring;
  }
  function sunBall(radius,at){
    const g=new THREE.Group();g.position.set(...at);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(radius,96,64),new THREE.MeshBasicMaterial({map:cachedTexture(EXTRA_ASSETS.sunSurface,"extra:sunSurface",true),color:0xfff1d8})));
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture("#ffd38a"),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.8}));glow.scale.setScalar(radius*7);g.add(glow);
    return g;
  }
  const PLACES = {
    earth(g){
      const at=[95,-262,-470],r=300,D=Math.PI/180;
      const globe=new THREE.Mesh(new THREE.SphereGeometry(r,256,160),createEarthShaderMaterial(PLACE_SUN));
      // India and the Indian Ocean look at the spacecraft, north up
      const [lat,lon]=[24*D,72*D],here=new THREE.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon)),east=new THREE.Vector3(-Math.sin(lon),0,-Math.cos(lon));
      const out=new THREE.Vector3(...at).negate().normalize(),right=new THREE.Vector3(0,1,0).cross(out).normalize();
      globe.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,out.clone().cross(right),out).multiply(new THREE.Matrix4().makeBasis(east,here.clone().cross(east),here).transpose()));
      const clouds=new THREE.Mesh(new THREE.SphereGeometry(r*1.003,200,120),new THREE.MeshStandardMaterial({color:0xffffff,alphaMap:cachedTexture(EXTRA_ASSETS.earthClouds,"extra:earthClouds",false),transparent:true,opacity:.8,depthWrite:false,roughness:1}));clouds.quaternion.copy(globe.quaternion);
      const air=createAtmosphereShell(r*1.02,0x5b9dff,.75,r,PLACE_SUN);
      for(const m of [globe,clouds,air]){m.position.set(...at);g.add(m);}
      
    },
    moon(g){const m=ball(60,PLANET_MAPS.moon,[34,-26,-165]);m.rotation.y=-1.7;g.add(m);},
    mars(g){const m=ball(120,PLANET_MAPS.mars,[60,-70,-235]);m.rotation.y=1;g.add(m);g.userData.slow=[m];},
    jupiter(g){const m=ball(120,PLANET_MAPS.jupiter,[70,-20,-300]);m.scale.y=.935;m.rotation.z=.05;g.add(m);g.userData.slow=[m];},
    saturn(g){const s=new THREE.Group(),m=ball(80,PLANET_MAPS.saturn,[0,0,0]);m.scale.y=.902;s.add(m,saturnRings(80));s.position.set(80,-10,-330);s.rotation.set(.35,0,.3);g.add(s);g.userData.slow=[m];},
    sun(g){g.add(sunBall(46,[-95,30,-250]));},
    planets(g){
      // all of them in one picture: neither sizes nor distances are true here, and the card says so
      g.add(sunBall(70,[-190,40,-330]));
      [["mercury",5,-88],["venus",8,-64],["earth",8.5,-38],["mars",6,-14],["jupiter",24,24],["saturn",19,80],["uranus",12,136],["neptune",12,176]].forEach(([id,r,x],i)=>{
        const m=ball(r,PLANET_MAPS[id],[x,6-i*2.6,-190-i*9]);m.userData.id=id;g.add(m);
        if(id==="saturn"){const ring=saturnRings(r);ring.rotation.x=-Math.PI/2+.38;ring.position.copy(m.position);g.add(ring);}
      });
    },
  };
  function setModelPlace(id){
    modelPlace=id==="plain"||id==="stars"||PLACES[id]?id:"stars";
    if(!modelStageGroup)return modelPlace;
    const lamps=modelStageGroup.getObjectByName("modelLamps"),open=modelPlace!=="plain";
    if(placeGroup){modelStageGroup.remove(placeGroup);placeGroup.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.();});}
    placeGroup=new THREE.Group();placeGroup.userData.modelStageBase=true;
    if(open){
      const sun=new THREE.DirectionalLight(0xfff4e2,3.6);sun.position.copy(PLACE_SUN).multiplyScalar(1000);
      placeGroup.add(sun,new THREE.HemisphereLight(0x9fb4e0,0x1a2238,.42));
      if(modelPlace==="sun"||modelPlace==="planets"){sun.position.set(-600,250,300);}
      if(modelPlace==="jupiter"||modelPlace==="saturn"||modelPlace==="planets")sun.intensity=2.4;
      PLACES[modelPlace]?.(placeGroup);
    }
    lamps.visible=!open;
    modelStageGroup.add(placeGroup);
    applySkyVisual();applyLayerVisibility();
    return modelPlace;
  }
  function turnModel(dt){
    if(modelPlace!=="plain")controls.maxDistance=60;
    if(modelTurn&&!manualMode)for(const c of modelStageGroup.children)if(c.userData.modelAsset)c.rotation.y+=dt*.22;
    for(const m of placeGroup?.userData.slow||[])m.rotation.y+=dt*.004;
  }

  function setModelAsset(asset){
    if(!asset?.url||!modelStageGroup)return;
    const generation=++modelLoadGeneration;
    clearModelStage();
    const loaderFor=asset.extension===".fbx"?"fbx":asset.extension===".obj"?"obj":"gltf";
    const loaded=object=>{
      if(generation!==modelLoadGeneration){disposeModelObject(object);return;}
      const fitted=fitModelObject(object,{targetSize:5.4,label:asset.name});
      const wrapper=fitted.wrapper;
      wrapper.userData.modelAsset=true;
      modelStageGroup.add(wrapper);
      wrapper.updateMatrixWorld(true);
      const fittedBounds=new THREE.Box3().setFromObject(wrapper);
      const fittedSize=fittedBounds.getSize(new THREE.Vector3());
      const fittedExtent=Math.max(fittedSize.x,fittedSize.y,fittedSize.z)||1;
      controls.target.set(0,0,0);
      camera.position.set(0,fittedExtent*.34,fittedExtent*2.2);
      controls.minDistance=Math.max(.002,fittedExtent*.006);
      controls.maxDistance=Math.max(1000,fittedExtent*1000);
      controls.autoRotate=running&&!manualMode;
      controls.update();
      applyRenderStyle();
      document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode("MODEL READY · DRAG TO ORBIT · SCROLL TO ZOOM"));
    };
    const failed=error=>{
      if(generation!==modelLoadGeneration)return;
      document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode(`MODEL LOAD FAILED · ${error?.message||"format or local asset error"}`));
      onModelError?.(error);
    };
    document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode(`LOADING ${asset.name.toUpperCase()} · ${asset.format.toUpperCase()}`));
    const progress=event=>{if(event.lengthComputable)document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode(`LOADING MODEL · ${Math.round(event.loaded/event.total*100)}%`));};
    if(loaderFor==="obj"){
      // Studio: OBJ + MTL spacecraft models from the mission sync sets.
      // Multi-part spacecraft (InSight, MESSENGER, OSIRIS-REx) load every part into one group.
      const parts=asset.parts?.length?asset.parts:[{url:asset.url,mtl:asset.mtl}];
      const loadPart=part=>new Promise((resolve,reject)=>{
        const base=part.url.slice(0,part.url.lastIndexOf("/")+1);
        // Loose edges ("l" lines) in a file make OBJLoader draw the whole object they belong to as
        // bare lines, so half of Perseverance and Juno was missing. Only the faces are wanted.
        const loadObj=materials=>{const loader=new OBJLoader();if(materials)loader.setMaterials(materials);new THREE.FileLoader().load(part.url,text=>{try{resolve(loader.parse(text.replace(/^l .*$/gm,"")));}catch(error){reject(error);}},parts.length===1?progress:undefined,reject);};
        if(part.mtl){const mtl=new MTLLoader();mtl.setResourcePath(base);mtl.load(part.mtl,materials=>{materials.preload();for(const m of Object.values(materials.materials))if(m.opacity===0)m.visible=false;loadObj(materials);},undefined,()=>loadObj(null));}
        else loadObj(null);
      });
      let done=0;
      Promise.all(parts.map(part=>loadPart(part).then(obj=>{done++;if(parts.length>1)document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode(`LOADING MODEL · PART ${done}/${parts.length}`));return obj;})))
        .then(objs=>{if(objs.length===1)return loaded(objs[0]);const group=new THREE.Group();objs.forEach(o=>group.add(o));loaded(group);})
        .catch(failed);
    }else if(loaderFor==="fbx"){
      const loader=configuredFBXLoader();
      loader.setResourcePath(asset.url.slice(0,asset.url.lastIndexOf("/")+1));
      loader.load(asset.url,loaded,event=>{if(event.lengthComputable)document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode(`LOADING MODEL · ${Math.round(event.loaded/event.total*100)}%`));},failed);
    }else configuredGLTFLoader().load(asset.url,gltf=>loaded(gltf.scene),event=>{if(event.lengthComputable)document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode(`LOADING MODEL · ${Math.round(event.loaded/event.total*100)}%`));},failed);
  }

  // The same sky behind the Moon explorer, the place names and the missions: stars, sky picture and
  // figures as they are set in View, seen in the direction of the other picture's camera.
  function drawSky(target,eye,{turn,figures=true}={}){
    skyStage.children=[skyAnchor];skyStage.background=scene.background;
    skyEye.fov=eye.fov;skyEye.aspect=eye.aspect;skyEye.near=.1;skyEye.far=2e5;skyEye.view=eye.view?{...eye.view}:null;skyEye.updateProjectionMatrix();
    eye.updateMatrixWorld();eye.getWorldQuaternion(skyEye.quaternion);if(turn)skyEye.quaternion.premultiply(turn);
    skyEye.position.copy(skyAnchor.position);
    const own=target===renderer,stood=skyTurnWas.copy(skyAnchor.quaternion),falling=meteorGroup?.visible;
    if(!own){      // the other pictures are all of places in the Solar System, and stand on the plane of the Earth's orbit
      fadeSky(1,1);skyAnchor.quaternion.copy(Q_J2000_TO_ECLIPTIC);if(meteorGroup)meteorGroup.visible=false;
    }
    const lines=constellationGroup?.visible;if(constellationGroup&&!figures)constellationGroup.visible=false;
    target.render(skyStage,skyEye);
    if(constellationGroup)constellationGroup.visible=lines;
    if(!own){skyAnchor.quaternion.copy(stood);if(meteorGroup)meteorGroup.visible=falling;}
  }
  /** One picture of space: the sky first, then what is in it, so that no star shines through a globe. */
  function paint(){
    if(atlasMode==="universe"||atlasMode==="models"&&modelPlace==="plain"){renderer.render(scene,camera);return;}
    const sky=skyAnchor.visible,back=scene.background,auto=renderer.autoClear;
    drawSky(renderer,camera);
    skyAnchor.visible=false;scene.background=null;renderer.autoClear=false;renderer.clearDepth();
    renderer.render(scene,camera);
    skyAnchor.visible=sky;scene.background=back;renderer.autoClear=auto;
  }
  /** A spacecraft model of this PC, centred, its longest side one unit. */
  function loadCraft(asset){
    const file=url=>url.slice(0,url.lastIndexOf("/")+1);
    const fit=object=>fitModelObject(object,{targetSize:1,label:asset.name}).wrapper;
    if(asset.url.endsWith(".glb"))return configuredGLTFLoader().loadAsync(asset.url).then(g=>fit(g.scene));
    if(asset.url.endsWith(".fbx")){const loader=configuredFBXLoader();loader.setResourcePath(file(asset.url));return loader.loadAsync(asset.url).then(fit);}
    const part=async p=>{
      const loader=new OBJLoader();
      if(p.mtl)try{const mtl=new MTLLoader();mtl.setResourcePath(file(p.url));const materials=await mtl.loadAsync(p.mtl);materials.preload();for(const m of Object.values(materials.materials))if(m.opacity===0)m.visible=false;loader.setMaterials(materials);}catch{ /* plain grey */ }
      return loader.parse((await new THREE.FileLoader().loadAsync(p.url)).replace(/^l .*$/gm,""));
    };
    return Promise.all((asset.parts?.length?asset.parts:[{url:asset.url,mtl:asset.mtl}]).map(part)).then(list=>{const group=new THREE.Group();list.forEach(o=>group.add(o));return fit(group);});
  }

  function configuredGLTFLoader(){
    if(loaderCache.gltf)return loaderCache.gltf;
    const loader=new GLTFLoader();
    try{loader.setDRACOLoader(new DRACOLoader().setDecoderPath("/vendor/three/examples/jsm/libs/draco/gltf/"));}catch(error){console.warn("DRACO decoder unavailable",error);}
    try{loader.setKTX2Loader(new KTX2Loader().setTranscoderPath("/vendor/three/examples/jsm/libs/basis/").detectSupport(renderer));}catch(error){console.warn("KTX2 transcoder unavailable",error);}
    try{loader.setMeshoptDecoder(MeshoptDecoder);}catch(error){console.warn("Meshopt decoder unavailable",error);}
    loaderCache.gltf=loader;
    return loader;
  }

  function configuredFBXLoader(){
    if(loaderCache.fbx)return loaderCache.fbx;
    loaderCache.fbx=new FBXLoader();
    return loaderCache.fbx;
  }

  function fitModelObject(object,{targetSize=5.4,label=null,allowTransparency=true}={}){
    object.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(object);
    const size=bounds.getSize(new THREE.Vector3());
    const center=bounds.getCenter(new THREE.Vector3());
    const extent=Math.max(size.x,size.y,size.z)||1;
    const wrapper=new THREE.Group();
    object.position.sub(center);
    wrapper.add(object);
    wrapper.scale.setScalar(targetSize/extent);
    wrapper.updateMatrixWorld(true);
    object.traverse(part=>{
      if(!part.isMesh)return;
      part.userData.isModelAssetMesh = true;
      part.userData.forceOpaque = !allowTransparency;
      const materials=Array.isArray(part.material)?part.material:[part.material];
      for(const material of materials){
        if(material.map)material.map.colorSpace=THREE.SRGBColorSpace;
        if("roughness" in material)material.roughness=Math.max(.42,material.roughness??.7);
        if(!allowTransparency || renderStyle!=="transparent"){
          material.transparent=false;
          material.opacity=1;
          material.depthWrite=true;
        }else{
          material.transparent=modelOpacity<.999;
          material.opacity=modelOpacity;
          material.depthWrite=modelOpacity>=.88;
        }
        material.needsUpdate=true;
      }
    });
    if(label)wrapper.userData.label=label;
    return {wrapper,extent,size};
  }

  function disposeModelObject(object){
    object.traverse(part=>{
      part.geometry?.dispose();
      const materials=Array.isArray(part.material)?part.material:part.material?[part.material]:[];
      for(const material of materials){
        for(const value of Object.values(material))if(value?.isTexture&&!localTexturesHas(value))value.dispose();
        material.dispose();
      }
    });
  }

  function clearModelStage(){
    if(!modelStageGroup)return;
    for(const child of [...modelStageGroup.children]){
      if(child.userData?.modelStageBase||!child.geometry&&!child.userData?.modelAsset)continue;
      modelStageGroup.remove(child);
      disposeModelObject(child);
    }
  }

  function orientSpacecraftWrapper(wrapper, sat) {
    satelliteLocalPosition(sat, wrapper.position);
    const vel = new THREE.Vector3(sat.vx || 0, sat.vz || 0, -(sat.vy || 0));
    if (vel.lengthSq() > 1e-6) {
      wrapper.lookAt(wrapper.position.clone().add(vel.normalize()));
    } else {
      const lon = THREE.MathUtils.degToRad(sat.longitude);
      wrapper.lookAt(wrapper.position.clone().add(new THREE.Vector3(-Math.sin(lon), 0, -Math.cos(lon))));
    }
  }

  function placeSpacecraft(){
    const specs=[
      {id:"iss-model",match:/(ISS \(ZARYA\)|INTERNATIONAL SPACE STATION)/i,url:`${OPENSPACE}/sync/http/iss_model/3/ISS.fbx`,kind:"fbx"},
      {id:"tiangong-model",match:/TIANGONG/i,url:`${OPENSPACE}/sync/http/tiangong_model/1/tiangong.glb`,kind:"gltf"},
    ];
    for(const spec of specs){
      if(spec.id!==selectedSpacecraftModel)continue;
      const sat=satelliteRecords.find(item=>spec.match.test(item.name));
      if(!sat){onModelStatus?.(`No ${spec.id.startsWith("iss")?"ISS":"Tiangong"} record in this feed; select its feed first.`);continue;}
      if(spacecraftLoads.has(spec.id)){
        const existing=spacecraftGroup.children.find(item=>item.userData.satellite===spec.id);
        if(existing)orientSpacecraftWrapper(existing,sat);
        continue;
      }
      spacecraftLoads.add(spec.id);
      const generation=spacecraftGeneration;
      onModelStatus?.(`Loading local ${spec.id.replace("-model","")} model…`);
      const loaded=object=>{
        if(generation!==spacecraftGeneration){disposeModelObject(object);return;}
        const fitted=fitModelObject(object,{targetSize:.26,label:spec.id,allowTransparency:false});
        const wrapper=fitted.wrapper;
        orientSpacecraftWrapper(wrapper,sat);
        wrapper.userData.satellite=spec.id;wrapper.userData.match=spec.match;
        spacecraftGroup.add(wrapper);
        onModelStatus?.(`${spec.id.replace("-model","").toUpperCase()} model ready · opaque 100%`);
        const idx=satelliteRecords.findIndex(item=>spec.match.test(item.name));
        if(idx>=0&&atlasMode==="satellites"){focusSatellitePoint(idx);onSelectPoint?.(satelliteRecords[idx]);}
      };
      const failed=error=>{spacecraftLoads.delete(spec.id);onModelStatus?.(`${spec.id.replace("-model","")} model failed`);onModelError?.(error);};
      const progress=event=>{if(event.lengthComputable)onModelStatus?.(`Loading ${spec.id.replace("-model","")} · ${Math.round(event.loaded/event.total*100)}%`);};
      if(spec.kind==="gltf")configuredGLTFLoader().load(spec.url,gltf=>loaded(gltf.scene),progress,failed);
      else{const loader=configuredFBXLoader();loader.setResourcePath(`${OPENSPACE}/sync/http/iss_model/3/`);loader.load(spec.url,loaded,progress,failed);}
    }
  }

  function setMode(mode,preserveCamera=false){
    atlasMode=mode;lightRoom();
    selectedPoint=null;
    controls.minPolarAngle=.04;
    controls.maxPolarAngle=Math.PI-.04;
    controls.minDistance=mode==="satellites"?.06:mode==="universe"?.0005:mode==="models"?.002:.002;
    controls.maxDistance=mode==="satellites"?EARTH_REACH:mode==="universe"?Math.max(1000000,currentUniverseMaxRadius*10):mode==="models"?2000:1400;
    worldGroup.visible=mode==="solar";
    if(sunGroup)sunGroup.visible=mode==="solar";
    starPoints.visible=sharedStars();
    if(skyCatalogStars)skyCatalogStars.visible=sharedStars();
    universeGroup.visible=mode==="universe";
    earthGroup.visible=mode==="satellites";
    modelStageGroup.visible=mode==="models";if(mode==="models"&&!placeGroup)setModelPlace(modelPlace);
    if(focusGroup)focusGroup.visible=false;
    if(satelliteSelection)satelliteSelection.visible=false;
    clearSelectedSatGroup();
    setFreeCamera(false);clearSelectMark();
    if(!preserveCamera)reset();
    const labelLayer=document.querySelector("#sceneLabels");
    if(labelLayer)labelLayer.style.display="";
    for(const node of labelById.values()) node.style.display=mode==="solar"?"":"none";
    if(mode!=="satellites"){setExtraLabels("satellite",[]);setExtraLabels("satellite:selected",[]);setExtraLabels("beyond",[]);if(beyond)beyond.visible=false;}
    if(mode!=="universe")setExtraLabels("universe",[]);
    if(mode!=="models")setExtraLabels("model",[]);
    setExtraLabels("focus",[]);
    if(mode==="satellites"&&satelliteRecords.length)setSatellites(satelliteRecords,true);
    applySkyVisual();
    updateEclipticLabels();
    updateCameraClip();
    applyLayerVisibility();
  }

  function applyLayerVisibility(){
    if(!worldGroup)return;
    worldGroup.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false;});
    if(skyAnchor)skyAnchor.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false;});
    if(constellationGroup)constellationGroup.visible=layerState.constellations&&skyMap>0;
    if(eclipticGroup)eclipticGroup.visible=layerState.eclipticBand&&skyMap>0;
    starPoints.visible=sharedStars();
    if(skyCatalogStars)skyCatalogStars.visible=sharedStars();
    if(skyDome)skyDome.visible=(atlasMode!=="models"||modelPlace!=="plain")&&skyStyle!=="stars"&&skyPicture>0&&Boolean(skyTextures.get(skyStyle)?.image);
    const cssStars=document.querySelector(".scene-stars");
    if(cssStars)cssStars.style.visibility=layerState.starfield?"":"hidden";
    universeGroup.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false;});
    const showAtmo = renderStyle === "reference" || (renderStyle === "transparent" && modelOpacity >= 0.8);
    earthGroup.children.forEach(child=>{
      if(!child.userData.layer)return;
      const baseVisible=layerState[child.userData.layer]!==false;
      if(child.userData.isCloudLayer||child.userData.isAtmosphere)child.visible=baseVisible&&showAtmo;
      else if(child.userData.layer==="satelliteOrbits")child.visible=baseVisible&&layerState.orbits!==false&&orbitPrefs.categories.satellites!==false;
      else child.visible=baseVisible;
    });
    modelStageGroup.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false&&(child.userData.layer!=="modelGrid"||modelPlace==="plain");});
    for(const line of orbitLines) line.visible=orbitBodyVisible(line.userData.orbitBody);
    for(const ring of moonOrbitRings) ring.visible=orbitBodyVisible(ring.userData.orbitBody,"moons");
    if(constellationGroup)constellationGroup.children.forEach(child=>{child.visible=layerState.constellations;});
    if(meteorGroup)meteorGroup.visible=layerState.meteor&&meteorsHere();
    if(satelliteSelection)satelliteSelection.visible=satelliteSelection.visible&&layerState.satellitePoints;
    if(labels)labels.style.visibility=layerState.labels?"":"hidden";
    updateEclipticLabels();
  }

  function setLayer(name,enabled){layerState[name]=Boolean(enabled);applyLayerVisibility();}

  function worldPosition(body, offsetCallout=true) {
    if(body.id==="sun") return new THREE.Vector3(0,0,0);
    const vector=vectors.get(body.id);
    if(!vector) return null;
    const distance=Math.hypot(vector.x,vector.y,vector.z);
    if(distance<1e-6) return new THREE.Vector3(0,0,0);
    const factor=SCALE(distance)/distance;
    const position=new THREE.Vector3(vector.x*factor,vector.z*factor,-vector.y*factor);
    if(body.id==="moon" && offsetCallout) position.add(MOON_CALLOUT_OFFSET);
    return position;
  }

  function addPlanetMoon(parentAnchor, { name, textureUrl, modelUrl, radius, orbitRadius, orbitSpeed, inclination = 0.08, startAngle = 0 }) {
    const pivot = new THREE.Group();
    pivot.rotation.z = inclination;
    pivot.rotation.y = startAngle;
    const orbitPts = [];
    for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2; orbitPts.push(new THREE.Vector3(Math.cos(a) * orbitRadius, 0, Math.sin(a) * orbitRadius)); }
    const orbitRing = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(orbitPts),
      new THREE.LineBasicMaterial({ color: 0xaab4d8, transparent: true, opacity: .24, depthWrite: false })
    );
    orbitRing.userData.orbitBody = name.toLowerCase();
    orbitRing.visible = orbitBodyVisible(orbitRing.userData.orbitBody, "moons");
    moonOrbitRings.push(orbitRing);
    pivot.add(orbitRing);

    if (modelUrl) {
      if (pivot.parent) {
        const rocky = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), new THREE.MeshStandardMaterial({ color: 0xa89f99, roughness: .94 }));
        rocky.position.x = orbitRadius;
        rocky.userData.placeholderMoon = true;
        pivot.add(rocky);
      }
      const attachGlb = template => {
        for (const c of [...pivot.children]) if (c.userData.placeholderMoon) { pivot.remove(c); c.geometry?.dispose(); c.material?.dispose(); }
        const clone = template.clone();
        const fitted = fitModelObject(clone, { targetSize: radius * 2.1, label: name });
        fitted.wrapper.position.x = orbitRadius;
        pivot.add(fitted.wrapper);
      };
      if (subModelTemplates.has(modelUrl)) attachGlb(subModelTemplates.get(modelUrl));
      else {
        configuredGLTFLoader().load(modelUrl, gltf => {
          subModelTemplates.set(modelUrl, gltf.scene);
          if (pivot.parent) attachGlb(gltf.scene);
        }, undefined, () => {});
      }
    } else {
      const mat = textureUrl
        ? new THREE.MeshStandardMaterial({ map: cachedTexture(textureUrl.replace(FAR_COPY,"/packs/moons/$1.jpg"), `moon:${name}`, true), roughness: .88, metalness: .02 })
        : new THREE.MeshStandardMaterial({ color: 0xcbc6d4, roughness: .9 });
      const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 14), mat);
      moonMesh.position.x = orbitRadius;
      moonMesh.rotation.y = Math.PI;          // longitude 0 of these moons looks at their planet
      moonMesh.userData.isPlanetCore = true;
      if (textureUrl && FAR_COPY.test(textureUrl)) farMoons.push({ mesh: moonMesh, url: textureUrl, far: mat.map, near: null });
      pivot.add(moonMesh);
    }
    parentAnchor.add(pivot);
    orbitingMoons.push({ pivot, speed: orbitSpeed, baseSpeed: orbitSpeed, key: name.toLowerCase(), baseRotation: pivot.rotation.clone() });
  }

  /** Around the Sun and at Earth only the Sun gives light, so that night is night. Models and catalogues keep the lamps of a room. */
  function lightRoom(){
    const space=atlasMode==="solar"||atlasMode==="satellites";
    for(const [lamp,room,dark] of roomLights)lamp.intensity=space?dark:room;
    if(atlasMode!=="satellites")sunLamp.position.set(0,0,0);
  }
  /** Every globe with the side to the Sun, and to us, that it has at the moment of the clock. */
  function standWorlds(){
    const t=clock.t;
    nightLamps.value=1.55*cityLights(t);
    if(atlasMode==="satellites"&&earthGroup){
      stand("earth",t,earthGroup.quaternion,true);
      sunward("earth",t,earthSun,true);
      const passed=(t-orbitsAt)/1000;
      satelliteOrbitsGroup.rotation.y=-EARTH_SPIN*passed;
      for(const part of selectedSatGroup.children)if(part.userData.selectedOrbitCurve)part.rotation.y=-EARTH_SPIN*(t-part.userData.at)/1000;
      placeBeyond(t);
      return;
    }
    if(atlasMode!=="solar"||(t===stoodAt&&Math.abs(clock.rate)<1e5))return;
    stoodAt=t;
    // one turn in 4.4 and in 250 years, as a body in the middle of each belt
    for(const [belt,years] of [[asteroidBelt,4.44],[kuiperBelt,253]])if(belt)belt.rotation.y=Math.PI*2*((t-Date.UTC(2000,0,1,12))/31557600000/years%1);
    for(const [id,mesh] of meshById)if(id!=="sun"&&turns(id))stand(id,steady(id,t,clock.rate),mesh.quaternion);
    for(const group of sceneDecorations)for(const ring of group.userData?.followBody?group.children:[])if(ring.userData.isRing)stand(group.userData.followBody,t,ring.quaternion)?.multiply(Q_RING);
  }

  // ── True moon ephemerides (Studio, merged SPICE engine) ────────────────
  // systems: {jupiter:{moons:[{id, positionKm:[x,y,z], velocityKmS:[...]}]}} in
  // J2000 ecliptic, planet-centred. Scene frame maps ecliptic (x,y,z)->(x,z,-y).
  // Display orbit radii stay exaggerated for visibility; the DIRECTION of each
  // moon and the tilt of its orbit plane are the real ones for the epoch.
  let moonEphemeris=null;
  const _mq=new THREE.Quaternion(), _pq=new THREE.Quaternion(), _mm=new THREE.Matrix4();
  function setMoonEphemeris(systems){
    moonEphemeris=systems||null;
    applyMoonEphemeris();
  }
  function applyMoonEphemeris(){
    const byKey=new Map();
    if(moonEphemeris) for(const sys of Object.values(moonEphemeris)) for(const m of sys.moons||[]) byKey.set(m.id,m);
    let applied=0;
    for(const moon of orbitingMoons){
      const m=byKey.get(moon.key);
      if(!m){moon.pivot.rotation.copy(moon.baseRotation);moon.speed=moon.baseSpeed;moon.ephemeris=false;continue;}
      const [px,py,pz]=m.positionKm,[vx,vy,vz]=m.velocityKmS;
      const r=new THREE.Vector3(px,pz,-py).normalize();
      const n=new THREE.Vector3().crossVectors(r,new THREE.Vector3(vx,vz,-vy)).normalize();
      if(!Number.isFinite(n.x)||n.lengthSq()<0.5) continue;
      const z=new THREE.Vector3().crossVectors(r,n);
      _mm.makeBasis(r,n,z);
      _mq.setFromRotationMatrix(_mm);
      const parent=moon.pivot.parent;
      if(parent){parent.updateWorldMatrix(true,false);parent.getWorldQuaternion(_pq);_mq.premultiply(_pq.invert());}
      moon.pivot.quaternion.copy(_mq);
      moon.speed=0;moon.ephemeris=true;applied++;
    }
    return applied;
  }
  function moonEphemerisStatus(){
    return {total:orbitingMoons.length,live:orbitingMoons.filter(m=>m.ephemeris).length};
  }

  function createWorlds() {
    orbitingMoons.length = 0;
    for(const m of farMoons)m.near?.dispose();
    farMoons.length=0;
    moonOrbitRings.length = 0;
    animatedSpinners.length = 0;
    for(const mesh of worldMeshes) if(mesh!==sun) {
      worldGroup.remove(mesh);
      mesh.traverse(part=>{
        part.geometry?.dispose();
        if(part.material){
          const materials=Array.isArray(part.material)?part.material:[part.material];
          for(const material of materials){if(material.map&&!localTexturesHas(material.map))material.map.dispose();material.dispose();}
        }
      });
    }
    for(const decoration of sceneDecorations){
      worldGroup.remove(decoration);
      decoration.traverse?.(part=>{
        part.geometry?.dispose();
        const mats=Array.isArray(part.material)?part.material:part.material?[part.material]:[];
        for(const mat of mats){if(mat.map&&!localTexturesHas(mat.map))mat.map.dispose();mat.dispose();}
      });
    }
    sceneDecorations=[];
    moonConnector=null;
    for(const node of labelById.values()) node.remove();
    worldMeshes=[sun];
    meshById=new Map([["sun",sunGroup||scene.children.find(child=>child.userData?.objectId==="sun")]]);
    labelById=new Map();

    for(const body of worldRecords){
      if(body.id==="sun"){
        makeLabel(body,meshById.get("sun"));
        continue;
      }
      const pos=worldPosition(body); if(!pos) continue;
      const radius=DISPLAY_RADII_AU[body.id]||.012;
      let material;
      if (body.id === "earth") {
        material = createEarthShaderMaterial(null);
      } else if (body.id === "mars") {
        material = new THREE.MeshStandardMaterial({
          map: imageTexture("mars", highDetailEnabled),
          normalMap: marsRelief(),
          normalScale: new THREE.Vector2(1.3, 1.3),
          roughness: .88, metalness: .02
        });
      } else {
        material = new THREE.MeshStandardMaterial({
          map: planetTexture(body),
          roughness: body.id === "saturn" || body.id === "jupiter" ? .78 : .9,
          metalness: .02
        });
      }

      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), material);
      mesh.position.copy(pos);
      mesh.userData.objectId = body.id;
      mesh.userData.isPlanetCore = true;
      if (body.id === "saturn") mesh.scale.set(1, 54364 / 60268, 1);
      if (body.id === "haumea") mesh.scale.set(1.28, 0.72, 0.96);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(`#${new THREE.Color(body.color || PALETTE[body.id] || 0xb5b5c6).getHexString()}`),
        color: body.color || PALETTE[body.id],
        transparent: true, opacity: .16, depthWrite: false, blending: THREE.AdditiveBlending
      }));
      halo.scale.set(radius * 3.8, radius * 3.8, 1);
      halo.userData.isHalo = true;
      halo.userData.baseRadius = radius;
      mesh.add(halo);

      // Subtle optical glass sheen shell visible in Glass mode
      const glassShell = createAtmosphereShell(radius * 1.028, body.color || PALETTE[body.id] || 0xc9b8ff, .28);
      glassShell.userData.isGlassShell = true;
      glassShell.visible = renderStyle === "transparent";
      mesh.add(glassShell);

      worldGroup.add(mesh);
      worldMeshes.push(mesh);
      meshById.set(body.id, mesh);
      makeLabel(body, mesh);

      if (body.id === "earth") {
        const clouds = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.016, 40, 28),
          new THREE.MeshStandardMaterial({ color: 0xffffff, alphaMap: cachedTexture(EXTRA_ASSETS.earthClouds, "extra:earthClouds", false), transparent: true, opacity: .82, depthWrite: false, roughness: .96 })
        );
        clouds.userData.isCloudLayer = true;
        const atmo = createAtmosphereShell(radius * 1.03, 0x5b9dff, .8, radius);
        atmo.userData.isAtmosphere = true;
        mesh.add(clouds, atmo);
        animatedSpinners.push({ mesh: clouds, speed: .00022 });
      }
      if (body.id === "venus") {
        const vClouds = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.022, 40, 28),
          new THREE.MeshStandardMaterial({ color: 0xfae0b4, alphaMap: cachedTexture(EXTRA_ASSETS.venusClouds, "extra:venusClouds", false), transparent: true, opacity: .55, depthWrite: false, roughness: .88 })
        );
        vClouds.userData.isCloudLayer = true;
        const atmo = createAtmosphereShell(radius * 1.03, 0xf6c978, .7, radius);
        atmo.userData.isAtmosphere = true;
        mesh.add(vClouds, atmo);
        animatedSpinners.push({ mesh: vClouds, speed: -.00035 });
      }
      if (body.id === "mars") {
        const marsAtmo = createAtmosphereShell(radius * 1.02, 0xe8b08b, .5, radius);
        marsAtmo.userData.isAtmosphere = true;
        mesh.add(marsAtmo);
      }

      if (["mars", "jupiter", "saturn", "uranus", "neptune", "pluto"].includes(body.id)) {
        const subSystem = new THREE.Group();
        subSystem.position.copy(pos);
        subSystem.userData.followBody = body.id;
        worldGroup.add(subSystem);
        sceneDecorations.push(subSystem);

        if (body.id === "saturn") {
          const rIn = radius * 1.24, rOut = radius * 2.34;
          const ringGeo = makeRadialRingGeometry(rIn, rOut, 128);
          const ringMat = new THREE.MeshBasicMaterial({
            map: cachedTexture(EXTRA_ASSETS.saturnRingColor, "extra:saturnRingColor", true),
            alphaMap: cachedTexture(EXTRA_ASSETS.saturnRingAlpha, "extra:saturnRingAlpha", false),
            side: THREE.DoubleSide, transparent: true, opacity: .94, depthWrite: false
          });
          ringTransparency(ringMat);
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.userData.isRing = true;
          subSystem.add(ring);
          addPlanetMoon(subSystem, { name: "Mimas", textureUrl: EXTRA_ASSETS.moonMimas, radius: radius * .045, orbitRadius: radius * 2.52, orbitSpeed: .0048, inclination: .16, startAngle: .2 });
          addPlanetMoon(subSystem, { name: "Enceladus", textureUrl: EXTRA_ASSETS.moonEnceladus, radius: radius * .058, orbitRadius: radius * 2.75, orbitSpeed: .0038, inclination: .16, startAngle: .9 });
          addPlanetMoon(subSystem, { name: "Tethys", textureUrl: EXTRA_ASSETS.moonTethys, radius: radius * .068, orbitRadius: radius * 2.98, orbitSpeed: .0031, inclination: .16, startAngle: 1.7 });
          addPlanetMoon(subSystem, { name: "Dione", textureUrl: EXTRA_ASSETS.moonDione, radius: radius * .07, orbitRadius: radius * 3.22, orbitSpeed: .0025, inclination: .16, startAngle: 2.5 });
          addPlanetMoon(subSystem, { name: "Rhea", textureUrl: EXTRA_ASSETS.moonRhea, radius: radius * .082, orbitRadius: radius * 3.48, orbitSpeed: .0020, inclination: .16, startAngle: 4.0 });
          addPlanetMoon(subSystem, { name: "Titan", textureUrl: EXTRA_ASSETS.moonTitan, radius: radius * .155, orbitRadius: radius * 3.92, orbitSpeed: .0014, inclination: .16, startAngle: 3.1 });
          addPlanetMoon(subSystem, { name: "Iapetus", textureUrl: EXTRA_ASSETS.moonIapetus, radius: radius * .078, orbitRadius: radius * 4.45, orbitSpeed: .0009, inclination: .28, startAngle: 5.2 });
        }
        if (body.id === "uranus") {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(radius * 1.48, radius * 1.72, 96),
            new THREE.MeshBasicMaterial({ color: 0xaad8e6, side: THREE.DoubleSide, transparent: true, opacity: .34, depthWrite: false })
          );
          ring.userData.isRing = true;
          subSystem.add(ring);
          addPlanetMoon(subSystem, { name: "Miranda", textureUrl: EXTRA_ASSETS.moonMiranda, radius: radius * .055, orbitRadius: radius * 1.92, orbitSpeed: .0045, inclination: 1.7, startAngle: .4 });
          addPlanetMoon(subSystem, { name: "Ariel", textureUrl: EXTRA_ASSETS.moonAriel, radius: radius * .072, orbitRadius: radius * 2.25, orbitSpeed: .0034, inclination: 1.7, startAngle: 1.6 });
          addPlanetMoon(subSystem, { name: "Umbriel", textureUrl: EXTRA_ASSETS.moonUmbriel, radius: radius * .072, orbitRadius: radius * 2.58, orbitSpeed: .0026, inclination: 1.7, startAngle: 2.9 });
          addPlanetMoon(subSystem, { name: "Titania", textureUrl: EXTRA_ASSETS.moonTitania, radius: radius * .085, orbitRadius: radius * 2.95, orbitSpeed: .0019, inclination: 1.7, startAngle: 4.1 });
          addPlanetMoon(subSystem, { name: "Oberon", textureUrl: EXTRA_ASSETS.moonOberon, radius: radius * .082, orbitRadius: radius * 3.32, orbitSpeed: .0013, inclination: 1.7, startAngle: 5.4 });
        }
        if (body.id === "jupiter") {
          addPlanetMoon(subSystem, { name: "Io", textureUrl: EXTRA_ASSETS.moonIo, radius: radius * .078, orbitRadius: radius * 1.52, orbitSpeed: .0046, inclination: .04, startAngle: .3 });
          addPlanetMoon(subSystem, { name: "Europa", textureUrl: EXTRA_ASSETS.moonEuropa, radius: radius * .068, orbitRadius: radius * 1.85, orbitSpeed: .0032, inclination: .05, startAngle: 1.8 });
          addPlanetMoon(subSystem, { name: "Ganymede", textureUrl: EXTRA_ASSETS.moonGanymede, radius: radius * .108, orbitRadius: radius * 2.28, orbitSpeed: .0021, inclination: .03, startAngle: 3.6 });
          addPlanetMoon(subSystem, { name: "Callisto", textureUrl: EXTRA_ASSETS.moonCallisto, radius: radius * .096, orbitRadius: radius * 2.82, orbitSpeed: .0013, inclination: .06, startAngle: 5.1 });
        }
        if (body.id === "neptune") {
          addPlanetMoon(subSystem, { name: "Triton", textureUrl: EXTRA_ASSETS.moonTriton, radius: radius * .10, orbitRadius: radius * 2.15, orbitSpeed: -.0028, inclination: .42, startAngle: 1.2 });
        }
        if (body.id === "pluto") {
          addPlanetMoon(subSystem, { name: "Charon", textureUrl: EXTRA_ASSETS.moonCharon, radius: radius * .48, orbitRadius: radius * 2.75, orbitSpeed: .0022, inclination: .30, startAngle: 2.2 });
        }
        if (body.id === "mars") {
          addPlanetMoon(subSystem, { name: "Phobos", modelUrl: EXTRA_ASSETS.phobosModel, radius: radius * .18, orbitRadius: radius * 1.95, orbitSpeed: .0048, inclination: .07, startAngle: .7 });
          addPlanetMoon(subSystem, { name: "Deimos", modelUrl: EXTRA_ASSETS.deimosModel, radius: radius * .13, orbitRadius: radius * 2.85, orbitSpeed: .0026, inclination: .11, startAngle: 3.9 });
        }
      }

      if(body.id==="moon"){
        const actualPosition=worldPosition(body,false);
        const connector=new THREE.Line(new THREE.BufferGeometry().setFromPoints([actualPosition,mesh.position.clone()]),new THREE.LineDashedMaterial({color:0xdce3f5,transparent:true,opacity:.64,dashSize:.03,gapSize:.02}));
        connector.computeLineDistances(); worldGroup.add(connector); sceneDecorations.push(connector);
        moonConnector=connector;
      }
    }
    const jupiterMesh = meshById.get("jupiter");
    if (jupiterMesh && trojanBelt) trojanBelt.rotation.y = -Math.atan2(jupiterMesh.position.z, jupiterMesh.position.x);
    stoodAt=NaN;
    applyRenderStyle();
    if(moonEphemeris) applyMoonEphemeris();
    if(selectedId) setSelection(selectedId);
  }

  function updateWorldPositions(){
    for(const body of worldRecords){
      if(body.id==="sun")continue;
      const mesh=meshById.get(body.id);
      const pos=worldPosition(body);
      if(!pos)continue;
      if(!mesh){createWorlds();return;}
      mesh.position.copy(pos);
      if(body.id==="jupiter"&&trojanBelt){trojanBelt.rotation.y=-Math.atan2(pos.z,pos.x);}
      for(const dec of sceneDecorations) if(dec.userData?.followBody===body.id) dec.position.copy(pos);
      if(body.id==="moon"&&moonConnector){
        const actual=worldPosition(body,false);
        const attr=moonConnector.geometry.getAttribute("position");
        if(attr&&actual){
          attr.setXYZ(0,actual.x,actual.y,actual.z);
          attr.setXYZ(1,pos.x,pos.y,pos.z);
          attr.needsUpdate=true;
          moonConnector.computeLineDistances();
        }
      }
    }
  }

  function makeLabel(body,mesh){
    if(!mesh) return;
    const el=document.createElement("button");
    el.type="button"; el.tabIndex=-1; el.className=`world-label${body.id==="sun"?" sun-label":""}`; el.dataset.id=body.id;
    const name=body.id==="halley"?"Halley’s Comet":body.name;
    el.innerHTML=`<span class="label-dot" style="--world-color:#${new THREE.Color(body.color||PALETTE[body.id]||0xffd37c).getHexString()}"></span><span class="label-copy"><b>${name}</b><small>${body.kind}</small></span>`;
    bindLabelClick(el,event=>tapBody(event,body.id));
    labels.appendChild(el); labelById.set(body.id,el); mesh.userData.objectId=body.id;
  }

  function findPerimeterSlot(bx, by, width, height, keepR, occupied, rect, sideMargin, bottomMargin, { gaps = [7, 22, 42], allowCenter = false, prefer = null } = {}) {
    const minX = width * .5 + sideMargin, maxX = rect.width - width * .5 - sideMargin;
    const minY = height * .5 + 62, maxY = rect.height - height * .5 - bottomMargin;
    const inSafe = (cx, cy) => cx >= minX && cx <= maxX && cy >= minY && cy <= maxY;
    const collidesAny = (cx, cy) => {
      const box = { left: cx - width / 2 - 3, right: cx + width / 2 + 3, top: cy - height / 2 - 3, bottom: cy + height / 2 + 3 };
      return occupied.some(o => box.left < o.right && box.right > o.left && box.top < o.bottom && box.bottom > o.top) ? null : box;
    };
    if (allowCenter && inSafe(bx, by)) {
      const box = collidesAny(bx, by);
      if (box) return { cx: bx, cy: by, box, dir: "center" };
    }
    const diag = 0.72;
    for (const gap of gaps) {
      const r = keepR + gap;
      const dx = r + width * 0.5, dy = r + height * 0.5;
      const ddx = r * diag + width * 0.48, ddy = r * diag + height * 0.48;
      const dirs = [
        [dx, 0, "right"],
        [ddx, -ddy, "tr"],
        [ddx, ddy, "br"],
        [0, -dy, "top"],
        [0, dy, "bottom"],
        [-dx, 0, "left"],
        [-ddx, -ddy, "tl"],
        [-ddx, ddy, "bl"],
      ];
      // Studio declutter: keep the side a label used last frame when it is still free (no jumping).
      if (prefer) { const i = dirs.findIndex(d => d[2] === prefer); if (i > 0) dirs.unshift(dirs.splice(i, 1)[0]); }
      for (const [ox, oy, dir] of dirs) {
        const cx = bx + ox, cy = by + oy;
        if (!inSafe(cx, cy)) continue;
        const box = collidesAny(cx, cy);
        if (box) return { cx, cy, box, dir };
      }
    }
    return null;
  }

  function updateLabels(){
    const rect=renderer.domElement?.getBoundingClientRect();
    if(!rect)return [];
    // names keep clear of the panels
    const occupied=[...glass.rects];
    const PRIORITY=["sun","mercury","venus","earth","moon","mars","jupiter","saturn","uranus","neptune","pluto","ceres","vesta","halley"];
    const rankOf = id => {
      if(id===selectedId)return -1;
      const idx=PRIORITY.indexOf(id);
      return idx>=0?idx:99;
    };
    const focalPx = rect.height * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const entries=[...labelById.entries()].map(([id,label])=>{
      const mesh=meshById.get(id);
      if(!mesh)return null;
      if(id==="moon"&&!moonCallout){labelWrites.push(()=>label.classList.add("is-hidden"));return null;}
      const world=mesh.getWorldPosition(tmpVecA);
      const projected=world.clone().project(camera);
      const dist=Math.max(0.005,camera.position.distanceTo(world));
      const rAu=DISPLAY_RADII_AU[id]||0.03;
      const pxR=(rAu/dist)*focalPx;
      const mult=id==="saturn"?1.85:id==="sun"?1.28:1.06;
      const keepR=THREE.MathUtils.clamp(pxR*mult,id==="sun"?15:id==="jupiter"||id==="saturn"?11:9,Math.min(rect.height*0.36,155));
      const shieldR=Math.min(keepR,74);
      const bx=(projected.x*.5+.5)*rect.width,by=(-projected.y*.5+.5)*rect.height;
      const inDepth=projected.z>-1&&projected.z<1;
      if(inDepth&&bx>-shieldR&&bx<rect.width+shieldR&&by>-shieldR&&by<rect.height+shieldR){
        occupied.push({left:bx-shieldR,right:bx+shieldR,top:by-shieldR,bottom:by+shieldR});
      }
      return {id,label,projected,bx,by,keepR,inDepth};
    }).filter(Boolean).sort((a,b)=>rankOf(a.id)-rankOf(b.id));
    const sideMargin = 10;
    const bottomMargin = 10;
    for(const {id,label,bx,by,keepR,inDepth} of entries){
      const isHovered=!cameraFlight&&(label.matches(":hover")||activePointerLabel===label);
      if(isHovered){
        const r=label.getBoundingClientRect();
        occupied.push({left:r.left-rect.left-2,right:r.right-rect.left+2,top:r.top-rect.top-2,bottom:r.bottom-rect.top+2});
        labelWrites.push(()=>label.classList.toggle("is-selected",id===selectedId));
        continue;
      }
      const width=label.offsetWidth||96,height=label.offsetHeight||24;
      let slot=null;
      if(inDepth){
        slot=findPerimeterSlot(bx,by,width,height,keepR,occupied,rect,sideMargin,bottomMargin,{gaps:[7,22,42,68],prefer:label.dataset.placement||null});
        if(!slot&&keepR>72){
          // Closeup view: anchor smoothly near the outer limb inside viewport bounds without covering planet center
          const limbX=THREE.MathUtils.clamp(bx+keepR*0.64+width*0.5,width*0.5+sideMargin,rect.width-width*0.5-sideMargin);
          const limbY=THREE.MathUtils.clamp(by-keepR*0.54,height*0.5+62,rect.height-height*0.5-bottomMargin);
          const box={left:limbX-width/2-3,right:limbX+width/2+3,top:limbY-height/2-3,bottom:limbY+height/2+3};
          if(!occupied.some(o=>box.left<o.right&&box.right>o.left&&box.top<o.bottom&&box.bottom>o.top)){
            slot={cx:limbX,cy:limbY,box,dir:"tr"};
          }
        }
      }
      if(slot){
        occupied.push(slot.box);
        const sl=slot;labelWrites.push(()=>{label.dataset.placement=sl.dir;
        label.style.transform=`translate3d(${Math.round(sl.cx)}px,${Math.round(sl.cy)}px,0) translate(-50%,-50%)`;
        label.classList.remove("is-hidden");});
      }else{
        labelWrites.push(()=>label.classList.add("is-hidden"));
      }
      labelWrites.push(()=>label.classList.toggle("is-selected",id===selectedId));
    }
    return occupied;
  }

  // A globe hides the names of what lies behind it
  const globeRay=new THREE.Ray(),globeBall=new THREE.Sphere(),globeHit=new THREE.Vector3();
  function globesInView(){
    const list=[];
    const add=(mesh,r)=>{
      const c=mesh.getWorldPosition(new THREE.Vector3()),d=camera.position.distanceTo(c);
      if(r&&d>r&&r/d>.03)list.push({c,r});
    };
    if(atlasMode==="solar")for(const [id,mesh] of meshById)add(mesh,DISPLAY_RADII_AU[id]);
    else if(atlasMode==="satellites"&&earthGroup?.visible)add(earthGroup,EARTH_VIEW_RADIUS);
    return list;
  }
  function behindGlobe(world,list){
    const far=globeRay.origin.copy(camera.position).distanceTo(world);
    globeRay.direction.copy(world).sub(camera.position).normalize();
    return list.some(g=>{globeBall.set(g.c,g.r*.985);return globeRay.intersectSphere(globeBall,globeHit)&&globeHit.distanceTo(camera.position)<far;});
  }

  function updateExtraLabels(occupied=[]){
    const rect=renderer.domElement?.getBoundingClientRect();
    if(!rect)return;
    const globes=globesInView();
    const sideMargin = 10;
    const bottomMargin = 10;
    const entries=[...extraLabels.values()].sort((a,b)=>a.priority-b.priority);
    let shownConstStars=0,shownDense=0;
    const starCenters=[];
    // Studio declutter: dense catalogue/satellite labels get a screen-area budget.
    const denseBudget=labelDensity==="all"?Infinity:Math.max(6,Math.round(rect.width*rect.height/(labelDensity==="minimal"?52000:20000)));
    for(const entry of entries){
      const {el,group}=entry;
      let allowed=Boolean(layerState.labels)&&(skyMap>.5||!/^(constellation|ecliptic)/.test(group));
      if(group==="universe")allowed=allowed&&atlasMode==="universe";
      else if(group==="focus")allowed=allowed&&atlasMode==="universe"&&focusGroup?.visible;
      else if(group.startsWith("satellite"))allowed=allowed&&atlasMode==="satellites"&&layerState.satellitePoints&&(camera.position.length()<70||group!=="satellite");
      else if(group==="constellation")allowed=allowed&&atlasMode!=="models"&&layerState.constellations&&layerState.constellationLabels;
      else if(group==="constellationStar"){
        allowed=allowed&&atlasMode!=="models"&&layerState.constellations&&layerState.constellationStars&&layerState.starfield;
        if(allowed&&constellationOptions.zodiacOnly&&activeConstAbbrs&&entry.constAbbr)allowed=activeConstAbbrs.has(entry.constAbbr);
      }
      else if(group==="ecliptic")allowed=allowed&&layerState.eclipticBand&&atlasMode!=="models";
      else if(group==="meteor")allowed=allowed&&layerState.meteor&&meteorGroup.visible;
      else if(group==="model")allowed=allowed&&atlasMode==="models";
      else if(group==="mission")allowed=allowed&&atlasMode==="solar";
      if(!allowed){hide(el);continue;}
      if(!cameraFlight&&(el.matches(":hover")||activePointerLabel===el)){
        const r=el.getBoundingClientRect();
        occupied.push({left:r.left-rect.left-2,right:r.right-rect.left+2,top:r.top-rect.top-2,bottom:r.bottom-rect.top+2});
        labelWrites.push(()=>el.classList.remove("is-hidden"));
        continue;
      }
      if(group==="constellationStar"&&shownConstStars>=26){hide(el);continue;}
      const dense=group==="universe"||group.startsWith("satellite")||group==="studio-moon";
      if(dense&&shownDense>=denseBudget&&entry.priority>1){hide(el);continue;}
      let world=entry.position.clone();
      if(entry.parent){entry.parent.updateWorldMatrix(true,false);world.applyMatrix4(entry.parent.matrixWorld);}
      if(globes.length&&(entry.parent===skyAnchor||/^(constellation|ecliptic|meteor|satellite)/.test(group))&&behindGlobe(world,globes)){hide(el);continue;}
      const projected=world.project(camera);
      if(projected.z<-1||projected.z>1){hide(el);continue;}
      const x=(projected.x*.5+.5)*rect.width,y=(-projected.y*.5+.5)*rect.height;
      if(x<-10||x>rect.width+10||y<-10||y>rect.height+10){hide(el);continue;}
      if(group==="constellationStar"&&starCenters.some(p=>((p.x-x)**2+(p.y-y)**2)<2304)){hide(el);continue;}
      const width=el.offsetWidth||100,height=el.offsetHeight||24;
      const keepR=entry.keepR??9;
      if(!entry.allowCenter){
        occupied.push({left:x-keepR,right:x+keepR,top:y-keepR,bottom:y+keepR});
      }
      const slot=findPerimeterSlot(x,y,width,height,keepR,occupied,rect,sideMargin,bottomMargin,{
        gaps:entry.allowCenter?[0]:[6,18],
        allowCenter:Boolean(entry.allowCenter),
        prefer:el.classList.contains("is-hidden")?null:el.dataset.placement||null,
      });
      if(!slot){hide(el);continue;}
      occupied.push(slot.box);
      labelWrites.push(()=>{el.dataset.placement=slot.dir;
      el.style.transform=`translate3d(${Math.round(slot.cx)}px,${Math.round(slot.cy)}px,0) translate(-50%,-50%)`;
      el.classList.remove("is-hidden");});
      if(group==="constellationStar"){shownConstStars++;starCenters.push({x,y});}
      if(dense)shownDense++;
    }
    for(const write of labelWrites)write();labelWrites.length=0;
  }

  // Rest: with nobody at the PC the picture changes slowly, and half the pictures are enough for that.
  function mayRest(time){
    const clock=window.__antarikshaClock;
    return time-glass.stirred>REST_AFTER&&!cameraFlight&&!glass.filming&&!renderHeld
      &&!(clock&&(clock.dragging||clock.playing&&Math.abs(clock.rate)>=60));
  }
  function moonMaps(time){
    if(time-farLooked<400)return;farLooked=time;
    const focal=renderer.domElement.clientHeight*.5/Math.tan(THREE.MathUtils.degToRad(camera.fov*.5));
    for(const m of farMoons){
      const across=2*focal*m.mesh.geometry.parameters.radius*m.mesh.getWorldScale(tmpVecB).x/Math.max(1e-9,camera.position.distanceTo(m.mesh.getWorldPosition(tmpVecA)));
      if(across>300&&!m.near&&atlasMode==="solar"){
        const map=m.near=new THREE.TextureLoader().load(m.url,()=>{if(m.near===map){m.mesh.material.map=map;}});
        map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=m.far.anisotropy;
      }else if(m.near&&(across<150||atlasMode!=="solar")){m.mesh.material.map=m.far;m.near.dispose();m.near=null;}
    }
  }
  function animate(){
    if(disposed) return;
    requestAnimationFrame(animate);
    const time=performance.now();
    glass.resting=mayRest(time);
    // a little under the wanted gap: a screen of 60, 75, 120 or 144 Hz then gives 30, 37, 30 and 36, never fewer than 25 (50 Hz)
    const gap=Math.max(glass.frameGap||0,glass.resting?1000/REST_FPS-7:0);
    if(gap&&time-lastDrawn<gap)return;   // Save battery draws fewer pictures a second
    const dt=Math.min(.1,(time-(lastDrawn||time))/1000),turns=dt*60;   // the speeds below are meant for 60 pictures a second
    lastDrawn=time;glass.pictures++;
    if(atlasMode==="models")turnModel(Math.min(.1,(time-(turnedAt||time))/1000));turnedAt=time;
    const labelHovered=Boolean(activePointerLabel||labels?.querySelector(".world-label:hover, .extra-label:hover"));
    if(controls)controls.autoRotate=atlasMode!=="models"&&running&&document.documentElement.dataset.reduceMotion!=="on"&&!manualMode&&!labelHovered&&!(time-freeAt<1500)&&!(freeCamera&&roamed);
    if(skyAnchor){
      skyAnchor.position.copy(camera.position);
      const frameQuat=atlasMode==="universe"?Q_J2000_TO_GALACTIC:atlasMode==="solar"?Q_J2000_TO_ECLIPTIC:Q_IDENTITY;
      skyAnchor.quaternion.copy(frameQuat);      // the stars stand still; Earth and the other worlds turn
    }
    keepMeteors();
    if(meteorGroup&&meteorGroup.visible&&meteorGroup.userData.meteors){
      const lines=meteorGroup.children.find(child=>child.isLineSegments);
      if(lines){
        const positions=lines.geometry.getAttribute("position"),array=positions.array;
        const R=90;
        meteorGroup.userData.meteors.forEach((meteor,index)=>{
          const frac=(meteor.phase+(time*0.001)*meteor.speed)%1;
          const headAng=0.025+frac*meteor.maxAngle;
          const tailAng=Math.max(0.012,headAng-meteor.trailAngle*(0.55+frac*0.75));
          const ch=Math.cos(headAng),sh=Math.sin(headAng);
          const ct=Math.cos(tailAng),st=Math.sin(tailAng);
          array[index*6]=(meteor.center.x*ct+meteor.outDir.x*st)*R;
          array[index*6+1]=(meteor.center.y*ct+meteor.outDir.y*st)*R;
          array[index*6+2]=(meteor.center.z*ct+meteor.outDir.z*st)*R;
          array[index*6+3]=(meteor.center.x*ch+meteor.outDir.x*sh)*R;
          array[index*6+4]=(meteor.center.y*ch+meteor.outDir.y*sh)*R;
          array[index*6+5]=(meteor.center.z*ch+meteor.outDir.z*sh)*R;
        });
        positions.needsUpdate=true;
      }
    }
    standWorlds();
    if(running){
      sun.rotation.y+=.0012*turns;
      for(const item of animatedSpinners) item.mesh.rotation.y += item.speed*turns;
      for(const moon of orbitingMoons) moon.pivot.rotation.y += moon.speed*turns;
      for(const exo of animatedExoPlanets)exo.move(turns);
      sunGlow.material.opacity=renderStyle==="solid"?0:.28+Math.sin(time*.00065)*.05;
      if(sunFlare) sunFlare.material.opacity=renderStyle==="solid"?0:.42+Math.cos(time*.00045)*.06;
    }
    if(atlasMode==="solar"){
      for(const mesh of worldMeshes){
        if(!mesh||mesh===sun)continue;
        for(const child of mesh.children){
          if(child.userData?.isHalo&&child.material){
            if(renderStyle==="solid"){child.visible=false;continue;}
            const d=camera.position.distanceTo(mesh.getWorldPosition(tmpVecA));
            const r=child.userData.baseRadius||0.04;
            const farFade=THREE.MathUtils.clamp((d/r-12)/35,0,1);
            child.visible=farFade>0.02;
            child.material.opacity=(renderStyle==="transparent"?.28:.18)*farFade;
          }
        }
      }
    }
    if(cameraFlight){
      const raw=Math.min(1,(time-cameraFlight.started)/cameraFlight.duration);
      const eased=raw<.5?4*raw*raw*raw:1-Math.pow(-2*raw+2,3)/2;
      if(cameraFlight.around)swing(cameraFlight,eased);
      else{
        camera.position.lerpVectors(cameraFlight.startPosition,cameraFlight.endPosition,eased);
        controls.target.lerpVectors(cameraFlight.startTarget,cameraFlight.endTarget,eased);
      }
      if(raw>=1)cameraFlight=null;
    }
    controls.dampingFactor=1-Math.pow(1-GLIDE,turns);      // the glide after a drag lasts as long with few pictures a second as with many
    if(braking){stopGlide(1-Math.pow(.7,turns));braking=!controls.autoRotate&&Math.abs(controls._sphericalDelta.theta)+Math.abs(controls._sphericalDelta.phi)+controls._panOffset.length()>1e-6;}
    controls.update(dt);
    if(atlasMode==="satellites"){                // the ground is where it ends: the camera never goes into the Earth
      tmpVecA.copy(camera.position).sub(earthGroup.position);
      const high=tmpVecA.length(),least=EARTH_VIEW_RADIUS*1.03;
      if(high<least&&high>0){tmpVecA.multiplyScalar(least/high-1);camera.position.add(tmpVecA);controls.target.add(tmpVecA);}
    }
    updateCameraClip();moonMaps(time);
    if(focusGroup?.visible){
      const distance=camera.position.distanceTo(focusGroup.position);
      const viewHeight=2*Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*distance;
      const ratio=focusGroup.userData.kind==="galaxy"?.56:focusGroup.userData.kind==="nebula"?.46:.34;
      focusSprite.scale.setScalar(viewHeight*ratio);
      focusRingSprite.scale.setScalar(viewHeight*ratio*(focusGroup.userData.kind==="galaxy"?1.15:1.42));
    }
    if(satelliteSelection?.visible){
      const distance=camera.position.distanceTo(satelliteSelection.getWorldPosition(new THREE.Vector3()));
      satelliteSelection.scale.setScalar(Math.max(.1,distance*.15));
    }
    for(const hook of studioFrameHooks){ try{ hook(time); }catch(err){ console.warn("[studio] frame hook", err); studioFrameHooks.delete(hook); } }
    if(renderHeld&&!firstFrame) return;
    fadeSky(skyMapHere(),skyPictureHere());
    const occupied=updateLabels();
    updateExtraLabels(occupied);
    paint();
    lens.draw();
    if(firstFrame){
      firstFrame=false;
      onReady?.();
    }
  }

  function resize(){
    if(!renderer||!camera) return;
    renderer.domElement.style.width="";
    renderer.domElement.style.height="";
    const width=Math.max(1,canvasHolder.clientWidth||document.documentElement.clientWidth||innerWidth);
    const height=Math.max(1,canvasHolder.clientHeight||document.documentElement.clientHeight||innerHeight);
    const pr = glass.pixelRatio(canvasHolder.clientWidth || innerWidth, canvasHolder.clientHeight || innerHeight);
    renderer.setPixelRatio(pr);
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    if(starPoints?.material?.uniforms?.uPixelRatio) starPoints.material.uniforms.uPixelRatio.value = pr;
    if(skyCatalogStars?.material?.uniforms?.uPixelRatio) skyCatalogStars.material.uniforms.uPixelRatio.value = pr;
    if(universeMesh?.material?.uniforms?.uPixelRatio) universeMesh.material.uniforms.uPixelRatio.value = pr;
    if(satelliteCloud?.material?.uniforms?.uPixelRatio) satelliteCloud.material.uniforms.uPixelRatio.value = pr;
  }

  function setObjects(objects){worldRecords=objects;if(worldGroup)createWorlds();}
  function setPositions(records){
    vectors=new Map(records.map(item=>[item.id,item]));
    if(!worldGroup||!worldRecords.length)return;
    if(meshById.size<=1){createWorlds();return;}
    // a camera that stands at a planet goes along with it when time runs
    let held=null;
    if(controls&&camera){
      const aim=cameraFlight?.endTarget||controls.target;
      for(const [id,mesh] of meshById)if(id!=="sun"&&mesh.position.distanceTo(aim)<(DISPLAY_RADII_AU[id]||.04)*.5){held={mesh,was:mesh.position.clone()};break;}
    }
    updateWorldPositions();
    if(held){
      const moved=held.mesh.position.clone().sub(held.was);
      if(moved.lengthSq()>0){
        camera.position.add(moved);controls.target.add(moved);
        if(cameraFlight)for(const point of [cameraFlight.startPosition,cameraFlight.endPosition,cameraFlight.startTarget,cameraFlight.endTarget])point.add(moved);
      }
    }
  }

  // Satellites between two answers of the server: each one runs on along its own ellipse, and the
  // Earth turns under it. The server's SGP4 positions replace these every so often (ui/glass/clock.js).
  const EARTH_GM=398600.4418,EARTH_SPIN=7.2921159e-5;
  let orbiters=null;
  function prepareOrbiters(){
    orbiters={records:satelliteRecords,data:new Float64Array(satelliteRecords.length*11)};
    const d=orbiters.data,rad=Math.PI/180;
    satelliteRecords.forEach((sat,i)=>{
      const la=sat.latitude*rad,lo=sat.longitude*rad,R=EARTH_RADIUS_KM+Math.max(0,sat.altitudeKm);
      const x=R*Math.cos(la)*Math.cos(lo),y=R*Math.cos(la)*Math.sin(lo),z=R*Math.sin(la),{vx=0,vy=0,vz=0}=sat;
      const v2=vx*vx+vy*vy+vz*vz,rv=x*vx+y*vy+z*vz,a=1/(2/R-v2/EARTH_GM);
      const hx=y*vz-z*vy,hy=z*vx-x*vz,hz=x*vy-y*vx,h=Math.hypot(hx,hy,hz);
      let ex=(vy*hz-vz*hy)/EARTH_GM-x/R,ey=(vz*hx-vx*hz)/EARTH_GM-y/R,ez=(vx*hy-vy*hx)/EARTH_GM-z/R;
      const e=Math.hypot(ex,ey,ez),o=i*11;
      if(!(a>0)||!(h>0)||e>=.99){d[o+9]=0;d[o]=x;d[o+1]=y;d[o+2]=z;d[o+6]=1;return;}
      if(e<1e-6){ex=x/R;ey=y/R;ez=z/R;}else{ex/=e;ey/=e;ez/=e;}
      const b=a*Math.sqrt(1-e*e),E=Math.atan2(rv/Math.sqrt(EARTH_GM*a),1-R/a);
      d[o]=ex*a;d[o+1]=ey*a;d[o+2]=ez*a;
      d[o+3]=(hy*ez-hz*ey)/h*b;d[o+4]=(hz*ex-hx*ez)/h*b;d[o+5]=(hx*ey-hy*ex)/h*b;
      d[o+6]=e;d[o+7]=E-e*Math.sin(E);d[o+8]=e<1e-6?0:1;d[o+9]=Math.sqrt(EARTH_GM/(a*a*a));d[o+10]=1;
    });
  }
  /** After "Go there" the camera stays with the satellite as it runs, until the user moves away or lets go of it. */
  function rideAlong(place){
    if(ridden!==selectedPoint.id||released||atlasMode!=="satellites"||(rodeTo&&!cameraFlight&&controls.target.distanceTo(rodeTo)>.25)){ridden=null;return;}
    if(rodeTo){
      const by=tmpVecC.copy(place).sub(rodeTo);
      for(const point of cameraFlight?[cameraFlight.startPosition,cameraFlight.endPosition,cameraFlight.startTarget,cameraFlight.endTarget]:[])point.add(by);
      camera.position.add(by);controls.target.add(by);
    }
    rodeTo=(rodeTo||new THREE.Vector3()).copy(place);
  }
  /** What else in the picture hangs on the places of the satellites: when it changes they are set again at once. */
  const satelliteShows=()=>[selectedPoint?.id,satelliteSelection?.visible,spacecraftGroup.children.length,spacecraftGroup.visible,satelliteFleetMesh?.uuid,fleetOf.length,featuredSatelliteLabels.length,featuredSatelliteLabels[0]?.key].join();
  function advanceSatellites(seconds){
    const attr=satelliteCloud?.geometry?.getAttribute("position");
    if(!attr||attr.count!==satelliteRecords.length)return;
    // A tenth of a second is 0.8 km: nothing to see from afar. Close up, or riding along, every picture counts.
    const near=ridden||camera.position.length()<EARTH_VIEW_RADIUS*2;
    if(orbiters?.records===satelliteRecords&&orbiters.placed===attr&&orbiters.shows===satelliteShows()&&(seconds===orbiters.seconds||!near&&Math.abs(seconds-orbiters.seconds)<.1))return;
    if(orbiters?.records!==satelliteRecords)prepareOrbiters();
    orbiters.placed=attr;orbiters.seconds=seconds;orbiters.shows=satelliteShows();
    const d=orbiters.data,out=attr.array,k=EARTH_VIEW_RADIUS/EARTH_RADIUS_KM,ct=Math.cos(EARTH_SPIN*seconds),st=Math.sin(EARTH_SPIN*seconds);
    for(let i=0,o=0,p=0;p<out.length;i++,o+=11,p+=3){
      const e=d[o+6];
      let x,y,z;
      if(d[o+9]===0){x=d[o];y=d[o+1];z=d[o+2];}
      else{
        const M=d[o+7]+d[o+9]*seconds;
        let E=M+e*Math.sin(M);
        for(let n=e>.1?5:1;n--;)E-=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));
        const c=Math.cos(E)-e,s=Math.sin(E);
        x=d[o]*c+d[o+3]*s;y=d[o+1]*c+d[o+4]*s;z=d[o+2]*c+d[o+5]*s;
      }
      out[p]=(x*ct+y*st)*k;out[p+1]=z*k;out[p+2]=(x*st-y*ct)*k;
    }
    attr.needsUpdate=true;
    const inFull=[];
    for(const wrapper of spacecraftGroup.children){
      const u=wrapper.userData;
      if(u.records!==satelliteRecords){u.records=satelliteRecords;u.at=satelliteRecords.findIndex(item=>u.match?.test(item.name));}
      if(u.at>=0)wrapper.position.fromArray(out,u.at*3);
      if(spacecraftGroup.visible)inFull.push(wrapper.position);
    }
    if(orbiters.named!==featuredSatelliteLabels){
      orbiters.named=featuredSatelliteLabels;
      orbiters.names=featuredSatelliteLabels.map(label=>[label.key,satelliteRecords.indexOf(label.record)]).filter(([,at])=>at>=0);
    }
    for(const [key,at] of orbiters.names)extraLabels.get(key)?.position.fromArray(out,at*3);
    if(satelliteFleetMesh&&fleetOf.length){
      for(let n=0;n<fleetOf.length;n++){
        const p=fleetOf[n]*3;
        satelliteFleetMesh.getMatrixAt(n,tmpMat4);
        tmpMat4.setPosition(out[p],out[p+1],out[p+2]);
        if(inFull.some(at=>Math.abs(at.x-out[p])+Math.abs(at.y-out[p+1])+Math.abs(at.z-out[p+2])<.03))tmpMat4.scale(tmpVecB.setScalar(0));
        satelliteFleetMesh.setMatrixAt(n,tmpMat4);
      }
      satelliteFleetMesh.instanceMatrix.needsUpdate=true;
    }
    if(satelliteSelection?.visible&&selectedPoint?.id){
      if(orbiters.picked!==selectedPoint.id){orbiters.picked=selectedPoint.id;orbiters.at=satelliteRecords.findIndex(item=>item.id===selectedPoint.id);}
      const p=orbiters.at*3;
      if(p>=0){
        satelliteSelection.position.set(out[p],out[p+1],out[p+2]);
        rideAlong(earthGroup.localToWorld(tmpVecB.copy(satelliteSelection.position)));
        extraLabels.get("satellite:selected")?.position.copy(satelliteSelection.position);
        for(const part of selectedSatGroup?.children||[])if(part.userData.along)part.quaternion.setFromUnitVectors(part.userData.along,tmpVecA.copy(satelliteSelection.position).normalize());
      }
    }
  }
  function focus(id){
    cameraFlight=null;
    const mesh=meshById.get(id); if(!mesh||!controls||!camera) return;
    endLook();
    const target=mesh.getWorldPosition(new THREE.Vector3());
    const radius=DISPLAY_RADII_AU[id]||.04;
    const direction=camera.position.clone().sub(controls.target);
    if(direction.lengthSq()<1e-9)direction.set(0,.25,1);
    direction.normalize();
    const fill=id==="sun"?.46:id==="saturn"?.38:.54;
    const distance=radius/(Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*fill);
    controls.minDistance=Math.max(.0005,radius*.06);
    controls.maxDistance=Math.max(1400,radius*260);
    flyFreely(distance);
    cameraFlight={
      started:performance.now(),duration:850,
      startPosition:camera.position.clone(),
      endPosition:target.clone().add(direction.multiplyScalar(distance)),
      startTarget:controls.target.clone(),
      endTarget:target.clone()
    };
  }
  function setSelection(id){
    clearSelectMark();
    if(selectedId&&selectedId!==id){
      const oldBody=worldRecords.find(item=>item.id===selectedId);
      const oldMesh=meshById.get(selectedId);
      if(oldBody&&DETAIL_PLANET_MAPS[oldBody.id]&&oldMesh?.material)applyPlanetMap(oldMesh,oldBody.id,highDetailEnabled&&oldBody.id==="mars");
    }
    selectedId=id;
    for(const [key,mesh] of meshById){
      if(mesh?.material?.emissive){mesh.material.emissive.set(key===id?0x241c45:0x000000);mesh.material.emissiveIntensity=key===id?.65:0;}
    }
    const body=worldRecords.find(item=>item.id===id);
    if(body&&DETAIL_PLANET_MAPS[id]&&highDetailEnabled){
      const mesh=meshById.get(id);
      if(mesh?.material)applyPlanetMap(mesh,id,true);
    }
    updateLabels();
  }
  function applyPlanetMap(mesh,id,detail){
    const body=worldRecords.find(item=>item.id===id);
    if(!body)return;
    const texture=detail&&DETAIL_PLANET_MAPS[id]?imageTexture(id,true):planetTexture(body);
    if(mesh.material.map===texture)return;
    const previous=mesh.material.map;
    if(previous&&!localTexturesHas(previous))previous.dispose();
    mesh.material.map=texture;mesh.material.needsUpdate=true;
  }
  function applyRenderStyle() {
    const isRef = renderStyle === "reference";
    const isSolid = renderStyle === "solid";
    const isTrans = renderStyle === "transparent";
    const effOpacity = isTrans ? THREE.MathUtils.clamp(modelOpacity, 0.16, 0.99) : 1.0;
    const showAtmo = isRef || (isTrans && effOpacity >= 0.8);

    if (sunCorona) sunCorona.visible = showAtmo;
    if (sunFlare) sunFlare.visible = !isSolid;
    if (sunGlow) sunGlow.visible = !isSolid;
    if (sun?.material) {
      sun.material.transparent = isTrans && effOpacity < 0.999;
      sun.material.opacity = effOpacity;
      sun.material.depthWrite = !isTrans || effOpacity >= 0.88;
      sun.material.needsUpdate = true;
    }

    if (starPoints?.material?.uniforms?.uOpacity) {
      starPoints.material.uniforms.uOpacity.value = isTrans ? Math.max(0.45, 0.95 * effOpacity) : 0.95;
    }
    if (universeMesh?.material?.uniforms?.uOpacity) {
      const baseOp = universeMesh.material.userData?.baseOpacity ?? 0.96;
      universeMesh.material.uniforms.uOpacity.value = baseOp * effOpacity;
    }
    for (const inst of galaxyInstancedMeshes) {
      if (inst?.material) {
        const baseOp = inst.material.userData?.baseOpacity ?? 0.94;
        inst.material.opacity = baseOp * effOpacity;
        inst.material.needsUpdate = true;
      }
    }
    universeGroup?.traverse(obj => {
      if (obj === universeMesh || !obj.material || galaxyInstancedMeshes.includes(obj)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat?.userData?.baseOpacity !== undefined) {
          mat.opacity = mat.userData.baseOpacity * effOpacity;
          mat.needsUpdate = true;
        }
      }
    });

    // Skip spacecraftGroup so real OpenSpace spacecraft models in Satellites mode stay 100% opaque (no opacity)
    for (const root of [worldGroup, earthGroup, modelStageGroup, focus3DRoot]) {
      if (!root) continue;
      root.traverse(obj => {
        if (obj === sun || obj.userData?.forceOpaque) return;
        if (obj.parent && obj.parent === spacecraftGroup) return;
        let ancestor = obj.parent;
        let inSpacecraft = false;
        while (ancestor) { if (ancestor === spacecraftGroup) { inSpacecraft = true; break; } ancestor = ancestor.parent; }
        if (inSpacecraft) return;
        if (obj.userData?.isGlassShell) {
          obj.visible = isTrans;
          if (obj.material?.uniforms?.uOpacity) obj.material.uniforms.uOpacity.value = 0.14 + (1.0 - effOpacity * 0.65) * 0.35;
          return;
        }
        if (obj.userData?.isAtmosphere) {
          obj.visible = showAtmo;
          return;
        }
        if (obj.userData?.isCloudLayer) {
          obj.visible = layerState.clouds && showAtmo;
          return;
        }
        if (obj.userData?.isHalo) {
          obj.visible = !isSolid;
          return;
        }
        if (!obj.isMesh || obj.userData?.modelStageBase) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          if (obj.userData?.isRing) {
            mat.transparent = true;
            mat.opacity = (obj.userData?.baseOpacity ?? (mat.map ? 0.94 : 0.34)) * effOpacity;
            mat.depthWrite = false;
            mat.needsUpdate = true;
            continue;
          }
          if (mat.uniforms?.uOpacity) {
            mat.uniforms.uOpacity.value = effOpacity;
            if (mat.uniforms.uShowAtmosphere) mat.uniforms.uShowAtmosphere.value = showAtmo ? 1.0 : 0.0;
          }
          mat.transparent = isTrans && effOpacity < 0.999;
          mat.opacity = effOpacity;
          mat.depthWrite = !isTrans || effOpacity >= 0.88;
          mat.needsUpdate = true;
        }
      });
    }
    applyLayerVisibility();
  }

  function setRenderStyle(style = "transparent", opacity = 0.95) {
    renderStyle = ["transparent", "solid", "reference"].includes(style) ? style : "transparent";
    if (Number.isFinite(Number(opacity))) modelOpacity = THREE.MathUtils.clamp(Number(opacity), 0.16, 1.0);
    applyRenderStyle();
  }

  function setHighDetail(enabled){
    highDetailEnabled=Boolean(enabled);
    loadSkyTexture(skyStyle);
    const body=worldRecords.find(item=>item.id===selectedId);
    const mesh=meshById.get(selectedId);
    if(body&&mesh?.material)applyPlanetMap(mesh,body.id,highDetailEnabled&&Boolean(DETAIL_PLANET_MAPS[body.id]));
    const marsMesh=meshById.get("mars");
    if(marsMesh?.material)applyPlanetMap(marsMesh,"mars",highDetailEnabled);
  }
  function setMotion(enabled){running=Boolean(enabled);if(controls)controls.autoRotate=running&&!manualMode;}
  function setManualMode(enabled){manualMode=Boolean(enabled);if(controls)controls.autoRotate=running&&!manualMode;return manualMode;}
  function reset(){
    cameraFlight=null;
    if(!controls||!camera)return;
    setFreeCamera(false);
    if(focusGroup)focusGroup.visible=false;
    if(satelliteSelection)satelliteSelection.visible=false;
    clearSelectedSatGroup();
    controls.target.set(0,0,0);
    if(atlasMode==="universe"){
      const distance=Math.max(12,currentUniverseMaxRadius*2.55);
      camera.position.set(0,distance*.28,distance);
      controls.minDistance=Math.max(.0005,currentUniverseMaxRadius*.0002);
      controls.maxDistance=Math.max(1000000,currentUniverseMaxRadius*10);
    }else if(atlasMode==="satellites"){
      camera.position.copy(overHome());
      controls.minDistance=.06;controls.maxDistance=EARTH_REACH;
    }else if(atlasMode==="models"){
      camera.position.set(0,1.4,7.6);
      controls.minDistance=.05;controls.maxDistance=400;
    }else{
      camera.position.set(0,40,88);
      controls.minDistance=.002;controls.maxDistance=1400;
    }
    controls.update();
    updateCameraClip();
  }
  function zoomBy(factor){
    cameraFlight=null;if(!controls||!camera)return;
    endLook();
    const offset=camera.position.clone().sub(controls.target);
    const distance=THREE.MathUtils.clamp(offset.length()*factor,controls.minDistance,controls.maxDistance);
    camera.position.copy(controls.target.clone().add(offset.normalize().multiplyScalar(distance)));
    controls.update();updateCameraClip();
  }
  function zoomIn(){zoomBy(.78);}
  function zoomOut(){zoomBy(1.28);}
  function travelTo(mode){
    if(!controls||!camera)return;
    setFreeCamera(false);
    const distance=Math.max(12,currentUniverseMaxRadius*2.55);
    const destinations={solar:new THREE.Vector3(0,40,88),universe:new THREE.Vector3(0,distance*.28,distance),satellites:overHome(),models:new THREE.Vector3(0,1.4,7.6)};
    cameraFlight={started:performance.now(),duration:1800,startPosition:camera.position.clone(),endPosition:destinations[mode]||destinations.solar,startTarget:controls.target.clone(),endTarget:new THREE.Vector3(0,0,0)};
  }
  function dispose(){
    disposed=true;
    resizeObserver?.disconnect();
    window.removeEventListener("resize",resize);
    windowListeners.abort();
    controls?.dispose();
    renderer?.dispose();
    if(skyDome){skyDome.geometry?.dispose();skyDome.material?.dispose();}
    for(const texture of localTextures.values())texture.dispose();
    for(const texture of skyTextures.values())texture.dispose();
    for(const texture of catalogSprites.values())texture.dispose();
  }

  // ── Studio hooks (claude edition) ──────────────────────────────────────
  // Capture renders one fresh
  // frame and reads it back in the same task (no preserveDrawingBuffer cost).
  /** scale: size of the drawn picture against the screen's own pixels, 0.6 … 1.5 */
  function setPictureScale(scale){
    if(glass.scale===scale)return;
    glass.scale=scale;
    resize();
  }
  function setExposure(value){
    if(!renderer) return;
    const v=Number(value);
    if(Number.isFinite(v)){ exposure=v; applyExposure(); }
  }
  function capture(type="image/png",quality=0.95,scale=1){
    if(!renderer||!scene||!camera) return null;
    const s=Math.max(1,Math.min(4,Number(scale)||1));
    if(s===1){paint();return renderer.domElement.toDataURL(type,quality);}
    // Hi-res: temporarily raise the drawing-buffer resolution, render once, read back, restore.
    const prevPR=renderer.getPixelRatio();
    const maxTex=renderer.capabilities.maxTextureSize||8192;
    const w=canvasHolder.clientWidth||innerWidth,h=canvasHolder.clientHeight||innerHeight;
    const pr=Math.min(prevPR*s,maxTex/Math.max(w,h));
    try{
      renderer.setPixelRatio(pr);renderer.setSize(w,h,false);
      paint();
      return renderer.domElement.toDataURL(type,quality);
    }finally{
      renderer.setPixelRatio(prevPR);renderer.setSize(w,h,false);
    }
  }

  // Studio extension surface: lets add-on modules (wow.js, explorer.js) build on the live scene
  // without forking its internals.
  function studio(){
    return {
      THREE, scene, camera, renderer, controls, worldGroup, universeGroup, skyAnchor,
      get atlasMode(){ return atlasMode; },
      get universeCatalog(){ return currentUniverseCatalog; },
      get selectedId(){ return selectedId; },
      meshFor:id=>meshById.get(id)||null,
      /** The Earth with its satellites: the group that turns with the ground, its radius, and the way to the Sun. */
      get earthGroup(){ return earthGroup; }, earthRadius:EARTH_VIEW_RADIUS, earthSun,
      /** Where the satellites are at this moment, on the turning Earth: x, y, z of each one, in the order of the list. */
      satellitePlaces:()=>({records:satelliteRecords,at:satelliteCloud?.geometry?.getAttribute("position")?.array||null}),
      vectorFor:id=>vectors.get(id)||null,
      addFrameHook:fn=>{ studioFrameHooks.add(fn); return ()=>studioFrameHooks.delete(fn); },
      flyTo(position,target,duration=1600){
        setFreeCamera(false);
        cameraFlight={started:performance.now(),duration,startPosition:camera.position.clone(),endPosition:position.clone(),startTarget:controls.target.clone(),endTarget:target.clone()};
      },
      get flying(){ return Boolean(cameraFlight); },
      setLimits(min,max){ controls.minDistance=min; controls.maxDistance=max; camera.far=Math.max(camera.far,max*3.4); camera.updateProjectionMatrix(); },
      setAutoRotate(on){ running=Boolean(on); },
      setLabelDensity(mode){ labelDensity=["all","balanced","minimal"].includes(mode)?mode:"balanced"; },
      setExtraLabels,
      /** The Moon beside Earth, and its name, can step back while a mission draws its own Moon. */
      setMoonCallout(on){
        moonCallout=Boolean(on)||selectedId==="moon";
        const mesh=meshById.get("moon");
        if(mesh)mesh.visible=moonCallout;
        if(moonConnector)moonConnector.visible=moonCallout;
      },
      holdRender(on){ renderHeld=Boolean(on); },
      drawSky, loadCraft,
      get exposure(){ return renderer.toneMappingExposure; },
    };
  }

  return { studio,setFaintStars,realSize:id=>meshById.has(id)?DISPLAY_RADII_AU[id]:null,get meteorsHidden(){return Boolean(layerState.meteor)&&!meteorsHere();},get skyMapHidden(){return skyMapHere()<.5;},get satelliteShade(){return satelliteShade.uShade.value>0;},setSatelliteShade:on=>{satelliteShade.uShade.value=on?1:0;},setModelPlace,setModelTurn:on=>{modelTurn=Boolean(on);return modelTurn;},get modelPlace(){return modelPlace;},get modelTurn(){return modelTurn;},setSpaceTint,setPictureScale,setExposure,capture,setMoonEphemeris,moonEphemerisStatus,setObjects,setPositions,focus,setSelection,setMotion,setManualMode,setLayer,setHighDetail,setRenderStyle,setCatalogStyle,setSkyBackground,setSkyBrightness,setSkyMood,setConstellationLines,setConstellationOptions,setConstellationArtFocus,getConstellationArt,setMeteorShower,setSkyStars,skyDirectionForRaDec,focusSkyDirection,markSkyDirection,setFreeCamera,setOrbitTraces,setOrbitVisibility,setTrajectory,travelTo,reset,resize,zoomIn,zoomOut,setMode,setUniverse,setSatellites,advanceSatellites,setSatelliteOrbits,setSelectedSatelliteOrbit,setSpacecraftModels,setModelAsset,focusUniverseRecord,focusSatelliteRecord,dispose };
}
