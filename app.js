import { createSolarScene } from "./scene.js";

const $ = selector => document.querySelector(selector);
const holder = $("#sceneCanvas");
const detailPanel = $("#detailPanel");
let atlasObjects=[];
let positions=new Map();
let selectedType="All";
let searchText="";
let selectedId=null;
let positionsEpoch=null;
let calculatedAt=null;
let parameterSnapshotDate=null;
let toastTimer;
let sceneView;
let sceneReadyTimer;
let openspaceIndex;
let localModels=[];
let currentMode="solar";
let currentUniverseCatalog="stars";
let universeSearchTimer;
let universeOffset=0;
let currentUniverseUnits="parsecs";
const layerPreferences={labels:true,orbits:true,asteroidBelt:true,starfield:true,catalogPoints:true,referenceGrid:true,earth:true,clouds:true,satellitePoints:true,spacecraft:false,modelGrid:true};
layerPreferences.trajectory=false;
let orbitRequestGeneration=0,trajectoryRequestGeneration=0;

function esc(value){return String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[char]));}
function niceDate(value,options={dateStyle:"medium",timeStyle:"short"}){return new Date(value).toLocaleString(undefined,{...options,timeZone:"UTC"});}
function distanceLabel(value){if(!Number.isFinite(value))return"Unavailable";return`${value<10?value.toFixed(2):value.toFixed(1)} au`;}
function announce(message){const toast=$("#toast");toast.textContent=message;toast.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("show"),3000);}

function setupScene(){
  const motionButton=$("#motionToggle");
  const motionAllowed=!window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  motionButton.classList.toggle("active",motionAllowed);
  motionButton.innerHTML=motionAllowed?"Ⅱ":"▶";
  motionButton.setAttribute("aria-label",motionAllowed?"Pause scene motion":"Resume scene motion");
  const sceneLoad=$("#sceneLoad");
  const sceneOffline=$("#sceneOffline");
  const showFailure=error=>{
    clearTimeout(sceneReadyTimer);
    sceneLoad.classList.add("loaded");
    sceneOffline.hidden=false;
    const message=$("#sceneOfflineMessage");
    if(message)message.textContent=error?.message||"The 3D renderer did not start. Reload the page; if the problem continues, enable hardware acceleration or use a browser with WebGL support.";
  };
  sceneReadyTimer=setTimeout(()=>showFailure(new Error("The 3D renderer took too long to start. Reload the page; if the problem continues, enable hardware acceleration or use a browser with WebGL support.")),12000);
  try{
    sceneView=createSolarScene(holder,{
      onSelect:selectObject,
      onSelectPoint:selectPoint,
      onModelError:error=>announce(`A spacecraft model could not load: ${error?.message||"file error"}`),
      onReady:()=>{clearTimeout(sceneReadyTimer);sceneLoad.classList.add("loaded");},
      onFailure:showFailure
    });
  }catch(error){showFailure(error);}
}

function drawFilters(){
  const types=[...new Set(atlasObjects.map(item=>item.kind))];
  const choices=[{type:"All",label:"All objects",count:atlasObjects.length},...types.map(type=>({type,label:type,count:atlasObjects.filter(item=>item.kind===type).length}))];
  $("#filters").innerHTML=choices.map(item=>`<label class="filter-item${selectedType===item.type?" selected":""}"><input type="radio" name="typeFilter" value="${esc(item.type)}" ${selectedType===item.type?"checked":""}><span>${esc(item.label)}</span><b>${item.count}</b></label>`).join("");
  $("#filters").querySelectorAll("input").forEach(input=>input.addEventListener("change",()=>{selectedType=input.value;drawFilters();drawObjects();}));
}

function filteredObjects(){
  const needle=searchText.trim().toLowerCase();
  return atlasObjects.filter(body=>(selectedType==="All"||body.kind===selectedType)&&(!needle||`${body.name} ${body.kind} ${body.about}`.toLowerCase().includes(needle)));
}

