"use strict";
const BUILD = "20270101c";
const $ = (s) => document.querySelector(s);
/* Build r: altezza topbar misurata -> --topbar-h, così barra modalità,
   azioni rapide e pannelli stanno sempre sotto, mai sovrapposti, anche
   con stato su due righe e nome account. */
function syncTopbarHeight(){
  const t=document.querySelector(".topbar"); if(!t) return;
  document.documentElement.style.setProperty("--topbar-h", Math.ceil(t.getBoundingClientRect().height)+"px");
}
syncTopbarHeight();
if(window.ResizeObserver){ const _tb=document.querySelector(".topbar"); if(_tb) new ResizeObserver(syncTopbarHeight).observe(_tb); }
window.addEventListener("resize", syncTopbarHeight);
window.addEventListener("orientationchange", ()=>setTimeout(syncTopbarHeight,60));
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
/* Icone SVG lineari dallo sprite in index.html: niente emoji nell'UI. */
const icon = (name, cls="") => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
/* Regola dell'ultimo pannello (build j): una sola finestra aperta alla
   volta tra Filtri, Impostazioni, Playlist, Condividi, Aggiungi a
   playlist e scheda mezzo. Aprirne una chiude le altre (prima scheda
   veicolo e Filtri si sovrapponevano). Eccezione: la modale playlist
   (rinomina/elimina) resta sopra il suo pannello genitore. Chiudendo la
   scheda per aprire un pannello, selezione/rotta/scia restano sulla
   mappa come evidenza del mezzo scelto. */
const PANEL_IDS = ["panel","settingsPanel","playlistsPanel","sharePanel","addToPanel"];
function syncPanelAria(){
  $("#filtersBtn")?.setAttribute("aria-expanded", String(!$("#panel")?.classList.contains("closed")));
  $("#settingsBtn")?.setAttribute("aria-expanded", String(!$("#settingsPanel")?.classList.contains("closed")));
}
function closeOtherPanels(exceptId){
  for(const id of PANEL_IDS) if(id!==exceptId) document.getElementById(id)?.classList.add("closed");
  if(exceptId!=="detail"){ const d=$("#detail"); if(d) d.hidden=true; }
  syncPanelAria();
}
function openOnlyPanel(id){
  closeOtherPanels(id);
  document.getElementById(id)?.classList.remove("closed");
  syncPanelAria();
}
function openDetailPanel(){ closeOtherPanels("detail"); $("#detail").hidden=false; }
/* Diagnostica caricamento (build 20261230c): esiti per fonte, errori JS,
   mezzi in memoria/in area. Visibile in Filtri: dal prossimo screenshot
   si capisce subito se il problema è rete, filtri o codice. */
const diag = {startedAt:Date.now(), lastRefreshAt:0, lastOkAt:0, refreshes:0,
  recoveries:0, sources:new Map(), errors:[],
  draw:{lastAt:0, drawn:0, cap:0, canvasW:0, canvasH:0, error:"", fallbacks:0, spriteOff:false}};
function diagError(msg){
  diag.errors.push(new Date().toLocaleTimeString("it-IT")+" "+String(msg).slice(0,160));
  if(diag.errors.length>4) diag.errors.shift();
  renderDiagnostics();
}
window.addEventListener("error", e=>diagError(e.message||"errore JS"));
window.addEventListener("unhandledrejection", e=>diagError(e.reason?.message||e.reason||"promise rifiutata"));

/* ---------- Mappa leggera: canvas, niente animazioni pesanti ---------- */
const canvasRenderer = L.canvas({padding:0.4});
const map = L.map("map", {
  /* Build u: UNA sola copia del mondo. worldCopyJump + tile ripetute
     creavano copie mondo con etichette duplicate e canvas overlay
     ancorati a una copia diversa da quella visibile: veicoli offset
     rispetto alla geografia (video Matteo). */
  worldCopyJump:false, maxBounds:[[-85,-180],[85,180]],
  maxBoundsViscosity:1, minZoom:2,
  zoomControl:true, attributionControl:true,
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
  maxZoom:18, maxNativeZoom:16, keepBuffer:1, noWrap:true,
  updateWhenIdle:false, updateWhenZooming:true,
  attribution:'© OpenStreetMap · Esri · Voli adsb.fi/adsb.lol/AvioADSB/Flightradar24 · Navi Open Waters/facha.dev/Digitraffic/Kystverket/EuRIS/Hormuz Monitor · Meteo Open-Meteo'
};
/* Build j: 3 stili mappa scelti a destra nella riga Voli/Navi/Satelliti.
   Nero = Esri Dark Gray (quella di prima, tutta nera); Terreno =
   Esri World Topo: pianure verdi, montagne e rilievi disegnati;
   Satellite = Esri World Imagery foto dall'alto. Tile verificate
   dal vivo 2026-12-31: 200 CORS * tutte. Scelta ricordata. */
map.createPane("labelsPane"); map.getPane("labelsPane").style.zIndex = 430;
map.getPane("labelsPane").style.pointerEvents = "none";
const MAP_STYLES = {
  nero:{base:"https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        labels:"https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"},
  terreno:{base:"https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
        labels:null}, /* etichette gia nella base topo, niente doppie */
  satellite:{base:"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        labels:"https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Reference_Overlay/MapServer/tile/{z}/{y}/{x}"}
};
let mapStyle = "nero";
try{ const sv=localStorage.getItem("waradar-map-style"); if(MAP_STYLES[sv]) mapStyle=sv; }catch(e){}
let baseLayer=null, labelsLayer=null;
function applyMapStyle(style, save=true){
  if(!MAP_STYLES[style]) style="nero";
  mapStyle=style;
  if(baseLayer) map.removeLayer(baseLayer);
  if(labelsLayer) map.removeLayer(labelsLayer);
  baseLayer=L.tileLayer(MAP_STYLES[style].base, tileOpts).addTo(map);
  /* Etichette/confini SOPRA il meteo (build n), sotto sagome (460):
     pane 430. Terreno le ha gia nella base. */
  labelsLayer = MAP_STYLES[style].labels
    ? L.tileLayer(MAP_STYLES[style].labels,
        {...tileOpts, pane:"labelsPane", opacity:1, attribution:"", updateWhenZooming:false, updateWhenIdle:true}).addTo(map)
    : null;
  document.querySelectorAll("[data-map-style]").forEach(b=>
    b.setAttribute("aria-pressed", String(b.dataset.mapStyle===style)));
  document.documentElement.dataset.mapStyle=style;
  if(save){ try{ localStorage.setItem("waradar-map-style", style); }catch(e){} }
}
function syncLabels(){ if(labelsLayer && !map.hasLayer(labelsLayer)) labelsLayer.addTo(map); }
applyMapStyle(mapStyle, false);
document.querySelectorAll("[data-map-style]").forEach(b=>
  b.addEventListener("click", ()=>applyMapStyle(b.dataset.mapStyle)));
map.zoomControl.setPosition("topright");

/* Pannelli canvas propri: meteo a zone sotto, sagome mezzi sopra.
   Un solo canvas per layer: migliaia di sagome senza migliaia di nodi DOM. */
map.createPane("weatherPane"); map.getPane("weatherPane").style.zIndex = 350;
/* Terminatore sopra meteo (350) e sotto etichette (430): la notte
   scurisce la mappa ma nomi/confini restano leggibili sopra. */
map.createPane("nightPane"); map.getPane("nightPane").style.zIndex = 390;
map.getPane("nightPane").style.pointerEvents = "none";
map.createPane("tzPane"); map.getPane("tzPane").style.zIndex = 410;
map.getPane("tzPane").style.pointerEvents = "none";
map.createPane("vehiclePane"); map.getPane("vehiclePane").style.zIndex = 460;
map.getPane("weatherPane").style.pointerEvents = "none";
map.getPane("vehiclePane").style.pointerEvents = "none";
const routeLayer = L.layerGroup().addTo(map);
const trailLayer = L.layerGroup().addTo(map);
/* Build w: percorso del mezzo INSEGUITO su layer separati dalla
   selezione. Chiudere la scheda o selezionare un altro mezzo pulisce
   solo routeLayer/trailLayer; questi restano finche dura l'inseguimento
   e si rimuovono solo con Stop o cambiando mezzo inseguito. */
const followRouteLayer = L.layerGroup().addTo(map);
const followTrailLayer = L.layerGroup().addTo(map);

function makeOverlay(zIndex){
  /* Build u: canvas fissi al CONTAINER, non al pane Leaflet. Vengono
     ridisegnati a ogni frame del gesto proiettando dal centro mappa
     corrente: allineamento con tile/etichette per costruzione,
     niente ancoraggi pane/copie mondo che slittano. */
  const canvas = document.createElement("canvas");
  canvas.className = zIndex === 460 ? "overlay-canvas vehicle-canvas" : "overlay-canvas";
  canvas.style.zIndex = zIndex;
  map.getContainer().appendChild(canvas);
  return {canvas, ctx:canvas.getContext("2d")};
}
const weatherOverlay = makeOverlay(350);
const vehicleOverlay = makeOverlay(460);
/* DPR: meteo a 1x (zone sfumate: la retina è solo spreco di pixel da
   riempire), mezzi 1.25 su telefono / 1.5 desktop. Prima entrambi 1.5:
   con Vento+Pioggia+Temp il canvas meteo pieno schermo veniva filtrato
   col blur a 585x1266 px per layer, a ogni ridisegno (Matteo 2026-12-29:
   "fa fatica se attivo contemporaneamente meteo pioggia vento"). */
const DPR = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5);
weatherOverlay.dpr = 1;
vehicleOverlay.dpr = DPR;
/* Build t: canvas overlay PIU GRANDI dello schermo e ancorati alla
   geografia. Il margine (25% meteo, 35% mezzi per lato) copre il pan:
   durante il trascinamento Leaflet trasla il pane e veicoli/meteo si
   muovono insieme a tile e continenti, senza ridisegni. Il ridisegno
   durante il gesto era la causa dello slittamento nel video: ogni
   merge dati ri-ancorava il canvas all'angolo schermo corrente, cosi
   i veicoli restavano quasi fermi sullo schermo mentre la mappa
   scorreva sotto, poi saltavano. Ora i ridisegni overlay sono
   rinviati a fine gesto (vedi deferOverlayDraw). */
weatherOverlay.pad = 0.25; vehicleOverlay.pad = 0.35;
let mapMoveDepth = 0, overlayDrawDeferred = false, lastMapMoveAt = 0;
function overlayGestureActive(){ return mapMoveDepth > 0; }
function deferOverlayDraw(){ return false; } /* build u: ridisegno container sempre allineato */
function overlayGeometry(o){
  const size = map.getSize();
  const padX = Math.round(size.x*(o.pad||0)), padY = Math.round(size.y*(o.pad||0));
  return {size, padX, padY, cssW:size.x+2*padX, cssH:size.y+2*padY};
}
function sizeOverlays(){
  /* SOLO misura, mai posizione (build q): prima ogni disegno (mezzi,
     meteo o notte) riposizionava TUTTI i canvas all'angolo schermo
     corrente senza ridisegnarne il contenuto: la linea gialla restava
     incollata allo schermo mentre la mappa scorreva sotto e poi
     saltava al ridisegno — l'effetto "foglia" del video. Ora ogni
     overlay si ancora solo quando viene ridisegnato (anchorOverlay),
     negli altri momenti il pane Leaflet lo muove con la geografia. */
  const size = map.getSize();
  if(!size.x || !size.y) return;
  for(const o of [weatherOverlay, vehicleOverlay]){
    const {cssW, cssH} = overlayGeometry(o);
    const w = Math.round(cssW * o.dpr), h = Math.round(cssH * o.dpr);
    if(o.canvas.width !== w || o.canvas.height !== h){
      o.canvas.width = w; o.canvas.height = h;
      o.canvas.style.width = cssW + "px";
      o.canvas.style.height = cssH + "px";
      o.anchored = false; /* contenuto cancellato dal resize */
    }
  }
}
function anchorOverlay(o){
  const {padX, padY} = overlayGeometry(o);
  o.anchor = {x:-padX, y:-padY, padX, padY};
  o.anchorCenter = map.getCenter(); o.anchorZoom = map.getZoom();
  o.canvas.style.transformOrigin = "0 0";
  o.canvas.style.transform = `translate(${-padX}px,${-padY}px)`;
  o.anchored = true;
}
/* Build g (richiesta Matteo): durante pinch/zoom i veicoli
   scompaiono un attimo (dissolvenza breve) e ricompaiono quando
   molla, gia ridisegnati alla dimensione del nuovo zoom: niente
   effetto ingrandimento delle forme e niente ridisegno a ogni
   frame del pinch. In pan restano visibili e seguono la geografia
   con sola traslazione. Solo il meteo, che e' geografia, scala. */
function followOverlayTransform(o, allowScale=true){
  if(!o.anchorCenter) return {dx:0, dy:0, scale:1};
  const {size, padX, padY} = overlayGeometry(o);
  const pt = map.latLngToContainerPoint(o.anchorCenter);
  const scale = allowScale ? Math.pow(2, map.getZoom() - o.anchorZoom) : 1;
  const tx = pt.x - scale*(padX + size.x/2);
  const ty = pt.y - scale*(padY + size.y/2);
  o.canvas.style.transform = scale === 1
    ? `translate(${tx}px,${ty}px)`
    : `translate(${tx}px,${ty}px) scale(${scale})`;
  return {dx: pt.x - size.x/2, dy: pt.y - size.y/2, scale};
}
sizeOverlays();
for(const o of [weatherOverlay, vehicleOverlay]) anchorOverlay(o);

const flightCats = {
  linea:{label:"Di linea", color:"#ffb02e"},
  cargo:{label:"Cargo", color:"#ff7a45"},
  business:{label:"Business/privati jet", color:"#f472b6"},
  privato:{label:"Privati leggeri", color:"#a3e635"},
  elicotteri:{label:"Elicotteri", color:"#38d6e8"},
  elicotteri_militari:{label:"Elicotteri militari", color:"#ff2d2d"},
  alianti:{label:"Alianti/palloni", color:"#facc15"},
  droni:{label:"Droni", color:"#94a3b8"},
  militari:{label:"Militari", color:"#ff5c7a"},
  altri:{label:"Altri", color:"#e2e8f0"}
};
const shipCats = {
  passeggeri:{label:"Passeggeri", color:"#38d6e8"},
  cargo:{label:"Cargo", color:"#2ee59d"},
  petroliere:{label:"Petroliere", color:"#c084fc"},
  rimorchiatori:{label:"Rimorchiatori", color:"#f59e0b"},
  pesca:{label:"Pesca", color:"#a3e635"},
  diporto:{label:"Diporto/yacht", color:"#f472b6"},
  servizi:{label:"Servizi/porto", color:"#7dd3fc"},
  militari:{label:"Militari", color:"#ff5c7a"},
  altre:{label:"Altre", color:"#e2e8f0"}
};
/* Mezzi di personaggi famosi (build g): sagoma ORO con alone viola,
   distinta da ogni categoria; legenda in Filtri. */
const FAMOUS_COLOR = "#ffd700", FAMOUS_HALO = "#a855f7";
const satCats = {
  stazioni:{label:"Stazioni", color:"#facc15"},
  meteo:{label:"Meteo", color:"#38d6e8"},
  navigazione:{label:"Navigazione GPS", color:"#a78bfa"},
  osservazione:{label:"Osservazione/Scienza", color:"#2ee59d"},
  comunicazione:{label:"Comunicazione", color:"#ffb02e"},
  starlink:{label:"Starlink (campione)", color:"#e879f9"}
};

/* --- Mezzi di personaggi famosi (build g) ---
   Lista CURATA e corta: solo personaggi pubblici e mezzi già tracciati
   pubblicamente e documentati da fonti pubbliche (registri FAA/AIS,
   stampa, Wikipedia). "Associato a" non significa che la persona sia a
   bordo: proprietà e uso possono cambiare, alcuni bloccano il
   tracciamento. Se un mezzo non è in lista, niente indicazione. */
const FAMOUS_JETS = {
  "N628TS":"Elon Musk", "N272BG":"Elon Musk / SpaceX",
  "N621MM":"Taylor Swift", "N757AF":"Donald Trump", "N725DT":"Donald Trump",
  "N767CJ":"Drake (Air Drake)", "N1980K":"Kim Kardashian (Kim Air)",
  "N810KJ":"Kylie Jenner", "N236MJ":"Michael Jordan",
  "N887WM":"Bill Gates", "N540W":"Oprah Winfrey", "N528AP":"Mark Zuckerberg",
  "92-9000":"Air Force One (Presidente USA)", "82-8000":"Air Force One (Presidente USA)"
};
const FAMOUS_SHIPS_IMO = {
  "9857298":"Jeff Bezos (yacht Koru)", "9693367":"Famiglia reale degli Emirati Arabi Uniti (yacht Azzam)",
  "1009613":"Roman Abramovich (yacht Eclipse)", "9819820":"Roman Abramovich (yacht Solaris)",
  "1010222":"Roman Abramovich (yacht Luna)", "9661792":"Alisher Usmanov (yacht Dilbar, attribuito)",
  "9857511":"Mark Zuckerberg (yacht Launchpad)", "8982307":"David Geffen (yacht Rising Sun)",
  "1007213":"costruito per Paul Allen (yacht Octopus)", "8963818":"fu di Aristotele Onassis (yacht Christina O)",
  "9853785":"Alexei Mordashov (yacht Nord)"
};
const FAMOUS_SHIPS_MMSI = { "319225400":"Jeff Bezos (yacht Koru)", "248383000":"fu di Aristotele Onassis (yacht Christina O)", "319866000":"costruito per Paul Allen (yacht Octopus)" };
function famousFlight(a){
  const reg = String(a?.r || "").trim().toUpperCase();
  return FAMOUS_JETS[reg] || null;
}
function famousShip(s){
  return FAMOUS_SHIPS_IMO[String(s?.imo || "").trim()] || FAMOUS_SHIPS_MMSI[String(s?.mmsi || "").trim()] || null;
}
function famousLine(name){
  if(!name) return "";
  return `<p class="famous-line"><span class="famous-dot" aria-hidden="true"></span>Associato a: <strong>${esc(name)}</strong><br><small>Mezzo noto da fonti pubbliche: proprietà e uso possono cambiare e non significa che la persona sia a bordo.</small></p>`;
}
function categoryLine(label){
  return `<p>Categoria: <strong>${esc(label)}</strong></p>`;
}
/* Filtri persistenti per modalità (build h): salviamo le categorie
   NASCOSTE, così una categoria nuova aggiunta in futuro nasce visibile
   senza perdere le scelte esistenti. Zoom/refresh/watchdog non devono
   mai azzerarli: solo l'utente, col pulsante "Azzera filtri". */
const FILTERS_KEY = "waradar-filters-v1";
function loadHiddenFilters(){
  try{
    const raw = JSON.parse(localStorage.getItem(FILTERS_KEY)||"null");
    if(raw && typeof raw==="object") return {
      voli: Array.isArray(raw.voli)?raw.voli:[], navi: Array.isArray(raw.navi)?raw.navi:[],
      satelliti: Array.isArray(raw.satelliti)?raw.satelliti:[] };
  }catch(e){}
  return {voli:[],navi:[],satelliti:[]};
}
const hiddenFilters = loadHiddenFilters();
function activeFromHidden(cats, hidden){
  const hid = new Set(hidden.filter(k=>cats[k]));
  return new Set(Object.keys(cats).filter(k=>!hid.has(k)));
}
const activeFlights = activeFromHidden(flightCats, hiddenFilters.voli);
/* Nuova categoria (build d): se Militari era nascosta, anche gli
   elicotteri militari nascono nascosti; altrimenti visibili. */
if(hiddenFilters.voli.includes("militari") && !hiddenFilters.voli.includes("elicotteri_militari")) activeFlights.delete("elicotteri_militari");
const activeShips = activeFromHidden(shipCats, hiddenFilters.navi);
const activeSats = activeFromHidden(satCats, hiddenFilters.satelliti);
/* Starlink (build m): spento di base, si scarica SOLO accendendo il
   filtro (gruppo CelesTrak enorme). La scelta resta salvata. */
try{ if(localStorage.getItem("waradar-starlink-on")!=="1") activeSats.delete("starlink"); }catch(e){ activeSats.delete("starlink"); }
let visibleFlightsOnly = false;
try{ visibleFlightsOnly = localStorage.getItem("waradar-visible-flights")==="1"; }catch(e){}
function saveFilters(){
  try{
    localStorage.setItem(FILTERS_KEY, JSON.stringify({
      voli: Object.keys(flightCats).filter(k=>!activeFlights.has(k)),
      navi: Object.keys(shipCats).filter(k=>!activeShips.has(k)),
      satelliti: Object.keys(satCats).filter(k=>!activeSats.has(k))
    }));
  }catch(e){}
}
let flights = new Map(), ships = new Map(), satellites = new Map();
/* Cache persistente mezzi recenti: alla riapertura la mappa è già popolata
   mentre la copertura si ricarica in background. Solo campi essenziali. */
try{
  const saved = JSON.parse(localStorage.getItem("mappa-voli-cache")||"null");
  if(saved && Date.now()-saved.t < 30*60*1000)
    for(const a of saved.items) if(a.hex && a.seenAt > Date.now()-30*60*1000){
      if(!flightCats[a.category]) a.category = "altri";
      a._h = stableHash(a.hex); flights.set(a.hex.toLowerCase(), a); }
}catch(e){}
let persistTimer = null;
function persistFlights(){
  clearTimeout(persistTimer);
  persistTimer = setTimeout(()=>{
    try{
      const items=[...flights.values()].sort((a,b)=>b.seenAt-a.seenAt).slice(0,1800).map(a=>({hex:a.hex,flight:a.flight,r:a.r,t:a.t,lat:a.lat,lon:a.lon,track:a.track,gs:a.gs,alt_baro:a.alt_baro,desc:a.desc,ownOp:a.ownOp,emitter:a.emitter,category:a.category,source:a.source,seenAt:a.seenAt}));
      localStorage.setItem("mappa-voli-cache", JSON.stringify({t:Date.now(),items}));
    }catch(e){}
  }, 8000);
}
let detailOpenSince = 0;
let mode = "voli";
try{ const saved = localStorage.getItem("mappa-voli-navi-mode"); if(saved==="voli"||saved==="navi"||saved==="satelliti") mode = saved; }catch(e){}
let userLatLng = null, userMarker = null, userCircle = null, locateWatch = null;
let selected = null;
let selectedRoute = null; /* {hex,o,d,lat,lon}: rotta da ridisegnare a ogni refresh posizione */
let selectedShipRoute = null; /* {mmsi,port,lat,lon}: curva nave->porto da ridisegnare a ogni refresh */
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
  defaultMode:"voli", defaultWeather:[], weatherOpacity:0.75};
let settings = {...DEFAULT_SETTINGS};
try{ const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)||"null");
  if(saved && typeof saved==="object") settings = {...DEFAULT_SETTINGS, ...saved};
}catch(e){}
/* Sanifica: impostazioni salvate da versioni vecchie o corrotte (nome non
   stringa, defaultWeather non array, shapeScale NaN) facevano esplodere
   applySettings/initSettings PRIMA del primo refresh: mappa senza mezzi. */
settings.name = typeof settings.name==="string" ? settings.name : "";
settings.avatar = typeof settings.avatar==="string" ? settings.avatar : "";
if(!/^#[0-9a-f]{6}$/i.test(settings.accent||"")) settings.accent = DEFAULT_SETTINGS.accent;
if(!["dark","midnight","forest","light"].includes(settings.theme)) settings.theme = "dark";
if(!FONT_STACKS[settings.font]) settings.font = "system";
settings.shapeScale = clamp(Number(settings.shapeScale)||1, 0.7, 1.5);
settings.animations = settings.animations !== false;
if(!["kmh","kn"].includes(settings.units)) settings.units = "kmh";
if(!Array.isArray(settings.defaultWeather)) settings.defaultWeather = [];
settings.defaultWeather = settings.defaultWeather.filter(k=>["wind","rain","temp"].includes(k));
settings.weatherOpacity = clamp(Number(settings.weatherOpacity)||0.75, 0.25, 1);
if(["voli","navi","satelliti"].includes(settings.defaultMode)) mode = settings.defaultMode;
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
    else { i.hidden=true; i.removeAttribute("src"); n.hidden=false;
      /* Barra superiore senza nome account: logo icona WAVRadar invece della lettera. */
      if(ini==="#accountInitial" && !settings.name.trim()) n.innerHTML='<img class="brand-icon" src="icon-192.png" alt="">';
      else n.textContent=initial; }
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
  const wo=$("#setWeatherOpacity"); if(wo){ wo.value=settings.weatherOpacity; $("#weatherOpacityVal").textContent=Math.round(settings.weatherOpacity*100)+"%"; }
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
  const setOpen=open=>{ if(open) openOnlyPanel("settingsPanel");
    else { panelEl.classList.add("closed"); syncPanelAria(); } };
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
  $("#setWeatherOpacity").oninput=e=>{ updateSetting({weatherOpacity:Number(e.target.value)}); drawWeather(); };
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
  [-22.9,-43.2],[-33.4,-70.7],[-3.1,-60],[10.5,-66.9],
  /* Aree deboli aggiunte build y (completezza): Africa, Asia centrale,
     Sud America interno, Pacifico/Oceania, Europa orientale. */
  [6.5,3.4],[-1.3,36.8],[-33.9,18.4],[9,38.7],[14.7,-17.4],[5.3,-4],[15.6,32.5],
  [43.2,76.9],[41.3,69.2],[35.7,51.4],[24.9,67],[10.8,106.7],[20.9,105.8],
  [-31.95,115.85],[-17.7,168.3],[-15.8,-47.9],[-8,-34.9],[-3.7,-38.5],[9,-79.5],
  [64.8,-147.7],[59.9,30.3],[44.8,20.4],[64.15,-21.94],[35.9,14.4],
  /* Completezza build 20261231a: regioni deboli ulteriori. */
  [18.5,-66.1],[25.8,-80.2],[13.2,-59.6],[9.9,-84.2],[14.6,-90.5],[21.5,-86.9],
  [-17.8,31],[-15.4,28.3],[-12.8,13.2],[0.4,9.4],[4.1,9.7],[7.9,-1.2],[8.6,-13.2],
  [11.6,43.1],[2,45.3],[-4.3,15.3],[-6.8,39.3],[-19,47.5],[-25.9,32.6],[-18.9,47.5],
  [33.3,44.4],[35.2,33.4],[36.2,37.1],[39.9,32.9],[44.4,26.1],[47,28.8],[50.4,30.5],
  [53.9,27.6],[56.8,60.6],[55,82.9],[62,129.7],[43.1,131.9],[48.5,135.1],[52.3,104.3],
  [38.9,68.8],[37.9,58.4],[42.9,74.6],[40.2,44.5],[41.7,44.8],[40.4,49.9],
  [23.8,90.4],[16.9,96.2],[11.6,104.9],[3.1,101.7],[-8.7,115.2],[-5.1,119.4],
  [-2.5,140.7],[-9.4,147.2],[-18.1,178.4],[-13.8,-171.8],[-21.2,-175.2],[1.4,173],
  [-41.3,174.8],[-45.9,170.5],[-42.9,147.3],[-35.3,149.1],[-23.8,133.9],[-12.5,130.8],
  [-20.2,57.5],[-4.6,55.5],[6.9,79.9],[8.1,77.6],[15.5,73.8],[22.7,88.4],[26.2,50.6],
  [29.2,47.9],[23.6,58.4],[15.5,32.5],[32.9,13.2],[36.8,10.2],[33.9,-6.9],[28.1,-15.4],
  [70.2,22.5],[69.7,18.9],[65.6,22.1],[63.4,10.4],[61.2,-45.4],[58.7,-94.2],[55.3,-131.6]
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
  const cap = z<=2 ? 72 : z===3 ? 48 : z===4 ? 36 : z===5 ? 20 : z===6 ? 10 : 4;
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
  [13.75,100.5],[10.8,106.7],[14.6,121],[34.7,135.4],[-36.85,174.8],[-31.95,115.85],[6.9,79.85],
  /* Porti aree deboli build y: Africa, Sud America, Asia, Pacifico, Nord. */
  [14.7,-17.4],[5.3,-4],[-4.05,39.67],[-6.8,39.28],[-25.97,32.57],[-29.87,31.05],
  [24.8,67],[13.1,80.3],[22.5,88.3],[-6.1,106.88],[20.86,106.68],[35.1,129.04],[22.6,120.3],[43.1,131.9],
  [-27.38,153.17],[-33,-71.6],[-2.28,-79.9],[10.4,-75.5],[9,-79.5],[17.98,-76.8],[23.1,-82.4],
  [61.2,-149.9],[21.3,-157.85],[64.15,-21.94],[60.39,5.32],[69.65,18.96],[68.97,33.07],
  /* Completezza build 20261231a: più porti/regioni. */
  [18.47,-66.1],[25.77,-80.18],[29.3,-94.8],[30.4,-81.6],[32.08,-81.1],[39.27,-76.58],
  [43.65,-70.25],[45.5,-73.55],[46.8,-71.2],[44.65,-63.57],[47.56,-52.71],[49.28,-123.12],
  [48.42,-123.37],[53.54,-113.5],[58.3,-134.4],[57.05,-135.33],[19.9,-155.07],[13.44,144.65],
  [-17.8,177.44],[-18.14,178.44],[-21.14,-175.2],[-13.83,-171.75],[-9.48,147.15],[-2.55,140.7],
  [-41.28,174.78],[-45.87,170.5],[-43.6,172.7],[-42.88,147.33],[-35.05,138.5],[-32.05,115.75],
  [-20.16,57.5],[-4.62,55.45],[-12.8,13.23],[0.39,9.45],[4.05,9.68],[7.94,-1.2],[6.35,2.42],
  [8.48,-13.23],[11.59,43.15],[2.03,45.34],[-4.32,15.31],[-18.15,49.4],[-26.2,32.9],
  [33.9,35.5],[36.2,36.16],[41.25,36.33],[44.62,33.53],[46.48,30.72],[43.65,39.72],[42.27,42.7],
  [40.37,49.89],[38.05,46.3],[27.18,56.27],[25.12,55.35],[24.48,54.37],[26.2,50.61],[29.38,47.99],
  [23.61,58.57],[15.63,32.53],[32.9,13.19],[36.8,10.18],[35.7,-5.8],[28.14,-15.42],[14.4,-17.45],
  [23.8,90.4],[16.77,96.17],[11.55,104.92],[3.03,101.39],[-8.74,115.21],[-5.13,119.4],
  [1.29,103.85],[5.98,116.08],[7.07,125.61],[10.32,123.9],[16.05,108.22],[20.86,106.68],
  [22.54,114.06],[24.48,118.08],[29.87,121.55],[34.65,135.43],[35.65,139.77],[43.12,141.35],
  [37.45,126.6],[35.1,129.04],[39.1,117.72],[31.23,121.49],[22.3,114.16],[21.5,39.17]
];
const cargoPrefixes = new Set(["FDX","UPS","GTI","CLX","BOX","ABW","MPH","NCA","CKS","KAL","CAL","EVA","UAE","QTR","THY","SIA","CPA","AHK","DHK","BCS","TAY","LCO","MSR","ICL","AZG","SRR","ABX","ATN","WGN","KFS","PAC","MNB","TUP","VDA","ADB"]);
const militaryPrefixes = new Set(["RCH","REACH","CNV","NAVY","ARMY","USAF","RAF","RRR","ASY","GAF","FAF","IAM","AME","PLF","HUAF","CEF","SVF","NOW","DAF","BAF","NAF","LAGR","QID","HERKY","DUKE","EVAC","PAT","AF1","AF2","VENUS","EXEC","SPAR","BOXER","JAKE","TOPCAT","NATO","MAGMA","CFC","RSD","TTF","SHF","UAF","PSAF"]);
const militaryTypes = new Set(["C17","C130","C30J","A400","K35R","KC35","KC10","K35E","C5M","C5","E3CF","E3TF","E6","P8","P3","EP3","RC35","U2","RQ4","MQ9","F16","F15","F18","F35","F22","EUFI","TOR","RFAL","GRIP","A10","B52","B1","B2","T38","T6","H47","H60","H64","NH90","EH10","A109","AS32","C295","C27J","CN35","AT72","P180"]);
/* Elicotteri: designatori ICAO globali (build 20261231c). Prima la
   lista era corta e mancavano i tipi comuni in Italia/Europa e nel
   mondo (AW139=A139, AW169=A169, AW189=A189, H125=AS50, H130=EC30,
   Bell 429/505, MD902...): foto elicottero ma sagoma/categoria aereo.
   Include Leonardo/Agusta, Airbus/Eurocopter, Bell, Sikorsky, MD,
   Robinson, Mil/Kamov, HAL, Changhe/Harbin, Fuji/Kawasaki e militari. */
const heliTypes = new Set([
 "A109","A119","A129","A139","A149","A169","A189","AW09","AW13","AW16","AW18","EH10","EH10",
 "AS30","AS32","AS50","AS55","AS65","EC20","EC25","EC30","EC35","EC45","EC55","EC75",
 "H120","H125","H130","H135","H140","H145","H155","H160","H175","H215","H225","BK17","BO10",
 "B06","B06T","B212","B214","B222","B230","B407","B412","B427","B429","B430","B505","B525",
 "UH1","UH12","CH47","CH53","H47","H53","H60","H64","H65","H72","NH90","S61","S64","S65","S70","S76","S92","S97",
 "MD50","H500","MD60","EXPL","MD90","R22","R44","R66","EN28","EN48","G2CA","HUCO",
 "MI2","MI4","MI6","MI8","MI14","MI17","MI24","MI26","MI28","MI34","MI38","KA26","KA27","KA28","KA29","KA31","KA32","KA50","KA52","KA60","KA62","KA64","KA65","KA226",
 "ALH","LCH","LUH","Z8","Z9","Z10","Z11","Z15","Z18","Z19","Z20","HC12","WZ10",
 "F280","FH11","BK17","OH1","OH6","OH58","TH06","TH57","TH67","UH72","LUH","V22","BA609","AW60"
]);
/* Categorie aerei (build g): da tipo ICAO, descrizione, operatore e
   categoria emettitore ADS-B (A1 leggeri, A7 rotorcraft, B1 aliante,
   B2 pallone, B4 ultraleggero, B6 UAV). Ordine: militare e forme
   speciali prima, poi uso (cargo/linea/business/privato). */
