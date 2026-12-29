"use strict";
const BUILD = "20261229d";
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));

/* ---------- Mappa leggera: canvas, niente animazioni pesanti ---------- */
const canvasRenderer = L.canvas({padding:0.4});
const map = L.map("map", {
  worldCopyJump:true, zoomControl:true, attributionControl:true,
  preferCanvas:true, renderer:canvasRenderer,
  zoomAnimation:true, fadeAnimation:false, markerZoomAnimation:false,
  inertia:true, wheelPxPerZoomLevel:90
}).setView([28, 12], 2);
const tileOpts = {
  maxZoom:18, maxNativeZoom:16, keepBuffer:1,
  updateWhenIdle:true, updateWhenZooming:false,
  attribution:'© OpenStreetMap · Esri · Voli airplanes.live/adsb.fi/adsb.lol · Navi Open Waters/facha.dev/Digitraffic · Meteo Open-Meteo'
};
L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", tileOpts).addTo(map);
const labelsLayer = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  {...tileOpts, opacity:0.85, attribution:""});
function syncLabels(){ const z=map.getZoom(); if(z>=4 && !map.hasLayer(labelsLayer)) labelsLayer.addTo(map); if(z<4 && map.hasLayer(labelsLayer)) map.removeLayer(labelsLayer); }
syncLabels();
map.zoomControl.setPosition("topright");

const flightLayer = L.layerGroup().addTo(map);
const shipLayer = L.layerGroup().addTo(map);
const weatherLayer = L.layerGroup().addTo(map);
const routeLayer = L.layerGroup().addTo(map);

const flightCats = {
  linea:{label:"Di linea", color:"#ffb02e"},
  cargo:{label:"Cargo", color:"#ff7a45"},
  militari:{label:"Militari", color:"#ff5c7a"},
  altri:{label:"Altri", color:"#cbd5e1"}
};
const shipCats = {
  passeggeri:{label:"Passeggeri", color:"#38d6e8"},
  cargo:{label:"Cargo", color:"#2ee59d"},
  petroliere:{label:"Petroliere", color:"#c084fc"},
  militari:{label:"Militari", color:"#ff5c7a"},
  altre:{label:"Altre", color:"#cbd5e1"}
};
const activeFlights = new Set(Object.keys(flightCats));
const activeShips = new Set(Object.keys(shipCats));
let flights = new Map(), ships = new Map();
const flightMarkers = new Map(), shipMarkers = new Map();
let paused = false, detailOpenSince = 0;
let mode = "voli";
try{ const saved = localStorage.getItem("mappa-voli-navi-mode"); if(saved==="voli"||saved==="navi") mode = saved; }catch(e){}
let userLatLng = null, userMarker = null, userCircle = null, locateWatch = null;
let selected = null;
const weatherOn = new Set();
let weatherTimer = null, refreshTimer = null, moveDebounce = null;
let refreshGen = 0, refreshCtl = null;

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
    if(!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    if(cacheMs){
      fetchCache.set(url, {t:Date.now(), data});
      if(fetchCache.size > 60){ const k = fetchCache.keys().next().value; fetchCache.delete(k); }
    }
    return data;
  } finally { clearTimeout(t); if(signal) signal.removeEventListener("abort", onAbort); }
}