function drawObjects(){
  const found=filteredObjects();
  $("#objectCount").textContent=`${found.length} OBJECT${found.length===1?"":"S"}`;
  if(!found.length){$("#objectGrid").innerHTML=`<div class="rail-empty">Nothing found. Try another search.</div>`;return;}
  $("#objectGrid").innerHTML=found.map(body=>{
    const position=positions.get(body.id);
    return`<button class="world-card${selectedId===body.id?" is-selected":""}" type="button" data-id="${esc(body.id)}" aria-label="Open ${esc(body.name)} details">
      <span class="card-orb" style="--planet-color:${esc(body.color)}">${esc(body.symbol)}</span><span class="card-copy"><b>${esc(body.name)}</b><small>${esc(body.kind)}</small></span><span class="card-distance">${position?distanceLabel(position.distanceAu):"—"}</span><span class="card-arrow">↗</span></button>`;
  }).join("");
  $("#objectGrid").querySelectorAll(".world-card").forEach(button=>button.addEventListener("click",()=>selectObject(button.dataset.id)));
}

function factStatus(status){return status==="estimated"?"ESTIMATED":status==="modelled"?"MODELLED":status==="catalogued"?"CATALOGUED":"MEASURED";}

function renderDetails(body){
  if(!body)return;
  const position=positions.get(body.id);
  const catalogId=body.horizons.replace(/^DES=/,"").replace(/;$/,"");
  const facts=body.facts.map(([label,value,status])=>`<div class="fact-row"><span>${esc(label)}</span><span class="fact-value">${esc(value)}<small>${factStatus(status)}</small></span></div>`).join("");
  const vector=position?`<strong>HELIOCENTRIC VECTOR · ECLIPTIC FRAME</strong><br>X&nbsp; ${position.x.toFixed(6)} au<br>Y&nbsp; ${position.y.toFixed(6)} au<br>Z&nbsp; ${position.z.toFixed(6)} au<br>Sun distance&nbsp; ${distanceLabel(position.distanceAu)}<small class="vector-note">${esc(position.method)}. Orbital distances are linear in AU. Planet display sizes are enlarged for clarity.${body.id==="moon"?" The Moon marker is offset as a callout; the listed coordinates remain unshifted.":""}</small>`:`<strong>POSITION UNAVAILABLE</strong><br>No local model position for this object at this epoch.`;
  const sources=body.sources.map(([name,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)} <span>↗</span></a>`).join("");
  const images=`https://images.nasa.gov/search?q=${encodeURIComponent(body.name)}`;
  const color=body.color;
  $("#detailContent").innerHTML=`<div class="detail-world"><span class="detail-orb" style="--planet-color:${esc(color)}">${esc(body.symbol)}</span><div><h2>${esc(body.name)}</h2><span class="detail-type">${esc(body.kind)}</span><small class="catalog-id">JPL Horizons ID · ${esc(catalogId)}</small></div></div>
    <p class="detail-description">${esc(body.about)}</p>
    <div class="detail-section"><h3>QUICK FACTS</h3>${facts}</div>
    <div class="detail-section"><h3>CALCULATED POSITION <span>${esc(positionsEpoch||"—")} UTC</span></h3><div class="vector-box">${vector}<small class="retrieved">LOCAL CALCULATION · ${calculatedAt?niceDate(calculatedAt):"not available"} UTC<br>PARAMETER SNAPSHOT · ${esc(parameterSnapshotDate||"—")}</small></div></div>
    <div class="detail-section"><h3>LOCAL DATA SOURCES</h3><div class="detail-links">${sources}<a href="https://ssd.jpl.nasa.gov/planets/approx_pos.html" target="_blank" rel="noopener noreferrer">JPL planetary element table <span>↗</span></a><a href="https://ssd-api.jpl.nasa.gov/doc/sbdb.html" target="_blank" rel="noopener noreferrer">JPL Small-Body Database docs <span>↗</span></a></div></div>
    <div class="detail-section"><h3>IMAGE REFERENCES</h3><div class="image-link"><p>Images are not bundled with this offline build. This saved NASA search opens when you are online.</p><a href="${images}" target="_blank" rel="noopener noreferrer">Search ${esc(body.name)} images ↗</a></div></div>`;
}

function selectObject(id){
  const body=atlasObjects.find(item=>item.id===id);if(!body)return;
  selectedId=id;sceneView?.setSelection(id);sceneView?.focus(id);renderDetails(body);drawObjects();
  if(layerPreferences.trajectory)loadSelectedTrajectory(id);
  updateTextureDetailNote();
  detailPanel.classList.add("open");detailPanel.setAttribute("aria-hidden","false");
}
function closeDetails(){detailPanel.classList.remove("open");detailPanel.setAttribute("aria-hidden","true");selectedId=null;sceneView?.setSelection(null);sceneView?.setTrajectory(null);drawObjects();}

async function loadOrbitPaths(epoch=$("#epochInput").value){
  const generation=++orbitRequestGeneration;if(!layerPreferences.orbits||!epoch)return;
  try{
    const params=new URLSearchParams({epoch:epoch,samples:"180"});const response=await fetch("/api/orbits?"+params);const payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"Orbit paths unavailable.");
    if(generation===orbitRequestGeneration)sceneView?.setOrbitTraces(payload.paths);
  }catch(error){if(generation===orbitRequestGeneration)console.warn("Could not load local orbit paths:",error.message);}
}

