import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";

const ORBIT_AU = { mercury:.39,venus:.72,earth:1,mars:1.52,ceres:2.77,jupiter:5.2,saturn:9.58,uranus:19.2,neptune:30.05,pluto:39.48 };
const PALETTE = { sun:0xffd37c,mercury:0xb7a79c,venus:0xf2bd7c,earth:0x65bfff,moon:0xd8deeb,mars:0xf17f68,jupiter:0xe2b184,saturn:0xe8d09e,uranus:0x89d9d8,neptune:0x718fe8,pluto:0xd9a38f,ceres:0xbcb3aa,halley:0x94e4c6 };
const AU_TO_SCENE = 1;
const EARTH_RADIUS_KM = 6371;
const SCALE = au => Math.max(0,au) * AU_TO_SCENE;
const DISPLAY_RADII_AU = { sun:.1,mercury:.02,venus:.03,earth:.03,moon:.008,mars:.025,jupiter:.11,saturn:.09,uranus:.06,neptune:.06,pluto:.015,ceres:.012,halley:.006 };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const OPENSPACE = "/data/openspace-0.22.1";
const PLANET_MAPS = {
  earth: `${OPENSPACE}/sync/http/earth_textures/2/earth_bluemarble.jpg`,
  mercury: `${OPENSPACE}/sync/http/userinterface_maps/1/mercury.jpg`,
  venus: `${OPENSPACE}/sync/http/venus_textures/2/venus.jpg`,
  moon: `${OPENSPACE}/sync/http/userinterface_maps/1/moon.jpg`,
  mars: `${OPENSPACE}/sync/http/userinterface_maps/1/mars.jpg`,
  jupiter: `${OPENSPACE}/sync/http/userinterface_maps/1/jupiter.jpg`,
  saturn: `${OPENSPACE}/sync/http/saturn_textures/4/saturn.jpg`,
  uranus: `${OPENSPACE}/sync/http/uranus_textures/1/uranus.jpg`,
  neptune: `${OPENSPACE}/sync/http/neptune_textures/1/neptune.jpg`,
  pluto: `${OPENSPACE}/sync/http/userinterface_maps/1/pluto.jpg`,
};
const DETAIL_PLANET_MAPS = {
  mars: `${OPENSPACE}/sync/http/mars_textures/3/mars.png`,
  jupiter: `${OPENSPACE}/sync/http/jupiter_textures/3/jupiter_juno_cassini.png`,
};