const businessTypes = new Set(["GLF4","GLF5","GLF6","GL7T","GLEX","GL5T","CL30","CL35","CL60","C25A","C25B","C25C","C510","C525","C550","C56X","C560","C680","C68A","C750","LJ35","LJ40","LJ45","LJ60","LJ70","LJ75","H25B","H25C","HA4T","BE40","PRM1","EA50","E50P","E55P","E545","E550","F2TH","FA50","FA7X","FA8X","F900","HDJT","SF50","PC24","ASTR","GALX","G150","G280","BE9L","B350","PC12","TBM7","TBM8","TBM9"]);
const gliderTypes = new Set(["GLID","ASW","ASG","DG40","DG80","LS4","LS6","LS8","VENT","DISC","NIMB","ARCU","SZD","LAK","ASH","GP15","JS1","JS3"]);
const droneTypes = new Set(["MQ9","RQ4","MQ1","MQ8","TB2","AKIN","HERON","SHAD","SCAN","PUMA","WASP"]);
function isHelicopter(a){
  const type=(a?.t||"").toUpperCase(), desc=(a?.desc||""), emitter=(a?.category||a?.emitter||"").toUpperCase();
  return emitter==="A7" || heliTypes.has(type)
    || /helicopter|rotorcraft|agusta|leonardo aw|airbus helicopter|eurocopter|bell (206|212|214|222|230|407|412|427|429|430|505|525)|sikorsky|robinson r(22|44|66)|md (500|520|600|902)|mil mi|kamov/i.test(desc);
}
/* Militari e forze dell'ordine (build d): evidenze forti (feed
   militari, dbFlags, operatore, callsign noti, registrazione militare
   italiana MMxxxxx). SAMU e soccorso medico civile NON sono militari:
   prima il prefisso SAM li classificava Militari (screenshot Matteo
   SAMU38, EC45 medico francese). SAM+numero resta Special Air Mission. */
const civilMedicalRe = /\bSAMU\d|air ambulance|ambulance|elisoccorso|hems|drf luftrettung|adac luftrettung|rega|soccorso alpino|medical helicopter|hospital helicopter/i;
const militaryOperatorRe = /air force|aeronautica militare|marina militare|esercito|army|navy|marine corps|coast guard|guardia costiera|guardia di finanza|carabinieri|polizia|police|gendarmerie|bundespolizei|guardia civil|border patrol|customs|forze armate|ministero della difesa|defence|defense force/i;
function isCivilMedicalFlight(a){
  return civilMedicalRe.test(`${a?.flight||""} ${a?.ownOp||""} ${a?.desc||""}`)
    && !militaryOperatorRe.test(a?.ownOp||"");
}
function isMilitaryFlight(a, militaryIds=new Set()){
  const flight=(a.flight||"").trim().toUpperCase(), type=(a.t||"").toUpperCase();
  const own=(a.ownOp||""), reg=String(a.r||"").trim().toUpperCase();
  if(militaryIds.has((a.hex||"").toLowerCase()) || (a.dbFlags&1)===1) return true;
  if(isCivilMedicalFlight(a)) return false;
  if(militaryOperatorRe.test(own)) return true;
  if(/^(VOLPE|IAM|POLIZIA|CARABINIERI|GDF|GUARDIA|FINANZA|VIGILI|SAM\d)/.test(flight)) return true;
  if(/^MM\d{4,}$/.test(reg)) return true;
  return militaryPrefixes.has(flight.slice(0,3)) || militaryTypes.has(type);
}
function classifyFlight(a, militaryIds){
  const flight=(a.flight||"").trim().toUpperCase(), prefix=flight.slice(0,3), type=(a.t||"").toUpperCase();
  const desc=(a.desc||""), own=(a.ownOp||""), emitter=(a.category||a.emitter||"").toUpperCase();
  /* Elicottero PRIMA di linea/privato, in tutto il mondo (build c).
     Build d (richiesta Matteo): elicottero militare/forze dell'ordine
     resta militare ma con categoria propria "Elicotteri militari" e
     sagoma elicottero ROSSA; elicottero civile/medico (SAMU) resta
     Elicotteri ciano. */
  if(isHelicopter(a)) return isMilitaryFlight(a, militaryIds) ? "elicotteri_militari" : "elicotteri";
  if(isMilitaryFlight(a, militaryIds)) return "militari";
  if(emitter==="B6" || droneTypes.has(type) || /\b(uav|drone|unmanned)\b/i.test(desc)) return "droni";
  if(emitter==="B1" || emitter==="B2" || gliderTypes.has(type) || /glider|sailplane|balloon/i.test(desc)) return "alianti";
  if(cargoPrefixes.has(prefix) || /cargo|freight|logistics/i.test(own)) return "cargo";
  if(/^[A-Z]{3}\d/.test(flight)) return "linea";
  if(businessTypes.has(type) || /gulfstream|global (express|7500|6000|5000)|challenger|falcon|citation|learjet|phenom|praetor|hawker|vision jet|pc-24|king air|pilatus pc-12|tbm/i.test(desc)
     || /netjets|flexjet|vistajet|charter|air taxi/i.test(own)) return "business";
  if(emitter==="A1" || emitter==="B4" || /cessna 1|cessna 2|piper|beechcraft bonanza|diamond da|cirrus|mooney|robin|tecnam|ultralight|microlight/i.test(desc)
     || /^[A-Z]{1,2}-[A-Z]{3,4}$/.test(flight) || /^N\d/.test(flight)) return "privato";
  return "altri";
}
for(const a of flights.values()) if(isHelicopter(a))
  a.category = (isMilitaryFlight(a) || (a.category==="militari" && !isCivilMedicalFlight(a)))
    ? "elicotteri_militari" : "elicotteri"; /* cache vecchia riclassificata */
const corsProxy = (host, url) => `https://${host}/?${encodeURIComponent(url)}`;
/* Rotte voli verificate dal vivo 2026-12-29 con Origin GitHub Pages:
   adsb.fi/adsb.lol diretti NON inviano header CORS (browser li blocca);
   via corsproxy.link/corsproxy.site rispondono 200 con CORS * (~1 s da
   server, ma 429 frequenti sotto carico: il rate-limit è il collo di
   bottiglia). airplanes.live diretto ora richiede API key (403
   "Missing or invalid API key", verificato 2026-12-29): rimosso.
   OpenSky: CORS solo per la propria origin, inutilizzabile. */
let avioLastAt = 0;
function flightRoutes(radius){
  return [
    {label:"adsb.lol via corsproxy.link", url:(lat,lon)=>corsProxy("corsproxy.link", `https://api.adsb.lol/v2/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)},
    {label:"adsb.lol via corsproxy.site", url:(lat,lon)=>corsProxy("corsproxy.site", `https://api.adsb.lol/v2/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)},
    {label:"adsb.fi via corsproxy.link", url:(lat,lon)=>corsProxy("corsproxy.link", `https://opendata.adsb.fi/api/v3/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)},
    {label:"adsb.fi via corsproxy.site", url:(lat,lon)=>corsProxy("corsproxy.site", `https://opendata.adsb.fi/api/v3/lat/${lat.toFixed(1)}/lon/${lon.toFixed(1)}/dist/${radius}`)},
    /* AvioADSB (build y): diretto con CORS *, verificato dal vivo
       2026-12-29 (Roma raggio 50 nm: 200, 13 aerei). Anonimo: raggio
       max 100 nm, 1 richiesta/10 s, 100/giorno per rete: usato solo
       come terza fonte sul centro prioritario da vicino, con throttle,
       mai nella rotazione generale. */
    {label:"AvioADSB", quota:true, url:(lat,lon)=>`https://avioadsb.org/v1/point/${lat.toFixed(2)}/${lon.toFixed(2)}/${Math.min(radius,100)}`}
  ];
}
function countInArea(respectFilters=true){
  /* Contatore = mezzi nelle categorie attive dentro i confini ESATTI
     della vista: coerente con ciò che si vede, niente salti da pad. */
  const vb = map.getBounds();
  let n = 0;
  const src = mode==="voli" ? flights.values() : mode==="navi" ? ships.values() : satellites.values();
  const act = mode==="voli" ? activeFlights : mode==="navi" ? activeShips : activeSats;
  for(const x of src)
    if(inView(x.lat,x.lon,vb) && (!respectFilters || act.has(x.category))
       && !(respectFilters && mode==="voli" && visibleFlightsOnly && !visibleFlightMetrics(x))) n++;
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
  /* Build h: posizione GPS sempre tra i primi centri interrogati,
     anche a vista larga/mondo (prima solo da zoom 6 e se in vista):
     l'aereo sopra la testa deve arrivare col primo giro. */
  if(userLatLng && !centers.some(q=>near(q,userLatLng)))
    centers.splice(1, 0, [userLatLng[0], userLatLng[1]]);
  const southFr=clamp(b.getSouth(),-80,80), northFr=clamp(b.getNorth(),-80,80), westFr=clamp(b.getWest(),-180,180), eastFr=clamp(b.getEast(),-180,180);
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
        track:a.track, gs:a.gs, alt_baro:a.alt_baro, desc:a.desc, ownOp:a.ownOp, emitter:a.category,
        category:classifyFlight(a,militaryIds), source:label, seenAt:Date.now(), _h:stableHash(a.hex)};
      /* Dedupe multi-fonte: vince la posizione più fresca (seen_pos). */
      const prev = found.get(a.hex.toLowerCase());
      if(prev && (prev.seenPos ?? 99) < (a.seen_pos ?? 99) && Date.now()-prev.seenAt < 20000) continue;
      item.seenPos = a.seen_pos;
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
  /* Centro prioritario: UNIONE multi-fonte (build y). Prima vinceva la
     prima rotta e basta; misurato dal vivo 2026-12-29 l'unione
     adsb.lol+adsb.fi aggiunge aerei reali (New York 690 unione vs 670
     migliore singola, Roma 148 vs 145, Sydney 108 vs 103, Hawaii 66
     vs 65). Le due reti viaggiano su proxy diversi in parallelo; se una
     cade, fallback sull'altro proxy; AvioADSB terza fonte da vicino. */
  const fetchPriority = async ([lat,lon]) => {
    const hit = cachedData(lat,lon);
    /* Cache a schermo subito, ma NON sostituisce la rete: prima un hit
       (anche vecchio/vuoto) saltava del tutto le richieste fresche. */
    if(hit){ loadedKeys.add(lat.toFixed(1)+","+lon.toFixed(1)); merge(hit.data, hit.label); }
    const proxyRoutes = routes.filter(r=>!r.quota);
    /* Ordine adattivo per salute fonte: chi è in cooldown 429 o ha
       appena fallito va in fondo. Prima le primarie erano fisse
       (lol/link + fi/site) e il cooldown veniva ignorato sul centro
       prioritario: con adsb.lol in 429 (frequente al mattino) si
       sprecava sempre una delle due corsie. Ora primarie = miglior
       proxy di ciascun provider (lol + fi), fallback = gli altri. */
    const health = r => {
      const d = diag.sources.get(r.label), cd = sourceCooldown.get(r.label)?.until||0;
      return (cd > Date.now() ? 1e15 + cd : 0) + (d?.lastOkAt ? 0 : 1e12) - (d?.lastOkAt||0);
    };
    const byProvider = p => proxyRoutes.filter(r=>r.label.startsWith(p)).sort((a,b)=>health(a)-health(b));
    const lol = byProvider("adsb.lol"), fi = byProvider("adsb.fi");
    const primary = [lol[0], fi[0]].filter(Boolean);
    const fallback = [lol[1], fi[1]].filter(Boolean);
    let got = 0;
    const tryRoute = async route => {
      const t0 = Date.now();
      const data = await fetchJson(route.url(lat,lon), 5000, signal, 180000);
      sourceOk(route.label, {ms:Date.now()-t0, count:(data.ac||data.aircraft||[]).length}); got++; ok++;
      loadedKeys.add(lat.toFixed(1)+","+lon.toFixed(1));
      merge(data, route.label); /* render appena QUESTA fonte risponde */
    };
    const guarded = route => tryRoute(route).catch(e=>{
      if(signal.aborted) throw e; errors++; sourceFailed(route.label, e);
    });
    /* Unione senza blocco (build z): le primarie partono insieme; appena
       una risponde si prosegue dopo una breve grazia per la seconda,
       che continua in background e si fonde quando arriva. Prima si
       aspettava allSettled + fallback IN SERIE: con una rotta lenta e
       l'altra in 429 il centro prioritario bloccava tutto fino a ~14 s
       e i centri restanti partivano tardi (screenshot 2026-12-30 07:49,
       contatore 0 sull'Italia). I fallback partono in parallelo tra loro
       solo se le primarie non hanno dato due fonti. */
    const primaryJobs = primary.map(guarded);
    const firstOk = Promise.race(primaryJobs.map(p=>p.then(()=>got>0)));
    await Promise.race([
      Promise.allSettled(primaryJobs),
      firstOk.then(async okFirst=>{ if(okFirst) await sleep(1200); })
    ]);
    if(signal.aborted) throw new Error("abort");
    if(got < 2){
      const fbJobs = fallback.map(guarded);
      await Promise.race([
        Promise.allSettled(fbJobs),
        Promise.race(fbJobs.map(p=>p.then(()=>got>0))).then(async any=>{ if(any) await sleep(800); })
      ]);
      if(signal.aborted) throw new Error("abort");
    }
    /* AvioADSB: solo da vicino (raggio anonimo max 100 nm), throttle
       12 s, in parallelo senza bloccare: aggiunge chi manca alle altre. */
    const avio = routes.find(r=>r.quota);
    if(avio && z>=5 && Date.now()-avioLastAt > 12000 && sourceReady(avio.label)){
      avioLastAt = Date.now();
      fetchJson(avio.url(lat,lon), 7000, null, 60000).then(data=>{
        sourceOk(avio.label); merge(data, avio.label);
      }).catch(e=>sourceFailed(avio.label, e));
    }
    if(!got) errors++;
  };
  /* Build h: query ravvicinata dedicata (raggio 50 nm) attorno alla
     posizione GPS, in parallelo al centro prioritario: bassa quota e
     mezzi vicini non si perdono nelle risposte enormi da 250 nm o
     nel cap Flightradar24. Cache 60 s per non martellare le fonti. */
  const nearJob = (async ()=>{
    if(!userLatLng) return;
    const nearRoutes = flightRoutes(50).filter(r=>!r.quota);
    await Promise.allSettled(nearRoutes.slice(0,2).map(async route=>{
      try{
        const data = await fetchJson(route.url(userLatLng[0],userLatLng[1]), 6000, signal, 60000);
        sourceOk(route.label); merge(data, route.label);
      }catch(e){ if(!signal.aborted) sourceFailed(route.label, e); }
    }));
  })();
  await Promise.allSettled([fetchPriority(priority), nearJob]);
  if(signal.aborted) throw new Error("abort");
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
              if(militaryIds.has(a.hex.toLowerCase()))
                a.category = isHelicopter(a) ? "elicotteri_militari" : "militari";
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
    if(networkOk >= 18) return;
    const pool = routes.filter(r=>!r.quota);
    const ordered = pool.map((_,k)=>pool[(idx+k)%pool.length]);
    for(const route of ordered){
      if(!sourceReady(route.label)) continue;
      if(networkOk >= 18) return;
      try{
        const data = await fetchJson(route.url(lat,lon), 7000, signal, 180000);
        sourceOk(route.label); ok++; networkOk++;
        loadedKeys.add(lat.toFixed(1)+","+lon.toFixed(1));
        merge(data, route.label);
        return;
      }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed(route.label, e); }
    }
  });
  await inBatches(jobs, 4, signal);
  /* Dati recenti noti restano visibili se una query salta un giro. */
  const cutoff = Date.now() - 20*60*1000;
  for(const [id,a] of flights) if(a.seenAt > cutoff && !found.has(id)) found.set(id, a);
  if(found.size || ok) flights = found;
  persistFlights();
  const missing = centers.filter(([lat,lon])=>!loadedKeys.has(lat.toFixed(1)+","+lon.toFixed(1)));
  coverageTotal = centers.length; coverageLoaded = centers.length - missing.length;
  startCoverageQueue(missing, radius, militaryIds);

  /* Flightradar24 feed pubblico non ufficiale (build 20261231b),
     verificato dal vivo 2026-12-31: diretto CORS solo proprio dominio,
     via corsproxy 200 CORS *, full_count ~13.500 nel mondo, risposta
     cappata 1.500 per bounds. Aggiunge MLAT/FLARM/satellitare/FAA che
     adsb.lol/fi non vedono. Vista suddivisa in max 6 tasselli, cache
     45 s, background: mai bloccante, dedupe hex con posizione fresca. */
  if(sourceReady("flightradar24")){
    const frTiles=[]; const rows=z<=3?2:1, cols=z<=2?3:z<=4?2:1;
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++)
      frTiles.push([northFr-(northFr-southFr)*j/rows, southFr+(northFr-southFr)*(rows-j-1)/rows,
                    westFr+(eastFr-westFr)*i/cols, westFr+(eastFr-westFr)*(i+1)/cols]);
    (async()=>{
      let frOk=0;
      await inBatches(frTiles.map(([n,so,w,e])=>async()=>{
        const base=`https://data-cloud.flightradar24.com/zones/fcgi/feed.js?bounds=${n.toFixed(2)},${so.toFixed(2)},${w.toFixed(2)},${e.toFixed(2)}&faa=1&satellite=1&mlat=1&flarm=1&adsb=1&gnd=1&air=1&vehicles=1&estimated=1&maxage=14400&gliders=1`;
        for(const host of ["corsproxy.link","corsproxy.site"]){
          try{
            const data=await fetchJson(corsProxy(host,base),12000,null,45000);
            frOk++;
            for(const [id,v] of Object.entries(data)){
              if(!Array.isArray(v)||v.length<10||typeof v[1]!=="number"||typeof v[2]!=="number") continue;
              const hex=String(v[0]||id).toLowerCase(); if(!hex) continue;
              const a={hex,flight:v[16]||v[13]||"",r:v[9]||"",t:v[8]||"",lat:v[1],lon:v[2],track:v[3],
                gs:typeof v[5]==="number"?v[5]:undefined,alt_baro:typeof v[4]==="number"?(v[4]<=0?"ground":v[4]):undefined,
                desc:"",ownOp:"",category:undefined};
              const prev=flights.get(hex);
              if(prev && Date.now()-prev.seenAt<15000 && !String(prev.source||"").includes("Flightradar24")) continue;
              if(prev?.category==="elicotteri_militari" && isHelicopter(a) && !isCivilMedicalFlight(a)) a.dbFlags=1; /* FR24 senza operatore: conserva evidenza militare nota */
              flights.set(hex,{hex:a.hex,flight:a.flight,r:a.r,t:a.t,lat:a.lat,lon:a.lon,track:a.track,gs:a.gs,
                alt_baro:a.alt_baro,desc:"",ownOp:"",emitter:undefined,category:classifyFlight(a,militaryIds),
                source:"Flightradar24",seenAt:Date.now(),_h:stableHash(hex)});
            }
            renderMarkers(); break;
          }catch(err){ sourceFailed("flightradar24",err); }
        }
      }),3,null);
      if(frOk) sourceOk("flightradar24",{count:flights.size});
    })();
  }
  return {ok, errors, count:found.size, coverage:{loaded:coverageLoaded,total:coverageTotal}};
}
let coverageTotal = 0, coverageLoaded = 0, coverageTimer = null, coverageGen = 0;
function startCoverageQueue(missing, radius, militaryIds){
  clearTimeout(coverageTimer);
  const gen = ++coverageGen;
  if(!missing.length || mode!=="voli") return;
  const routes = flightRoutes(radius).filter(r=>!r.quota);
  let idx = 0;
  const step = async () => {
    if(gen !== coverageGen || mode!=="voli" || document.hidden) return;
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
            track:a.track, gs:a.gs, alt_baro:a.alt_baro, desc:a.desc, ownOp:a.ownOp, emitter:a.category,
            category:classifyFlight(a,militaryIds), source:route.label, seenAt:Date.now(), _h:stableHash(a.hex)});
        }
        coverageLoaded++;
        renderMarkers(); persistFlights();
        setStatus(`Caricamento copertura mondiale ${coverageLoaded}/${coverageTotal}…`);
        break;
      }catch(e){ sourceFailed(route.label, e); }
    }
    if(gen === coverageGen && idx < missing.length) coverageTimer = setTimeout(step, 2500);
    else if(gen === coverageGen) setStatus(`Aggiornato · ${countInArea()} aerei in area · copertura completa`);
  };
  coverageTimer = setTimeout(step, 2500);
}
/* Categorie navi (build g) dai codici tipo AIS: 30 pesca, 31/32 traino,
   33 draga, 34 immersioni, 35 militare, 36 vela, 37 diporto, 40 alta
   velocità, 50 pilota, 51 soccorso, 52 rimorchiatore, 53 tender porto,
   54 antinquinamento, 55 forze ordine, 58 medica, 59 speciale,
   60-69 passeggeri, 70-79 cargo, 80-89 cisterna. Testo vesselType
   come riserva quando il codice manca. */
function shipCategory(type, vesselType){
  const t=Number(type), vt=(vesselType||"").toLowerCase();
  if(t===35 || /military|naval|warship/.test(vt)) return "militari";
  if(t>=60&&t<=69 || t===40 || /passenger|ferry|cruise|high speed/.test(vt)) return "passeggeri";
  if(t>=80&&t<=89 || /tanker/.test(vt)) return "petroliere";
  if(t>=70&&t<=79 || /cargo|container|bulk|general cargo/.test(vt)) return "cargo";
  if(t===31||t===32||t===52 || /tug|towing/.test(vt)) return "rimorchiatori";
  if(t===30 || /fishing/.test(vt)) return "pesca";
  if(t===36||t===37 || /pleasure|sailing|yacht/.test(vt)) return "diporto";
  if([33,34,50,51,53,54,55,58,59].includes(t) || /pilot|search and rescue|dredg|port tender|law enforcement|medical|anti-pollution|diving/.test(vt)) return "servizi";
  return "altre";
}
function addShip(found,s){
  if(!s.mmsi||typeof s.lat!=="number"||typeof s.lon!=="number") return;
  const old=found.get(String(s.mmsi));
  found.set(String(s.mmsi), {...old,...s, category:shipCategory(s.type, s.vesselType), seenAt:Date.now()});
}
/* Backoff per fonte: su 429 la fonte riposa (raddoppia fino a 10 min)
   e le altre coprono; niente martellamento che prolunga il rate-limit. */