/* ---------- Solo il pezzo di mondo visibile ---------- */
function viewBounds(pad=0.08){ return map.getBounds().pad(pad); }
function inView(lat, lon, b){ return lat >= b.getSouth() && lat <= b.getNorth() && lon >= b.getWest() && lon <= b.getEast(); }
const hubs = [
  [42,12],[51,10],[40,-4],[52,-1],[60,18],[41,29],[25,55],[19,73],[1,104],[35,139],
  [31,121],[22,114],[-33,151],[-37,175],[40,-74],[34,-118],[41,-87],[29,-95],[43,-79],
  [19,-99],[-23,-46],[-34,-58],[6,3],[-26,28],[30,31],[55,37],[64,-21],[61,-150],[21,-157]
];
const ports = [
  [41.15,13.57],[44.4,8.93],[45.45,12.32],[40.84,14.25],[38.7,-9.15],[36.14,-5.35],[43.3,5.37],
  [51.95,4.14],[53.54,9.99],[54.35,18.65],[59.91,10.75],[60.16,24.94],[59.33,18.07],[55.68,12.57],
  [37.94,23.64],[41.01,28.97],[31.2,29.9],[25.27,55.3],[1.26,103.82],[22.3,114.16],[31.23,121.5],
  [35.45,139.65],[37.46,126.6],[-33.86,151.2],[40.68,-74.02],[29.76,-95.37],[33.75,-118.22],
  [49.28,-123.12],[-23.96,-46.33],[-34.6,-58.37],[6.45,3.4],[-33.92,18.42],[19.07,72.87]
];
/* Centri di query dentro il viewport: pochi a zoom mondiale, uno solo da vicino. */
function queryCenters(points){
  const z = map.getZoom(), b = viewBounds(0.15), c = map.getCenter();
  if(z >= 7) return [[c.lat, c.lng]];
  const inside = points.filter(([lat,lon]) => inView(lat, lon, b));
  const max = z <= 3 ? 4 : 3;
  const sorted = inside.slice().sort((a,b2)=>map.distance(c,a)-map.distance(c,b2));
  const out = [];
  const minDist = z <= 3 ? 900000 : 450000;
  for(const p of sorted){ if(out.length >= max) break; if(out.every(q=>map.distance(q,p) > minDist)) out.push(p); }
  if(!out.length) out.push([c.lat, c.lng]);
  return out;
}
const cargoPrefixes = new Set(["FDX","UPS","GTI","CLX","BOX","ABW","MPH","NCA","CKS","KAL","CAL","EVA","UAE","QTR","THY","SIA","CPA","AHK","DHK","BCS","TAY","LCO","MSR","ICL","AZG","SRR","ABX","ATN","WGN","KFS","PAC","MNB","TUP","VDA","ADB"]);
const militaryPrefixes = new Set(["RCH","REACH","CNV","NAVY","ARMY","USAF","RAF","RRR","ASY","GAF","FAF","IAM","AME","PLF","HUAF","CEF","SVF","NOW","DAF","BAF","NAF","LAGR","QID","HERKY","DUKE","EVAC","PAT","SAM","AF1","AF2","VENUS","EXEC","SPAR","BOXER","JAKE","TOPCAT","NATO","MAGMA","CFC","RSD","TTF","SHF","UAF","PSAF"]);
const militaryTypes = new Set(["C17","C130","C30J","A400","K35R","KC35","KC10","K35E","C5M","C5","E3CF","E3TF","E6","P8","P3","EP3","RC35","U2","RQ4","MQ9","F16","F15","F18","F35","F22","EUFI","TOR","RFAL","GRIP","A10","B52","B1","B2","T38","T6","H47","H60","H64","NH90","EH10","A109","AS32","C295","C27J","CN35","AT72","P180"]);
function classifyFlight(a, militaryIds){
  const flight=(a.flight||"").trim().toUpperCase(), prefix=flight.slice(0,3), type=(a.t||"").toUpperCase();
  if(militaryIds.has((a.hex||"").toLowerCase()) || militaryPrefixes.has(prefix) || militaryTypes.has(type) || a.dbFlags===1) return "militari";
  if(cargoPrefixes.has(prefix) || /cargo|freight|logistics/i.test(a.ownOp||"")) return "cargo";
  if(/^[A-Z]{3}\d/.test(flight)) return "linea";
  return "altri";
}
const corsProxy = (host, url) => `https://${host}/?${encodeURIComponent(url)}`;
async function loadFlights(signal){
  const z = map.getZoom(), b = viewBounds(0.12);
  const centers = queryCenters(hubs);
  const radius = z <= 3 ? 250 : clamp(Math.round(map.distance(map.getCenter(), b.getNorthEast())/1852), 30, 250);
  const militaryIds = new Set(); let ok = 0, errors = 0; const found = new Map();
  /* Feed militari globale solo a zoom largo; catena: diretto, poi proxy CORS. */
  if(z <= 6){
    for(const url of [
      "https://api.airplanes.live/v2/mil",
      corsProxy("corsproxy.link", "https://opendata.adsb.fi/api/v2/mil"),
      corsProxy("corsproxy.site", "https://api.adsb.lol/v2/mil")
    ]){
      try{
        const mil = await fetchJson(url, 9000, signal, 45000);
        for(const a of mil.ac||[]) if(a.hex) militaryIds.add(a.hex.toLowerCase());
        if(militaryIds.size) break;
      }catch(e){ if(signal.aborted) throw e; errors++; }
    }
  }
  /* Catena rotte verificata dal vivo 2026-12-29 con Origin GitHub Pages:
     1) airplanes.live diretto (CORS ok, ma 403 su alcune reti/IP);
     2) adsb.fi via corsproxy.link (200, Access-Control-Allow-Origin: *);
     3) adsb.lol via corsproxy.site (200, Access-Control-Allow-Origin: *).
     adsb.fi/adsb.lol diretti non inviano header CORS: il browser li blocca. */
  const routes = [
    {label:"airplanes.live", url:(lat,lon)=>`https://api.airplanes.live/v2/point/${lat.toFixed(2)}/${lon.toFixed(2)}/${radius}`},
    {label:"adsb.fi via corsproxy.link", url:(lat,lon)=>corsProxy("corsproxy.link", `https://opendata.adsb.fi/api/v3/lat/${lat.toFixed(2)}/lon/${lon.toFixed(2)}/dist/${radius}`)},
    {label:"adsb.lol via corsproxy.site", url:(lat,lon)=>corsProxy("corsproxy.site", `https://api.adsb.lol/v2/lat/${lat.toFixed(2)}/lon/${lon.toFixed(2)}/dist/${radius}`)}
  ];
  for(const route of routes){
    let routeOk = 0, routeErrors = 0;
    for(const [lat,lon] of centers){
      try{
        const data = await fetchJson(route.url(lat,lon), 11000, signal, 20000);
        routeOk++; ok++;
        for(const a of data.ac||data.aircraft||[]){
          if(typeof a.lat!=="number"||typeof a.lon!=="number"||!a.hex) continue;
          if(!inView(a.lat, a.lon, b)) continue; /* solo area visibile */
          found.set(a.hex.toLowerCase(), {...a, category:classifyFlight(a,militaryIds), source:route.label});
        }
      }catch(e){ if(signal.aborted) throw e; routeErrors++; errors++; }
      if(centers.length > 1) await sleep(200);
    }
    if(found.size) break;
    if(routeOk && !routeErrors) break; /* fonte ok, zero voli reali in quest'area */
  }
  if(found.size || ok) flights = found;
  return {ok, errors, count:found.size};
}
function shipCategory(type){
  const t=Number(type);
  if(t===35) return "militari";
  if(t>=60&&t<=69) return "passeggeri";
  if(t>=80&&t<=89) return "petroliere";
  if(t>=70&&t<=79) return "cargo";
  return "altre";
}
function addShip(found,s,b){
  if(!s.mmsi||typeof s.lat!=="number"||typeof s.lon!=="number") return;
  if(!inView(s.lat, s.lon, b)) return;
  const old=found.get(String(s.mmsi));
  found.set(String(s.mmsi), {...old,...s, category:shipCategory(s.type)});
}
async function loadShips(signal){
  const found=new Map(); let ok=0,errors=0;
  const z=map.getZoom(), b=viewBounds(0.1);
  const boxes=[];
  if(z>=4){
    /* Una sola box sul viewport (due se l'area è molto larga). */
    const south=clamp(b.getSouth(),-80,80), north=clamp(b.getNorth(),-80,80);
    const west=clamp(b.getWest(),-180,180), east=clamp(b.getEast(),-180,180);
    if(east-west>40){ const mid=(west+east)/2; boxes.push([south,west,north,mid],[south,mid,north,east]); }
    else boxes.push([south,west,north,east]);
  } else {
    for(const [lat,lon] of queryCenters(ports)) boxes.push([lat-3,lon-4,lat+3,lon+4]);
  }
  for(const box of boxes){
    try{
      const data=await fetchJson(`https://ais.openwaters.io/v1/vessels?bbox=${box.map(v=>v.toFixed(2)).join(",")}&kind=vessel&max_age=2h`,11000,signal,25000);
      ok++;
      for(const f of data.features||[]){
        const p=f.properties||{}, coords=f.geometry?.coordinates||[];
        addShip(found,{mmsi:p.mmsi||f.id,name:p.name,type:p.type,lat:coords[1],lon:coords[0],
          sog:p.sog,cog:p.cog,heading:p.heading,destination:p.destination,source:"Open Waters AIS",positionAt:p.position_at},b);
      }
    }catch(e){ if(signal.aborted) throw e; errors++; }
  }
  if(found.size<10 && z>=6 && !signal.aborted){
    for(const [lat,lon] of queryCenters(ports).slice(0,2)){
      try{
        const data=await fetchJson(`https://api.facha.dev/v1/ship/radius/${lat}/${lon}/30`,9000,signal,25000);
        ok++;
        for(const s of Array.isArray(data)?data:[]){
          addShip(found,{mmsi:s.mmsi,name:s.name,type:s.type,vesselType:s.vesselType,lat:s.latitude,lon:s.longitude,
            sog:s.speedOverGround,cog:s.courseOverGround,heading:s.heading,destination:s.destination,
            imo:s.imoNumber,callSign:s.callSign,source:"facha.dev AIS",positionAt:s.timestamp},b);
        }
      }catch(e){ if(signal.aborted) throw e; errors++; }
    }
  }
  /* Digitraffic scarica tutto il Baltico: solo zoomati e se l'area lo interseca. */
  if(z>=5 && b.intersects(L.latLngBounds([54,10],[66,31])) && !signal.aborted){
    try{
      const [loc,meta]=await Promise.all([
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/locations",11000,signal,25000),
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/vessels",11000,signal,300000)
      ]);
      const byMmsi=new Map((meta||[]).map(v=>[String(v.mmsi),v])); ok++;
      for(const f of loc.features||[]){
        const p=f.properties||{}, m=byMmsi.get(String(p.mmsi))||{}, coords=f.geometry?.coordinates||[];
        addShip(found,{mmsi:p.mmsi,name:m.name,type:m.shipType,lat:coords[1],lon:coords[0],sog:p.sog,cog:p.cog,
          heading:p.heading,destination:m.destination,imo:m.imo,callSign:m.callSign,source:"Digitraffic AIS"},b);
      }
    }catch(e){ if(signal.aborted) throw e; errors++; }
  }
  if(found.size || ok) ships = found;
  return {ok,errors,count:found.size};
}

