import { createSolarScene } from "./scene.js";
import { toggleFull } from "/ui/glass/edge.js";
import { readStars } from "/ui/starpack.js";
import { exoLayout, exoSystem, greenZone } from "/ui/real.js";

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
let exploreRecords=[];
let universeNamedRecords=[];
const layerPreferences={labels:true,orbits:true,asteroidBelt:true,kuiperBelt:true,trojans:true,eclipticBand:false,oortCloud:true,starfield:true,constellations:true,constellationLabels:true,constellationStars:true,catalogPoints:true,referenceGrid:true,earth:true,clouds:true,satellitePoints:true,satelliteOrbits:true,spacecraft:false,modelGrid:true,meteor:false};
// ── Orbit display controls: all / per category / per object ─────────────
const ORBIT_GROUPS=[
  {id:"planets",label:"Planets",modes:["solar"],items:[["mercury","Mercury"],["venus","Venus"],["earth","Earth"],["mars","Mars"],["jupiter","Jupiter"],["saturn","Saturn"],["uranus","Uranus"],["neptune","Neptune"]]},
  {id:"dwarfs",label:"Dwarf planets",modes:["solar"],items:[["ceres","Ceres"],["pluto","Pluto"],["haumea","Haumea"],["makemake","Makemake"],["eris","Eris"],["orcus","Orcus"],["quaoar","Quaoar"],["gonggong","Gonggong"],["sedna","Sedna"]]},
  {id:"smallBodies",label:"Asteroids & comets",modes:["solar"],items:[["vesta","Vesta"],["halley","Halley's Comet"]]},
  {id:"moons",label:"Moons",modes:["solar"],items:[["phobos","Phobos"],["deimos","Deimos"],["io","Io"],["europa","Europa"],["ganymede","Ganymede"],["callisto","Callisto"],["mimas","Mimas"],["enceladus","Enceladus"],["tethys","Tethys"],["dione","Dione"],["rhea","Rhea"],["titan","Titan"],["iapetus","Iapetus"],["miranda","Miranda"],["ariel","Ariel"],["umbriel","Umbriel"],["titania","Titania"],["oberon","Oberon"],["triton","Triton"],["charon","Charon"]]},
  {id:"satellites",label:"Earth satellites",modes:["satellites"],items:[]},
];
const ORBIT_PREF_KEY="antariksha.orbitPrefs.v1";
const orbitPrefs=(()=>{
  const base={all:true,categories:Object.fromEntries(ORBIT_GROUPS.map(g=>[g.id,true])),hidden:[]};
  try{const saved=JSON.parse(localStorage.getItem(ORBIT_PREF_KEY)||"null");if(saved){base.all=saved.all!==false;Object.assign(base.categories,saved.categories||{});base.hidden=Array.isArray(saved.hidden)?saved.hidden:[];}}catch{}
  return base;
})();
layerPreferences.orbits=orbitPrefs.all;
// ── Trajectory display controls: all / selected object / each spacecraft mission ──
const TRAJ_PREF_KEY="antariksha.trajectoryPrefs.v1";
const trajectoryPrefs=(()=>{
  const base={all:true,selected:false};
  try{const saved=JSON.parse(localStorage.getItem(TRAJ_PREF_KEY)||"null");if(saved){base.all=saved.all!==false;base.selected=saved.selected===true;}}catch{}
  return base;
})();
layerPreferences.trajectory=trajectoryPrefs.all&&trajectoryPrefs.selected;
let v2Cards=[];
let v2CardsById=new Map();
let v2SkyCatalog=null;
let v2CardToSolarBody={};
let v2ShowerSlugMap={};
let currentV2Scope="solar";
let selectedCardId=null;
const V2_SCOPES=[
  ["solar","Solar System"],
  ["all","Everything"],
  ["constellation","Constellations"],
  ["deep_sky","Galaxies and nebulae"],
  ["star","Stars and star patterns"],
  ["moon","Moons"],
  ["planet_sun","Planets and spacecraft"],
  ["meteor_shower","Meteor showers"],
];
let orbitRequestGeneration=0,trajectoryRequestGeneration=0,universeNamesGeneration=0;
let currentRenderMode="reference",currentModelOpacity=1;
const ORB_WINDOWS=["search","quick","catalog","options","inspector","camera","timeline"];
const ICON_PAUSE=`<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
const ICON_PLAY=`<svg class="ui-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5.5v13l11-6.5L7 5.5Z"/></svg>`;

function setLoadStage(percent,label){
  const bar=$("#sceneLoadBar"),stage=$("#sceneLoadStage");
  if(bar)bar.style.inlineSize=`${Math.max(8,Math.min(100,percent))}%`;
  if(stage&&label)stage.textContent=label;
  $("#sceneLoad")?.style.setProperty("--dawn",Math.min(1,percent/100));   // the Sun comes up as the Studio loads
}

function updateOrbButtonState(key,isOpen){
  const btn=document.querySelector(`[data-orb-trigger="${key}"]`);
  if(btn)btn.setAttribute("aria-expanded",String(Boolean(isOpen)));
}

function openOrbWindow(key){
  const win=document.querySelector(`[data-window="${key}"]`);
  if(!win)return;
  if(matchMedia("(max-width: 760px)").matches){
    ORB_WINDOWS.forEach(k=>{if(k!==key)closeOrbWindow(k);});
  }
  win.classList.remove("is-collapsed");
  updateOrbButtonState(key,true);
  const allBtn=$("#hudCollapseAll");if(allBtn)allBtn.classList.add("is-active");
}

function closeOrbWindow(key){
  const win=document.querySelector(`[data-window="${key}"]`);
  if(!win)return;
  win.classList.add("is-collapsed");
  updateOrbButtonState(key,false);
  const anyOpen=ORB_WINDOWS.some(k=>!document.querySelector(`[data-window="${k}"]`)?.classList.contains("is-collapsed"));
  const allBtn=$("#hudCollapseAll");if(allBtn)allBtn.classList.toggle("is-active",anyOpen);
}

function toggleOrbWindow(key){
  const win=document.querySelector(`[data-window="${key}"]`);
  if(!win)return;
  if(win.classList.contains("is-collapsed"))openOrbWindow(key);
  else closeOrbWindow(key);
}

function collapseAllOrbs(){
  ORB_WINDOWS.forEach(k=>closeOrbWindow(k));
}

function syncRenderControls(){
  document.querySelectorAll("[data-render-choice]").forEach(btn=>{
    const active=btn.dataset.renderChoice===currentRenderMode;
    btn.classList.toggle("is-active",active);
    if(btn.hasAttribute("aria-pressed"))btn.setAttribute("aria-pressed",String(active));
  });
  const sel=$("#renderMode");if(sel)sel.value=currentRenderMode;
  const slider=$("#modelOpacity"),out=$("#modelOpacityValue");
  if(slider)slider.value=String(currentModelOpacity);
  if(out)out.textContent=`${Math.round(currentModelOpacity*100)}%`;
}

function setSurfaceRenderMode(mode,opacity=null){
  currentRenderMode=["transparent","solid","reference"].includes(mode)?mode:"transparent";
  if(opacity!==null&&Number.isFinite(Number(opacity))){
    currentModelOpacity=Math.max(0.2,Math.min(1.0,Number(opacity)));
  }else if(currentRenderMode==="solid"||currentRenderMode==="reference"){
    currentModelOpacity=1.0;
  }else if(currentRenderMode==="transparent"&&currentModelOpacity>=0.99){
    currentModelOpacity=0.85;
  }
  sceneView?.setRenderStyle(currentRenderMode,currentModelOpacity);
  syncRenderControls();
}
let universeAbortController=null,satelliteAbortController=null;
let timeLapseTimer=null,timeLapseActive=false;
let positionsBusy=false,positionsPending=false;
let observer={lat:-6.2088,lon:106.8456,name:"Jakarta"};
let manualMode=false;
let dayMode=false;
let previousSkyStyle="visible";
const SKY_MOODS=[["night","DEEP NIGHT"],["midnight","MIDNIGHT BLUE"],["violet","VIOLET DARK"],["warm","WARM EMBER"],["daylight","DAYLIGHT BLUE"]];
let skyMoodIndex=0;
let lastMeteorShower="geminids";

function esc(value){return String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[char]));}
function niceDate(value,options={dateStyle:"medium",timeStyle:"short"}){return new Date(value).toLocaleString(undefined,{...options,timeZone:"UTC"});}
function distanceLabel(value){if(!Number.isFinite(value))return"Unavailable";return`${value<10?value.toFixed(2):value.toFixed(1)} au`;}
function formatRa(deg){const hours=(deg/15+24)%24;const h=Math.floor(hours),m=Math.floor((hours-h)*60);return`${String(h).padStart(2,"0")}h ${String(m).padStart(2,"0")}m`;}
function formatMass(kg){if(!Number.isFinite(kg))return"—";const earths=kg/5.972e24;return earths>=.01?`${earths.toLocaleString(undefined,{maximumFractionDigits:2})} M⊕`:`${kg.toExponential(2)} kg`;}
function formatNumber(value,digits=0){return Number.isFinite(value)?value.toLocaleString(undefined,{maximumFractionDigits:digits}):"—";}
function observerLabel(){const lat=Math.abs(observer.lat).toFixed(1),lon=Math.abs(observer.lon).toFixed(1);const coords=`${lat}°${observer.lat>=0?"N":"S"} ${lon}°${observer.lon>=0?"E":"W"}`;return observer.name&&observer.name!=="Custom"?`${observer.name} · ${coords}`:coords;}
function announce(message){const toast=$("#toast");toast.textContent=message;toast.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("show"),3000);}

function setupScene(){
  const motionButton=$("#motionToggle");
  const motionAllowed=!window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  motionButton.classList.toggle("active",motionAllowed);
  motionButton.innerHTML=motionAllowed?ICON_PAUSE:ICON_PLAY;
  motionButton.setAttribute("aria-label",motionAllowed?"Pause scene motion":"Resume scene motion");
  const sceneLoad=$("#sceneLoad");
  const sceneOffline=$("#sceneOffline");
  const showFailure=error=>{
    clearTimeout(sceneReadyTimer);
    sceneLoaded();
    sceneOffline.hidden=false;
    const message=$("#sceneOfflineMessage");
    if(message)message.textContent=error?.message||"The 3D renderer did not start. Reload the page; if the problem continues, enable hardware acceleration or use a browser with WebGL support.";
  };
  sceneReadyTimer=setTimeout(()=>showFailure(new Error("The 3D renderer took too long to start. Reload the page; if the problem continues, enable hardware acceleration or use a browser with WebGL support.")),12000);
  try{
    sceneView=createSolarScene(holder,{
      onSelect:id=>selectObject(id,false),
      onSelectPoint:selectPoint,
      onSelectCard:(cardId,extra)=>selectCardById(cardId,extra,false),
      onSelectNone:()=>{if(detailPanel.classList.contains("open"))closeDetails();},
      onFreeCamera:on=>{const button=$("#freeCamera");if(button){button.classList.toggle("active",on);button.setAttribute("aria-pressed",String(on));}},
      onSelectInfo:msg=>announce(msg),
      onModelError:error=>announce(`A spacecraft model could not load: ${error?.message||"file error"}`),
      onModelStatus:status=>{const node=$("#spacecraftModelStatus");if(node)node.textContent=status;},
      onSkyCoordinates:({ra,dec})=>{const node=$("#skyReadout");if(node)node.textContent=`RA ${formatRa(ra)} · DEC ${dec>=0?"+":""}${dec.toFixed(1)}°`;},
      onReady:()=>{clearTimeout(sceneReadyTimer);pushOrbitPrefs();setLoadStage(86,"Drawing the Solar System");sceneView?.setHighDetail($("#textureDetail")?.value!=="base");sceneView?.setRenderStyle(currentRenderMode,currentModelOpacity);if(atlasObjects.length){setLoadStage(100,"Ready");sceneLoaded();}},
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

function v2CardForSolarId(bodyId){
  if(!bodyId||!v2Cards.length)return null;
  const direct=v2Cards.find(c=>c.solarBodyId===bodyId||v2CardToSolarBody[c.id]===bodyId);
  if(direct)return direct;
  return v2CardsById.get(`planet/${bodyId}`)||v2CardsById.get(`solar/${bodyId}`)||null;
}

function formatLicenseLabel(meta){
  if(!meta)return "NASA / IAU Public Domain";
  const lic=(meta.license||"Public Domain").trim();
  const src=(meta.center||meta.provider||meta.source||"").trim();
  if(!src||lic.toLowerCase().includes(src.toLowerCase()))return lic;
  return `${src} · ${lic}`;
}

function cardInScope(card,scope){
  if(!card)return false;
  if(scope==="all")return true;
  const prefix=(card.id||"").split("/")[0];
  if(scope==="constellation")return prefix==="constellation";
  if(scope==="deep_sky")return prefix==="dso";
  if(scope==="star")return prefix==="star"||prefix==="asterism";
  if(scope==="moon")return prefix==="moon"||card.id==="solar/moon";
  if(scope==="planet_sun")return prefix==="solar"||prefix==="satellite";
  if(scope==="meteor_shower")return prefix==="shower";
  return false;
}

function drawV2ScopeBar(){
  const bar=$("#v2ScopeBar");if(!bar)return;
  if(currentMode!=="solar"||!v2Cards.length){bar.hidden=true;return;}
  bar.hidden=false;
  bar.innerHTML=V2_SCOPES.map(([key,label])=>{
    const active=currentV2Scope===key;
    const count=key==="solar"?atlasObjects.length:key==="all"?v2Cards.length:v2Cards.filter(c=>cardInScope(c,key)).length;
    return `<button type="button" class="v2-scope-pill${active?" is-active":""}" data-v2-scope="${esc(key)}" role="tab" aria-selected="${active}">${esc(label)} <small>${count}</small></button>`;
  }).join("");
  bar.querySelectorAll("[data-v2-scope]").forEach(btn=>btn.addEventListener("click",()=>{
    currentV2Scope=btn.dataset.v2Scope;
    drawV2ScopeBar();
    drawObjects();
  }));
}

function filteredV2Cards(scope=currentV2Scope){
  const needle=searchText.trim().toLowerCase();
  return v2Cards.filter(card=>{
    if(scope!=="all"&&scope!=="solar"&&!cardInScope(card,scope))return false;
    if(!needle)return true;
    return `${card.name} ${card.subtitle||""} ${card.category||""} ${card.constAbbr||""} ${card.about||""}`.toLowerCase().includes(needle);
  });
}

function renderV2CardButton(card){
  const isSvg=Boolean(card.imageUrl&&card.imageUrl.endsWith(".svg"));
  const thumb=card.imageUrl
    ?`<img class="v2-card-thumb${isSvg?" is-svg":""}" src="${esc(card.imageUrl)}" alt="" loading="lazy">`
    :`<span class="card-orb" style="--planet-color:#8fa8ff"></span>`;
  const tag=(card.category||"card").replace(/_/g," ");
  const magShort=card.metrics?.magnitude!=null?`mag ${String(card.metrics.magnitude).replace(/\s*\(.*$/,"").trim().slice(0,8)}`:"";
  const rightMeta=card.constAbbr||magShort;
  return `<button class="world-card v2-card${selectedCardId===card.id?" is-selected":""}" type="button" data-card-id="${esc(card.id)}" aria-label="Open ${esc(card.name)} card">
    ${thumb}<span class="card-copy"><b>${esc(card.name)}</b><small>${esc(card.subtitle||tag)}</small></span><span class="card-distance">${esc(String(rightMeta))}</span><span class="card-arrow">↗</span></button>`;
}

function drawObjects(){
  drawV2ScopeBar();
  if(currentV2Scope!=="solar"&&v2Cards.length){
    const matches=filteredV2Cards(currentV2Scope);
    const visible=matches.slice(0,180);
    $("#objectCount").textContent=`${matches.length} CARD${matches.length===1?"":"S"}`;
    const badge=$("#objectCountBadge");if(badge)badge.textContent=String(matches.length);
    if(!visible.length){$("#objectGrid").innerHTML=`<div class="rail-empty">Nothing found. Try another search.</div>`;return;}
    $("#objectGrid").innerHTML=visible.map(renderV2CardButton).join("")+(matches.length>visible.length?`<div class="rail-empty">Showing first ${visible.length} of ${matches.length}. Type more letters to see fewer.</div>`:"");
    $("#objectGrid").querySelectorAll("[data-card-id]").forEach(btn=>btn.addEventListener("click",()=>selectCardById(btn.dataset.cardId)));
    return;
  }
  const found=filteredObjects();
  const extraNeedle=searchText.trim().length>=2&&v2Cards.length?filteredV2Cards("all").slice(0,24):[];
  const totalCount=found.length+extraNeedle.length;
  $("#objectCount").textContent=`${found.length} OBJECT${found.length===1?"":"S"}${extraNeedle.length?` · +${extraNeedle.length} CARDS`:""}`;
  const badge=$("#objectCountBadge");if(badge)badge.textContent=String(totalCount);
  if(!found.length&&!extraNeedle.length){$("#objectGrid").innerHTML=`<div class="rail-empty">Nothing found. Try another search.</div>`;return;}
  const solarHtml=found.map(body=>{
    const position=positions.get(body.id);
    const bodyImages={earth:"earth.jpg",mercury:"mercury.jpg",venus:"venus.jpg",moon:"moon.jpg",mars:"mars.jpg",jupiter:"jupiter.jpg",saturn:"saturn.jpg",uranus:"uranus.jpg",neptune:"neptune.jpg",pluto:"pluto.jpg"};
    const map=bodyImages[body.id]?`/data/openspace-0.22.1/sync/http/userinterface_maps/1/${bodyImages[body.id]}`:"";
    return`<button class="world-card solar-card${selectedId===body.id?" is-selected":""}" style="--card-map:${map?`url('${map}')`:"none"}" type="button" data-id="${esc(body.id)}" aria-label="Open ${esc(body.name)} details">
      <span class="card-orb" style="--planet-color:${esc(body.color)}${body.imageUrl?`;background-image:url(${esc(body.imageUrl)})`:""}"></span><span class="card-copy"><b>${esc(body.name)}</b><small>${esc(body.kind)}</small></span><span class="card-distance">${position?distanceLabel(position.distanceAu):"—"}</span><span class="card-arrow">↗</span></button>`;
  }).join("");
  const extraHtml=extraNeedle.length
    ?`<div class="rail-empty" style="text-align:left;padding:6px 4px;font-size:10px;letter-spacing:.08em">More with that name</div>`+extraNeedle.map(renderV2CardButton).join("")
    :"";
  $("#objectGrid").innerHTML=solarHtml+extraHtml;
  $("#objectGrid").querySelectorAll(".world-card[data-id]").forEach(button=>button.addEventListener("click",()=>selectObject(button.dataset.id)));
  $("#objectGrid").querySelectorAll("[data-card-id]").forEach(button=>button.addEventListener("click",()=>selectCardById(button.dataset.cardId)));
  updateDistanceMeter();
}

function formatCosmicDistance(point){
  if(Number.isFinite(point.distanceMpc)){
    return point.distanceMpc>=10?`${point.distanceMpc.toFixed(1)} Mpc`:`${point.distanceMpc.toFixed(2)} Mpc`;
  }
  if(Number.isFinite(point.distanceLy)){
    if(point.distanceLy>=1e6)return`${(point.distanceLy/1e6).toFixed(1)} Mly`;
    return`${point.distanceLy.toFixed(1)} ly`;
  }
  return currentUniverseUnits;
}

function renderExploreCards(records,kind){
  const rail=$("#objectRail"),title=$("#railTitle");
  title.textContent=kind==="satellite"?"Earth orbit · local collection":`Explore ${$("#universeDataset").selectedOptions[0]?.textContent||"the catalog"}`;
  const sorted=kind==="satellite"
    ?[...records].sort((a,b)=>(/^(ISS|CSS) \(|TIANGONG|^HST$/i.test(b.name||"")?1:0)-(/^(ISS|CSS) \(|TIANGONG|^HST$/i.test(a.name||"")?1:0))
    :[...records].sort((a,b)=>(b.properName?1:0)-(a.properName?1:0));
  const cards=sorted.slice(0,120);
  $("#objectGrid").innerHTML=cards.map((point,index)=>{
    const name=point.properName||point.displayName||point.name||point.id||`${kind} ${index+1}`;
    const type=point.catalogLabel||(kind==="satellite"?(point.group||"Earth satellite"):currentUniverseCatalog.replaceAll("-"," "));
    const detail=kind==="satellite"?`${point.altitudeKm.toFixed(0)} km`:formatCosmicDistance(point);
    const map=kind==="satellite"?"/data/openspace-0.22.1/sync/http/earth_textures/2/earth_bluemarble.jpg":"/data/openspace-0.22.1/sync/http/milkyway_textures/2/DarkUniverse_mellinger_4k.jpg";
    return `<button class="world-card explore-card ${kind}-card" style="--card-map:url('${map}')" type="button" data-index="${index}" aria-label="Focus ${esc(name)} · ${esc(type)}"><span class="card-orb"></span><span class="card-copy"><b>${esc(name)}</b><small>${esc(type)}</small></span><span class="card-distance">${esc(detail)}</span><span class="card-arrow">↗</span></button>`;
  }).join("")||`<div class="rail-empty">No objects match this view.</div>`;
  const count=kind==="satellite"?`${records.length.toLocaleString()} SATELLITES`:`${records.length.toLocaleString()} CATALOG RECORDS`;
  $("#objectCount").textContent=count;
  const badge=$("#objectCountBadge");if(badge)badge.textContent=records.length>=1000?`${(records.length/1000).toFixed(0)}k`:String(records.length);
  $("#objectGrid").querySelectorAll(".explore-card").forEach(button=>button.addEventListener("click",()=>{
    const point=cards[Number(button.dataset.index)];if(!point)return;
    if(kind==="satellite")sceneView?.focusSatelliteRecord(point);else sceneView?.focusUniverseRecord(point);
    selectPoint(point);
  }));
}

function populateUniverseObjectSelector(records){
  const select=$("#universeObjectSelect");if(!select)return;
  const named=records.filter(r=>(r.properName||r.displayName||r.name)&&!/^(Point|Catalog|Object|Milky Way point) /i.test(r.properName||r.displayName||r.name||""));
  universeNamedRecords=named.slice(0,2500);
  if(!universeNamedRecords.length){
    select.innerHTML=`<option value="">No named objects in selection</option>`;
    return;
  }
  select.innerHTML=`<option value="">Choose object name (${universeNamedRecords.length.toLocaleString()})…</option>`+
    universeNamedRecords.map((item,idx)=>{
      const title=item.properName||item.displayName||item.name;
      const dist=formatCosmicDistance(item);
      return `<option value="${idx}">${esc(title)} · ${esc(dist)}</option>`;
    }).join("");
}

function populateSatelliteSelector(records){
  const select=$("#satelliteObjectSelect");if(!select)return;
  const sorted=[...records].sort((a,b)=>(/^(ISS|CSS) \(|TIANGONG|^HST$/i.test(b.name||"")?1:0)-(/^(ISS|CSS) \(|TIANGONG|^HST$/i.test(a.name||"")?1:0));
  const list=sorted.slice(0,500);
  select.innerHTML=`<option value="">Choose satellite (${records.length.toLocaleString()})…</option>`+
    list.map(sat=>`<option value="${esc(sat.id)}">${esc(sat.name)} · ${sat.altitudeKm.toFixed(0)} km</option>`).join("");
}

function satelliteCountryName(){
  const select=$("#satelliteCountry");
  return select?.value?select.selectedOptions[0]?.dataset.name||"":"";
}

// The counts follow the chosen orbit group and search; a chosen country stays listed even with none in it.
function populateSatelliteCountries(places=[]){
  const select=$("#satelliteCountry");if(!select)return;
  const chosen=select.value,chosenName=satelliteCountryName();
  if(chosen&&!places.some(place=>place.id===chosen))places=[...places,{id:chosen,name:chosenName||chosen,kind:"country",count:0}];
  const option=place=>`<option value="${esc(place.id)}" data-name="${esc(place.name)}">${esc(place.name)} (${place.count.toLocaleString()})</option>`;
  const group=(label,kind)=>{const list=places.filter(place=>place.kind===kind);return list.length?`<optgroup label="${label}">${list.map(option).join("")}</optgroup>`:"";};
  select.innerHTML=`<option value="">All countries</option>`+group("Countries","country")+group("Organisations and companies","organisation")+places.filter(place=>place.kind==="none").map(option).join("");
  select.value=chosen;
}

async function loadUniverseNames(catalog=currentUniverseCatalog,query=""){
  const gen=++universeNamesGeneration;
  try{
    const params=new URLSearchParams({catalog,limit:"2500"});
    if(query.trim())params.set("q",query.trim());
    const response=await fetch(`/api/openspace/universe-names?${params}`);
    if(!response.ok)return;
    const payload=await response.json();
    if(gen!==universeNamesGeneration||currentMode!=="universe"||currentUniverseCatalog!==catalog)return;
    if(payload.items?.length)populateUniverseObjectSelector(payload.items);
  }catch{}
}

function updateDistanceMeter(){
  const from=$("#distanceFrom"),to=$("#distanceTo"),output=$("#distanceReadout");if(!from||!to||!output)return;
  const options=atlasObjects.map(body=>`<option value="${esc(body.id)}">${esc(body.name)}</option>`).join("");
  if(from.options.length!==atlasObjects.length){from.innerHTML=options;to.innerHTML=options;from.value="earth";to.value="mars";}
  const a=positions.get(from.value),b=positions.get(to.value);
  if(!a||!b){output.textContent="Apply an epoch to measure distance";return;}
  const au=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  output.textContent=`${au.toFixed(6)} AU · ${(au*149597870.7).toLocaleString(undefined,{maximumFractionDigits:0})} km`;
}

function factStatus(status){return status==="estimated"?"estimated":status==="modelled"?"calculated":status==="catalogued"?"from a catalogue":"measured";}

// Nobody has come close enough to see these worlds: they wear the map of another one (PLANET_MAPS in scene.js).
const GUESSED_SURFACE=new Set(["orcus","haumea","quaoar","makemake","gonggong","eris","sedna"]);
/** The planets are far too small to see at their true size between the orbits. The card says how much larger each one is drawn. */
function drawnLarger(body){
  const shown=currentMode==="solar"&&sceneView?.realSize(body.id);
  if(!shown||!body.radiusKm)return "";
  const times=shown*149597870.7/body.radiusKm,round=10**Math.max(0,Math.floor(Math.log10(times))-1);
  return `Drawn about ${(Math.round(times/round)*round).toLocaleString("en-US")} times larger than it is, so that you can see it.${body.id==="sun"||body.id==="moon"?"":" Its distance from the Sun is true."}`;
}

function renderDetails(body){
  if(!body)return;
  const position=positions.get(body.id);
  const observing=position?.observing;
  const catalogId=body.horizons.replace(/^DES=/,"").replace(/;$/,"");
  const facts=body.facts.map(([label,value,status])=>`<div class="fact-row"><span>${esc(label)}</span><span class="fact-value">${esc(value)}<small>${factStatus(status)}</small></span></div>`).join("");
  const distanceAu=position?.distanceAu??body.distanceAu;
  const radiusKm=body.radiusKm;
  const stats=[
    ["Radius",Number.isFinite(radiusKm)?`${formatNumber(radiusKm)} km`:null],
    ["Diameter",Number.isFinite(radiusKm)?`${formatNumber(radiusKm*2)} km`:null],
    ["Mass",Number.isFinite(body.massKg)?formatMass(body.massKg):null],
    ["Surface gravity",Number.isFinite(body.gravity)?`${formatNumber(body.gravity,2)} m/s²`:null],
    ["Day length",Number.isFinite(body.dayHours)&&body.dayHours>0?`${formatNumber(body.dayHours,2)} hours`:null],
    ["Orbital period",Number.isFinite(body.yearDays)&&body.yearDays>0?`${formatNumber(body.yearDays,1)} days`:null],
    ["Mean temperature",Number.isFinite(body.tempC)?`${formatNumber(body.tempC)} °C`:null],
    ["Moons",Number.isFinite(body.moons)?formatNumber(body.moons):null],
    ["Brightness (magnitude)",Number.isFinite(body.magnitude)?formatNumber(body.magnitude,2):null],
    ["From the Sun",Number.isFinite(distanceAu)?`${distanceLabel(distanceAu)} · ${formatNumber(distanceAu*149597870.7)} km`:null],
  ].filter(([,value])=>value!==null);
  const statsMarkup=stats.map(([label,value])=>`<div class="detail-stat"><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join("");
  const moment=Date.parse(`${positionsEpoch}Z`),day=observing&&Number.isFinite(moment)?window.__antarikshaDayOf?.(body.id,moment):null;      // the same numbers as the window "When does it rise?"
  const riseSet=observing?`<div class="detail-riseset">
      <div><span>Rises</span><b>${esc(day?.rise??observing.rise)}</b><em>${esc(observing.status)}</em></div>
      <div><span>Highest</span><b>${esc(day?.top??observing.transit)}</b><em>${esc(day?.high??observing.transitAltitude)}° alt</em></div>
      <div><span>Sets</span><b>${esc(day?.set??observing.set)}</b><em>${esc(observing.altitude)}° now</em></div>
      <div><span>Direction</span><b>${esc(observing.azimuth)}°</b><em>RA ${esc(observing.ra)}°</em></div>
    </div><p class="detail-note">${day?`For ${esc(observerLabel())} on ${esc(day.day)}, by the clock of this PC.`:`For ${esc(observerLabel())} · ${esc(positionsEpoch||"—")} UTC.`}</p>`
    :`<p class="detail-note">Rise and set are not available for this record. Choose a planet or the Moon, then apply a UTC epoch to compute them for ${esc(observerLabel())}.</p>`;
  const v2Card=v2CardForSolarId(body.id);
  const heroUrl=v2Card?.imageUrl||body.imageUrl;
  const heroIsSvg=Boolean(heroUrl&&heroUrl.endsWith(".svg"));
  const heroTag=v2Card?.imageUrl
    ?(v2Card.mediaMetadata?.title||v2Card.name)
    :(body.imageUrl?(GUESSED_SURFACE.has(body.id)?"No photo yet":"Map of its surface"):"No surface map");
  const honest=[GUESSED_SURFACE.has(body.id)?"No photo of its surface yet. What you see here is a guess: the map of another world.":"",drawnLarger(body)].filter(Boolean).join(" ");
  const hero=heroUrl
    ?`<div class="detail-hero${heroIsSvg?" is-svg":""}"><img src="${esc(heroUrl)}" alt="${esc(body.name)} imagery" loading="lazy"><span class="detail-hero-shade"></span><span class="detail-hero-tag">${esc(heroTag)}</span></div>`
    :`<div class="detail-hero" aria-hidden="true"><span class="detail-hero-shade"></span><span class="detail-hero-tag">No surface map</span></div>`;
  const mediaCredit=v2Card?.imageUrl
    ?`<div class="detail-media-credit"><span>${esc(v2Card.mediaMetadata?.credit||"NASA / JPL-Caltech")}</span><span class="detail-license-pill">${esc(formatLicenseLabel(v2Card.mediaMetadata))}</span></div>`
    :"";
  const extraFacts=Array.isArray(v2Card?.keyFacts)&&v2Card.keyFacts.length
    ?`<div class="detail-section"><h3>More about it</h3>${v2Card.keyFacts.map(f=>`<div class="fact-row"><span>${esc(typeof f==="string"?f:f.label||"Note")}</span>${typeof f==="object"&&f.value?`<span class="fact-value">${esc(f.value)}</span>`:""}</div>`).join("")}</div>`
    :"";
  const relatedChips=Array.isArray(v2Card?.relatedIds)&&v2Card.relatedIds.length
    ?v2Card.relatedIds.map(rid=>v2CardsById.get(rid)).filter(Boolean).slice(0,8)
    :[];
  const relatedMarkup=relatedChips.length
    ?`<div class="detail-section"><h3>See also</h3><div class="detail-chip-row">${relatedChips.map(rc=>`<button type="button" class="detail-chip" data-jump-card="${esc(rc.id)}">${esc(rc.name)}</button>`).join("")}</div></div>`
    :"";
  const vector=position?`<strong>From the Sun, along the plane of Earth's orbit</strong><br>X&nbsp; ${position.x.toFixed(6)} au<br>Y&nbsp; ${position.y.toFixed(6)} au<br>Z&nbsp; ${position.z.toFixed(6)} au<br>Sun distance&nbsp; ${distanceLabel(position.distanceAu)}<small class="vector-note">${esc(position.method)}. Orbital distances are linear in AU. Planet display sizes are enlarged for clarity.${body.id==="moon"?" The Moon marker is offset as a callout; the listed coordinates remain unshifted.":""}</small>`:`<strong>No position</strong><br>No local model position for this object at this epoch.`;
  const sources=body.sources.map(([name,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)} <span>↗</span></a>`).join("");
  const images=`https://images.nasa.gov/search?q=${encodeURIComponent(body.name)}`;
  $("#detailContent").innerHTML=`<div class="detail-world"><span class="detail-orb" style="--planet-color:${esc(body.color)}">${esc(body.symbol)}</span><div><h2>${esc(body.name)}</h2><span class="detail-type">${esc(body.kind)}</span><small class="catalog-id">JPL number ${esc(catalogId)}</small></div></div>
    <p class="detail-description">${esc(v2Card?.about||body.about)}</p>
    ${hero}
    ${mediaCredit}
    ${honest?`<p class="detail-note" data-honest>${esc(honest)}</p>`:""}
    <div class="detail-funfact"><b>Did you know</b>${esc(v2Card?.funFact||body.funFact||"Open the local data library to trace this object's source record.")}</div>
    <div class="detail-section"><h3>Size and weight</h3><div class="detail-stats">${statsMarkup}</div></div>
    <div class="detail-section"><h3>Rises and sets <span>${esc(observerLabel())}</span></h3>${riseSet}</div>
    <div class="detail-section"><h3>In short</h3>${facts}</div>
    ${extraFacts}
    ${relatedMarkup}
    <div class="detail-section"><h3>Position <span>${esc(positionsEpoch||"—")} UTC</span></h3><div class="vector-box">${vector}<small class="retrieved">Calculated on this PC, ${calculatedAt?niceDate(calculatedAt):"not available"} UTC<br>Orbit data of ${esc(parameterSnapshotDate||"—")}</small></div></div>
    <div class="detail-section"><h3>Where the numbers come from</h3><div class="detail-links">${sources}<a href="https://ssd.jpl.nasa.gov/planets/approx_pos.html" target="_blank" rel="noopener noreferrer">JPL planetary element table <span>↗</span></a><a href="https://ssd-api.jpl.nasa.gov/doc/sbdb.html" target="_blank" rel="noopener noreferrer">JPL Small-Body Database docs <span>↗</span></a></div></div>
    <div class="detail-section"><h3>More pictures</h3><div class="image-link"><p>High-resolution NASA imagery and OpenSpace surface maps are bundled locally. This saved NASA search opens when you are online.</p><a href="${images}" target="_blank" rel="noopener noreferrer">Search ${esc(body.name)} images ↗</a></div></div>`;
  $("#detailContent").querySelectorAll("[data-jump-card]").forEach(btn=>btn.addEventListener("click",()=>selectCardById(btn.dataset.jumpCard)));
}

function renderCardDetails(card,extraStar=null){
  if(!card&&!extraStar)return;
  const title=card?.name||extraStar?.name||"Catalog Star";
  const subtitle=card?.subtitle||(extraStar?`${extraStar.constAbbr||"Sky"} Star · mag ${Number(extraStar.mag??0).toFixed(2)}`:"Cosmic Encyclopedia");
  const categoryLabel=(card?.category||"star").replace(/_/g," ").toUpperCase();
  const isSvg=Boolean(card?.imageUrl&&card.imageUrl.endsWith(".svg"));
  const heroUrl=card?.imageUrl||"/data/openspace-0.22.1/sync/http/milkyway_textures/2/DarkUniverse_mellinger_4k.jpg";
  const heroTag=card?.imageUrl?(card.mediaMetadata?.title||card.name):"Sky picture: Axel Mellinger";
  const creditText=card?.imageUrl?(card.mediaMetadata?.credit||(isSvg?"IAU / Delporte Boundary Atlas":"NASA Image Library")):"Mellinger Optical Sky Survey";
  const licText=card?.imageUrl?formatLicenseLabel(card.mediaMetadata):"OpenSpace Bundled";
  const ra=Number.isFinite(extraStar?.ra)?extraStar.ra:card?.sky?.ra;
  const dec=Number.isFinite(extraStar?.dec)?extraStar.dec:card?.sky?.dec;
  const mag=Number.isFinite(extraStar?.mag)?extraStar.mag:card?.sky?.mag;
  const starBanner=extraStar&&card&&card.category==="constellation"&&extraStar.name
    ?`<div class="detail-funfact" style="margin-bottom:10px"><b>The star you picked</b>${esc(extraStar.name)} · Mag ${Number(extraStar.mag??0).toFixed(2)} · RA ${formatRa(extraStar.ra)} · Dec ${extraStar.dec>=0?"+":""}${Number(extraStar.dec).toFixed(2)}°</div>`
    :"";
  const metricPairs=Object.entries(card?.metrics||{}).filter(([,v])=>v!==null&&v!==undefined&&v!=="");
  if(Number.isFinite(mag)&&!metricPairs.some(([k])=>/mag/i.test(k)))metricPairs.unshift(["Brightness (magnitude)",Number(mag).toFixed(2)]);
  if(Number.isFinite(ra))metricPairs.push(["Right ascension",`${formatRa(ra)} · ${ra.toFixed(2)}°`]);
  if(Number.isFinite(dec))metricPairs.push(["Declination",`${dec>=0?"+":""}${dec.toFixed(2)}°`]);
  if(card?.constAbbr)metricPairs.push(["IAU Abbreviation",card.constAbbr]);
  const statsMarkup=metricPairs.map(([k,v])=>`<div class="detail-stat"><span>${esc(k.replace(/([A-Z])/g," $1").trim())}</span><b>${esc(String(v))}</b></div>`).join("");
  const factsMarkup=Array.isArray(card?.keyFacts)&&card.keyFacts.length
    ?`<div class="detail-section"><h3>Facts</h3>${card.keyFacts.map(f=>`<div class="fact-row"><span>${esc(typeof f==="string"?f:f.label||"Fact")}</span>${typeof f==="object"&&f.value?`<span class="fact-value">${esc(f.value)}</span>`:""}</div>`).join("")}</div>`
    :"";
  const starsList=(card?.memberStars||v2SkyCatalog?.constellationStars?.[card?.constAbbr]||[]).slice(0,14);
  const memberStarsMarkup=starsList.length
    ?`<div class="detail-section"><h3>Its stars (${starsList.length})</h3><div class="detail-chip-row">${starsList.map(st=>`<button type="button" class="detail-chip" data-jump-star-id="${esc(String(st.id))}" data-jump-card="${esc(st.cardId||card?.id||"")}" data-ra="${esc(String(st.ra))}" data-dec="${esc(String(st.dec))}" data-mag="${esc(String(st.mag??""))}" data-name="${esc(st.name)}" data-abbr="${esc(card?.constAbbr||st.constAbbr||"")}">${esc(st.name)}<small>${Number(st.mag??0).toFixed(1)}</small></button>`).join("")}</div></div>`
    :"";
  const relCards=(card?.relatedIds||[]).map(rid=>v2CardsById.get(rid)).filter(Boolean).slice(0,10);
  const relatedMarkup=relCards.length
    ?`<div class="detail-section"><h3>See also</h3><div class="detail-chip-row">${relCards.map(rc=>`<button type="button" class="detail-chip" data-jump-card="${esc(rc.id)}">${esc(rc.name)}<small>${esc(rc.category.replace(/_/g," "))}</small></button>`).join("")}</div></div>`
    :"";
  const sourcesMarkup=Array.isArray(card?.factSources)&&card.factSources.length
    ?`<div class="detail-section"><h3>Sources</h3><div class="vector-box">${card.factSources.map(s=>esc(String(s))).join(" · ")}</div></div>`
    :"";
  $("#detailContent").innerHTML=`<div class="detail-world"><span class="detail-orb detail-cosmos" style="--planet-color:#a8c8ff"></span><div><h2>${esc(title)}</h2><span class="detail-type">${esc(categoryLabel)}</span><small class="catalog-id">${esc(subtitle)}</small></div></div>
    ${starBanner}
    <p class="detail-description">${esc(card?.about||`${title} in the J2000 bright-star catalog.`)}</p>
    <div class="detail-hero${isSvg?" is-svg":""}"><img src="${esc(heroUrl)}" alt="${esc(title)} visual" loading="lazy"><span class="detail-hero-shade"></span><span class="detail-hero-tag">${esc(heroTag)}</span></div>
    <div class="detail-media-credit"><span>${esc(creditText)}</span><span class="detail-license-pill">${esc(licText)}</span></div>
    ${card?.funFact?`<div class="detail-funfact"><b>Did you know</b>${esc(card.funFact)}</div>`:""}
    ${card?.fieldNote?`<div class="detail-funfact"><b>Good to know</b>${esc(card.fieldNote)}</div>`:""}
    ${statsMarkup?`<div class="detail-section"><h3>Numbers</h3><div class="detail-stats">${statsMarkup}</div></div>`:""}
    ${factsMarkup}
    ${Number.isFinite(ra)&&Number.isFinite(dec)?`<div class="detail-section"><h3>Rises and sets <span>${esc(observerLabel())}</span></h3><div id="pointRiseSet"><p class="detail-note">Computing local rise, transit, and set from J2000 coordinates…</p></div></div>`:""}
    ${memberStarsMarkup}
    ${relatedMarkup}
    ${sourcesMarkup}`;
  $("#detailContent").querySelectorAll("[data-jump-star-id]").forEach(btn=>btn.addEventListener("click",()=>{
    const st={id:Number(btn.dataset.jumpStarId),name:btn.dataset.name,ra:Number(btn.dataset.ra),dec:Number(btn.dataset.dec),mag:Number(btn.dataset.mag),constAbbr:btn.dataset.abbr,cardId:btn.dataset.jumpCard||null};
    selectCardById(st.cardId,st);
  }));
  $("#detailContent").querySelectorAll("[data-jump-card]:not([data-jump-star-id])").forEach(btn=>btn.addEventListener("click",()=>selectCardById(btn.dataset.jumpCard)));
  if(Number.isFinite(ra)&&Number.isFinite(dec))loadPointRiseSet(ra,dec);
}

// The camera stays put for a click in the 3D view (fly=false); lists, search and menus fly there.
let flyToSelected=null;
function setFlyToSelected(fly){flyToSelected=fly;$("#detailGo").hidden=!fly;}

function selectCardById(cardId,extraStar=null,fly=true){
  const mappedSolar=cardId?(v2CardToSolarBody[cardId]||v2CardsById.get(cardId)?.solarBodyId):null;
  if(mappedSolar&&currentMode==="solar"&&atlasObjects.some(o=>o.id===mappedSolar)){
    selectedCardId=cardId;
    selectObject(mappedSolar,fly);
    return;
  }
  const card=cardId?(v2CardsById.get(cardId)||null):null;
  if(!card&&!extraStar)return;
  selectedCardId=card?.id||null;
  selectedId=null;
  sceneView?.setSelection(null);
  const ra=Number.isFinite(extraStar?.ra)?extraStar.ra:card?.sky?.ra;
  const dec=Number.isFinite(extraStar?.dec)?extraStar.dec:card?.sky?.dec;
  if(Number.isFinite(ra)&&Number.isFinite(dec)&&sceneView?.skyDirectionForRaDec){
    const dir=sceneView.skyDirectionForRaDec(ra,dec);
    const go=()=>sceneView.focusSkyDirection(dir,extraStar?.name||card?.name||"Object");
    sceneView.markSkyDirection(dir);
    setFlyToSelected(go);
    if(fly)go();
  }else setFlyToSelected(null);
  renderCardDetails(card,extraStar);
  drawObjects();
  window.dispatchEvent(new CustomEvent("antariksha:select",{detail:extraStar&&!card?{kind:"star",name:extraStar.name,typeLabel:"Star",point:{mag:extraStar.mag}}:{kind:"card",cardId:card?.id||null,name:extraStar?.name||card?.name}}));
  detailPanel.classList.add("open");detailPanel.setAttribute("aria-hidden","false");
  openOrbWindow("inspector");
}

function selectObject(id,fly=true){
  const body=atlasObjects.find(item=>item.id===id);if(!body)return;
  selectedId=id;selectedCardId=v2CardForSolarId(id)?.id||null;sceneView?.setSelection(id);setFlyToSelected(()=>sceneView?.focus(id));if(fly)flyToSelected();renderDetails(body);drawObjects();
  window.dispatchEvent(new CustomEvent("antariksha:select",{detail:{kind:"body",id,cardId:selectedCardId,name:body.name,category:body.kind,about:body.about}}));
  if(layerPreferences.trajectory)loadSelectedTrajectory(id);
  updateTextureDetailNote();
  detailPanel.classList.add("open");detailPanel.setAttribute("aria-hidden","false");
  openOrbWindow("inspector");
}
function closeDetails(){picked=null;setFlyToSelected(null);detailPanel.classList.remove("open");detailPanel.setAttribute("aria-hidden","true");selectedId=null;selectedCardId=null;sceneView?.setSelection(null);sceneView?.setTrajectory(null);sceneView?.setSelectedSatelliteOrbit(null);closeOrbWindow("inspector");drawObjects();window.dispatchEvent(new CustomEvent("antariksha:deselect"));}

function saveOrbitPrefs(){try{localStorage.setItem(ORBIT_PREF_KEY,JSON.stringify(orbitPrefs));}catch{}}
function pushOrbitPrefs(){
  sceneView?.setLayer("orbits",orbitPrefs.all);
  sceneView?.setLayer("trajectory",layerPreferences.trajectory);
  sceneView?.setOrbitVisibility?.({categories:orbitPrefs.categories,hidden:orbitPrefs.hidden});
}
function applyOrbitPrefs(){
  const wasOn=layerPreferences.orbits;
  layerPreferences.orbits=orbitPrefs.all;
  saveOrbitPrefs();pushOrbitPrefs();
  if(orbitPrefs.all&&!wasOn){
    if(currentMode==="solar")loadOrbitPaths();
    if(currentMode==="satellites"&&layerPreferences.satelliteOrbits)loadSatelliteOrbits();
  }
  syncOrbitControls();syncSpaceDock();
}
function setAllOrbits(enabled){orbitPrefs.all=Boolean(enabled);applyOrbitPrefs();}
function renderOrbitControls(mode=currentMode){
  const section=$("#orbitSection");if(!section)return;
  const groups=ORBIT_GROUPS.filter(g=>g.modes.includes(mode));
  section.hidden=!groups.length;if(!groups.length)return;
  const hidden=new Set(orbitPrefs.hidden);
  $("#orbitCategories").innerHTML=groups.map(g=>`<label class="layer-option"><input type="checkbox" data-orbit-cat="${g.id}" ${orbitPrefs.categories[g.id]!==false?"checked":""}><span>${esc(g.label)}</span></label>`).join("");
  const withItems=groups.filter(g=>g.items.length);
  $("#orbitObjectsWrap").hidden=!withItems.length;
  $("#orbitObjectList").innerHTML=withItems.map(g=>`<div class="orbit-object-group" data-orbit-group="${g.id}"><div class="orbit-object-head">${esc(g.label)}</div><div class="layer-options">${g.items.map(([id,label])=>`<label class="layer-option"><input type="checkbox" data-orbit-obj="${id}" ${hidden.has(id)?"":"checked"}><span>${esc(label)}</span></label>`).join("")}</div></div>`).join("");
  syncOrbitControls();
}
function syncOrbitControls(){
  const all=$("#orbitAll");if(all)all.checked=orbitPrefs.all;
  const section=$("#orbitSection");if(section)section.classList.toggle("orbits-off",!orbitPrefs.all);
  document.querySelectorAll("#orbitObjectList [data-orbit-group]").forEach(group=>group.classList.toggle("is-muted",orbitPrefs.categories[group.dataset.orbitGroup]===false));
}
function initOrbitControls(){
  const section=$("#orbitSection");if(!section||section.dataset.bound)return;section.dataset.bound="1";
  $("#orbitAll")?.addEventListener("change",event=>{setAllOrbits(event.target.checked);announce(orbitPrefs.all?"Orbits shown.":"All orbits hidden.");});
  section.addEventListener("change",event=>{
    const input=event.target;
    if(input.dataset.orbitCat){orbitPrefs.categories[input.dataset.orbitCat]=input.checked;if(input.checked&&!orbitPrefs.all)orbitPrefs.all=true;applyOrbitPrefs();}
    else if(input.dataset.orbitObj){const id=input.dataset.orbitObj;const set=new Set(orbitPrefs.hidden);if(input.checked){set.delete(id);const g=ORBIT_GROUPS.find(group=>group.items.some(([itemId])=>itemId===id));if(g)orbitPrefs.categories[g.id]=true;if(!orbitPrefs.all)orbitPrefs.all=true;}else set.add(id);orbitPrefs.hidden=[...set];applyOrbitPrefs();renderOrbitControls();}
  });
  section.addEventListener("click",event=>{
    const button=event.target.closest("[data-orbit-bulk]");if(!button)return;
    const on=button.dataset.orbitBulk==="on";
    const groups=ORBIT_GROUPS.filter(g=>g.modes.includes(currentMode));
    const ids=groups.flatMap(g=>g.items.map(([id])=>id));
    const set=new Set(orbitPrefs.hidden);ids.forEach(id=>on?set.delete(id):set.add(id));orbitPrefs.hidden=[...set];
    if(on){groups.forEach(g=>orbitPrefs.categories[g.id]=true);orbitPrefs.all=true;}
    applyOrbitPrefs();renderOrbitControls();
  });
}

const missionsApi=()=>window.__antarikshaMissions;
function saveTrajectoryPrefs(){try{localStorage.setItem(TRAJ_PREF_KEY,JSON.stringify(trajectoryPrefs));}catch{}}
function applyTrajectoryPrefs(){
  const want=trajectoryPrefs.all&&trajectoryPrefs.selected;
  const changed=want!==layerPreferences.trajectory;
  layerPreferences.trajectory=want;sceneView?.setLayer("trajectory",want);
  if(changed){if(want)loadSelectedTrajectory();else sceneView?.setTrajectory(null);}
  saveTrajectoryPrefs();missionsApi()?.setMaster(trajectoryPrefs.all);
  renderTrajectoryControls();syncSpaceDock();
}
function renderTrajectoryControls(mode=currentMode){
  const section=$("#trajectorySection");if(!section)return;
  section.hidden=mode!=="solar";
  const all=$("#trajectoryAll");if(all)all.checked=trajectoryPrefs.all;
  const sel=$("#trajectorySelected");if(sel)sel.checked=trajectoryPrefs.selected;
  section.classList.toggle("orbits-off",!trajectoryPrefs.all);
  const api=missionsApi(),list=api?.list||[];
  $("#trajectoryMissionsWrap").hidden=!list.length;
  $("#trajectoryMissionCount").textContent=list.length?`${api.onCount} of ${list.length} on`:"";
  const box=$("#trajectoryMissionList"),sig=list.map(m=>m.id).join("|");
  if(box.dataset.sig!==sig){
    box.dataset.sig=sig;
    box.innerHTML=list.map(m=>`<label class="layer-option"><input type="checkbox" data-traj-mission="${esc(m.id)}"><span><i class="traj-swatch" style="--tc:${esc(m.color||"#68ecd0")}" aria-hidden="true"></i>${esc(m.name)}</span></label>`).join("");
  }
  box.querySelectorAll("[data-traj-mission]").forEach(input=>{input.checked=Boolean(api?.isOn(input.dataset.trajMission));});
}
function initTrajectoryControls(){
  const section=$("#trajectorySection");if(!section||section.dataset.bound)return;section.dataset.bound="1";
  section.addEventListener("change",event=>{
    const input=event.target;
    if(input.id==="trajectoryAll"){trajectoryPrefs.all=input.checked;applyTrajectoryPrefs();announce(trajectoryPrefs.all?"Trajectories shown.":"All trajectories hidden.");}
    else if(input.id==="trajectorySelected"){trajectoryPrefs.selected=input.checked;if(input.checked)trajectoryPrefs.all=true;applyTrajectoryPrefs();}
    else if(input.dataset.trajMission){if(input.checked)trajectoryPrefs.all=true;missionsApi()?.setOn(input.dataset.trajMission,input.checked);applyTrajectoryPrefs();}
  });
  section.addEventListener("click",event=>{
    const button=event.target.closest("[data-traj-bulk]");if(!button)return;
    const on=button.dataset.trajBulk==="on";
    if(on)trajectoryPrefs.all=true;
    missionsApi()?.setAll(on);applyTrajectoryPrefs();
  });
}
// The Spacecraft missions panel can switch trajectories too: keep the Options section in step.
window.addEventListener("antariksha:missions",event=>{
  const master=event.detail?.master;
  if(typeof master==="boolean"&&master!==trajectoryPrefs.all){trajectoryPrefs.all=master;applyTrajectoryPrefs();return;}
  renderTrajectoryControls();
});

async function loadOrbitPaths(epoch=$("#epochInput").value){
  const generation=++orbitRequestGeneration;if(!layerPreferences.orbits||!epoch)return;
  try{
    const params=new URLSearchParams({epoch:epoch,samples:"180"});const response=await fetch("/api/orbits?"+params);const payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"Orbit paths unavailable.");
    if(generation===orbitRequestGeneration)sceneView?.setOrbitTraces(payload.paths);
  }catch(error){if(generation===orbitRequestGeneration)console.warn("Could not load local orbit paths:",error.message);}
}