const sourceCooldown = new Map();
function sourceReady(name){ return Date.now() >= (sourceCooldown.get(name)?.until || 0); }
function sourceFailed(name, err){
  const d = diag.sources.get(name) || {ok:0, err:0};
  d.err++; d.lastErrAt = Date.now();
  d.lastErr = err?.status ? "HTTP "+err.status : (err?.name==="AbortError" ? "timeout" : String(err?.message||err).slice(0,60));
  diag.sources.set(name, d); renderDiagnostics();
  if(err && err.status === 429){
    /* Primo 429: 45 s (prima 120 s al primo colpo: una mattina di
       rate-limit lasciava le fonti mute troppo a lungo). Raddoppia
       solo se il 429 si ripete, tetto 5 min. */
    const prev = sourceCooldown.get(name)?.wait;
    const wait = prev ? Math.min(prev*2, 300000) : 45000;
    sourceCooldown.set(name, {until: Date.now()+wait, wait});
  }
}
function sourceOk(name, info={}){
  sourceCooldown.delete(name);
  const d = diag.sources.get(name) || {ok:0, err:0};
  d.ok++; d.lastOkAt = Date.now(); d.ms = info.ms; d.count = info.count;
  diag.sources.set(name, d); diag.lastOkAt = Date.now(); renderDiagnostics();
}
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
  for(const p of inside){ if(chosen.length>=14) break;
    if(chosen.every(q=>map.distance(q,p)>minSep)) chosen.push(p); }
  for(const p of inside){ if(chosen.length>=14) break; if(!chosen.includes(p)) chosen.push(p); }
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
  /* Fonti navi IN PARALLELO con render per risposta (build z): prima
     Open Waters (fino a 10 box in batch, 9 s l'uno) doveva finire
     tutto prima del primo disegno, poi partiva facha: con una fonte
     lenta le navi restavano invisibili decine di secondi. */
  const shipSources = [];
  if(sourceReady("openwaters")) shipSources.push((async ()=>{
    const jobs = boxes.map(box => async () => {
      try{
        const data=await fetchJson(`https://ais.openwaters.io/v1/vessels?bbox=${box.map(v=>v.toFixed(2)).join(",")}&kind=vessel&max_age=2h`,7000,signal,180000);
        ok++; sourceOk("openwaters");
        for(const f of data.features||[]){
          const p=f.properties||{}, coords=f.geometry?.coordinates||[];
          addShip(found,{mmsi:p.mmsi||f.id,name:p.name,type:p.type,lat:coords[1],lon:coords[0],
            sog:p.sog,cog:p.cog,heading:p.heading,destination:p.destination,eta:p.eta,source:"Open Waters AIS",positionAt:p.position_at});
        }
        for(const [id,x] of found) ships.set(id,x);
        renderMarkers(); /* ogni box a schermo appena arriva */
      }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("openwaters", e); }
    });
    await inBatches(jobs, 3, signal);
  })());
  /* facha.dev (raggio 30 km, CORS verificato) sui porti visibili:
     gira sempre a zoom largo come copertura parallela, così se Open
     Waters è in rate-limit le navi compaiono lo stesso. Cache 2 min. */
  if(sourceReady("facha")) shipSources.push((async ()=>{
    const fachaPorts = (z>=6 ? [[c.lat,c.lng]] : chosen.slice(0,8));
    const jobs = fachaPorts.map(([lat,lon]) => async () => {
      try{
        const data=await fetchJson(`https://api.facha.dev/v1/ship/radius/${lat.toFixed(2)}/${lon.toFixed(2)}/30`,6000,signal,120000);
        ok++; sourceOk("facha");
        for(const s of Array.isArray(data)?data:[]){
          addShip(found,{mmsi:s.mmsi,name:s.name,type:s.type,vesselType:s.vesselType,lat:s.latitude,lon:s.longitude,
            sog:s.speedOverGround,cog:s.courseOverGround,heading:s.heading,destination:s.destination,
            imo:s.imoNumber,callSign:s.callSign,eta:s.eta,source:"facha.dev AIS",positionAt:s.timestamp});
        }
        for(const [id,x] of found) ships.set(id,x);
        renderMarkers();
      }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("facha", e); }
    });
    if(jobs.length) await inBatches(jobs, 3, signal);
  })());
  if(z>=3 && b.intersects(L.latLngBounds([54,10],[66,31])) && sourceReady("digitraffic")) shipSources.push((async ()=>{
    try{
      const [loc,meta]=await Promise.all([
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/locations",11000,signal,120000),
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/vessels",11000,signal,600000)
      ]);
      const byMmsi=new Map((meta||[]).map(v=>[String(v.mmsi),v])); ok++; sourceOk("digitraffic");
      for(const f of loc.features||[]){
        const p=f.properties||{}, m=byMmsi.get(String(p.mmsi))||{}, coords=f.geometry?.coordinates||[];
        addShip(found,{mmsi:p.mmsi,name:m.name,type:m.shipType,lat:coords[1],lon:coords[0],sog:p.sog,cog:p.cog,
          heading:p.heading,destination:m.destination,eta:m.eta,imo:m.imo,callSign:m.callSign,source:"Digitraffic AIS"});
      }
      for(const [id,x] of found) ships.set(id,x);
      renderMarkers();
    }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("digitraffic", e); }
  })());
  /* Kystverket (Norvegia, build y): AIS ufficiale gratuito, CORS *,
     verificato dal vivo 2026-12-29: 200, ~3.100 navi, 2,6 MB.
     Solo quando la Norvegia è in vista e da zoom 4, cache 5 min:
     il peso non deve gravare sulle altre viste. Geometria LineString
     (scia breve): posizione = ultimo punto. */
  if(z>=3 && b.intersects(L.latLngBounds([57,3],[72,33])) && sourceReady("kystverket")) shipSources.push((async ()=>{
    try{
      const data=await fetchJson("https://kystdatahuset.kystverket.no/ws/api/ais/realtime/geojson",15000,signal,300000);
      ok++; sourceOk("kystverket");
      for(const f of data.features||[]){
        const p=f.properties||{}, coords=f.geometry?.coordinates||[];
        const last=Array.isArray(coords[0]) ? coords[coords.length-1] : coords;
        if(!last) continue;
        addShip(found,{mmsi:p.mmsi,name:p.ship_name,type:p.ship_type,lat:last[1],lon:last[0],
          sog:p.speed,cog:p.cog>=360?undefined:p.cog,heading:p.true_heading>=511?undefined:p.true_heading,
          destination:p.destination,imo:p.imo||undefined,callSign:p.callsign,source:"Kystverket AIS",positionAt:p.date_time_utc});
      }
      for(const [id,x] of found) ships.set(id,x);
      renderMarkers();
    }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("kystverket", e); }
  })());

  /* EuRIS (build 20261231b): vie navigabili interne europee, verificato
     2026-12-31 via proxy 200 CORS * (diretto niente CORS), Rotterdam
     count 2.279, pagina max 100. Dati anonimizzati: niente MMSI/nome,
     id sintetico stabile per trackId. Solo Europa in vista, max 5 pagine. */
  if(b.intersects(L.latLngBounds([42,-5],[60,32])) && sourceReady("euris")) shipSources.push((async()=>{
    const base=`https://www.eurisportal.eu/api/v3/tracks/bounding-box?minLon=${west.toFixed(2)}&minLat=${south.toFixed(2)}&maxLon=${east.toFixed(2)}&maxLat=${north.toFixed(2)}&pageSize=100`;
    for(let page=0;page<5;page++){
      try{
        const data=await fetchJson(corsProxy(page%2?"corsproxy.site":"corsproxy.link",`${base}&skip=${page*100}`),12000,signal,180000);
        ok++; sourceOk("euris");
        for(const t of data.items||[]){
          if(typeof t.lat!=="number"||typeof t.lon!=="number") continue;
          addShip(found,{mmsi:"euris-"+(t.trackId||t.name),name:"Imbarcazione fluviale (EuRIS)",type:undefined,
            lat:t.lat,lon:t.lon,sog:t.speedGround,cog:t.courseGround,heading:t.courseGround,
            source:"EuRIS vie navigabili",positionAt:t.positionMeasuredAt});
        }
        for(const [id,x] of found) ships.set(id,x);
        renderMarkers();
        if(!data.items?.length || (page+1)*100>=(data.count||0)) break;
      }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("euris",e); break; }
    }
  })());
  /* Hormuz Monitor (build 20261231b): Golfo Persico/Oman, verificato
     2026-12-31 via proxy 200 CORS *, 2.670 navi, aggiornamento ~30 min,
     CC BY 4.0. Payload ~0,9 MB: solo se Golfo in vista, cache 30 min. */
  if(b.intersects(L.latLngBounds([22,48],[30,60])) && sourceReady("hormuz")) shipSources.push((async()=>{
    try{
      const data=await fetchJson(corsProxy("corsproxy.link","https://hormuz.data-tracking.net/api/ships"),20000,signal,1800000);
      ok++; sourceOk("hormuz");
      for(const v of Array.isArray(data)?data:[]){
        const lat=v.latitude??v.lat, lon=v.longitude??v.lon;
        if(typeof lat!=="number"||typeof lon!=="number") continue;
        addShip(found,{mmsi:v.mmsi||v.ais_mmsi,name:v.name,vesselType:v.ship_category||v.category,
          lat,lon,sog:v.speed??v.sog,cog:v.course??v.cog,heading:v.heading,
          destination:v.destination,source:"Hormuz Ship Monitor",positionAt:v.timestamp||v.updated_at});
      }
      for(const [id,x] of found) ships.set(id,x);
      renderMarkers();
    }catch(e){ if(signal.aborted) throw e; errors++; sourceFailed("hormuz",e); }
  })());
  await Promise.allSettled(shipSources);
  if(signal.aborted) throw new Error("abort");
  /* Dati recenti noti restano visibili se una fonte salta un giro. */
  const cutoff = Date.now() - 45*60*1000;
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
  const z=map.getZoom(), table=[8,8,8,9,10,11,13,15,17,19,19,21];
  const lo=Math.max(0,Math.min(table.length-1,Math.floor(z))), hi=Math.min(table.length-1,lo+1);
  const base=table[lo]+(table[hi]-table[lo])*(z-lo); /* continuo: niente salto misura a fine pinch */
  return Math.max(6, Math.round(base*settings.shapeScale*2)/2);
}
let capFactor = 1, drawEmaMs = 0; /* cap adattivo alle prestazioni reali */
function drawCap(){
  /* Cap sagome per zoom: diradamento a vista larga, copertura ovunque
     grazie al campione distribuito; più mezzi man mano che zoomi.
     capFactor si riduce da solo se il disegno supera ~26 ms (telefono
     lento / meteo attivo) e risale quando torna fluido. */
  const z=map.getZoom(), phone=window.innerWidth<760;
  const caps = phone ? [950,950,1200,1500,1900,2600,3600] : [1900,1900,2400,3000,3800,5200,7500];
  return Math.round(caps[clamp(z-2,0,6)] * capFactor);
}
function drawFlightShape(ctx, cat, type, s, color){
  const u = s/2, detail = s >= 12; /* sotto i 12 px solo sagoma: leggibile e veloce */
  ctx.fillStyle = color; ctx.strokeStyle = "rgba(2,8,18,.85)"; ctx.lineWidth = 1.1;
  ctx.beginPath();
  if(cat === "elicotteri" || cat === "elicotteri_militari" || heliTypes.has((type||"").toUpperCase())){ /* elicottero; militari in rosso da categoria */
    ctx.ellipse(0,-u*.15,u*.34,u*.55,0,0,7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,u*.3); ctx.lineTo(u*.12,u); ctx.lineTo(-u*.12,u); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-u,-u*.2); ctx.lineTo(u,-u*.2); ctx.moveTo(0,-u); ctx.lineTo(0,u*.55); ctx.stroke();
  } else if(cat === "militari"){ /* caccia a delta */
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
  } else if(false){ /* elicottero: gestito in testa */
    ctx.ellipse(0,-u*.15,u*.34,u*.55,0,0,7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,u*.3); ctx.lineTo(u*.12,u); ctx.lineTo(-u*.12,u); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-u,-u*.2); ctx.lineTo(u,-u*.2); ctx.moveTo(0,-u); ctx.lineTo(0,u*.55); ctx.stroke();
  } else if(cat === "droni"){ /* quadricottero: X con 4 rotori */
    ctx.strokeStyle = color; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-u*.7,-u*.7); ctx.lineTo(u*.7,u*.7); ctx.moveTo(u*.7,-u*.7); ctx.lineTo(-u*.7,u*.7); ctx.stroke();
    for(const [x,y] of [[-.7,-.7],[.7,-.7],[-.7,.7],[.7,.7]]){ ctx.beginPath(); ctx.arc(u*x,u*y,u*.3,0,7); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0,0,u*.22,0,7); ctx.fillStyle="#fff"; ctx.fill();
  } else if(cat === "alianti"){ /* aliante: ala lunghissima e dritta */
    ctx.moveTo(0,-u*.9); ctx.quadraticCurveTo(u*.14,-u*.5,u*.13,u*.55);
    ctx.lineTo(u*.42,u*.92); ctx.lineTo(u*.42,u); ctx.lineTo(0,u*.82);
    ctx.lineTo(-u*.42,u); ctx.lineTo(-u*.42,u*.92); ctx.lineTo(-u*.13,u*.55);
    ctx.quadraticCurveTo(-u*.14,-u*.5,0,-u*.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.rect(-u,-u*.32,u*2,u*.16); ctx.fill(); ctx.stroke();
  } else if(cat === "business"){ /* jet privato: fusoliera corta, motori in coda */
    ctx.moveTo(0,-u); ctx.quadraticCurveTo(u*.3,-u*.6,u*.27,-u*.05);
    ctx.lineTo(u*.95,u*.5); ctx.lineTo(u*.95,u*.72); ctx.lineTo(u*.27,u*.4);
    ctx.lineTo(u*.3,u*.85); ctx.lineTo(u*.62,u); ctx.lineTo(0,u*.86);
    ctx.lineTo(-u*.62,u); ctx.lineTo(-u*.3,u*.85); ctx.lineTo(-u*.27,u*.4);
    ctx.lineTo(-u*.95,u*.72); ctx.lineTo(-u*.95,u*.5); ctx.lineTo(-u*.27,-u*.05);
    ctx.quadraticCurveTo(-u*.3,-u*.6,0,-u); ctx.closePath(); ctx.fill(); ctx.stroke();
    if(detail){ ctx.fillStyle = "rgba(2,8,18,.85)";
    for(const x of [-.42,.42]){ ctx.beginPath(); ctx.ellipse(u*x,u*.62,u*.13,u*.24,0,0,7); ctx.fill(); } }
  } else if(cat === "privato" || cat === "altri"){ /* piccolo aereo a elica */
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
  } else if(cat === "rimorchiatori"){ /* rimorchiatore: scafo corto e tozzo */
    hull(.52, .82);
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(-u*.3,-u*.35,u*.6,u*.55);
    ctx.fillStyle = "rgba(2,8,18,.8)"; ctx.fillRect(-u*.16,u*.35,u*.32,u*.3);
  } else if(cat === "pesca"){ /* peschereccio: scafo con albero e reti */
    hull(.4, .95);
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(-u*.22,u*.25,u*.44,u*.45);
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0,-u*.7); ctx.lineTo(0,u*.3);
    ctx.moveTo(0,-u*.55); ctx.lineTo(-u*.55,u*.15); ctx.moveTo(0,-u*.55); ctx.lineTo(u*.55,u*.15); ctx.stroke();
  } else if(cat === "diporto"){ /* yacht: scafo affilato, ponte bianco */
    hull(.3, 1.12);
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.95)";
    ctx.beginPath(); ctx.moveTo(0,-u*.75); ctx.lineTo(u*.2,-u*.1); ctx.lineTo(u*.2,u*.6);
    ctx.lineTo(-u*.2,u*.6); ctx.lineTo(-u*.2,-u*.1); ctx.closePath(); ctx.fill();
  } else if(cat === "servizi"){ /* servizio/porto: scafo con cabina alta */
    hull(.42, .92);
    if(!detail) return;
    ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(-u*.26,-u*.45,u*.52,u*.7);
    ctx.fillStyle = "rgba(2,8,18,.8)"; ctx.fillRect(-u*.26,-u*.45,u*.52,u*.16);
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
function distributedSample(items, cap, sampleBounds){
  if(items.length <= cap) return items;
  /* Build h (aereo sopra la testa non trovato, Roma 2026-12-31): a
     vista larga il campione per hash poteva scartare proprio il mezzo
     vicino/basso che l'utente sta guardando. Priorita assoluta nel
     disegno: aerei entro 80 km dalla posizione GPS (o centro mappa)
     e a bassa quota (<=3.000 m), poi i piu vicini in assoluto, fino
     a meta cap; il resto resta campione distribuito geografico. */
  const ref = userLatLng ? {lat:userLatLng[0], lon:userLatLng[1]}
    : {lat:map.getCenter().lat, lon:map.getCenter().lng};
  const scored = items.map(it=>{
    const km = haversineKm(ref.lat, ref.lon, it.lat, it.lon);
    const altM = Number.isFinite(it.alt_baro) ? it.alt_baro*0.3048 : 99999;
    const lowNear = km <= 80 && altM <= 3000;
    return {it, km, score:(lowNear?0:1e9) + km*10 + Math.min(altM,12000)/100};
  }).sort((a,b)=>a.score-b.score);
  const priorityItems = scored.slice(0, Math.floor(cap/2)).map(x=>x.it);
  const prioritySet = new Set(priorityItems);
  const restCap = cap - priorityItems.length;
  items = items.filter(it=>!prioritySet.has(it));
  if(items.length <= restCap) return [...priorityItems, ...items];
  cap = restCap;
  /* Ordine stabile per hash id: campione uguale a ogni ridisegno
     (niente sfarfallio) e non sbilanciato sugli hub caricati per primi. */
  for(const it of items) if(it._h===undefined) it._h = stableHash(String(it.hex||it.mmsi));
  items = [...items].sort((a,b)=>a._h-b._h);
  const b = sampleBounds || map.getBounds();
  /* Celle GEOGRAFICHE fisse (gradi, potenza di 2): spostando la mappa
     un mezzo resta nella stessa cella e il campione non si rimescola
     (prima celle schermo: veicoli che apparivano/sparivano in pan). */
  const span = Math.max(0.05, b.getEast()-b.getWest());
  const cell = Math.pow(2, Math.round(Math.log2(span/64)));
  const cells = new Map();
  for(const it of items){
    const key = Math.floor(it.lat/cell)+":"+Math.floor(it.lon/cell);
    if(!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  const lists = [...cells.entries()].sort((a,b)=>stableHash(a[0])-stableHash(b[0])).map(e=>e[1]), out = [];
  let round = 0;
  while(out.length < cap){
    let added = false;
    for(const list of lists){
      if(list[round]){ out.push(list[round]); added = true; if(out.length >= cap) break; }
    }
    if(!added) break;
    round++;
  }
  return [...priorityItems, ...out];
}
let renderQueued = false, lastDrawAt = 0, renderTimer = null;
let gesturing = false, zooming = false; /* gesturing: contatore stabile; zooming: veicoli nascosti fino a fine zoom (build g) */
let gestureShapeSize = null, gestureCap = null; /* build f: forme costanti durante il pinch */
/* Sprite precalcolati per tipo/colore/dimensione/prua quantizzata (10°):
   disegnare un aereo = 1 drawImage invece di ~20 operazioni path/fill/
   stroke con save/translate/rotate. Generati pigri e riusati; la cache
   si svuota oltre 900 sprite (cambio zoom/misure). */
const spriteCache = new Map();
function vehicleSprite(kind, cat, type, s, headingDeg, famous=false){
  if(diag.draw.spriteOff) return null;
  try{
    if(kind==="sat") s = Math.max(s, 14);
    const bucket = ((Math.round(headingDeg/10) % 36) + 36) % 36;
    const variant = kind==="flight"
      ? (cat==="altri" ? (heliTypes.has((type||"").toUpperCase()) ? "heli" : "prop") : cat)
      : cat;
    const key = kind+"|"+variant+(famous?"-famous":"")+"|"+s+"|"+bucket;
    let sp = spriteCache.get(key);
    if(sp) return sp;
    /* Cache sprite contenuta: centinaia di canvas/context su iOS possono
       esaurire memoria/context e far fallire il disegno in silenzio. */
    if(spriteCache.size > 360){ /* sfratto parziale: mai svuotare tutto (rigenerazione = sfarfallio) */
      let n = 120; for(const k of spriteCache.keys()){ spriteCache.delete(k); if(--n<=0) break; } }
    const dim = s + 6, canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.max(1, Math.round(dim * DPR));
    const c = canvas.getContext("2d");
    if(!c) throw new Error("contesto sprite non disponibile");
    c.scale(DPR, DPR); c.translate(dim/2, dim/2); c.rotate(bucket*10*Math.PI/180);
    if(kind==="flight") drawFlightShape(c, cat, type, s, famous ? FAMOUS_COLOR : flightCats[cat].color);
    else if(kind==="sat") drawSatShape(c, cat, Math.max(s,13), satCats[cat].color);
    else drawShipShape(c, cat, s, famous ? FAMOUS_COLOR : shipCats[cat].color);
    sp = {canvas, dim};
    spriteCache.set(key, sp);
    return sp;
  }catch(e){
    /* Sprite fallito (memoria/context iOS): da ora sagome dirette. */
    diag.draw.spriteOff = true; diag.draw.fallbacks++;
    diag.draw.error = "sprite: "+String(e?.message||e).slice(0,80);
    spriteCache.clear();
    return null;
  }
}
/* Fallback senza sprite: sagoma vettoriale disegnata direttamente sul
   canvas principale (o semplice triangolo se anche quella fallisce). */
function drawShapeDirect(ctx, kind, it, s, x, y, headingDeg, famous=false){
  ctx.save(); ctx.translate(x,y); ctx.rotate((headingDeg||0)*Math.PI/180);
  try{
    if(kind==="flight") drawFlightShape(ctx, it.category, it.t, s, famous ? FAMOUS_COLOR : flightCats[it.category].color);
    else if(kind==="sat") drawSatShape(ctx, it.category, Math.max(s,13), satCats[it.category].color);
    else drawShipShape(ctx, it.category, s, famous ? FAMOUS_COLOR : shipCats[it.category].color);
  }catch(e){
    const color = kind==="flight" ? flightCats[it.category]?.color
      : kind==="sat" ? satCats[it.category]?.color : shipCats[it.category]?.color;
    ctx.fillStyle = color || "#ffb02e"; ctx.strokeStyle = "rgba(2,8,18,.85)"; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(0,-s/2); ctx.lineTo(s/2,s/2); ctx.lineTo(-s/2,s/2); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function renderMarkers(force=false){
  if(gesturing){ overlayDrawDeferred = true; return; } /* dati nuovi a fine gesto: niente clearRect a meta pan/pinch */
  if(deferOverlayDraw()){ clearTimeout(renderTimer); renderTimer = null; renderQueued = false; return; }
  if(force){
    /* Disegno immediato e sincrono: contatore e sagome coerenti subito,
       senza dipendere da rAF (sospeso nel browser in-app iOS). */
    clearTimeout(renderTimer); renderTimer = null; renderQueued = false;
    drawVehicles();
    return;
  }
  if(renderQueued) return;
  renderQueued = true;
  const wait = Math.max(0, 280 - (performance.now() - lastDrawAt));
  const go = ()=>{
    renderTimer=null;
    let done = false;
    const draw = ()=>{ if(done) return; done = true; renderQueued=false;
      if(deferOverlayDraw()) return; drawVehicles(); };
    requestAnimationFrame(draw);
    setTimeout(draw, 450);
  };
  if(wait > 0){ clearTimeout(renderTimer); renderTimer = setTimeout(go, wait); } else go();
}

/* ---------- Filtro Visibili aerei: BASSA QUOTA (build m) ----------
   Precisazione Matteo: "visibili" = soprattutto a bassa quota
   (decollo/atterraggio/voli bassi), poi vicini e plausibilmente
   visibili a occhio nudo. Criteri onesti: in volo (non a terra),
   quota <= 3.000 m, distanza al suolo <= 60 km dal riferimento
   (posizione utente, o centro mappa dichiarato se GPS assente),
   elevazione >= 2°. Ordinamento: la quota pesa più della distanza
   (1 km di distanza vale ~80 m di quota), così i più bassi e vicini
   stanno in cima. Dimensione apparente stimata da apertura alare
   tipica per categoria: è una stima, nuvole/luce decidono il resto. */
function haversineKm(lat1,lon1,lat2,lon2){
  const dLat=(lat2-lat1)*Math.PI/180, dLon=(lon2-lon1)*Math.PI/180;
  const a=Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(a)));
}
function bearingTo(lat1,lon1,lat2,lon2){
  const y=Math.sin((lon2-lon1)*Math.PI/180)*Math.cos(lat2*Math.PI/180);
  const x=Math.cos(lat1*Math.PI/180)*Math.sin(lat2*Math.PI/180)
        - Math.sin(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.cos((lon2-lon1)*Math.PI/180);
  return (Math.atan2(y,x)*180/Math.PI+360)%360;
}
function cardinalIt(deg){
  return ["N","NE","E","SE","S","SO","O","NO"][Math.round(((deg%360)+360)%360/45)%8];
}
function visibleReference(){
  if(userLatLng) return {lat:userLatLng[0], lon:userLatLng[1], gps:true};
  const c=map.getCenter(); return {lat:c.lat, lon:c.lng, gps:false};
}
const WINGSPAN_M = {linea:36, cargo:42, business:20, privato:11, elicotteri:13, elicotteri_militari:13, alianti:16, droni:8, militari:20, altri:25};
function visibleFlightMetrics(a, ref){
  if(!a || a.alt_baro==="ground" || !Number.isFinite(a.alt_baro)) return null;
  const altM = a.alt_baro*0.3048;
  if(altM < 30 || altM > 3000) return null;              /* bassa quota */
  const r = ref || visibleReference();
  const groundKm = haversineKm(r.lat, r.lon, a.lat, a.lon);
  if(groundKm > 60) return null;
  const slantKm = Math.hypot(groundKm, altM/1000);
  const elevDeg = Math.atan2(altM/1000, Math.max(groundKm,0.05))*180/Math.PI;
  if(elevDeg < 2) return null;
  const wing = WINGSPAN_M[a.category] || 25;
  const apparentArcmin = wing/(slantKm*1000)*3438;
  const score = altM + groundKm*80 + slantKm*10;          /* quota dominante */
  return {altM, groundKm, slantKm, elevDeg, apparentArcmin,
          bearing:bearingTo(r.lat,r.lon,a.lat,a.lon), score,
          phase: altM<600 ? "molto basso" : altM<1500 ? "basso" : "bassa quota"};
}
function visibleFlightsRanked(){
  const ref = visibleReference(), out=[];
  for(const a of flights.values()){
    if(!activeFlights.has(a.category)) continue;
    const m = visibleFlightMetrics(a, ref);
    if(m) out.push({a, m});
  }
  out.sort((x,y)=>x.m.score-y.m.score);
  return out;
}
let visibleListAt = 0;
function renderVisibleFlightsList(force=false){
  const box=$("#visibleFlightsList"); if(!box) return;
  if(!visibleFlightsOnly || mode!=="voli"){ box.hidden=true; return; }
  if(!force && Date.now()-visibleListAt < 2500) return;
  visibleListAt = Date.now();
  const ref = visibleReference();
  const ranked = visibleFlightsRanked().slice(0,12);
  box.hidden = false;
  const head = `<p class="visible-head">Aerei a <strong>bassa quota</strong> (max 3.000 m) entro 60 km da ${ref.gps ? "te (posizione GPS)" : "centro mappa (posizione GPS non disponibile)"}, più bassi e vicini per primi. Stima a occhio nudo: nuvole e luce possono nasconderli.</p>`;
  if(!ranked.length){
    box.innerHTML = head + `<p class="visible-empty">Nessun aereo a bassa quota visibile ora in quest'area. Avvicinati a un aeroporto o riprova tra qualche minuto.</p>`;
    return;
  }
  box.innerHTML = head + ranked.map(({a,m})=>{
    const name=(a.flight||a.r||a.hex||"Volo").trim();
    return `<button type="button" class="visible-item" data-visible-hex="${esc(String(a.hex).toLowerCase())}">
      <span class="visible-alt"><strong>${Math.round(m.altM).toLocaleString("it-IT")} m</strong><span>${esc(m.phase)}</span></span>
      <span class="visible-main"><span class="visible-name">${esc(name)}</span>
      <span class="visible-meta">${m.groundKm<10?m.groundKm.toFixed(1).replace(".",","):Math.round(m.groundKm)} km verso ${cardinalIt(m.bearing)} · elevazione ${Math.round(m.elevDeg)}° · dimensione apparente stimata ${m.apparentArcmin<1?"<1":Math.round(m.apparentArcmin)}′</span></span>
    </button>`;
  }).join("");
}

function drawVehicles(light=false, forceGesture=false){
  if(gesturing && !forceGesture){ overlayDrawDeferred = true; return; }
  if(deferOverlayDraw()) return;
  const drawStart = performance.now();
  lastDrawAt = drawStart;
  let exactCount = 0, catCounts = {}, drawn = 0;
  try{
    /* Canvas sempre visibile e dimensionato: se misura 0 o contesto
       perso, ricrea l'overlay invece di disegnare nel vuoto. */
    if(!vehicleOverlay.ctx || !vehicleOverlay.canvas.width || !vehicleOverlay.canvas.height){
      const fresh = makeOverlay(460);
      vehicleOverlay.canvas.remove();
      vehicleOverlay.canvas = fresh.canvas; vehicleOverlay.ctx = fresh.ctx;
      diag.draw.fallbacks++;
    }
    if(!zooming) vehicleOverlay.canvas.style.opacity = "1";
    sizeOverlays(); anchorOverlay(vehicleOverlay);
    const {size, padX, padY, cssW, cssH} = overlayGeometry(vehicleOverlay);
    if(size.x < 10 || size.y < 10) throw new Error("mappa con misura zero");
    const {ctx} = vehicleOverlay;
    ctx.setTransform(DPR,0,0,DPR,0,0);
    ctx.clearRect(0,0,cssW,cssH);
    drawnItems = [];
    /* Area disegnata = schermo + margine canvas: i veicoli ai bordi
       entrano gia disegnati durante il pan, fissi sulla geografia. */
    const drawB = viewBounds(vehicleOverlay.pad + 0.03);
    const center0 = map.getCenter(), ws0 = 256 * Math.pow(2, map.getZoom());
    const pxPerDeg0 = ws0 / 360;
    const mercY0 = lat => { const sn = Math.sin(clamp(lat,-85,85)*Math.PI/180);
      return (0.5 - Math.log((1+sn)/(1-sn)) / (4*Math.PI)) * ws0; };
    const cyMerc0 = mercY0(center0.lat);
    const s = Math.max(6, (zooming && gestureShapeSize) || shapeSize() || 12);
    const cap = Math.max(300, (zooming && gestureCap) || drawCap() || 300); /* cap minimo garantito, congelato in pinch */
    diag.draw.cap = cap;
    diag.draw.canvasW = vehicleOverlay.canvas.width;
    diag.draw.canvasH = vehicleOverlay.canvas.height;
    const vis = [];
    const visibleSet = (mode==="voli" && visibleFlightsOnly)
      ? new Set(visibleFlightsRanked().map(v=>String(v.a.hex).toLowerCase())) : null;
    const source = mode==="voli" ? flights.values() : mode==="navi" ? ships.values() : satellites.values();
    const active = mode==="voli" ? activeFlights : mode==="navi" ? activeShips : activeSats;
    for(const it of source){
      if(mode==="voli" && !flightCats[it.category]) it.category = "altri";
      if(mode==="navi" && !shipCats[it.category]) it.category = "altre";
      if(mode==="satelliti" && !satCats[it.category]) continue;
      if(!Number.isFinite(it.lat) || !Number.isFinite(it.lon)) continue;
      const dLon0 = it.lon - center0.lng; /* una sola copia mondo: niente wrap */
      it._x = padX + size.x/2 + dLon0 * pxPerDeg0;
      it._y = padY + size.y/2 + mercY0(it.lat) - cyMerc0;
      if(it._x < -20 || it._y < -20 || it._x > cssW+20 || it._y > cssH+20) continue;
      const passesVisible = !visibleSet || visibleSet.has(String(it.hex).toLowerCase());
      if(it._x >= padX && it._x <= padX+size.x && it._y >= padY && it._y <= padY+size.y){
        catCounts[it.category] = (catCounts[it.category]||0)+1;
        if(active.has(it.category) && passesVisible) exactCount++;
      }
      if(active.has(it.category) && passesVisible) vis.push(it);
    }
    /* Contatore PRIMA delle sagome, stessa fonte di verità dello stato:
       mai 0 in alto se in area ci sono mezzi. */
    if(!light) maybeUpdateCounts(exactCount, catCounts);
    if(!light && mode==="voli") renderVisibleFlightsList();
    if(!light && mode!=="satelliti"){
      try{ for(const it of vis) recordTrail(mode==="voli"?"flight":"ship",
        mode==="voli"?String(it.hex).toLowerCase():String(it.mmsi), it.lat, it.lon); }catch(e){}
    }
    for(const it of distributedSample(vis, cap, drawB)){
      const x = it._x, y = it._y;
      if(!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const kind = mode==="voli" ? "flight" : mode==="satelliti" ? "sat" : "ship";
      const heading = kind==="flight" ? (Number.isFinite(it.track)?it.track:0)
        : kind==="sat" ? (Number.isFinite(it.heading)?it.heading:0)
        : (Number.isFinite(it.heading) && it.heading !== 511 ? it.heading
           : Number.isFinite(it.cog) ? it.cog : 0);
      const famous = kind==="flight" ? famousFlight(it) : kind==="ship" ? famousShip(it) : null;
      if(famous){ /* alone viola + sagoma oro: distinto da ogni categoria */
        ctx.beginPath(); ctx.arc(x, y, s*0.78, 0, 7);
        ctx.fillStyle = "rgba(168,85,247,.28)"; ctx.fill();
        ctx.strokeStyle = FAMOUS_HALO; ctx.lineWidth = 2; ctx.stroke();
      }
      const sp = vehicleSprite(kind, it.category, it.t, s, heading, !!famous);
      if(sp){ const dim=s+6; ctx.drawImage(sp.canvas, x-dim/2, y-dim/2, dim, dim); }
      else drawShapeDirect(ctx, kind, it, s, x, y, heading, !!famous);
      drawnItems.push({x, y, layerX:x-padX, layerY:y-padY, item:it, kind});
      drawn++;
    }
    if(!light){ try{ syncSelectedRoute(); syncFollowRoute(); }catch(e){ diag.draw.error = "rotta: "+String(e?.message||e).slice(0,80); }
    try{ followTick(); }catch(e){} }
    diag.draw.lastAt = Date.now(); diag.draw.drawn = drawn;
    if(exactCount > 0 && drawn === 0 && !diag.draw.spriteOff){
      /* Mezzi in area ma zero sagome: riprova una volta senza sprite. */
      diag.draw.spriteOff = true; diag.draw.fallbacks++;
      diag.draw.error = "zero sagome con mezzi in area: fallback diretto";
      setTimeout(()=>drawVehicles(), 60);
    }
  }catch(e){
    diag.draw.error = String(e?.message||e).slice(0,120);
    diag.draw.lastAt = Date.now(); diag.draw.drawn = drawn;
    diagError("disegno: "+diag.draw.error);
    /* Contatore coerente anche se il disegno esplode. */
    try{ exactCount = countInArea(true); updateCounts(exactCount, catCounts); }catch(_){}
    if(!diag.draw.spriteOff){
      diag.draw.spriteOff = true; diag.draw.fallbacks++;
      setTimeout(()=>drawVehicles(), 120);
    }
  }
  const dur = performance.now() - drawStart;
  drawEmaMs = drawEmaMs ? drawEmaMs*0.7 + dur*0.3 : dur;
  if(!gesturing){ /* cap stabile durante il gesto: niente veicoli che spariscono in pan */
    if(drawEmaMs > 30) capFactor = Math.max(0.35, capFactor*0.9);
    else if(drawEmaMs < 10) capFactor = Math.min(1, capFactor*1.05);
  }
  if(!light) renderDiagnostics();
}
map.on("click", e=>{
  let best = null, bestD = 28;
  for(const d of drawnItems){
    const dist = Math.hypot(d.layerX-e.containerPoint.x, d.layerY-e.containerPoint.y);
    if(dist < bestD){ bestD = dist; best = d; }
  }
  if(best) best.kind==="flight" ? showFlight(best.item) : best.kind==="sat" ? showSat(best.item) : showShip(best.item);
});
let lastCountsKey = "", lastCountAt = 0, countTimer = null, forceNextCount = false, lastExactCount = -1;
/* Contatore stabile: congelato durante il gesto e limitato a un
   aggiornamento ogni 2 s mentre i centri del refresh arrivano a
   raffica (prima saltava a ogni merge: 298->2060->1495->28...).
   A fine gesto e ai cambi filtro l'aggiornamento è immediato. */
function maybeUpdateCounts(exactCount, catCounts){
  if(gesturing && !(exactCount > 0 && lastExactCount <= 0)){
    /* Sicurezza: se il gesto non chiude pulito, il contatore si
       aggiorna comunque poco dopo invece di restare congelato a 0. */
    clearTimeout(countTimer);
    countTimer = setTimeout(()=>{ if(overlayGestureActive()) return;
      gesturing = false; forceNextCount = true; renderMarkers(true); }, 900);
    return;
  }
  const now = Date.now();
  /* Transizione 0 -> mezzi (o viceversa) sempre immediata: il throttle
     anti-salto non deve lasciare il contatore a 0 con aerei a schermo. */
  if((exactCount===0) !== (lastExactCount===0)) forceNextCount = true;
  if(!forceNextCount && now-lastCountAt < 2000){
    clearTimeout(countTimer);
    countTimer = setTimeout(()=>renderMarkers(), 2000-(now-lastCountAt));
    return;
  }
  forceNextCount = false; lastCountAt = now; lastExactCount = exactCount;
  updateCounts(exactCount, catCounts); renderDiagnostics();
}
function updateCounts(exactCount, catCounts){
  const key = mode+"|"+exactCount+"|"+Object.values(catCounts).join(",");
  if(key === lastCountsKey) return; /* niente scritture DOM inutili */
  lastCountsKey = key;
  $("#planeCountNum").textContent = mode==="voli"?exactCount:0;
  $("#shipCountNum").textContent = mode==="navi"?exactCount:0;
  $("#satCountNum").textContent = mode==="satelliti"?exactCount:0;
  $(".plane-count").hidden = mode !== "voli";
  $(".ship-count").hidden = mode !== "navi";
  $(".sat-count").hidden = mode !== "satelliti";
  for(const k of Object.keys(flightCats)){
    const el = $("#count-flight-"+k); if(el) el.textContent = mode==="voli" ? (catCounts[k]||0) : el.textContent;
  }
  for(const k of Object.keys(shipCats)){
    const el = $("#count-ship-"+k); if(el) el.textContent = mode==="navi" ? (catCounts[k]||0) : el.textContent;
  }
  for(const k of Object.keys(satCats)){
    const el = $("#count-sat-"+k); if(el) el.textContent = mode==="satelliti" ? (catCounts[k]||0) : el.textContent;
  }
}


/* ---------- Linea giorno/notte (terminatore solare, build s) ----------
   RIFATTO in coordinate GEOGRAFICHE (video Matteo vista mondo: la
   linea a onda si spostava rispetto ai continenti durante il pan,
   Sole e copie mondo disallineati). Causa: canvas ancorato allo
   schermo/pane, ridisegnato a fine gesto con copia mondo scelta dal
   centro vista: durante pan e worldCopyJump la geografia sotto
   cambiava copia e il disegno restava indietro.
   Ora: poligoni vettoriali Leaflet veri, in lat/lon, replicati sulle
   tre copie del mondo (-360/0/+360). Leaflet li proietta come le
   tile: linea, velo notte e Sole sono FISSI rispetto ai continenti
   durante pan/zoom, senza ridisegni a fine gesto (solo al minuto).
   Regione notte (altezza Sole < soglia) = ventaglio di triangoli
   dall'antipode del punto subsolare al cerchio di altezza costante:
   esatto anche ai poli e all'antimeridiano, niente casi speciali.
   Soglie 0/-6/-12/-18 sovrapposte = crepuscoli che si scuriscono. */
let dayNightOn = true;
try{ dayNightOn = localStorage.getItem("waradar-daynight") !== "0"; }catch(e){}
function sunPosition(date){
  const rad = Math.PI/180;
  const jd = date.getTime()/86400000 + 2440587.5;
  const T = (jd - 2451545.0)/36525;
  const L0 = ((280.46646 + T*(36000.76983 + 0.0003032*T)) % 360 + 360) % 360;
  const M = 357.52911 + T*(35999.05029 - 0.0001537*T);
  const e = 0.016708634 - T*(0.000042037 + 0.0000001267*T);
  const Mr = M*rad;
  const C = (1.914602 - T*(0.004817 + 0.000014*T))*Math.sin(Mr)
          + (0.019993 - 0.000101*T)*Math.sin(2*Mr) + 0.000289*Math.sin(3*Mr);
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136*T;
  const lambda = (trueLong - 0.00569 - 0.00478*Math.sin(omega*rad))*rad;
  const eps0 = 23 + (26 + (21.448 - T*(46.815 + T*(0.00059 - T*0.001813)))/60)/60;
  const eps = (eps0 + 0.00256*Math.cos(omega*rad))*rad;
  const decl = Math.asin(Math.sin(eps)*Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps)*Math.sin(lambda), Math.cos(lambda))/rad;
  const gmst = ((280.46061837 + 360.98564736629*(jd-2451545) + 0.000387933*T*T) % 360 + 360) % 360;
  let subLon = -(((gmst - ra) % 360) + 540) % 360 + 180;
  if(subLon > 180) subLon -= 360;
  return {declDeg: decl/rad, subLat: decl/rad, subLon};
}
function sunAltitudeDeg(lat, lon, sun){
  const rad = Math.PI/180;
  const s = Math.sin(lat*rad)*Math.sin(sun.declDeg*rad)
          + Math.cos(lat*rad)*Math.cos(sun.declDeg*rad)*Math.cos((lon-sun.subLon)*rad);
  return Math.asin(clamp(s,-1,1))/rad;
}
/* Cerchio dei punti con altezza Sole = altDeg, in lat/lon con
   longitudine "srotolata" continua vicino all'antipode (niente salti
   di 360 dentro il poligono). */
function terminatorRing(sun, altDeg, steps=360){
  const rad = Math.PI/180;
  const sv = [Math.cos(sun.subLat*rad)*Math.cos(sun.subLon*rad),
              Math.cos(sun.subLat*rad)*Math.sin(sun.subLon*rad), Math.sin(sun.subLat*rad)];
  const up = Math.abs(sv[2]) > .9 ? [1,0,0] : [0,0,1];
  let u = [up[1]*sv[2]-up[2]*sv[1], up[2]*sv[0]-up[0]*sv[2], up[0]*sv[1]-up[1]*sv[0]];
  const ul = Math.hypot(...u); u = u.map(v=>v/ul);
  const v = [sv[1]*u[2]-sv[2]*u[1], sv[2]*u[0]-sv[0]*u[2], sv[0]*u[1]-sv[1]*u[0]];
  const ca = Math.cos(altDeg*rad), sa = Math.sin(altDeg*rad);
  const antiLon = sun.subLon + 180;
  const pts = [];
  for(let k=0;k<=steps;k++){
    const t = k/steps*2*Math.PI;
    const p = [0,1,2].map(i=>sv[i]*sa + (u[i]*Math.cos(t)+v[i]*Math.sin(t))*ca);
    const lat = clamp(Math.asin(clamp(p[2],-1,1))/rad, -85, 85);
    let lon = Math.atan2(p[1],p[0])/rad;
    lon += 360*Math.round((antiLon-lon)/360); /* copia vicino all'antipode */
    if(pts.length){
      const prev = pts[pts.length-1][1];
      while(lon-prev > 180) lon -= 360;
      while(lon-prev < -180) lon += 360;
    }
    pts.push([lat, lon]);
  }
  return pts;
}
const nightRenderer = L.canvas({pane:"nightPane", padding:.5});
const nightGroup = L.layerGroup();
/* Build v: UN poligono liscio per fascia, niente ventaglio di
   triangoli separati (le sovrapposizioni alpha dei triangoli creavano
   il triangolo blu visibile su Arabia/India nella foto di Matteo) e
   niente linee tratteggiate di crepuscolo: solo linea ambra
   alba/tramonto + velo notte sfumato in tre fasce annidate.
   Una sola copia del mondo, coerente con la mappa build u. */
const NIGHT_BANDS = [
  {alt:0,   fill:.16},
  {alt:-6,  fill:.16},
  {alt:-12, fill:.18}
];
const nightLayers = NIGHT_BANDS.map(band=>{
  const poly = L.polygon([], {renderer:nightRenderer, pane:"nightPane", interactive:false,
    stroke:false, fill:true, fillColor:"#0c1c42", fillOpacity:band.fill, fillRule:"nonzero"});
  poly.addTo(nightGroup);
  return {band, poly};
});
const terminatorLine = L.polyline([], {renderer:nightRenderer, pane:"nightPane", interactive:false,
  color:"rgba(255,176,46,.95)", weight:2, opacity:1}).addTo(nightGroup);
const sunMarker = L.circleMarker([0,0],
  {renderer:nightRenderer, pane:"nightPane", interactive:false, radius:7,
   color:"rgba(255,140,0,.95)", weight:2, fillColor:"rgba(255,209,102,.95)", fillOpacity:1}).addTo(nightGroup);
let nightTimer = null, nightLastMinute = -1;
function nightPolygon(sun, altDeg){
  /* Poligono unico costruito per colonne di longitudine: per ogni
     longitudine l'intervallo di latitudine con Sole sotto la soglia,
     risolto analiticamente. In Mercatore è una forma liscia e semplice
     (bordo superiore + bordo inferiore), senza ventaglio di triangoli,
     senza sovrapposizioni e senza artefatti ai poli/antimeridiano.
     Verificato su griglia mondiale contro l'altezza solare diretta. */
  const rad = Math.PI/180, A = Math.sin(sun.declDeg*rad), thr = Math.sin(altDeg*rad);
  const top = [], bot = [], upper = [], lower = [];
  for(let lon=-180; lon<=180; lon+=0.5){
    const B = Math.cos(sun.declDeg*rad)*Math.cos((lon-sun.subLon)*rad);
    const R = Math.hypot(A,B);
    let lo = 85, hi = 85;
    if(R > 1e-9 && thr/R >= 1){ lo = -85; hi = 85; }
    else if(R > 1e-9 && thr/R > -1){
      const th = Math.atan2(A,B)/rad;
      const d = Math.acos(clamp(thr/R,-1,1))/rad;
      const segs = [[-85, Math.min(85, th-d)], [Math.max(-85, th+d), 85]]
        .filter(([a,b]) => b > a);
      if(segs.length){
        const antiLat = clamp(-sun.declDeg, -85, 85);
        const pick = segs.find(([a,b]) => antiLat >= a && antiLat <= b)
          || segs.sort((x,y) => (y[1]-y[0])-(x[1]-x[0]))[0];
        [lo, hi] = pick;
      }
    }
    top.push([hi, lon]); bot.push([lo, lon]);
    if(hi < 85) upper.push([hi, lon]);
    if(lo > -85) lower.push([lo, lon]);
  }
  return {poly:[...top, ...bot.reverse()], upper, lower};
}
const terminatorLine2 = L.polyline([], {renderer:nightRenderer, pane:"nightPane", interactive:false,
  color:"rgba(255,176,46,.95)", weight:2, opacity:1}).addTo(nightGroup);
function drawDayNight(force=false){
  const minute = Math.floor(Date.now()/60000);
  if(!force && minute === nightLastMinute) return;
  nightLastMinute = minute;
  if(!dayNightOn){ if(map.hasLayer(nightGroup)) map.removeLayer(nightGroup); return; }
  if(!map.hasLayer(nightGroup)) nightGroup.addTo(map);
  const sun = sunPosition(new Date());
  let boundary = null;
  for(const {band, poly} of nightLayers){
    const n = nightPolygon(sun, band.alt);
    poly.setLatLngs(n.poly);
    if(band.alt === 0) boundary = n;
  }
  terminatorLine.setLatLngs(boundary.upper);
  terminatorLine2.setLatLngs(boundary.lower);
  sunMarker.setLatLng([sun.subLat, sun.subLon]);
}
function syncDayNightBtn(){
  const b = $("#dayNightBtn"); if(!b) return;
  b.setAttribute("aria-pressed", String(dayNightOn));
}
function initDayNight(){
  syncDayNightBtn();
  const b = $("#dayNightBtn");
  if(b) b.onclick = ()=>{
    dayNightOn = !dayNightOn;
    try{ localStorage.setItem("waradar-daynight", dayNightOn?"1":"0"); }catch(e){}
    syncDayNightBtn(); drawDayNight(true); renderWeatherLegend();
    setStatus(dayNightOn ? "Linea giorno/notte attiva" : "Linea giorno/notte spenta");
  };
  drawDayNight(true);
  clearInterval(nightTimer);
  nightTimer = setInterval(()=>{ if(dayNightOn && !document.hidden) drawDayNight(); }, 30000);
}


/* ---------- Fusi orari (build l) ----------
   Layer semplificato dichiarato: confini = meridiani teorici ogni
   15 gradi (i confini reali seguono stati/regioni e ora legale),
   etichette sulle zone principali con offset UTC e ora locale veri
   calcolati dal browser via Intl/IANA, aggiornati ogni minuto.
   Pane 410: sopra mappa/meteo/notte, sotto etichette e veicoli. */
let timeZonesOn = false;
try{ timeZonesOn = localStorage.getItem("waradar-timezones")==="1"; }catch(e){}
const TZ_ZONES = [
  ["Honolulu",21.3,-157.8,"Pacific/Honolulu"],["Anchorage",61.2,-149.9,"America/Anchorage"],
  ["Los Angeles",34.1,-118.2,"America/Los_Angeles"],["Denver",39.7,-105.0,"America/Denver"],
  ["Chicago",41.9,-87.6,"America/Chicago"],["New York",40.7,-74.0,"America/New_York"],
  ["Santiago",-33.4,-70.7,"America/Santiago"],["San Paolo",-23.6,-46.6,"America/Sao_Paulo"],
  ["Azzorre",38.7,-27.2,"Atlantic/Azores"],["Londra",51.5,-0.1,"Europe/London"],
  ["Roma",41.9,12.5,"Europe/Rome"],["Atene",38.0,23.7,"Europe/Athens"],
  ["Istanbul",41.0,29.0,"Europe/Istanbul"],["Dubai",25.2,55.3,"Asia/Dubai"],
  ["Karachi",24.9,67.0,"Asia/Karachi"],["Delhi",28.6,77.2,"Asia/Kolkata"],
  ["Dhaka",23.8,90.4,"Asia/Dhaka"],["Bangkok",13.8,100.5,"Asia/Bangkok"],
  ["Pechino",39.9,116.4,"Asia/Shanghai"],["Tokyo",35.7,139.7,"Asia/Tokyo"],
  ["Sydney",-33.9,151.2,"Australia/Sydney"],["Auckland",-36.8,174.8,"Pacific/Auckland"],
  ["Mosca",55.8,37.6,"Europe/Moscow"],["Il Cairo",30.0,31.2,"Africa/Cairo"],
  ["Lagos",6.5,3.4,"Africa/Lagos"],["Johannesburg",-26.2,28.0,"Africa/Johannesburg"],
  ["Città del Messico",19.4,-99.1,"America/Mexico_City"],["Toronto",43.7,-79.4,"America/Toronto"]
];
const tzGroup = L.layerGroup();
const tzRenderer = L.canvas({pane:"tzPane", padding:.5});
for(let off=-12; off<=12; off++){
  const lon = off*15 - 7.5;
  if(lon < -180 || lon > 180) continue;
  L.polyline([[-58,lon],[76,lon]], {renderer:tzRenderer, pane:"tzPane", interactive:false,
    color:"rgba(125,211,252,.55)", weight:1, dashArray:"5 6"}).addTo(tzGroup);
}
const tzMarkers = TZ_ZONES.map(([name,lat,lon,tz])=>{
  const m = L.marker([lat,lon], {pane:"tzPane", interactive:false, keyboard:false,
    icon:L.divIcon({className:"", html:"", iconSize:null})}).addTo(tzGroup);
  return {name, tz, marker:m};
});
function tzOffsetLabel(tz, date){
  try{
    const parts = new Intl.DateTimeFormat("en-US",{timeZone:tz, timeZoneName:"longOffset"}).formatToParts(date);
    const v = (parts.find(p=>p.type==="timeZoneName")||{}).value || "";
    return v.replace("GMT","UTC") || "UTC";
  }catch(e){ return "UTC"; }
}
function drawTimeZones(){
  if(!timeZonesOn){ if(map.hasLayer(tzGroup)) map.removeLayer(tzGroup); return; }
  if(!map.hasLayer(tzGroup)) tzGroup.addTo(map);
  const now = new Date();
  for(const z of tzMarkers){
    let time = "";
    try{ time = new Intl.DateTimeFormat("it-IT",{timeZone:z.tz, hour:"2-digit", minute:"2-digit"}).format(now); }catch(e){}
    z.marker.setIcon(L.divIcon({className:"", iconSize:null,
      html:`<div class="tz-label">${z.name} ${time}<small>${tzOffsetLabel(z.tz, now)}</small></div>`}));
  }
}
function syncTimeZoneBtn(){
  const b = $("#timeZoneBtn"); if(!b) return;
  b.setAttribute("aria-pressed", String(timeZonesOn));
}
function initTimeZones(){
  syncTimeZoneBtn();
  const b = $("#timeZoneBtn");
  if(b) b.onclick = ()=>{
    timeZonesOn = !timeZonesOn;
    try{ localStorage.setItem("waradar-timezones", timeZonesOn?"1":"0"); }catch(e){}
    syncTimeZoneBtn(); drawTimeZones(); renderWeatherLegend();
    setStatus(timeZonesOn ? "Fusi orari attivi (confini semplificati)" : "Fusi orari spenti");
  };
  drawTimeZones();
  setInterval(()=>{ if(timeZonesOn && !document.hidden) drawTimeZones(); }, 30000);
}

/* ---------- Insegui il mezzo (build o, velo alleggerito build p) ----------
   La mappa resta centrata sul mezzo scelto e lo segue a ogni
   aggiornamento posizione, con pan dolce e zoom dell'utente
   rispettato. Stop: pulsante Stop, trascinamento mappa, cambio
   modalità o selezione di un altro mezzo. */
let followTarget = null, followLastPanAt = 0, followPanning = false;
function followItem(){
  if(!followTarget) return null;
  return followTarget.kind==="flight" ? flights.get(String(followTarget.id).toLowerCase())
       : followTarget.kind==="ship" ? ships.get(String(followTarget.id))
       : satellites.get(String(followTarget.id));
}
function syncFollowUI(){
  const bar = $("#followBar");
  if(bar){
    bar.hidden = !followTarget;
    if(followTarget) $("#followText").textContent = "Inseguo " + followTarget.label;
  }
  document.querySelectorAll("[data-follow]").forEach(b=>{
    const on = !!followTarget && b.dataset.follow === followTarget.kind+":"+followTarget.id;
    b.classList.toggle("following", on);
    b.innerHTML = icon("target","ic-sm") + (on ? "Inseguendo" : "Insegui");
    b.setAttribute("aria-pressed", String(on));
  });
}
function captureFollowRoute(){
  if(!followTarget || followTarget.route) return;
  if(followTarget.kind==="flight" && selectedRoute && selectedRoute.hex===String(followTarget.id).toLowerCase())
    followTarget.route = {...selectedRoute};
  else if(followTarget.kind==="ship" && selectedShipRoute && selectedShipRoute.mmsi===String(followTarget.id))
    followTarget.route = {...selectedShipRoute};
  else if(followTarget.kind==="sat")
    followTarget.route = {norad:String(followTarget.id)};
}
function syncFollowRoute(force=false){
  if(!followTarget) return;
  captureFollowRoute(); /* rotta arrivata dopo aver premuto Insegui */
  const it = followItem();
  if(!it || !Number.isFinite(it.lat) || !Number.isFinite(it.lon)) return;
  const r = followTarget.route;
  if(followTarget.kind==="flight"){
    if(!r) return;
    if(!force && r.lat===it.lat && r.lon===it.lon) return;
    r.lat=it.lat; r.lon=it.lon;
    const best=r.candidates?chooseRoute(r.candidates,it):null;
    if(best){ r.o=best.o; r.d=best.d; r.meta=best.meta; }
    if(r.o && r.d) drawFlightRoute(r.o, r.d, it, followRouteLayer);
    drawTrail("flight", followTarget.id, followTrailLayer);
  }else if(followTarget.kind==="ship"){
    if(!r?.port) return;
    if(!force && r.lat===it.lat && r.lon===it.lon) return;
    r.lat=it.lat; r.lon=it.lon;
    if(angKm(it.lat,it.lon,r.port.lat,r.port.lon)<15){
      followRouteLayer.clearLayers();
      L.circleMarker([r.port.lat,r.port.lon],{renderer:canvasRenderer,radius:4,color:settings.accent,weight:2,fillColor:"#0b1526",fillOpacity:1,opacity:1}).addTo(followRouteLayer);
    }else drawShipRoute(it, r.port, followRouteLayer);
    drawTrail("ship", followTarget.id, followTrailLayer);
  }else if(followTarget.kind==="sat"){
    const now=Date.now();
    if(force || now-(followTarget.orbitAt||0)>30000){
      followTarget.orbitAt=now;
      drawSatOrbit(it, followRouteLayer);
    }
  }
}
function stopFollow(reason){
  if(!followTarget) return;
  followTarget = null;
  followRouteLayer.clearLayers(); followTrailLayer.clearLayers();
  syncFollowUI();
  if(reason) setStatus(reason);
}
function startFollow(kind, id, label){
  followRouteLayer.clearLayers(); followTrailLayer.clearLayers();
  followTarget = {kind, id:String(id), label, route:null, orbitAt:0};
  captureFollowRoute();
  syncFollowRoute(true);
  syncFollowUI();
  const it = followItem();
  if(it) map.panTo([it.lat, it.lon], {animate:true, duration:.7});
  setStatus("Inseguo " + label + ": trascina la mappa o tocca Stop per fermare");
}
function followTick(){
  if(!followTarget || gesturing || document.hidden) return;
  const it = followItem();
  if(!it || !Number.isFinite(it.lat) || !Number.isFinite(it.lon)) return;
  const now = Date.now();
  if(now - followLastPanAt < 900) return;
  const pt = map.latLngToContainerPoint([it.lat, it.lon]);
  const size = map.getSize();
  if(Math.hypot(pt.x-size.x/2, pt.y-size.y/2) < 14) return; /* già centrato */
  followLastPanAt = now; followPanning = true;
  map.panTo([it.lat, it.lon], {animate:true, duration:.85});
  setTimeout(()=>{ followPanning = false; }, 950);
}
map.on("dragstart", ()=>stopFollow("Inseguimento fermato: hai spostato la mappa"));
{ const stopBtn = $("#followStop"); if(stopBtn) stopBtn.onclick = ()=>stopFollow("Inseguimento fermato"); }

/* ---------- Meteo a ZONE colorate (heatmap interpolata) ----------
   Griglia Open-Meteo densa sull'area visibile -> canvas piccolo
   cols×rows colorato per valore -> ingrandito con smoothing+blur:
   zone sfumate continue, niente frecce né etichette sparse. */
const tempStops = [[-25,[49,54,149]],[-10,[69,117,180]],[0,[116,173,209]],[8,[110,185,225]],
  [15,[250,220,130]],[22,[254,204,92]],[28,[253,141,60]],[35,[240,59,32]],[42,[189,0,38]]];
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
function fillWeatherGaps(values, cols, rows){
  /* Buchi da blocchi falliti riempiti dal vicino più prossimo: niente
     rettangoli trasparenti dentro le zone meteo. */
  const out=values.map(v=>v?{...v}:null);
  for(let i=0;i<out.length;i++){
    if(out[i] && Number.isFinite(out[i].temp)) continue;
    const col=i%cols, row=Math.floor(i/cols); let best=null,bd=1e9;
    for(let j=0;j<values.length;j++){
      if(!values[j] || !Number.isFinite(values[j].temp)) continue;
      const d=Math.abs(j%cols-col)+Math.abs(Math.floor(j/cols)-row);
      if(d<bd){bd=d;best=values[j];}
    }
    if(best) out[i]={...best, ...(out[i]||{}),
      temp:Number.isFinite(out[i]?.temp)?out[i].temp:best.temp,
      wind:Number.isFinite(out[i]?.wind)?out[i].wind:best.wind,
      windDir:Number.isFinite(out[i]?.windDir)?out[i].windDir:best.windDir};
  }
  return out.map(v=>v||{temp:NaN,rain:0,snow:0,wind:NaN,windDir:NaN});
}
function weatherStats(values){
  const temps=values.map(v=>v.temp).filter(Number.isFinite);
  const winds=values.map(v=>v.wind).filter(Number.isFinite);
  const rains=values.map(v=>v.rain||0), snows=values.map(v=>v.snow||0);
  return {tempMin:temps.length?Math.min(...temps):NaN, tempMax:temps.length?Math.max(...temps):NaN,
    windMax:winds.length?Math.max(...winds):NaN,
    rainMax:Math.max(0,...rains), snowMax:Math.max(0,...snows)};
}
function drawWeatherCover(ctx, comp, dx, dy, dw, dh, size){
  /* Copertura TOTALE schermo: bordi del composite replicati fino ai
     margini (estrapolazione del colore di bordo), mai il rettangolo
     parziale che non copriva la vista. */
  const W=comp.width, H=comp.height;
  ctx.drawImage(comp, dx, dy, dw, dh);
  if(dx>0) ctx.drawImage(comp, 0,0,1,H, 0,dy, dx,dh);
  if(dx+dw<size.x) ctx.drawImage(comp, W-1,0,1,H, dx+dw,dy, size.x-(dx+dw),dh);
  if(dy>0) ctx.drawImage(comp, 0,0,W,1, dx,0, dw,dy);
  if(dy+dh<size.y) ctx.drawImage(comp, 0,H-1,W,1, dx,dy+dh, dw,size.y-(dy+dh));
  if(dx>0 && dy>0) ctx.drawImage(comp, 0,0,1,1, 0,0, dx,dy);
  if(dx+dw<size.x && dy>0) ctx.drawImage(comp, W-1,0,1,1, dx+dw,0, size.x-(dx+dw),dy);
  if(dx>0 && dy+dh<size.y) ctx.drawImage(comp, 0,H-1,1,1, 0,dy+dh, dx,size.y-(dy+dh));
  if(dx+dw<size.x && dy+dh<size.y) ctx.drawImage(comp, W-1,H-1,1,1, dx+dw,dy+dh, size.x-(dx+dw),size.y-(dy+dh));
}
function drawWeather(forceGesture=false){
  if(gesturing && !forceGesture){ overlayDrawDeferred = true; return; }
  if(deferOverlayDraw()) return;
  sizeOverlays(); anchorOverlay(weatherOverlay);
  weatherOverlay.canvas.style.opacity = String(settings.weatherOpacity);
  const {ctx} = weatherOverlay;
  const {size, padX, padY, cssW, cssH} = overlayGeometry(weatherOverlay);
  const canvasSize = {x:cssW, y:cssH};
  ctx.setTransform(1,0,0,1,0,0); /* canvas meteo a 1x: zone morbide */
  ctx.clearRect(0,0,cssW,cssH);
  if(!weatherOn.size || !weatherData) return;
  const {cols, rows, bounds, values} = weatherData;
  /* Angoli della griglia in pixel schermo (la griglia copre l'area
     richiesta; se l'utente si è spostato, le zone restano geografiche). */
  /* Longitudini dei bounds riportate nella stessa "copia" del mondo
     del centro vista: senza, oltre l'antimeridiano le zone finivano
     fuori schermo o compresse in un rettangolo. */
  const center = map.getCenter();
  const shift = 360*Math.round((center.lng-(bounds.west+bounds.east)/2)/360);
  const nw0 = map.latLngToContainerPoint([bounds.north, bounds.west+shift]);
  const se0 = map.latLngToContainerPoint([bounds.south, bounds.east+shift]);
  const nw = {x:nw0.x+padX, y:nw0.y+padY}, se = {x:se0.x+padX, y:se0.y+padY};
  const cellW = (se.x-nw.x)/cols, cellH = (se.y-nw.y)/rows;
  const layers = [];
  if(weatherOn.has("temp")) layers.push(["temp", v=>{
    if(!Number.isFinite(v.temp)) return null;
    const c = scaleColor(tempStops, v.temp); return [c[0],c[1],c[2],118];
  }]);
  if(weatherOn.has("wind")) layers.push(["wind", v=>{
    if(!Number.isFinite(v.wind)) return null;
    const c = scaleColor(windStops, v.wind); return [c[0],c[1],c[2],Math.round(c[3]*0.72)];
  }]);
  if(weatherOn.has("rain")) layers.push(["rain", v=>{
    if(v.snow > 0){ const a = clamp(70+v.snow*130,70,200); return [240,249,255,a]; }
    if(!(v.rain > 0)) return null;
    const t = clamp(Math.log1p(v.rain)/Math.log1p(8), 0, 1);
    return [Math.round(125-90*t), Math.round(211-90*t), 252, Math.round(85+115*t)];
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
    comp.width = cols*10; comp.height = rows*10;
    const cctx = comp.getContext("2d");
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = "high";
    try{ cctx.filter = "blur(5px)"; }catch(e){}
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
  /* Mezza cella di margine: i valori sono ai centri cella. Copertura
     totale schermo con bordi replicati: niente rettangolo parziale. */
  drawWeatherCover(ctx, weatherData.composite, nw.x-cellW/2, nw.y-cellH/2,
    (se.x-nw.x)+cellW, (se.y-nw.y)+cellH, canvasSize);
  /* Direzione vento: poche frecce piccole e chiare (verso dove soffia),
     solo se le celle sono abbastanza grandi da non confondere. */
  if(weatherOn.has("wind") && cellW>30 && cellH>24){
    ctx.save();
    ctx.strokeStyle="rgba(255,255,255,.62)"; ctx.fillStyle="rgba(255,255,255,.62)";
    ctx.lineWidth=1.6; ctx.lineCap="round";
    let arrows=0;
    for(let j=0;j<rows && arrows<130;j+=2) for(let i=0;i<cols && arrows<130;i+=2){
      const v=values[j*cols+i];
      if(!v || !Number.isFinite(v.windDir) || !(v.wind>=4)) continue;
      const x=nw.x+(i+.5)*cellW, y=se.y-(j+.5)*cellH;
      if(x<8||y<8||x>cssW-8||y>cssH-8) continue;
      const toward=(v.windDir+180)*Math.PI/180; /* direzione meteo = da dove viene */
      const len=clamp(7+v.wind*0.16,8,17);
      const dx=Math.sin(toward)*len, dy=-Math.cos(toward)*len;
      ctx.beginPath(); ctx.moveTo(x-dx/2,y-dy/2); ctx.lineTo(x+dx/2,y+dy/2); ctx.stroke();
      const hx=x+dx/2, hy=y+dy/2, a=Math.atan2(dy,dx);
      ctx.beginPath();
      ctx.moveTo(hx,hy);
      ctx.lineTo(hx-5*Math.cos(a-.45), hy-5*Math.sin(a-.45));
      ctx.lineTo(hx-5*Math.cos(a+.45), hy-5*Math.sin(a+.45));
      ctx.closePath(); ctx.fill();
      arrows++;
    }
    ctx.restore();
  }
}
let weatherCtl = null, weatherGen = 0;
async function loadWeather(){
  if(!weatherOn.size){ weatherData=null; drawWeather(); renderWeatherLegend(); $("#weatherStatus").textContent=""; return; }
  if(weatherCtl) weatherCtl.abort();
  weatherCtl = new AbortController();
  const gen = ++weatherGen, signal = weatherCtl.signal;
  $("#weatherStatus").textContent="carico…";
  const b=map.getBounds(), z=map.getZoom();
  /* Griglia più fitta (build m): precisione dove serve, cache 10 min
     per blocco e coordinate arrotondate per riuso tra spostamenti. */
  const cols = z<=2?32 : z<=4?30 : z<=6?26 : 22;
  const rows = z<=2?19 : z<=4?19 : z<=6?17 : 15;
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
    return fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,rain,snowfall,wind_speed_10m,wind_direction_10m&timezone=GMT`,25000,signal,600000);
  };
  const values = new Array(points.length).fill(null);
  let okBlocks = 0, totalBlocks = 0;
  async function runChunks(list){
    for(let i=0;i<list.length;i+=3){
      if(signal.aborted) return;
      const batch = list.slice(i,i+3);
      const settled = await Promise.allSettled(batch.map(c=>fetchChunk(c.pts)));
      const retry = [];
      settled.forEach((res,k)=>{
        const {start,pts} = batch[k];
        if(res.status==="fulfilled"){
          const arr = Array.isArray(res.value) ? res.value : [res.value];
          arr.forEach((r,j)=>{ const c=(r&&r.current)||{};
            values[start+j] = {temp:c.temperature_2m,
              rain:Math.max(c.rain||0,(c.precipitation||0)-(c.snowfall||0)),
              snow:c.snowfall||0, wind:c.wind_speed_10m, windDir:c.wind_direction_10m}; });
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
  for(let i=0;i<points.length;i+=60) chunks.push({start:i, pts:points.slice(i,i+60)});
  totalBlocks = chunks.length;
  await runChunks(chunks);
  if(gen !== weatherGen || signal.aborted) return; /* vista cambiata: scarta */
  const got = values.filter(Boolean).length;
  if(!got){ $("#weatherStatus").textContent="meteo non disponibile"; return; }
  const filled = fillWeatherGaps(values, cols, rows);
  weatherData = {cols, rows, zoom:z, bounds:{south,north,west,east},
    values: filled, stats: weatherStats(filled), fetchedAt: Date.now()};
  drawWeather();
  $("#weatherStatus").textContent = `Open-Meteo · griglia ${cols}×${rows}` + (got < points.length ? " · parziale interpolato" : "");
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
  const parts=[], st=weatherData?.stats;
  if(typeof timeZonesOn!=="undefined" && timeZonesOn) parts.push(`<div class="legend-row"><span>${icon("clock","ic-sm")}Fusi orari</span><div class="legend-bar" style="background:repeating-linear-gradient(90deg,rgba(125,211,252,.9) 0 2px,transparent 2px 14px)"></div><span>confini semplificati · ora locale zone principali</span></div>`);
  if(dayNightOn) parts.push(`<div class="legend-row"><span>${icon("moon","ic-sm")}Notte</span><div class="legend-bar" style="background:linear-gradient(90deg,rgba(255,209,102,.9),rgba(70,110,190,.45),rgba(12,28,66,.62))"></div><span>linea ambra = alba/tramonto · blu = notte</span></div>`);
  const fmt=(v,d=0)=>Number.isFinite(v)?v.toFixed(d).replace(".",","):"—";
  if(weatherOn.has("temp")) parts.push(`<div class="legend-row"><span>${icon("thermo","ic-sm")}Temp.</span><div class="legend-bar" style="background:${gradientCss(tempStops)}"></div><span>${st?fmt(st.tempMin)+"…"+fmt(st.tempMax)+"°C in area":"-25…42°C"}</span></div>`);
  if(weatherOn.has("wind")) parts.push(`<div class="legend-row"><span>${icon("wind","ic-sm")}Vento</span><div class="legend-bar" style="background:${gradientCss(windStops,true)}"></div><span>${st?"max "+fmt(st.windMax)+" km/h · frecce=direzione":"0…90 km/h"}</span></div>`);
  if(weatherOn.has("rain")) parts.push(`<div class="legend-row"><span>${icon("rain","ic-sm")}Pioggia</span><div class="legend-bar" style="background:linear-gradient(90deg,rgba(125,211,252,.45),rgba(35,121,252,1))"></div><span>${st?"max "+fmt(st.rainMax,1)+" mm/h":"debole…forte"}</span></div>`);
  if(weatherOn.has("rain") && st && st.snowMax>0) parts.push(`<div class="legend-row"><span>Neve</span><div class="legend-bar" style="background:linear-gradient(90deg,rgba(240,249,255,.55),#ffffff)"></div><span>max ${fmt(st.snowMax,1)} cm/h · bianco</span></div>`);
  $("#weatherLegend").innerHTML = parts.join("");
  $("#weatherLegend").hidden = !parts.length;
}
function scheduleWeather(delay=500){ clearTimeout(weatherTimer); weatherTimer=setTimeout(loadWeather,delay); }
function weatherNeedsReload(){
  if(!weatherOn.size) return false;
  if(!weatherData) return true;
  if(Math.abs(map.getZoom()-weatherData.zoom) >= 1) return true;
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
    b.classList.toggle("off",!active.has(key));
    b.onclick=()=>{ active.has(key)?active.delete(key):active.add(key); b.classList.toggle("off",!active.has(key)); saveFilters(); updateHidden(); forceNextCount=true; renderMarkers(true);
      if(kind==="sat" && key==="starlink"){
        try{ localStorage.setItem("waradar-starlink-on", active.has(key)?"1":"0"); }catch(e){}
        if(active.has(key)) loadStarlink(); else setStatus("Filtro Starlink spento: campione nascosto, nessun aggiornamento Starlink");
      } };
    el.appendChild(b);
  }
}
makeChips($("#flightFilters"), flightCats, activeFlights, "flight");
makeChips($("#shipFilters"), shipCats, activeShips, "ship");
makeChips($("#satFilters"), satCats, activeSats, "sat");
/* Filtro Visibili (build m): bassa quota prima di tutto. */
function syncVisibleFlightsBtn(){
  const b=$("#visibleFlightsBtn"); if(!b) return;
  b.setAttribute("aria-pressed", String(visibleFlightsOnly));
  b.textContent = visibleFlightsOnly ? "Visibili ora · bassa quota (attivo)" : "Visibili ora · bassa quota";
}
$("#visibleFlightsBtn").onclick=()=>{
  visibleFlightsOnly = !visibleFlightsOnly;
  try{ localStorage.setItem("waradar-visible-flights", visibleFlightsOnly?"1":"0"); }catch(e){}
  syncVisibleFlightsBtn();
  if(visibleFlightsOnly){
    if(userLatLng){ map.setView(userLatLng, Math.max(map.getZoom(),9)); }
    else { locate(false); setStatus("Posizione non ancora disponibile: uso il centro mappa come riferimento per i Visibili"); }
    scheduleRefresh(0);
  }
  forceNextCount=true; renderMarkers(true); renderVisibleFlightsList(true);
};
syncVisibleFlightsBtn();
$("#visibleFlightsList").addEventListener("click", e=>{
  const btn=e.target.closest("[data-visible-hex]"); if(!btn) return;
  const a=flights.get(btn.dataset.visibleHex); if(!a) return;
  map.setView([a.lat,a.lon], Math.max(map.getZoom(),10)); showFlight(a);
});
const panel=$("#panel"), filtersBtn=$("#filtersBtn");
function setPanel(open){ if(open) openOnlyPanel("panel"); else { panel.classList.add("closed"); syncPanelAria(); } }
setPanel(window.innerWidth >= 760);
filtersBtn.onclick=()=>{ setPanel(panel.classList.contains("closed")); renderDiagnostics(); };
$("#filtersClose").onclick=()=>setPanel(false);
document.querySelector("#diagRetry").onclick=()=>{
  fetchCache.clear(); sourceCooldown.clear(); emptyRetries = 0; lastRecoveryAt = 0;
  setStatus("Riprovo il caricamento con cache e limiti fonti azzerati…");
  refresh();
};
document.querySelector("#diagResetFilters").onclick=()=>{
  if(!resetFilters("manuale")) setStatus("Nessun filtro nascosto: tutte le categorie sono visibili");
  renderDiagnostics();
};
function updateHidden(){
  const hidden = mode==="voli" ? Object.keys(flightCats).length-activeFlights.size
    : mode==="navi" ? Object.keys(shipCats).length-activeShips.size
    : Object.keys(satCats).filter(k=>k!=="starlink" && !activeSats.has(k)).length;
  $("#hiddenCount").textContent=hidden?String(hidden):"";
  filtersBtn.setAttribute("aria-label", hidden?`Filtri, ${hidden} categorie nascoste`:"Filtri");
  filtersBtn.title = hidden?`Filtri (${hidden} categorie nascoste)`:"Filtri";
}
updateHidden();
function setMode(next, refreshNow=true){
  mode = next;
  try{ localStorage.setItem("mappa-voli-navi-mode", mode); }catch(e){}
  $("#modeFlights").setAttribute("aria-pressed", String(mode==="voli"));
  $("#modeShips").setAttribute("aria-pressed", String(mode==="navi"));
  $("#modeSats").setAttribute("aria-pressed", String(mode==="satelliti"));
  $("#flightGroup").hidden = mode !== "voli";
  $("#shipGroup").hidden = mode !== "navi";
  $("#satGroup").hidden = mode !== "satelliti";
  /* Build i: "personaggio famoso" solo per aerei e navi, mai satelliti:
     legenda nascosta in modalità Satelliti (Filtri e Playlist). Scheda e
     sagome satellite non hanno mai avuto indicazioni famoso. */
  document.querySelectorAll("[data-famous-legend]").forEach(el=>{ el.hidden = mode === "satelliti"; });
  $("#search").placeholder = mode==="voli" ? "Cerca AZ610 o registrazione…" : mode==="navi" ? "Cerca MSC o MMSI…" : "Cerca ISS o NOAA…";
  $("#detail").hidden = true; selected = null; selectedRoute = null; selectedShipRoute = null; detailToken++; detailOpenSince = 0; routeLayer.clearLayers(); trailLayer.clearLayers(); stopFollow();
  if(mode==="satelliti") startSatellites(); else stopSatellites();
  updateHidden(); renderMarkers(true);
  if(refreshNow) scheduleRefresh(0);
}
$("#modeFlights").onclick = ()=>{ if(mode!=="voli") setMode("voli"); };
$("#modeShips").onclick = ()=>{ if(mode!=="navi") setMode("navi"); };
$("#modeSats").onclick = ()=>{ if(mode!=="satelliti") setMode("satelliti"); };
const regions={world:[[28,12],2],europe:[[49,14],4],americas:[[18,-92],3],africa:[[6,20],3],asia:[[31,92],3],oceania:[[-27,146],4]};
document.querySelectorAll("[data-region]").forEach(b=>b.onclick=()=>{
  document.querySelectorAll("[data-region]").forEach(x=>x.classList.toggle("active",x===b));
  const [center,zoom]=regions[b.dataset.region]; map.setView(center,zoom);
});
/* Pulsante Aggiorna: aggiornamento manuale immediato di mezzi (area visibile)
   e meteo attivo, con feedback rotazione. Cache breve svuotata, così
   arrivano dati freschi e non quelli di 3 minuti fa; vista e zoom NON
   vengono toccati. */
let manualRefreshing = false;
$("#refreshBtn").onclick = async ()=>{
  if(manualRefreshing) return;
  manualRefreshing = true;
  const btn = $("#refreshBtn");
  btn.classList.add("refreshing"); btn.disabled = true; btn.setAttribute("aria-busy","true");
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
$("#detailClose").onclick=()=>{ $("#detail").hidden=true; selected=null; selectedRoute=null; selectedShipRoute=null; detailToken++; detailOpenSince=0; routeLayer.clearLayers(); trailLayer.clearLayers(); scheduleRefresh(400); };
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
function drawFlightRoute(o,d,a,layer=routeLayer){
  layer.clearLayers();
  const plaus=routePlausibility(o,d,a);
  /* Rotta incerta o implausibile: nessuna curva e nessun aeroporto
     mostrato (richiesta Matteo 2026-12-29): se non è corretta, non
     va detta affatto. Solo le rotte plausibili si disegnano. */
  if(plaus.level!=="ok") return plaus;
  /* Copia del mondo più vicina al centro vista (antimeridiano/worldCopyJump). */
  const shift=360*Math.round((map.getCenter().lng-(o.longitude+d.longitude)/2)/360);
  const curve=routeCurve(o,d,a,shift);
  const base={renderer:canvasRenderer,color:settings.accent,weight:2.5,opacity:.9};
  if(curve.flown.length>=2) L.polyline(curve.flown, base).addTo(layer);
  if(curve.remaining.length>=2)
    L.polyline(curve.remaining, {...base,dashArray:"6 7",opacity:.75}).addTo(layer);
  for(const p of [[o.latitude,curve.oLon],[d.latitude,curve.dLon]])
    L.circleMarker(p,{renderer:canvasRenderer,radius:4,color:settings.accent,weight:2,fillColor:"#0b1526",fillOpacity:1,opacity:1}).addTo(layer);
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
  if(mode==="navi" && selectedShipRoute){
    const s=ships.get(selectedShipRoute.mmsi);
    if(!s || (s.lat===selectedShipRoute.lat && s.lon===selectedShipRoute.lon)) return;
    renderShipRoute(s); /* curva e ETA seguono la nave, stesso dato dell'icona */
    drawTrail("ship",selectedShipRoute.mmsi);
    return;
  }
  if(!selectedRoute || mode!=="voli") return;
  const a=flights.get(selectedRoute.hex);
  if(!a || (a.lat===selectedRoute.lat && a.lon===selectedRoute.lon)) return;
  selectedRoute.lat=a.lat; selectedRoute.lon=a.lon;
  /* Rivaluta le candidate con la nuova posizione: se un'altra fonte
     diventa la più coerente (o nessuna torna più), aggiorna scheda. */
  const best=selectedRoute.candidates?chooseRoute(selectedRoute.candidates,a):null;
  if(best){ selectedRoute.o=best.o; selectedRoute.d=best.d; selectedRoute.meta=best.meta; }
  const plaus=drawFlightRoute(selectedRoute.o, selectedRoute.d, a);
  drawTrail("flight",selectedRoute.hex);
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
  selected={kind:"flight",id:a.hex}; selectedRoute=null; selectedShipRoute=null; detailOpenSince=Date.now();
  routeLayer.clearLayers();
  const name=(a.flight||a.r||a.hex||"Volo").trim();
  const body=$("#detailBody");
  body.innerHTML=`<h2>${icon("plane","ic-detail plane")}${esc(name)}</h2>
    <span id="flightCategory">${categoryLine(flightCats[a.category].label)}</span>
    <p>${esc(a.desc||a.t||"tipo non noto")}${a.desc&&a.t?" ("+esc(a.t)+")":""} · ${esc(a.r||"registrazione non nota")}</p>
    ${famousLine(famousFlight(a))}
    ${countryLine("Paese di registrazione", flightCountry(a))}
    <p>Quota: <strong>${a.alt_baro==="ground"?"a terra":Number.isFinite(a.alt_baro)?Math.round(a.alt_baro*0.3048).toLocaleString("it-IT")+" m":"—"}</strong>
    · Velocità: <strong>${fmtSpeed(a.gs)}</strong>
    · Rotta: <strong>${Number.isFinite(a.track)?Math.round(a.track)+"°":"—"}</strong></p>
    ${distanceText(a.lat,a.lon)}<div id="flightPhoto"></div><p id="routeInfo">Cerco compagnia e rotta…</p><p>Fonte: ${esc(a.source||"ADS-B")}</p>
    ${detailActionsHtml("flight",String(a.hex).toLowerCase(),name)}`;
  openDetailPanel();
  bindDetailActions("flight",String(a.hex).toLowerCase(),name);
  drawTrail("flight",String(a.hex).toLowerCase());
  loadFlightPhoto(a.r, token); enrichFlightType(a, token);
  if(a.category==="militari" || a.category==="elicotteri_militari" || (a.category==="elicotteri" && isMilitaryFlight(a, new Set()))){
    /* Militari: niente errore e niente ricerca rotta (richiesta Matteo
       2026-12-29): è normale che origine/destinazione non siano note. */
    $("#routeInfo").innerHTML=`<span class="route route-muted">Rotta non disponibile</span><br><small>Per i mezzi militari origine e destinazione non sono pubbliche: non è possibile sapere che rotta abbia.</small>`;
    return;
  }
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
/* ---------- Rotta navi dalla destinazione AIS dichiarata ----------
   A differenza degli aerei, le navi TRASMETTONO la destinazione via
   AIS (campo testuale libero, max 20 caratteri): spesso un codice
   UN/LOCODE (ITGOA, NLRTM, FRMRS), spesso il nome del porto
   (ROTTERDAM, GENOVA), a volte sporco o inutile (UNKNOWN, LAST
   UPDATE TIME, FISHING GROUNDS, "ROTTERDAM 3E PETROHA"). Campione
   dal vivo 2026-12-29 sera (Open Waters, 5 box, 6.843 navi):
   destinazioni più frequenti ROTTERDAM/AMSTERDAM/NLRTM/ANTWERPEN/
   BEANR/ITGOA/GENOVA/MALTA/JEBEL ALI, con varianti con spazio
   ("NL RTM", "IT GOA") e suffissi di banchina.
   Risoluzione locale, niente API: dataset leggero dei porti
   principali (LOCODE, nome, coordinate, alias) incorporato qui
   sotto. Un geocoder gratuito è stato scartato con evidenza:
   Nominatim (CORS *) per "Port of Genoa" rispondeva un negozio in
   Pennsylvania — troppo inaffidabile per nomi porto ambigui.
   Se la destinazione si risolve: curva liscia tratteggiata dalla
   nave al porto, dichiarata come STIMA verso la destinazione
   dichiarata (il percorso reale segue canali/rotte e soste).
   Se non si risolve o è sporca: "Destinazione non disponibile",
   senza inventare nulla. */
const PORTS_DATA = `
ITGOA|Genova|44.41,8.93|GENOA;ITSPE|La Spezia|44.10,9.82;ITLIV|Livorno|43.55,10.30|LEGHORN;
ITCVV|Civitavecchia|42.09,11.79;ITNAP|Napoli|40.84,14.26|NAPLES;ITSAL|Salerno|40.68,14.75;
ITBRI|Brindisi|40.65,17.95;ITBAR|Bari|41.13,16.87;ITTAR|Taranto|40.47,17.22;
ITCTA|Catania|37.50,15.09;ITPMO|Palermo|38.12,13.36;ITMES|Messina|38.19,15.56;
ITAUG|Augusta|37.23,15.22;ITCAG|Cagliari|39.21,9.11;ITOLB|Olbia|40.92,9.50;
ITPSR|Porto Torres|40.84,8.40;ITANC|Ancona|43.62,13.51;ITVCE|Venezia|45.44,12.32|VENICE;
ITRAV|Ravenna|44.42,12.28;ITTRS|Trieste|45.65,13.77;ITGIO|Gioia Tauro|38.45,15.90;
ITSVN|Savona|44.31,8.49;ITIMP|Imperia|43.89,8.03;ITPIO|Piombino|42.93,10.54;
ITGAE|Gaeta|41.21,13.57;ITMLZ|Milazzo|38.22,15.24;ITPES|Pescara|42.47,14.22;
ITCRO|Crotone|39.08,17.13;ITGEL|Gela|37.06,14.25;ITPRI|Priolo|37.15,15.18;
ITREG|Reggio Calabria|38.12,15.65;ITLMP|Lampedusa|35.50,12.60;ITMAR|Marina di Carrara|44.03,10.05;
FRMRS|Marsiglia|43.30,5.37|MARSEILLE;FRFOS|Fos-sur-Mer|43.44,4.86|FOS;FRLEH|Le Havre|49.48,0.12;
FRDKK|Dunkerque|51.05,2.38|DUNKIRK;FRNTE|Nantes|47.28,-1.55;FRBOR|Bordeaux|44.87,-0.55;
FRLRT|Lorient|47.73,-3.37;FRBES|Brest|48.38,-4.49;FRURO|Rouen|49.44,1.09;
FRSET|Sète|43.40,3.69|SETE;FRTLN|Tolone|43.12,5.93|TOULON;FRNCE|Nizza|43.70,7.28|NICE;
FRBIA|Bastia|42.70,9.45;FRAJA|Ajaccio|41.92,8.74;|Antibes|43.58,7.13;
ESBCN|Barcellona|41.35,2.17|BARCELONA;ESVLC|Valencia|39.45,-0.32;ESALG|Algeciras|36.13,-5.43;
ESBIO|Bilbao|43.35,-3.03;ESVGO|Vigo|42.24,-8.73;ESLPA|Las Palmas|28.13,-15.42;
ESSCT|Santa Cruz de Tenerife|28.47,-16.24|TENERIFE;ESPMI|Palma di Maiorca|39.56,2.64|PALMA DE MALLORCA,PALMA;
ESIBZ|Ibiza|38.91,1.44;ESAGP|Malaga|36.72,-4.42;ESCAR|Cartagena|37.58,-0.98;
ESALC|Alicante|38.33,-0.48;ESTAR|Tarragona|41.10,1.24;ESGIJ|Gijon|43.56,-5.69;
ESSDR|Santander|43.46,-3.80;ESHUV|Huelva|37.20,-6.95;ESCAD|Cadice|36.53,-6.28|CADIZ;
ESFER|Ferrol|43.47,-8.24;ESALM|Almeria|36.83,-2.46;ESCAS|Castellon|39.97,0.02;
ESSAG|Sagunto|39.65,-0.22;ESCEU|Ceuta|35.89,-5.32;PTLIS|Lisbona|38.70,-9.14|LISBON,LISBOA;
PTLEI|Leixoes (Porto)|41.18,-8.70|LEIXOES,PORTO,OPORTO;PTSIE|Sines|37.95,-8.87;
PTSET|Setubal|38.52,-8.89;PTFNC|Funchal|32.64,-16.91|MADEIRA;PTFAO|Faro|37.01,-7.93;
GBFXT|Felixstowe|51.95,1.31;GBLGP|London Gateway|51.50,0.48|LONDON,LONDRA;
GBSOU|Southampton|50.90,-1.40;GBLIV|Liverpool|53.45,-3.02;GBIMM|Immingham|53.63,-0.19;
GBHUL|Hull|53.74,-0.28;GBTEE|Teesport|54.61,-1.15;GBABD|Aberdeen|57.14,-2.08;
GBLEI|Leith (Edimburgo)|55.98,-3.17|LEITH,EDINBURGH;GBGLW|Glasgow|55.87,-4.30;
GBBEL|Belfast|54.61,-5.92;GBDOV|Dover|51.12,1.32;GBPME|Portsmouth|50.80,-1.10;
GBPLM|Plymouth|50.37,-4.18;GBFAL|Falmouth|50.15,-5.06;GBMIL|Milford Haven|51.71,-5.04;
GBCWL|Cardiff|51.45,-3.16;GBAVO|Bristol|51.50,-2.72|AVONMOUTH;GBGRG|Grangemouth|56.02,-3.70;
IEDUB|Dublino|53.35,-6.22|DUBLIN;IECOR|Cork|51.85,-8.30;IEROS|Rosslare|52.25,-6.33;
NLRTM|Rotterdam|51.95,4.14;NLAMS|Amsterdam|52.40,4.85;NLIJM|IJmuiden|52.46,4.60;
NLVLI|Vlissingen|51.44,3.60|FLUSHING;NLDOR|Dordrecht|51.81,4.67;|Moerdijk|51.68,4.58;
NLTER|Terneuzen|51.34,3.83;NLSCH|Scheveningen|52.10,4.27;NLHAR|Harlingen|53.17,5.42;
NLDEL|Delfzijl|53.33,6.93;NLEEM|Eemshaven|53.45,6.83;BEANR|Anversa|51.26,4.40|ANTWERPEN,ANTWERP;
BEZEE|Zeebrugge|51.34,3.20;BEGNE|Gent|51.12,3.72|GHENT;BEOST|Ostenda|51.23,2.92|OOSTENDE,OSTEND;
DEHAM|Amburgo|53.54,9.98|HAMBURG;DEBRV|Bremerhaven|53.57,8.55;DEBRE|Brema|53.12,8.72|BREMEN;
DEWVN|Wilhelmshaven|53.52,8.14;DERST|Rostock|54.15,12.10;DELBC|Lubecca|53.87,10.69|LUBECK;
DEKEL|Kiel|54.33,10.15;DEDUI|Duisburg|51.45,6.73;DECGN|Colonia|50.93,6.97|KOLN,COLOGNE;
DEEME|Emden|53.35,7.20;DECUX|Cuxhaven|53.87,8.70;DKCPH|Copenaghen|55.70,12.60|COPENHAGEN,KOBENHAVN;
DKAAR|Aarhus|56.15,10.22;DKESB|Esbjerg|55.47,8.43;DKALB|Aalborg|57.05,9.92;
SESTO|Stoccolma|59.33,18.07|STOCKHOLM;SEGOT|Göteborg|57.70,11.95|GOTHENBURG,GOTEBORG;
SEMMA|Malmö|55.62,13.00|MALMO;SEHEL|Helsingborg|56.03,12.70;SETRE|Trelleborg|55.37,13.15;
SENRK|Norrköping|58.62,16.19|NORRKOPING;SEGAV|Gävle|60.69,17.15|GAVLE;SELUL|Luleå|65.54,22.17|LULEA;
NOOSL|Oslo|59.90,10.75;NOBGO|Bergen|60.40,5.30;NOSVG|Stavanger|58.97,5.73;
NOTOS|Tromsø|69.65,18.96|TROMSO;NOTRD|Trondheim|63.44,10.40;NOKRS|Kristiansand|58.15,8.00;
FIHEL|Helsinki|60.16,24.94;FITKU|Turku|60.43,22.22;FIKTK|Kotka|60.47,26.95;
FIOUL|Oulu|65.01,25.42;FIVAA|Vaasa|63.08,21.56;FIPOR|Pori|61.59,21.48;FIRAU|Rauma|61.13,21.48;
EETLL|Tallinn|59.45,24.76;LVRIX|Riga|56.95,24.10;LTVNT|Ventspils|57.40,21.56;
LTLPJ|Liepaja|56.53,21.02;LTKLJ|Klaipeda|55.70,21.13;PLGDN|Danzica|54.41,18.66|GDANSK;
PLGDY|Gdynia|54.53,18.55;PLSZZ|Stettino|53.43,14.60|SZCZECIN;PLSWI|Swinoujscie|53.91,14.27;
GRPIR|Pireo (Atene)|37.94,23.64|PIRAEUS,ATHENS,ATENE;GRSKG|Salonicco|40.63,22.93|THESSALONIKI;
GRHER|Heraklion|35.34,25.18|IRAKLIO;GRPAT|Patrasso|38.25,21.73|PATRAS;GRRHO|Rodi|36.45,28.23|RHODES;
GRCFU|Corfù|39.63,19.91|CORFU;CYLMS|Limassol|34.67,33.04;CYLCA|Larnaca|34.92,33.63;
MTMLA|Malta (Valletta)|35.90,14.51|MALTA,VALLETTA;TRIST|Istanbul|41.01,28.97;
TRIZM|Smirne|38.43,27.14|IZMIR;TRMER|Mersin|36.80,34.63;TRANT|Antalya|36.83,30.80;
TRALI|Aliaga|38.80,26.97;TRGEM|Gemlik|40.43,29.16;TRISK|Iskenderun|36.59,36.17;
TRSAM|Samsun|41.30,36.34;TRTRA|Trabzon|41.00,39.72;HRRIJ|Fiume|44.33,14.44|RIJEKA;
HRSPU|Spalato|43.51,16.44|SPLIT;HRDBV|Dubrovnik|42.65,18.09;HRPLE|Ploce|43.05,17.43;
HRZAD|Zara|44.12,15.23|ZADAR;SIKOP|Capodistria|45.55,13.73|KOPER;MEBAR|Bar|42.10,19.08;
ALDRZ|Durazzo|41.31,19.45|DURRES;ALVLO|Valona|40.45,19.49|VLORE;BGVAR|Varna|43.20,27.92;
BGBOJ|Burgas|42.49,27.48;ROCND|Costanza|44.17,28.65|CONSTANTA;UAODS|Odessa|46.49,30.74|ODESA;
RUINO|Novorossiysk|44.72,37.78;RULED|San Pietroburgo|59.88,30.22|ST PETERSBURG,SAINT PETERSBURG;
RUMMK|Murmansk|68.97,33.05;GEBAT|Batumi|41.65,41.65;GEPTI|Poti|42.15,41.67;
ILHFA|Haifa|32.82,34.99;ILASH|Ashdod|31.83,34.65;LBBEY|Beirut|33.90,35.52;
SYLTK|Latakia|35.53,35.78;EGPSD|Port Said|31.26,32.30;EGALY|Alessandria|31.20,29.90|ALEXANDRIA;
EGSUZ|Suez|29.97,32.55;EGDAM|Damietta|31.42,31.75;JOQJ|Aqaba|29.53,35.00;
SAJED|Gedda|21.48,39.17|JEDDAH;SADMM|Dammam|26.43,50.10;SAJUB|Jubail|27.05,49.65;
SAYNB|Yanbu|24.08,38.06;AEDXB|Jebel Ali (Dubai)|25.01,55.06|JEBEL ALI,DUBAI;
AEKHL|Khalifa Port|24.80,54.65|KHALIFA PORT,ABU DHABI;AESHJ|Sharjah|25.35,55.38;
AEFJR|Fujairah|25.12,56.36;QAHMD|Hamad (Doha)|25.28,51.60|DOHA,HAMAD;
KWKWI|Kuwait (Shuwaikh)|29.35,47.93|KUWAIT,SHUWAIKH;BHKBS|Bahrain|26.20,50.61|BAHRAIN;
OMMCT|Muscat|23.63,58.57;OMSLL|Salalah|16.94,54.00;OMSOH|Sohar|24.50,56.63;
YEADE|Aden|12.79,44.98;IRBND|Bandar Abbas|27.13,56.21;IQBSR|Umm Qasr|30.03,47.93|UMM QASR,BASRA;
PKKHI|Karachi|24.84,67.00;PKQCT|Port Qasim|24.77,67.35;INBOM|Mumbai|18.94,72.94|BOMBAY;
INNSA|Nhava Sheva|18.95,72.95;INMAA|Chennai|13.10,80.30|MADRAS;INCCU|Kolkata|22.55,88.30|CALCUTTA;
INVTZ|Visakhapatnam|17.69,83.28;INCOK|Kochi|9.97,76.27|COCHIN;INMUN|Mundra|22.74,69.70;
LKCMB|Colombo|6.95,79.85;BDCGP|Chattogram|22.27,91.83|CHITTAGONG;MMRGN|Yangon|16.77,96.17|RANGOON;
THLCH|Laem Chabang|13.08,100.88;THBKK|Bangkok|13.62,100.62;VNHPH|Haiphong|20.86,106.68;
VNSGN|Ho Chi Minh|10.77,106.75|SAIGON;VNDAD|Da Nang|16.12,108.22;VNCMT|Cai Mep|10.55,107.03;
MYPKG|Port Klang|3.00,101.39|KLANG;MYTPP|Tanjung Pelepas|1.36,103.55;MYPEN|Penang|5.42,100.35;
SGSIN|Singapore|1.26,103.82|SG SIN;IDJKT|Jakarta| -6.10,106.88|TANJUNG PRIOK;
IDSUB|Surabaya|-7.20,112.72;IDBLW|Belawan|3.78,98.69;IDMKS|Makassar|-5.13,119.41;
PHMNL|Manila|14.60,121.00;PHCEB|Cebu|10.31,123.90;PHDVO|Davao|7.07,125.61;
HKHKG|Hong Kong|22.32,114.16;TWKHH|Kaohsiung|22.62,120.28;TWKEL|Keelung|25.15,121.75;
TWTXG|Taichung|24.29,120.52;CNSHA|Shanghai|31.23,121.50;CNNGB|Ningbo|29.87,121.55;
CNSZX|Shenzhen|22.55,114.08;CNCAN|Guangzhou|23.08,113.50|CANTON;CNTAO|Qingdao|36.08,120.32;
CNTSN|Tianjin|38.98,117.78;CNDLC|Dalian|38.93,121.65;CNXMN|Xiamen|24.48,118.07;
CNFOC|Fuzhou|26.03,119.45;CNNKG|Nanjing|32.12,118.72;CNWUH|Wuhan|30.62,114.28;
CNCKG|Chongqing|29.58,106.58;KRPUS|Busan|35.08,129.04|PUSAN;KRINC|Incheon|37.45,126.60;
KRKAN|Gwangyang|34.90,127.70;KRUSN|Ulsan|35.50,129.38;JPTYO|Tokyo|35.62,139.77;
JPYOK|Yokohama|35.45,139.65;JPNGO|Nagoya|35.08,136.88;JPUKB|Kobe|34.68,135.22;
JPOSA|Osaka|34.65,135.43;JPHKT|Hakata (Fukuoka)|33.61,130.40|HAKATA,FUKUOKA;
JPMOJ|Moji|33.95,130.96;AUSYD|Sydney|-33.86,151.21;AUMEL|Melbourne|-37.82,144.92;
AUBNE|Brisbane|-27.38,153.17;AUFRE|Fremantle (Perth)|-32.05,115.75|FREMANTLE,PERTH;
AUADL|Adelaide|-34.84,138.50;AUHBA|Hobart|-42.88,147.33;AUDRW|Darwin|-12.47,130.85;
AUPHE|Port Hedland|-20.31,118.58;AUDAM|Dampier|-20.66,116.71;AUNCL|Newcastle|-32.93,151.78;
AUPKL|Port Kembla|-34.47,150.90;AUGLT|Gladstone|-23.83,151.25;NZAKL|Auckland|-36.84,174.78;
NZWLG|Wellington|-41.28,174.78;NZLYT|Lyttelton (Christchurch)|-43.60,172.72|LYTTELTON,CHRISTCHURCH;
NZTRG|Tauranga|-37.63,176.18;FJSUV|Suva|-18.13,178.42;PGPOM|Port Moresby|-9.48,147.15;
USNYC|New York|40.68,-74.02;USBAL|Baltimore|39.27,-76.58;USPHL|Philadelphia|39.89,-75.14;
USORF|Norfolk|36.90,-76.33;USCHS|Charleston|32.78,-79.93;USSAV|Savannah|32.08,-81.15;
USJAX|Jacksonville|30.40,-81.63;USMIA|Miami|25.77,-80.19;USPEF|Port Everglades|26.09,-80.12;
USTPA|Tampa|27.95,-82.45;USMSY|New Orleans|29.95,-90.07;USHOU|Houston|29.75,-95.28;
USGLS|Galveston|29.31,-94.79;USMOB|Mobile|30.65,-88.05;USLAX|Los Angeles|33.73,-118.26;
USLGB|Long Beach|33.75,-118.21;USOAK|Oakland|37.80,-122.32;USSFO|San Francisco|37.81,-122.47;
USSEA|Seattle|47.60,-122.35;USTIW|Tacoma|47.28,-122.41;USPDX|Portland (Oregon)|45.58,-122.68|PORTLAND OR;
USANC|Anchorage|61.24,-149.89;USHNL|Honolulu|21.31,-157.87;USSDG|San Diego|32.72,-117.18;
USBOS|Boston|42.35,-71.05;USCRP|Corpus Christi|27.82,-97.40;USCHI|Chicago|41.72,-87.53;
USDET|Detroit|42.30,-83.10;USDLH|Duluth|46.77,-92.10;CAVAN|Vancouver|49.29,-123.11;
CAPRR|Prince Rupert|54.32,-130.32;CAMTR|Montreal|45.55,-73.52;CAHAL|Halifax|44.65,-63.57;
CAQUE|Quebec|46.82,-71.20;CATOR|Toronto|43.63,-79.39;CASJB|Saint John|45.27,-66.06;
MXVER|Veracruz|19.20,-96.13;MXATM|Altamira|22.39,-97.93;MXTAM|Tampico|22.22,-97.85;
MXZLO|Manzanillo|19.05,-104.32;MXLZC|Lazaro Cardenas|17.93,-102.20;MXENS|Ensenada|31.86,-116.62;
MXMZT|Mazatlan|23.20,-106.42;MXACA|Acapulco|16.85,-99.90;MXCOA|Coatzacoalcos|18.15,-94.42;
PABLB|Balboa (Panama)|8.95,-79.57|BALBOA,PANAMA;PACHA|Cristobal (Colon)|9.35,-79.90|CRISTOBAL,COLON;
CRLIO|Puerto Limon|10.00,-83.03|LIMON;CRCAL|Caldera|9.92,-84.72;HNPCR|Puerto Cortes|15.85,-87.95;
CUHAV|L'Avana|23.13,-82.35|HAVANA,LA HABANA;DOCAU|Caucedo (Santo Domingo)|18.42,-69.63|CAUCEDO,SANTO DOMINGO;
PRSJU|San Juan|18.46,-66.10;JMKIN|Kingston|17.98,-76.79;BSFPO|Freeport|26.54,-78.70;
BSNAS|Nassau|25.08,-77.35;TTPTS|Port of Spain|10.65,-61.52;COCTG|Cartagena (Colombia)|10.40,-75.53;
COBAQ|Barranquilla|11.03,-74.80;COSMR|Santa Marta|11.25,-74.22;COBUN|Buenaventura|3.89,-77.07;
ECGYE|Guayaquil|-2.28,-79.91;ECMAN|Manta|-0.95,-80.72;PECLL|Callao (Lima)|-12.05,-77.15|CALLAO,LIMA;
PEPAI|Paita|-5.08,-81.12;PEMTR|Matarani|-17.00,-72.10;CLVAP|Valparaiso|-33.03,-71.63;
CLSAI|San Antonio (Cile)|-33.59,-71.61;CLARI|Arica|-18.48,-70.32;CLIQQ|Iquique|-20.22,-70.15;
CLANF|Antofagasta|-23.65,-70.40;CLSVE|San Vicente|-36.73,-73.15;CLPMC|Puerto Montt|-41.48,-72.95;
ARBUE|Buenos Aires|-34.60,-58.37;ARLPG|La Plata|-34.83,-57.90;ARROS|Rosario|-32.95,-60.63;
ARBHI|Bahia Blanca|-38.78,-62.27;ARMDP|Mar del Plata|-38.03,-57.53;ARPMY|Puerto Madryn|-42.77,-65.03;
ARUSH|Ushuaia|-54.81,-68.30;UYMVD|Montevideo|-34.90,-56.20;BRSSZ|Santos|-23.98,-46.30;
BRRIO|Rio de Janeiro|-22.90,-43.18|RIO DE JANEIRO;BRPNG|Paranagua|-25.50,-48.52;
BRITJ|Itajai|-26.91,-48.66;BRRIG|Rio Grande|-32.03,-52.10;BRVIX|Vitoria|-20.32,-40.28;
BRSSA|Salvador|-12.97,-38.51;BRREC|Recife|-8.05,-34.87;BRSUA|Suape|-8.40,-34.97;
BRFOR|Fortaleza|-3.72,-38.48;BRBEL|Belem|-1.45,-48.50;BRMAO|Manaus|-3.13,-60.02;
BRNAT|Natal|-5.77,-35.20;BRMCZ|Maceio|-9.67,-35.72;ZADUR|Durban|-29.87,31.05;
ZACPT|Città del Capo|-33.91,18.42|CAPE TOWN;ZAPLZ|Gqeberha|-33.96,25.63|PORT ELIZABETH;
ZARCB|Richards Bay|-28.80,32.08;MZMPM|Maputo|-25.97,32.57;MZBEW|Beira|-19.82,34.88;
TZDAR|Dar es Salaam|-6.82,39.28;KEMBA|Mombasa|-4.06,39.67;DJJIB|Gibuti|11.60,43.13|DJIBOUTI;
SDPSD|Port Sudan|19.61,37.22;NGLOS|Lagos|6.45,3.37|LAGOS,APAPA;NGONN|Onne|4.72,7.15;
GHTEM|Tema|5.63,-0.02;GHTKD|Takoradi|4.89,-1.75;CIABJ|Abidjan|5.30,-4.02;
SNDKR|Dakar|14.68,-17.43;GNCKY|Conakry|9.51,-13.71;SLFNA|Freetown|8.49,-13.23;
LRMON|Monrovia|6.35,-10.80;CMDLA|Douala|4.05,9.68;CGPNR|Pointe-Noire|-4.79,11.85;
AOLAD|Luanda|-8.81,13.23;NAWVB|Walvis Bay|-22.95,14.50;MACAS|Casablanca|33.60,-7.62;
MATNG|Tangeri Med|35.89,-5.50|TANGIER,TANGERI;MAAGA|Agadir|30.42,-9.62;
DZALG|Algeri|36.77,3.06|ALGIERS;DZBEJ|Bejaia|36.75,5.08;DZORN|Orano|35.72,-0.65|ORAN;
DZSKI|Skikda|36.88,6.90;DZAAE|Annaba|36.90,7.77;TNTUN|Tunisi|36.80,10.20|TUNIS;
TNSFA|Sfax|34.73,10.77;TNBIZ|Biserta|37.27,9.87|BIZERTE;LYTIP|Tripoli|32.90,13.20;
LYBEN|Bengasi|32.12,20.07|BENGHAZI;LYMIS|Misurata|32.38,15.09|MISURATA;
MGTMM|Toamasina|-18.15,49.42;MUPLO|Port Louis|-20.16,57.50;SOMGQ|Mogadiscio|2.03,45.34|MOGADISHU`;
const normPortText=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .toUpperCase().replace(/[^A-Z0-9]+/g," ").trim();
const portByLocode=new Map(), portNames=[];
for(const row of PORTS_DATA.split(";")){
  const [locode,name,coords,aliases]=row.split("|").map(x=>(x||"").trim());
  if(!name||!coords) continue;
  const [lat,lon]=coords.split(",").map(Number);
  if(!Number.isFinite(lat)||!Number.isFinite(lon)) continue;
  const port={locode,name,lat,lon};
  if(locode) portByLocode.set(locode,port);
  for(const key of [name,...(aliases?aliases.split(","):[])])
    portNames.push({key:normPortText(key),port});
}
portNames.sort((a,b)=>b.key.length-a.key.length); /* match più lungo vince */
const AIS_DEST_JUNK=new Set(["UNKNOWN","LAST UPDATE TIME","HARBOUR TOWAGE","FISHING GROUNDS",
  "FISHING","TOWAGE","AT SEA","OPEN SEA","ORDERS","AWAITING ORDERS","FOR ORDERS",
  "NOT AVAILABLE","NA","N A","NONE","XXX","DMC","PILOT","ANCHORAGE","AT ANCHOR",
  "DRIFTING","SAILING","CRUISING","LOCAL","COASTAL","OFFSHORE","SURVEY","DREDGING",
  "BUNKERS","PROVISIONS","REPAIRS","DRYDOCK","SHIPYARD","TBN","TBA","TBD","VARIOUS",
  "MEDITERRANEAN","BALTIC","NORTH SEA","EUROPE","WORLD","HOME PORT","TUG","RESCUE"]);
function resolveDestination(raw){
  const declared=String(raw??"").replace(/@+\s*$/,"").trim();
  const clean=normPortText(declared);
  if(!clean||/^\d+$/.test(clean)||AIS_DEST_JUNK.has(clean)) return null;
  if([...AIS_DEST_JUNK].some(j=>(j.includes(" ")||j.length>=6)&&clean.startsWith(j+" "))) return null;
  /* Codice UN/LOCODE, anche con spazio ("NL RTM", "IT GOA") o seguito
     da altro testo: i primi 5 caratteri compatti. */
  const compact=clean.replace(/ /g,"");
  if(/^[A-Z]{2}[A-Z0-9]{3}/.test(compact)){
    const port=portByLocode.get(compact.slice(0,5));
    if(port) return {port,declared};
  }
  /* Nome porto: esatto, con suffisso banchina ("ROTTERDAM 3E PETROHA",
     "ANTWERPEN KANAALDOK") o contenuto ("DMC DUBAI"); vince il nome
     più lungo, minimo 4 caratteri per non indovinare. */
  const variants=[clean, clean.replace(/^(PORT OF|PORTO DI|PORTO)\s+/,"").replace(/\s+PORT$/,"")];
  for(const v of variants){
    for(const {key,port} of portNames){
      if(key.length<4) continue;
      if(v===key||v.startsWith(key+" ")||(" "+v+" ").includes(" "+key+" "))
        return {port,declared};
    }
  }
  return null;
}
/* ETA dichiarata via AIS (formato "MM-DD HH:MM", senza anno): mostrata
   solo se futura e recente, altrimenti è quasi certamente vecchia. */
function declaredEtaText(eta){
  const m=String(eta??"").match(/^(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if(!m) return "";
  const now=new Date();
  let d=new Date(now.getFullYear(),+m[1]-1,+m[2],+m[3],+m[4]);
  if(d-now < -180*86400000) d=new Date(now.getFullYear()+1,+m[1]-1,+m[2],+m[3],+m[4]);
  const diff=d-now;
  if(diff < -12*3600000 || diff > 45*86400000) return "";
  return ` · ETA dichiarata <strong>${d.toLocaleDateString("it-IT",{day:"numeric",month:"short"})} ${d.toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})}</strong>`;
}
function drawShipRoute(s,port,layer=routeLayer){
  layer.clearLayers();
  const shift=360*Math.round((map.getCenter().lng-(s.lon+port.lon)/2)/360);
  const pts=greatCirclePoints(s.lat,s.lon+shift,port.lat,port.lon+shift);
  L.polyline(pts,{renderer:canvasRenderer,color:settings.accent,weight:2.5,opacity:.85,dashArray:"6 7"}).addTo(layer);
  L.circleMarker([port.lat,port.lon+shift],{renderer:canvasRenderer,radius:4,color:settings.accent,weight:2,fillColor:"#0b1526",fillOpacity:1,opacity:1}).addTo(layer);
}
function renderShipRoute(s){
  const el=$("#shipRouteInfo"); if(!el) return null;
  const res=resolveDestination(s.destination);
  const distKm=res?angKm(s.lat,s.lon,res.port.lat,res.port.lon):NaN;
  if(!res||distKm>20000){ /* non risolvibile, sporca o incoerente: non inventare */
    routeLayer.clearLayers(); selectedShipRoute=null;
    el.innerHTML=s.category==="militari"
      ? `<span class="route route-muted">Rotta non disponibile</span><br><small>Per le navi militari la destinazione non è pubblica: non è possibile sapere che rotta abbia.</small>`
      : `<span class="route route-muted">Destinazione non disponibile</span><br><small>La nave non dichiara una destinazione riconoscibile via AIS.</small>`;
    return null;
  }
  const {port,declared}=res;
  selectedShipRoute={mmsi:String(s.mmsi),port,lat:s.lat,lon:s.lon};
  const sog=Number(s.sog);
  let etaText="";
  if(distKm>=15 && Number.isFinite(sog) && sog>=2){
    const hours=distKm/(sog*1.852);
    const eta=hours<1?"meno di 1 h":hours<48?`circa ${Math.round(hours)} h`:`circa ${(hours/24).toFixed(1).replace(".",",")} giorni`;
    etaText=` · arrivo stimato <strong>${eta}</strong> a velocità attuale`;
  }
  if(distKm<15){
    routeLayer.clearLayers();
    L.circleMarker([port.lat,port.lon],{renderer:canvasRenderer,radius:4,color:settings.accent,weight:2,fillColor:"#0b1526",fillOpacity:1,opacity:1}).addTo(routeLayer);
    el.innerHTML=`<span class="route">→ ${esc(port.name)}${port.locode?` (${esc(port.locode)})`:""}</span><br>
      Destinazione dichiarata via AIS: <strong>${esc(declared)}</strong> · già in zona porto (${Math.round(distKm)} km)${declaredEtaText(s.eta)}`;
    return port;
  }
  drawShipRoute(s,port);
  el.innerHTML=`<span class="route">→ ${esc(port.name)}${port.locode?` (${esc(port.locode)})`:""}</span><br>
    Destinazione dichiarata via AIS: <strong>${esc(declared)}</strong> · distanza in linea retta <strong>${Math.round(distKm).toLocaleString("it-IT")} km</strong>${etaText}${declaredEtaText(s.eta)}
    <br><small>Curva stimata verso il porto dichiarato: non è il percorso reale (canali, rotte obbligate e soste lo allungano).</small>`;
  return port;
}
function showShip(s){
  const token=++detailToken;
  selected={kind:"ship",id:String(s.mmsi)}; selectedRoute=null; selectedShipRoute=null; detailOpenSince=Date.now();
  routeLayer.clearLayers();
  $("#detailBody").innerHTML=`<h2>${icon("ship","ic-detail ship")}${esc(s.name||("MMSI "+s.mmsi))}</h2>
    ${categoryLine(shipCats[s.category].label)}
    <p>${s.vesselType?esc(s.vesselType)+" · ":""}MMSI ${esc(s.mmsi)}${s.imo?" · IMO "+esc(s.imo):""}</p>
    ${famousLine(famousShip(s))}
    <p>Velocità: <strong>${fmtSpeed(Number(s.sog),1)}</strong>
    · Rotta: <strong>${Number.isFinite(s.cog)?Math.round(s.cog)+"°":"—"}</strong></p>
    ${countryLine("Bandiera", shipCountry(s))}
    ${distanceText(s.lat,s.lon)}<div id="shipPhoto"></div><p id="shipRouteInfo"></p><p><a class="ship-photo-link" href="https://www.vesselfinder.com/vessels/details/${encodeURIComponent(s.mmsi)}" target="_blank" rel="noopener">${icon("image","ic-sm")}Foto della nave su VesselFinder</a></p><p>Fonte: ${esc(s.source||"AIS")}${s.positionAt?" · posizione "+esc(new Date(s.positionAt).toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})):""}</p>
    ${detailActionsHtml("ship",String(s.mmsi),s.name||("MMSI "+s.mmsi))}`;
  openDetailPanel();
  bindDetailActions("ship",String(s.mmsi),s.name||("MMSI "+s.mmsi));
  drawTrail("ship",String(s.mmsi));
  loadShipPhoto(s, token);
  renderShipRoute(s);
}

/* ---------- Diagnostica e auto-recupero (build 20261230c) ----------
   Se dopo 8 s in area ci sono 0 mezzi (o mezzi presenti ma tutti
   nascosti dai filtri), WAVRadar avvisa senza toccare i filtri utente
   (build h); se non arriva nulla svuota cache/cooldown fonti e riprova con le
   rotte riordinate per salute. Massimo un recupero ogni 30 s. */
let lastRecoveryAt = 0, watchdogTimer = null;
function activeSet(){ return mode==="voli" ? activeFlights : mode==="navi" ? activeShips : activeSats; }
function catsSet(){ return mode==="voli" ? flightCats : mode==="navi" ? shipCats : satCats; }
function resetFilters(reason){
  /* Build h: MAI azzerare i filtri in automatico (zoom/refresh/watchdog).
     Solo azione esplicita dell'utente dal pulsante in Filtri. */
  if(reason !== "manuale") return false;
  const act = activeSet(), cats = catsSet();
  const keys = Object.keys(cats).filter(k=>k!=="starlink"); /* Starlink solo su accensione esplicita */
  const hidden = keys.filter(k=>!act.has(k)).length;
  if(!hidden) return false;
  for(const k of keys) act.add(k);
  document.querySelectorAll("#flightFilters button,#shipFilters button,#satFilters button")
    .forEach(b=>{ if(b.dataset.key!=="starlink") b.classList.remove("off"); });
  saveFilters(); updateHidden(); forceNextCount = true; renderMarkers(true);
  setStatus(`Filtri azzerati (${hidden} categorie erano nascoste): mostro tutti i mezzi`);
  return true;
}
function renderDiagnostics(){
  try{ renderDiagnosticsInner(); }catch(e){ /* mai far esplodere la diagnostica */ }
}
function renderDiagnosticsInner(){
  const el = document.querySelector("#diagBody");
  if(!el || document.querySelector("#panel")?.classList.contains("closed")) return;
  const mem = mode==="voli" ? flights.size : mode==="navi" ? ships.size : satellites.size;
  const inAreaAll = countInArea(false), inAreaShown = countInArea(true);
  const act = activeSet(), cats = catsSet();
  const hiddenCats = Object.keys(cats).filter(k=>!act.has(k));
  const c = map.getCenter();
  const ago = t => t ? Math.max(0,Math.round((Date.now()-t)/1000))+" s fa" : "mai";
  const srcLines = [...diag.sources.entries()].map(([name,d])=>{
    const cd = sourceCooldown.get(name)?.until||0;
    const state = cd>Date.now() ? `in pausa limite richieste (${Math.ceil((cd-Date.now())/1000)} s)`
      : d.lastOkAt && (!d.lastErrAt || d.lastOkAt>=d.lastErrAt)
        ? `ok ${ago(d.lastOkAt)}${d.ms!==undefined?` · ${d.ms} ms`:""}${d.count!==undefined?` · ${d.count} mezzi`:""}`
        : `errore ${ago(d.lastErrAt)} · ${d.lastErr||""}`;
    return `<div class="diag-src"><span>${esc(name)}</span><span>${esc(state)}</span></div>`;
  }).join("");
  el.innerHTML =
    `<div>Build <strong>${BUILD}</strong> · modalità ${mode} · attivo · zoom ${map.getZoom()} · centro ${c.lat.toFixed(2)}, ${c.lng.toFixed(2)}</div>`+
    `<div>Mezzi in memoria <strong>${mem}</strong> · in quest'area <strong>${inAreaAll}</strong> · mostrati coi filtri <strong>${inAreaShown}</strong></div>`+
    `<div>Disegno: canvas <strong>${diag.draw.canvasW}×${diag.draw.canvasH}</strong> · sagome ultimo frame <strong>${diag.draw.drawn}</strong> · cap <strong>${diag.draw.cap}</strong> · sprite ${diag.draw.spriteOff?"disattivati (fallback diretto)":"attivi"} · fallback ${diag.draw.fallbacks}${diag.draw.error?` · ultimo errore disegno: ${esc(diag.draw.error)}`:""}</div>`+
    `<div>Filtri nascosti: ${hiddenCats.length ? esc(hiddenCats.map(k=>cats[k].label).join(", ")) : "nessuno"} · ultimo refresh ${ago(diag.lastRefreshAt)} · ultima fonte ok ${ago(diag.lastOkAt)} · recuperi automatici ${diag.recoveries}</div>`+
    (srcLines || `<div>Nessuna fonte ancora interrogata.</div>`)+
    (diag.errors.length ? `<div class="diag-err">Errori JS: ${diag.errors.map(esc).join(" · ")}</div>` : "");
}
function armWatchdog(gen){
  clearTimeout(watchdogTimer);
  watchdogTimer = setTimeout(()=>{
    if(gen !== refreshGen || document.hidden || mode==="satelliti") return;
    const all = countInArea(false), shown = countInArea(true);
    if(shown > 0) return;
    if(all > 0){ /* mezzi ci sono ma i filtri utente li nascondono: avvisa, non azzerare */
      setStatus(`Nessun mezzo visibile coi filtri attivi in quest'area (${all} nascosti dai filtri): apri Filtri per cambiarli`);
      return;
    }
    if(Date.now() - lastRecoveryAt < 30000) return;
    lastRecoveryAt = Date.now(); diag.recoveries++;
    fetchCache.clear(); sourceCooldown.clear(); emptyRetries = 0;
    gesturing = false;
    vehicleOverlay.canvas.style.opacity = "1";
    weatherOverlay.canvas.style.opacity = String(settings.weatherOpacity);
    setStatus("Nessun mezzo ricevuto: riprovo con altre rotte delle fonti…");
    renderDiagnostics();
    refresh();
  }, 8000);
}

/* ---------- Refresh intelligente ---------- */
function refreshInterval(){ const z=map.getZoom(); return z<=3?60000 : z<=6?35000 : 18000; }
async function refresh(){
  if(document.hidden) return;
  if(mode==="satelliti"){ await refreshSatellites(); checkFavorites(); tryOpenPending(); return; }
  const gen = ++refreshGen;
  diag.refreshes++; diag.lastRefreshAt = Date.now(); armWatchdog(gen);
  if(refreshCtl) refreshCtl.abort(); /* annulla le fetch obsolete */
  refreshCtl = new AbortController();
  const signal = refreshCtl.signal;
  renderMarkers(); /* dati in cache subito a schermo */
  setStatus(countInArea() ? `${countInArea()} ${mode==="voli"?"aerei":"navi"} in quest'area · aggiorno…` : (mode==="voli" ? "Caricamento aerei in quest'area…" : "Caricamento navi in quest'area…"));
  try{
    const result = await (mode==="voli" ? loadFlights(signal) : loadShips(signal));
    if(gen !== refreshGen || signal.aborted) return;
    forceNextCount = true;
    renderMarkers(true); /* aggiorna solo i marker: mai ricentrare la mappa qui */
    checkFavorites(); tryOpenPending();
    const now=new Date().toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
    /* Conteggio NELL'AREA VISIBILE, coerente col contatore in alto: prima
       lo status diceva "in quest'area 40 aerei" (totale in memoria) mentre il
       contatore mostrava 0 dopo un pan in area nuova. */
    const inArea = countInArea();
    const allInArea = countInArea(false);
    if(allInArea > 0 && inArea === 0){
      /* Build h: zoom/refresh non azzerano MAI i filtri utente. */
      emptyRetries = 0;
      setStatus(`Nessun mezzo visibile coi filtri attivi in quest'area (${allInArea} nascosti dai filtri): apri Filtri per cambiarli`);
    } else if(!allInArea){
      /* Area vuota: stato ONESTO (build z). Se le fonti hanno dato
         errore/limite richieste lo diciamo, invece di uno 0 muto o un
         "aggiornato" a vuoto; retry con backoff (8/16/32/60 s) per non
         prolungare il rate-limit martellando ogni 5 s. */
      const limited = result && result.errors > 0 && !result.ok;
      const wait = Math.min(8000 * Math.pow(2, emptyRetries), 60000);
      setStatus(limited
        ? `Fonti ${mode==="voli"?"voli":"navi"} al limite di richieste · riprovo tra ${Math.round(wait/1000)} s`
        : (mode==="voli" ? "Caricamento aerei in quest'area…" : "Caricamento navi in quest'area…"));
      if(emptyRetries < 6){ emptyRetries++; scheduleRefresh(wait); }
      else { emptyRetries = 0; armRefreshTimer(); }
    } else {
      emptyRetries = 0;
      /* Build h: stato che spiega perche un mezzo sopra la testa puo
         non vedersi: categorie nascoste dai filtri e distanza del
         mezzo mostrato piu vicino alla posizione GPS. */
      let extra = "";
      if(mode==="voli"){
        const hiddenN = Object.keys(flightCats).filter(k=>!activeFlights.has(k)).length;
        if(hiddenN) extra += ` · ${hiddenN} categorie nascoste dai Filtri`;
        if(userLatLng){
          let bestKm = Infinity;
          for(const a of flights.values())
            if(activeFlights.has(a.category))
              bestKm = Math.min(bestKm, haversineKm(userLatLng[0],userLatLng[1],a.lat,a.lon));
          extra += Number.isFinite(bestKm)
            ? (bestKm <= 25 ? ` · aereo piu vicino ${bestKm.toFixed(0)} km da te`
                            : ` · nessun aereo entro 25 km da te nelle fonti (piu vicino ${bestKm.toFixed(0)} km)`)
            : " · nessun aereo vicino a te nelle fonti";
        }
      }
      setStatus(`Aggiornato ${now} · ${inArea} ${mode==="voli" ? "aerei" : "navi"} in area` + (mode==="voli" && coverageLoaded < coverageTotal ? ` · copertura ${coverageLoaded}/${coverageTotal}…` : "") + extra);
    }
  }catch(e){ /* abort: un refresh più nuovo è già partito */ }
  finally{ if(gen===refreshGen && !emptyRetries) armRefreshTimer(); }
}
function armRefreshTimer(){
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(()=>{
    /* Sospensione automatica: scheda nascosta o dettaglio aperto da più di 20 s. */
    if(document.hidden || (detailOpenSince && Date.now()-detailOpenSince > 20000)){ armRefreshTimer(); return; }
    refresh();
  }, refreshInterval());
}
function scheduleRefresh(delay=700){
  clearTimeout(moveDebounce);
  moveDebounce = setTimeout(()=>{ if(!document.hidden) refresh(); }, delay);
}
/* Gesti (build t): durante pan i canvas overlay piu grandi dello
   schermo traslano col pane Leaflet insieme alla geografia; NESSUN
   ridisegno/ri-ancoraggio a meta gesto, anche se arrivano dati nuovi
   (rinviati a moveend). Durante lo zoom Leaflet SCALA il
   pane: sagome enormi/sfocate a metà pinch (video). Quindi overlay
   nascosti durante lo zoom e ridisegnati nitidi a fine gesto;
   contatore congelato per tutto il gesto, aggiornato una volta dopo. */
let gestureEndTimer = null, gestureSafetyTimer = null;
function armGestureSafety(){
  clearTimeout(gestureSafetyTimer);
  gestureSafetyTimer = setTimeout(()=>{
    /* Sblocca solo se la mappa e davvero ferma da oltre 900 ms: un
       trascinamento lungo non deve far ridisegnare i veicoli a meta
       gesto (slittamento video), ma un moveend perso non deve lasciare
       contatore e canvas congelati. */
    if(Date.now()-lastMapMoveAt < 900){ armGestureSafety(); return; }
    mapMoveDepth = 0; gesturing = false; zooming = false; gestureShapeSize = null; gestureCap = null;
    vehicleOverlay.canvas.style.opacity = "1"; weatherOverlay.canvas.style.opacity = String(settings.weatherOpacity);
    map.getPane("labelsPane").style.opacity = "1";
    forceNextCount = true; renderMarkers(true); drawWeather();
  }, 1000);
}
map.on("movestart zoomstart", ()=>{ gesturing = true; clearTimeout(gestureEndTimer);
  mapMoveDepth++; lastMapMoveAt = Date.now(); armGestureSafety(); });
let gestureDrawQueued = false;
map.on("move zoom", ()=>{ lastMapMoveAt = Date.now();
  if(gestureDrawQueued) return; gestureDrawQueued = true;
  requestAnimationFrame(()=>{ gestureDrawQueued = false;
    followOverlayTransform(weatherOverlay);
    if(zooming){
      /* Build g: veicoli nascosti per tutto lo zoom, nessun
         ridisegno a meta pinch. Ricompaiono a zoomend, ridisegnati
         alla dimensione corretta del nuovo livello. */
      vehicleOverlay.canvas.style.opacity = "0";
      return;
    }
    const v = followOverlayTransform(vehicleOverlay, false);
    /* Pan oltre il margine pre-disegnato: un solo ri-ancoraggio con
       ridisegno (campione geografico stabile), poi si continua in
       sola traslazione. */
    const {size} = overlayGeometry(vehicleOverlay);
    if(Math.abs(v.dx) > size.x*vehicleOverlay.pad*0.85 || Math.abs(v.dy) > size.y*vehicleOverlay.pad*0.85){
      drawVehicles(true, true); drawWeather(true);
    }
  });
});
map.on("zoomstart", ()=>{ zooming = true;
  if(gestureShapeSize === null){ gestureShapeSize = shapeSize(); gestureCap = drawCap(); }
  /* Build g: veicoli nascosti con dissolvenza breve durante lo
     zoom (anche etichette nascoste per non sdoppiarsi). */
  vehicleOverlay.canvas.style.opacity = "0";
  weatherOverlay.canvas.style.opacity = String(settings.weatherOpacity);
  map.getPane("labelsPane").style.opacity = "0";
});
let moveEndQueued = false;
map.on("moveend zoomend", e=>{
  if(e.type === "zoomend"){ zooming = false;
    gestureShapeSize = null; gestureCap = null; /* fine pinch: misura del nuovo zoom */
    map.getPane("labelsPane").style.opacity = "1";
    /* Build g: ridisegna subito alla dimensione del nuovo zoom e
       fai ricomparire i veicoli appena Matteo molla. */
    drawVehicles(false, true);
    vehicleOverlay.canvas.style.opacity = "1"; }
  mapMoveDepth = Math.max(0, mapMoveDepth-1); lastMapMoveAt = Date.now();
  syncLabels();
  if(!zooming){
    vehicleOverlay.canvas.style.opacity = "1";
    weatherOverlay.canvas.style.opacity = String(settings.weatherOpacity);
  }
  emptyRetries = 0;              /* nuova area: nuovi tentativi di caricamento */
  /* Coalescenza (build q): moveend e zoomend arrivano in coppia e in
     inerzia si ripetono: un solo ridisegno per frame, meteo/notte
     nel frame successivo cosi il gesto non si inceppa a fine pinch
     con migliaia di aerei. Durante il gesto zero ridisegni overlay:
     i canvas ancorati seguono la mappa gratis. */
  if(!moveEndQueued){
    moveEndQueued = true;
    const run = ()=>{ moveEndQueued = false;
      if(overlayGestureActive()){ overlayDrawDeferred = true; return; }
      overlayDrawDeferred = false;
      drawVehicles(false, true); /* fine gesto: ridisegno nitido, contatore ancora congelato */
      requestAnimationFrame(()=>{ if(!overlayGestureActive()){ drawWeather(true); drawDayNight(); } });
      setTimeout(()=>{ if(!overlayGestureActive()){ drawWeather(true); drawDayNight(); } }, 350);
    };
    requestAnimationFrame(run); setTimeout(()=>{ if(moveEndQueued) run(); }, 120);
  }
  /* Contatore: resta congelato durante tutto il gesto (inclusa inerzia e
     moveend ripetuti) e si aggiorna UNA volta, 400 ms dopo l'ultimo
     movimento. Prima si sbloccava al primo moveend e poi saltava a ogni
     merge dati del refresh successivo. */
  clearTimeout(gestureEndTimer);
  gestureEndTimer = setTimeout(()=>{ if(overlayGestureActive()) return;
    gesturing = false; forceNextCount = true; renderMarkers(true); }, 400);
  scheduleRefresh(700);          /* nuovi dati solo quando smetti di muoverti */
  if(mode==="satelliti" && activeSats.has("starlink")) maybeResampleStarlink();
  if(weatherNeedsReload()) scheduleWeather(400);
});
document.addEventListener("visibilitychange", ()=>{
  if(document.hidden){ clearTimeout(refreshTimer); if(refreshCtl) refreshCtl.abort(); }
  else scheduleRefresh(150);
});
/* Build h: riapertura da Home/cache iOS (pageshow bfcache): refresh
   immediato, mai dati vecchi di minuti all'apertura. */
window.addEventListener("pageshow", e=>{ if(e.persisted) scheduleRefresh(100); });

/* ---------- Ricerca ---------- */
async function search(){
  const q=$("#search").value.trim(); if(!q) return;
  const ql=q.toLowerCase();
  if(mode==="voli"){
    const f=[...flights.values()].find(a=>(a.flight||"").trim().toLowerCase()===ql||(a.r||"").toLowerCase()===ql||a.hex.toLowerCase()===ql);
    if(f){ map.setView([f.lat,f.lon],Math.max(map.getZoom(),7)); showFlight(f); setPanel(false); return; }
    setStatus(`Nessun volo trovato per “${q}” nell'area caricata`); return;
  }
  if(mode==="satelliti"){
    const sat=[...satellites.values()].find(x=>(x.name||"").toLowerCase().includes(ql)||String(x.norad)===q);
    if(sat){ map.setView([sat.lat,sat.lon],Math.max(map.getZoom(),3)); showSat(sat); setPanel(false); return; }
    setStatus(`Nessun satellite trovato per “${q}”`); return;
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
        ship.category=shipCategory(ship.type, ship.vesselType); ships.set(String(ship.mmsi),ship);
        map.setView([ship.lat,ship.lon],8); showShip(ship); setPanel(false); return;
      }
    }
  }catch(e){}
  setStatus(`Nessuna nave trovata per “${q}” nell'area caricata`);
}
$("#searchBtn").onclick=search;
$("#search").addEventListener("keydown",e=>{ if(e.key==="Enter") search(); });

/* ---------- Posizione utente: punto + cono direzione (build i) ----------
   Come Dov'e/Mappe: punto blu con cono che mostra dove stai guardando.
   Direzione da bussola (DeviceOrientation, su iOS permesso al tocco)
   o, in movimento, dalla rotta GPS. Pulsante posizione: primo tocco
   centra e segue in modalita navigatore (mappa ruotata direzione su),
   secondo tocco spegne e raddrizza. Trascinare la mappa spegne il segui. */
let userHeading = null, compassHeading = null, followMe = false, navBearing = 0;
let compassState = "idle", compassWatchTimer = null, lastUserPos = null;
let coneEl = null, headingRaf = null, absoluteOrientationSeen = false;
function normalizeHeading(next){
  return isFinite(next) ? ((next%360)+360)%360 : null;
}
function screenAngle(){
  const a = (screen.orientation && typeof screen.orientation.angle==="number") ? screen.orientation.angle
    : (typeof window.orientation==="number" ? window.orientation : 0);
  return ((a%360)+360)%360;
}
function compassHeadingFromEvent(e){
  let h = null;
  if(typeof e.webkitCompassHeading==="number" && e.webkitCompassHeading>=0) h = e.webkitCompassHeading;
  else if(typeof e.alpha==="number" && (e.absolute || /iPhone|iPad|iPod/.test(navigator.userAgent||""))) h = 360 - e.alpha;
  if(h===null || !isFinite(h)) return null;
  /* In landscape la bussola va corretta con la rotazione schermo. */
  return ((h + screenAngle())%360+360)%360;
}
function applyHeading(){
  const h = compassHeading!==null ? compassHeading : userHeading;
  if(!coneEl || !coneEl.isConnected){
    const el = userMarker && userMarker.getElement && userMarker.getElement();
    coneEl = el ? el.querySelector(".user-cone") : null;
  }
  if(coneEl) coneEl.style.transform = h===null ? "translate(-50%,-100%) scale(0)" :
    `translate(-50%,-100%) rotate(${followMe ? 0 : h}deg)`;
  if(followMe && h!==null){
    navBearing = h;
    map.getContainer().style.transform = `rotate(${-h}deg) scale(1.45)`;
  }
  startHeadingLoop();
}
function startHeadingLoop(){
  if(headingRaf!==null || (compassHeading===null && userHeading===null)) return;
  const tick = ()=>{
    headingRaf = null;
    /* Ultimo heading applicato a ogni frame del display: niente
       throttle, smoothing o transizione CSS tra bussola e cono. */
    const h = compassHeading!==null ? compassHeading : userHeading;
    if(h===null) return;
    if(!coneEl || !coneEl.isConnected){
      const el = userMarker && userMarker.getElement && userMarker.getElement();
      coneEl = el ? el.querySelector(".user-cone") : null;
    }
    if(coneEl) coneEl.style.transform =
      `translate(-50%,-100%) rotate(${followMe ? 0 : h}deg)`;
    if(followMe){
      navBearing = h;
      map.getContainer().style.transform = `rotate(${-h}deg) scale(1.45)`;
    }
    if(!document.hidden) headingRaf = requestAnimationFrame(tick);
  };
  headingRaf = requestAnimationFrame(tick);
}
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) startHeadingLoop(); });
function setFollowMe(on){
  followMe = on;
  const btn = $("#locateBtn");
  btn.classList.toggle("active", on);
  btn.title = on ? "Segui posizione attivo: tocca per spegnere" : "Centra e segui la mia posizione";
  document.body.classList.toggle("nav-mode", on);
  if(!on){ map.getContainer().style.transform = ""; navBearing = 0; }
  else if(userLatLng) map.panTo(userLatLng, {animate:true});
  applyHeading();
  if(on) setStatus(compassHeading!==null
    ? "Modalita navigatore: cono blu = dove punta il telefono"
    : "Modalita navigatore: in attesa bussola, cono blu appena arriva la direzione");
}
function enableCompass(){
  /* Chiamata DIRETTA nel tocco: su iOS requestPermission richiede il
     gesto utente; niente await prima di invocarla. */
  let perm = null;
  try{
    if(typeof DeviceOrientationEvent!=="undefined" &&
       typeof DeviceOrientationEvent.requestPermission==="function"){
      perm = DeviceOrientationEvent.requestPermission();
    }
  }catch(e){ perm = Promise.reject(e); }
  const start = ()=>{
    if(!enableCompass._on){
      enableCompass._on = true;
      window.addEventListener("deviceorientationabsolute", onOrientation, true);
      window.addEventListener("deviceorientation", onOrientation, true);
    }
    compassState = "waiting";
    clearTimeout(compassWatchTimer);
    compassWatchTimer = setTimeout(()=>{
      if(compassHeading===null && compassState==="waiting"){
        compassState = "nodata";
        setStatus("Bussola senza dati: muoviti e uso la direzione GPS; se resta ferma, controlla Impostazioni iPhone > Safari > Movimento e orientamento");
      }
    }, 3000);
  };
  if(perm){
    return perm.then(r=>{
      if(r==="granted"){ start(); setStatus("Bussola autorizzata: gira il telefono, il cono blu mostra dove punta"); return true; }
      compassState = "denied";
      setStatus("Bussola negata: il cono usa la direzione GPS quando ti muovi. Per la bussola: Impostazioni iPhone > Safari > Movimento e orientamento");
      return false;
    }).catch(()=>{
      compassState = "error";
      setStatus("Bussola non disponibile qui: il cono usa la direzione GPS quando ti muovi");
      return false;
    });
  }
  if(typeof DeviceOrientationEvent==="undefined"){
    compassState = "unsupported";
    setStatus("Bussola non supportata: il cono usa la direzione GPS quando ti muovi");
    return Promise.resolve(false);
  }
  start();
  return Promise.resolve(true);
}
function onOrientation(e){
  /* Se arriva l'evento assoluto, ignora il duplicato relativo: i due
     alpha possono differire e far saltare/fermare apparentemente il cono. */
  if(e.type==="deviceorientationabsolute") absoluteOrientationSeen = true;
  else if(absoluteOrientationSeen && typeof e.webkitCompassHeading!=="number") return;
  const h = compassHeadingFromEvent(e);
  if(h===null) return;
  const first = compassHeading===null;
  compassHeading = normalizeHeading(h);
  compassState = "active";
  clearTimeout(compassWatchTimer);
  applyHeading();
  if(first) setStatus("Bussola attiva: il cono blu mostra dove punta il telefono");
}
map.on("dragstart", ()=>{ if(followMe) setFollowMe(false); });