/* ---------- Marker canvas incrementali con campionamento ---------- */
function markerCap(){ const z=map.getZoom(); return z<=3?320 : z<=5?650 : z<=7?1100 : 1800; }
function sample(items, cap, priority){
  if(items.length <= cap) return items;
  /* Una cella di griglia = un marker, militari e selezionato sempre inclusi. */
  const cell = 360 / (Math.pow(2, map.getZoom()) * 10);
  const sorted = items.slice().sort((a,b)=>priority(a)-priority(b));
  const seen = new Set(), out = [];
  for(const it of sorted){
    const key = Math.round(it.lat/cell)+":"+Math.round(it.lon/cell);
    if(seen.has(key) && priority(it) > 0) continue;
    seen.add(key); out.push(it);
    if(out.length >= cap) break;
  }
  return out;
}
function syncMarkers(items, markers, layer, cats, kind){
  const keep = new Set();
  const radius = map.getZoom()<=3 ? 3 : map.getZoom()<=6 ? 4 : 5;
  for(const it of items){
    const id = kind==="flight" ? it.hex.toLowerCase() : String(it.mmsi);
    keep.add(id);
    let m = markers.get(id);
    if(!m){
      m = L.circleMarker([it.lat,it.lon], {
        renderer:canvasRenderer, radius, weight:1,
        color:"rgba(0,0,0,.55)", fillColor:cats[it.category].color, fillOpacity:0.92
      }).addTo(layer);
      m.on("click", ()=>{ const d=m._data; if(d) kind==="flight" ? showFlight(d) : showShip(d); });
      markers.set(id, m);
    } else {
      const ll = m.getLatLng();
      if(Math.abs(ll.lat-it.lat) > 1e-5 || Math.abs(ll.lng-it.lon) > 1e-5) m.setLatLng([it.lat,it.lon]);
      if(m._cat !== it.category) m.setStyle({fillColor:cats[it.category].color});
      if(m._radius !== radius) m.setRadius(radius);
    }
    m._data = it; m._cat = it.category; m._radius = radius;
  }
  for(const [id,m] of markers) if(!keep.has(id)){ layer.removeLayer(m); markers.delete(id); }
}
function renderMarkers(){
  const b = viewBounds(0.05), cap = markerCap();
  if(mode === "voli"){
    syncMarkers([], shipMarkers, shipLayer, shipCats, "ship");
    const visF = [...flights.values()].filter(a=>activeFlights.has(a.category)&&inView(a.lat,a.lon,b));
    syncMarkers(sample(visF, cap, a=>a.category==="militari"?0:1), flightMarkers, flightLayer, flightCats, "flight");
    updateCounts(visF.length, 0);
  } else {
    syncMarkers([], flightMarkers, flightLayer, flightCats, "flight");
    const visS = [...ships.values()].filter(s=>activeShips.has(s.category)&&inView(s.lat,s.lon,b));
    syncMarkers(sample(visS, cap, s=>s.category==="militari"?0:1), shipMarkers, shipLayer, shipCats, "ship");
    updateCounts(0, visS.length);
  }
}
function updateCounts(visF, visS){
  $(".plane-count").textContent = `✈ ${visF}`;
  $(".ship-count").textContent = `▲ ${visS}`;
  $(".plane-count").hidden = mode !== "voli";
  $(".ship-count").hidden = mode !== "navi";
  const fc={}, sc={};
  for(const a of flights.values()) fc[a.category]=(fc[a.category]||0)+1;
  for(const s of ships.values()) sc[s.category]=(sc[s.category]||0)+1;
  for(const k of Object.keys(flightCats)) $("#count-flight-"+k).textContent = fc[k]||0;
  for(const k of Object.keys(shipCats)) $("#count-ship-"+k).textContent = sc[k]||0;
}