async function loadConstellations(){
  try{const response=await fetch("/api/openspace/constellations");const payload=await response.json();if(response.ok)sceneView?.setConstellationLines(payload);}
  catch(error){announce(`Constellation boundaries unavailable: ${error.message}`);}
}

async function loadSelectedTrajectory(id=selectedId){
  const generation=++trajectoryRequestGeneration;if(!id||!layerPreferences.trajectory||currentMode!=="solar")return;
  const epoch=readEpochDate().toISOString().slice(0,16),model=$("#positionModel").value||"spice",days=$("#trajectoryWindow").value||"365";
  try{
    const params=new URLSearchParams({epoch:epoch,id:id,model:model,days:days,samples:"120"});const response=await fetch("/api/trajectory?"+params);const payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"Trajectory unavailable.");
    if(generation===trajectoryRequestGeneration)sceneView?.setTrajectory(payload);
  }catch(error){if(generation===trajectoryRequestGeneration)announce(error.message);}
}

let pointRiseSetGeneration=0;

/** What a satellite is, in plain words. */
function satelliteWords(point){
  const what={com:"carries phone, internet or TV signals",img:"takes pictures of Earth",met:"watches the weather",nav:"helps receivers on the ground find their way",sci:"does science",tech:"tests new technology",sig:"listens or warns early",crew:"is a station or a ship on its way to one"}[point.use];
  const home=satellitePlaces?.find(p=>(point.places||[]).includes(p.id))?.name||point.owner;
  const turn=Number.isFinite(point.periodMinutes)?point.periodMinutes<200?`${Math.round(point.periodMinutes)} minutes`:`${formatNumber(point.periodMinutes/60,1)} hours`:"";
  return `${what?`It ${what}. `:""}${home?`Owner: ${home}. `:""}Now it is ${Math.round(point.altitudeKm).toLocaleString("en-US")} km up${turn?` and goes round the Earth once in ${turn}`:""}.`;
}
let picked=null;      // the last star, galaxy or satellite whose card was opened
function selectPoint(point){
  picked=point;
  const isSatellite=Number.isFinite(point.latitude)&&Number.isFinite(point.longitude);
  setFlyToSelected(()=>isSatellite?sceneView?.focusSatelliteRecord(point):sceneView?.focusUniverseRecord(point));
  const title=point.properName||point.name||point.id||"Catalog object";
  const typeLabel=point.catalogLabel||(isSatellite?"Earth-orbiting object":currentUniverseCatalog.replaceAll("-"," "));
  const galactocentric=point.frame==="Galactocentric"||currentUniverseCatalog==="milky-way";
  const ra=Number.isFinite(point.ra)?point.ra:null;
  const dec=Number.isFinite(point.dec)?point.dec:null;
  const distance=isSatellite
    ?`${formatNumber(point.altitudeKm,1)} km altitude`
    :Number.isFinite(point.distanceMpc)
      ?`${formatNumber(point.distanceMpc,2)} Mpc · ${formatNumber(point.distanceLy/1e6,2)} Mly`
      :Number.isFinite(point.distanceLy)
        ?`${formatNumber(point.distanceLy,2)} ly`
        :`${esc(currentUniverseUnits)} catalog coordinates`;
  const heroImage=isSatellite?"/data/openspace-0.22.1/sync/http/earth_textures/2/earth_bluemarble.jpg":"/data/openspace-0.22.1/sync/http/milkyway_textures/2/DarkUniverse_mellinger_4k.jpg";
  const discoveryMethods={1:"Radial Velocity",2:"Transit",3:"Direct Imaging",4:"Microlensing",5:"Timing Variations",6:"Astrometry"};
  const stats=[
    ["Catalog",typeLabel],
    ["Distance",distance],
    ["Catalogue numbers",point.identifiers||null],
    ["Parallax",Number.isFinite(point.parallax)?`${formatNumber(point.parallax,3)} ± ${formatNumber(point.parallaxError,3)} mas`:null],
    ["Spectral type",point.spectralType||null],
    ["Surface temperature",Number.isFinite(point.temperature)?`${formatNumber(point.temperature,0)} K`:null],
    ["Speed away from us",Number.isFinite(point.radialVelocity)?`${formatNumber(point.radialVelocity,1)} km/s`:null],
    ["Catalog ID",isSatellite?(point.id?`NORAD ${point.id}`:null):(point.catalogId||currentUniverseCatalog)],
    ["Coordinate frame",!isSatellite?(point.frame||"Galactic"):null],
    ["Brightness (magnitude)",Number.isFinite(point.apparentMagnitude)?formatNumber(point.apparentMagnitude,2):null],
    ["Absolute magnitude",Number.isFinite(point.absoluteMagnitude)?formatNumber(point.absoluteMagnitude,2):null],
    ["Luminosity",Number.isFinite(point.luminosity)?`${formatNumber(point.luminosity,2)} times the Sun`:null],
    ["Colour index",Number.isFinite(point.colorIndex)?formatNumber(point.colorIndex,3):null],
    ["Distance · Mpc",Number.isFinite(point.distanceMpc)?`${formatNumber(point.distanceMpc,3)} Mpc`:null],
    ["Galaxy diameter",Number.isFinite(point.diamKpc)?`${formatNumber(point.diamKpc,1)} kpc`:null],
    ["Distance · parsecs",!Number.isFinite(point.distanceMpc)&&Number.isFinite(point.distancePc)?`${formatNumber(point.distancePc,2)} pc`:null],
    ["Right ascension",Number.isFinite(ra)?`${formatRa(ra)} · ${ra.toFixed(2)}°`:null],
    ["Declination",Number.isFinite(dec)?`${dec>=0?"+":""}${dec.toFixed(2)}°`:null],
    ["Country or owner",isSatellite?point.owner||null:null],
    ["Launched",isSatellite&&point.launched?point.launched:null],
    ["Status",isSatellite&&point.status?point.status:null],
    ["Orbit group",isSatellite?point.group:null],
    ["COSPAR / Object ID",isSatellite&&point.objectId?point.objectId:null],
    ["Sub-satellite point",isSatellite?`${point.latitude.toFixed(2)}°, ${point.longitude.toFixed(2)}°`:null],
    ["Altitude",isSatellite?`${formatNumber(point.altitudeKm,1)} km`:null],
    ["Orbital speed",isSatellite&&Number.isFinite(point.speedKmS)?`${formatNumber(point.speedKmS,2)} km/s`:null],
    ["Orbital period",isSatellite&&Number.isFinite(point.periodMinutes)?`${formatNumber(point.periodMinutes,1)} min`:null],
    ["Inclination",isSatellite&&Number.isFinite(point.inclinationDeg)?`${formatNumber(point.inclinationDeg,2)}°`:null],
    ["Perigee / Apogee",isSatellite&&Number.isFinite(point.perigeeKm)&&Number.isFinite(point.apogeeKm)?`${formatNumber(point.perigeeKm,0)} / ${formatNumber(point.apogeeKm,0)} km`:null],
    ["Eccentricity",isSatellite&&Number.isFinite(point.eccentricity)?point.eccentricity.toFixed(5):null],
    ["RA of asc. node",isSatellite&&Number.isFinite(point.raanDeg)?`${formatNumber(point.raanDeg,2)}°`:null],
    ["Arg of perigee",isSatellite&&Number.isFinite(point.argPerigeeDeg)?`${formatNumber(point.argPerigeeDeg,2)}°`:null],
    ["Element age",isSatellite?`${formatNumber(point.ageHours,1)} hours`:null],
    ["Discovery method",Number.isFinite(point.discoveryMethod)&&point.discoveryMethod>0?(discoveryMethods[point.discoveryMethod]||`Method ${point.discoveryMethod}`):null],
    ["Discovery year",Number.isFinite(point.discoveryYear)&&point.discoveryYear>0?String(point.discoveryYear):null],
    ["Known planets",Number.isFinite(point.planetCount)&&point.planetCount>0?String(point.planetCount):null],
  ].filter(([,value])=>value!==null);
  const statsMarkup=stats.map(([label,value])=>`<div class="detail-stat"><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join("");
  const summary=isSatellite?satelliteWords(point):typeLabel==="Star"?`${point.distanceFrom?`Measured by ESA's ${point.distanceFrom==="Gaia DR4"?"Gaia space telescope (data release 4, December 2026)":"Hipparcos space telescope"}. Its distance is good to ${100*point.parallaxError/point.parallax<.1?"better than 0.1":`about ${formatNumber(100*point.parallaxError/point.parallax,1)}`}%.`:"A catalogued star near the Sun. Its place and luminosity come from the bundled catalogue."}`:`A ${typeLabel.toLowerCase()} record in the local OpenSpace Digital Universe catalogs.`;
  const funFact=point.planetCount?`This system has ${point.planetCount} known planet${point.planetCount===1?"":"s"} in the local catalog.`:Number.isFinite(point.apparentMagnitude)?`The catalog apparent magnitude is ${point.apparentMagnitude.toFixed(2)}; lower values are brighter.` : isSatellite?`At ${Number.isFinite(point.speedKmS)?`${Math.round(point.speedKmS*3600).toLocaleString("en-US")} km/h`:"this speed"} it would cross India from Kanyakumari to Kashmir in ${Number.isFinite(point.speedKmS)?Math.max(1,Math.round(3200/point.speedKmS/60)):7} minutes. The spot under it on the ground is marked in the 3D view.`:"Use the catalogue labels in the 3D view to compare this object with nearby stars, galaxies, and survey points.";
  const riseSetNote=isSatellite
    ?`Worked out with the standard satellite formula (SGP4) from orbit data of CelesTrak that is ${formatNumber(point.ageHours,0)} hours old. The older the data, the less exact the place.`
    :galactocentric
      ?"This Milky Way volume model uses Galactocentric coordinates; Earth rise and set do not apply."
      :"Computing local rise and set from the J2000 Equatorial direction…";
  $("#detailContent").innerHTML=`<div class="detail-world"><span class="detail-orb ${isSatellite?"detail-earth":"detail-cosmos"}" style="--planet-color:${isSatellite?"#84e7c4":"#c9b8ff"}"></span><div><h2>${esc(title)}</h2><span class="detail-type">${esc(typeLabel)}</span></div></div>
    <p class="detail-description">${esc(summary)}</p>
    <div class="detail-hero"><img src="${heroImage}" alt="Local sky survey context" loading="lazy"><span class="detail-hero-shade"></span><span class="detail-hero-tag">${isSatellite?"Earth, NASA":"Sky picture: Axel Mellinger"}</span></div>
    <div class="detail-funfact"><b>Good to know</b>${esc(funFact)}</div>
    <div class="detail-section"><h3>Numbers</h3><div class="detail-stats">${statsMarkup}</div></div>
    ${point.catalogId==="exoplanets"?`<div class="detail-section" id="exoPlanets"><h3>Its planets</h3><p class="detail-note">Reading the measured orbits…</p></div>`:""}
    <div class="detail-section"><h3>${isSatellite?"Orbit":"Rises and sets"} <span>${esc(isSatellite?point.group||"":observerLabel())}</span></h3><div id="pointRiseSet"><p class="detail-note">${riseSetNote}</p></div></div>
    <div class="detail-section"><h3>Source</h3><div class="vector-box">${point.distanceFrom?"ESA/Gaia/DPAC, Gaia DR4, and ESA, Hipparcos (CC BY-NC 3.0 IGO). Files: data/gaia.":"OpenSpace 0.22.1 local data snapshot. See the Data Library for catalog files and attribution."}</div></div>`;
  window.dispatchEvent(new CustomEvent("antariksha:select",{detail:{kind:"point",name:title,typeLabel,satellite:isSatellite,point}}));
  if(point.catalogId==="exoplanets")fillExoPlanets(point,document.getElementById("exoPlanets"));
  detailPanel.classList.add("open");detailPanel.setAttribute("aria-hidden","false");
  openOrbWindow("inspector");
  if(isSatellite)sceneView?.setSelectedSatelliteOrbit(point);
  else{
    sceneView?.setSelectedSatelliteOrbit(null);
    if(!galactocentric&&Number.isFinite(ra)&&Number.isFinite(dec))loadPointRiseSet(ra,dec);
  }
}

/** The planets of another star in words: what is measured, and what the picture only draws. */
async function fillExoPlanets(point,box){
  const system=await exoSystem(point.name);
  if(!box)return;
  const head="<h3>Its planets</h3>",note=text=>`<p class="detail-note">${esc(text)}</p>`;
  if(!system){box.innerHTML=`${head}${note("The orbits of these planets are not in the data on this PC. The picture is only a drawing.")}`;return;}
  const au=value=>`${formatNumber(value,value<.1?3:value<10?2:0)} AU`,year=days=>days<600?`${formatNumber(days,days<10?2:0)} days`:`${formatNumber(days/365.25,1)} years`;
  const rows=system.planets.map(p=>{
    const size=p.earthRadii?`${formatNumber(p.earthRadii,1)} times as wide as Earth${p.sizeMeasured?"":", estimated"}`:"size not known";
    return `<div class="fact-row"><span>${esc(p.name)}</span><span class="fact-value">${esc(p.au?au(p.au):"orbit not known")}<small>${esc([p.periodDays?`year of ${year(p.periodDays)}`:"",size].filter(Boolean).join(", "))}</small></span></div>`;
  }).join("");
  const scale=exoLayout(system,1).scale,zone=greenZone(system.star),unknown=system.planets.some(p=>!p.au);
  const words=[
    scale==="true"?"The orbits are drawn to scale.":scale==="squeezed"?"The orbits are in the right order; the far ones are drawn closer, so that all fit in.":"",
    unknown?"A broken line stands for an orbit that nobody has measured.":"",
    zone?`The green ring, ${au(zone[0])} to ${au(zone[1])}, is where water could be liquid. It is worked out from the star's heat.`:"The green ring is left out, because the star's heat is not known well enough.",
    "Sizes, colours and the tilt of the orbits are only drawn: nobody has seen these planets up close.",
  ].filter(Boolean).join(" ");
  box.innerHTML=`${head}${rows}${note(words)}<p class="detail-note">${esc(system.source)}</p>`;
}