async function loadSelectedTrajectory(id=selectedId){
  const generation=++trajectoryRequestGeneration;if(!id||!layerPreferences.trajectory||currentMode!=="solar")return;
  const epoch=$("#epochInput").value||new Date().toISOString().slice(0,16),model=$("#positionModel").value||"spice",days=$("#trajectoryWindow").value||"365";
  try{
    const params=new URLSearchParams({epoch:epoch,id:id,model:model,days:days,samples:"120"});const response=await fetch("/api/trajectory?"+params);const payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"Trajectory unavailable.");
    if(generation===trajectoryRequestGeneration)sceneView?.setTrajectory(payload);
  }catch(error){if(generation===trajectoryRequestGeneration)announce(error.message);}
}

function selectPoint(point){
  const isSatellite=Number.isFinite(point.latitude)&&Number.isFinite(point.longitude);
  const title=point.name||point.id||"Catalog object";
  const facts=isSatellite
    ?`<div class="fact-row"><span>Orbit group</span><span class="fact-value">${esc(point.group)}</span></div><div class="fact-row"><span>Subpoint</span><span class="fact-value">${point.latitude.toFixed(2)}°, ${point.longitude.toFixed(2)}°</span></div><div class="fact-row"><span>Altitude</span><span class="fact-value">${point.altitudeKm.toFixed(1)} km</span></div><div class="fact-row"><span>Element age</span><span class="fact-value">${point.ageHours.toFixed(1)} hours</span></div>`
    :`<div class="fact-row"><span>Catalog</span><span class="fact-value">${esc(currentUniverseCatalog)}</span></div><div class="fact-row"><span>Distance</span><span class="fact-value">${point.distanceLy?`${point.distanceLy.toFixed(1)} ly`:`Catalog coordinates · ${esc(currentUniverseUnits)}`}</span></div>${point.discoveryYear?`<div class="fact-row"><span>Discovery year</span><span class="fact-value">${point.discoveryYear}</span></div>`:""}${point.planetCount?`<div class="fact-row"><span>Known planets</span><span class="fact-value">${point.planetCount}</span></div>`:""}${point.apparentMagnitude!==undefined?`<div class="fact-row"><span>Apparent magnitude</span><span class="fact-value">${point.apparentMagnitude.toFixed(2)}</span></div>`:""}`;
  $("#detailContent").innerHTML=`<div class="detail-world"><span class="detail-orb" style="--planet-color:${isSatellite?"#84e7c4":"#c9b8ff"}">✦</span><div><h2>${esc(title)}</h2><span class="detail-type">${isSatellite?"Earth-orbiting object":"Digital Universe catalog record"}</span></div></div><p class="detail-description">${isSatellite?"Position propagated from the bundled element set using SGP4. Satellite altitude is plotted linearly against the displayed Earth radius.":"Source catalog coordinates are plotted without distance rescaling. Each catalog retains its own units and coordinate frame; only compare distances within the selected catalog."}</p><div class="detail-section"><h3>LOCAL DATA RECORD</h3>${facts}</div><div class="detail-section"><h3>SOURCE</h3><div class="vector-box">OpenSpace 0.22.1 local data snapshot. See Data Library for catalog files and attribution.</div></div>`;
  detailPanel.classList.add("open");detailPanel.setAttribute("aria-hidden","false");
}

