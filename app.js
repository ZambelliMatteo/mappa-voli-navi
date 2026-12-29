"use strict";
const BUILD = "20261229v";
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
/* Icone SVG lineari dallo sprite in index.html: niente emoji nell'UI. */
const icon = (name, cls="") => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

/* ---------- Mappa leggera: canvas, niente animazioni pesanti ---------- */
const canvasRenderer = L.canvas({padding:0.4});
const map = L.map("map", {
  worldCopyJump:true, zoomControl:true, attributionControl:true,
  preferCanvas:true, renderer:canvasRenderer,
  zoomAnimation:true, fadeAnimation:false, markerZoomAnimation:false,
  inertia:true, wheelPxPerZoomLevel:90
}).setView([28, 12], 2);
/* Tile SEMPRE aggiornate durante gesto e zoom: con updateWhenIdle:true +
   updateWhenZooming:false (build <=j) durante il pinch Leaflet non chiedeva
   tile nuove e scalava le vecchie — rettangolo grigio sempre più piccolo
   zoomando fuori, etichette enormi sfocate zoomando dentro/pan, con rete
   lenta il riempimento arrivava secondi dopo (video telefono 2026-12-29,
   riprodotto in locale con tile ritardate 900 ms: 0 tile caricate a metà
   zoom-out). keepBuffer:2 precarica il contorno per pan fluidi. */
const tileOpts = {
  maxZoom:18, maxNativeZoom:16, keepBuffer:1,
  updateWhenIdle:false, updateWhenZooming:true,
  attribution:'© OpenStreetMap · Esri · Voli adsb.fi/adsb.lol · Navi Open Waters/facha.dev/Digitraffic · Meteo Open-Meteo'
};
L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", tileOpts).addTo(map);
const labelsLayer = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  {...tileOpts, opacity:0.85, attribution:""});
function syncLabels(){ const z=map.getZoom(); if(z>=4 && !map.hasLayer(labelsLayer)) labelsLayer.addTo(map); if(z<4 && map.hasLayer(labelsLayer)) map.removeLayer(labelsLayer); }
syncLabels();
map.zoomControl.setPosition("topright");

/* Pannelli canvas propri: meteo a zone sotto, sagome mezzi sopra.
   Un solo canvas per layer: migliaia di sagome senza migliaia di nodi DOM. */
map.createPane("weatherPane"); map.getPane("weatherPane").style.zIndex = 350;
map.createPane("vehiclePane"); map.getPane("vehiclePane").style.zIndex = 460;
map.getPane("weatherPane").style.pointerEvents = "none";
map.getPane("vehiclePane").style.pointerEvents = "none";
const routeLayer = L.layerGroup().addTo(map);

function makeOverlay(paneName){
  const canvas = document.createElement("canvas");
  canvas.className = "overlay-canvas";
  map.getPane(paneName).appendChild(canvas);
  return {canvas, ctx:canvas.getContext("2d")};
}
const weatherOverlay = makeOverlay("weatherPane");
const vehicleOverlay = makeOverlay("vehiclePane");
/* DPR: meteo a 1x (zone sfumate: la retina è solo spreco di pixel da
   riempire), mezzi 1.25 su telefono / 1.5 desktop. Prima entrambi 1.5:
   con Vento+Pioggia+Temp il canvas meteo pieno schermo veniva filtrato
   col blur a 585x1266 px per layer, a ogni ridisegno (Matteo 2026-12-29:
   "fa fatica se attivo contemporaneamente meteo pioggia vento"). */
const DPR = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5);
weatherOverlay.dpr = 1;
vehicleOverlay.dpr = DPR;
function sizeOverlays(){
  const size = map.getSize(), tl = map.containerPointToLayerPoint([0,0]);
  for(const o of [weatherOverlay, vehicleOverlay]){
    /* Ridimensiona solo se cambia davvero: assegnare width/height a ogni
       ridisegno cancella e rialloca il canvas (costoso durante i gesti). */
    const w = Math.round(size.x * o.dpr), h = Math.round(size.y * o.dpr);
    if(o.canvas.width !== w || o.canvas.height !== h){
      o.canvas.width = w; o.canvas.height = h;
      o.canvas.style.width = size.x + "px";
      o.canvas.style.height = size.y + "px";
    }
    L.DomUtil.setPosition(o.canvas, tl);
  }
}
sizeOverlays();

const flightCats = {
  linea:{label:"Di linea", color:"#ffb02e"},
  cargo:{label:"Cargo", color:"#ff7a45"},
  militari:{label:"Militari", color:"#ff5c7a"},
  altri:{label:"Altri", color:"#e2e8f0"}
};
const shipCats = {
  passeggeri:{label:"Passeggeri", color:"#38d6e8"},
  cargo:{label:"Cargo", color:"#2ee59d"},
  petroliere:{label:"Petroliere", color:"#c084fc"},
  militari:{label:"Militari", color:"#ff5c7a"},
  altre:{label:"Altre", color:"#e2e8f0"}
};
const activeFlights = new Set(Object.keys(flightCats));
const activeShips = new Set(Object.keys(shipCats));
let flights = new Map(), ships = new Map();
/* Cache persistente mezzi recenti: alla riapertura la mappa è già popolata
   mentre la copertura si ricarica in background. Solo campi essenziali. */
try{
  const saved = JSON.parse(localStorage.getItem("mappa-voli-cache")||"null");
  if(saved && Date.now()-saved.t < 30*60*1000)
    for(const a of saved.items) if(a.hex && a.seenAt > Date.now()-30*60*1000){ a._h = stableHash(a.hex); flights.set(a.hex.toLowerCase(), a); }
}catch(e){}
let persistTimer = null;
function persistFlights(){
  clearTimeout(persistTimer);
  persistTimer = setTimeout(()=>{
    try{
      const items=[...flights.values()].sort((a,b)=>b.seenAt-a.seenAt).slice(0,1800).map(a=>({hex:a.hex,flight:a.flight,r:a.r,t:a.t,lat:a.lat,lon:a.lon,track:a.track,gs:a.gs,alt_baro:a.alt_baro,category:a.category,source:a.source,seenAt:a.seenAt}));
      localStorage.setItem("mappa-voli-cache", JSON.stringify({t:Date.now(),items}));
    }catch(e){}
  }, 8000);
}
let paused = false, detailOpenSince = 0;
let mode = "voli";
try{ const saved = localStorage.getItem("mappa-voli-navi-mode"); if(saved==="voli"||saved==="navi") mode = saved; }catch(e){}
let userLatLng = null, userMarker = null, userCircle = null, locateWatch = null;
let selected = null;
let selectedRoute = null; /* {hex,o,d,lat,lon}: rotta da ridisegnare a ogni refresh posizione */
let detailToken = 0; /* solo l'ultima selezione può scrivere nella scheda (niente ghost) */
const weatherOn = new Set();
let weatherData = null; /* {cols,rows,bounds,values:[{temp,rain,snow,wind}]} */
let weatherTimer = null, refreshTimer = null, moveDebounce = null, emptyRetries = 0;
let refreshGen = 0, refreshCtl = null;
let drawnItems = []; /* {x,y,item,kind} per hit-test al tocco */
/* ---------- Impostazioni personali (solo browser) ----------
   Avatar/nome/colori/font/preferenze in localStorage con chiave
   versionata: al ritorno il sito ricorda tutto, senza server.
   L'applicazione visiva iniziale avviene anche da script inline in
   <head> (prima del primo disegno, niente flash). */
const SETTINGS_KEY = "waradar-settings-v1";
const FONT_STACKS = {
  system:'Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
  rounded:'ui-rounded,"SF Pro Rounded",system-ui,sans-serif',
  serif:'Georgia,"Times New Roman",serif',
  mono:'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
  poppins:'Poppins,system-ui,sans-serif',
  grotesk:'"Space Grotesk",system-ui,sans-serif'
};
const GOOGLE_FONTS = {poppins:"Poppins:wght@400;700;800", grotesk:"Space+Grotesk:wght@400;700"};
const DEFAULT_SETTINGS = {name:"", avatar:"", accent:"#ffb02e", theme:"dark", font:"system",
  fontFamily:FONT_STACKS.system, shapeScale:1, animations:true, units:"kmh",
  defaultMode:"voli", defaultWeather:[]};
let settings = {...DEFAULT_SETTINGS};
try{ const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)||"null");
  if(saved && typeof saved==="object") settings = {...DEFAULT_SETTINGS, ...saved};
}catch(e){}
if(settings.defaultMode==="voli" || settings.defaultMode==="navi") mode = settings.defaultMode;
function saveSettings(){
  try{ localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); return true; }
  catch(e){ const m=$("#settingsMsg"); if(m) m.textContent="Memoria del browser piena: riduci o rimuovi l'avatar."; return false; }
}
function loadGoogleFont(key){
  if(!GOOGLE_FONTS[key] || document.querySelector(`link[data-gfont="${key}"]`)) return;
  const l=document.createElement("link"); l.rel="stylesheet"; l.dataset.gfont=key;
  l.href=`https://fonts.googleapis.com/css2?family=${GOOGLE_FONTS[key]}&display=swap`;
  document.head.appendChild(l);
}
function applySettings(){
  const r=document.documentElement;
  r.style.setProperty("--accent", settings.accent);
  r.dataset.theme=settings.theme;
  settings.fontFamily=FONT_STACKS[settings.font]||FONT_STACKS.system;
  r.style.setProperty("--font", settings.fontFamily);
  r.classList.toggle("no-anim", !settings.animations);
  map.options.zoomAnimation=settings.animations;
  loadGoogleFont(settings.font);
  const initial=(settings.name.trim()[0]||"W").toUpperCase();
  for(const [img,ini] of [["#accountAvatar","#accountInitial"],["#settingsAvatar","#settingsInitial"]]){
    const i=$(img), n=$(ini); if(!i||!n) continue;
    if(settings.avatar){ i.src=settings.avatar; i.hidden=false; n.hidden=true; }
    else { i.hidden=true; i.removeAttribute("src"); n.hidden=false; n.textContent=initial; }
  }
  const nm=$("#accountName");
  nm.textContent=settings.name.trim(); nm.hidden=!settings.name.trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content",
    settings.theme==="light" ? "#f8fbff" : "#07111f");
}
function syncSettingsUI(){
  $("#setName").value=settings.name;
  $("#setAccent").value=settings.accent;
  $("#setTheme").value=settings.theme;
  $("#setFont").value=settings.font;
  $("#setShapeScale").value=settings.shapeScale;
  $("#shapeScaleVal").textContent="×"+Number(settings.shapeScale).toFixed(2);
  $("#setAnimations").checked=settings.animations;
  $("#setUnits").value=settings.units;
  $("#setDefaultMode").value=settings.defaultMode;
  document.querySelectorAll("[data-set-weather]").forEach(c=>c.checked=settings.defaultWeather.includes(c.dataset.setWeather));
  document.querySelectorAll("#accentSwatches button").forEach(b=>
    b.classList.toggle("active", b.dataset.color.toLowerCase()===settings.accent.toLowerCase()));
}
function updateSetting(patch, redraw=false){
  settings={...settings, ...patch}; applySettings(); syncSettingsUI(); saveSettings();
  if(redraw){ spriteCache.clear(); renderMarkers(true); }
}
/* Avatar: ritaglio quadrato centrale, max 256px, JPEG compresso.
   Se la quota localStorage non basta, riprova a 160px. */
async function processAvatar(file){
  const msg=$("#settingsMsg"); msg.textContent="";
  try{
    const bmp=await createImageBitmap(file);
    for(const size of [256,160]){
      const c=document.createElement("canvas"); c.width=c.height=size;
      const ctx=c.getContext("2d"), side=Math.min(bmp.width,bmp.height);
      ctx.drawImage(bmp,(bmp.width-side)/2,(bmp.height-side)/2,side,side,0,0,size,size);
      const data=c.toDataURL("image/jpeg",0.82);
      const prev=settings.avatar; settings.avatar=data;
      if(saveSettings()){ applySettings(); msg.textContent="Avatar salvato su questo dispositivo."; return; }
      settings.avatar=prev;
    }
    msg.textContent="Immagine troppo pesante per la memoria del browser.";
  }catch(e){ msg.textContent="Immagine non leggibile: provane un'altra."; }
}
function initSettings(){
  const sw=$("#accentSwatches");
  for(const color of ["#ffb02e","#38d6e8","#2ee59d","#ff5c7a","#c084fc","#60a5fa","#facc15","#ffffff"]){
    const b=document.createElement("button"); b.type="button"; b.dataset.color=color;
    b.style.background=color; b.title=color; b.setAttribute("aria-label","Accento "+color);
    b.onclick=()=>updateSetting({accent:color});
    sw.appendChild(b);
  }
  const panelEl=$("#settingsPanel"), btn=$("#settingsBtn");
  const setOpen=open=>{ panelEl.classList.toggle("closed",!open);
    btn.setAttribute("aria-expanded",String(open)); if(open) setPanel(false); };
  btn.onclick=()=>setOpen(panelEl.classList.contains("closed"));
  $("#settingsClose").onclick=()=>setOpen(false);
  /* Chiusura toccando fuori dalla finestra o con Escape. */
  document.addEventListener("pointerdown",e=>{
    if(panelEl.classList.contains("closed")) return;
    if(panelEl.contains(e.target) || btn.contains(e.target)) return;
    setOpen(false);
  });
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape" && !panelEl.classList.contains("closed")) setOpen(false);
  });
  $("#avatarGalleryBtn").onclick=()=>$("#avatarGallery").click();
  $("#avatarPhotoBtn").onclick=()=>$("#avatarPhoto").click();
  for(const id of ["#avatarGallery","#avatarPhoto"])
    $(id).onchange=e=>{ const f=e.target.files?.[0]; if(f) processAvatar(f); e.target.value=""; };
  $("#avatarRemoveBtn").onclick=()=>updateSetting({avatar:""});
  $("#setName").oninput=e=>updateSetting({name:e.target.value});
  $("#setAccent").oninput=e=>updateSetting({accent:e.target.value});
  $("#setTheme").onchange=e=>updateSetting({theme:e.target.value});
  $("#setFont").onchange=e=>updateSetting({font:e.target.value});
  $("#setShapeScale").oninput=e=>updateSetting({shapeScale:Number(e.target.value)},true);
  $("#setAnimations").onchange=e=>updateSetting({animations:e.target.checked});
  $("#setUnits").onchange=e=>updateSetting({units:e.target.value});
  $("#setDefaultMode").onchange=e=>{ updateSetting({defaultMode:e.target.value});
    if(mode!==e.target.value) setMode(e.target.value); };
  document.querySelectorAll("[data-set-weather]").forEach(c=>c.onchange=()=>{
    const list=[...document.querySelectorAll("[data-set-weather]:checked")].map(x=>x.dataset.setWeather);
    updateSetting({defaultWeather:list}); applyDefaultWeather();
  });
  $("#settingsReset").onclick=()=>{
    settings={...DEFAULT_SETTINGS};
    try{ localStorage.removeItem(SETTINGS_KEY); }catch(e){}
    applySettings(); syncSettingsUI(); spriteCache.clear(); renderMarkers(true);
    $("#settingsMsg").textContent="Impostazioni ripristinate.";
  };
  applySettings(); syncSettingsUI();
}
function applyDefaultWeather(){
  for(const key of ["wind","rain","temp"]){
    const want=settings.defaultWeather.includes(key);
    if(want) weatherOn.add(key); else weatherOn.delete(key);
    document.querySelector(`[data-weather="${key}"]`)?.setAttribute("aria-pressed",String(want));
  }
  renderWeatherLegend();
  if(weatherOn.size) scheduleWeather(0); else { weatherData=null; drawWeather(); }
}
function fmtSpeed(kn, digits=0){
  if(!Number.isFinite(kn)) return "—";
  return settings.units==="kn" ? Number(kn).toFixed(digits)+" nodi"
                               : Math.round(kn*1.852)+" km/h";
}