/* ---------- UI ---------- */
function makeChips(el, cats, active, kind){
  el.innerHTML = "";
  for(const [key,cat] of Object.entries(cats)){
    const b=document.createElement("button"); b.type="button"; b.dataset.kind=kind; b.dataset.key=key;
    b.innerHTML=`<span class="dot" style="background:${cat.color}"></span>${cat.label}<span class="count" id="count-${kind}-${key}">0</span>`;
    b.onclick=()=>{ active.has(key)?active.delete(key):active.add(key); b.classList.toggle("off",!active.has(key)); updateHidden(); renderMarkers(); };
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
  $("#detail").hidden = true; selected = null; detailOpenSince = 0; routeLayer.clearLayers();
  updateHidden(); renderMarkers();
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
  paused=!paused; $("#pauseBtn").textContent=paused?"▶":"Ⅱ";
  $("#pauseBtn").title=paused?"Riprendi aggiornamenti":"Pausa aggiornamenti";
  setStatus(paused?"Aggiornamenti in pausa":"Aggiornamenti ripresi");
  if(!paused) scheduleRefresh(0); else clearTimeout(refreshTimer);
};
$("#detailClose").onclick=()=>{ $("#detail").hidden=true; selected=null; detailOpenSince=0; routeLayer.clearLayers(); scheduleRefresh(400); };
function setStatus(text){ $("#status").textContent=text; }
function distanceText(lat,lon){
  if(!userLatLng) return "";
  const km=map.distance(userLatLng,[lat,lon])/1000;
  return `<p>Distanza da te: <strong>${km<10?km.toFixed(1):Math.round(km)} km</strong></p>`;
}
async function showFlight(a){
  selected={kind:"flight",id:a.hex}; detailOpenSince=Date.now();
  const name=(a.flight||a.r||a.hex||"Volo").trim();
  $("#detailBody").innerHTML=`<h2>✈ ${esc(name)}</h2>
    <p>${esc(flightCats[a.category].label)} · ${esc(a.t||"tipo non noto")} · ${esc(a.r||"registrazione non nota")}</p>
    <p>Quota: <strong>${a.alt_baro==="ground"?"a terra":Number.isFinite(a.alt_baro)?Math.round(a.alt_baro*0.3048).toLocaleString("it-IT")+" m":"—"}</strong>
    · Velocità: <strong>${Number.isFinite(a.gs)?Math.round(a.gs*1.852)+" km/h":"—"}</strong>
    · Rotta: <strong>${Number.isFinite(a.track)?Math.round(a.track)+"°":"—"}</strong></p>
    ${distanceText(a.lat,a.lon)}<p id="routeInfo">Cerco compagnia e rotta…</p><p>Fonte: ${esc(a.source||"ADS-B")}</p>`;
  $("#detail").hidden=false; routeLayer.clearLayers();
  if(name){
    try{
      const data=await fetchJson(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(name)}`,9000,null,600000);
      const route=data.response?.flightroute;
      if(route && selected?.id===a.hex){
        const o=route.origin,d=route.destination;
        $("#routeInfo").innerHTML=`<span class="route">${esc(o?.iata_code||o?.icao_code||"?")} → ${esc(d?.iata_code||d?.icao_code||"?")}</span><br>
          ${esc(route.airline?.name||"")} · ${esc(o?.municipality||o?.name||"")} → ${esc(d?.municipality||d?.name||"")}`;
        if(o?.latitude&&d?.latitude){
          L.polyline([[o.latitude,o.longitude],[a.lat,a.lon],[d.latitude,d.longitude]],
            {renderer:canvasRenderer,color:"#ffb02e",weight:2,dashArray:"6 7",opacity:.85}).addTo(routeLayer);
        }
      } else if(selected?.id===a.hex) $("#routeInfo").textContent="Rotta non disponibile nella banca dati.";
    }catch(e){ if(selected?.id===a.hex) $("#routeInfo").textContent="Rotta non disponibile al momento."; }
  }
}
function showShip(s){
  selected={kind:"ship",id:String(s.mmsi)}; detailOpenSince=Date.now();
  $("#detailBody").innerHTML=`<h2>▲ ${esc(s.name||("MMSI "+s.mmsi))}</h2>
    <p>${esc(shipCats[s.category].label)}${s.vesselType?" · "+esc(s.vesselType):""} · MMSI ${esc(s.mmsi)}${s.imo?" · IMO "+esc(s.imo):""}</p>
    <p>Velocità: <strong>${Number.isFinite(s.sog)?Number(s.sog).toFixed(1)+" nodi":"—"}</strong>
    · Rotta: <strong>${Number.isFinite(s.cog)?Math.round(s.cog)+"°":"—"}</strong>
    ${s.destination?`· Destinazione dichiarata: <strong>${esc(s.destination)}</strong>`:""}</p>
    ${distanceText(s.lat,s.lon)}<p>Fonte: ${esc(s.source||"AIS")}${s.positionAt?" · posizione "+esc(new Date(s.positionAt).toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})):""}</p>`;
  $("#detail").hidden=false; routeLayer.clearLayers();
}

/* ---------- Refresh intelligente ---------- */
function refreshInterval(){ const z=map.getZoom(); return z<=3?45000 : z<=6?30000 : 15000; }
async function refresh(){
  if(paused || document.hidden) return;
  const gen = ++refreshGen;
  if(refreshCtl) refreshCtl.abort(); /* annulla le fetch obsolete */
  refreshCtl = new AbortController();
  const signal = refreshCtl.signal;
  setStatus("Aggiornamento area visibile…");
  try{
    await (mode==="voli" ? loadFlights(signal) : loadShips(signal));
    if(gen !== refreshGen || signal.aborted) return;
    renderMarkers(); /* aggiorna solo i marker: mai ricentrare la mappa qui */
    const now=new Date().toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
    const total = mode==="voli" ? flights.size : ships.size;
    if(!total) setStatus(mode==="voli" ? "Nessun volo in quest'area o fonte non raggiungibile" : "Nessuna nave in quest'area o fonte non raggiungibile");
    else setStatus(`Aggiornato ${now} · in quest'area ${mode==="voli" ? "✈ "+flights.size : "▲ "+ships.size}`);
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
map.on("moveend zoomend", ()=>{
  syncLabels();
  renderMarkers();               /* subito, dai dati già in memoria */
  scheduleRefresh(700);          /* nuovi dati solo quando smetti di muoverti */
  if(weatherOn.size) scheduleWeather(700);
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

/* ---------- Meteo solo area visibile, solo layer attivi ---------- */
let weatherCtl = null;
async function loadWeather(){
  if(!weatherOn.size){ weatherLayer.clearLayers(); $("#weatherLegend").hidden=true; $("#weatherStatus").textContent=""; return; }
  if(weatherCtl) weatherCtl.abort();
  weatherCtl = new AbortController();
  $("#weatherStatus").textContent="carico…";
  const b=map.getBounds(), z=map.getZoom();
  const cols = z<=3?4 : z<=6?5 : 6, rows = z<=3?3 : 4;
  const points=[];
  for(let i=0;i<cols;i++) for(let j=0;j<rows;j++)
    points.push([clamp(b.getSouth()+(b.getNorth()-b.getSouth())*(j+.5)/rows,-80,80),
                 clamp(b.getWest()+(b.getEast()-b.getWest())*(i+.5)/cols,-180,180)]);
  try{
    const lat=points.map(p=>p[0].toFixed(2)).join(","), lon=points.map(p=>p[1].toFixed(2)).join(",");
    const data=await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,rain,snowfall,wind_speed_10m,wind_direction_10m&timezone=auto`,14000,weatherCtl.signal,600000);
    const rowsData=Array.isArray(data)?data:[data];
    weatherLayer.clearLayers();
    rowsData.forEach((row,i)=>{
      const [la,lo]=points[i], cur=row.current||{};
      if(weatherOn.has("rain")&&(cur.precipitation>0||cur.rain>0||cur.snowfall>0)){
        L.circle([la,lo],{renderer:canvasRenderer,radius:Math.max(20000,map.distance([la,lo],[la,lo+1])*.4),
          color:cur.snowfall>0?"#e0f2fe":"#38bdf8",weight:1,fillColor:cur.snowfall>0?"#e0f2fe":"#0284c7",fillOpacity:.28})
          .bindTooltip(`${cur.snowfall>0?"Neve":"Pioggia"} ${cur.precipitation??0} mm`).addTo(weatherLayer);
      }
      if(weatherOn.has("wind")&&Number.isFinite(cur.wind_direction_10m)){
        const deg=(cur.wind_direction_10m+180)%360, size=clamp(15+(cur.wind_speed_10m||0)*.4,15,30);
        L.marker([la,lo],{interactive:false,icon:L.divIcon({className:"vehicle-icon",iconSize:[34,34],iconAnchor:[17,17],
          html:`<div class="weather-arrow" style="font-size:${size}px;transform:rotate(${deg}deg)">↑</div>`})}).addTo(weatherLayer);
      }
      if(weatherOn.has("temp")&&Number.isFinite(cur.temperature_2m)){
        L.marker([la,lo],{interactive:false,icon:L.divIcon({className:"vehicle-icon",iconSize:[54,24],iconAnchor:[27,12],
          html:`<div class="weather-temp">${Math.round(cur.temperature_2m)}°C</div>`})}).addTo(weatherLayer);
      }
    });
    $("#weatherStatus").textContent="Open-Meteo";
    const legend=[];
    if(weatherOn.has("wind")) legend.push("Frecce: direzione verso cui soffia il vento");
    if(weatherOn.has("rain")) legend.push("Zone azzurre: pioggia · bianche: neve");
    if(weatherOn.has("temp")) legend.push("Etichette: temperatura attuale");
    $("#weatherLegend").textContent=legend.join(" · "); $("#weatherLegend").hidden=false;
  }catch(e){ if(!weatherCtl.signal.aborted) $("#weatherStatus").textContent="meteo non disponibile"; }
}
function scheduleWeather(delay=500){ clearTimeout(weatherTimer); weatherTimer=setTimeout(loadWeather,delay); }
document.querySelectorAll("[data-weather]").forEach(b=>b.onclick=()=>{
  const key=b.dataset.weather;
  weatherOn.has(key)?weatherOn.delete(key):weatherOn.add(key);
  b.setAttribute("aria-pressed",String(weatherOn.has(key)));
  scheduleWeather(0);
});

setMode(mode, false);
refresh();
console.info("Mappa voli e navi build",BUILD);