async function loadUniverse(catalog=currentUniverseCatalog,query="",append=false){
  currentUniverseCatalog=catalog;
  const status=$("#dataStatus");status.className="top-live loading";status.innerHTML="<i></i> LOADING LOCAL CATALOG";
  const offset=append?universeOffset:0;const params=new URLSearchParams({catalog,limit:"50000",offset:String(offset)});if(query.trim())params.set("q",query.trim());
  try{
    const response=await fetch(`/api/openspace/universe?${params}`);const payload=await response.json();if(!response.ok)throw new Error(payload.error||"Catalog could not be loaded.");
    sceneView?.setUniverse(payload.points,append,catalog,payload.maxRadius);currentUniverseUnits=payload.units;universeOffset=offset+payload.points.length;$("#loadMoreCatalog").hidden=payload.nextOffset===null;$("#objectCount").textContent=`${payload.total.toLocaleString()} RECORDS`;
    const label=$("#universeDataset").selectedOptions[0]?.textContent||catalog;
    status.className="top-live ready";status.innerHTML=`<i></i> ${label.toUpperCase()} · ${payload.total.toLocaleString()}`;
    $("#retrievedCaption").textContent=`LOCAL CATALOG · ${universeOffset.toLocaleString()} / ${payload.total.toLocaleString()}`;
  }catch(error){status.className="top-live partial";status.innerHTML="<i></i> CATALOG UNAVAILABLE";announce(error.message);}
}

async function loadSatellites(query=""){
  const status=$("#dataStatus");status.className="top-live loading";status.innerHTML="<i></i> PROPAGATING LOCAL ORBITS";
  const epoch=$("#epochInput").value||new Date().toISOString().slice(0,16);
  try{
    const params=new URLSearchParams({epoch,feed:$("#satelliteFeed").value||"all"});if(query.trim())params.set("q",query.trim());
    const response=await fetch(`/api/openspace/satellites?${params}`);const payload=await response.json();if(!response.ok)throw new Error(payload.error||"Satellite data could not be loaded.");
    sceneView?.setSatellites(payload.satellites);$("#objectCount").textContent=`${payload.count.toLocaleString()} SATELLITES`;
    status.className=`top-live${payload.stale?" partial":" ready"}`;status.innerHTML=`<i></i> ${payload.count.toLocaleString()} LOCAL SATELLITES`;
    $("#retrievedCaption").textContent=`TLE SNAPSHOT · ${payload.tleSnapshotDate}${payload.stale?" · AGED ELEMENTS":""}`;
  }catch(error){status.className="top-live partial";status.innerHTML="<i></i> SATELLITE DATA UNAVAILABLE";announce(error.message);}
}

function formatBytes(bytes){return bytes>=1e9?`${(bytes/1e9).toFixed(2)} GB`:`${(bytes/1e6).toFixed(1)} MB`;}

function drawModelOptions(){
  const query=$("#searchInput").value.trim().toLowerCase();
  const visible=localModels.filter(model=>!query||`${model.name} ${model.format} ${model.path}`.toLowerCase().includes(query));
  const select=$("#modelAsset");
  const previous=select.value;
  select.innerHTML=visible.map(model=>`<option value="${esc(model.id)}">${esc(model.name)} · ${esc(model.extension.slice(1).toUpperCase())} · ${formatBytes(model.bytes)}</option>`).join("");
  if(visible.some(model=>model.id===previous))select.value=previous;
  $("#objectCount").textContent=`${localModels.length} MODEL FILES`;
  if(!visible.length){$("#modelStageName").textContent="No matching local models";$("#modelStageSource").textContent="Clear the search or add model files to the OpenSpace data folder.";}
  else updateModelCard(visible.find(model=>model.id===select.value)||visible[0]);
  $("#loadModelAsset").disabled=!visible.length;
}

function updateModelCard(model){
  if(!model)return;
  $("#modelStageName").textContent=model.name;
  $("#modelStageSource").textContent=`${model.format} · ${formatBytes(model.bytes)} · ${model.path}`;
}

async function loadModelGallery(){
  const status=$("#dataStatus");status.className="top-live loading";status.innerHTML="<i></i> INDEXING LOCAL 3D MODELS";
  try{
    const response=await fetch("/api/openspace/models");
    const payload=await response.json();if(!response.ok)throw new Error(payload.error||"Local model index could not be read.");
    localModels=payload.models||[];drawModelOptions();
    status.className=localModels.length?"top-live ready":"top-live partial";
    status.innerHTML=`<i></i> ${localModels.length} LOCAL MODEL FILES`;
    $("#modelStageStatus").textContent=localModels.length?"Select a model, then load it into the 3D inspector.":"No supported GLB, glTF, or FBX models were found locally.";
    $("#retrievedCaption").textContent=`LOCAL MODELS · ${localModels.length} FILES · ${new Set(localModels.map(item=>item.name)).size} NAMES`;
    if(localModels.length)loadSelectedModel();
  }catch(error){status.className="top-live partial";status.innerHTML="<i></i> MODEL INDEX UNAVAILABLE";$("#modelStageStatus").textContent=error.message;announce(error.message);}
}