function locate(center=false){
  if(!navigator.geolocation){ setStatus("Geolocalizzazione non supportata"); return; }
  if(locateWatch!==null && !center) return;
  if(locateWatch!==null) navigator.geolocation.clearWatch(locateWatch);
  locateWatch = navigator.geolocation.watchPosition(pos=>{
    userLatLng=[pos.coords.latitude,pos.coords.longitude];
    if(!userMarker){
      userMarker=L.marker(userLatLng,{icon:L.divIcon({className:"vehicle-icon user-icon",html:'<div class="user-cone"></div><div class="user-dot"></div>',iconSize:[18,18],iconAnchor:[9,9]}),zIndexOffset:1000}).addTo(map);
      userCircle=L.circle(userLatLng,{renderer:canvasRenderer,radius:pos.coords.accuracy||0,color:"#2f8cff",weight:1,fillOpacity:.08}).addTo(map);
    } else { userMarker.setLatLng(userLatLng); userCircle.setLatLng(userLatLng).setRadius(pos.coords.accuracy||0); }
    if(typeof pos.coords.heading==="number" && pos.coords.heading>=0 &&
       (pos.coords.speed||0) > 0.5) userHeading = normalizeHeading(pos.coords.heading);
    else if(lastUserPos){
      const dy=(userLatLng[0]-lastUserPos[0])*111320;
      const dx=(userLatLng[1]-lastUserPos[1])*111320*Math.cos(userLatLng[0]*Math.PI/180);
      if(Math.hypot(dx,dy)>6) userHeading = normalizeHeading((Math.atan2(dx,dy)*180/Math.PI+360)%360);
    }
    lastUserPos = userLatLng.slice();
    applyHeading();
    if(center){ map.setView(userLatLng,Math.max(map.getZoom(),9)); center=false; }
    else if(followMe) map.panTo(userLatLng, {animate:true, duration:0.5});
    if(visibleFlightsOnly) renderVisibleFlightsList(true);
    /* Build h: alla prima posizione GPS ricarica subito attorno a te
       (prima il primo giro partiva senza posizione e il mezzo sopra
       la testa arrivava solo al refresh successivo, 18-60 s dopo). */
    if(!locate._firstFix){ locate._firstFix = true; if(mode==="voli") scheduleRefresh(100); }
  },err=>setStatus("Posizione non disponibile: controlla il permesso"),
  {enableHighAccuracy:true,maximumAge:5000,timeout:15000});
}
$("#locateBtn").onclick=()=>{
  if(followMe){ setFollowMe(false); return; }
  enableCompass(); /* permesso bussola iOS: invocato nel gesto, senza await */
  if(userLatLng){ map.setView(userLatLng,Math.max(map.getZoom(),13)); setFollowMe(true); }
  else { locate(true); setFollowMe(true); }
};
locate(false);