/* Cache breve per URL: tornare su un'area appena vista non riscarica. */
const fetchCache = new Map();
async function fetchJson(url, timeout=12000, signal=null, cacheMs=0){
  if(cacheMs){
    const hit = fetchCache.get(url);
    if(hit && Date.now()-hit.t < cacheMs) return hit.data;
  }
  const ctl = new AbortController();
  const t = setTimeout(()=>ctl.abort(), timeout);
  const onAbort = () => ctl.abort();
  if(signal){ if(signal.aborted) ctl.abort(); else signal.addEventListener("abort", onAbort, {once:true}); }
  try{
    const r = await fetch(url, {signal:ctl.signal, headers:{Accept:"application/json"}});
    if(!r.ok){ const err=new Error(`HTTP ${r.status}`); err.status=r.status; throw err; }
    const data = await r.json();
    if(cacheMs){
      fetchCache.set(url, {t:Date.now(), data});
      if(fetchCache.size > 120){ const k = fetchCache.keys().next().value; fetchCache.delete(k); }
    }
    return data;
  } finally { clearTimeout(t); if(signal) signal.removeEventListener("abort", onAbort); }
}
async function inBatches(jobs, size, signal){
  const results = [];
  for(let i=0;i<jobs.length;i+=size){
    if(signal && signal.aborted) throw new Error("abort");
    results.push(...await Promise.all(jobs.slice(i,i+size).map(j=>j())));
  }
  return results;
}

/* ---------- Copertura dell'intera area visibile ---------- */
function viewBounds(pad=0.08){ return map.getBounds().pad(pad); }
function inView(lat, lon, b){ return lat >= b.getSouth() && lat <= b.getNorth() && lon >= b.getWest() && lon <= b.getEast(); }
const hubs = [
  [42,12],[48,9],[51,10],[40,-4],[52,-1],[48,2],[60,18],[59,10],[55,13],[50,20],[41,29],[38,24],
  [25,55],[24,47],[19,73],[13,80],[28,77],[1,104],[13,101],[35,139],[37,127],[31,121],[22,114],
  [-33,151],[-37,175],[-27,153],[40,-74],[34,-118],[41,-87],[29,-95],[43,-79],[49,-123],[61,-150],
  [19,-99],[-23,-46],[-34,-58],[-12,-77],[4,-74],[6,3],[-26,28],[30,31],[33,-7],[55,37],[64,-21],
  [21,-157],[35,-106],[39,-98],[45,-75],[26,-80],[47,-122],[37,-122],[-6,107],[3,102],[23,90],
  [-22.9,-43.2],[-33.4,-70.7],[-3.1,-60],[10.5,-66.9]
];
/* Centri sudamericani GARANTITI: interrogati per primi a ogni refresh
   (se dentro l'area visibile). Verificato dal vivo 2026-12-29 via
   adsb.lol/proxy: San Paolo 111-112 aerei, Rio 90-91, Buenos Aires 19,
   Santiago 7, Lima 1, Bogotà 1, Manaus/Caracas 0 (copertura ricevitori). */
const guaranteedCenters = [[-23,-46],[-22.9,-43.2],[-34,-58],[-33.4,-70.7],[-12,-77],[4,-74],[-3.1,-60],[10.5,-66.9]];
/* Centri di query distribuiti su TUTTA l'area visibile: griglia regolare
   (passo ~raggio query) + hub reali, con tetto per zoom e richieste in
   parallelo a gruppi. Così anche a vista mondiale/continentale la mappa
   è popolata ovunque, non solo vicino a 3-4 hub. */
function queryCenters(){
  const z = map.getZoom(), b = viewBounds(0.1), c = map.getCenter();
  if(z >= 8) return [[c.lat, c.lng]];
  const cap = z<=2 ? 48 : z===3 ? 32 : z===4 ? 24 : z===5 ? 14 : z===6 ? 8 : 3;
  const south=clamp(b.getSouth(),-72,80), north=clamp(b.getNorth(),-72,80);
  const west=clamp(b.getWest(),-180,180), east=clamp(b.getEast(),-180,180);
  const hDeg = Math.max(north-south, 2), wDeg = Math.max(east-west, 2);
  const aspect = wDeg / hDeg;
  let rows = Math.max(1, Math.round(Math.sqrt(cap/aspect)));
  let cols = Math.max(1, Math.round(cap/rows));
  /* Passo minimo ~5,5° di latitudine: sotto, le query si sovrappongono. */
  rows = clamp(rows, 1, Math.max(1, Math.ceil(hDeg/5.5)));
  cols = clamp(cols, 1, Math.max(1, Math.ceil(wDeg/5.5)));
  const out = [];
  /* Centro vista per primo: dopo un pan in area nuova (es. Romania nel
     video, contatore 0) la prima query copre subito ciò che si guarda,
     non un hub lontano che riempie il budget. */
  out.push([c.lat, c.lng]);
  const minDist = 420000;
  const push = (lat,lon,force=false)=>{
    if(out.length >= cap) return;
    if(force || out.every(q=>map.distance(q,[lat,lon]) > minDist)) out.push([lat,lon]);
  };
  /* Sud America per primo, senza filtro distanza (San Paolo/Rio distano
     ~360 km: col minDist Rio veniva scartata). */
  for(const p of guaranteedCenters) if(inView(p[0],p[1],b)) push(p[0],p[1],true);
  /* Hub reali dentro l'area, INTERLACCIATI per settore di longitudine
     (Americhe/Atlantico-Europa/Asia-Pacifico a rotazione): prima gli hub
     europei riempivano il tetto e le Americhe restavano scoperte. */
  const inside = hubs.filter(p=>inView(p[0],p[1],b));
  const sectors = [[],[],[],[]];
  for(const p of inside) sectors[clamp(Math.floor((p[1]+180)/90),0,3)].push(p);
  for(let i=0,added=true;added;i++){ added=false;
    for(const sec of sectors) if(sec[i]){ push(sec[i][0],sec[i][1]); added=true; } }
  for(let j=0;j<rows;j++) for(let i=0;i<cols;i++)
    push(south + hDeg*(j+.5)/rows, west + wDeg*(i+.5)/cols);
  if(!out.length) out.push([c.lat, c.lng]);
  return out;
}

const ports = [
  [41.15,13.57],[44.4,8.93],[45.45,12.32],[40.84,14.25],[38.7,-9.15],[36.14,-5.35],[43.3,5.37],
  [51.95,4.14],[53.54,9.99],[54.35,18.65],[59.91,10.75],[60.16,24.94],[59.33,18.07],[55.68,12.57],
  [37.94,23.64],[41.01,28.97],[31.2,29.9],[25.27,55.3],[1.26,103.82],[22.3,114.16],[31.23,121.5],
  [35.45,139.65],[37.46,126.6],[-33.86,151.2],[40.68,-74.02],[29.76,-95.37],[33.75,-118.22],
  [49.28,-123.12],[-23.96,-46.33],[-34.6,-58.37],[6.45,3.4],[-33.92,18.42],[19.07,72.87],
  [51.5,0.5],[48.4,-4.5],[43.6,3.9],[39.5,2.9],[35.9,14.5],[44.8,20.5],[57.7,11.9],[53.3,-6.2],
  [25.8,-80.2],[32.8,-79.9],[42.35,-71.05],[47.6,-122.3],[19.2,-96.1],[-12.05,-77.15],[-22.9,-43.2],
  [13.75,100.5],[10.8,106.7],[14.6,121],[34.7,135.4],[-36.85,174.8],[-31.95,115.85],[6.9,79.85]
];
const cargoPrefixes = new Set(["FDX","UPS","GTI","CLX","BOX","ABW","MPH","NCA","CKS","KAL","CAL","EVA","UAE","QTR","THY","SIA","CPA","AHK","DHK","BCS","TAY","LCO","MSR","ICL","AZG","SRR","ABX","ATN","WGN","KFS","PAC","MNB","TUP","VDA","ADB"]);
const militaryPrefixes = new Set(["RCH","REACH","CNV","NAVY","ARMY","USAF","RAF","RRR","ASY","GAF","FAF","IAM","AME","PLF","HUAF","CEF","SVF","NOW","DAF","BAF","NAF","LAGR","QID","HERKY","DUKE","EVAC","PAT","SAM","AF1","AF2","VENUS","EXEC","SPAR","BOXER","JAKE","TOPCAT","NATO","MAGMA","CFC","RSD","TTF","SHF","UAF","PSAF"]);
const militaryTypes = new Set(["C17","C130","C30J","A400","K35R","KC35","KC10","K35E","C5M","C5","E3CF","E3TF","E6","P8","P3","EP3","RC35","U2","RQ4","MQ9","F16","F15","F18","F35","F22","EUFI","TOR","RFAL","GRIP","A10","B52","B1","B2","T38","T6","H47","H60","H64","NH90","EH10","A109","AS32","C295","C27J","CN35","AT72","P180"]);
const heliTypes = new Set(["H47","H60","H64","NH90","EH10","A109","AS32","B06","B407","B412","EC35","EC45","H135","H145","H500","R44","R66","S76","S92","AW13","AW16","AW18","MI8","MI17","UH1","CH47","V22"]);
function classifyFlight(a, militaryIds){
  const flight=(a.flight||"").trim().toUpperCase(), prefix=flight.slice(0,3), type=(a.t||"").toUpperCase();
  if(militaryIds.has((a.hex||"").toLowerCase()) || militaryPrefixes.has(prefix) || militaryTypes.has(type) || a.dbFlags===1) return "militari";
  if(cargoPrefixes.has(prefix) || /cargo|freight|logistics/i.test(a.ownOp||"")) return "cargo";
  if(/^[A-Z]{3}\d/.test(flight)) return "linea";
  return "altri";
}
const corsProxy = (host, url) => `https://${host}/?${encodeURIComponent(url)}`;
/* Rotte voli verificate dal vivo 2026-12-29 con Origin GitHub Pages:
   adsb.fi/adsb.lol diretti NON inviano header CORS (browser li blocca);
   via corsproxy.link/corsproxy.site rispondono 200 con CORS * (~1 s da
   server, ma 429 frequenti sotto carico: il rate-limit è il collo di
   bottiglia). airplanes.live diretto ora richiede API key (403
   "Missing or invalid API key", verificato 2026-12-29): rimosso.
   OpenSky: CORS solo per la propria origin, inutilizzabile. */