function loadSelectedModel(){
  const model=localModels.find(item=>item.id===$("#modelAsset").value);
  if(!model)return;
  updateModelCard(model);
  sceneView?.setModelAsset(model);
}

function layerChoices(mode){
  const byMode={solar:[["labels","Planet labels"],["orbits","Orbit paths"],["asteroidBelt","Asteroid belt"],["starfield","Background starfield"]],universe:[["catalogPoints","Catalog points"],["referenceGrid","Reference grid"]],satellites:[["earth","Earth globe"],["clouds","Cloud layer"],["satellitePoints","Satellite markers"],["spacecraft","3D spacecraft"]],models:[["modelGrid","Inspection stage"]]};
  byMode.solar.splice(2,0,["trajectory","Selected-object trajectory"]);
  $("#catalogStyleWrap").hidden=mode!=="universe";$("#catalogStyleNote").hidden=mode!=="universe";
  $("#trajectoryWindowWrap").hidden=mode!=="solar";$("#skyBackgroundWrap").hidden=!(mode==="solar"||mode==="universe");
  $("#layerOptions").innerHTML=(byMode[mode]||[]).map(([id,label])=>`<label class="layer-option"><input type="checkbox" data-layer="${id}" ${layerPreferences[id]?"checked":""}><span>${label}</span></label>`).join("");
  $("#layerOptions").querySelectorAll("input[data-layer]").forEach(input=>input.addEventListener("change",()=>{
    const id=input.dataset.layer;layerPreferences[id]=input.checked;
    if(id==="spacecraft"){$("#spacecraftModels").dataset.enabled=String(input.checked);$("#spacecraftModels").textContent=input.checked?"HIDE 3D CRAFT":"LOAD 3D CRAFT";sceneView?.setSpacecraftModels(input.checked);}
    else{sceneView?.setLayer(id,input.checked);if(id==="orbits"&&input.checked)loadOrbitPaths();if(id==="trajectory"){if(input.checked)loadSelectedTrajectory();else sceneView?.setTrajectory(null);}}
  }));
}

function updateTextureDetailNote(){
  const eligible=selectedId==="mars"||selectedId==="jupiter";
  $("#textureDetailNote").textContent=eligible?`Local high-detail ${selectedId} map available; may use more graphics memory.`:"Select Mars or Jupiter for the bundled high-detail map. Other worlds use their best local standard map.";
}

function setAtlasMode(mode,travel=false){
  currentMode=mode;$("#experience").dataset.mode=mode;sceneView?.setMode(mode,travel);closeDetails();
  $("#atlasMode").value=mode;
  layerChoices(mode);
  if(travel)sceneView?.travelTo(mode,$("#universeDataset").value);
  $("#searchInput").placeholder=mode==="models"?"Search local 3D models":mode==="universe"?"Search this universe catalog":mode==="satellites"?"Search satellites":"Search the Solar System";
  const solar=mode==="solar",universe=mode==="universe",satellites=mode==="satellites",models=mode==="models";
  $("#breadcrumbs").innerHTML=`ATLAS <b>／</b> ${solar?"SOLAR SYSTEM":universe?"WIDER UNIVERSE":satellites?"EARTH ORBIT":"3D MODELS"}`;
  $("#universeDatasetWrap").hidden=!universe;
  $("#satelliteFeedWrap").hidden=!satellites;
  $("#modelAssetWrap").hidden=!models;
  $("#loadModelAsset").hidden=!models;
  $("#spacecraftModels").hidden=!satellites;
  $("#loadMoreCatalog").hidden=true;
  $("#positionModel").closest(".timeline-model").hidden=!solar;
  $("#sceneEyebrow").textContent=solar?"OUR LOCAL NEIGHBORHOOD":universe?"OPENSPACE DIGITAL UNIVERSE":satellites?"EARTH ORBIT · LOCAL ELEMENTS":"LOCAL MODEL COLLECTION";
  $("#sceneTitle").innerHTML=solar?"Solar <em>System</em>":universe?"Wider <em>Universe</em>":satellites?"Earth <em>Orbit</em>":"3D Model <em>Gallery</em>";
  $("#sceneSubtitle").textContent=solar?"One star. Eight planets. Endless perspective.":universe?"Explore mapped stars, exoplanets, galaxies, and deep-sky catalogs.":satellites?"Explore the local satellite snapshot propagated from its saved orbital elements.":"Inspect every locally bundled spacecraft and small-body model.";
  $("#sceneModeChip").textContent=solar?"DE430 · KEPLER":universe?"LOCAL CATALOGS":satellites?"SGP4 PROPAGATION":"GLTF · FBX ASSETS";
  if(universe)loadUniverse($("#universeDataset").value,"");
  if(satellites)loadSatellites("");
  if(models)loadModelGallery();
  if(solar)loadPositions();
}