/* Ridimensionamento/rotazione: canvas alla nuova misura e ridisegno.
   visualViewport copre le barre del browser in-app che compaiono/
   scompaiono cambiando l'altezza utile senza un vero resize. */
map.on("resize", ()=>{ sizeOverlays(); renderMarkers(); drawWeather(); drawDayNight(true); });
let viewportTimer = null;
const onViewportChange = ()=>{
  clearTimeout(viewportTimer);
  viewportTimer = setTimeout(()=>{ map.invalidateSize(); sizeOverlays(); renderMarkers(); drawWeather(); drawDayNight(true); }, 150);
};
window.addEventListener("orientationchange", onViewportChange);
if(window.visualViewport) window.visualViewport.addEventListener("resize", onViewportChange);

/* init in fondo, dopo il modulo build x */

/* ---------- Build x: scia, foto, satelliti, condividi, playlist ----------
   Tutto pigro/modulare: foto solo all'apertura scheda, elementi orbitali
   solo entrando in modalità Satelliti, libreria QR solo premendo
   Condividi. Niente peso all'avvio per funzioni non usate. */

/* --- Scia: storico posizioni in sessione del mezzo selezionato ---
   Registrata per i mezzi caricati (punto solo se spostato abbastanza e
   non più di uno ogni 20 s, max 80 punti/mezzo, potatura oltre 45 min
   e oltre 4000 mezzi): memoria contenuta anche con migliaia di aerei. */