async function loadPointRiseSet(ra,dec){
  const generation=++pointRiseSetGeneration,target=$("#pointRiseSet");if(!target)return;
  const epoch=readEpochDate().toISOString().slice(0,16);
  try{
    const params=new URLSearchParams({ra:String(ra),dec:String(dec),epoch,lat:String(observer.lat),lon:String(observer.lon)});
    const response=await fetch(`/api/riseset?${params}`),payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"Rise and set unavailable.");
    if(generation!==pointRiseSetGeneration||!target.isConnected)return;
    target.innerHTML=`<div class="detail-riseset">
      <div><span>Rises</span><b>${esc(payload.rise)}</b><em>${esc(payload.status)}</em></div>
      <div><span>Highest</span><b>${esc(payload.transit)}</b><em>${esc(payload.transitAltitude)}° alt</em></div>
      <div><span>Sets</span><b>${esc(payload.set)}</b><em>${esc(payload.altitude)}° now</em></div>
      <div><span>Direction</span><b>${esc(payload.azimuth)}°</b><em>DEC ${payload.dec>=0?"+":""}${payload.dec}°</em></div>
    </div><p class="detail-note">Topocentric direction: RA ${formatRa(payload.ra)} · Dec ${payload.dec>=0?"+":""}${payload.dec}° · ${esc(observerLabel())}</p>`;
  }catch(error){
    if(generation!==pointRiseSetGeneration||!target.isConnected)return;
    target.innerHTML=`<p class="detail-note">Rise and set unavailable: ${esc(error.message)}</p>`;
  }
}