async function loadDataLibrary(){
  if(openspaceIndex)return;
  const response=await fetch("/api/openspace/catalog");if(!response.ok)throw new Error("Local data library could not be indexed.");
  openspaceIndex=await response.json();
  const chosen=$("#universeDataset").value;
  $("#universeDataset").innerHTML=openspaceIndex.pointCatalogs.filter(item=>item.available).map(item=>`<option value="${esc(item.id)}">${esc(item.name)} · ${(item.bytes/1e6).toFixed(1)} MB</option>`).join("");
  if(openspaceIndex.pointCatalogs.some(item=>item.id===chosen))$("#universeDataset").value=chosen;
  const totalBytes=openspaceIndex.groups.reduce((sum,group)=>sum+group.bytes,0);
  const totalFiles=openspaceIndex.groups.reduce((sum,group)=>sum+group.files,0);
  $("#dataLibrarySummary").textContent=`${totalFiles.toLocaleString()} local files · ${(totalBytes/1e9).toFixed(1)} GB · ${openspaceIndex.datasets.length} synchronized dataset families · DE430 and SGP4 ready`;
  const draw=()=>{
    const query=$("#dataLibrarySearch").value.trim().toLowerCase();
    const datasets=openspaceIndex.datasets.filter(item=>item.name.toLowerCase().includes(query)||item.id.toLowerCase().includes(query));
    const assets=openspaceIndex.assets.filter(item=>item.name.toLowerCase().includes(query)||item.path.toLowerCase().includes(query)).slice(0,160);
    const groups=openspaceIndex.groups.map(group=>`<div class="library-stat"><b>${esc(group.name)}</b><span>${group.files.toLocaleString()} files · ${(group.bytes/1e9).toFixed(2)} GB</span></div>`).join("");
    const packs=datasets.map(item=>`<a class="library-row" href="${encodeURI(item.url)}" target="_blank"><span>${esc(item.name)}</span><small>${item.files.toLocaleString()} files · ${(item.bytes/1e6).toFixed(1)} MB</small></a>`).join("");
    const assetRows=assets.map(item=>`<a class="library-row" href="${encodeURI(`/data/openspace-0.22.1/${item.path}`)}" target="_blank"><span>${esc(item.name)}</span><small>${esc(item.path)}</small></a>`).join("");
    $("#dataLibraryGroups").innerHTML=`<section><h3>PACKAGED LOCAL DATA</h3>${groups}</section><section><h3>SCIENCE DATASET FAMILIES · ${datasets.length}</h3>${packs||"<p>No dataset names match.</p>"}</section><section><h3>ASSET DEFINITIONS · ${openspaceIndex.assets.length}</h3>${assetRows||"<p>No asset definitions match.</p>"}${assets.length===160?"<p>Showing first 160 matches; refine the search to browse more.</p>":""}</section><section><h3>ACTIVE FEATURES</h3><div class="library-stat"><b>SPICE DE430</b><span>${openspaceIndex.ephemeris.spiceAvailable?"Available · 1850–2150":"Unavailable"}</span></div>${openspaceIndex.satelliteFeeds.map(item=>`<div class="library-stat"><b>${esc(item.name)}</b><span>${item.available?"TLE feed available":"File unavailable"}</span></div>`).join("")}</section>`;
  };
  draw();$("#dataLibrarySearch").addEventListener("input",draw);
}