const trailStore = new Map();
function recordTrail(kind, id, lat, lon){
  if(!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const key = kind+":"+id, now = Date.now();
  let pts = trailStore.get(key);
  if(!pts){
    if(trailStore.size > 4000){ /* pota i più vecchi */
      let n = 0; for(const k of trailStore.keys()){ trailStore.delete(k); if(++n >= 800) break; }
    }
    pts = []; trailStore.set(key, pts);
  }
  const last = pts[pts.length-1];
  if(last && now-last.t < 20000) { last.lat = lat; last.lon = lon; return; }
  if(last && Math.abs(last.lat-lat) < 0.002 && Math.abs(last.lon-lon) < 0.002) return;
  pts.push({lat, lon, t:now});
  while(pts.length > 80 || (pts.length && now-pts[0].t > 45*60*1000)) pts.shift();
}
function drawTrail(kind, id, layer=trailLayer){
  layer.clearLayers();
  const pts = trailStore.get(kind+":"+id) || [];
  if(pts.length < 2) return;
  const color = kind==="ship" ? "#38d6e8" : settings.accent;
  /* Segmenti con opacità crescente verso il presente: scia che sfuma. */
  for(let i=1;i<pts.length;i++){
    let dLon = pts[i].lon - pts[i-1].lon;
    if(Math.abs(dLon) > 180) continue; /* salto antimeridiano: non collegare */
    L.polyline([[pts[i-1].lat,pts[i-1].lon],[pts[i].lat,pts[i].lon]],
      {renderer:canvasRenderer, color, weight:2.2, opacity:0.12+0.55*(i/pts.length)}).addTo(layer);
  }
}

/* --- Foto aereo (pigra, solo scheda aperta) ---
   planespotters.net: CORS * verificato, ma la sua policy User-Agent
   rifiuta le richieste server/proxy (403 verificato 2026-12-29 con UA
   generico e browser via curl; il browser non può impostare UA).
   Quindi tentativo leggero con timeout e cache: se la fonte risponde
   mostra miniatura piccola con credito, altrimenti la scheda resta
   com'è, senza placeholder pesanti né attese. */
/* Tipo mancante (es. Flightradar24 senza desc/emettitore): verifica
   hexdb per hex; se risulta elicottero riclassifica categoria/sagoma/
   filtro e aggiorna la scheda, cosi foto e segnatura coincidono in
   tutto il mondo. Se hexdb dice tipo diverso da quello noto, non
   tocchiamo la foto: la registrazione puo essere riusata. */
const typeCache = new Map();
async function enrichFlightType(a, token){
  if(!a?.hex || isHelicopter(a)) return;
  const hex=String(a.hex).toLowerCase();
  let info=typeCache.get(hex);
  if(info===undefined){
    info=null;
    for(const host of ["corsproxy.link","corsproxy.site"]){
      try{ info=await fetchJson(corsProxy(host,`https://hexdb.io/api/v1/aircraft/${encodeURIComponent(hex.toUpperCase())}`),6000); break; }catch(e){}
    }
    typeCache.set(hex,info);
  }
  if(!info) return;
  const cand={t:info.ICAOTypeCode||info.icaoTypeCode||"", desc:info.Type||info.type||"", emitter:"", category:""};
  if(!isHelicopter(cand)) return;
  const cur=flights.get(hex)||a;
  cur.t=cand.t||cur.t; cur.desc=cur.desc||cand.desc;
  cur.category=isMilitaryFlight(cur) ? "elicotteri_militari" : "elicotteri";
  flights.set(hex,cur); renderMarkers();
  if(token===detailToken && selected?.id===a.hex){
    const el=$("#flightCategory"); if(el) el.innerHTML=categoryLine(flightCats[cur.category].label);
  }
}
const photoCache = new Map();
async function loadFlightPhoto(reg, token){
  const el = $("#flightPhoto"); if(!el || !reg) return;
  const key = String(reg).trim().toUpperCase();
  if(!/^[A-Z0-9-]{3,10}$/.test(key)) return;
  let photo = photoCache.get(key);
  if(photo === undefined){
    try{
      const data = await fetchJson(`https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(key)}`, 6000);
      const p = data.photos?.[0];
      photo = p ? {src:p.thumbnail?.src, link:p.link, by:p.photographer} : null; /* solo miniatura piccola: mai thumbnail_large */
    }catch(e){ photo = null; }
    photoCache.set(key, photo);
  }
  if(token !== detailToken || !photo?.src) return;
  el.innerHTML = `<figure class="flight-photo"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="Foto di ${esc(key)}" src="${esc(photo.src)}">
    <figcaption>Foto: ${esc(photo.by||"planespotters.net")} · <a href="${esc(photo.link||"https://www.planespotters.net")}" target="_blank" rel="noopener">planespotters.net</a></figcaption></figure>`;
}


/* --- Paese/nazionalità del veicolo (build 20261230e) ---
   Aerei: prefisso registrazione (e intervallo hex ICAO di riserva).
   Navi: bandiera dal MID (prime 3 cifre MMSI). Satelliti: paese/
   operatore da nome/gruppo noti. Se non determinabile: dichiarato
   non disponibile, niente inventato. Nomi paese in italiano. */
const regCountry = {"I-":"Italia","F-":"Francia","D-":"Germania","G-":"Regno Unito","EI-":"Irlanda",
 "EC-":"Spagna","PH-":"Paesi Bassi","HB-":"Svizzera","OE-":"Austria","OO-":"Belgio","LX-":"Lussemburgo",
 "SE-":"Svezia","LN-":"Norvegia","OY-":"Danimarca","OH-":"Finlandia","TF-":"Islanda","CS-":"Portogallo",
 "SX-":"Grecia","TC-":"Turchia","SP-":"Polonia","OK-":"Cechia","HA-":"Ungheria","YR-":"Romania",
 "LZ-":"Bulgaria","9A-":"Croazia","YU-":"Serbia","Z3-":"Macedonia del Nord","E7-":"Bosnia ed Erzegovina",
 "4O-":"Montenegro","ZA-":"Albania","ER-":"Moldova","EW-":"Bielorussia","LY-":"Lituania","YL-":"Lettonia",
 "ES-":"Estonia","OM-":"Slovacchia","S5-":"Slovenia","9H-":"Malta","5B-":"Cipro","RA-":"Russia","RF-":"Russia",
 "UR-":"Ucraina","JA":"Giappone","HL":"Corea del Sud","VT-":"India","A6-":"Emirati Arabi Uniti","A7-":"Qatar",
 "A9C":"Bahrein","9K-":"Kuwait","HZ-":"Arabia Saudita","SU-":"Egitto","ZS-":"Sudafrica","5Y-":"Kenya",
 "ET-":"Etiopia","VH-":"Australia","ZK-":"Nuova Zelanda","ZL-":"Nuova Zelanda","9V-":"Singapore",
 "HS-":"Thailandia","9M-":"Malesia","PK-":"Indonesia","RP-":"Filippine","VN-":"Vietnam","XY-":"Myanmar",
 "S2-":"Bangladesh","4R-":"Sri Lanka","AP-":"Pakistan","EP-":"Iran","YI-":"Iraq","4X-":"Israele",
 "OD-":"Libano","JY-":"Giordania","LV-":"Argentina","CC-":"Cile","HK-":"Colombia","OB-":"Perù",
 "XA-":"Messico","XB-":"Messico","XC-":"Messico","PP-":"Brasile","PR-":"Brasile","PT-":"Brasile",
 "C-F":"Canada","C-G":"Canada","B-":"Cina"};
function flightCountry(a){
  const r=String(a.r||"").trim().toUpperCase();
  if(/^N[0-9]/.test(r)) return "Stati Uniti";
  const keys=Object.keys(regCountry).sort((x,y)=>y.length-x.length);
  for(const k of keys) if(r.startsWith(k)) return regCountry[k];
  const hex=parseInt(String(a.hex||""),16);
  if(Number.isFinite(hex)){
    const ranges=[[0x300000,0x33FFFF,"Italia"],[0x340000,0x37FFFF,"Spagna"],[0x380000,0x3BFFFF,"Francia"],
     [0x3C0000,0x3FFFFF,"Germania"],[0x400000,0x43FFFF,"Regno Unito"],[0x440000,0x447FFF,"Austria"],
     [0x448000,0x44FFFF,"Belgio"],[0x458000,0x45FFFF,"Danimarca"],[0x460000,0x467FFF,"Finlandia"],
     [0x468000,0x46FFFF,"Grecia"],[0x478000,0x47FFFF,"Norvegia"],[0x480000,0x487FFF,"Paesi Bassi"],
     [0x488000,0x48FFFF,"Polonia"],[0x490000,0x497FFF,"Portogallo"],[0x4A0000,0x4A7FFF,"Svezia"],
     [0x4B0000,0x4B7FFF,"Svizzera"],[0x4B8000,0x4BFFFF,"Turchia"],[0x4CA000,0x4CAFFF,"Irlanda"],
     [0x780000,0x7BFFFF,"Cina"],[0x800000,0x83FFFF,"India"],[0x840000,0x87FFFF,"Giappone"],
     [0xA00000,0xAFFFFF,"Stati Uniti"],[0xC00000,0xC3FFFF,"Canada"],[0xE00000,0xE3FFFF,"Argentina"],
     [0xE40000,0xE7FFFF,"Brasile"],[0x7C0000,0x7FFFFF,"Australia"]];
    for(const [lo,hi,name] of ranges) if(hex>=lo&&hex<=hi) return name;
  }
  return null;
}
const midCountry = {201:"Albania",202:"Andorra",203:"Austria",204:"Azzorre (Portogallo)",205:"Belgio",
 206:"Bielorussia",207:"Bulgaria",208:"Città del Vaticano",209:"Cipro",210:"Cipro",211:"Germania",
 212:"Cipro",213:"Georgia",214:"Moldova",215:"Malta",216:"Armenia",218:"Germania",219:"Danimarca",
 220:"Danimarca",224:"Spagna",225:"Spagna",226:"Francia",227:"Francia",228:"Francia",229:"Malta",
 230:"Finlandia",231:"Isole Fær Øer",232:"Regno Unito",233:"Regno Unito",234:"Regno Unito",
 235:"Regno Unito",236:"Gibilterra",237:"Grecia",238:"Croazia",239:"Grecia",240:"Grecia",241:"Grecia",
 242:"Marocco",243:"Ungheria",244:"Paesi Bassi",245:"Paesi Bassi",246:"Paesi Bassi",247:"Italia",
 248:"Malta",249:"Malta",250:"Irlanda",251:"Islanda",252:"Liechtenstein",253:"Lussemburgo",
 254:"Monaco",255:"Madeira (Portogallo)",256:"Malta",257:"Norvegia",258:"Norvegia",259:"Norvegia",
 261:"Polonia",262:"Montenegro",263:"Portogallo",264:"Romania",265:"Svezia",266:"Svezia",
 267:"Slovacchia",268:"San Marino",269:"Svizzera",270:"Cechia",271:"Turchia",272:"Ucraina",
 273:"Russia",274:"Macedonia del Nord",275:"Lettonia",276:"Estonia",277:"Lituania",278:"Slovenia",
 279:"Serbia",301:"Anguilla",303:"Alaska (Stati Uniti)",304:"Antigua e Barbuda",305:"Antigua e Barbuda",
 306:"Curaçao",307:"Aruba",308:"Bahamas",309:"Bahamas",310:"Bermuda",311:"Bahamas",312:"Belize",
 314:"Barbados",316:"Canada",319:"Isole Cayman",321:"Costa Rica",323:"Cuba",325:"Dominica",
 327:"Repubblica Dominicana",329:"Guadalupa (Francia)",330:"Grenada",331:"Groenlandia",332:"Guatemala",
 334:"Honduras",336:"Haiti",338:"Stati Uniti",339:"Giamaica",341:"Saint Kitts e Nevis",
 343:"Saint Lucia",345:"Messico",347:"Martinica (Francia)",348:"Montserrat",350:"Nicaragua",
 351:"Panama",352:"Panama",353:"Panama",354:"Panama",355:"Panama",356:"Panama",357:"Panama",
 358:"Porto Rico",359:"El Salvador",361:"Saint-Pierre e Miquelon",362:"Trinidad e Tobago",
 364:"Turks e Caicos",366:"Stati Uniti",367:"Stati Uniti",368:"Stati Uniti",369:"Stati Uniti",
 370:"Panama",371:"Panama",372:"Panama",373:"Panama",374:"Panama",375:"Saint Vincent e Grenadine",
 376:"Saint Vincent e Grenadine",377:"Saint Vincent e Grenadine",378:"Isole Vergini Britanniche",
 401:"Afghanistan",403:"Arabia Saudita",405:"Bangladesh",408:"Bahrein",410:"Bhutan",412:"Cina",
 413:"Cina",414:"Cina",416:"Taiwan",417:"Sri Lanka",419:"India",422:"Iran",423:"Azerbaigian",
 425:"Iraq",428:"Israele",431:"Giappone",432:"Giappone",434:"Turkmenistan",436:"Kazakistan",
 437:"Uzbekistan",438:"Giordania",440:"Corea del Sud",441:"Corea del Sud",443:"Palestina",
 445:"Corea del Nord",447:"Kuwait",450:"Libano",451:"Kirghizistan",453:"Macao",455:"Maldive",
 457:"Mongolia",459:"Nepal",461:"Oman",463:"Pakistan",466:"Qatar",468:"Siria",470:"Emirati Arabi Uniti",
 473:"Yemen",475:"Yemen",477:"Hong Kong",478:"Bosnia ed Erzegovina",501:"Terre Australi Francesi",
 503:"Australia",506:"Myanmar",508:"Brunei",510:"Micronesia",511:"Palau",512:"Nuova Zelanda",
 514:"Cambogia",515:"Cambogia",516:"Isola di Natale",518:"Isole Cook",520:"Figi",523:"Isole Cocos",
 525:"Indonesia",529:"Kiribati",531:"Laos",533:"Malesia",536:"Isole Marianne Settentrionali",
 538:"Isole Marshall",540:"Nuova Caledonia",542:"Niue",544:"Nauru",546:"Polinesia Francese",
 548:"Filippine",550:"Timor Est",553:"Papua Nuova Guinea",555:"Isole Pitcairn",557:"Isole Salomone",
 559:"Samoa",561:"Samoa Americane",563:"Singapore",564:"Singapore",565:"Singapore",566:"Singapore",
 567:"Thailandia",570:"Tonga",572:"Tuvalu",574:"Vietnam",576:"Vanuatu",577:"Vanuatu",
 578:"Wallis e Futuna",601:"Sudafrica",603:"Angola",605:"Algeria",607:"Saint Paul e Amsterdam",
 608:"Isola Ascensione",609:"Burundi",610:"Benin",611:"Botswana",612:"Repubblica Centrafricana",
 613:"Camerun",615:"Congo",616:"Comore",617:"Capo Verde",618:"Crozet",619:"Costa d'Avorio",
 620:"Comore",621:"Gibuti",622:"Egitto",624:"Etiopia",625:"Eritrea",626:"Gabon",627:"Ghana",
 629:"Gambia",630:"Guinea-Bissau",631:"Guinea Equatoriale",632:"Guinea",633:"Burkina Faso",
 634:"Kenya",635:"Kerguelen",636:"Liberia",637:"Liberia",638:"Sudan del Sud",642:"Libia",
 644:"Lesotho",645:"Mauritius",647:"Madagascar",649:"Mali",650:"Mozambico",654:"Mauritania",
 655:"Malawi",656:"Niger",657:"Nigeria",659:"Namibia",660:"Riunione",661:"Ruanda",662:"Sudan",
 663:"Senegal",664:"Seychelles",665:"Sant'Elena",666:"Somalia",667:"Sierra Leone",668:"São Tomé e Príncipe",
 669:"Eswatini",670:"Ciade",671:"Togo",672:"Tunisia",674:"Tanzania",675:"Uganda",676:"RD del Congo",
 677:"Tanzania",678:"Zambia",679:"Zimbabwe",701:"Argentina",710:"Brasile",720:"Bolivia",
 725:"Cile",730:"Colombia",735:"Ecuador",740:"Isole Falkland",745:"Guyana Francese",750:"Guyana",
 755:"Paraguay",760:"Perù",765:"Suriname",770:"Uruguay",775:"Venezuela"};
function shipCountry(s){
  const mid=parseInt(String(s.mmsi||"").slice(0,3),10);
  return midCountry[mid] || null;
}
function satCountry(sat){
  const n=String(sat.name||"").toUpperCase();
  if(/ISS|ZARYA|NAUKA|POISK/.test(n)) return "Internazionale (ISS)";
  if(/TIANGONG|TIANHE|WENTIAN|MENGTIAN/.test(n)) return "Cina";
  if(/GALILEO|GSAT/.test(n)) return "Unione Europea";
  if(/GLONASS|COSMOS.*GLONASS/.test(n)) return "Russia";
  if(/BEIDOU|BDS/.test(n)) return "Cina";
  if(/GPS|NAVSTAR/.test(n)) return "Stati Uniti";
  if(/STARLINK/.test(n)) return "Stati Uniti (SpaceX)";
  if(/IRIDIUM/.test(n)) return "Stati Uniti";
  if(/INTELSAT/.test(n)) return "Lussemburgo (Intelsat)";
  if(/SPIRE|LEMUR/.test(n)) return "Stati Uniti";
  if(/NOAA|GOES|JPSS|SUOMI|LANDSAT|TERRA|AQUA|AURA|HUBBLE|SWIFT|FERMI|CHANDRA/.test(n)) return "Stati Uniti";
  if(/METEOSAT|MSG|METOP|SENTINEL|ENVISAT|ERS/.test(n)) return "Europa (ESA/EUMETSAT)";
  if(/HIMAWARI|ALOS|JAXA|QZS|MICHIBIKI/.test(n)) return "Giappone";
  if(/INSAT|GSAT|CARTOSAT|RISAT|OCEANSAT/.test(n)) return "India";
  if(/FENGYUN|FY-|GAOFEN|YAOGAN/.test(n)) return "Cina";
  if(/KOMPSAT|GEO-KOMPSAT/.test(n)) return "Corea del Sud";
  if(/EUTELSAT|HOT BIRD/.test(n)) return "Francia (Eutelsat)";
  if(/SES-|ASTRA/.test(n)) return "Lussemburgo (SES)";
  if(/TURKSAT/.test(n)) return "Turchia";
  if(/ARABSAT/.test(n)) return "Arabia Saudita (Arabsat)";
  return null;
}
function countryLine(label, country){
  return `<p>${label}: <strong>${esc(country || "Paese non disponibile")}</strong></p>`;
}

/* --- Foto nave (pigra, solo scheda aperta) ---
   Verificato dal vivo 2026-12-30 con Origin GitHub Pages: la pagina
   VesselFinder della nave via proxy CORS pubblici risponde 200 con
   CORS * (corsproxy.link e corsproxy.site, ~52 KB) e contiene la
   foto static.vesselfinder.net/ship-photo/... (JPEG 200, CORS *,
   ~42 KB). Si estrae quell'URL, cache per MMSI, timeout breve,
   credito/link fonte. Se non c'è foto o le rotte cadono: resta il
   link esterno, niente attese né immagini inventate. */
const shipPhotoCache = new Map();
async function fetchText(url, timeout=7000){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(),timeout);
  try{
    const r=await fetch(url,{signal:c.signal});
    if(!r.ok) throw new Error("HTTP "+r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}
async function loadShipPhoto(s, token){
  const el=$("#shipPhoto"); if(!el || !s.mmsi) return;
  const key=String(s.mmsi);
  let photo=shipPhotoCache.get(key);
  if(photo===undefined){
    const page=`https://www.vesselfinder.com/vessels/details/${encodeURIComponent(key)}`;
    try{
      const html=await Promise.any([
        fetchText("https://corsproxy.link/?url="+encodeURIComponent(page)),
        fetchText("https://corsproxy.site/?url="+encodeURIComponent(page))]);
      const m=html.match(/https:\/\/static\.vesselfinder\.net\/ship-photo\/[A-Za-z0-9\-]+\/[0-9](?:\?v[0-9]+)?/);
      photo=m ? {src:m[0], link:page} : null;
    }catch(e){ photo=null; }
    shipPhotoCache.set(key, photo);
  }
  if(token!==detailToken || !photo?.src) return;
  el.innerHTML=`<figure class="ship-photo"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="Foto di ${esc(s.name||("MMSI "+key))}" src="${esc(photo.src)}">
    <figcaption>Foto: <a href="${esc(photo.link)}" target="_blank" rel="noopener">VesselFinder</a></figcaption></figure>`;
}

/* --- Foto satellite (pigra, solo scheda aperta) ---
   Wikipedia REST summary: CORS * verificato dal vivo 2026-12-30,
   miniatura Wikimedia ~330px. Solo satelliti noti mappati a una
   voce certa; per gli altri placeholder onesto, nessuna ricerca
   generica che potrebbe mostrare il satellite sbagliato. */
const satPhotoTitles = [
  [/^ISS|ZARYA|NAUKA/, "International_Space_Station", "Sito ufficiale NASA", "https://www.nasa.gov/international-space-station/"],
  [/HUBBLE/, "Hubble_Space_Telescope", "Sito ufficiale NASA", "https://science.nasa.gov/mission/hubble/"],
  [/TIANGONG|TIANHE/, "Tiangong_space_station"],
  [/NOAA/, "NOAA_(satellite)", "Sito ufficiale NOAA", "https://www.noaa.gov/satellites"],
  [/GOES/, "Geostationary_Operational_Environmental_Satellite", "Sito ufficiale NOAA", "https://www.noaa.gov/satellites"],
  [/METEOSAT|MSG/, "Meteosat", "Sito ufficiale EUMETSAT", "https://www.eumetsat.int/"],
  [/METOP/, "MetOp", "Sito ufficiale EUMETSAT", "https://www.eumetsat.int/"],
  [/SENTINEL-1/, "Sentinel-1", "Sito ufficiale Copernicus", "https://sentinels.copernicus.eu/"],[/SENTINEL-2/, "Sentinel-2", "Sito ufficiale Copernicus", "https://sentinels.copernicus.eu/"],[/SENTINEL-3/, "Sentinel-3", "Sito ufficiale Copernicus", "https://sentinels.copernicus.eu/"],
  [/GALILEO|GSAT/, "Galileo_(satellite_navigation)", "Sito ufficiale ESA", "https://www.esa.int/media/about-us/directorates/resilience-navigation-and-connectivity/navigation/galileo-satellite-navigation-constellation"],
  [/GPS|NAVSTAR/, "Global_Positioning_System", "Sito ufficiale GPS.gov", "https://www.gps.gov/"],
  [/GLONASS/, "GLONASS"],
  [/BEIDOU/, "BeiDou"],
  [/STARLINK/, "Starlink", "Sito ufficiale Starlink", "https://www.starlink.com/"],
  [/IRIDIUM/, "Iridium_satellite_constellation"],
  [/INTELSAT/, "Intelsat"],
  [/HIMAWARI/, "Himawari_8"],
  [/LANDSAT/, "Landsat_program"],
  [/TERRA/, "Terra_(satellite)"],[/AQUA/, "Aqua_(satellite)"],
  [/SWIFT/, "Neil_Gehrels_Swift_Observatory"],
  [/FERMI/, "Fermi_Gamma-ray_Space_Telescope"],
  [/CHANDRA/, "Chandra_X-ray_Observatory"],
  [/ENVISAT/, "Envisat"],
  [/SUOMI|JPSS/, "Suomi_NPP", "Sito ufficiale NOAA", "https://www.noaa.gov/satellites"]];
const satPhotoCache = new Map();
/* Link scheda satellite (build 20261230f): solo satelliti importanti
   gia mappati a una voce Wikipedia certa; link ufficiale solo dove
   verificato (NASA/ESA/NOAA/EUMETSAT/Copernicus/GPS.gov, 2026-12-30). */
function satLinksHtml(sat){
  const hit=satPhotoTitles.find(([re])=>re.test(String(sat.name||"").toUpperCase()));
  if(!hit) return "";
  const wiki="https://en.wikipedia.org/wiki/"+hit[1];
  let h=`<p class="sat-links"><a href="${esc(wiki)}" target="_blank" rel="noopener">Scheda su Wikipedia</a>`;
  if(hit[2]&&hit[3]) h+=` · <a href="${esc(hit[3])}" target="_blank" rel="noopener">${esc(hit[2])}</a>`;
  return h+"</p>";
}
async function loadSatPhoto(sat, token){
  const el=$("#satPhoto"); if(!el) return;
  const hit=satPhotoTitles.find(([re])=>re.test(String(sat.name||"").toUpperCase()));
  if(!hit){ el.innerHTML=`<p class="photo-none">Foto non disponibile per questo satellite.</p>`; return; }
  const title=hit[1];
  let photo=satPhotoCache.get(title);
  if(photo===undefined){
    try{
      const d=await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,6000);
      photo=d.thumbnail?.source ? {src:d.thumbnail.source, link:d.content_urls?.desktop?.page||("https://en.wikipedia.org/wiki/"+title)} : null;
    }catch(e){ photo=null; }
    satPhotoCache.set(title, photo);
  }
  if(token!==detailToken) return;
  el.innerHTML=photo?.src
    ? `<figure class="sat-photo"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="Foto di ${esc(sat.name)}" src="${esc(photo.src)}">
       <figcaption>Foto: <a href="${esc(photo.link)}" target="_blank" rel="noopener">Wikipedia/Wikimedia</a></figcaption></figure>`
    : `<p class="photo-none">Foto non disponibile per questo satellite.</p>`;
}

/* --- Satelliti: elementi orbitali CelesTrak + propagazione locale ---
   Fonti verificate dal vivo 2026-12-29 (Origin GitHub Pages, CORS *,
   senza chiave): CelesTrak GP JSON gruppi stations (7 KB), weather
   (30 KB), gps-ops (13 KB), science (18 KB) — geo scartato (222 KB,
   troppo pesante per telefono). wheretheiss.at 200 CORS * per la
   posizione live ISS (fallback/verifica). open-notify: solo http,
   niente CORS, timeout — scartato. Propagazione kepleriana locale
   (due corpi): posizione precisa a pochi km per orbite LEO/MEO con
   elementi freschi; aggiornamento ogni secondo, interpolato dal
   calcolo stesso. Elementi in cache localStorage 6 h. */
function drawSatShape(ctx, cat, s, color){
  const u = s/2;
  ctx.fillStyle = color; ctx.strokeStyle = "rgba(2,8,18,.85)"; ctx.lineWidth = 1.1;
  const panel = (x0,x1) => { ctx.beginPath(); ctx.rect(u*x0,-u*.62,u*(x1-x0),u*1.24); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(2,8,18,.55)"; ctx.lineWidth = .8;
    for(let i=1;i<3;i++){ const x=u*(x0+(x1-x0)*i/3); ctx.beginPath(); ctx.moveTo(x,-u*.62); ctx.lineTo(x,u*.62); ctx.stroke(); }
    ctx.strokeStyle = "rgba(2,8,18,.85)"; ctx.lineWidth = 1.1; };
  if(cat === "stazioni"){ /* stazione: traliccio lungo, pannelli alle estremità */
    panel(-1.05,-.55); panel(.55,1.05);
    ctx.fillRect(-u*.55,-u*.09,u*1.1,u*.18); ctx.strokeRect(-u*.55,-u*.09,u*1.1,u*.18);
    ctx.beginPath(); ctx.ellipse(0,0,u*.3,u*.2,0,0,7); ctx.fillStyle="#fff"; ctx.fill(); ctx.stroke();
  } else if(cat === "meteo"){ /* meteo: corpo con parabole */
    panel(-1,-.4); panel(.4,1);
    ctx.beginPath(); ctx.ellipse(0,0,u*.36,u*.5,0,0,7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,u*.62,u*.22,0.15*Math.PI,0.85*Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,-u*.62,u*.22,1.15*Math.PI,1.85*Math.PI); ctx.stroke();
  } else if(cat === "navigazione"){ /* GPS: corpo compatto, pannelli larghi, segnale */
    panel(-1.05,-.38); panel(.38,1.05);
    ctx.beginPath(); ctx.rect(-u*.36,-u*.42,u*.72,u*.84); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0,u*.75,u*.3,0.2*Math.PI,0.8*Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,u*.75,u*.52,0.2*Math.PI,0.8*Math.PI); ctx.stroke();
  } else if(cat === "starlink"){ /* Starlink: pannello piatto lungo */
    ctx.beginPath(); ctx.rect(-u*1.05,-u*.34,u*2.1,u*.68); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(2,8,18,.55)"; ctx.lineWidth = .8;
    for(let i=1;i<6;i++){ const x=-u*1.05+u*2.1*i/6; ctx.beginPath(); ctx.moveTo(x,-u*.34); ctx.lineTo(x,u*.34); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-u*1.05,0); ctx.lineTo(u*1.05,0); ctx.stroke();
    ctx.fillStyle="#fff"; ctx.beginPath(); ctx.arc(0,0,u*.16,0,7); ctx.fill();
  } else if(cat === "comunicazione"){ /* comunicazione: parabola grande */
    panel(-1,-.42); panel(.42,1);
    ctx.beginPath(); ctx.rect(-u*.34,-u*.34,u*.68,u*.68); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,u*.55,u*.55,0.15*Math.PI,0.85*Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,u*.2); ctx.lineTo(0,u*.95); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,u*.95,u*.12,0,7); ctx.fillStyle="#fff"; ctx.fill(); ctx.stroke();
  } else { /* osservazione/scienza: telescopio/sensore */
    panel(-1,-.42); panel(.42,1);
    ctx.beginPath(); ctx.moveTo(-u*.3,-u*.75); ctx.lineTo(u*.3,-u*.75); ctx.lineTo(u*.18,u*.55);
    ctx.lineTo(-u*.18,u*.55); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0,-u*.75,u*.3,u*.12,0,0,7); ctx.fillStyle="#fff"; ctx.fill(); ctx.stroke();
  }
}
const SAT_GROUPS = [
  {group:"stations", cat:"stazioni"},
  {group:"weather", cat:"meteo"},
  {group:"gps-ops", cat:"navigazione"},
  /* Completezza build y, pesi verificati dal vivo 2026-12-29 (CORS *):
     galileo 32/13 KB, glo-ops 29/12 KB, beidou 37/15 KB,
     iridium-NEXT 80/33 KB, intelsat 54/22 KB, spire 72/31 KB.
     Scartati per peso: starlink/oneweb (683 solo OneWeb, 285 KB),
     geo 550/222 KB, active 17.016/7,1 MB: niente catalogo completo. */
  {group:"galileo", cat:"navigazione"},
  {group:"glo-ops", cat:"navigazione"},
  {group:"beidou", cat:"navigazione"},
  {group:"iridium-NEXT", cat:"comunicazione"},
  {group:"intelsat", cat:"comunicazione"},
  {group:"spire", cat:"osservazione"},
  {group:"science", cat:"osservazione"},
  /* Completezza build 20261231a, conteggi CelesTrak verificati
     2026-12-31 via CSV: goes 6, resource 166, sarsat 87, argos 30,
     planet 130, visual 156, cubesat 84, amateur 97, geo 548.
     OneWeb 683 resta fuori dai gruppi sempre caricati per peso
     propagazione telefono; Starlink resta campione dedicato. */
  {group:"goes", cat:"meteo"},
  {group:"resource", cat:"osservazione"},
  {group:"sarsat", cat:"osservazione"},
  {group:"argos", cat:"osservazione"},
  {group:"planet", cat:"osservazione"},
  {group:"visual", cat:"osservazione"},
  {group:"cubesat", cat:"comunicazione"},
  {group:"amateur", cat:"comunicazione"},
  {group:"geo", cat:"comunicazione"},
  /* Build 20261231b, verificati 2026-12-31 CSV/CORS *: oneweb 683,
     kuiper 451, qianfan 275, hulianwang 266, globalstar 36,
     orbcomm 14, ses 71, eutelsat 29, telesat 17, other-comm 31,
     x-comm 58, gnss 156, military 94, radar 10, engineering 34,
     education 6. Active completo 17.026/2,5 MB resta fuori:
     propagazione telefono; Starlink resta campione dedicato. */
  {group:"oneweb", cat:"comunicazione"},
  {group:"kuiper", cat:"comunicazione"},
  {group:"qianfan", cat:"comunicazione"},
  {group:"hulianwang", cat:"comunicazione"},
  {group:"globalstar", cat:"comunicazione"},
  {group:"orbcomm", cat:"comunicazione"},
  {group:"ses", cat:"comunicazione"},
  {group:"eutelsat", cat:"comunicazione"},
  {group:"telesat", cat:"comunicazione"},
  {group:"other-comm", cat:"comunicazione"},
  {group:"x-comm", cat:"comunicazione"},
  {group:"gnss", cat:"navigazione"},
  {group:"military", cat:"osservazione"},
  {group:"radar", cat:"osservazione"},
  {group:"engineering", cat:"osservazione"},
  {group:"education", cat:"osservazione"}
];
let satTimer = null, satLoaded = false, satLoading = null, issLive = null, issLiveAt = 0;
const MU = 398600.4418, RE = 6378.137; /* km^3/s^2, raggio terrestre km */
function gmst(date){
  const jd = date.getTime()/86400000 + 2440587.5;
  const T = (jd - 2451545.0)/36525;
  let g = 280.46061837 + 360.98564736629*(jd-2451545) + 0.000387933*T*T;
  return ((g % 360) + 360) % 360 * D2R;
}
function propagateSat(el, date){
  /* Keplero a due corpi dagli elementi medi GP: n, a, E, anomalia vera,
     posizione ECI -> lat/lon con GMST, quota e velocità vis-viva. */
  const n = el.MEAN_MOTION * 2*Math.PI / 86400;         /* rad/s */
  const a = Math.cbrt(MU/(n*n));                        /* semiasse km */
  const e = el.ECCENTRICITY || 0;
  const epoch = Date.parse(el.EPOCH);
  const M = (el.MEAN_ANOMALY*D2R + n*(date.getTime()-epoch)/1000) % (2*Math.PI);
  let E = M;
  for(let i=0;i<6;i++) E = E - (E - e*Math.sin(E) - M)/(1 - e*Math.cos(E));
  const nu = Math.atan2(Math.sqrt(1-e*e)*Math.sin(E), Math.cos(E)-e);
  const r = a*(1 - e*Math.cos(E));
  const u = el.ARG_OF_PERICENTER*D2R + nu;
  const O = el.RA_OF_ASC_NODE*D2R, inc = el.INCLINATION*D2R;
  const x = r*(Math.cos(O)*Math.cos(u) - Math.sin(O)*Math.sin(u)*Math.cos(inc));
  const y = r*(Math.sin(O)*Math.cos(u) + Math.cos(O)*Math.sin(u)*Math.cos(inc));
  const z = r*(Math.sin(u)*Math.sin(inc));
  const lonEci = Math.atan2(y, x);
  let lon = (lonEci - gmst(date))/D2R;
  lon = ((lon + 540) % 360) - 180;
  const lat = Math.asin(z/r)/D2R;
  const vel = Math.sqrt(MU*(2/r - 1/a));                /* km/s */
  return {lat, lon, altKm:r-RE, velKmh:vel*3600, periodMin:1440/el.MEAN_MOTION};
}
function satHeading(el, date){
  const p1 = propagateSat(el, date), p2 = propagateSat(el, new Date(date.getTime()+30000));
  return bearingDeg(p1.lat, p1.lon, p2.lat, p2.lon);
}