async function loadUniverse(catalog=currentUniverseCatalog,query="",append=false){
  currentUniverseCatalog=catalog;
  if(universeAbortController)universeAbortController.abort();
  const controller=new AbortController();
  universeAbortController=controller;
  const status=$("#dataStatus");status.className="top-live loading";status.innerHTML="<i></i> LOADING LOCAL CATALOG";
  const offset=append?universeOffset:0;const params=new URLSearchParams({catalog,limit:"50000",offset:String(offset)});if(query.trim())params.set("q",query.trim());if(catalog==="stars")params.set("form","columns");
  try{
    const response=await fetch(`/api/openspace/universe?${params}`,{signal:controller.signal});const payload=response.headers.get("Content-Type")==="application/octet-stream"?readStars(await response.arrayBuffer()):await response.json();if(!response.ok)throw new Error(payload.error||"Catalog could not be loaded.");
    if(controller!==universeAbortController)return;
    sceneView?.setUniverse(payload.points,append,catalog,payload.maxRadius,append,payload.units);currentUniverseUnits=payload.units;exploreRecords=append?[...exploreRecords,...payload.points]:payload.points;renderExploreCards(exploreRecords,"universe");populateUniverseObjectSelector(exploreRecords);if(!append)loadUniverseNames(catalog,query);universeOffset=offset+payload.points.length;$("#loadMoreCatalog").hidden=payload.nextOffset===null;$("#objectCount").textContent=`${payload.total.toLocaleString()} RECORDS`;
    const label=$("#universeDataset").selectedOptions[0]?.textContent||catalog;
    status.className="top-live ready";status.innerHTML=`<i></i> ${label.toUpperCase()} · ${payload.total.toLocaleString()}`;
    $("#retrievedCaption").textContent=`LOCAL CATALOG · ${universeOffset.toLocaleString()} / ${payload.total.toLocaleString()}`;
  }catch(error){
    if(error?.name==="AbortError")return;
    status.className="top-live partial";status.innerHTML="<i></i> CATALOG UNAVAILABLE";announce(error.message);
  }
}