function flightRoutes(radius){
  return [
    {label:"adsb.lol via corsproxy.link", url:(lat,lon)=>corsProxy("corsproxy.link", `https://api.adsb.lol/v2/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)},
    {label:"adsb.lol via corsproxy.site", url:(lat,lon)=>corsProxy("corsproxy.site", `https://api.adsb.lol/v2/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)},
    {label:"adsb.fi via corsproxy.link", url:(lat,lon)=>corsProxy("corsproxy.link", `https://opendata.adsb.fi/api/v3/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)},
    {label:"adsb.fi via corsproxy.site", url:(lat,lon)=>corsProxy("corsproxy.site", `https://opendata.adsb.fi/api/v3/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)}
  ];
}
function countInArea(respectFilters=true){
  /* Contatore = mezzi nelle categorie attive dentro i confini ESATTI
     della vista: coerente con ciò che si vede, niente salti da pad. */
  const vb = map.getBounds();
  let n = 0;
  if(mode==="voli") for(const a of flights.values())
    if(inView(a.lat,a.lon,vb) && (!respectFilters || activeFlights.has(a.category))) n++;
  else for(const x of ships.values())
    if(inView(x.lat,x.lon,vb) && (!respectFilters || activeShips.has(x.category))) n++;
  return n;
}
async function loadFlights(signal){
  const z = map.getZoom(), b = viewBounds(0.12);
  const all = queryCenters();
  /* PRIORITÀ ASSOLUTA all'area guardata: centro vista (o posizione utente
     se dentro la vista). Prima l'ordine bilanciato per settori seppelliva
     il centro e il rendering avveniva solo a TUTTI i centri finiti:
     contatore 0 per decine di secondi su 4G (screenshot 2026-12-29). */
  const priority = (userLatLng && inView(userLatLng[0], userLatLng[1], b) && z>=6)
    ? [userLatLng[0], userLatLng[1]] : all[0];
  const isGuaranteed = p => guaranteedCenters.some(g=>g[0]===p[0]&&g[1]===p[1]);
  const near = (p,q)=>Math.abs(p[0]-q[0])<0.05 && Math.abs(p[1]-q[1])<0.05;
  const head = all.filter(p=>isGuaranteed(p)&&!near(p,priority)).slice(0,4);
  const rest = all.filter(p=>!near(p,priority)&&!head.includes(p));
  /* Resto bilanciato per settore di longitudine (6 settori da 60°):
     tutti i continenti a rotazione, Sud America garantito in testa. */
  const sectors=[[],[],[],[],[],[]];
  for(const q of rest) sectors[clamp(Math.floor((q[1]+180)/60),0,5)].push(q);
  const balanced=[];
  for(let i=0,added=true;added;i++){ added=false;
    for(const sec of sectors) if(sec[i]){ balanced.push(sec[i]); added=true; } }
  const centers = [priority, ...head, ...balanced];
  const radius = z <= 6 ? 250 : clamp(Math.round(map.distance(map.getCenter(), b.getNorthEast())/1852), 40, 250);
  const militaryIds = new Set(); let ok = 0, errors = 0; const found = new Map();
  const routes = flightRoutes(radius);
  const loadedKeys = new Set();
  let firstShown = false;
  /* Fusione + rendering PROGRESSIVI: appena un centro risponde, i suoi
     aerei compaiono subito, senza aspettare gli altri centri. */
  const merge = (data, label) => {
    for(const a of data.ac||data.aircraft||[]){
      if(typeof a.lat!=="number"||typeof a.lon!=="number"||!a.hex) continue;
      const item = {hex:a.hex, flight:a.flight, r:a.r, t:a.t, lat:a.lat, lon:a.lon,
        track:a.track, gs:a.gs, alt_baro:a.alt_baro,
        category:classifyFlight(a,militaryIds), source:label, seenAt:Date.now(), _h:stableHash(a.hex)};
      found.set(a.hex.toLowerCase(), item);
      flights.set(a.hex.toLowerCase(), item);
    }
    renderMarkers();
    if(!firstShown && countInArea() > 0){
      firstShown = true;
      setStatus("Aerei caricati · carico il resto dell'area…");
    }
  };
  const cachedData = (lat,lon) => {
    for(const route of routes){
      const hit = fetchCache.get(route.url(lat,lon));
      if(hit && Date.now()-hit.t < 180000) return {data:hit.data, label:route.label};
    }
    return null;
  };
  /* Centro prioritario: RACE parallela su tutte le rotte, prima risposta
     vince e le altre vengono annullate. Timeout breve (7 s): su 4G una
     rotta lenta non deve bloccare le altre. Cooldown ignorato qui: è
     l'area che l'utente sta guardando. */
  const fetchPriority = async ([lat,lon]) => {
    const hit = cachedData(lat,lon);
    if(hit){ ok++; loadedKeys.add(lat.toFixed(1)+","+lon.toFixed(1)); merge(hit.data, hit.label); return; }
    const ctls = routes.map(()=>new AbortController());
    const onAbort = ()=>ctls.forEach(c=>c.abort());
    if(signal.aborted) throw new Error("abort");
    signal.addEventListener("abort", onAbort, {once:true});
    try{
      const winner = await Promise.any(routes.map(async (route,i)=>{
        try{
          const data = await fetchJson(route.url(lat,lon), 7000, ctls[i].signal, 180000);
          sourceOk(route.label);
          return {data, label:route.label, i};
        }catch(e){ if(!ctls[i].signal.aborted) sourceFailed(route.label, e); throw e; }
      }));
      ctls.forEach((c,i)=>{ if(i!==winner.i) c.abort(); });
      ok++; loadedKeys.add(lat.toFixed(1)+","+lon.toFixed(1));
      merge(winner.data, winner.label);
    }catch(e){
      errors++;
      if(signal.aborted) throw e;
    } finally { signal.removeEventListener("abort", onAbort); }
  };
  await fetchPriority(priority);
  if(signal.aborted) throw new Error("abort");
  /* Feed militari SOLO in background, mai bloccante (prima: fino a 3
     tentativi sequenziali da 9 s PRIMA del primo aereo a zoom largo).
     Quando arriva, riclassifica e ridisegna. */
  if(z <= 6){
    (async ()=>{
      for(const url of [
        corsProxy("corsproxy.site", "https://opendata.adsb.fi/api/v2/mil"),
        corsProxy("corsproxy.link", "https://api.adsb.lol/v2/mil")
      ]){
        try{
          const mil = await fetchJson(url, 8000, null, 300000);
          for(const a of mil.ac||[]) if(a.hex) militaryIds.add(a.hex.toLowerCase());
          if(militaryIds.size){
            for(const a of flights.values())
              if(militaryIds.has(a.hex.toLowerCase())) a.category = "militari";
            renderMarkers();
            break;
          }
        }catch(e){ /* background: silenzioso */ }
      }
    })();
  }
  /* Centri restanti: budget rete 11 centri (i hit cache sono gratis),
     3 in parallelo, rotte alternate con fallback, timeout 7 s,
     rendering progressivo a ogni centro. La copertura mondiale viene
     DOPO, in coda a bassa priorità, mai in competizione col locale. */
  let networkOk = 0;
  const jobs = centers.slice(1).map(([lat,lon], idx) => async () => {
    const hit = cachedData(lat,lon);
    if(hit){ ok++; loadedKeys.add(lat.toFixed(1)+","+lon.toFixed(1)); merge(hit.data, hit.label); return; }
    if(networkOk >= 11) return;
    const ordered = routes.map((_,k)=>routes[(idx+k)%routes.length]);
    for(const route of ordered){
      if(!sourceReady(route.label)) continue;
      if(networkOk >= 11) return;
      try{
        const data = await fetchJson(route.url(lat,lon), 7000, signal, 180000);
        sourceOk(route.label); ok++; networkOk++;
        loadedKeys.add(lat.toFixed(1)+","+lon.toFixed(1));
        merge(data, route.label);
        return;
      }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed(route.label, e); }
    }
  });
  await inBatches(jobs, 3, signal);
  /* Dati recenti noti restano visibili se una query salta un giro. */
  const cutoff = Date.now() - 12*60*1000;
  for(const [id,a] of flights) if(a.seenAt > cutoff && !found.has(id)) found.set(id, a);
  if(found.size || ok) flights = found;
  persistFlights();
  const missing = centers.filter(([lat,lon])=>!loadedKeys.has(lat.toFixed(1)+","+lon.toFixed(1)));
  coverageTotal = centers.length; coverageLoaded = centers.length - missing.length;
  startCoverageQueue(missing, radius, militaryIds);
  return {ok, errors, count:found.size, coverage:{loaded:coverageLoaded,total:coverageTotal}};
}
let coverageTotal = 0, coverageLoaded = 0, coverageTimer = null, coverageGen = 0;
function startCoverageQueue(missing, radius, militaryIds){
  clearTimeout(coverageTimer);
  const gen = ++coverageGen;
  if(!missing.length || mode!=="voli") return;
  const routes = flightRoutes(radius);
  let idx = 0;
  const step = async () => {
    if(gen !== coverageGen || mode!=="voli" || paused || document.hidden) return;
    if(idx >= missing.length) return;
    const [lat,lon] = missing[idx++];
    const ordered = routes.map((_,k)=>routes[(idx+k)%routes.length]);
    for(const route of ordered){
      if(!sourceReady(route.label)) continue;
      try{
        const data = await fetchJson(route.url(lat,lon), 8000, null, 180000);
        sourceOk(route.label);
        for(const a of data.ac||data.aircraft||[]){
          if(typeof a.lat!=="number"||typeof a.lon!=="number"||!a.hex) continue;
          flights.set(a.hex.toLowerCase(), {hex:a.hex, flight:a.flight, r:a.r, t:a.t, lat:a.lat, lon:a.lon,
            track:a.track, gs:a.gs, alt_baro:a.alt_baro,
            category:classifyFlight(a,militaryIds), source:route.label, seenAt:Date.now(), _h:stableHash(a.hex)});
        }
        coverageLoaded++;
        renderMarkers(); persistFlights();
        setStatus(`Caricamento copertura mondiale ${coverageLoaded}/${coverageTotal}…`);
        break;
      }catch(e){ sourceFailed(route.label, e); }
    }
    if(gen === coverageGen && idx < missing.length) coverageTimer = setTimeout(step, 5000);
    else if(gen === coverageGen) setStatus(`Aggiornato · in quest'area ${countInArea()} aerei · copertura completa`);
  };
  coverageTimer = setTimeout(step, 5000);
}
function shipCategory(type){
  const t=Number(type);
  if(t===35) return "militari";
  if(t>=60&&t<=69) return "passeggeri";
  if(t>=80&&t<=89) return "petroliere";
  if(t>=70&&t<=79) return "cargo";
  return "altre";
}
function addShip(found,s){
  if(!s.mmsi||typeof s.lat!=="number"||typeof s.lon!=="number") return;
  const old=found.get(String(s.mmsi));
  found.set(String(s.mmsi), {...old,...s, category:shipCategory(s.type), seenAt:Date.now()});
}
/* Backoff per fonte: su 429 la fonte riposa (raddoppia fino a 10 min)
   e le altre coprono; niente martellamento che prolunga il rate-limit. */
const sourceCooldown = new Map();
function sourceReady(name){ return Date.now() >= (sourceCooldown.get(name)?.until || 0); }
function sourceFailed(name, err){
  if(err && err.status === 429){
    const prev = sourceCooldown.get(name)?.wait || 60000;
    const wait = Math.min(prev*2, 600000);
    sourceCooldown.set(name, {until: Date.now()+wait, wait});
  }
}
function sourceOk(name){ sourceCooldown.delete(name); }
async function loadShips(signal){
  const found=new Map(); let ok=0,errors=0;
  const z=map.getZoom(), b=viewBounds(0.08), c=map.getCenter();
  const south=clamp(b.getSouth(),-80,80), north=clamp(b.getNorth(),-80,80);
  const west=clamp(b.getWest(),-180,180), east=clamp(b.getEast(),-180,180);
  /* Open Waters rifiuta box grandi: verificato dal vivo 2026-12-29,
     8°x10° = 200, 10°x14° = 400 "bbox not allowed for this key".
     Quindi box max 6°x8° centrate sui porti principali dentro l'area
     visibile (distribuite, max 10): navi visibili a ogni zoom, anche
     mondiale/continentale, senza zoomare. Cache 3 min. */
  const inside = ports.filter(p=>inView(p[0],p[1],b));
  const chosen=[];
  const minSep = z<=2 ? 1400000 : z<=3 ? 900000 : z<=4 ? 550000 : 300000;
  for(const p of inside){ if(chosen.length>=8) break;
    if(chosen.every(q=>map.distance(q,p)>minSep)) chosen.push(p); }
  for(const p of inside){ if(chosen.length>=8) break; if(!chosen.includes(p)) chosen.push(p); }
  let boxes;
  if(z>=6){
    /* Zoomati: tasselli sul viewport, ciascuno entro il limite fonte. */
    boxes=[];
    const rows=clamp(Math.ceil((north-south)/6),1,2), cols=clamp(Math.ceil((east-west)/8),1,2);
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++)
      boxes.push([south+(north-south)*j/rows, west+(east-west)*i/cols,
                  south+(north-south)*(j+1)/rows, west+(east-west)*(i+1)/cols]);
  } else if(chosen.length){
    boxes = chosen.map(([lat,lon])=>[lat-3,lon-4,lat+3,lon+4]);
  } else {
    boxes = [[c.lat-3,c.lng-4,c.lat+3,c.lng+4]];
  }
  if(sourceReady("openwaters")){
    const jobs = boxes.map(box => async () => {
      try{
        const data=await fetchJson(`https://ais.openwaters.io/v1/vessels?bbox=${box.map(v=>v.toFixed(2)).join(",")}&kind=vessel&max_age=2h`,9000,signal,180000);
        ok++; sourceOk("openwaters");
        for(const f of data.features||[]){
          const p=f.properties||{}, coords=f.geometry?.coordinates||[];
          addShip(found,{mmsi:p.mmsi||f.id,name:p.name,type:p.type,lat:coords[1],lon:coords[0],
            sog:p.sog,cog:p.cog,heading:p.heading,destination:p.destination,source:"Open Waters AIS",positionAt:p.position_at});
        }
      }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("openwaters", e); }
    });
    await inBatches(jobs, 3, signal);
    for(const [id,x] of found) ships.set(id,x);
    renderMarkers(); /* navi visibili subito, senza aspettare le altre fonti */
  }
  /* facha.dev (raggio 30 km, CORS verificato) sui porti visibili:
     gira sempre a zoom largo come copertura parallela, così se Open
     Waters è in rate-limit le navi compaiono lo stesso. Cache 2 min. */
  if(!signal.aborted && sourceReady("facha")){
    const fachaPorts = (z>=6 ? [[c.lat,c.lng]] : chosen.slice(0,4));
    const jobs = fachaPorts.map(([lat,lon]) => async () => {
      try{
        const data=await fetchJson(`https://api.facha.dev/v1/ship/radius/${lat.toFixed(2)}/${lon.toFixed(2)}/30`,8000,signal,120000);
        ok++; sourceOk("facha");
        for(const s of Array.isArray(data)?data:[]){
          addShip(found,{mmsi:s.mmsi,name:s.name,type:s.type,vesselType:s.vesselType,lat:s.latitude,lon:s.longitude,
            sog:s.speedOverGround,cog:s.courseOverGround,heading:s.heading,destination:s.destination,
            imo:s.imoNumber,callSign:s.callSign,source:"facha.dev AIS",positionAt:s.timestamp});
        }
      }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("facha", e); }
    });
    if(jobs.length){ await inBatches(jobs, 3, signal);
      for(const [id,x] of found) ships.set(id,x);
      renderMarkers();
    }
  }
  if(z>=4 && b.intersects(L.latLngBounds([54,10],[66,31])) && !signal.aborted && sourceReady("digitraffic")){
    try{
      const [loc,meta]=await Promise.all([
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/locations",11000,signal,120000),
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/vessels",11000,signal,600000)
      ]);
      const byMmsi=new Map((meta||[]).map(v=>[String(v.mmsi),v])); ok++; sourceOk("digitraffic");
      for(const f of loc.features||[]){
        const p=f.properties||{}, m=byMmsi.get(String(p.mmsi))||{}, coords=f.geometry?.coordinates||[];
        addShip(found,{mmsi:p.mmsi,name:m.name,type:m.shipType,lat:coords[1],lon:coords[0],sog:p.sog,cog:p.cog,
          heading:p.heading,destination:m.destination,imo:m.imo,callSign:m.callSign,source:"Digitraffic AIS"});
      }
    }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("digitraffic", e); }
  }
  /* Dati recenti noti restano visibili se una fonte salta un giro. */
  const cutoff = Date.now() - 30*60*1000;
  for(const [id,s] of ships) if(s.seenAt > cutoff && !found.has(id)) found.set(id, s);
  if(found.size || ok) ships = found;
  return {ok,errors,count:found.size};
}