/* ---------- Starlink campione (build m) ----------
   Il gruppo CelesTrak starlink completo è enorme (migliaia di oggetti,
   MB di elementi): scaricato SOLO accendendo il filtro, in CSV leggero,
   mai all'avvio. In mappa resta un CAMPIONE limitato: i più vicini
   alla vista/posizione + una selezione distribuita nel mondo (cap
   telefono). Elementi del campione in cache localStorage 2 h
   (rispetta il ciclo di aggiornamento CelesTrak). Dichiarato in UI:
   non è tutta la costellazione. */
const STARLINK_CAP_NEAR = 500, STARLINK_CAP_GLOBAL = 350;
let starlinkElements = null, starlinkLoadedAt = 0, starlinkLoading = null;
let starlinkSampleRef = null, starlinkTotal = 0;
function parseStarlinkCsv(text){
  const lines=String(text||"").trim().split(/\r?\n/);
  if(lines.length<2) return [];
  const head=lines[0].split(",").map(h=>h.trim());
  const idx={}; head.forEach((h,i)=>idx[h]=i);
  const need=["OBJECT_NAME","EPOCH","MEAN_MOTION","ECCENTRICITY","INCLINATION","RA_OF_ASC_NODE","ARG_OF_PERICENTER","MEAN_ANOMALY","NORAD_CAT_ID"];
  if(need.some(k=>idx[k]===undefined)) return [];
  const out=[];
  for(let i=1;i<lines.length;i++){
    const c=lines[i].split(",");
    const el={OBJECT_NAME:(c[idx.OBJECT_NAME]||"STARLINK").trim(), EPOCH:c[idx.EPOCH],
      MEAN_MOTION:+c[idx.MEAN_MOTION], ECCENTRICITY:+c[idx.ECCENTRICITY],
      INCLINATION:+c[idx.INCLINATION], RA_OF_ASC_NODE:+c[idx.RA_OF_ASC_NODE],
      ARG_OF_PERICENTER:+c[idx.ARG_OF_PERICENTER], MEAN_ANOMALY:+c[idx.MEAN_ANOMALY],
      NORAD_CAT_ID:+c[idx.NORAD_CAT_ID]};
    if(el.NORAD_CAT_ID && el.MEAN_MOTION) out.push(el);
  }
  return out;
}
function sampleStarlink(scored, nearCap=STARLINK_CAP_NEAR, globalCap=STARLINK_CAP_GLOBAL){
  /* scored: [{el, distKm, hash}] -> vicini + distribuiti stabili. */
  const byDist=[...scored].sort((a,b)=>a.distKm-b.distKm);
  const chosen=new Map();
  for(const x of byDist.slice(0,nearCap)) chosen.set(String(x.el.NORAD_CAT_ID), x);
  const rest=byDist.slice(nearCap).sort((a,b)=>a.hash-b.hash);
  const step=Math.max(1, Math.floor(rest.length/Math.max(1,globalCap)));
  for(let i=0;i<rest.length && chosen.size<nearCap+globalCap;i+=step)
    chosen.set(String(rest[i].el.NORAD_CAT_ID), rest[i]);
  return [...chosen.values()];
}
function starlinkShell(sat){
  const inc=sat.el ? Number(sat.el.INCLINATION) : NaN;
  const alt=Math.round(sat.altKm||550);
  const shell = !Number.isFinite(inc) ? "" :
    inc>96 ? "guscio polare" : inc>65 ? "guscio inclinato ~70°" :
    inc>50 ? "guscio principale ~53°" : "guscio a bassa inclinazione";
  return `Starlink SpaceX${shell?` · ${shell}`:""} · quota ~${alt} km`;
}
function applyStarlinkSample(){
  if(!starlinkElements?.length) return 0;
  const ref = userLatLng ? {lat:userLatLng[0], lon:userLatLng[1]}
    : {lat:map.getCenter().lat, lon:map.getCenter().lng};
  starlinkSampleRef = ref;
  const now=new Date(), scored=[];
  for(const el of starlinkElements){
    try{
      const p=propagateSat(el, now);
      scored.push({el, p, distKm:haversineKm(ref.lat,ref.lon,p.lat,p.lon),
                   hash:stableHash(String(el.NORAD_CAT_ID))});
    }catch(e){}
  }
  const sample=sampleStarlink(scored);
  const keepSelected = selected?.kind==="sat" ? satellites.get(selected.id) : null;
  for(const [id,sat] of [...satellites.entries()])
    if(sat.category==="starlink") satellites.delete(id);
  for(const {el,p} of sample){
    satellites.set(String(el.NORAD_CAT_ID), {norad:el.NORAD_CAT_ID,
      name:(el.OBJECT_NAME||"STARLINK").trim(), category:"starlink", el,
      lat:p.lat, lon:p.lon, altKm:p.altKm, velKmh:p.velKmh, periodMin:p.periodMin,
      heading:0, seenAt:Date.now(), _h:stableHash(String(el.NORAD_CAT_ID))});
  }
  if(keepSelected?.category==="starlink" && !satellites.has(String(keepSelected.norad)))
    satellites.set(String(keepSelected.norad), keepSelected);
  updateSatPositions();
  return sample.length;
}
function maybeResampleStarlink(){
  if(!starlinkElements?.length || !starlinkSampleRef) return;
  const c=map.getCenter();
  if(haversineKm(starlinkSampleRef.lat,starlinkSampleRef.lon,c.lat,c.lng) > 1800){
    applyStarlinkSample(); renderMarkers(true);
  }
}
async function loadStarlink(){
  if(!activeSats.has("starlink")) return;
  if(starlinkLoading) return starlinkLoading;
  starlinkLoading=(async()=>{
    const fresh = starlinkElements?.length && Date.now()-starlinkLoadedAt < 2*3600*1000;
    if(!fresh){
      /* Campione in cache locale: riapertura istantanea senza riscaricare. */
      try{
        const cached=JSON.parse(localStorage.getItem("waradar-starlink-sample")||"null");
        if(cached && Date.now()-cached.t < 2*3600*1000 && Array.isArray(cached.items) && cached.items.length){
          starlinkElements=cached.items; starlinkTotal=cached.total||cached.items.length;
          starlinkLoadedAt=cached.t;
        }
      }catch(e){}
    }
    if(!(starlinkElements?.length && Date.now()-starlinkLoadedAt < 2*3600*1000)){
      setStatus("Caricamento Starlink (campione): scarico gli elementi CelesTrak…");
      try{
        const text=await fetchText("https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=csv", 45000);
        const els=parseStarlinkCsv(text);
        if(!els.length) throw new Error("elementi Starlink vuoti");
        starlinkElements=els; starlinkTotal=els.length; starlinkLoadedAt=Date.now();
        diag.sources.set("CelesTrak Starlink",{lastOkAt:Date.now(),count:els.length});
      }catch(e){
        diag.sources.set("CelesTrak Starlink",{lastErrAt:Date.now(),lastErr:String(e?.message||e).slice(0,60)});
        setStatus("Starlink non disponibile al momento: fonte CelesTrak non raggiungibile, riprova più tardi");
        renderDiagnostics(); return;
      }
    }
    const n=applyStarlinkSample();
    /* Cache solo il campione tenuto in mappa (leggero), non tutto il gruppo. */
    try{
      const items=[...satellites.values()].filter(x=>x.category==="starlink").map(x=>x.el);
      localStorage.setItem("waradar-starlink-sample",
        JSON.stringify({t:starlinkLoadedAt,total:starlinkTotal,items}));
    }catch(e){}
    renderMarkers(true);
    setStatus(`Starlink: campione di ${n} satelliti (vicini alla vista + distribuiti nel mondo) su ${starlinkTotal.toLocaleString("it-IT")} nella costellazione`);
    renderDiagnostics();
  })();
  try{ return await starlinkLoading; } finally{ starlinkLoading=null; }
}