async function loadPositions(){
  const status=$("#dataStatus");status.innerHTML="<i></i> CALCULATING OFFLINE";status.className="top-live loading";
  $("#recalculateButton").disabled=true;
  const epoch=$("#epochInput").value||new Date().toISOString().slice(0,16);
  try{
    const model=$("#positionModel").value||"spice";
    const response=await fetch(`/api/positions?epoch=${encodeURIComponent(epoch)}&model=${model}`);
    if(!response.ok){const problem=await response.json().catch(()=>({}));throw new Error(problem.error||`Request failed (${response.status})`);}
    const payload=await response.json();
  if(!payload.positions?.length)throw new Error("The local ephemeris returned no positions.");
    positions=new Map(payload.positions.map(item=>[item.id,item]));
    sceneView?.setPositions(payload.positions);
    if(layerPreferences.orbits)loadOrbitPaths(epoch);
    if(layerPreferences.trajectory&&selectedId)loadSelectedTrajectory(selectedId);
    positionsEpoch=payload.epoch;calculatedAt=payload.calculatedAt;parameterSnapshotDate=payload.parameterSnapshotDate;
    const readable=niceDate(`${payload.epoch.replace(" ","T")}:00Z`);
    $("#epochCaption").textContent=`${readable} UTC`;
    const usesSpice=payload.model?.startsWith("JPL DE430 SPICE ephemeris");
    $("#retrievedCaption").textContent=usesSpice?"SPICE KERNEL · DE430 · 1850–2150 · SMALL-BODY FALLBACK":`KEPLER PARAMETERS · ${parameterSnapshotDate} · 1800–2050`;
    const missing=payload.errors?.length||0;
    status.className=`top-live${missing?" partial":" ready"}`;
    status.innerHTML=`<i></i> ${missing?`${positions.size} POSITIONS · ${missing} UNAVAILABLE`:usesSpice?"LOCAL JPL DE430 SPICE":"LOCAL KEPLER MODEL"}`;
    drawObjects();if(selectedId)renderDetails(atlasObjects.find(body=>body.id===selectedId));
    if(missing)announce(`${missing} object position${missing===1?"":"s"} unavailable for this date.`);
  }catch(error){
    console.error("Could not load local ephemeris positions:",error);
    status.className="top-live partial";status.innerHTML="<i></i> LOCAL MODEL ERROR";
    $("#retrievedCaption").textContent="LOCAL CALCULATION FAILED";announce(error.message||"Could not calculate local positions.");
  }finally{$("#recalculateButton").disabled=false;}
}

function setDate(date){$("#epochInput").value=date.toISOString().slice(0,16);if(currentMode==="satellites")loadSatellites($("#searchInput").value);else loadPositions();}

async function init(){
  setupScene();
  layerChoices(currentMode);updateTextureDetailNote();
  try{
    const response=await fetch("/api/catalog");if(!response.ok)throw new Error("Could not load object catalogue.");
    const catalog=await response.json();atlasObjects=catalog.objects;
    sceneView?.setObjects(atlasObjects);drawFilters();drawObjects();
    $("#epochInput").value=new Date().toISOString().slice(0,16);
    await loadPositions();
  }catch(error){console.error(error);announce("Could not load the object catalogue.");$("#sceneLoad").classList.add("loaded");}
}