export function createSolarScene(host, { onSelect, onSelectPoint, onReady, onFailure, onModelError } = {}) {
  let renderer, scene, camera, controls, raycaster, pointer, resizeObserver;
  let worldGroup, starPoints, sun, sunGlow, sunGroup, asteroidBelt;
  let universeGroup, earthGroup, satelliteCloud, spacecraftGroup, modelStageGroup;
  let universeMesh, pointRecords = [], satelliteRecords = [], orbitLines = [], trajectoryLine;
  let atlasMode = "solar";
  let catalogStyle = "illustrated";
  let spacecraftEnabled = false;
  let modelLoadGeneration = 0;
  const spacecraftLoads = new Set();
  const localTextures = new Map();
  const catalogSprites = new Map();
  let worldRecords = [];
  let worldMeshes = [];
  let sceneDecorations = [];
  let vectors = new Map();
  let meshById = new Map();
  let labelById = new Map();
  let selectedId = null;
  let running = !reducedMotion.matches;
  let cameraFlight = null;
  let highDetailEnabled = false;
  let currentUniverseCatalog="stars";
  let currentUniverseMaxRadius=0;
  const layerState = { labels:true, orbits:true, trajectory:false, asteroidBelt:true, starfield:true, catalogPoints:true, referenceGrid:true, earth:true, clouds:true, satellitePoints:true, spacecraft:false, modelGrid:true };
  let disposed = false;
  let firstFrame = true;
  const labels = document.querySelector("#sceneLabels");
  const canvasHolder = host;
  const ray = new THREE.Raycaster();
  const clickOrigin = { x:0, y:0 };

  try {
    renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true, logarithmicDepthBuffer:true, powerPreference:"high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
    renderer.setSize(canvasHolder.clientWidth || innerWidth, canvasHolder.clientHeight || innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.className = "three-canvas";
    renderer.domElement.setAttribute("aria-label","3D Solar System scene. Drag to rotate, use the mouse wheel to zoom, and select a glowing object for its field notes.");
    canvasHolder.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    setSkyBackground("milkyway");
    camera = new THREE.PerspectiveCamera(43, (canvasHolder.clientWidth || innerWidth)/(canvasHolder.clientHeight || innerHeight), .05, 500);
    camera.position.set(0,48,104);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = .065;
    controls.enablePan = true;
    controls.minDistance = .45;
    controls.maxDistance = 1000000;
    controls.minPolarAngle = .12;
    controls.maxPolarAngle = Math.PI*.48;
    controls.autoRotate = running;
    controls.autoRotateSpeed = .12;
    controls.target.set(0,0,0);
    controls.update();

    scene.add(new THREE.AmbientLight(0xb7c4ff,.62));
    const key = new THREE.PointLight(0xffd38c,160,0,1.7);
    key.position.set(0,0,0);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8ca9ff,1.1);
    fill.position.set(-10,18,14);
    scene.add(fill);

    worldGroup = new THREE.Group();
    scene.add(worldGroup);
    starPoints = createStars();
    scene.add(starPoints);
    asteroidBelt = createBelt();
    asteroidBelt.userData.layer="asteroidBelt";
    worldGroup.add(asteroidBelt);
    createSun();
    createOrbitGuides();
    universeGroup = new THREE.Group();
    universeGroup.visible = false;
    scene.add(universeGroup);
    createEarthView();
    modelStageGroup = new THREE.Group();
    modelStageGroup.visible = false;
    scene.add(modelStageGroup);
    const stage = new THREE.Mesh(new THREE.CircleGeometry(3.7,96),new THREE.MeshBasicMaterial({color:0x11172b,transparent:true,opacity:.58,side:THREE.DoubleSide}));
    stage.rotation.x=-Math.PI/2;
    stage.position.y=-2.4;
    stage.userData.modelStageBase=true;
    stage.userData.layer="modelGrid";
    const stageGuide=createGrid(3.7);
    stageGuide.userData.modelStageBase=true;
    stageGuide.userData.layer="modelGrid";
    modelStageGroup.add(stage,stageGuide);

    raycaster = ray;
    pointer = new THREE.Vector2();
    renderer.domElement.addEventListener("pointerdown", event => { cameraFlight=null; clickOrigin.x=event.clientX; clickOrigin.y=event.clientY; });
    renderer.domElement.addEventListener("wheel",()=>{cameraFlight=null;},{passive:true});
    renderer.domElement.addEventListener("pointerup", event => {
      if (Math.hypot(event.clientX-clickOrigin.x,event.clientY-clickOrigin.y)>5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX-rect.left)/rect.width)*2-1;
      pointer.y = -((event.clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);
      const hit = atlasMode==="solar"?raycaster.intersectObjects(worldMeshes,false)[0]:null;
      if (hit) onSelect?.(hit.object.userData.objectId);
      else if(atlasMode==="universe"&&universeMesh){
        const pointHit=raycaster.intersectObject(universeMesh,false)[0];
        const pointIndex=pointHit?.instanceId??pointHit?.index;
        if(pointIndex!==undefined&&pointRecords[pointIndex]){focusUniversePoint(pointIndex);onSelectPoint?.(pointRecords[pointIndex]);}
      }else if(atlasMode==="satellites"){
        const satelliteHit=raycaster.intersectObject(satelliteCloud,false)[0];
        if(satelliteHit?.index!==undefined&&satelliteRecords[satelliteHit.index])onSelectPoint?.(satelliteRecords[satelliteHit.index]);
      }
    });
    renderer.domElement.addEventListener("pointermove", event => {
      if (!renderer.domElement) return;
      const rect=renderer.domElement.getBoundingClientRect();
      pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
      pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);
      const solarHit=atlasMode==="solar"&&raycaster.intersectObjects(worldMeshes,false).length;
      renderer.domElement.style.cursor=solarHit?"pointer":"grab";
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

  function createSun() {
    const group=new THREE.Group();
    const material=new THREE.MeshBasicMaterial({color:PALETTE.sun});
    sun=new THREE.Mesh(new THREE.SphereGeometry(DISPLAY_RADII_AU.sun,48,32),material);
    sun.userData.objectId="sun";
    const corona=new THREE.Mesh(new THREE.SphereGeometry(DISPLAY_RADII_AU.sun*1.24,36,24),new THREE.MeshBasicMaterial({color:0xffa14d,transparent:true,opacity:.12,side:THREE.BackSide}));
    group.add(corona,sun);
    sunGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture("#ffc766"),color:0xffc46c,transparent:true,opacity:.56,depthWrite:false,blending:THREE.AdditiveBlending}));
    sunGlow.scale.set(.34,.34,1);
    group.add(sunGlow);
    group.userData.objectId="sun";
    scene.add(group);
    sunGroup=group;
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
      line.userData.layer="orbits";
      orbitLines.push(line);worldGroup.add(line);
    }
  }

  function clearLines(lines){
    for(const line of lines){line.parent?.remove(line);line.geometry?.dispose();line.material?.dispose();}
    lines.length=0;
  }

  function setOrbitTraces(paths){
    clearLines(orbitLines);
    const colors={earth:0xbcb1ff,mercury:0xb9aaa1,venus:0xf2bd79,mars:0xf17f68,jupiter:0xe9b282,saturn:0xf2d59b,uranus:0x98e5df,neptune:0x759cff,pluto:0xd6a795,ceres:0xc4b7a8,halley:0x94e4c6};
    for(const path of paths||[]){
      if(!path.points||path.points.length<2)continue;
      const points=path.points.map(([x,y,z])=>new THREE.Vector3(x,z,-y));
      const material=new THREE.LineBasicMaterial({color:colors[path.id]||0x8b91af,transparent:true,opacity:path.id==="earth"?.62:.32,depthWrite:false,toneMapped:false});
      const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),material);
      line.userData.objectId=`orbit-${path.id}`;line.userData.layer="orbits";worldGroup.add(line);orbitLines.push(line);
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

  function setSkyBackground(style){
    const images={milkyway:`${OPENSPACE}/sync/http/digitaluniverse_multiwavelength_milkyway_textures/1/mwHalpha-f.png`,planck:`${OPENSPACE}/sync/http/digitaluniverse_backgroundradiation_textures/2/Planck_CMB_BB.png`};
    if(style==="stars"){scene.background=new THREE.Color(0x03040b);return;}
    const key=`sky:${style}`;let texture=localTextures.get(key);
    if(!texture&&images[style]){
      texture=new THREE.TextureLoader().load(images[style]);texture.colorSpace=THREE.SRGBColorSpace;texture.mapping=THREE.EquirectangularReflectionMapping;texture.needsUpdate=true;localTextures.set(key,texture);
    }
    if(texture){scene.background=texture;if(scene.backgroundRotation)scene.backgroundRotation.set(0,0,Math.PI);}
  }

  function createStars() {
    const count=2400;
    const points=new Float32Array(count*3);
    const colors=new Float32Array(count*3);
    for(let i=0;i<count;i++){
      const radius=THREE.MathUtils.randFloat(42,145);
      const theta=Math.random()*Math.PI*2;
      const v=Math.random()*2-1;
      const phi=Math.acos(v);
      points[i*3]=radius*Math.sin(phi)*Math.cos(theta);
      points[i*3+1]=radius*Math.cos(phi);
      points[i*3+2]=radius*Math.sin(phi)*Math.sin(theta);
      const tint=Math.random();
      const color=new THREE.Color(tint>.89?0xb4a5ff:tint>.66?0x9bcfff:0xf6f4ff);
      colors[i*3]=color.r; colors[i*3+1]=color.g; colors[i*3+2]=color.b;
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.BufferAttribute(points,3));
    geo.setAttribute("color",new THREE.BufferAttribute(colors,3));
    return new THREE.Points(geo,new THREE.PointsMaterial({size:.11,vertexColors:true,transparent:true,opacity:.78,sizeAttenuation:true,depthWrite:false}));
  }

  function createBelt() {
    const count=1450;
    const points=new Float32Array(count*3);
    const colors=new Float32Array(count*3);
    const base=new THREE.Color(0x9e92a6);
    for(let i=0;i<count;i++){
      const au=THREE.MathUtils.randFloat(2.15,3.35);
      const radius=SCALE(au);
      const angle=Math.random()*Math.PI*2;
      points[i*3]=Math.cos(angle)*radius;
      points[i*3+1]=THREE.MathUtils.randFloatSpread(.26);
      points[i*3+2]=Math.sin(angle)*radius;
      const tint=base.clone().multiplyScalar(THREE.MathUtils.randFloat(.48,1.12));
      colors[i*3]=tint.r; colors[i*3+1]=tint.g; colors[i*3+2]=tint.b;
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.BufferAttribute(points,3));
    geo.setAttribute("color",new THREE.BufferAttribute(colors,3));
    return new THREE.Points(geo,new THREE.PointsMaterial({size:.055,vertexColors:true,transparent:true,opacity:.67,sizeAttenuation:true,depthWrite:false}));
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
    const bands=["jupiter","saturn","uranus","neptune"].includes(body.id);
    if(bands){
      for(let y=8;y<256;y+=12+Math.random()*17){
        ctx.globalAlpha=.12+Math.random()*.17; ctx.fillStyle=Math.random()>.5?"#fff3dc":"#241a36";
        ctx.fillRect(0,y,512,3+Math.random()*9);
      }
      if(body.id==="jupiter"){
        ctx.globalAlpha=.52; ctx.fillStyle="#b95e45"; ctx.beginPath(); ctx.ellipse(350,145,43,15,-.18,0,Math.PI*2); ctx.fill();
        ctx.globalAlpha=.35; ctx.strokeStyle="#ffe4c3"; ctx.lineWidth=3; ctx.stroke();
      }
    }else{
      for(let index=0;index<110;index++){
        const x=Math.random()*512,y=Math.random()*256,r=1+Math.random()*8;
        ctx.globalAlpha=Math.random()*.14; ctx.fillStyle=index%2?"#fff":"#17111f";
        ctx.beginPath(); ctx.ellipse(x,y,r*1.5,r,Math.random()*Math.PI,0,Math.PI*2); ctx.fill();
      }
      if(body.id==="earth"){
        ctx.globalAlpha=.42; ctx.fillStyle="#58d4a1";
        for(const [x,y,rx,ry] of [[110,100,42,25],[205,157,24,38],[338,94,56,28],[408,182,28,19]]){ctx.beginPath();ctx.ellipse(x,y,rx,ry,.3,0,Math.PI*2);ctx.fill();}
      }
      if(body.id==="mars"){
        ctx.globalAlpha=.36; ctx.strokeStyle="#ffd28f"; ctx.lineWidth=7; ctx.beginPath(); ctx.moveTo(75,169); ctx.bezierCurveTo(173,108,264,201,410,120); ctx.stroke();
      }
    }
    ctx.globalAlpha=1;
    const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; texture.wrapS=THREE.RepeatWrapping; texture.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8); return texture;
  }

  function imageTexture(id,detail=false){
    const key=detail&&DETAIL_PLANET_MAPS[id]?`${id}:detail`:id;
    if(localTextures.has(key))return localTextures.get(key);
    const texture=new THREE.TextureLoader().load(detail&&DETAIL_PLANET_MAPS[id]?DETAIL_PLANET_MAPS[id]:PLANET_MAPS[id],loaded=>{
      loaded.colorSpace=THREE.SRGBColorSpace;
      loaded.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);
    });
    texture.colorSpace=THREE.SRGBColorSpace;
    localTextures.set(key,texture);
    return texture;
  }

  function localTexturesHas(texture){for(const value of localTextures.values())if(value===texture)return true;return false;}

  function createEarthView(){
    earthGroup=new THREE.Group();
    earthGroup.visible=false;
    scene.add(earthGroup);
    const earthMaterial=new THREE.MeshStandardMaterial({map:imageTexture("earth"),roughness:1,metalness:0});
    const globe=new THREE.Mesh(new THREE.SphereGeometry(2,72,48),earthMaterial);
    globe.userData.objectId="earth";
    globe.userData.layer="earth";
    earthGroup.add(globe);
    const cloudTexture=new THREE.TextureLoader().load(`${OPENSPACE}/sync/http/earth_textures/2/earth_clouds.jpg`);
    const clouds=new THREE.Mesh(new THREE.SphereGeometry(2.025,64,40),new THREE.MeshBasicMaterial({map:cloudTexture,transparent:true,opacity:.2,depthWrite:false}));
    clouds.userData.layer="clouds";
    earthGroup.add(clouds);
    satelliteCloud=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0xffffff,size:4,vertexColors:true,transparent:true,opacity:.95,sizeAttenuation:false,depthWrite:false}));
    satelliteCloud.userData.layer="satellitePoints";
    earthGroup.add(satelliteCloud);
    spacecraftGroup=new THREE.Group();
    spacecraftGroup.userData.layer="spacecraft";
    spacecraftGroup.visible=false;
    earthGroup.add(spacecraftGroup);
    const sunLight=new THREE.DirectionalLight(0xffe5c2,2.8);
    sunLight.position.set(-8,4,6);
    earthGroup.add(sunLight);
    earthGroup.add(new THREE.AmbientLight(0x7489b0,.48));
  }

  function setUniverse(points,append=false,catalogId="stars",catalogMaxRadius=0){
    currentUniverseCatalog=catalogId;
    currentUniverseMaxRadius=catalogMaxRadius;
    pointRecords=append?[...pointRecords,...points]:points;
    points=pointRecords;
    for(const child of universeGroup.children){child.geometry?.dispose();child.material?.dispose();}
    universeGroup.clear();
    const positions=new Float32Array(points.length*3);
    const colors=new Float32Array(points.length*3);
    let maxDistance=1;for(const p of points)maxDistance=Math.max(maxDistance,Math.hypot(p.x,p.y,p.z));
    const sceneExtent=Math.max(maxDistance,catalogMaxRadius||0,1);
    for(let index=0;index<points.length;index++){
      const p=points[index];positions[index*3]=p.x;positions[index*3+1]=p.z;positions[index*3+2]=-p.y;
      const color=colorIndex(p.colorIndex);
      colors[index*3]=color.r;colors[index*3+1]=color.g;colors[index*3+2]=color.b;
    }
    if(catalogId==="galaxies"&&catalogStyle==="illustrated"){
      const geometry=createGalaxyProxyGeometry();
      const material=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.96,side:THREE.DoubleSide,toneMapped:false,depthWrite:false});
      universeMesh=new THREE.InstancedMesh(geometry,material,points.length);
      const matrix=new THREE.Matrix4(),orientation=new THREE.Quaternion(),scaleVector=new THREE.Vector3(),position=new THREE.Vector3(),color=new THREE.Color();
      points.forEach((record,index)=>{
        const name=record.name||String(index);let seed=0;for(let c=0;c<name.length;c++)seed=(seed*31+name.charCodeAt(c))>>>0;
        const random=(seed%10000)/10000;
        position.set(positions[index*3],positions[index*3+1],positions[index*3+2]);
        orientation.setFromEuler(new THREE.Euler(random*.7,random*Math.PI*2,(1-random)*.65));
        const size=.62+random*1.12;scaleVector.set(size,size,size*.42);
        matrix.compose(position,orientation,scaleVector);universeMesh.setMatrixAt(index,matrix);
        color.copy(colorIndex(record.colorIndex));universeMesh.setColorAt(index,color);
      });
      universeMesh.instanceMatrix.needsUpdate=true;if(universeMesh.instanceColor)universeMesh.instanceColor.needsUpdate=true;
      universeMesh.computeBoundingSphere();
    }else{
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
      geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));
      universeMesh=new THREE.Points(geometry,makeCatalogMaterial(catalogId));
    }
    universeMesh.userData.layer="catalogPoints";
    universeMesh.userData.records=points;
    universeGroup.add(universeMesh);
    universeGroup.add(createGrid(sceneExtent));
    universeGroup.children[universeGroup.children.length-1].userData.layer="referenceGrid";
    applyLayerVisibility();
    if(camera&&controls){
      const distance=Math.max(12,sceneExtent*2.7);
      camera.far=Math.max(500,distance*2.5);camera.updateProjectionMatrix();
      controls.maxDistance=Math.max(1000000,distance*4);
      const destination=new THREE.Vector3(0,distance*.3,distance);
      if(cameraFlight&&atlasMode==="universe")cameraFlight.endPosition=destination;
      else if(atlasMode==="universe"){camera.position.copy(destination);controls.target.set(0,0,0);controls.update();}
    }
  }

  function colorIndex(value){
    const numeric=Number(value);
    const t=THREE.MathUtils.clamp(((Number.isFinite(numeric)?numeric:.65)+.4)/2.4,0,1);
    const stops=[[.12,.35,1],[.65,.78,1],[1,.94,.78],[1,.64,.34],[1,.28,.2]];
    const scaled=t*(stops.length-1),left=Math.floor(scaled),mix=scaled-left,a=stops[left],b=stops[Math.min(stops.length-1,left+1)];
    return new THREE.Color(a[0]+(b[0]-a[0])*mix,a[1]+(b[1]-a[1])*mix,a[2]+(b[2]-a[2])*mix);
  }

  // An illustrative, procedural spiral-galaxy proxy. It is a lightweight
  // mesh, not measured morphology for an individual catalog object.
  function createGalaxyProxyGeometry(){
    const vertices=[],colors=[],indices=[];
    const arms=3,segments=30;
    const pushVertex=(x,y,z,r,g,b)=>{vertices.push(x,y,z);colors.push(r,g,b);return vertices.length/3-1;};
    for(let arm=0;arm<arms;arm++){
      let previousInner=-1,previousOuter=-1;
      for(let step=0;step<=segments;step++){
        const t=step/segments;
        const radius=.08+t*.92;
        const angle=t*Math.PI*3.7+arm*Math.PI*2/arms;
        const width=.012+t*.105;
        const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius*.72;
        const fade=.34+.58*Math.sin(Math.PI*(.12+t*.76));
        const inner=pushVertex(x-Math.cos(angle)*width,y-Math.sin(angle)*width*.72,0,.48*fade,.62*fade,1*fade);
        const outer=pushVertex(x+Math.cos(angle)*width,y+Math.sin(angle)*width*.72,0,.8*fade,.72*fade,1*fade);
        if(previousInner>=0){indices.push(previousInner,previousOuter,inner,previousOuter,outer,inner);}
        previousInner=inner;previousOuter=outer;
      }
    }
    const center=pushVertex(0,0,.018,1,.94,.78),coreSegments=24,ring=[];
    for(let step=0;step<coreSegments;step++){
      const angle=step/coreSegments*Math.PI*2;
      ring.push(pushVertex(Math.cos(angle)*.2,Math.sin(angle)*.15,0,.94,.78,.58));
    }
    for(let step=0;step<coreSegments;step++)indices.push(center,ring[step],ring[(step+1)%coreSegments]);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    return geometry;
  }

  function catalogSprite(catalogId){
    const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
    const ctx=canvas.getContext("2d");const center=64;
    const kind=/galax|cluster/.test(catalogId)?"galaxy":/quasar|pulsar/.test(catalogId)?"beacon":/nebula|remnant/.test(catalogId)?"nebula":"star";
    if(kind==="galaxy"){
      const halo=ctx.createRadialGradient(center,center,2,center,center,62);halo.addColorStop(0,"#fff8");halo.addColorStop(.18,"#c9b8ffb0");halo.addColorStop(.55,"#7799ff4a");halo.addColorStop(1,"#466aff00");ctx.fillStyle=halo;ctx.fillRect(0,0,128,128);
      ctx.save();ctx.translate(center,center);ctx.rotate(-.28);
      for(let arm=0;arm<3;arm++){
        ctx.save();ctx.rotate(arm*Math.PI*2/3);ctx.beginPath();
        for(let i=0;i<=110;i++){const a=i*.067,r=2+i*.43,x=Math.cos(a)*r,y=Math.sin(a)*r*.42;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
        const gradient=ctx.createLinearGradient(-48,0,48,0);gradient.addColorStop(0,"#8f9fff00");gradient.addColorStop(.45,"#d9d1ffb0");gradient.addColorStop(1,"#8abaff08");ctx.strokeStyle=gradient;ctx.lineWidth=5;ctx.lineCap="round";ctx.stroke();ctx.restore();
      }
      const core=ctx.createRadialGradient(0,0,1,0,0,17);core.addColorStop(0,"#fff");core.addColorStop(.2,"#fff3d9");core.addColorStop(1,"#e5aaff00");ctx.fillStyle=core;ctx.beginPath();ctx.arc(0,0,17,0,Math.PI*2);ctx.fill();ctx.restore();
    }else if(kind==="beacon"){
      const glow=ctx.createRadialGradient(center,center,1,center,center,62);glow.addColorStop(0,"#fff");glow.addColorStop(.08,"#fff7d9");glow.addColorStop(.22,"#9deeffb5");glow.addColorStop(.58,"#789bff38");glow.addColorStop(1,"#6688ff00");ctx.fillStyle=glow;ctx.fillRect(0,0,128,128);
      ctx.save();ctx.translate(center,center);ctx.rotate(Math.PI/4);ctx.scale(1,.24);const flare=ctx.createLinearGradient(-62,0,62,0);flare.addColorStop(0,"#fff0");flare.addColorStop(.5,"#e7faffcc");flare.addColorStop(1,"#fff0");ctx.fillStyle=flare;ctx.fillRect(-62,-5,124,10);ctx.restore();
    }else if(kind==="nebula"){
      for(const [x,y,r,color] of [[48,57,39,"#bc8aff70"],[76,48,33,"#668bff66"],[65,76,38,"#ff8dc455"]]){const cloud=ctx.createRadialGradient(x,y,1,x,y,r);cloud.addColorStop(0,color);cloud.addColorStop(1,"#6caaff00");ctx.fillStyle=cloud;ctx.fillRect(x-r,y-r,r*2,r*2);}
    }else{
      const glow=ctx.createRadialGradient(center,center,1,center,center,60);glow.addColorStop(0,"#fff");glow.addColorStop(.08,"#fffbdc");glow.addColorStop(.18,"#d9e7ffcc");glow.addColorStop(.46,"#a8bdff3d");glow.addColorStop(1,"#a8bdff00");ctx.fillStyle=glow;ctx.fillRect(0,0,128,128);
    }
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;catalogSprites.set(kind,texture);return texture;
  }

  function makeCatalogMaterial(catalogId){
    const sizes={stars:.55,exoplanets:.58,galaxies:1.6,quasars:1.05,pulsars:.92,nebulae:1.8,"supernova-remnants":1.6};
    const material=new THREE.PointsMaterial({size:catalogStyle==="illustrated"?(sizes[catalogId]||.52):.11,alphaTest:catalogStyle==="illustrated"?.015:0,vertexColors:true,sizeAttenuation:true,transparent:true,opacity:.96,depthWrite:false,toneMapped:false});
    if(catalogStyle==="illustrated"){const kind=/galax|cluster/.test(catalogId)?"galaxy":/quasar|pulsar/.test(catalogId)?"beacon":/nebula|remnant/.test(catalogId)?"nebula":"star";if(!catalogSprites.has(kind))catalogSprite(catalogId);material.map=catalogSprites.get(kind);}
    return material;
  }

  function setCatalogStyle(style){
    catalogStyle=style==="simple"?"simple":"illustrated";
    if(!universeMesh||!pointRecords.length)return;
    setUniverse(pointRecords,false,currentUniverseCatalog,currentUniverseMaxRadius);
  }

  function focusUniversePoint(index){
    if(!universeMesh||!controls||!camera)return;
    cameraFlight=null;
    const target=new THREE.Vector3();
    if(universeMesh.isInstancedMesh){if(index>=universeMesh.count)return;const matrix=new THREE.Matrix4();universeMesh.getMatrixAt(index,matrix);target.setFromMatrixPosition(matrix);}
    else{const attribute=universeMesh.geometry.getAttribute("position");if(!attribute||index>=attribute.count)return;target.fromBufferAttribute(attribute,index);}
    const direction=camera.position.clone().sub(controls.target).normalize();
    const distance=Math.max(1.5,Math.min(22,currentUniverseMaxRadius*.02));
    controls.target.copy(target);camera.position.copy(target.clone().add(direction.multiplyScalar(distance)));controls.update();
  }

  function createGrid(radius){
    const points=[];
    for(let i=0;i<=180;i++){const a=i/180*Math.PI*2;points.push(new THREE.Vector3(Math.cos(a)*radius,0,Math.sin(a)*radius));}
    const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0x625d83,transparent:true,opacity:.25}));
    return guide;
  }

  function setSatellites(records){
    satelliteRecords=records;
    const positions=new Float32Array(records.length*3);
    const colors=new Float32Array(records.length*3);
    records.forEach((sat,index)=>{
      const lat=THREE.MathUtils.degToRad(sat.latitude),lon=THREE.MathUtils.degToRad(sat.longitude);
      const radius=2+Math.max(0,sat.altitudeKm)/EARTH_RADIUS_KM*2;
      positions[index*3]=radius*Math.cos(lat)*Math.cos(lon);
      positions[index*3+1]=radius*Math.sin(lat);
      positions[index*3+2]=-radius*Math.cos(lat)*Math.sin(lon);
      const starlink=sat.group.toLowerCase().includes("starlink");
      colors[index*3]=starlink?.3:.48;colors[index*3+1]=starlink?1:.9;colors[index*3+2]=starlink?.86:.75;
    });
    satelliteCloud.geometry.dispose();
    satelliteCloud.geometry=new THREE.BufferGeometry();
    satelliteCloud.geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    satelliteCloud.geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));
    satelliteCloud.material.needsUpdate=true;
    if(spacecraftEnabled)placeSpacecraft();
    camera.position.set(0,5.5,13);controls.target.set(0,0,0);controls.update();
  }

  function setSpacecraftModels(enabled){
    spacecraftEnabled=Boolean(enabled);
    layerState.spacecraft=spacecraftEnabled;
    spacecraftGroup.visible=spacecraftEnabled;
    if(spacecraftEnabled)placeSpacecraft();
  }

  function setModelAsset(asset){
    if(!asset?.url||!modelStageGroup)return;
    const generation=++modelLoadGeneration;
    clearModelStage();
    const loaderFor=asset.extension===".fbx"?"fbx":"gltf";
    const loaded=object=>{
      if(generation!==modelLoadGeneration){disposeModelObject(object);return;}
      object.updateMatrixWorld(true);
      const bounds=new THREE.Box3().setFromObject(object);
      const size=bounds.getSize(new THREE.Vector3());
      const center=bounds.getCenter(new THREE.Vector3());
      const extent=Math.max(size.x,size.y,size.z)||1;
      object.position.sub(center);
      object.scale.multiplyScalar(5.4/extent);
      object.traverse(part=>{
        if(!part.isMesh)return;
        const materials=Array.isArray(part.material)?part.material:[part.material];
        for(const material of materials){
          if(material.map)material.map.colorSpace=THREE.SRGBColorSpace;
          if("roughness" in material)material.roughness=Math.max(.42,material.roughness??.7);
          material.needsUpdate=true;
        }
      });
      object.userData.modelAsset=true;
      modelStageGroup.add(object);
      controls.target.set(0,0,0);
      camera.position.set(0,2.6,10);
      controls.minDistance=1.4;
      controls.maxDistance=38;
      controls.autoRotate=running;
      controls.update();
      document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode("MODEL READY · DRAG TO ORBIT · SCROLL TO ZOOM"));
    };
    const failed=error=>{
      if(generation!==modelLoadGeneration)return;
      document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode("MODEL LOAD FAILED · CHECK LOCAL FILE"));
      onModelError?.(error);
    };
    document.querySelector("#modelStageStatus")?.replaceChildren(document.createTextNode(`LOADING ${asset.name.toUpperCase()} · ${asset.format.toUpperCase()}`));
    if(loaderFor==="fbx"){
      const loader=new FBXLoader();
      loader.setResourcePath(asset.url.slice(0,asset.url.lastIndexOf("/")+1));
      loader.load(asset.url,loaded,undefined,failed);
    }else new GLTFLoader().load(asset.url,gltf=>loaded(gltf.scene),undefined,failed);
  }

  function disposeModelObject(object){
    object.traverse(part=>{
      part.geometry?.dispose();
      const materials=Array.isArray(part.material)?part.material:part.material?[part.material]:[];
      for(const material of materials){
        for(const value of Object.values(material))if(value?.isTexture)value.dispose();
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

  function placeSpacecraft(){
    const specs=[
      {id:"iss-model",match:/(ISS \(ZARYA\)|INTERNATIONAL SPACE STATION)/i,url:`${OPENSPACE}/sync/http/iss_model/3/ISS.fbx`,kind:"fbx"},
      {id:"tiangong-model",match:/TIANGONG/i,url:`${OPENSPACE}/sync/http/tiangong_model/1/tiangong.glb`,kind:"gltf"},
    ];
    for(const spec of specs){
      const sat=satelliteRecords.find(item=>spec.match.test(item.name));
      if(!sat)continue;
      if(spacecraftLoads.has(spec.id)){
        const existing=spacecraftGroup.children.find(item=>item.userData.satellite===spec.id);
        if(existing){const lat=THREE.MathUtils.degToRad(sat.latitude),lon=THREE.MathUtils.degToRad(sat.longitude),radius=2+Math.max(0,sat.altitudeKm)/EARTH_RADIUS_KM*2;existing.position.set(radius*Math.cos(lat)*Math.cos(lon),radius*Math.sin(lat),-radius*Math.cos(lat)*Math.sin(lon));}
        continue;
      }
      spacecraftLoads.add(spec.id);
      const loaded=object=>{
        object.updateMatrixWorld(true);
        const bounds=new THREE.Box3().setFromObject(object);
        const size=bounds.getSize(new THREE.Vector3());
        const center=bounds.getCenter(new THREE.Vector3());
        const extent=Math.max(size.x,size.y,size.z)||1;
        const wrapper=new THREE.Group();
        object.position.sub(center);
        object.scale.multiplyScalar(.24/extent);
        wrapper.add(object);
        const lat=THREE.MathUtils.degToRad(sat.latitude),lon=THREE.MathUtils.degToRad(sat.longitude);
        const radius=2+Math.max(0,sat.altitudeKm)/EARTH_RADIUS_KM*2;
        wrapper.position.set(radius*Math.cos(lat)*Math.cos(lon),radius*Math.sin(lat),-radius*Math.cos(lat)*Math.sin(lon));
        wrapper.lookAt(wrapper.position.clone().add(new THREE.Vector3(-Math.sin(lon),0,-Math.cos(lon))));
        wrapper.userData.satellite=spec.id;
        spacecraftGroup.add(wrapper);
      };
      if(spec.kind==="gltf")new GLTFLoader().load(spec.url,gltf=>loaded(gltf.scene),undefined,error=>{spacecraftLoads.delete(spec.id);onModelError?.(error);});
      else{const loader=new FBXLoader();loader.setResourcePath(`${OPENSPACE}/sync/http/iss_model/3/`);loader.load(spec.url,loaded,undefined,error=>{spacecraftLoads.delete(spec.id);onModelError?.(error);});}
    }
  }

  function setMode(mode,preserveCamera=false){
    atlasMode=mode;
    controls.minDistance=mode==="satellites"?2.4:mode==="universe"?1.5:.45;
    controls.maxDistance=mode==="satellites"?100:Math.max(1000000,currentUniverseMaxRadius*10);
    worldGroup.visible=mode==="solar";
    if(sunGroup)sunGroup.visible=mode==="solar";
    starPoints.visible=mode==="solar";
    universeGroup.visible=mode==="universe";
    earthGroup.visible=mode==="satellites";
    modelStageGroup.visible=mode==="models";
    if(mode==="models"&&!preserveCamera)reset();
    if(mode==="universe"&&!preserveCamera)reset();
    const labels=document.querySelector("#sceneLabels");
    labels.style.display=mode==="solar"?"":"none";
    if(mode==="solar"&&!preserveCamera)reset();
    else if(mode==="satellites"&&satelliteRecords.length)setSatellites(satelliteRecords);
    applyLayerVisibility();
  }

  function applyLayerVisibility(){
    if(!worldGroup)return;
    worldGroup.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false;});
    starPoints.visible=atlasMode==="solar"&&layerState.starfield;
    const cssStars=document.querySelector(".scene-stars");
    if(cssStars)cssStars.style.visibility=layerState.starfield?"":"hidden";
    universeGroup.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false;});
    earthGroup.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false;});
    modelStageGroup.children.forEach(child=>{if(child.userData.layer)child.visible=layerState[child.userData.layer]!==false;});
    if(labels)labels.style.visibility=layerState.labels?"":"hidden";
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
    if(body.id==="moon" && offsetCallout) position.add(new THREE.Vector3(.035,.02,.01));
    return position;
  }

  function createWorlds() {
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
    for(const decoration of sceneDecorations){worldGroup.remove(decoration);decoration.geometry?.dispose();decoration.material?.dispose();}
    sceneDecorations=[];
    for(const [id,mesh] of meshById) if(id!=="sun") scene.remove(mesh);
    for(const node of labelById.values()) node.remove();
    worldMeshes=[sun]; meshById=new Map([["sun",scene.children.find(child=>child.userData?.objectId==="sun")]]); labelById=new Map();
    for(const body of worldRecords){
      if(body.id==="sun"){
        makeLabel(body,meshById.get("sun"));
        continue;
      }
      const pos=worldPosition(body); if(!pos) continue;
      const radius=DISPLAY_RADII_AU[body.id]||.012;
      const material=new THREE.MeshStandardMaterial({map:planetTexture(body),roughness:.9,metalness:.02});
      const mesh=new THREE.Mesh(new THREE.SphereGeometry(radius,36,24),material);
      mesh.position.copy(pos); mesh.userData.objectId=body.id;
      const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(`#${new THREE.Color(body.color || PALETTE[body.id] || 0xb5b5c6).getHexString()}`),color:body.color || PALETTE[body.id],transparent:true,opacity:.34,depthWrite:false,blending:THREE.AdditiveBlending}));
      halo.scale.set(radius*6,radius*6,1); mesh.add(halo);
      worldGroup.add(mesh); worldMeshes.push(mesh); meshById.set(body.id,mesh); makeLabel(body,mesh);
      if(body.id==="saturn"){
        const ring=new THREE.Mesh(new THREE.RingGeometry(.65,.94,96),new THREE.MeshBasicMaterial({color:0xe3cb9b,side:THREE.DoubleSide,transparent:true,opacity:.58}));
        ring.rotation.x=-Math.PI/2+.35; ring.rotation.z=.18; mesh.add(ring);
        const ring2=new THREE.Mesh(new THREE.RingGeometry(.54,.62,96),new THREE.MeshBasicMaterial({color:0xf3e0b8,side:THREE.DoubleSide,transparent:true,opacity:.35}));
        ring2.rotation.copy(ring.rotation); mesh.add(ring2);
      }
      if(body.id==="moon"){
        const actualPosition=worldPosition(body,false);
        const connector=new THREE.Line(new THREE.BufferGeometry().setFromPoints([actualPosition,mesh.position.clone()]),new THREE.LineDashedMaterial({color:0xdce3f5,transparent:true,opacity:.64,dashSize:.08,gapSize:.06}));
        connector.computeLineDistances(); worldGroup.add(connector);sceneDecorations.push(connector);
      }
    }
    if(selectedId) setSelection(selectedId);
  }

  function makeLabel(body,mesh){
    if(!mesh) return;
    const el=document.createElement("button");
    el.type="button"; el.className=`world-label${body.id==="sun"?" sun-label":""}`; el.dataset.id=body.id;
    const name=body.id==="halley"?"1P / HALLEY":body.name.toUpperCase();
    el.innerHTML=`<span class="label-dot" style="--world-color:#${new THREE.Color(body.color||PALETTE[body.id]||0xffd37c).getHexString()}"></span><span class="label-copy"><b>${name}</b><small>${body.kind.toUpperCase()}</small></span>`;
    el.addEventListener("click",()=>onSelect?.(body.id));
    labels.appendChild(el); labelById.set(body.id,el); mesh.userData.objectId=body.id;
  }

  function updateLabels(){
    for(const [id,label] of labelById){
      const mesh=meshById.get(id); if(!mesh) continue;
      const world=mesh.getWorldPosition(new THREE.Vector3());
      const projected=world.clone().project(camera);
      const x=(projected.x*.5+.5)*innerWidth;
      const y=(-projected.y*.5+.5)*innerHeight;
      const visible=projected.z>-1 && projected.z<1 && x>30 && x<innerWidth-35 && y>45 && y<innerHeight-30;
      label.style.transform=`translate3d(${x}px,${y}px,0)`;
      label.classList.toggle("is-hidden",!visible);
      label.classList.toggle("is-selected",id===selectedId);
    }
  }

  function animate(){
    if(disposed) return;
    requestAnimationFrame(animate);
    if(running){
      sun.rotation.y+=.0012;
      for(const [id,mesh] of meshById){if(id!=="sun") mesh.rotation.y+=id==="jupiter"?.0018:.001;}
      asteroidBelt.rotation.y+=.00009;
      if(earthGroup?.visible)earthGroup.rotation.y+=.00012;
      sunGlow.material.opacity=.51+Math.sin(performance.now()*.00065)*.055;
    }
    if(cameraFlight){
      const raw=Math.min(1,(performance.now()-cameraFlight.started)/cameraFlight.duration);
      const eased=raw<.5?4*raw*raw*raw:1-Math.pow(-2*raw+2,3)/2;
      camera.position.lerpVectors(cameraFlight.startPosition,cameraFlight.endPosition,eased);
      controls.target.lerpVectors(cameraFlight.startTarget,cameraFlight.endTarget,eased);
      if(raw>=1)cameraFlight=null;
    }
    controls.update();
    updateLabels();
    renderer.render(scene,camera);
    if(firstFrame){
      firstFrame=false;
      onReady?.();
    }
  }

  function resize(){
    if(!renderer||!camera) return;
    const width=canvasHolder.clientWidth||innerWidth,height=canvasHolder.clientHeight||innerHeight;
    renderer.setSize(width,height,false); camera.aspect=width/height; camera.updateProjectionMatrix();
  }

  function setObjects(objects){worldRecords=objects;if(worldGroup)createWorlds();}
  function setPositions(records){vectors=new Map(records.map(item=>[item.id,item]));if(worldGroup&&worldRecords.length)createWorlds();}
  function focus(id){
    cameraFlight=null;
    const mesh=meshById.get(id); if(!mesh||!controls||!camera) return;
    const target=mesh.getWorldPosition(new THREE.Vector3());
    const direction=camera.position.clone().sub(controls.target).normalize();
    const distance=Math.max(controls.minDistance||.45,(DISPLAY_RADII_AU[id]||.012)*6);
    controls.target.copy(target); camera.position.copy(target.clone().add(direction.multiplyScalar(distance))); controls.update();
  }
  function setSelection(id){
    if(selectedId&&selectedId!==id){
      const oldBody=worldRecords.find(item=>item.id===selectedId);
      const oldMesh=meshById.get(selectedId);
      if(oldBody&&DETAIL_PLANET_MAPS[oldBody.id]&&oldMesh?.material)applyPlanetMap(oldMesh,oldBody.id,false);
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
  function setHighDetail(enabled){
    highDetailEnabled=Boolean(enabled);
    const body=worldRecords.find(item=>item.id===selectedId);
    const mesh=meshById.get(selectedId);
    if(body&&mesh?.material)applyPlanetMap(mesh,body.id,highDetailEnabled&&Boolean(DETAIL_PLANET_MAPS[body.id]));
  }
  function setMotion(enabled){running=Boolean(enabled);if(controls)controls.autoRotate=running;}
  function reset(){cameraFlight=null;if(!controls||!camera)return;controls.target.set(0,0,0);if(atlasMode==="universe"){const distance=Math.max(12,currentUniverseMaxRadius*2.7);camera.position.set(0,distance*.3,distance);}else if(atlasMode==="satellites")camera.position.set(0,5.5,13);else if(atlasMode==="models")camera.position.set(0,2.6,10);else camera.position.set(0,48,104);controls.update();}
  function zoomIn(){cameraFlight=null;if(!controls||!camera)return;camera.position.copy(controls.target.clone().add(camera.position.clone().sub(controls.target).multiplyScalar(.82)));controls.update();}
  function zoomOut(){cameraFlight=null;if(!controls||!camera)return;camera.position.copy(controls.target.clone().add(camera.position.clone().sub(controls.target).multiplyScalar(1.22)));controls.update();}
  function travelTo(mode,catalogId="stars"){
    if(!controls||!camera)return;
    const distance=Math.max(12,currentUniverseMaxRadius*2.7);
    const destinations={solar:new THREE.Vector3(0,48,104),universe:new THREE.Vector3(0,distance*.3,distance),satellites:new THREE.Vector3(0,5.5,13),models:new THREE.Vector3(0,2.6,10)};
    cameraFlight={started:performance.now(),duration:1800,startPosition:camera.position.clone(),endPosition:destinations[mode]||destinations.solar,startTarget:controls.target.clone(),endTarget:new THREE.Vector3(0,0,0)};
  }
  function dispose(){disposed=true;resizeObserver?.disconnect();window.removeEventListener("resize",resize);controls?.dispose();renderer?.dispose();for(const texture of localTextures.values())texture.dispose();for(const texture of catalogSprites.values())texture.dispose();}

  return { setObjects,setPositions,focus,setSelection,setMotion,setLayer,setHighDetail,setCatalogStyle,setSkyBackground,setOrbitTraces,setTrajectory,travelTo,reset,zoomIn,zoomOut,setMode,setUniverse,setSatellites,setSpacecraftModels,setModelAsset,dispose };
}