async function loadSatellites(){
  if(satLoaded) return true;
  if(satLoading) return satLoading;
  satLoading = (async ()=>{
    let groups = null;
    try{
      const cached = JSON.parse(localStorage.getItem("waradar-sat-elements-20261231b")||"null");
      if(cached && Date.now()-cached.t < 6*3600*1000) groups = cached.groups;
    }catch(e){}
    if(!groups){
      groups = {};
      const results = await Promise.allSettled(SAT_GROUPS.map(async g=>{
        const data = await fetchJson(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${g.group}&FORMAT=json`, 20000);
        if(Array.isArray(data) && data.length) groups[g.group] = data;
      }));
      if(!Object.keys(groups).length) groups = null;
      else try{ localStorage.setItem("waradar-sat-elements-20261231b", JSON.stringify({t:Date.now(), groups})); }catch(e){}
    }
    const keptStarlink=[...satellites.values()].filter(s=>s.category==="starlink");
    satellites.clear();
    for(const s of keptStarlink) satellites.set(String(s.norad), s);
    if(groups){
      for(const g of SAT_GROUPS) for(const el of groups[g.group]||[]){
        if(!el.NORAD_CAT_ID || !el.MEAN_MOTION) continue;
        satellites.set(String(el.NORAD_CAT_ID), {norad:el.NORAD_CAT_ID, name:(el.OBJECT_NAME||"Satellite").trim(),
          category:g.cat, el, lat:0, lon:0, heading:0, seenAt:Date.now(), _h:stableHash(String(el.NORAD_CAT_ID))});
      }
    }
    satLoaded = satellites.size > 0;
    return satLoaded;
  })();
  try{ return await satLoading; } finally{ satLoading = null; }
}
async function refreshIssLive(){
  if(Date.now()-issLiveAt < 25000) return;
  issLiveAt = Date.now();
  try{
    const d = await fetchJson("https://api.wheretheiss.at/v1/satellites/25544", 8000);
    if(Number.isFinite(d.latitude)) issLive = {lat:d.latitude, lon:d.longitude, altKm:d.altitude, velKmh:d.velocity};
  }catch(e){ /* fallback: propagazione locale resta la fonte */ }
}
function updateSatPositions(){
  const now = new Date();
  for(const sat of satellites.values()){
    if(!sat.el) continue;
    if(sat.category==="starlink" && !activeSats.has("starlink")) continue;
    const p = propagateSat(sat.el, now);
    sat.lat = p.lat; sat.lon = p.lon; sat.altKm = p.altKm; sat.velKmh = p.velKmh;
    sat.periodMin = p.periodMin; if(!sat._headingAt || Date.now()-sat._headingAt>15000){ sat.heading = satHeading(sat.el, now); sat._headingAt=Date.now(); } sat.seenAt = Date.now();
  }
  /* ISS: posizione live wheretheiss.at quando disponibile (verifica
     incrociata); se CelesTrak fosse caduto, ISS da sola resta visibile. */
  const iss = satellites.get("25544");
  if(iss && issLive){ iss.lat = issLive.lat; iss.lon = issLive.lon; iss.altKm = issLive.altKm; iss.velKmh = issLive.velKmh; }
  else if(!iss && issLive){
    satellites.set("25544", {norad:25544, name:"ISS (ZARYA)", category:"stazioni", el:null,
      lat:issLive.lat, lon:issLive.lon, altKm:issLive.altKm, velKmh:issLive.velKmh, periodMin:92.9, heading:51.6, seenAt:Date.now(), _h:stableHash("25544")});
  }
}
async function refreshSatellites(){
  setStatus("Caricamento satelliti…");
  const ok = await loadSatellites();
  if(activeSats.has("starlink")) loadStarlink();
  refreshIssLive();
  updateSatPositions();
  renderMarkers(true);
  const n = countInArea();
  setStatus(satellites.size
    ? `Aggiornato ${new Date().toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",second:"2-digit"})} · ${n} satelliti in area`
    : "Satelliti non disponibili al momento: fonti orbitali non raggiungibili");
  if(!ok && !satellites.size) scheduleRefresh(15000);
  armRefreshTimer();
}
function startSatellites(){
  refreshIssLive();
  clearInterval(satTimer);
  satTimer = setInterval(()=>{ /* moto fluido: ricalcolo ogni secondo */
    if(mode!=="satelliti" || document.hidden) return;
    updateSatPositions(); renderMarkers();
    if(selected?.kind==="sat") syncSatDetail();
  }, 1000);
}
function stopSatellites(){ clearInterval(satTimer); satTimer = null; }
function drawSatOrbit(sat, layer=routeLayer){
  layer.clearLayers();
  if(!sat.el) return;
  const periodMs = sat.periodMin*60*1000, pts = [], now = Date.now();
  let prevLon = null, seg = [];
  const flush = ()=>{ if(seg.length>1) L.polyline(seg,{renderer:canvasRenderer,color:satCats[sat.category].color,weight:2,opacity:.75,dashArray:"5 6"}).addTo(layer); seg=[]; };
  for(let i=0;i<=96;i++){
    const p = propagateSat(sat.el, new Date(now + periodMs*i/96));
    if(prevLon!==null && Math.abs(p.lon-prevLon) > 180) flush();
    seg.push([p.lat, p.lon]); prevLon = p.lon;
  }
  flush();
  /* Impronta di visibilità al suolo (orizzonte geometrico). */
  const h = Math.max(sat.altKm||400, 1);
  const footprintKm = Math.acos(RE/(RE+h))*RE;
  L.circle([sat.lat, sat.lon], {renderer:canvasRenderer, radius:footprintKm*1000,
    color:satCats[sat.category].color, weight:1, opacity:.5, fillOpacity:.05}).addTo(layer);
}
function showSat(sat){
  const token=++detailToken;
  selected = {kind:"sat", id:String(sat.norad)}; selectedRoute = null; selectedShipRoute = null; detailOpenSince = Date.now();
  trailLayer.clearLayers();
  $("#detailBody").innerHTML = `<h2>${icon("satellite","ic-detail sat")}${esc(sat.name)}</h2>
    <p>${esc(satCats[sat.category].label)} · NORAD ${esc(sat.norad)}</p>
    ${countryLine("Paese/operatore", satCountry(sat))}
    ${sat.category==="starlink" ? `<p>Tipo: <strong>${esc(starlinkShell(sat))}</strong><br><small>Campione Starlink limitato (vicini alla vista + distribuiti nel mondo), non tutta la costellazione. La versione esatta (V1/V1.5/V2 Mini/Direct to Cell) non è distinguibile dal nome e dagli elementi pubblici.</small></p>` : ""}
    <div id="satPhoto"></div>
    ${satLinksHtml(sat)}
    <p id="satLive"></p>
    ${distanceText(sat.lat, sat.lon)}
    <p><small>Orbita tratteggiata: giro completo stimato dagli elementi orbitali CelesTrak propagati nel browser. Cerchio: zona da cui è sopra l'orizzonte.</small></p>
    ${detailActionsHtml("sat", String(sat.norad), sat.name)}`;
  openDetailPanel();
  bindDetailActions("sat", String(sat.norad), sat.name);
  loadSatPhoto(sat, token);
  syncSatDetail(true);
}
let satOrbitAt = 0;
function syncSatDetail(force=false){
  const sat = satellites.get(selected?.id); if(!sat) return;
  const el = $("#satLive"); if(!el) return;
  el.innerHTML = `Quota: <strong>${Math.round(sat.altKm||0).toLocaleString("it-IT")} km</strong>
    · Velocità: <strong>${Math.round(sat.velKmh||0).toLocaleString("it-IT")} km/h</strong><br>
    Giro orbitale: <strong>${sat.periodMin ? Math.round(sat.periodMin)+" min" : "—"}</strong>
    ${sat.el ? ` · Inclinazione: <strong>${Number(sat.el.INCLINATION).toFixed(1).replace(".",",")}°</strong>` : ""}`;
  if(force || Date.now()-satOrbitAt > 30000){ satOrbitAt = Date.now(); drawSatOrbit(sat); }
}

/* --- Condividi vista/mezzo: link con parametri + QR pigro ---
   Il link riapre stessa modalità, centro, zoom e mezzo selezionato.
   Libreria QR (20 KB) caricata SOLO premendo Condividi: zero peso
   all'avvio. Web Share API se disponibile, copia link sempre. */
function buildShareUrl(sel=null){
  const c = map.getCenter();
  const p = new URLSearchParams({m:mode, lat:c.lat.toFixed(4), lon:c.lng.toFixed(4), z:String(map.getZoom())});
  if(sel) p.set("sel", sel.kind+":"+sel.id);
  else if(selected) p.set("sel", selected.kind+":"+selected.id);
  return location.origin + location.pathname + "?" + p.toString();
}
function parseShareParams(search){
  const p = new URLSearchParams(search);
  const m = p.get("m"), lat = parseFloat(p.get("lat")), lon = parseFloat(p.get("lon")), z = parseInt(p.get("z"),10);
  const selRaw = p.get("sel") || "";
  const sel = /^(flight|ship|sat):(.+)$/.exec(selRaw);
  return {
    mode: ["voli","navi","satelliti"].includes(m) ? m : null,
    lat: Number.isFinite(lat) ? clamp(lat,-85,85) : null,
    lon: Number.isFinite(lon) ? clamp(lon,-180,180) : null,
    zoom: Number.isFinite(z) ? clamp(z,2,16) : null,
    sel: sel ? {kind:sel[1], id:sel[2]} : null
  };
}
let pendingSelection = null, pendingTries = 0;
function tryOpenPending(){
  if(!pendingSelection) return;
  const {kind, id} = pendingSelection;
  const item = kind==="flight" ? flights.get(id.toLowerCase())
             : kind==="ship" ? ships.get(String(id)) : satellites.get(String(id));
  if(item){
    pendingSelection = null;
    if(kind==="flight") showFlight(item); else if(kind==="ship") showShip(item); else showSat(item);
  } else if(++pendingTries > 8){
    pendingSelection = null;
    setStatus("Mezzo condiviso non più visibile in quest'area");
  }
}
let qrLibPromise = null;
function loadQrLib(){
  if(window.qrcode) return Promise.resolve(true);
  if(!qrLibPromise) qrLibPromise = new Promise(resolve=>{
    const sc = document.createElement("script");
    sc.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js";
    sc.onload = ()=>resolve(true); sc.onerror = ()=>resolve(false);
    document.head.appendChild(sc);
  });
  return qrLibPromise;
}
async function openShare(sel=null, what="Questa vista"){
  const url = buildShareUrl(sel);
  $("#shareWhat").textContent = what;
  $("#shareUrl").value = url;
  $("#shareMsg").textContent = "";
  openOnlyPanel("sharePanel");
  $("#shareNative").hidden = !navigator.share;
  const canvas = $("#shareQr"), ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0,0,220,220);
  if(await loadQrLib()){
    try{
      const qr = window.qrcode(0, "M"); qr.addData(url); qr.make();
      const n = qr.getModuleCount(), cell = 204/n;
      ctx.fillStyle = "#0b1526";
      for(let r=0;r<n;r++) for(let c=0;c<n;c++)
        if(qr.isDark(r,c)) ctx.fillRect(8+c*cell, 8+r*cell, Math.ceil(cell), Math.ceil(cell));
      return;
    }catch(e){}
  }
  $("#shareMsg").textContent = "QR non disponibile: copia il link qui sotto.";
}
function initShare(){
  $("#shareViewBtn").onclick = ()=>openShare(null, selected ? "Mezzo selezionato e vista" : "Questa vista");
  $("#shareClose").onclick = ()=>$("#sharePanel").classList.add("closed");
  $("#shareCopy").onclick = async ()=>{
    try{ await navigator.clipboard.writeText($("#shareUrl").value); $("#shareMsg").textContent = "Link copiato."; }
    catch(e){ $("#shareUrl").select(); document.execCommand?.("copy"); $("#shareMsg").textContent = "Link selezionato: copialo tu."; }
  };
  $("#shareNative").onclick = async ()=>{
    try{ await navigator.share({title:"WAVRadar", text:"Guarda su WAVRadar", url:$("#shareUrl").value}); }catch(e){}
  };
  document.addEventListener("pointerdown", e=>{
    const p = $("#sharePanel");
    if(p.classList.contains("closed") || p.contains(e.target) || e.target.closest("#shareViewBtn,[data-share]")) return;
    p.classList.add("closed");
  });
}

/* --- Playlist preferiti TIPIZZATE (localStorage) ---
   Ogni playlist ha un tipo: aerei, navi o satelliti. Un mezzo può
   stare solo in playlist del suo tipo (prima un aereo poteva finire
   in "Navi da seguire": screenshot Matteo 2026-12-30). Migrazione
   dei dati esistenti: tipo dedotto da nome/contenuto, mezzi di tipo
   sbagliato spostati nella playlist giusta, duplicati rimossi.
   Rinomina/elimina/crea con modale custom scura in stile sito:
   niente prompt/confirm nativi bianchi di iOS. */
const PLAYLISTS_KEY = "waradar-playlists-v1";
const PL_TYPES = {
  flight:{label:"Aerei", singular:"aereo", icon:"plane", defName:"Aerei preferiti"},
  ship:{label:"Navi", singular:"nave", icon:"ship", defName:"Navi da seguire"},
  sat:{label:"Satelliti", singular:"satellite", icon:"satellite", defName:"Satelliti preferiti"}
};
function inferPlaylistType(pl){
  if(pl && PL_TYPES[pl.type]) return pl.type;
  const name = String(pl?.name||"").toLowerCase();
  if(/satell|orbit|\biss\b/.test(name)) return "sat";
  if(/nav|ship|mare|barc/.test(name)) return "ship";
  if(/aere|vol|flight|plane|jet/.test(name)) return "flight";
  const counts = {flight:0, ship:0, sat:0};
  for(const it of pl?.items||[]) if(it && counts[it.kind]!==undefined) counts[it.kind]++;
  const best = Object.entries(counts).sort((a,b)=>b[1]-a[1])[0];
  return best && best[1] > 0 ? best[0] : "flight";
}
function migratePlaylists(raw, ensureDefaults){
  const list = Array.isArray(raw) ? raw : [];
  const out = [], moved = [];
  for(const pl of list){
    if(!pl || typeof pl!=="object") continue;
    const type = inferPlaylistType(pl);
    const seen = new Set(), items = [];
    for(const it of Array.isArray(pl.items) ? pl.items : []){
      if(!it || !PL_TYPES[it.kind] || it.id===undefined || it.id===null) continue;
      const item = {kind:it.kind, id:String(it.id), label:String(it.label||it.id),
        addedAt:Number(it.addedAt)||Date.now(), lastState:it.lastState||null};
      if(item.kind !== type){ moved.push(item); continue; }
      const key = item.kind+":"+item.id;
      if(seen.has(key)) continue;
      seen.add(key); items.push(item);
    }
    out.push({id:String(pl.id||("pl"+Math.random().toString(36).slice(2,9))),
      name:String(pl.name||PL_TYPES[type].defName).trim()||PL_TYPES[type].defName, type, items});
  }
  const homeFor = kind=>{
    let home = out.find(pl=>pl.type===kind);
    if(!home){ home = {id:"pl-def-"+kind, name:PL_TYPES[kind].defName, type:kind, items:[]}; out.push(home); }
    return home;
  };
  let movedCount = 0;
  for(const item of moved){
    const home = homeFor(item.kind);
    if(!home.items.some(it=>it.kind===item.kind && it.id===item.id)){ home.items.push(item); movedCount++; }
  }
  if(ensureDefaults) for(const kind of Object.keys(PL_TYPES)) homeFor(kind);
  /* Ordine stabile: aerei, navi, satelliti; dentro, ordine creazione. */
  const order = {flight:0, ship:1, sat:2};
  out.sort((a,b)=>order[a.type]-order[b.type]);
  return {playlists:out, movedCount};
}
let playlists = [], plMigratedMoved = 0;
try{
  const raw = JSON.parse(localStorage.getItem(PLAYLISTS_KEY)||"null");
  const firstTyped = localStorage.getItem("waradar-playlists-typed-v1") !== "1";
  const mig = migratePlaylists(raw, firstTyped || !raw);
  playlists = mig.playlists; plMigratedMoved = mig.movedCount;
  localStorage.setItem("waradar-playlists-typed-v1","1");
}catch(e){
  playlists = migratePlaylists(null, true).playlists;
}
let notifyEnabled = false;
try{ notifyEnabled = localStorage.getItem("waradar-notify")==="1"; }catch(e){}
function savePlaylists(){ try{ localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists)); }catch(e){} }
function plCountText(n){ return n===1 ? "1 mezzo" : n+" mezzi"; }
function validatePlaylistName(name, type, excludeId=null){
  const clean = String(name||"").trim();
  if(!clean) return {ok:false, msg:"Scrivi un nome per la playlist."};
  if(clean.length > 40) return {ok:false, msg:"Nome troppo lungo (max 40 caratteri)."};
  const dup = playlists.some(pl=>pl.type===type && pl.id!==excludeId &&
    pl.name.trim().toLowerCase()===clean.toLowerCase());
  if(dup) return {ok:false, msg:`Esiste già una playlist ${PL_TYPES[type].label} con questo nome.`};
  return {ok:true, name:clean};
}
function createPlaylist(name, type){
  const v = validatePlaylistName(name, type);
  if(!v.ok) return v;
  const pl = {id:"pl"+Date.now()+Math.random().toString(36).slice(2,6), name:v.name, type, items:[]};
  playlists.push(pl);
  const order = {flight:0, ship:1, sat:2};
  playlists.sort((a,b)=>order[a.type]-order[b.type]);
  savePlaylists();
  return {ok:true, playlist:pl};
}
/* Modale custom scura (sostituisce prompt/confirm bianchi iOS). */
let plModalResolve = null;
function plModal({title, message="", input=null, confirmText="Conferma", danger=false}){
  return new Promise(resolve=>{
    plModalResolve = resolve;
    $("#plModalTitle").textContent = title;
    $("#plModalMsg").textContent = message;
    $("#plModalMsg").hidden = !message;
    const inp = $("#plModalInput"), err = $("#plModalErr");
    err.textContent = "";
    if(input!==null){ inp.hidden = false; inp.value = input; }
    else inp.hidden = true;
    const ok = $("#plModalOk");
    ok.textContent = confirmText;
    ok.classList.toggle("danger", danger);
    $("#plModal").classList.remove("closed");
    setTimeout(()=>{ (input!==null ? inp : ok).focus(); if(input!==null) inp.select(); }, 60);
  });
}
function closePlModal(value){
  $("#plModal").classList.add("closed");
  const r = plModalResolve; plModalResolve = null;
  if(r) r(value);
}
function initPlModal(){
  $("#plModalCancel").onclick = ()=>closePlModal(null);
  $("#plModalClose").onclick = ()=>closePlModal(null);
  $("#plModalOk").onclick = ()=>{
    const inp = $("#plModalInput");
    closePlModal(inp.hidden ? true : inp.value);
  };
  $("#plModalInput").addEventListener("keydown", e=>{
    if(e.key==="Enter"){ e.preventDefault(); $("#plModalOk").click(); }
    if(e.key==="Escape") closePlModal(null);
  });
  $("#plModal").addEventListener("pointerdown", e=>{
    if(e.target.id==="plModal") closePlModal(null);
  });
  document.addEventListener("keydown", e=>{
    if(e.key==="Escape" && !$("#plModal").classList.contains("closed")) closePlModal(null);
  });
}
function itemState(kind, id){
  if(kind==="flight"){
    const a = flights.get(String(id).toLowerCase());
    if(!a) return {known:false, text:"Non visibile ora (fuori area o non trasmette)", state:null};
    const ground = a.alt_baro === "ground";
    return {known:true, state:ground?"ground":"air",
      text:ground ? "A terra" : `In volo · ${Number.isFinite(a.alt_baro)?Math.round(a.alt_baro*0.3048).toLocaleString("it-IT")+" m":""} · ${fmtSpeed(a.gs)}`,
      seenAt:a.seenAt, item:a};
  }
  if(kind==="ship"){
    const s = ships.get(String(id));
    if(!s) return {known:false, text:"Non visibile ora (fuori copertura AIS)", state:null};
    const moving = Number(s.sog) >= 2;
    return {known:true, state:moving?"moving":"stopped",
      text:moving ? `In navigazione · ${fmtSpeed(Number(s.sog),1)}${s.destination?" · → "+s.destination:""}` : "Ferma / in porto",
      seenAt:s.seenAt, item:s};
  }
  const sat = satellites.get(String(id));
  if(!sat) return {known:false, text:"Apri la modalità Satelliti per lo stato", state:null};
  return {known:true, state:"orbit", text:`In orbita · ${Math.round(sat.altKm||0)} km · ${Math.round(sat.velKmh||0).toLocaleString("it-IT")} km/h`, seenAt:sat.seenAt, item:sat};
}
function detailActionsHtml(kind, id, label){
  const saved = playlists.some(pl=>pl.type===kind && pl.items.some(it=>it.kind===kind && String(it.id)===String(id)));
  const following = !!followTarget && followTarget.kind===kind && String(followTarget.id)===String(id);
  return `<div class="detail-actions">
    <button type="button" data-follow="${kind}:${esc(String(id))}" class="${following?"following":""}" aria-pressed="${following}">${icon("target","ic-sm")}${following?"Inseguendo":"Insegui"}</button>
    <button type="button" data-addto class="${saved?"saved":""}">${icon("star","ic-sm")}${saved?"In playlist":"Playlist"}</button>
    <button type="button" data-share>${icon("share","ic-sm")}Condividi</button></div>`;
}
function bindDetailActions(kind, id, label){
  const add = document.querySelector("[data-addto]"), sh = document.querySelector("[data-share]"), fol = document.querySelector("[data-follow]");
  if(fol) fol.onclick = ()=>{
    if(followTarget && followTarget.kind===kind && String(followTarget.id)===String(id)) stopFollow("Inseguimento fermato");
    else startFollow(kind, id, label);
  };
  if(add) add.onclick = ()=>openAddTo(kind, id, label);
  if(sh) sh.onclick = ()=>openShare({kind, id}, label);
}
function openAddTo(kind, id, label){
  $("#addToWhat").textContent = `${label} · playlist ${PL_TYPES[kind].label}`;
  const list = $("#addToList"); list.innerHTML = "";
  /* Solo playlist del tipo giusto: un aereo non può finire nelle navi. */
  for(const pl of playlists.filter(p=>p.type===kind)){
    const has = pl.items.some(it=>it.kind===kind && String(it.id)===String(id));
    const b = document.createElement("button"); b.type = "button"; b.className = "addto-row";
    b.innerHTML = `${icon(PL_TYPES[kind].icon,"ic-sm")}<span class="addto-name">${esc(pl.name)}</span><span class="addto-count">${plCountText(pl.items.length)}</span>${has?icon("check","ic-sm"):""}`;
    b.onclick = ()=>{
      if(has) pl.items = pl.items.filter(it=>!(it.kind===kind && String(it.id)===String(id)));
      else pl.items.push({kind, id:String(id), label, addedAt:Date.now(), lastState:null});
      savePlaylists(); openAddTo(kind, id, label); renderPlaylists();
      setStatus(has ? `Rimosso da “${pl.name}”` : `Salvato in “${pl.name}”`);
    };
    list.appendChild(b);
  }
  const err = $("#addToErr"); err.textContent = "";
  const input = $("#addToNewName");
  input.placeholder = `Nuova playlist ${PL_TYPES[kind].label}…`;
  const create = ()=>{
    const res = createPlaylist(input.value, kind);
    if(!res.ok){ err.textContent = res.msg; input.focus(); return; }
    res.playlist.items.push({kind, id:String(id), label, addedAt:Date.now(), lastState:null});
    input.value = ""; savePlaylists(); openAddTo(kind, id, label); renderPlaylists();
    setStatus(`Creata “${res.playlist.name}” e salvato ${label}`);
  };
  $("#addToCreateBtn").onclick = create;
  input.onkeydown = e=>{ if(e.key==="Enter"){ e.preventDefault(); create(); } };
  openOnlyPanel("addToPanel");
}
function renderPlaylists(){
  const wrap = $("#plList"); if(!wrap) return;
  wrap.innerHTML = "";
  for(const kind of Object.keys(PL_TYPES)){
    const group = playlists.filter(pl=>pl.type===kind);
    if(!group.length) continue;
    const h = document.createElement("h3"); h.className = "pl-group-title";
    h.innerHTML = `${icon(PL_TYPES[kind].icon,"ic-sm")}<span>${PL_TYPES[kind].label}</span>`;
    wrap.appendChild(h);
    for(const pl of group){
      const card = document.createElement("div"); card.className = "pl-card";
      const head = document.createElement("div"); head.className = "pl-head";
      head.innerHTML = `<strong>${esc(pl.name)}</strong><span class="pl-type-chip">${PL_TYPES[pl.type].label}</span><span class="pl-state">${plCountText(pl.items.length)}</span>`;
      const ren = document.createElement("button"); ren.className = "icon-btn"; ren.title = "Rinomina playlist";
      ren.innerHTML = icon("pencil","ic-sm");
      ren.onclick = async ()=>{
        let value = pl.name;
        while(true){
          const n = await plModal({title:"Rinomina playlist", message:`Playlist ${PL_TYPES[pl.type].label}`, input:value, confirmText:"Salva"});
          if(n===null) return;
          const v = validatePlaylistName(n, pl.type, pl.id);
          if(v.ok){ pl.name = v.name; savePlaylists(); renderPlaylists(); return; }
          value = n; setStatus(v.msg);
        }
      };
      const del = document.createElement("button"); del.className = "icon-btn"; del.title = "Elimina playlist";
      del.innerHTML = icon("trash","ic-sm");
      del.onclick = async ()=>{
        const yes = await plModal({title:"Eliminare la playlist?",
          message:`“${pl.name}” (${plCountText(pl.items.length)}) verrà eliminata da questo dispositivo.`,
          confirmText:"Elimina", danger:true});
        if(yes){ playlists = playlists.filter(x=>x!==pl); savePlaylists(); renderPlaylists(); }
      };
      head.append(ren, del); card.appendChild(head);
      if(!pl.items.length){
        const e = document.createElement("p"); e.className = "pl-empty";
        e.textContent = `Vuota: tocca un ${PL_TYPES[pl.type].singular} sulla mappa e premi Playlist.`;
        card.appendChild(e);
      }
      for(const it of pl.items){
        const st = itemState(it.kind, it.id);
        const row = document.createElement("div"); row.className = "pl-item";
        row.innerHTML = `${icon(PL_TYPES[it.kind].icon,"ic-sm")}
          <div class="pl-main"><div class="pl-label">${esc(it.label)}</div>
          <div class="pl-state">${esc(st.text)}${st.seenAt?" · agg. "+new Date(st.seenAt).toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"}):""}</div></div>`;
        const rm = document.createElement("button"); rm.className = "icon-btn"; rm.title = "Rimuovi dalla playlist";
        rm.innerHTML = icon("x","ic-sm");
        rm.onclick = ev=>{ ev.stopPropagation(); pl.items = pl.items.filter(x=>x!==it); savePlaylists(); renderPlaylists(); };
        row.appendChild(rm);
        row.onclick = ()=>{
          const targetMode = it.kind==="flight" ? "voli" : it.kind==="ship" ? "navi" : "satelliti";
          $("#playlistsPanel").classList.add("closed");
          if(mode !== targetMode) setMode(targetMode);
          if(st.item){ map.setView([st.item.lat, st.item.lon], Math.max(map.getZoom(), it.kind==="sat"?3:7));
            it.kind==="flight" ? showFlight(st.item) : it.kind==="ship" ? showShip(st.item) : showSat(st.item);
          } else { pendingSelection = {kind:it.kind, id:it.id}; pendingTries = 0; setStatus("Cerco il mezzo appena i dati arrivano…"); }
        };
        card.appendChild(row);
      }
      wrap.appendChild(card);
    }
  }
}
/* Transizioni di stato dei preferiti: a terra->volo (decollato),
   volo->terra (atterrato), ferma->navigazione (salpata),
   navigazione->ferma (arrivata/ancorata). Solo pagina aperta. */
function notifyUser(title, body){
  setStatus(title+" — "+body);
  if(notifyEnabled && "Notification" in window && Notification.permission==="granted"){
    try{ new Notification(title, {body, icon:undefined}); }catch(e){}
  }
}
function checkFavorites(){
  let changed = false;
  for(const pl of playlists) for(const it of pl.items){
    const st = itemState(it.kind, it.id);
    if(!st.known || !st.state) continue;
    if(it.lastState && it.lastState !== st.state && it.kind!=="sat"){
      const msg = it.kind==="flight"
        ? (st.state==="air" ? "È decollato" : "È atterrato")
        : (st.state==="moving" ? "È salpata / ripartita" : "Si è fermata / è arrivata");
      notifyUser(it.label, msg);
    }
    if(it.lastState !== st.state){ it.lastState = st.state; changed = true; }
  }
  if(changed) savePlaylists();
  if(!$("#playlistsPanel").classList.contains("closed")) renderPlaylists();
}
let plCreateType = "flight";
function initPlaylists(){
  initPlModal();
  $("#plNotify").checked = notifyEnabled;
  $("#plNotify").onchange = async e=>{
    notifyEnabled = e.target.checked;
    try{ localStorage.setItem("waradar-notify", notifyEnabled?"1":"0"); }catch(err){}
    if(notifyEnabled && "Notification" in window && Notification.permission==="default")
      await Notification.requestPermission();
    if(notifyEnabled && (!("Notification" in window) || Notification.permission!=="granted"))
      setStatus("Avvisi in pagina attivi; notifiche browser non autorizzate");
  };
  $("#playlistsBtn").onclick = ()=>{
    renderPlaylists(); openOnlyPanel("playlistsPanel");
    if(plMigratedMoved) setStatus(`Playlist riordinate per tipo: ${plMigratedMoved} ${plMigratedMoved===1?"mezzo spostato":"mezzi spostati"} nella playlist giusta`);
  };
  $("#playlistsClose").onclick = ()=>$("#playlistsPanel").classList.add("closed");
  $("#addToClose").onclick = ()=>$("#addToPanel").classList.add("closed");
  /* Creazione con scelta tipo chiara: Aerei / Navi / Satelliti. */
  const typeBtns = [...document.querySelectorAll("[data-pl-type]")];
  const syncType = ()=>typeBtns.forEach(b=>{
    const on = b.dataset.plType===plCreateType;
    b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on));
  });
  typeBtns.forEach(b=>b.onclick = ()=>{ plCreateType = b.dataset.plType; syncType(); $("#plNewName").focus(); });
  syncType();
  const create = ()=>{
    const input = $("#plNewName"), err = $("#plCreateErr");
    const res = createPlaylist(input.value, plCreateType);
    if(!res.ok){ err.textContent = res.msg; input.focus(); return; }
    err.textContent = ""; input.value = ""; renderPlaylists();
    setStatus(`Creata playlist ${PL_TYPES[plCreateType].label} “${res.playlist.name}”`);
  };
  $("#plCreateBtn").onclick = create;
  $("#plNewName").addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); create(); } });
  document.addEventListener("pointerdown", e=>{
    for(const [panelId, btnSel] of [["#playlistsPanel","#playlistsBtn"],["#addToPanel","[data-addto]"]]){
      const p = $(panelId);
      if(p.classList.contains("closed") || p.contains(e.target) || e.target.closest(btnSel)) continue;
      p.classList.add("closed");
    }
  });
  savePlaylists();
}

/* ---------- Avvio (link condiviso ha precedenza sulle preferenze) ---------- */
initSettings();
initShare();
initPlaylists();
const shared = parseShareParams(location.search);
if(shared.mode) mode = shared.mode;
setMode(mode, false);
if(shared.lat!==null && shared.lon!==null) map.setView([shared.lat, shared.lon], shared.zoom ?? map.getZoom());
if(shared.sel){ pendingSelection = shared.sel; pendingTries = 0; }
initDayNight();
initTimeZones();
if(settings.defaultWeather.length) applyDefaultWeather(); else renderWeatherLegend();
refresh();
console.info("WAVRadar build",BUILD);

/* ---------- Build l: PWA installabile ----------
   Service worker leggero (sw.js): serve per l'installabilita su Android
   (WebAPK: i link del dominio possono aprirsi nell'app installata) e come
   riserva offline della sola interfaccia. Dati live mai da cache vecchia:
   il SW e network-first e ignora le richieste cross-origin. Su iOS i link
   esterni possono comunque aprirsi in Safari: limite Apple, non del sito. */
if("serviceWorker" in navigator && (location.protocol==="https:" || location.hostname==="localhost")){
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then(reg => { reg.update().catch(()=>{}); }).catch(()=>{});
  });
}