function loadSatelliteOrbits(){
  sceneView?.setSatelliteOrbits(exploreRecords.epoch);      // worked out in the scene from the places and speeds it has
}

// Every satellite is loaded once; the filter only chooses among them, so a change shows at once.
let satelliteGroup="";      // one of CelesTrak's groups, chosen in the satellite dashboard
let satelliteRecordsAll=[],satellitePlaces=[],satelliteFilter={country:"",use:"",orbit:"",user:"",since:"",q:""};
const SATELLITE_TESTS={
  country:(sat,value)=>sat.places.includes(value),
  use:(sat,value)=>value==="none"?!sat.use:sat.use===value,
  user:(sat,value)=>sat.user===value,
  orbit:(sat,value)=>satelliteOrbitKind(sat)===value,
  since:(sat,value)=>sat.launched>=satelliteSince(value),
  q:(sat,value)=>`${sat.name} ${sat.id} ${sat.group} ${sat.owner}`.toLowerCase().includes(value.trim().toLowerCase()),
};
function satelliteOrbitKind(sat){
  if(sat.eccentricity>.25)return"long";
  if(sat.periodMinutes>1400&&sat.periodMinutes<1480)return"geo";
  if(sat.apogeeKm<2000)return sat.inclinationDeg>95.5&&sat.inclinationDeg<104?"sun":"low";
  return"middle";
}
/** The first launch day that counts: "30" is the last 30 days, "2020" is from that year on. */
const satelliteSince=value=>value.length===4?`${value}-01-01`:new Date(readEpochDate().getTime()-Number(value)*864e5).toISOString().slice(0,10);
function filterSatellites(skip=""){
  const tests=Object.entries(satelliteFilter).filter(([key,value])=>value&&key!==skip);
  return tests.length?satelliteRecordsAll.filter(sat=>tests.every(([key,value])=>SATELLITE_TESTS[key](sat,value))):satelliteRecordsAll;
}
/** How many satellites each answer of one question would leave, with the other answers as they are. */
function countSatellites(key){
  const counts=new Map(),add=value=>counts.set(value,(counts.get(value)||0)+1);
  for(const sat of filterSatellites(key)){
    if(key==="country")sat.places.forEach(add);
    else if(key==="orbit")add(satelliteOrbitKind(sat));
    else if(key==="use")add(sat.use||"none");
    else if(key==="user")add(sat.user);
    else if(key==="since")for(const value of ["30","365","2020","2010"])if(sat.launched>=satelliteSince(value))add(value);
  }
  return counts;
}
function showSatellites(preserveCamera=true){
  const chosen=filterSatellites(),epoch=satelliteRecordsAll.epoch,status=$("#dataStatus");
  exploreRecords=chosen===satelliteRecordsAll?chosen:Object.assign(chosen,{epoch});
  sceneView?.setSatellites(exploreRecords,preserveCamera);
  loadSatelliteOrbits();
  renderExploreCards(exploreRecords,"satellite");
  populateSatelliteSelector(exploreRecords);
  const counts=countSatellites("country");
  populateSatelliteCountries(satellitePlaces.map(place=>({...place,count:counts.get(place.id)||0})).filter(place=>place.count));
  $("#satelliteCountry").value=satelliteFilter.country;
  $("#objectCount").textContent=`${exploreRecords.length.toLocaleString()} SATELLITES`;
  status.className=`top-live${satelliteRecordsAll.stale?" partial":" ready"}`;
  status.innerHTML=`<i></i> ${exploreRecords.length.toLocaleString()} ${satelliteCountryName()?`SATELLITES · ${esc(satelliteCountryName()).toUpperCase()}`:"LOCAL SATELLITES"}`;
  window.dispatchEvent(new CustomEvent("antariksha:satellites",{detail:{shown:exploreRecords.length,all:satelliteRecordsAll.length,hidden:satelliteRecordsAll.hidden}}));
}
function setSatelliteFilter(change){
  satelliteFilter={...satelliteFilter,...change};
  if(currentMode==="satellites"&&satelliteRecordsAll.length)showSatellites();
}

async function loadSatellites(query="",preserveCamera=true){
  satelliteFilter.q=query;
  if(satelliteAbortController)satelliteAbortController.abort();
  const controller=new AbortController();
  satelliteAbortController=controller;
  const status=$("#dataStatus");status.className="top-live loading";status.innerHTML="<i></i> PROPAGATING LOCAL ORBITS";
  const epoch=readEpochDate().toISOString().slice(0,16);
  try{
    const params=new URLSearchParams({epoch,feed:satelliteGroup?`group:${satelliteGroup}`:$("#satelliteFeed").value||"all"});
    const response=await fetch(`/api/openspace/satellites?${params}`,{signal:controller.signal});const payload=await response.json();if(!response.ok)throw new Error(payload.error||"Satellite data could not be loaded.");
    if(controller!==satelliteAbortController)return;
    satelliteRecordsAll=Object.assign(payload.satellites,{epoch:Date.parse(payload.epoch),stale:payload.stale,hidden:payload.hidden});satellitePlaces=payload.countries;
    showSatellites(preserveCamera);
    $("#retrievedCaption").textContent=`SGP4 3D ORBITS · TLE ${payload.tleSnapshotDate||"none"}${payload.stale?" · AGED ELEMENTS":""}`;
  }catch(error){
    if(error?.name==="AbortError")return;
    status.className="top-live partial";status.innerHTML="<i></i> SATELLITE DATA UNAVAILABLE";announce(error.message);
  }
}

/** The start screen goes; the class on <html> shows the interface (index.html, panels.css). */
function sceneLoaded(){$("#sceneLoad").classList.add("loaded");document.documentElement.classList.add("scene-ready");}

function formatBytes(bytes){return bytes>=1e9?`${(bytes/1e9).toFixed(2)} GB`:`${(bytes/1e6).toFixed(1)} MB`;}