$("#searchInput").addEventListener("input",event=>{
  searchText=event.target.value;
  if(currentMode==="solar"){drawObjects();return;}
  if(currentMode==="models"){drawModelOptions();return;}
  clearTimeout(universeSearchTimer);
  universeSearchTimer=setTimeout(()=>currentMode==="universe"?loadUniverse(currentUniverseCatalog,searchText):loadSatellites(searchText),250);
});
$("#atlasMode").addEventListener("change",event=>setAtlasMode(event.target.value));
$("#universeDataset").addEventListener("change",event=>loadUniverse(event.target.value,$("#searchInput").value));
$("#satelliteFeed").addEventListener("change",()=>loadSatellites($("#searchInput").value));
$("#loadMoreCatalog").addEventListener("click",()=>loadUniverse(currentUniverseCatalog,$("#searchInput").value,true));
$("#spacecraftModels").addEventListener("click",event=>{const button=event.currentTarget;const enabled=button.dataset.enabled!=="true";button.dataset.enabled=String(enabled);button.textContent=enabled?"HIDE 3D CRAFT":"LOAD 3D CRAFT";layerPreferences.spacecraft=enabled;const layerInput=$("#layerOptions [data-layer='spacecraft']");if(layerInput)layerInput.checked=enabled;sceneView?.setSpacecraftModels(enabled);});
$("#modelAsset").addEventListener("change",()=>{const model=localModels.find(item=>item.id===$("#modelAsset").value);updateModelCard(model);});
$("#loadModelAsset").addEventListener("click",loadSelectedModel);
$("#layerToggle").addEventListener("click",()=>{const panel=$("#layerPanel");panel.hidden=!panel.hidden;const open=!panel.hidden;$("#layerToggle").setAttribute("aria-expanded",String(open));$("#layerToggle").setAttribute("aria-label",open?"Hide scene layers":"Show scene layers");$("#layerToggle").title=open?"Hide scene layers":"Show scene layers";});
$("#closeLayers").addEventListener("click",()=>{const button=$("#layerToggle");$("#layerPanel").hidden=true;button.setAttribute("aria-expanded","false");button.setAttribute("aria-label","Show scene layers");button.title="Show scene layers";});
$("#textureDetail").addEventListener("change",event=>{const high=event.target.value==="high";sceneView?.setHighDetail(high);updateTextureDetailNote();});
$("#catalogStyle").addEventListener("change",event=>sceneView?.setCatalogStyle(event.target.value));
$("#skyBackground").addEventListener("change",event=>sceneView?.setSkyBackground(event.target.value));
$("#trajectoryWindow").addEventListener("change",()=>loadSelectedTrajectory());
$("#travelButton").addEventListener("click",()=>{
  const destination=$("#scaleDestination").value;
  if(destination==="solar"){setAtlasMode("solar",true);return;}
  if(["stars","galaxies","quasars"].includes(destination)){$("#universeDataset").value=destination;setAtlasMode("universe",true);}
});
$("#positionModel").addEventListener("change",loadPositions);
$("#libraryButton").addEventListener("click",async()=>{$("#dataLibrary").showModal();try{await loadDataLibrary();}catch(error){$("#dataLibrarySummary").textContent=error.message;}});
$("#dataLibrary").addEventListener("click",event=>{if(event.target===$("#dataLibrary"))$("#dataLibrary").close();});
$("#epochInput").addEventListener("change",()=>currentMode==="satellites"?loadSatellites($("#searchInput").value):loadPositions());
$("#recalculateButton").addEventListener("click",loadPositions);
$("#nowButton").addEventListener("click",()=>setDate(new Date()));
$("#dateBack").addEventListener("click",()=>{const date=new Date(`${$("#epochInput").value}:00Z`);date.setUTCDate(date.getUTCDate()-1);setDate(date);});
$("#dateForward").addEventListener("click",()=>{const date=new Date(`${$("#epochInput").value}:00Z`);date.setUTCDate(date.getUTCDate()+1);setDate(date);});
$("#zoomIn").addEventListener("click",()=>sceneView?.zoomIn());
$("#zoomOut").addEventListener("click",()=>sceneView?.zoomOut());
$("#viewHome").addEventListener("click",()=>{closeDetails();sceneView?.reset();});
$("#closePanel").addEventListener("click",closeDetails);
$("#viewAll").addEventListener("click",()=>{searchText="";selectedType="All";$("#searchInput").value="";drawFilters();drawObjects();closeDetails();});
$("#filterToggle").addEventListener("click",()=>$("#filterDock").classList.toggle("open"));
$("#closeFilters").addEventListener("click",()=>$("#filterDock").classList.remove("open"));
$("#motionToggle").addEventListener("click",event=>{const button=event.currentTarget;const active=button.classList.toggle("active");sceneView?.setMotion(active);button.innerHTML=active?"Ⅱ":"▶";button.setAttribute("aria-label",active?"Pause scene motion":"Resume scene motion");});
$("#fullscreenButton").addEventListener("click",async()=>{
  try{if(!document.fullscreenElement)await $("#experience").requestFullscreen();else await document.exitFullscreen();}catch{announce("Full screen is not available in this browser.");}
});
document.addEventListener("fullscreenchange",()=>$("#fullscreenButton").setAttribute("aria-label",document.fullscreenElement?"Exit full screen":"Enter full screen"));
$("#aboutButton").addEventListener("click",()=>$("#aboutDialog").showModal());
$("#aboutInline").addEventListener("click",()=>$("#aboutDialog").showModal());
$("#aboutDialog").addEventListener("click",event=>{if(event.target===$("#aboutDialog"))$("#aboutDialog").close();});
document.addEventListener("keydown",event=>{
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){event.preventDefault();$("#searchInput").focus();}
  if(event.key==="Escape"&&detailPanel.classList.contains("open"))closeDetails();
});
init();