/* ---------- Sagome vettoriali per tipo, su canvas unico ----------
   Ogni sagoma è disegnata con prua verso l'alto (nord) e ruotata
   secondo rotta/prua reale. Colore = categoria, contorno scuro. */
function shapeSize(){
  /* Sagome proporzionali allo zoom: piccole a vista larga (8-11 px,
     niente massa illeggibile), grandi solo zoomando. Prima 16 px già
     a zoom continentale: Europa/Iberia una massa arancione (video). */
  const z=map.getZoom();
  return Math.round((z<=2?8 : z===3?9 : z===4?10 : z===5?11 : z===6?13 : z===7?15 : z===8?17 : z<=10?19 : 21) * settings.shapeScale);
}
let capFactor = 1, drawEmaMs = 0; /* cap adattivo alle prestazioni reali */
function drawCap(){
  /* Cap sagome per zoom: diradamento a vista larga, copertura ovunque
     grazie al campione distribuito; più mezzi man mano che zoomi.
     capFactor si riduce da solo se il disegno supera ~26 ms (telefono
     lento / meteo attivo) e risale quando torna fluido. */
  const z=map.getZoom(), phone=window.innerWidth<760;
  const caps = phone ? [800,800,1000,1300,1700,2300,3200] : [1600,1600,2000,2600,3400,4600,6500];
  return Math.round(caps[clamp(z-2,0,6)] * capFactor);
}
function drawFlightShape(ctx, cat, type, s, color){
  const u = s/2, detail = s >= 12; /* sotto i 12 px solo sagoma: leggibile e veloce */
  ctx.fillStyle = color; ctx.strokeStyle = "rgba(2,8,18,.85)"; ctx.lineWidth = 1.1;
  ctx.beginPath();
  if(cat === "militari"){ /* caccia a delta */
    ctx.moveTo(0,-u); ctx.lineTo(u*.28,-u*.1); ctx.lineTo(u,u*.75); ctx.lineTo(u*.34,u*.55);
    ctx.lineTo(u*.3,u); ctx.lineTo(-u*.3,u); ctx.lineTo(-u*.34,u*.55); ctx.lineTo(-u,u*.75);
    ctx.lineTo(-u*.28,-u*.1); ctx.closePath(); ctx.fill(); ctx.stroke();
    if(detail){ ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.beginPath(); ctx.ellipse(0,-u*.35,u*.13,u*.3,0,0,7); ctx.fill(); }
  } else if(cat === "cargo"){ /* cargo tozzo, ala dritta, 4 motori */
    ctx.moveTo(0,-u); ctx.quadraticCurveTo(u*.42,-u*.7,u*.4,-u*.1);
    ctx.lineTo(u,u*.25); ctx.lineTo(u,u*.5); ctx.lineTo(u*.42,u*.42);
    ctx.lineTo(u*.4,u*.8); ctx.lineTo(u*.75,u); ctx.lineTo(u*.75,u*1.05); ctx.lineTo(0,u*.88);
    ctx.lineTo(-u*.75,u*1.05); ctx.lineTo(-u*.75,u); ctx.lineTo(-u*.4,u*.8);
    ctx.lineTo(-u*.42,u*.42); ctx.lineTo(-u,u*.5); ctx.lineTo(-u,u*.25); ctx.lineTo(-u*.4,-u*.1);
    ctx.quadraticCurveTo(-u*.42,-u*.7,0,-u); ctx.closePath(); ctx.fill(); ctx.stroke();
    if(detail){ ctx.fillStyle = "rgba(2,8,18,.8)";
    for(const x of [-.72,-.45,.45,.72]){ ctx.beginPath(); ctx.arc(u*x,u*.32,u*.1,0,7); ctx.fill(); } }
  } else if(cat === "altri" && heliTypes.has((type||"").toUpperCase())){ /* elicottero */
    ctx.ellipse(0,-u*.15,u*.34,u*.55,0,0,7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,u*.3); ctx.lineTo(u*.12,u); ctx.lineTo(-u*.12,u); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-u,-u*.2); ctx.lineTo(u,-u*.2); ctx.moveTo(0,-u); ctx.lineTo(0,u*.55); ctx.stroke();
  } else if(cat === "altri"){ /* piccolo aereo a elica */
    ctx.moveTo(0,-u); ctx.quadraticCurveTo(u*.3,-u*.6,u*.28,0);
    ctx.lineTo(u*.85,u*.15); ctx.lineTo(u*.85,u*.38); ctx.lineTo(u*.28,u*.3);
    ctx.lineTo(u*.24,u*.75); ctx.lineTo(u*.55,u*.95); ctx.lineTo(0,u*.82);
    ctx.lineTo(-u*.55,u*.95); ctx.lineTo(-u*.24,u*.75); ctx.lineTo(-u*.28,u*.3);
    ctx.lineTo(-u*.85,u*.38); ctx.lineTo(-u*.85,u*.15); ctx.lineTo(-u*.28,0);
    ctx.quadraticCurveTo(-u*.3,-u*.6,0,-u); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else { /* jet di linea: fusoliera snella, ali a freccia */
    ctx.moveTo(0,-u); ctx.quadraticCurveTo(u*.3,-u*.65,u*.27,-u*.05);
    ctx.lineTo(u,u*.55); ctx.lineTo(u,u*.78); ctx.lineTo(u*.27,u*.45);
    ctx.lineTo(u*.24,u*.8); ctx.lineTo(u*.6,u); ctx.lineTo(u*.6,u*1.05); ctx.lineTo(0,u*.9);
    ctx.lineTo(-u*.6,u*1.05); ctx.lineTo(-u*.6,u); ctx.lineTo(-u*.24,u*.8);
    ctx.lineTo(-u*.27,u*.45); ctx.lineTo(-u,u*.78); ctx.lineTo(-u,u*.55); ctx.lineTo(-u*.27,-u*.05);
    ctx.quadraticCurveTo(-u*.3,-u*.65,0,-u); ctx.closePath(); ctx.fill(); ctx.stroke();
    if(detail){ ctx.fillStyle = "rgba(255,255,255,.9)";
    ctx.beginPath(); ctx.ellipse(0,-u*.55,u*.11,u*.2,0,0,7); ctx.fill(); }
  }
}
function drawShipShape(ctx, cat, s, color){
  const u = s/2, detail = s >= 12;
  ctx.fillStyle = color; ctx.strokeStyle = "rgba(2,8,18,.85)"; ctx.lineWidth = 1.1;
  const hull = (w, len) => {
    ctx.beginPath();
    ctx.moveTo(0,-u*len); ctx.quadraticCurveTo(u*w,-u*len*.55,u*w,u*len*.55);
    ctx.quadraticCurveTo(u*w,u*len,0,u*len);
    ctx.quadraticCurveTo(-u*w,u*len,-u*w,u*len*.55);
    ctx.quadraticCurveTo(-u*w,-u*len*.55,0,-u*len);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  };
  if(cat === "passeggeri"){ /* nave passeggeri/crociera: scafo lungo, sovrastrutture */
    hull(.34, 1.05);
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.92)";
    ctx.fillRect(-u*.22,-u*.45,u*.44,u*.95);
    ctx.fillStyle = "rgba(2,8,18,.75)";
    ctx.fillRect(-u*.22,-u*.45,u*.44,u*.14); ctx.fillRect(-u*.14,u*.55,u*.28,u*.2);
  } else if(cat === "cargo"){ /* portacontainer: blocchi colorati a poppa/prua */
    hull(.4, 1);
    if(!detail) return;
    const cols = ["#f59e0b","#38bdf8","#f472b6","#a3e635"];
    for(let r=0;r<4;r++) for(let c=0;c<2;c++){
      ctx.fillStyle = cols[(r*2+c)%4];
      ctx.fillRect(-u*.3+c*u*.32, -u*.55+r*u*.3, u*.28, u*.24);
    }
    ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(-u*.24,u*.68,u*.48,u*.2);
  } else if(cat === "petroliere"){ /* petroliera: scafo lungo, cisterne tonde */
    hull(.38, 1.08);
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.85)";
    for(const y of [-.62,-.25,.12,.49]){ ctx.beginPath(); ctx.arc(0,u*y,u*.2,0,7); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = "rgba(2,8,18,.75)"; ctx.fillRect(-u*.24,u*.8,u*.48,u*.18);
  } else if(cat === "militari"){ /* nave da guerra: scafo affilato, torretta */
    ctx.beginPath();
    ctx.moveTo(0,-u*1.1); ctx.lineTo(u*.3,-u*.2); ctx.lineTo(u*.34,u*.8); ctx.lineTo(0,u);
    ctx.lineTo(-u*.34,u*.8);     ctx.lineTo(-u*.3,-u*.2); ctx.closePath(); ctx.fill(); ctx.stroke();
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.9)";
    ctx.beginPath(); ctx.arc(0,-u*.35,u*.17,0,7); ctx.fill();
    ctx.fillRect(-u*.2,u*.05,u*.4,u*.4);
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0,-u*.35); ctx.lineTo(0,-u*.85); ctx.stroke();
  } else { /* altra imbarcazione: scafo semplice con cabina */
    hull(.36, .95);
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.9)";
    ctx.fillRect(-u*.2,-u*.1,u*.4,u*.45);
  }
}
/* Densità: disegna fino a migliaia di sagome; oltre, campione distribuito
   a griglia (round-robin per cella) così nessuna zona resta vuota. */