function drawModelOptions(){
  const query=$("#searchInput").value.trim().toLowerCase();
  const visible=localModels.filter(model=>!query||`${model.name} ${model.format} ${model.path}`.toLowerCase().includes(query));
  const select=$("#modelAsset");
  const previous=select.value;
  // Studio: grouped dropdown (Spacecraft / Small bodies / Moons & stations), sorted by name.
  const groups=new Map();
  for(const model of [...visible].sort((a,b)=>a.name.localeCompare(b.name)))(groups.get(model.group||"Models")||groups.set(model.group||"Models",[]).get(model.group||"Models")).push(model);
  select.innerHTML=[...groups].map(([group,items])=>`<optgroup label="${esc(group)} (${items.length})">${items.map(model=>`<option value="${esc(model.id)}">${esc(model.name)} · ${esc(model.extension.slice(1).toUpperCase())} · ${formatBytes(model.bytes)}</option>`).join("")}</optgroup>`).join("");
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

async function toggleSpacecraftModel(enabling){
  const button=$("#spacecraftModels"),model=$("#spacecraftChoice").value;
  if(enabling){
    const matchRegex=model.startsWith("iss")?/(ISS \(ZARYA\)|INTERNATIONAL SPACE STATION)/i:/TIANGONG/i;
    if(!exploreRecords.some(item=>matchRegex.test(item.name||""))){
      const targetFeed=model.startsWith("iss")?"iss":"tiangong";
      const country=$("#satelliteCountry"),oneCountry=!!country?.value;
      if(oneCountry)country.value="";
      setSatelliteFilter({country:"",use:"",orbit:"",user:"",since:""});
      if($("#satelliteFeed")&&($("#satelliteFeed").value!=="all"||oneCountry)){
        $("#satelliteFeed").value="all";
        await loadSatellites("",true);
      }
      if(!exploreRecords.some(item=>matchRegex.test(item.name||""))){
        $("#satelliteFeed").value=targetFeed;
        await loadSatellites("",true);
      }
    }
  }
  button.dataset.enabled=String(enabling);
  button.textContent=enabling?"Hide it":`Show ${model.startsWith("iss")?"the ISS":"Tiangong"}`;
  layerPreferences.spacecraft=enabling;
  const layerInput=$("#layerOptions [data-layer='spacecraft']");if(layerInput)layerInput.checked=enabling;
  sceneView?.setSpacecraftModels(enabling,model);
  return true;
}

function layerChoices(mode){
  const byMode={
    solar:[
      ["labels","Names & labels"],
      ["asteroidBelt","Main asteroid belt"],
      ["trojans","Jupiter Trojans (L4/L5)"],
      ["kuiperBelt","Kuiper belt (30–50 AU)"],
      ["eclipticBand","Ecliptic zodiac band"],
      ["oortCloud","Oort cloud envelope"],
      ["starfield","3D starfield"],
      ["constellations","Constellation overlay"],
      ["constellationLabels","Constellation names"],
      ["constellationStars","Constellation star names"],
      ["meteor","Meteor radiant"],
    ],
    universe:[
      ["catalogPoints","Catalog objects"],
      ["referenceGrid","Coordinate grid"],
      ["eclipticBand","Ecliptic zodiac band"],
      ["starfield","3D starfield"],
      ["constellations","Constellation overlay"],
      ["constellationLabels","Constellation names"],
      ["constellationStars","Constellation star names"],
      ["meteor","Meteor radiant"],
    ],
    satellites:[
      ["earth","Earth globe"],
      ["clouds","Cloud layer"],
      ["satellitePoints","Satellite markers"],
      ["spacecraft","ISS / Tiangong models"],
      ["eclipticBand","Ecliptic zodiac band"],
      ["starfield","3D starfield"],
      ["constellations","Constellation overlay"],
      ["constellationLabels","Constellation names"],
      ["constellationStars","Constellation star names"],
      ["meteor","Meteor radiant"],
    ],
    models:[["modelGrid","Inspection stage"]],
  };
  $("#catalogStyleWrap").hidden=mode!=="universe";$("#catalogStyleNote").hidden=mode!=="universe";
  $("#trajectoryWindowWrap").hidden=mode!=="solar";$("#distanceWrap").hidden=mode!=="solar";
  $("#constellationSection").hidden=mode==="models";
  $("#skyBackgroundWrap").hidden=mode==="models";$("#skyMoodWrap").hidden=mode==="models";$("#skyBrightnessWrap").hidden=mode==="models";
  $("#meteorWrap").hidden=mode==="models";$("#observerWrap").hidden=mode==="models";$("#observerNote").hidden=mode==="models";
  initOrbitControls();renderOrbitControls(mode);initTrajectoryControls();renderTrajectoryControls(mode);
  $("#layerOptions").innerHTML=(byMode[mode]||[]).map(([id,label])=>`<label class="layer-option"><input type="checkbox" data-layer="${id}" ${layerPreferences[id]?"checked":""}><span>${label}</span></label>`).join("");
  $("#layerOptions").querySelectorAll("input[data-layer]").forEach(input=>input.addEventListener("change",async()=>{
    const id=input.dataset.layer;
    if(id==="spacecraft"){if(!await toggleSpacecraftModel(input.checked))input.checked=false;return;}
    layerPreferences[id]=input.checked;
    if(id==="constellations"){if(input.checked)await loadConstellations();sceneView?.setLayer(id,input.checked);syncSpaceDock();}
    else if(id==="meteor"){sceneView?.setMeteorShower(input.checked?lastMeteorShower:"off",input.checked);const select=$("#meteorShower");if(select)select.value=input.checked?lastMeteorShower:"off";syncSpaceDock();}
    else{sceneView?.setLayer(id,input.checked);if(id==="orbits"&&input.checked)loadOrbitPaths();if(id==="satelliteOrbits"&&input.checked)loadSatelliteOrbits();if(id==="trajectory"){if(input.checked)loadSelectedTrajectory();else sceneView?.setTrajectory(null);syncSpaceDock();}if(id==="eclipticBand")syncSpaceDock();}
  }));
}

function updateTextureDetailNote(){
  const eligible=selectedId==="mars"||selectedId==="jupiter";
  const high=$("#textureDetail")?.value!=="base";
  $("#textureDetailNote").textContent=high
    ?(eligible?`High-detail 1× local OpenSpace ${selectedId} surface map active.`:"High-detail 1× local OpenSpace maps are active by default (Mars 8K, Jupiter Juno/Cassini, Mellinger 8K sky).")
    :"Standard lightweight maps active. Switch back to High detail · 1× default for maximum surface clarity.";
}

function setAtlasMode(mode,travel=false){
  currentMode=mode;$("#experience").dataset.mode=mode;sceneView?.setMode(mode,travel);closeDetails();
  $("#atlasMode").value=mode;
  document.querySelectorAll("[data-mode-tab]").forEach(tab=>{const active=tab.dataset.modeTab===mode;tab.classList.toggle("is-active",active);tab.setAttribute("aria-selected",String(active));});
  layerChoices(mode);
  if(travel)sceneView?.travelTo(mode,$("#universeDataset").value);
  $("#searchInput").placeholder=mode==="models"?"Search local 3D models":mode==="universe"?"Search this universe catalog":mode==="satellites"?"Search satellites":"Search the Solar System";
  const solar=mode==="solar",universe=mode==="universe",satellites=mode==="satellites",models=mode==="models";
  $("#filterToggle").hidden=!solar;if(!solar)$("#filterDock").classList.remove("open");
  $("#breadcrumbs").innerHTML=`ATLAS <b>／</b> ${solar?"SOLAR SYSTEM":universe?"WIDER UNIVERSE":satellites?"EARTH ORBIT":"3D MODELS"}`;
  $("#scaleControl").hidden=!solar;$("#travelButton").hidden=!solar;
  $("#universeDatasetWrap").hidden=!universe;
  const uObjWrap=$("#universeObjectWrap");if(uObjWrap)uObjWrap.hidden=!universe;
  $("#satelliteFeedWrap").hidden=!satellites;
  $("#satelliteCountryWrap").hidden=!satellites;
  const sObjWrap=$("#satelliteObjectWrap");if(sObjWrap)sObjWrap.hidden=!satellites;
  $("#modelAssetWrap").hidden=!models;
  $("#loadModelAsset").hidden=!models;
  const stageCard=$("#modelStageCard");if(stageCard)stageCard.hidden=!models;
  $("#spacecraftModels").hidden=!satellites;
  $("#spacecraftChoiceWrap").hidden=!satellites;
  $("#spacecraftModelStatus").hidden=!satellites;
  $("#loadMoreCatalog").hidden=true;
  $("#positionModel").closest(".timeline-model").hidden=!solar;
  $("#timeline")?.toggleAttribute("hidden",models);
  $("#sceneEyebrow").textContent=solar?"OUR LOCAL NEIGHBORHOOD":universe?"OPENSPACE DIGITAL UNIVERSE":satellites?"EARTH ORBIT · LOCAL ELEMENTS":"LOCAL MODEL COLLECTION";
  $("#sceneTitle").innerHTML=solar?"Solar <em>System</em>":universe?"Wider <em>Universe</em>":satellites?"Earth <em>Orbit</em>":"3D Model <em>Gallery</em>";
  $("#sceneSubtitle").textContent=solar?"One star. Eight planets. Endless perspective.":universe?"Explore mapped stars, exoplanets, galaxies, and deep-sky catalogs.":satellites?"Explore the local satellite snapshot propagated from its saved orbital elements.":"Inspect every locally bundled spacecraft and small-body model.";
  $("#sceneModeChip").textContent=solar?"DE430 · KEPLER":universe?"LOCAL CATALOGS":satellites?"SGP4 PROPAGATION":"GLTF · FBX ASSETS";
  if(universe)loadUniverse($("#universeDataset").value,"");
  if(satellites)loadSatellites("",!travel);
  if(models)loadModelGallery();
  if(solar)loadPositions();
  drawV2ScopeBar();
  syncSpaceDock();
}

async function loadDataLibrary(){
  if(openspaceIndex)return;
  const response=await fetch("/api/openspace/catalog");if(!response.ok)throw new Error("Local data library could not be indexed.");
  openspaceIndex=await response.json();
  const chosen=$("#universeDataset").value;
  const curated=openspaceIndex.pointCatalogs.filter(item=>item.available&&item.curated!==false);
  if(curated.length){
    const labelMap=new Map([...$("#universeDataset").options].map(opt=>[opt.value,opt.textContent]));
    // Hick's law: keep the catalogs in their index.html groups (stars, galaxies, surveys…) instead of one flat list of 34.
    const groupOf=new Map([...$("#universeDataset").options].map(opt=>[opt.value,opt.parentElement?.tagName==="OPTGROUP"?opt.parentElement.label:"More catalogs"]));
    const groupOrder=[...new Set([...$("#universeDataset").querySelectorAll("optgroup")].map(g=>g.label)),"More catalogs"];
    const optionHtml=item=>`<option value="${esc(item.id)}">${esc(labelMap.get(item.id)||item.name)}</option>`;
    $("#universeDataset").innerHTML=groupOrder.map(label=>{const items=curated.filter(item=>(groupOf.get(item.id)||"More catalogs")===label);return items.length?`<optgroup label="${esc(label)}">${items.map(optionHtml).join("")}</optgroup>`:"";}).join("");
    if(curated.some(item=>item.id===chosen))$("#universeDataset").value=chosen;
  }
  const totalBytes=openspaceIndex.groups.reduce((sum,group)=>sum+group.bytes,0);
  const totalFiles=openspaceIndex.groups.reduce((sum,group)=>sum+group.files,0);
  $("#dataLibrarySummary").textContent=`${totalFiles.toLocaleString()} files · ${(totalBytes/1e9).toFixed(1)} GB · ${openspaceIndex.datasets.length} data sets`;
  const draw=()=>{
    const query=$("#dataLibrarySearch").value.trim().toLowerCase();
    const datasets=openspaceIndex.datasets.filter(item=>item.name.toLowerCase().includes(query)||item.id.toLowerCase().includes(query));
    const assets=openspaceIndex.assets.filter(item=>item.name.toLowerCase().includes(query)||item.path.toLowerCase().includes(query)).slice(0,160);
    const groups=openspaceIndex.groups.map(group=>`<div class="library-stat"><b>${esc(group.name)}</b><span>${group.files.toLocaleString()} files · ${(group.bytes/1e9).toFixed(2)} GB</span></div>`).join("");
    const packs=datasets.map(item=>`<a class="library-row" href="${encodeURI(item.url)}" target="_blank"><span>${esc(item.name)}</span><small>${item.files.toLocaleString()} files · ${(item.bytes/1e6).toFixed(1)} MB</small></a>`).join("");
    const assetRows=assets.map(item=>`<a class="library-row" href="${encodeURI(`/data/openspace-0.22.1/${item.path}`)}" target="_blank"><span>${esc(item.name)}</span><small>${esc(item.path)}</small></a>`).join("");
    $("#dataLibraryGroups").innerHTML=`<section><h3>On this PC</h3>${groups}</section><section><h3>Data sets · ${datasets.length}</h3>${packs||"<p>No dataset names match.</p>"}</section><section><h3>Definitions · ${openspaceIndex.assets.length}</h3>${assetRows||"<p>No asset definitions match.</p>"}${assets.length===160?"<p>Showing first 160 matches; refine the search to browse more.</p>":""}</section><section><h3>ACTIVE FEATURES</h3><div class="library-stat"><b>SPICE DE430</b><span>${openspaceIndex.ephemeris.spiceAvailable?"Available · 1850–2150":"Unavailable"}</span></div>${openspaceIndex.satelliteFeeds.map(item=>`<div class="library-stat"><b>${esc(item.name)}</b><span>${item.available?"TLE feed available":"File unavailable"}</span></div>`).join("")}</section>`;
  };
  draw();$("#dataLibrarySearch").addEventListener("input",draw);
}

async function loadPositions(){
  if(positionsBusy){positionsPending=true;return;}
  positionsBusy=true;
  positionsPending=false;
  const status=$("#dataStatus");status.innerHTML="<i></i> CALCULATING OFFLINE";status.className="top-live loading";
  $("#recalculateButton").disabled=true;
  const epoch=readEpochDate().toISOString().slice(0,16);
  try{
    const model=$("#positionModel").value||"spice";
    const params=new URLSearchParams({epoch,model,lat:String(observer.lat),lon:String(observer.lon)});
    const response=await window.__antarikshaLink.ask(`/api/positions?${params}`);
    if(!response.ok){const problem=await response.json().catch(()=>({}));throw new Error(problem.error||`Request failed (${response.status})`);}
    const payload=await response.json();
  if(!payload.positions?.length)throw new Error("The local ephemeris returned no positions.");
    positions=new Map(payload.positions.map(item=>[item.id,item]));
    sceneView?.setPositions(payload.positions);
    window.dispatchEvent(new CustomEvent("antariksha:positions",{detail:{epoch:readEpochDate().toISOString(),model:payload.model}}));
    if(layerPreferences.orbits)loadOrbitPaths(epoch);
    if(layerPreferences.trajectory&&selectedId)loadSelectedTrajectory(selectedId);
    positionsEpoch=payload.epoch;calculatedAt=payload.calculatedAt;parameterSnapshotDate=payload.parameterSnapshotDate;
    const readable=niceDate(`${payload.epoch.replace(" ","T")}:00Z`);
    $("#epochCaption").textContent=`${readable} UTC`;
    const orbEp=$("#orbEpochLabel");if(orbEp)orbEp.textContent=`${payload.epoch} UTC`;
    $("#observerNote").textContent=`Rise, set, transit, and altitude use ${observerLabel()} in UTC.`;
    const usesSpice=payload.model?.startsWith("JPL DE430 SPICE ephemeris");
    const isFallback=payload.fallbackFrom==="spice";
    $("#retrievedCaption").textContent=usesSpice?"SPICE KERNEL · DE430 · 1850–2150 · JPL HORIZONS":isFallback?`KEPLER FALLBACK · ${parameterSnapshotDate} · 1800–2050`:`KEPLER PARAMETERS · ${parameterSnapshotDate} · 1800–2050`;
    const missing=payload.errors?.length||0;
    status.className=`top-live${missing?" partial":" ready"}`;
    status.innerHTML=`<i></i> ${missing?`${positions.size} POSITIONS · ${missing} UNAVAILABLE`:usesSpice?"LOCAL JPL DE430 SPICE":isFallback?"KEPLER FALLBACK MODE":"LOCAL KEPLER MODEL"}`;
    drawObjects();if(selectedId)renderDetails(atlasObjects.find(body=>body.id===selectedId));
    setLoadStage(100,"Ready");sceneLoaded();
    if(missing)announce(`${missing} object position${missing===1?"":"s"} unavailable for this date.`);
  }catch(error){
    console.error("Could not load local ephemeris positions:",error);
    status.className="top-live partial";status.innerHTML="<i></i> LOCAL MODEL ERROR";
    $("#retrievedCaption").textContent="LOCAL CALCULATION FAILED";announce(error.message||"Could not calculate local positions.");
  }finally{
    positionsBusy=false;$("#recalculateButton").disabled=false;
    if(positionsPending&&currentMode==="solar")loadPositions();
  }
}

function setDate(date){$("#epochInput").value=date.toISOString().slice(0,16);}
function readEpochDate(){
  const raw=$("#epochInput").value;
  const parsed=raw?new Date(`${raw}:00Z`):new Date();
  if(Number.isFinite(parsed.getTime()))return parsed;
  const now=new Date();setDate(now);return now;
}
function applyEpoch(stopPlayback=true){
  if(stopPlayback&&timeLapseActive)stopTimeLapse();
  if(currentMode==="satellites")return loadSatellites($("#searchInput").value,true);
  if(currentMode==="solar")return loadPositions();
  const epochLabel=readEpochDate().toISOString().slice(0,16).replace("T"," ");
  $("#epochCaption").textContent=`${epochLabel} UTC`;
  $("#retrievedCaption").textContent=`${currentUniverseCatalog.toUpperCase()} CATALOG · STATIC POSITIONS`;
  if(selectedId)renderDetails(atlasObjects.find(body=>body.id===selectedId));
}
function stopTimeLapse(){
  timeLapseActive=false;
  clearTimeout(timeLapseTimer);timeLapseTimer=null;
  const button=$("#timeLapseToggle");button.textContent="Play";button.setAttribute("aria-pressed","false");
}
function startTimeLapse(){
  const start=readEpochDate(),end=new Date(`${$("#timeLapseEnd").value}:00Z`);
  if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start){announce("Set an end date later than the selected start date.");return;}
  stopTimeLapse();
  timeLapseActive=true;
  const button=$("#timeLapseToggle");button.textContent="Ⅱ PAUSE";button.setAttribute("aria-pressed","true");
  const step=async()=>{
    if(!timeLapseActive)return;
    const current=readEpochDate(),seconds=Number($("#timeLapseSpeed").value)||86400;
    const next=new Date(Math.min(current.getTime()+seconds*1000,end.getTime()));setDate(next);
    await applyEpoch(false);
    if(!timeLapseActive||next>=end){stopTimeLapse();return;}
    timeLapseTimer=setTimeout(step,950);
  };
  timeLapseTimer=setTimeout(step,950);
}
function syncAppearanceControls(){
  const moodEntry=SKY_MOODS[Math.max(0,skyMoodIndex)]||SKY_MOODS[0];
  $("#skyMoodLabel").textContent=moodEntry[1];
  const moodSelect=$("#skyMood");if(moodSelect)moodSelect.value=moodEntry[0];
  document.querySelectorAll("[data-theme-choice]").forEach(button=>{
    const active=button.dataset.themeChoice===(dayMode?"day":"night");
    button.classList.toggle("is-active",active);button.setAttribute("aria-pressed",String(active));
  });
  const brightnessInput=$("#skyBrightness"),brightnessOutput=$("#skyBrightnessValue");
  if(brightnessInput&&brightnessOutput)brightnessOutput.textContent=`${Math.round(Number(brightnessInput.value)*100)}%`;
}