function stableHash(str){ let h=0; for(let i=0;i<str.length;i++) h=(h*31+str.charCodeAt(i))|0; return h; }
function distributedSample(items, cap){
  if(items.length <= cap) return items;
  /* Ordine stabile per hash id: campione uguale a ogni ridisegno
     (niente sfarfallio) e non sbilanciato sugli hub caricati per primi. */
  for(const it of items) if(it._h===undefined) it._h = stableHash(String(it.hex||it.mmsi));
  items = [...items].sort((a,b)=>a._h-b._h);
  const b = map.getBounds();
  const cols = 64, rows = 44, cells = new Map();
  for(const it of items){
    const cx = clamp(Math.floor((it.lon-b.getWest())/(b.getEast()-b.getWest())*cols),0,cols-1);
    const cy = clamp(Math.floor((it.lat-b.getSouth())/(b.getNorth()-b.getSouth())*rows),0,rows-1);
    const key = cy*cols+cx;
    if(!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  const lists = [...cells.values()], out = [];
  let round = 0;
  while(out.length < cap){
    let added = false;
    for(const list of lists){
      if(list[round]){ out.push(list[round]); added = true; if(out.length >= cap) break; }
    }
    if(!added) break;
    round++;
  }
  return out;
}
let renderQueued = false, lastDrawAt = 0, renderTimer = null;
let gesturing = false; /* durante pan/pinch: contatore congelato, niente salti */
/* Sprite precalcolati per tipo/colore/dimensione/prua quantizzata (10°):
   disegnare un aereo = 1 drawImage invece di ~20 operazioni path/fill/
   stroke con save/translate/rotate. Generati pigri e riusati; la cache
   si svuota oltre 900 sprite (cambio zoom/misure). */
const spriteCache = new Map();
function vehicleSprite(kind, cat, type, s, headingDeg){
  const bucket = ((Math.round(headingDeg/10) % 36) + 36) % 36;
  const variant = kind==="flight"
    ? (cat==="altri" ? (heliTypes.has((type||"").toUpperCase()) ? "heli" : "prop") : cat)
    : cat;
  const key = kind+"|"+variant+"|"+s+"|"+bucket;
  let sp = spriteCache.get(key);
  if(sp) return sp;
  if(spriteCache.size > 900) spriteCache.clear();
  const dim = s + 6, canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.round(dim * DPR);
  const c = canvas.getContext("2d");
  c.scale(DPR, DPR); c.translate(dim/2, dim/2); c.rotate(bucket*10*Math.PI/180);
  if(kind==="flight") drawFlightShape(c, cat, type, s, flightCats[cat].color);
  else drawShipShape(c, cat, s, shipCats[cat].color);
  sp = {canvas, dim};
  spriteCache.set(key, sp);
  return sp;
}
/* Ridisegni mezzi: coalesciti in rAF e limitati a uno ogni ~280 ms
   durante le raffiche di caricamento (prima: ridisegno completo a ogni
   centro scaricato). Il primo disegno e quelli forzati (fine gesto,
   filtri, cambio modalità) sono immediati; l'ultimo stato arriva sempre
   col timer. */
function renderMarkers(force=false){
  if(renderQueued){ if(force){ clearTimeout(renderTimer); renderTimer=null;
    requestAnimationFrame(()=>{ renderQueued=false; drawVehicles(); }); } return; }
  renderQueued = true;
  const wait = force ? 0 : Math.max(0, 280 - (performance.now() - lastDrawAt));
  const go = ()=>{ renderTimer=null; requestAnimationFrame(()=>{ renderQueued=false; drawVehicles(); }); };
  if(wait > 0) renderTimer = setTimeout(go, wait); else go();
}
function drawVehicles(){
  const drawStart = performance.now();
  lastDrawAt = drawStart;
  sizeOverlays(); /* riallinea il canvas alla vista corrente dopo pan/zoom */
  const {ctx} = vehicleOverlay;
  const size = map.getSize();
  ctx.setTransform(DPR,0,0,DPR,0,0);
  ctx.clearRect(0,0,size.x,size.y);
  drawnItems = [];
  const drawB = viewBounds(0.03), exactB = map.getBounds();
  const s = shapeSize(), cap = drawCap();
  /* Un solo passaggio: lista da disegnare (con margine), conteggio esatto
     in vista e conteggi per categoria. Prima tre scansioni + DOM a ogni
     ridisegno. */
  const vis = [], catCounts = {};
  let exactCount = 0;
  const source = mode==="voli" ? flights.values() : ships.values();
  const active = mode==="voli" ? activeFlights : activeShips;
  for(const it of source){
    if(!inView(it.lat,it.lon,drawB)) continue;
    if(inView(it.lat,it.lon,exactB)){
      catCounts[it.category] = (catCounts[it.category]||0)+1;
      if(active.has(it.category)) exactCount++;
    }
    if(active.has(it.category)) vis.push(it);
  }
  /* Proiezione Mercatore manuale rispetto al centro vista: stessa
     matematica di Leaflet senza allocare un L.Point per mezzo. */
  const center = map.getCenter(), ws = 256 * Math.pow(2, map.getZoom());
  const pxPerDeg = ws / 360;
  const mercY = lat => { const sn = Math.sin(clamp(lat,-85,85)*Math.PI/180);
    return (0.5 - Math.log((1+sn)/(1-sn)) / (4*Math.PI)) * ws; };
  const cy = mercY(center.lat), cx0 = size.x/2, cy0 = size.y/2;
  for(const it of distributedSample(vis, cap)){
    let dLon = it.lon - center.lng;
    if(dLon > 180) dLon -= 360; else if(dLon < -180) dLon += 360;
    const x = cx0 + dLon * pxPerDeg, y = cy0 + mercY(it.lat) - cy;
    if(mode==="voli"){
      const sp = vehicleSprite("flight", it.category, it.t, s, Number.isFinite(it.track)?it.track:0);
      ctx.drawImage(sp.canvas, x-sp.dim/2, y-sp.dim/2, sp.dim, sp.dim);
      drawnItems.push({x, y, item:it, kind:"flight"});
    } else {
      const hdg = Number.isFinite(it.heading) && it.heading !== 511 ? it.heading
                : Number.isFinite(it.cog) ? it.cog : 0;
      const sp = vehicleSprite("ship", it.category, null, s, hdg);
      ctx.drawImage(sp.canvas, x-sp.dim/2, y-sp.dim/2, sp.dim, sp.dim);
      drawnItems.push({x, y, item:it, kind:"ship"});
    }
  }
  /* Rotta sincronizzata con l'icona: se la posizione dell'aereo
     selezionato è cambiata, la linea si ridisegna in questo stesso
     frame, con lo stesso dato usato per l'icona. */
  syncSelectedRoute();
  /* Contatore aggiornato solo a gesto finito: durante pan/pinch resta
     l'ultimo valore stabile invece di saltare a ogni frame/merge. */
  maybeUpdateCounts(exactCount, catCounts);
  /* Cap adattivo: se il frame di disegno è lento, meno sagome al giro
     dopo; se è fluido, il cap risale fino al massimo per zoom. */
  const dur = performance.now() - drawStart;
  drawEmaMs = drawEmaMs ? drawEmaMs*0.7 + dur*0.3 : dur;
  if(drawEmaMs > 26) capFactor = Math.max(0.35, capFactor*0.8);
  else if(drawEmaMs < 11) capFactor = Math.min(1, capFactor*1.15);
}
map.on("click", e=>{
  let best = null, bestD = 28;
  for(const d of drawnItems){
    const dist = Math.hypot(d.x-e.containerPoint.x, d.y-e.containerPoint.y);
    if(dist < bestD){ bestD = dist; best = d; }
  }
  if(best) best.kind==="flight" ? showFlight(best.item) : showShip(best.item);
});
let lastCountsKey = "", lastCountAt = 0, countTimer = null, forceNextCount = false;
/* Contatore stabile: congelato durante il gesto e limitato a un
   aggiornamento ogni 2 s mentre i centri del refresh arrivano a
   raffica (prima saltava a ogni merge: 298->2060->1495->28...).
   A fine gesto e ai cambi filtro l'aggiornamento è immediato. */
function maybeUpdateCounts(exactCount, catCounts){
  if(gesturing) return;
  const now = Date.now();
  if(!forceNextCount && now-lastCountAt < 2000){
    clearTimeout(countTimer);
    countTimer = setTimeout(()=>renderMarkers(), 2000-(now-lastCountAt));
    return;
  }
  forceNextCount = false; lastCountAt = now;
  updateCounts(exactCount, catCounts);
}
function updateCounts(exactCount, catCounts){
  const key = mode+"|"+exactCount+"|"+Object.values(catCounts).join(",");
  if(key === lastCountsKey) return; /* niente scritture DOM inutili */
  lastCountsKey = key;
  $("#planeCountNum").textContent = mode==="voli"?exactCount:0;
  $("#shipCountNum").textContent = mode==="navi"?exactCount:0;
  $(".plane-count").hidden = mode !== "voli";
  $(".ship-count").hidden = mode !== "navi";
  for(const k of Object.keys(flightCats)){
    const el = $("#count-flight-"+k); if(el) el.textContent = mode==="voli" ? (catCounts[k]||0) : el.textContent;
  }
  for(const k of Object.keys(shipCats)){
    const el = $("#count-ship-"+k); if(el) el.textContent = mode==="navi" ? (catCounts[k]||0) : el.textContent;
  }
}

/* ---------- Meteo a ZONE colorate (heatmap interpolata) ----------
   Griglia Open-Meteo densa sull'area visibile -> canvas piccolo
   cols×rows colorato per valore -> ingrandito con smoothing+blur:
   zone sfumate continue, niente frecce né etichette sparse. */
const tempStops = [[-25,[49,54,149]],[-10,[69,117,180]],[0,[116,173,209]],[8,[171,217,233]],
  [15,[255,255,191]],[22,[254,204,92]],[28,[253,141,60]],[35,[240,59,32]],[42,[189,0,38]]];
const windStops = [[0,[34,94,168,0]],[8,[65,182,196,90]],[18,[161,218,180,130]],
  [30,[255,255,204,160]],[45,[254,204,92,190]],[65,[253,141,60,220]],[90,[240,59,32,245]]];
function scaleColor(stops, v){
  if(v <= stops[0][0]) return stops[0][1];
  for(let i=1;i<stops.length;i++){
    if(v <= stops[i][0]){
      const [v0,c0]=stops[i-1], [v1,c1]=stops[i], t=(v-v0)/(v1-v0);
      return c0.map((c,k)=>Math.round(c+(c1[k]-c)*t));
    }
  }
  return stops[stops.length-1][1];
}
function drawWeather(){
  sizeOverlays();
  const {ctx} = weatherOverlay;
  const size = map.getSize();
  ctx.setTransform(1,0,0,1,0,0); /* canvas meteo a 1x: zone morbide */
  ctx.clearRect(0,0,size.x,size.y);
  if(!weatherOn.size || !weatherData) return;
  const {cols, rows, bounds, values} = weatherData;
  /* Angoli della griglia in pixel schermo (la griglia copre l'area
     richiesta; se l'utente si è spostato, le zone restano geografiche). */
  /* Longitudini dei bounds riportate nella stessa "copia" del mondo
     del centro vista: senza, oltre l'antimeridiano le zone finivano
     fuori schermo o compresse in un rettangolo. */
  const center = map.getCenter();
  const shift = 360*Math.round((center.lng-(bounds.west+bounds.east)/2)/360);
  const nw = map.latLngToContainerPoint([bounds.north, bounds.west+shift]);
  const se = map.latLngToContainerPoint([bounds.south, bounds.east+shift]);
  const cellW = (se.x-nw.x)/cols, cellH = (se.y-nw.y)/rows;
  const layers = [];
  if(weatherOn.has("temp")) layers.push(["temp", v=>{
    if(!Number.isFinite(v.temp)) return null;
    const c = scaleColor(tempStops, v.temp); return [c[0],c[1],c[2],118];
  }]);
  if(weatherOn.has("wind")) layers.push(["wind", v=>{
    if(!Number.isFinite(v.wind)) return null;
    const c = scaleColor(windStops, v.wind); return [c[0],c[1],c[2],c[3]];
  }]);
  if(weatherOn.has("rain")) layers.push(["rain", v=>{
    if(v.snow > 0){ const a = clamp(90+v.snow*160,90,235); return [240,249,255,a]; }
    if(!(v.rain > 0)) return null;
    const t = clamp(Math.log1p(v.rain)/Math.log1p(8), 0, 1);
    return [Math.round(125-90*t), Math.round(211-90*t), 252, Math.round(110+140*t)];
  }]);
  /* Composite unico a bassa risoluzione (griglia x8, es. 224x128 px)
     calcolato UNA volta per dataset+layer attivi, blur compreso a
     quella misura. A schermo: un solo drawImage ingrandito con
     smoothing, niente ctx.filter blur a pieno schermo (prima: fino a
     3 layer x 585x1266 px filtrati a ogni ridisegno, il costo maggiore
     con Vento+Pioggia+Temp insieme). Durante il pan il canvas trasla
     gratis col pane; ridisegno solo a fine gesto/dataset nuovo. */
  const compKey = layers.map(l=>l[0]).join("+");
  if(weatherData.compositeKey !== compKey){
    if(!weatherData.rendered) weatherData.rendered = {};
    const comp = document.createElement("canvas");
    comp.width = cols*8; comp.height = rows*8;
    const cctx = comp.getContext("2d");
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = "high";
    try{ cctx.filter = "blur(4px)"; }catch(e){}
    for(const [name, colorOf] of layers){
    let small = weatherData.rendered[name];
    if(!small){
    small = document.createElement("canvas");
    small.width = cols; small.height = rows;
    const sctx = small.getContext("2d");
    const img = sctx.createImageData(cols, rows);
    values.forEach((v,i)=>{
      const c = colorOf(v);
      if(!c) return;
      /* values: riga 0 = sud; canvas: riga 0 = nord */
      const col = i % cols, rowFromSouth = Math.floor(i/cols);
      const idx = ((rows-1-rowFromSouth)*cols + col) * 4;
      img.data[idx]=c[0]; img.data[idx+1]=c[1]; img.data[idx+2]=c[2]; img.data[idx+3]=c[3];
    });
    sctx.putImageData(img,0,0);
    weatherData.rendered[name] = small;
    }
    cctx.drawImage(small, 0, 0, comp.width, comp.height);
    }
    weatherData.composite = comp;
    weatherData.compositeKey = compKey;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  /* Mezza cella di margine: i valori sono ai centri cella. */
  ctx.drawImage(weatherData.composite, nw.x-cellW/2, nw.y-cellH/2, (se.x-nw.x)+cellW, (se.y-nw.y)+cellH);
}
let weatherCtl = null, weatherGen = 0;
async function loadWeather(){
  if(!weatherOn.size){ weatherData=null; drawWeather(); $("#weatherLegend").hidden=true; $("#weatherStatus").textContent=""; return; }
  if(weatherCtl) weatherCtl.abort();
  weatherCtl = new AbortController();
  const gen = ++weatherGen, signal = weatherCtl.signal;
  $("#weatherStatus").textContent="carico…";
  const b=map.getBounds(), z=map.getZoom();
  const cols = z<=2?28 : z<=4?26 : z<=6?22 : 16;
  const rows = z<=2?16 : z<=4?16 : 13;
  /* Coordinate sempre valide per Open-Meteo: lat entro ±80 (oltre i
     poli il modello non ha dati utili), lon normalizzata in [-180,180]
     anche se la vista mondiale supera l'antimeridiano. */
  /* Bounds ALLARGATI del 70% per lato: le zone coprono tutto lo schermo
     e dintorni, così dopo pan/zoom non resta il rettangolo colorato
     piccolo della vecchia vista (video) e non serve ricaricare a ogni
     spostamento. Longitudini NON clampate nei bounds (possono superare
     ±180): normalizzate solo nei punti API qui sotto. */
  const latSpan = Math.max(b.getNorth()-b.getSouth(), 2), lonSpan = Math.max(b.getEast()-b.getWest(), 2);
  const south=clamp(b.getSouth()-latSpan*0.7,-80,80), north=clamp(b.getNorth()+latSpan*0.7,-80,80);
  let west=b.getWest()-lonSpan*0.7, east=b.getEast()+lonSpan*0.7;
  if(east-west >= 360){ const c=map.getCenter().lng; west=c-180; east=c+180; }
  const points=[];
  for(let j=0;j<rows;j++) for(let i=0;i<cols;i++){
    const lon = west+(east-west)*(i+.5)/cols;
    points.push([clamp(south+(north-south)*(j+.5)/rows,-80,80),
                 ((lon+540)%360)-180]);
  }
  /* Blocchi piccoli (42 punti) a coppie, timezone=GMT e niente
     variabili inutilizzate: risposta più leggera. Verificato dal vivo
     2026-12-29: le 4 richieste mondiali da 84 punti rispondono 200 in
     ~1 s da server, ma nel browser sotto carico (migliaia di mezzi) un
     singolo blocco in timeout con Promise.all dichiarava TUTTO il
     meteo non disponibile. Ora: allSettled + retry dei blocchi falliti
     spezzati a metà + zone parziali; "non disponibile" solo a zero. */
  const fetchChunk = chunk => {
    const lat=chunk.map(p=>p[0].toFixed(2)).join(","), lon=chunk.map(p=>p[1].toFixed(2)).join(",");
    return fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,rain,snowfall,wind_speed_10m&timezone=GMT`,25000,signal,600000);
  };
  const values = new Array(points.length).fill(null);
  let okBlocks = 0, totalBlocks = 0;
  async function runChunks(list){
    for(let i=0;i<list.length;i+=2){
      if(signal.aborted) return;
      const batch = list.slice(i,i+2);
      const settled = await Promise.allSettled(batch.map(c=>fetchChunk(c.pts)));
      const retry = [];
      settled.forEach((res,k)=>{
        const {start,pts} = batch[k];
        if(res.status==="fulfilled"){
          const arr = Array.isArray(res.value) ? res.value : [res.value];
          arr.forEach((r,j)=>{ const c=(r&&r.current)||{};
            values[start+j] = {temp:c.temperature_2m,
              rain:Math.max(c.rain||0,(c.precipitation||0)-(c.snowfall||0)),
              snow:c.snowfall||0, wind:c.wind_speed_10m}; });
          okBlocks++;
        } else if(pts.length > 12){
          const half = Math.ceil(pts.length/2);
          retry.push({start, pts:pts.slice(0,half)}, {start:start+half, pts:pts.slice(half)});
        }
      });
      if(retry.length){ totalBlocks += retry.length; await sleep(600); await runChunks(retry); }
    }
  }
  const chunks=[];
  for(let i=0;i<points.length;i+=42) chunks.push({start:i, pts:points.slice(i,i+42)});
  totalBlocks = chunks.length;
  await runChunks(chunks);
  if(gen !== weatherGen || signal.aborted) return; /* vista cambiata: scarta */
  const got = values.filter(Boolean).length;
  if(!got){ $("#weatherStatus").textContent="meteo non disponibile"; return; }
  weatherData = {cols, rows, zoom:z, bounds:{south,north,west,east},
    values: values.map(v=>v||{temp:NaN,rain:0,snow:0,wind:NaN})};
  drawWeather();
  $("#weatherStatus").textContent = got < points.length ? "Open-Meteo (parziale)" : "Open-Meteo";
  renderWeatherLegend();
}
function gradientCss(stops, alpha=false){
  const min=stops[0][0], max=stops[stops.length-1][0];
  return `linear-gradient(90deg,${stops.map(([v,c])=>{
    const a = alpha && c.length>3 ? (c[3]/255).toFixed(2) : 1;
    return `rgba(${c[0]},${c[1]},${c[2]},${a}) ${((v-min)/(max-min)*100).toFixed(0)}%`;
  }).join(",")})`;
}
function renderWeatherLegend(){
  const parts=[];
  if(weatherOn.has("temp")) parts.push(`<div class="legend-row"><span>${icon("thermo","ic-sm")}Temp.</span><div class="legend-bar" style="background:${gradientCss(tempStops)}"></div><span>-25°…42°C</span></div>`);
  if(weatherOn.has("wind")) parts.push(`<div class="legend-row"><span>${icon("wind","ic-sm")}Vento</span><div class="legend-bar" style="background:${gradientCss(windStops,true)}"></div><span>0…90 km/h</span></div>`);
  if(weatherOn.has("rain")) parts.push(`<div class="legend-row"><span>${icon("rain","ic-sm")}Pioggia</span><div class="legend-bar" style="background:linear-gradient(90deg,rgba(125,211,252,.45),rgba(35,121,252,1))"></div><span>debole…forte · bianco=neve</span></div>`);
  $("#weatherLegend").innerHTML = parts.join("");
  $("#weatherLegend").hidden = !parts.length;
}
function scheduleWeather(delay=500){ clearTimeout(weatherTimer); weatherTimer=setTimeout(loadWeather,delay); }
function weatherNeedsReload(){
  if(!weatherOn.size) return false;
  if(!weatherData) return true;
  if(Math.abs(map.getZoom()-weatherData.zoom) >= 2) return true;
  const b = map.getBounds(), wb = weatherData.bounds, c = map.getCenter();
  const shift = 360*Math.round((c.lng-(wb.west+wb.east)/2)/360);
  if(wb.east-wb.west >= 358) return false; /* già copertura mondiale */
  return (wb.south > -79 && b.getSouth() < wb.south+2) ||
         (wb.north < 79 && b.getNorth() > wb.north-2) ||
         b.getWest() < wb.west+shift+2 || b.getEast() > wb.east+shift-2;
}
document.querySelectorAll("[data-weather]").forEach(b=>b.onclick=()=>{
  const key=b.dataset.weather;
  weatherOn.has(key)?weatherOn.delete(key):weatherOn.add(key);
  b.setAttribute("aria-pressed",String(weatherOn.has(key)));
  if(weatherData) drawWeather();
  renderWeatherLegend();
  scheduleWeather(0);
});
/* ---------- UI ---------- */
function makeChips(el, cats, active, kind){
  el.innerHTML = "";
  for(const [key,cat] of Object.entries(cats)){
    const b=document.createElement("button"); b.type="button"; b.dataset.kind=kind; b.dataset.key=key;
    b.innerHTML=`<span class="dot" style="background:${cat.color}"></span>${cat.label}<span class="count" id="count-${kind}-${key}">0</span>`;
    b.onclick=()=>{ active.has(key)?active.delete(key):active.add(key); b.classList.toggle("off",!active.has(key)); updateHidden(); forceNextCount=true; renderMarkers(true); };
    el.appendChild(b);
  }
}
makeChips($("#flightFilters"), flightCats, activeFlights, "flight");
makeChips($("#shipFilters"), shipCats, activeShips, "ship");
const panel=$("#panel"), filtersBtn=$("#filtersBtn");
function setPanel(open){ panel.classList.toggle("closed",!open); filtersBtn.setAttribute("aria-expanded",String(open)); }
setPanel(window.innerWidth >= 760);
filtersBtn.onclick=()=>setPanel(panel.classList.contains("closed"));
function updateHidden(){
  const hidden = mode==="voli"
    ? Object.keys(flightCats).length-activeFlights.size
    : Object.keys(shipCats).length-activeShips.size;
  $("#hiddenCount").textContent=hidden?`(${hidden} nascoste)`:"";
}
updateHidden();
function setMode(next, refreshNow=true){
  mode = next;
  try{ localStorage.setItem("mappa-voli-navi-mode", mode); }catch(e){}
  $("#modeFlights").setAttribute("aria-pressed", String(mode==="voli"));
  $("#modeShips").setAttribute("aria-pressed", String(mode==="navi"));
  $("#flightGroup").hidden = mode !== "voli";
  $("#shipGroup").hidden = mode !== "navi";
  $("#search").placeholder = mode==="voli" ? "Cerca AZ610 o registrazione…" : "Cerca MSC o MMSI…";
  $("#detail").hidden = true; selected = null; selectedRoute = null; detailToken++; detailOpenSince = 0; routeLayer.clearLayers();
  updateHidden(); renderMarkers(true);
  if(refreshNow && !paused) scheduleRefresh(0);
}
$("#modeFlights").onclick = ()=>{ if(mode!=="voli") setMode("voli"); };
$("#modeShips").onclick = ()=>{ if(mode!=="navi") setMode("navi"); };
const regions={world:[[28,12],2],europe:[[49,14],4],americas:[[18,-92],3],africa:[[6,20],3],asia:[[31,92],3],oceania:[[-27,146],4]};
document.querySelectorAll("[data-region]").forEach(b=>b.onclick=()=>{
  document.querySelectorAll("[data-region]").forEach(x=>x.classList.toggle("active",x===b));
  const [center,zoom]=regions[b.dataset.region]; map.setView(center,zoom);
});
$("#pauseBtn").onclick=()=>{
  paused=!paused; $("#pauseBtn").innerHTML=icon(paused?"play":"pause");
  $("#pauseBtn").title=paused?"Riprendi aggiornamenti":"Pausa aggiornamenti";
  $("#pauseBtn").setAttribute("aria-label",$("#pauseBtn").title);
  setStatus(paused?"Aggiornamenti in pausa":"Aggiornamenti ripresi");
  if(!paused) scheduleRefresh(0); else clearTimeout(refreshTimer);
};
/* Pulsante Aggiorna: aggiornamento manuale immediato di mezzi (area visibile)
   e meteo attivo, con feedback rotazione. Cache breve svuotata, così
   arrivano dati freschi e non quelli di 3 minuti fa; vista e zoom NON
   vengono toccati. Se era in pausa, riprende anche gli aggiornamenti. */
let manualRefreshing = false;
$("#refreshBtn").onclick = async ()=>{
  if(manualRefreshing) return;
  manualRefreshing = true;
  const btn = $("#refreshBtn");
  btn.classList.add("refreshing"); btn.disabled = true; btn.setAttribute("aria-busy","true");
  if(paused){
    paused = false;
    $("#pauseBtn").innerHTML = icon("pause"); $("#pauseBtn").title = "Pausa aggiornamenti"; $("#pauseBtn").setAttribute("aria-label","Pausa aggiornamenti");
  }
  clearTimeout(refreshTimer); clearTimeout(moveDebounce); clearTimeout(weatherTimer);
  emptyRetries = 0;
  fetchCache.clear();
  setStatus("Aggiorno i dati…");
  const started = Date.now();
  try{
    await Promise.allSettled([refresh(), weatherOn.size ? loadWeather() : Promise.resolve()]);
  }finally{
    const wait = 650 - (Date.now() - started); /* rotazione visibile anche se veloce */
    if(wait > 0) await sleep(wait);
    btn.classList.remove("refreshing"); btn.disabled = false; btn.removeAttribute("aria-busy");
    manualRefreshing = false;
  }
};
$("#detailClose").onclick=()=>{ $("#detail").hidden=true; selected=null; selectedRoute=null; detailToken++; detailOpenSince=0; routeLayer.clearLayers(); scheduleRefresh(400); };
function setStatus(text){ if(gesturing) return; /* niente testo/contatore che cambia durante pan/pinch */ $("#status").textContent=text; }
function distanceText(lat,lon){
  if(!userLatLng) return "";
  const km=map.distance(userLatLng,[lat,lon])/1000;
  return `<p>Distanza da te: <strong>${km<10?km.toFixed(1):Math.round(km)} km</strong></p>`;
}
/* ---------- Rotta sincronizzata con l'aereo ----------
   La posizione ADS-B è già la proiezione a terra (lat/lon): non va
   "proiettata" nulla, la linea deve passare esattamente per il centro
   dell'icona. Build n: curva ortodromica pura origine->destinazione, ma
   le rotte reali seguono aerovie e deviano normalmente 20-80 km dalla
   diretta, quindi la linea passava ACCANTO all'icona (video 2026-12-29:
   AUA5RT FCO->VIE, ITY1360 TRS->FCO, SEH3MX ATH->MXP, WMT8RY TIA->PSA).
   Ora: curva diretta "tirata" dolcemente fino alla posizione attuale con
   un peso a campana (0 agli aeroporti, 1 sull'aereo, derivata nulla sul
   picco = niente angolo spezzato): passa esattamente per l'icona, tratto
   percorso pieno e restante tratteggiato divisi SULL'aereo. Solo se
   l'aereo è davvero lontano (>~150-300 km dalla diretta, o a terra in un
   altro aeroporto) la curva resta separata con nota nel dettaglio. */
const D2R = Math.PI/180;
function toVec(lat,lon){ const la=lat*D2R, lo=lon*D2R;
  return [Math.cos(la)*Math.cos(lo), Math.cos(la)*Math.sin(lo), Math.sin(la)]; }
function toLatLon(v){ return [Math.asin(clamp(v[2],-1,1))/D2R, Math.atan2(v[1],v[0])/D2R]; }
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
function norm3(a){ const l=Math.hypot(a[0],a[1],a[2])||1; return [a[0]/l,a[1]/l,a[2]/l]; }
const unwrapNear=(lon,ref)=>lon+360*Math.round((ref-lon)/360);
const angKm=(lat1,lon1,lat2,lon2)=>Math.acos(clamp(dot3(toVec(lat1,lon1),toVec(lat2,lon2)),-1,1))*6371;
/* Punti slerp origine->destinazione, longitudini "srotolate" rispetto al
   punto precedente: attraversando l'antimeridiano la curva resta continua
   (lon oltre ±180) invece di tagliare tutta la mappa. */
function greatCirclePoints(oLat,oLon,dLat,dLon,t0=0,t1=1){
  const o=toVec(oLat,oLon), d=toVec(dLat,dLon);
  const ang=Math.acos(clamp(dot3(o,d),-1,1));
  if(ang<1e-6) return [[oLat,oLon],[dLat,dLon]];
  const steps=clamp(Math.round(ang*6371/60), 16, 160);
  const pts=[]; let prevLon=null;
  for(let i=0;i<=steps;i++){
    const t=t0+(t1-t0)*i/steps, s=Math.sin(ang);
    const a=Math.sin((1-t)*ang)/s, b=Math.sin(t*ang)/s;
    let [lat,lon]=toLatLon([a*o[0]+b*d[0], a*o[1]+b*d[1], a*o[2]+b*d[2]]);
    if(prevLon!==null) lon=unwrapNear(lon,prevLon);
    prevLon=lon; pts.push([lat,lon]);
  }
  return pts;
}
/* Frazione percorsa e distanza dalla curva diretta: proiezione della
   posizione sul piano del great-circle. */
function routeProgress(oLat,oLon,dLat,dLon,cLat,cLon){
  const o=toVec(oLat,oLon), d=toVec(dLat,dLon), c=toVec(cLat,cLon);
  const n=norm3(cross3(o,d)), total=Math.acos(clamp(dot3(o,d),-1,1));
  if(total<1e-6) return {t:0, crossKm:0, totalKm:0};
  const off=dot3(n,c);
  const proj=norm3([c[0]-n[0]*off, c[1]-n[1]*off, c[2]-n[2]*off]);
  const t=Math.atan2(dot3(cross3(o,proj),n), dot3(o,proj))/total;
  return {t, crossKm:Math.abs(Math.asin(clamp(off,-1,1)))*6371, totalKm:total*6371};
}
/* Curva origine->destinazione che passa per la posizione attuale.
   Restituisce {onRoute, crossKm, totalKm, t, flown, remaining, oLon, dLon}:
   flown/remaining si incontrano esattamente sull'aereo. */
function routeCurve(o,d,a,shift=0){
  const oLon=o.longitude+shift, dLon=d.longitude+shift;
  const aLon=unwrapNear(a.lon,(oLon+dLon)/2);
  const {t,crossKm,totalKm}=routeProgress(o.latitude,oLon,d.latitude,dLon,a.lat,aLon);
  /* Tolleranza realistica: aerovie != ortodromica, 20-80 km di scostamento
     sono normali e NON sono "fuori rotta". Separata solo se davvero
     lontano, o a terra in un aeroporto che non è origine/destinazione. */
  const tolerance=clamp(totalKm*0.2,150,300);
  const groundElsewhere=a.alt_baro==="ground" && crossKm>40 &&
    angKm(o.latitude,oLon,a.lat,aLon)>40 && angKm(d.latitude,dLon,a.lat,aLon)>40;
  const onRoute=!groundElsewhere && crossKm<=tolerance && t>=-0.03 && t<=1.03;
  if(!onRoute) return {onRoute,crossKm,totalKm,t,oLon,dLon,aLon,
    flown:[], remaining:greatCirclePoints(o.latitude,oLon,d.latitude,dLon)};
  const tc=clamp(t,0,1);
  const O=toVec(o.latitude,oLon), D=toVec(d.latitude,dLon), C=toVec(a.lat,aLon);
  const ang=Math.acos(clamp(dot3(O,D),-1,1))||1e-9, sinAng=Math.sin(ang);
  const pointAt=tt=>{
    const x=Math.sin((1-tt)*ang)/sinAng, y=Math.sin(tt*ang)/sinAng;
    return [x*O[0]+y*D[0], x*O[1]+y*D[1], x*O[2]+y*D[2]];
  };
  const P=pointAt(tc);
  const delta=[C[0]-P[0], C[1]-P[1], C[2]-P[2]]; /* scostamento aerovia */
  const peak=clamp(tc,0.03,0.97), k=2.2;
  /* Peso a campana: 0 agli aeroporti, 1 sull'aereo, tangente liscia. */
  const weight=tt=>(tt<=0||tt>=1)?0:
    Math.pow(tt/peak,peak*k)*Math.pow((1-tt)/(1-peak),(1-peak)*k);
  const steps=clamp(Math.round(totalKm/35),32,220);
  const ts=new Set(); for(let i=0;i<=steps;i++) ts.add(i/steps); ts.add(tc);
  const sorted=[...ts].sort((x,y)=>x-y);
  const flown=[], remaining=[]; let prevLon=oLon;
  for(const tt of sorted){
    let pt;
    if(tt===tc){ pt=[a.lat, unwrapNear(aLon,prevLon)]; } /* esattamente sull'icona */
    else{
      const q=pointAt(tt), w=weight(tt);
      pt=toLatLon(norm3([q[0]+w*delta[0], q[1]+w*delta[1], q[2]+w*delta[2]]));
      pt[1]=unwrapNear(pt[1],prevLon);
    }
    prevLon=pt[1];
    if(tt<=tc) flown.push(pt); else remaining.push(pt);
  }
  /* Giunzione esatta: entrambi i tratti includono il punto aereo. */
  const junction=flown.length?flown[flown.length-1]:[a.lat,unwrapNear(aLon,oLon)];
  if(tc>0 && !remaining.length) remaining.push(junction);
  else if(tc<1) remaining.unshift(junction);
  return {onRoute,crossKm,totalKm,t,oLon,dLon,aLon,flown,remaining};
}

/* ---------- Rotta dedotta dal callsign: più fonti + plausibilità ----------
   Origine/destinazione NON arrivano dall'aereo (ADS-B trasmette solo
   posizione/prua/velocità): ogni fonte gratuita le deduce dal callsign
   e dagli orari, e i callsign (specie Ryanair e altre low-cost) vengono
   riutilizzati e i voli riprogrammati, quindi una banca dati può dare
   una rotta vecchia o di un altro volo. Caso 2026-12-29: RYR64DF in
   volo su Roma con adsbdb che diceva BOD->FAO (~1000 km dalla diretta),
   mentre hexdb.io e lo standing-data di adsb.lol davano CIA->BUD,
   coerente con la posizione. Verifiche dal vivo 2026-12-29 sera con
   Origin GitHub Pages:
   - vrs-standing-data.adsb.lol/routes/{prime2}/{callsign}.json: 200,
     CORS *, coordinate aeroporti incluse;
   - hexdb.io/api/v2/routes/{callsign}: 200 con coordinate ma NESSUN
     header CORS -> raggiunto via corsproxy.link/site (CORS *), le
     stesse rotte proxy già usate per i voli;
   - api.adsbdb.com/v0/callsign/{callsign}: 200, CORS *;
   - api.adsb.lol/api/0/routeset (POST callsign+lat/lng, flag
     "plausible"): preflight senza CORS e POST 201 con corpo vuoto
     anche per BAW117/ANZ4 -> inutilizzabile da sito statico;
   - adsb.fi: nessuna rotta, solo posizioni; OpenSky historical
     flights: 403 senza credenziali.
   Strategia: le tre fonti utili in parallelo, ogni candidata viene
   punteggiata contro posizione/prua reali + consenso tra fonti, e si
   mostra solo la migliore se plausibile. Se nessuna torna, la rotta
   non si dice (regola Matteo): meglio "non disponibile" che sbagliata.
   Limite residuo onesto: nessuna fonte gratuita trasmette la rotta
   dall'aereo, quindi alcuni casi resteranno non disponibili. */
function bearingDeg(lat1,lon1,lat2,lon2){
  const f1=lat1*D2R, f2=lat2*D2R, dl=(lon2-lon1)*D2R;
  const y=Math.sin(dl)*Math.cos(f2);
  const x=Math.cos(f1)*Math.sin(f2)-Math.sin(f1)*Math.cos(f2)*Math.cos(dl);
  return (Math.atan2(y,x)/D2R+360)%360;
}
const angDiff=(a,b)=>Math.abs(((a-b+540)%360)-180);
/* Livelli: "ok" plausibile, "incerta" fuori diretta ma possibile
   (diversione/scalo/aerovia larga), "implausibile" quasi certamente
   callsign riutilizzato o rotta non aggiornata. */
function routePlausibility(o,d,a){
  const oLon=o.longitude, dLon=unwrapNear(d.longitude,oLon);
  const aLon=unwrapNear(a.lon,(oLon+dLon)/2);
  const {t,crossKm,totalKm}=routeProgress(o.latitude,oLon,d.latitude,dLon,a.lat,aLon);
  const distO=angKm(o.latitude,oLon,a.lat,aLon);
  const distD=angKm(d.latitude,dLon,a.lat,aLon);
  const ground=a.alt_baro==="ground";
  const speedKmh=Number.isFinite(a.gs)?a.gs*1.852:NaN;
  const nearEnd=Math.min(distO,distD)<=120;
  const reasons=[];
  let level="ok";
  if(ground){
    if(nearEnd){ level="ok"; }
    else{ /* a terra altrove: scalo/diversione plausibili, non implausibile */
      level="incerta";
      reasons.push("a terra fuori dalla rotta diretta (possibile scalo o rotta non aggiornata)");
    }
  }else{
    const airborneFast=!Number.isFinite(speedKmh)||speedKmh>200;
    if(crossKm>Math.max(300,totalKm*0.35) && !nearEnd){
      level="implausibile";
      reasons.push(`posizione a circa ${Math.round(crossKm)} km dalla rotta diretta`);
    }
    if((t<-0.15||t>1.15) && Math.min(distO,distD)>250){
      level="implausibile";
      reasons.push("posizione oltre gli aeroporti di origine/destinazione");
    }
    /* Prua opposta alla destinazione: solo in crociera e lontano dagli
       aeroporti, per non punire virate di partenza/arrivo/attesa. */
    if(Number.isFinite(a.track) && airborneFast && distD>250 && distO>150 && crossKm>120){
      const toDest=bearingDeg(a.lat,aLon,d.latitude,dLon);
      if(angDiff(a.track,toDest)>120){
        level="implausibile";
        reasons.push(`prua ${Math.round(a.track)}° opposta alla destinazione (${Math.round(toDest)}°)`);
      }
    }
    if(level==="ok" && crossKm>clamp(totalKm*0.2,150,300) && !nearEnd){
      level="incerta";
      reasons.push(`posizione a circa ${Math.round(crossKm)} km dalla diretta (possibile diversione)`);
    }
  }
  return {level,reasons,crossKm,totalKm,t,distO,distD,ground};
}
function drawFlightRoute(o,d,a){
  routeLayer.clearLayers();
  const plaus=routePlausibility(o,d,a);
  /* Rotta incerta o implausibile: nessuna curva e nessun aeroporto
     mostrato (richiesta Matteo 2026-12-29): se non è corretta, non
     va detta affatto. Solo le rotte plausibili si disegnano. */
  if(plaus.level!=="ok") return plaus;
  /* Copia del mondo più vicina al centro vista (antimeridiano/worldCopyJump). */
  const shift=360*Math.round((map.getCenter().lng-(o.longitude+d.longitude)/2)/360);
  const curve=routeCurve(o,d,a,shift);
  const base={renderer:canvasRenderer,color:settings.accent,weight:2.5,opacity:.9};
  if(curve.flown.length>=2) L.polyline(curve.flown, base).addTo(routeLayer);
  if(curve.remaining.length>=2)
    L.polyline(curve.remaining, {...base,dashArray:"6 7",opacity:.75}).addTo(routeLayer);
  for(const p of [[o.latitude,curve.oLon],[d.latitude,curve.dLon]])
    L.circleMarker(p,{renderer:canvasRenderer,radius:4,color:settings.accent,weight:2,fillColor:"#0b1526",fillOpacity:1,opacity:1}).addTo(routeLayer);
  return plaus;
}
/* Scrittura unica della scheda rotta secondo plausibilità. Solo le
   rotte plausibili mostrano origine/destinazione (dichiarate come
   dedotte dal callsign). Incerta o implausibile: si dice solo che la
   rotta non è corretta/non disponibile, senza codici aeroporti, nomi
   città, curva né dettaglio espandibile (richiesta Matteo 2026-12-29). */
function renderRouteInfo(meta,o,d,plaus){
  const el=$("#routeInfo"); if(!el) return;
  if(plaus.level!=="ok"){
    const why=plaus.reasons.length?` (${esc(plaus.reasons.join("; "))})`:"";
    el.innerHTML=`<span class="route route-uncertain">${icon("alert","ic-sm")}Rotta non corretta / non disponibile</span>
      <br><small>Le rotte dedotte dal codice volo non tornano con la posizione reale${why}, quindi non le mostro.</small>`;
    return;
  }
  const codes=`${esc(o?.iata_code||o?.icao_code||"?")} → ${esc(d?.iata_code||d?.icao_code||"?")}`;
  const places=[meta?.airlineName, `${o?.municipality||o?.name||""} → ${d?.municipality||d?.name||""}`]
    .filter(Boolean).map(esc).join(" · ");
  const agree=meta?.agree||1, checked=meta?.checked||1;
  const confirm=agree>=2 ? `confermata da ${agree} fonti su ${checked} consultate`
                          : `fonte: ${esc((meta?.sources||[]).join(", ")||"banca dati callsign")}`;
  const sourceNote=`<br><small>Origine/destinazione dedotte dal callsign (${confirm}), non trasmesse dall'aereo: possono non essere aggiornate.</small>`;
  el.innerHTML=`<span class="route">${codes}</span><br>${places}${sourceNote}`;
}

/* ---------- Fonti rotta multi-fonte ---------- */
const routeCache=new Map(); /* callsign -> {t,candidates} TTL breve */
const ROUTE_CACHE_MS=10*60*1000;
const normAirport=(x)=>x&&Number.isFinite(x.latitude??x.lat)&&Number.isFinite(x.longitude??x.lon)?{
  iata_code:x.iata_code||x.iata||"", icao_code:x.icao_code||x.icao||"",
  latitude:x.latitude??x.lat, longitude:x.longitude??x.lon,
  municipality:x.municipality||x.location||"", name:x.name||""}:null;
function legsFromAirports(source,airports,airlineName){
  const list=(airports||[]).map(normAirport).filter(Boolean), out=[];
  for(let i=0;i+1<list.length;i++)
    if(list[i].icao_code!==list[i+1].icao_code)
      out.push({source,o:list[i],d:list[i+1],airlineName:airlineName||""});
  return out;
}
async function routeFromStandingData(name){
  const data=await fetchJson(`https://vrs-standing-data.adsb.lol/routes/${name.slice(0,2)}/${encodeURIComponent(name)}.json`,7000);
  return legsFromAirports("adsb.lol",data._airports,"");
}
async function routeFromHexdb(name){
  const target=`https://hexdb.io/api/v2/routes/${encodeURIComponent(name)}`;
  let lastErr;
  for(const proxy of ["https://corsproxy.link/?url=","https://corsproxy.site/?url="]){
    try{
      const data=await fetchJson(proxy+encodeURIComponent(target),7000);
      return legsFromAirports("hexdb.io",data.airports||[data.origin,data.destination],"");
    }catch(e){ lastErr=e; if(e.status===404) return []; }
  }
  throw lastErr;
}
async function routeFromAdsbdb(name){
  const data=await fetchJson(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(name)}`,7000);
  const route=data.response?.flightroute;
  if(!route) return [];
  return legsFromAirports("adsbdb",[route.origin,route.destination],route.airline?.name||"");
}
async function fetchRouteCandidates(name){
  const hit=routeCache.get(name);
  if(hit && Date.now()-hit.t<ROUTE_CACHE_MS) return hit.candidates;
  const settled=await Promise.allSettled([
    routeFromStandingData(name), routeFromHexdb(name), routeFromAdsbdb(name)]);
  const candidates=settled.flatMap(r=>r.status==="fulfilled"?r.value:[]);
  const checked=settled.filter(r=>r.status==="fulfilled").length;
  for(const c of candidates) c.checked=checked;
  routeCache.set(name,{t:Date.now(),candidates});
  if(routeCache.size>80) routeCache.delete(routeCache.keys().next().value);
  return candidates;
}
/* Punteggio candidata contro posizione/prua reali + consenso fonti.
   Vince la rotta più coerente; mostrata solo se plausibile ("ok"). */
function chooseRoute(candidates,a){
  if(!candidates.length) return null;
  const pairKey=c=>`${c.o.icao_code||c.o.iata_code}-${c.d.icao_code||c.d.iata_code}`;
  const groups=new Map();
  for(const c of candidates){
    const k=pairKey(c);
    if(!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(c);
  }
  let best=null;
  for(const group of groups.values()){
    const c=group[0], plaus=routePlausibility(c.o,c.d,a);
    let score=(plaus.level==="ok"?1000:plaus.level==="incerta"?0:-1000)
      + (group.length-1)*250
      - Math.min(plaus.crossKm,600)
      - Math.abs(clamp(plaus.t,0,1)-plaus.t)*400;
    if(Number.isFinite(a.track) && a.alt_baro!=="ground" && plaus.distD>120){
      const toDest=bearingDeg(a.lat,a.lon,c.d.latitude,c.d.longitude);
      score-=angDiff(a.track,toDest)*1.5;
    }
    if(plaus.ground && Math.min(plaus.distO,plaus.distD)<=40) score+=150;
    const airlineName=group.map(x=>x.airlineName).find(Boolean)||"";
    const cand={o:c.o,d:c.d,plaus,score,
      meta:{airlineName,agree:group.length,checked:c.checked||candidates.length,
            sources:[...new Set(group.map(x=>x.source))]}};
    if(!best || cand.score>best.score) best=cand;
  }
  return best;
}
/* A ogni ridisegno mezzi: se l'aereo selezionato si è mosso (nuovo dato
   ADS-B), la rotta si ridisegna subito con la stessa posizione dell'icona. */
function syncSelectedRoute(){
  if(!selectedRoute || mode!=="voli") return;
  const a=flights.get(selectedRoute.hex);
  if(!a || (a.lat===selectedRoute.lat && a.lon===selectedRoute.lon)) return;
  selectedRoute.lat=a.lat; selectedRoute.lon=a.lon;
  /* Rivaluta le candidate con la nuova posizione: se un'altra fonte
     diventa la più coerente (o nessuna torna più), aggiorna scheda. */
  const best=selectedRoute.candidates?chooseRoute(selectedRoute.candidates,a):null;
  if(best){ selectedRoute.o=best.o; selectedRoute.d=best.d; selectedRoute.meta=best.meta; }
  const plaus=drawFlightRoute(selectedRoute.o, selectedRoute.d, a);
  const key=`${plaus.level}|${selectedRoute.o.icao_code}-${selectedRoute.d.icao_code}|${selectedRoute.meta?.agree}`;
  if(key!==selectedRoute.renderKey){
    selectedRoute.level=plaus.level; selectedRoute.renderKey=key;
    renderRouteInfo(selectedRoute.meta, selectedRoute.o, selectedRoute.d, plaus);
  }
}
async function showFlight(a){
  /* Token di selezione: nei cambi rapidi solo l'ultima scheda può
     scrivere (prima risposte async vecchie e innerHTML+= potevano
     lasciare testo sdoppiato/ghost della selezione precedente). */
  const token=++detailToken;
  selected={kind:"flight",id:a.hex}; selectedRoute=null; detailOpenSince=Date.now();
  routeLayer.clearLayers();
  const name=(a.flight||a.r||a.hex||"Volo").trim();
  const body=$("#detailBody");
  body.innerHTML=`<h2>${icon("plane","ic-detail plane")}${esc(name)}</h2>
    <p>${esc(flightCats[a.category].label)} · ${esc(a.t||"tipo non noto")} · ${esc(a.r||"registrazione non nota")}</p>
    <p>Quota: <strong>${a.alt_baro==="ground"?"a terra":Number.isFinite(a.alt_baro)?Math.round(a.alt_baro*0.3048).toLocaleString("it-IT")+" m":"—"}</strong>
    · Velocità: <strong>${fmtSpeed(a.gs)}</strong>
    · Rotta: <strong>${Number.isFinite(a.track)?Math.round(a.track)+"°":"—"}</strong></p>
    ${distanceText(a.lat,a.lon)}<p id="routeInfo">Cerco compagnia e rotta…</p><p>Fonte: ${esc(a.source||"ADS-B")}</p>`;
  $("#detail").hidden=false;
  if(!/^[A-Z]{3}[0-9]/.test(name)){
    $("#routeInfo").textContent="Rotta non disponibile: codice volo non di linea.";
    return;
  }
  try{
    const candidates=await fetchRouteCandidates(name);
    if(token!==detailToken || selected?.id!==a.hex) return; /* selezione superata */
    if(!candidates.length){
      $("#routeInfo").textContent="Rotta non disponibile nelle banche dati consultate.";
      return;
    }
    /* Posizione più recente disponibile, non quella del tocco. */
    const latest=flights.get(String(a.hex).toLowerCase())||a;
    const best=chooseRoute(candidates,latest);
    const plaus=drawFlightRoute(best.o,best.d,latest);
    selectedRoute={hex:String(a.hex).toLowerCase(),o:best.o,d:best.d,meta:best.meta,
      candidates,level:plaus.level,lat:latest.lat,lon:latest.lon};
    renderRouteInfo(best.meta,best.o,best.d,plaus);
  }catch(e){
    if(token===detailToken && selected?.id===a.hex)
      $("#routeInfo").textContent="Rotta non disponibile al momento.";
  }
}
function showShip(s){
  detailToken++;
  selected={kind:"ship",id:String(s.mmsi)}; selectedRoute=null; detailOpenSince=Date.now();
  routeLayer.clearLayers();
  $("#detailBody").innerHTML=`<h2>${icon("ship","ic-detail ship")}${esc(s.name||("MMSI "+s.mmsi))}</h2>
    <p>${esc(shipCats[s.category].label)}${s.vesselType?" · "+esc(s.vesselType):""} · MMSI ${esc(s.mmsi)}${s.imo?" · IMO "+esc(s.imo):""}</p>
    <p>Velocità: <strong>${fmtSpeed(Number(s.sog),1)}</strong>
    · Rotta: <strong>${Number.isFinite(s.cog)?Math.round(s.cog)+"°":"—"}</strong>
    ${s.destination?`· Destinazione dichiarata: <strong>${esc(s.destination)}</strong>`:""}</p>
    ${distanceText(s.lat,s.lon)}<p>Fonte: ${esc(s.source||"AIS")}${s.positionAt?" · posizione "+esc(new Date(s.positionAt).toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})):""}</p>`;
  $("#detail").hidden=false;
}

/* ---------- Refresh intelligente ---------- */
function refreshInterval(){ const z=map.getZoom(); return z<=3?60000 : z<=6?35000 : 18000; }
async function refresh(){
  if(paused || document.hidden) return;
  const gen = ++refreshGen;
  if(refreshCtl) refreshCtl.abort(); /* annulla le fetch obsolete */
  refreshCtl = new AbortController();
  const signal = refreshCtl.signal;
  renderMarkers(); /* dati in cache subito a schermo */
  setStatus(countInArea() ? `${countInArea()} ${mode==="voli"?"aerei":"navi"} in quest'area · aggiorno…` : (mode==="voli" ? "Caricamento aerei in quest'area…" : "Caricamento navi in quest'area…"));
  try{
    await (mode==="voli" ? loadFlights(signal) : loadShips(signal));
    if(gen !== refreshGen || signal.aborted) return;
    renderMarkers(); /* aggiorna solo i marker: mai ricentrare la mappa qui */
    const now=new Date().toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
    /* Conteggio NELL'AREA VISIBILE, coerente col contatore in alto: prima
       lo status diceva "in quest'area 40 aerei" (totale in memoria) mentre il
       contatore mostrava 0 dopo un pan in area nuova. */
    const inArea = countInArea();
    if(!countInArea(false)){
      /* Area nuova senza dati (o fonti in cooldown 429): non dichiarare
         "aggiornato" a vuoto, riprova presto finché l'area si popola. */
      setStatus(mode==="voli" ? "Caricamento aerei in quest'area…" : "Caricamento navi in quest'area…");
      if(emptyRetries < 6){ emptyRetries++; scheduleRefresh(5000); }
    } else {
      emptyRetries = 0;
      setStatus(`Aggiornato ${now} · in quest'area ${inArea} ${mode==="voli" ? "aerei" : "navi"}` + (mode==="voli" && coverageLoaded < coverageTotal ? ` · caricamento copertura ${coverageLoaded}/${coverageTotal}…` : ""));
    }
  }catch(e){ /* abort: un refresh più nuovo è già partito */ }
  finally{ if(gen===refreshGen) armRefreshTimer(); }
}
function armRefreshTimer(){
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(()=>{
    /* Pausa automatica: scheda nascosta o dettaglio aperto da più di 20 s. */
    if(document.hidden || (detailOpenSince && Date.now()-detailOpenSince > 20000)){ armRefreshTimer(); return; }
    refresh();
  }, refreshInterval());
}
function scheduleRefresh(delay=700){
  clearTimeout(moveDebounce);
  moveDebounce = setTimeout(()=>{ if(!paused && !document.hidden) refresh(); }, delay);
}
/* Gesti: durante pan il canvas nel pane trasla gratis con la mappa
   (posizioni giuste, zero lavoro). Durante lo zoom Leaflet SCALA il
   pane: sagome enormi/sfocate a metà pinch (video). Quindi overlay
   nascosti durante lo zoom e ridisegnati nitidi a fine gesto;
   contatore congelato per tutto il gesto, aggiornato una volta dopo. */
let gestureEndTimer = null;
map.on("movestart zoomstart", ()=>{ gesturing = true; clearTimeout(gestureEndTimer); });
map.on("zoomstart", ()=>{
  vehicleOverlay.canvas.style.opacity = "0";
  weatherOverlay.canvas.style.opacity = "0";
});
map.on("moveend zoomend", ()=>{
  syncLabels();
  vehicleOverlay.canvas.style.opacity = "1";
  weatherOverlay.canvas.style.opacity = "1";
  emptyRetries = 0;              /* nuova area: nuovi tentativi di caricamento */
  renderMarkers(true); drawWeather(); /* icone subito, dai dati già in memoria */
  /* Contatore: resta congelato durante tutto il gesto (inclusa inerzia e
     moveend ripetuti) e si aggiorna UNA volta, 400 ms dopo l'ultimo
     movimento. Prima si sbloccava al primo moveend e poi saltava a ogni
     merge dati del refresh successivo. */
  clearTimeout(gestureEndTimer);
  gestureEndTimer = setTimeout(()=>{ gesturing = false; forceNextCount = true; renderMarkers(true); }, 400);
  scheduleRefresh(700);          /* nuovi dati solo quando smetti di muoverti */
  if(weatherNeedsReload()) scheduleWeather(400);
});
document.addEventListener("visibilitychange", ()=>{
  if(document.hidden){ clearTimeout(refreshTimer); if(refreshCtl) refreshCtl.abort(); }
  else if(!paused) scheduleRefresh(150);
});

/* ---------- Ricerca ---------- */
async function search(){
  const q=$("#search").value.trim(); if(!q) return;
  const ql=q.toLowerCase();
  if(mode==="voli"){
    const f=[...flights.values()].find(a=>(a.flight||"").trim().toLowerCase()===ql||(a.r||"").toLowerCase()===ql||a.hex.toLowerCase()===ql);
    if(f){ map.setView([f.lat,f.lon],Math.max(map.getZoom(),7)); showFlight(f); setPanel(false); return; }
    setStatus(`Nessun volo trovato per “${q}” nell'area caricata`); return;
  }
  const s=[...ships.values()].find(x=>String(x.mmsi)===q||(x.name||"").toLowerCase().includes(ql));
  if(s){ map.setView([s.lat,s.lon],Math.max(map.getZoom(),8)); showShip(s); setPanel(false); return; }
  setStatus("Cerco nelle fonti live…");
  try{
    if(/^\d{9}$/.test(q)||q.length>=3){
      const data=await fetchJson(`https://ais.openwaters.io/v1/vessels?q=${encodeURIComponent(q)}`,10000);
      const feat=data.features?.[0];
      if(feat){
        const p=feat.properties||{},c=feat.geometry.coordinates;
        const ship={mmsi:p.mmsi||feat.id,name:p.name,type:p.type,lat:c[1],lon:c[0],sog:p.sog,cog:p.cog,heading:p.heading,source:"Open Waters AIS",positionAt:p.position_at};
        ship.category=shipCategory(ship.type); ships.set(String(ship.mmsi),ship);
        map.setView([ship.lat,ship.lon],8); showShip(ship); setPanel(false); return;
      }
    }
  }catch(e){}
  setStatus(`Nessuna nave trovata per “${q}” nell'area caricata`);
}
$("#searchBtn").onclick=search;
$("#search").addEventListener("keydown",e=>{ if(e.key==="Enter") search(); });

/* ---------- Posizione utente (watch solo quando serve) ---------- */
function locate(center=false){
  if(!navigator.geolocation){ setStatus("Geolocalizzazione non supportata"); return; }
  if(locateWatch!==null && !center) return;
  if(locateWatch!==null) navigator.geolocation.clearWatch(locateWatch);
  locateWatch = navigator.geolocation.watchPosition(pos=>{
    userLatLng=[pos.coords.latitude,pos.coords.longitude];
    if(!userMarker){
      userMarker=L.marker(userLatLng,{icon:L.divIcon({className:"vehicle-icon",html:'<div class="user-dot"></div>',iconSize:[18,18],iconAnchor:[9,9]}),zIndexOffset:1000}).addTo(map);
      userCircle=L.circle(userLatLng,{renderer:canvasRenderer,radius:pos.coords.accuracy||0,color:"#2f8cff",weight:1,fillOpacity:.08}).addTo(map);
    } else { userMarker.setLatLng(userLatLng); userCircle.setLatLng(userLatLng).setRadius(pos.coords.accuracy||0); }
    if(center){ map.setView(userLatLng,Math.max(map.getZoom(),9)); center=false; }
  },err=>setStatus("Posizione non disponibile: controlla il permesso"),
  {enableHighAccuracy:false,maximumAge:30000,timeout:15000});
}
$("#locateBtn").onclick=()=>{ if(userLatLng) map.setView(userLatLng,Math.max(map.getZoom(),9)); else locate(true); };
locate(false);


/* Ridimensionamento/rotazione: canvas alla nuova misura e ridisegno.
   visualViewport copre le barre del browser in-app che compaiono/
   scompaiono cambiando l'altezza utile senza un vero resize. */
map.on("resize", ()=>{ sizeOverlays(); renderMarkers(); drawWeather(); });
let viewportTimer = null;
const onViewportChange = ()=>{
  clearTimeout(viewportTimer);
  viewportTimer = setTimeout(()=>{ map.invalidateSize(); sizeOverlays(); renderMarkers(); drawWeather(); }, 150);
};
window.addEventListener("orientationchange", onViewportChange);
if(window.visualViewport) window.visualViewport.addEventListener("resize", onViewportChange);

initSettings();
setMode(mode, false);
if(settings.defaultWeather.length) applyDefaultWeather();
refresh();
console.info("WARadar build",BUILD);