function setDaylight(enabled,darkMoodId=null){
  dayMode=Boolean(enabled);
  document.body.dataset.theme=dayMode?"day":"night";
  $("#sceneTheme").value=dayMode?"day":"night";
  if(dayMode){
    if($("#skyBackground").value!=="stars")previousSkyStyle=$("#skyBackground").value;
    sceneView?.setSkyMood("daylight");
    sceneView?.setSkyBackground("stars");
    $("#skyBackground").value="stars";
    skyMoodIndex=SKY_MOODS.findIndex(([id])=>id==="daylight");
  }else{
    const targetMood=darkMoodId&&darkMoodId!=="daylight"?darkMoodId:"night";
    const targetIndex=SKY_MOODS.findIndex(([id])=>id===targetMood);
    skyMoodIndex=targetIndex>=0?targetIndex:0;
    sceneView?.setSkyMood(SKY_MOODS[skyMoodIndex][0]);
    sceneView?.setSkyBackground(previousSkyStyle||"visible");
    $("#skyBackground").value=previousSkyStyle||"visible";
  }
  syncAppearanceControls();
  syncSpaceDock();
}

function syncSpaceDock(){
  const winOpt=$("#winOptions");
  const layersOpen=Boolean(winOpt&&!winOpt.classList.contains("is-collapsed"));
  document.querySelectorAll("[data-space-action]").forEach(button=>{
    const action=button.dataset.spaceAction;
    const active=action==="day"?dayMode:action==="night"?!dayMode:action==="constellations"?layerPreferences.constellations:action==="ecliptic"?layerPreferences.eclipticBand:action==="meteor"?layerPreferences.meteor:action==="orbits"?orbitPrefs.all:action==="manual"?manualMode:action==="layers"?layersOpen:false;
    button.classList.toggle("is-active",Boolean(active));
  });
}

function handleSpaceAction(action){
  if(action==="star"){
    if(currentMode==="solar"){selectObject("sun");return;}
    if(currentMode==="universe"){$("#universeDataset").value="stars";loadUniverse("stars","");announce("Showing the nearby-star catalog.");return;}
    setAtlasMode("solar",true);setTimeout(()=>selectObject("sun"),900);return;
  }
  if(action==="deep-sky"){
    $("#universeDataset").value="milky-way";setAtlasMode("universe",true);announce("Deep sky · Milky Way 3D structure.");return;
  }
  if(action==="sky-tone"){
    const wasDay=dayMode;
    skyMoodIndex=(skyMoodIndex+1)%SKY_MOODS.length;
    const [id,label]=SKY_MOODS[skyMoodIndex];
    if(id==="daylight"){setDaylight(true);}
    else{
      if(wasDay)setDaylight(false);
      skyMoodIndex=SKY_MOODS.findIndex(([key])=>key===id);
      sceneView?.setSkyMood(id);
      $("#skyMoodLabel").textContent=label;
    }
    announce(`Sky tone · ${label.toLowerCase()}`);
    return;
  }
  if(action==="day"){setDaylight(true);announce("Daylight atlas · interface and sky tone switched.");return;}
  if(action==="night"){setDaylight(false);announce("Night observatory restored.");return;}
  if(action==="orbits"){setAllOrbits(!orbitPrefs.all);announce(orbitPrefs.all?"Orbits shown.":"All orbits hidden.");return;}
  if(action==="constellations"){
    const enabled=!layerPreferences.constellations;
    layerPreferences.constellations=enabled;
    if(enabled)loadConstellations();
    sceneView?.setLayer("constellations",enabled);
    const input=$("#layerOptions [data-layer='constellations']");if(input)input.checked=enabled;
    syncSpaceDock();announce(enabled?"Constellation lines and names shown.":"Constellation lines hidden.");return;
  }
  if(action==="ecliptic"){
    const enabled=!layerPreferences.eclipticBand;
    layerPreferences.eclipticBand=enabled;
    sceneView?.setLayer("eclipticBand",enabled);
    const input=$("#layerOptions [data-layer='eclipticBand']");if(input)input.checked=enabled;
    syncSpaceDock();announce(enabled?"Ecliptic Zodiac belt & 12 signs enabled.":"Ecliptic Zodiac belt hidden.");return;
  }
  if(action==="meteor"){
    const enabled=!layerPreferences.meteor;
    layerPreferences.meteor=enabled;
    const id=enabled?lastMeteorShower:"off";
    sceneView?.setMeteorShower(id,enabled);
    const select=$("#meteorShower");if(select)select.value=id;
    const input=$("#layerOptions [data-layer='meteor']");if(input)input.checked=enabled;
    syncSpaceDock();announce(enabled?`Meteor radiant · ${id.replaceAll("-"," ")} active.`:"Meteor radiant hidden.");return;
  }
  if(action==="manual"){
    manualMode=!manualMode;
    sceneView?.setManualMode(manualMode);
    const motionBtn=$("#motionToggle");
    const drifting=motionBtn.classList.contains("active")&&!manualMode;
    motionBtn.innerHTML=drifting?ICON_PAUSE:ICON_PLAY;
    motionBtn.setAttribute("aria-label",drifting?"Pause scene motion":"Resume scene motion");
    syncSpaceDock();announce(manualMode?"Manual orbit · automatic camera drift paused.":"Automatic camera drift resumed.");return;
  }
  if(action==="layers"){$("#layerToggle").click();return;}
}

function readObserverInputs(){
  const lat=Number($("#observerLat").value),lon=Number($("#observerLon").value);
  if(Number.isFinite(lat)&&Number.isFinite(lon)){
    const preset=$("#observerPreset");
    const presetName=preset&&preset.value!=="custom"?(preset.selectedOptions[0]?.textContent?.split("·")[0]?.trim()||""):"Custom";
    observer={lat:Math.max(-89.5,Math.min(89.5,lat)),lon:((lon+180)%360+360)%360-180,name:presetName};
    $("#observerNote").textContent=`Rise, set, transit, and altitude use ${observerLabel()} in UTC.`;
    if(currentMode==="solar")loadPositions();
    else if(detailPanel.classList.contains("open")){const body=atlasObjects.find(item=>item.id===selectedId);if(body)renderDetails(body);}
  }
}


async function loadV2Encyclopedia(){
  try{
    const [cardsRes,starsRes]=await Promise.all([fetch("/api/v2/cards"),fetch("/api/v2/sky-stars")]);
    if(cardsRes.ok){
      const payload=await cardsRes.json();
      v2Cards=payload.cards||[];
      v2CardsById=new Map(v2Cards.map(c=>[c.id,c]));
      v2CardToSolarBody=payload.cardToSolarBody||{};
      v2ShowerSlugMap=payload.showerSlugMap||{};
      drawV2ScopeBar();
      if(currentV2Scope!=="solar"||searchText.trim())drawObjects();
      if(selectedId){const b=atlasObjects.find(o=>o.id===selectedId);if(b)renderDetails(b);}
    }
    if(starsRes.ok){
      v2SkyCatalog=await starsRes.json();
      sceneView?.setSkyStars(v2SkyCatalog);
    }
    const faint=await fetch("/api/v2/faint-stars");
    if(faint.ok)sceneView?.setFaintStars((await faint.json()).stars);
  }catch(error){console.warn("V2 encyclopedia unavailable:",error?.message||error);}
}

async function init(){
  $("#experience").dataset.mode=currentMode;
  setLoadStage(22,"Starting the 3D picture");
  collapseAllOrbs();
  setupScene();
  layerChoices(currentMode);updateTextureDetailNote();syncAppearanceControls();syncRenderControls();syncSpaceDock();
  if(layerPreferences.constellations)loadConstellations();
  loadV2Encyclopedia();
  try{
    setLoadStage(48,"Reading planets, moons and stars");
    const response=await fetch("/api/catalog");if(!response.ok)throw new Error("Could not load object catalogue.");
    const catalog=await response.json();atlasObjects=catalog.objects;
    sceneView?.setObjects(atlasObjects);drawFilters();drawObjects();
    $("#epochInput").value=new Date().toISOString().slice(0,16);
    const defaultEnd=new Date();defaultEnd.setUTCFullYear(defaultEnd.getUTCFullYear()+1);$("#timeLapseEnd").value=defaultEnd.toISOString().slice(0,16);
    setLoadStage(74,"Working out where everything is now");
    await loadPositions();
  }catch(error){console.error(error);announce("Could not load the object catalogue.");sceneLoaded();}
}

$("#searchInput").addEventListener("input",event=>{
  searchText=event.target.value;
  if(currentMode==="solar"){drawObjects();return;}
  if(currentMode==="models"){drawModelOptions();return;}
  clearTimeout(universeSearchTimer);
  universeSearchTimer=setTimeout(()=>currentMode==="universe"?loadUniverse(currentUniverseCatalog,searchText):loadSatellites(searchText),250);
});
$("#atlasMode").addEventListener("change",event=>setAtlasMode(event.target.value));
document.querySelectorAll("[data-mode-tab]").forEach(tab=>tab.addEventListener("click",()=>setAtlasMode(tab.dataset.modeTab)));
$("#universeDataset").addEventListener("change",event=>loadUniverse(event.target.value,$("#searchInput").value));
$("#universeObjectSelect")?.addEventListener("change",event=>{
  const idx=Number(event.target.value);
  if(!Number.isFinite(idx)||event.target.value==="")return;
  const record=universeNamedRecords[idx];
  if(!record)return;
  sceneView?.focusUniverseRecord(record);
  selectPoint(record);
});
$("#satelliteFeed").addEventListener("change",()=>loadSatellites($("#searchInput").value));
$("#satelliteCountry")?.addEventListener("change",event=>setSatelliteFilter({country:event.target.value}));
$("#satelliteObjectSelect")?.addEventListener("change",event=>{
  const id=event.target.value;if(!id)return;
  const record=exploreRecords.find(item=>item.id===id);
  if(!record)return;
  sceneView?.focusSatelliteRecord(record);
  selectPoint(record);
});
$("#loadMoreCatalog").addEventListener("click",()=>loadUniverse(currentUniverseCatalog,$("#searchInput").value,true));
$("#spacecraftModels").addEventListener("click",event=>{toggleSpacecraftModel(event.currentTarget.dataset.enabled!=="true");});
$("#spacecraftChoice").addEventListener("change",()=>{const button=$("#spacecraftModels");if(button.dataset.enabled==="true")toggleSpacecraftModel(true);});
$("#modelAsset").addEventListener("change",()=>{const model=localModels.find(item=>item.id===$("#modelAsset").value);updateModelCard(model);window.dispatchEvent(new CustomEvent("antariksha:model-selected",{detail:model}));});
$("#loadModelAsset").addEventListener("click",loadSelectedModel);
$("#layerToggle").addEventListener("click",()=>{toggleOrbWindow("options");const open=!$("#winOptions")?.classList.contains("is-collapsed");$("#layerToggle").classList.toggle("active",open);$("#layerToggle").setAttribute("aria-expanded",String(open));syncSpaceDock();});
$("#closeLayers").addEventListener("click",()=>{closeOrbWindow("options");const button=$("#layerToggle");button.classList.remove("active");button.setAttribute("aria-expanded","false");syncSpaceDock();});
document.querySelectorAll("[data-orb-trigger]").forEach(btn=>btn.addEventListener("click",()=>{toggleOrbWindow(btn.dataset.orbTrigger);syncSpaceDock();}));
document.querySelectorAll("[data-orb-min]").forEach(btn=>btn.addEventListener("click",()=>{closeOrbWindow(btn.dataset.orbMin);syncSpaceDock();}));
$("#hudCollapseAll")?.addEventListener("click",()=>{
  const anyOpen=ORB_WINDOWS.some(k=>!document.querySelector(`[data-window="${k}"]`)?.classList.contains("is-collapsed"));
  if(anyOpen){collapseAllOrbs();announce("All windows minimized to edge orbs.");}
  else{["search","catalog","quick","timeline"].forEach(k=>openOrbWindow(k));announce("Primary observatory windows expanded.");}
  syncSpaceDock();
});
document.querySelectorAll("[data-render-choice]").forEach(btn=>btn.addEventListener("click",()=>setSurfaceRenderMode(btn.dataset.renderChoice)));
$("#renderMode")?.addEventListener("change",event=>setSurfaceRenderMode(event.target.value));
$("#modelOpacity")?.addEventListener("input",event=>{
  const value=Number(event.target.value)||1;
  const targetMode=value<0.99?"transparent":(currentRenderMode==="transparent"?"reference":currentRenderMode);
  setSurfaceRenderMode(targetMode,value);
});
["constellationFigures","constellationBoundaries","constellationArtwork","constellationZodiacOnly"].forEach(id=>{
  $("#"+id)?.addEventListener("change",async()=>{
    if(!layerPreferences.constellations){
      layerPreferences.constellations=true;
      await loadConstellations();
      sceneView?.setLayer("constellations",true);
      const input=$("#layerOptions [data-layer='constellations']");if(input)input.checked=true;
      syncSpaceDock();
    }
    sceneView?.setConstellationOptions({
      figures:Boolean($("#constellationFigures")?.checked),
      boundaries:Boolean($("#constellationBoundaries")?.checked),
      artwork:Boolean($("#constellationArtwork")?.checked),
      zodiacOnly:Boolean($("#constellationZodiacOnly")?.checked),
    });
  });
});
$("#textureDetail").addEventListener("change",event=>{const high=event.target.value!=="base";sceneView?.setHighDetail(high);updateTextureDetailNote();});
$("#catalogStyle").addEventListener("change",event=>sceneView?.setCatalogStyle(event.target.value));
$("#skyMood").addEventListener("change",event=>{
  const moodId=event.target.value;
  if(moodId==="daylight"){setDaylight(true);return;}
  if(dayMode){setDaylight(false,moodId);return;}
  const idx=SKY_MOODS.findIndex(([id])=>id===moodId);
  skyMoodIndex=idx>=0?idx:0;
  sceneView?.setSkyMood(SKY_MOODS[skyMoodIndex][0]);
  syncAppearanceControls();
});
$("#skyBrightness").addEventListener("input",event=>{
  const value=Number(event.target.value)||1;
  sceneView?.setSkyBrightness(value);
  const output=$("#skyBrightnessValue");if(output)output.textContent=`${Math.round(value*100)}%`;
});
document.querySelectorAll("[data-theme-choice]").forEach(button=>button.addEventListener("click",()=>setDaylight(button.dataset.themeChoice==="day")));
$("#skyBackground").addEventListener("change",event=>{
  previousSkyStyle=event.target.value;
  if(dayMode)setDaylight(false);
  sceneView?.setSkyBackground(previousSkyStyle);
});
$("#meteorShower").addEventListener("change",event=>{
  lastMeteorShower=event.target.value==="off"?"geminids":event.target.value;
  layerPreferences.meteor=event.target.value!=="off";
  const layerInput=$("#layerOptions [data-layer='meteor']");if(layerInput)layerInput.checked=layerPreferences.meteor;
  sceneView?.setMeteorShower(event.target.value,layerPreferences.meteor);
  syncSpaceDock();
});
$("#sceneTheme").addEventListener("change",event=>setDaylight(event.target.value==="day"));
document.querySelectorAll("[data-space-action]").forEach(button=>button.addEventListener("click",()=>handleSpaceAction(button.dataset.spaceAction)));
$("#observerPreset").addEventListener("change",event=>{
  if(event.target.value==="custom")return;
  const [lat,lon]=event.target.value.split(",").map(Number);
  $("#observerLat").value=lat;$("#observerLon").value=lon;
  readObserverInputs();
});
["observerLat","observerLon"].forEach(id=>$("#"+id).addEventListener("change",()=>{
  $("#observerPreset").value="custom";
  readObserverInputs();
}));
$("#trajectoryWindow").addEventListener("change",()=>loadSelectedTrajectory());
$("#travelButton").addEventListener("click",()=>{
  const destination=$("#scaleDestination").value;
  if(destination==="solar"){setAtlasMode("solar",true);return;}
  if(["stars","galaxies","quasars"].includes(destination)){$("#universeDataset").value=destination;setAtlasMode("universe",true);}
});
$("#positionModel").addEventListener("change",loadPositions);
$("#libraryButton").addEventListener("click",async()=>{$("#dataLibrary").showModal();try{await loadDataLibrary();}catch(error){$("#dataLibrarySummary").textContent=error.message;}});
$("#dataLibrary").addEventListener("click",event=>{if(event.target===$("#dataLibrary"))$("#dataLibrary").close();});
$("#recalculateButton").addEventListener("click",applyEpoch);
$("#nowButton").addEventListener("click",()=>{setDate(new Date());applyEpoch();});
$("#dateBack").addEventListener("click",()=>{const date=readEpochDate();date.setUTCDate(date.getUTCDate()-1);setDate(date);applyEpoch();});
$("#dateForward").addEventListener("click",()=>{const date=readEpochDate();date.setUTCDate(date.getUTCDate()+1);setDate(date);applyEpoch();});
$("#timeLapseToggle").addEventListener("click",()=>timeLapseActive?stopTimeLapse():startTimeLapse());
$("#distanceFrom").addEventListener("change",updateDistanceMeter);$("#distanceTo").addEventListener("change",updateDistanceMeter);
$("#railCollapse").addEventListener("click",event=>{const rail=$("#objectRail"),collapsed=rail.classList.toggle("collapsed");event.currentTarget.textContent=collapsed?"⌃":"⌄";event.currentTarget.setAttribute("aria-expanded",String(!collapsed));event.currentTarget.setAttribute("aria-label",collapsed?"Expand object cards":"Minimize object cards");});
$("#exploreCollapse").addEventListener("click",event=>{const bar=$("#experience .atlas-modebar"),collapsed=bar.classList.toggle("collapsed");event.currentTarget.textContent=collapsed?"⌄":"⌃";event.currentTarget.setAttribute("aria-expanded",String(!collapsed));event.currentTarget.setAttribute("aria-label",collapsed?"Expand exploration controls":"Collapse exploration controls");});
$("#zoomIn").addEventListener("click",()=>sceneView?.zoomIn());
$("#zoomOut").addEventListener("click",()=>sceneView?.zoomOut());
$("#viewHome").addEventListener("click",()=>{closeDetails();sceneView?.reset();});
$("#detailGo").addEventListener("click",()=>flyToSelected?.());
$("#freeCamera").addEventListener("click",event=>{
  const on=sceneView?.setFreeCamera(event.currentTarget.getAttribute("aria-pressed")!=="true");
  announce(on?"Free camera: scroll toward anything, drag the sky to look around, right-drag to move.":currentMode==="models"?"Free camera is not used in 3D Models.":"Free camera off: the view turns around its middle.");
});
$("#closePanel").addEventListener("click",closeDetails);
$("#viewAll").addEventListener("click",()=>{searchText="";selectedType="All";$("#searchInput").value="";drawFilters();drawObjects();closeDetails();});
$("#filterToggle").addEventListener("click",()=>$("#filterDock").classList.toggle("open"));
$("#closeFilters").addEventListener("click",()=>$("#filterDock").classList.remove("open"));
$("#motionToggle").addEventListener("click",event=>{
  const button=event.currentTarget;
  let active=button.classList.toggle("active");
  if(manualMode){manualMode=false;sceneView?.setManualMode(false);active=true;button.classList.add("active");syncSpaceDock();}
  sceneView?.setMotion(active);
  button.innerHTML=active?ICON_PAUSE:ICON_PLAY;
  button.setAttribute("aria-label",active?"Pause scene motion":"Resume scene motion");
});
$("#fullscreenButton").addEventListener("click",async()=>{
  // Studio: full-screen the whole page, not #experience. Studio panels are appended to <body>,
  // and the browser draws only the full-screen element's subtree, so they would be hidden.
  try{await toggleFull();}catch(error){announce(error.message.startsWith("Press")?error.message:"Full screen is not available in this browser.");}
});
document.addEventListener("fullscreenchange",()=>{
  $("#fullscreenButton").setAttribute("aria-label",document.fullscreenElement?"Exit full screen":"Enter full screen");
  sceneView?.resize?.();
  requestAnimationFrame(()=>sceneView?.resize?.());
  setTimeout(()=>sceneView?.resize?.(),140);
});
$("#aboutButton").addEventListener("click",()=>$("#aboutDialog").showModal());
$("#aboutInline").addEventListener("click",()=>$("#aboutDialog").showModal());
$("#aboutDialog").addEventListener("click",event=>{if(event.target===$("#aboutDialog"))$("#aboutDialog").close();});
document.addEventListener("keydown",event=>{
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){event.preventDefault();openOrbWindow("search");$("#searchInput").focus();}
  if(event.key==="Escape"){
    if(detailPanel.classList.contains("open"))closeDetails();
    if(!$("#winOptions")?.classList.contains("is-collapsed"))$("#closeLayers").click();
    $("#filterDock").classList.remove("open");
  }
  if(document.body.classList.contains("studio-overlay-open"))return;
  if(!event.metaKey&&!event.ctrlKey&&!event.altKey&&event.key.toLowerCase()==="h"&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||"")){
    $("#hudCollapseAll")?.click();
  }
});
// Studio bridge (claude edition): lets studio.js reach the live scene and the
// app's own actions without reaching into module scope.
window.__antariksha={
  get scene(){return sceneView;},
  setAtlasMode:(mode,travel=true)=>setAtlasMode(mode,travel),
  openWindow:name=>openOrbWindow(name),
  announce:message=>announce(message),
  selectObject:id=>selectObject(id),
  selectCard:cardId=>selectCardById(cardId),
  getEpoch:()=>window.__antarikshaClock?.date||readEpochDate(),
  setEpoch:date=>{const clock=window.__antarikshaClock;if(clock)clock.set(date.getTime());else{setDate(date);applyEpoch();}},
  /** The date box of the program follows the running clock; load brings every number on the cards up to that date. */
  syncEpoch:(date,load=true)=>{setDate(date);if(load)applyEpoch();},
  setPositions:(records,date)=>{positions=new Map(records.map(item=>[item.id,item]));sceneView?.setPositions(records);if(date)setDate(date);},
  getCards:()=>v2Cards,
  getRecords:()=>exploreRecords,
  goTo:()=>flyToSelected?.(),
  canGo:()=>Boolean(flyToSelected),
  closeDetails:()=>closeDetails(),
  getLayer:id=>layerPreferences[id],
  setLayer:async(id,on)=>{
    const input=document.querySelector(`#layerOptions [data-layer="${id}"]`);
    if(input){if(input.checked!==Boolean(on)){input.checked=Boolean(on);input.dispatchEvent(new Event("change",{bubbles:true}));}return;}
    layerPreferences[id]=Boolean(on);
    if(id==="constellations"&&on)await loadConstellations();
    if(id==="meteor")sceneView?.setMeteorShower(on?lastMeteorShower:"off",Boolean(on));
    else sceneView?.setLayer(id,Boolean(on));
    syncSpaceDock();
  },
  getOrbits:()=>orbitPrefs,
  setOrbits:(id,on)=>{if(id==="all"){setAllOrbits(on);return;}orbitPrefs.categories[id]=on;if(on)orbitPrefs.all=true;applyOrbitPrefs();renderOrbitControls();},
  // for "Put all settings back": all orbits as they came, or as given (undo)
  putOrbits:(to={all:true,categories:Object.fromEntries(ORBIT_GROUPS.map(g=>[g.id,true])),hidden:[]})=>{Object.assign(orbitPrefs,structuredClone(to));applyOrbitPrefs();renderOrbitControls();},
  getPaths:()=>trajectoryPrefs,
  getPositions:()=>positions,
  getObjects:()=>atlasObjects,
  getObserver:()=>({...observer}),
  getModel:()=>$("#positionModel")?.value||"spice",
  getMode:()=>currentMode,
  getModels:()=>localModels,
  focusUniverse:record=>{sceneView?.focusUniverseRecord(record);selectPoint(record);},
  loadModel:id=>{const sel=$("#modelAsset");if(!localModels.some(m=>m.id===id))return false;if(![...sel.options].some(o=>o.value===id)){$("#searchInput").value="";drawModelOptions();}sel.value=id;loadSelectedModel();window.dispatchEvent(new CustomEvent("antariksha:model-selected",{detail:localModels.find(m=>m.id===id)}));return true;},
  getSatelliteFilter:()=>({...satelliteFilter}),
  setSatelliteFilter:change=>setSatelliteFilter(change),
  getSatelliteGroup:()=>satelliteGroup,
  setSatelliteGroup:(id,keep={})=>{satelliteGroup=id||"";satelliteFilter={country:"",use:"",orbit:"",user:"",since:"",q:"",...keep};$("#satelliteFeed").value="all";$("#searchInput").value=satelliteFilter.q;if(currentMode==="satellites")return loadSatellites(satelliteFilter.q);setAtlasMode("satellites",true);},
  countSatellites:key=>countSatellites(key),
  getSatellitePlaces:()=>satellitePlaces,
  getSatelliteTotal:()=>satelliteRecordsAll.length,
  selectSatellite:id=>{const record=exploreRecords.find(item=>item.id===id);if(record){sceneView?.focusSatelliteRecord(record);selectPoint(record);}},
  showSatellitesOf:(id,name)=>{satelliteGroup="";satelliteFilter={...satelliteFilter,country:id,use:"",orbit:"",user:"",since:""};populateSatelliteCountries([{id,name,kind:"country",count:0}]);$("#satelliteCountry").value=id;$("#satelliteFeed").value="all";$("#searchInput").value="";if(currentMode==="satellites")loadSatellites("");else setAtlasMode("satellites",true);},
  getUniverseCatalog:()=>currentUniverseCatalog,
  /** For a saved view: what finds the open star, galaxy or satellite again. */
  getPicked:()=>picked&&["universe","satellites"].includes(currentMode)&&exploreRecords.includes(picked)?{id:picked.id??null,name:String(picked.properName||picked.name||picked.id||"").slice(0,120)}:null,
  showPicked:async(mode,catalog,wanted)=>{
    if(mode==="universe")await loadUniverse(catalog||"stars");
    if(!wanted)return true;
    for(let i=0;i<40&&currentMode===mode;i++){      // satellites come with the change of the mode
      const record=exploreRecords.find(item=>wanted.id!=null&&item.id===wanted.id)||exploreRecords.find(item=>(item.properName||item.name)===wanted.name);
      if(record){if(mode==="satellites")sceneView?.focusSatelliteRecord(record);else sceneView?.focusUniverseRecord(record);selectPoint(record);return true;}
      if(mode==="universe")break;
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    return false;
  },
  loadUniverse:catalog=>{const sel=$("#universeDataset");if(sel)sel.value=catalog;return loadUniverse(catalog);},
};
init();
window.dispatchEvent(new CustomEvent("antariksha:app-ready"));
