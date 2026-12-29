"use strict";
const BUILD = "20261229a";
const REFRESH_MS = 15000;
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));

const map = L.map("map", {worldCopyJump:true, zoomControl:true, attributionControl:true}).setView([28, 12], 2);
L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
  subdomains:"abcd", maxZoom:19,
  attribution:'© OpenStreetMap · © CARTO · Voli airplanes.live · Navi Open Waters/facha.dev/Digitraffic · Meteo Open-Meteo'
}).addTo(map);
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
let flightMarkers = new Map(), shipMarkers = new Map();
let paused = false, refreshing = false, refreshQueued = false;
let userLatLng = null, userMarker = null, userCircle = null;
let selected = null;
const weatherOn = new Set();
let weatherTimer = null;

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
const cargoPrefixes = new Set(["FDX","UPS","GTI","CLX","BOX","ABW","MPH","NCA","CKS","KAL","CAL","EVA","UAE","QTR","THY","SIA","CPA","AHK","DHK","BCS","TAY","LCO","MSR","ICL","AZG","SRR","ABX","ATN","WGN","KFS","PAC","MNB","TUP","VDA","ADB"]);
const militaryPrefixes = new Set(["RCH","REACH","CNV","NAVY","ARMY","USAF","RAF","RRR","ASY","GAF","FAF","IAM","AME","PLF","HUAF","CEF","SVF","NOW","DAF","BAF","NAF","LAGR","QID","HERKY","DUKE","EVAC","PAT","SAM","AF1","AF2","VENUS","EXEC","SPAR","BOXER","JAKE","TOPCAT","NATO","MAGMA","CFC","CFC","RSD","TTF","SHF","UAF","PSAF"]);
const militaryTypes = new Set(["C17","C130","C30J","A400","K35R","KC35","KC10","K35E","C5M","C5","E3CF","E3TF","E6","P8","P3","EP3","RC35","U2","RQ4","MQ9","F16","F15","F18","F35","F22","EUFI","TOR","RFAL","GRIP","A10","B52","B1","B2","T38","T6","H47","H60","H64","NH90","EH10","A109","AS32","C295","C27J","CN35","AT72","P180"]);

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
  const hidden=(Object.keys(flightCats).length-activeFlights.size)+(Object.keys(shipCats).length-activeShips.size);
  $("#hiddenCount").textContent=hidden?`(${hidden} nascoste)`:"";
}
updateHidden();

const regions={world:[[28,12],2],europe:[[49,14],4],americas:[[18,-92],3],africa:[[6,20],3],asia:[[31,92],3],oceania:[[-27,146],4]};
document.querySelectorAll("[data-region]").forEach(b=>b.onclick=()=>{
  document.querySelectorAll("[data-region]").forEach(x=>x.classList.toggle("active",x===b));
  const [center,zoom]=regions[b.dataset.region]; map.setView(center,zoom); scheduleRefresh(250);
});
$("#pauseBtn").onclick=()=>{
  paused=!paused; $("#pauseBtn").textContent=paused?"▶":"Ⅱ";
  $("#pauseBtn").title=paused?"Riprendi aggiornamenti":"Pausa aggiornamenti";
  setStatus(paused?"Aggiornamenti in pausa":"Aggiornamenti ripresi");
  if(!paused) scheduleRefresh(0);
};
$("#detailClose").onclick=()=>{ $("#detail").hidden=true; selected=null; routeLayer.clearLayers(); };

function setStatus(text){ $("#status").textContent=text; }
async function fetchJson(url, timeout=12000){
  const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),timeout);
  try{
    const r=await fetch(url,{signal:ctl.signal,headers:{Accept:"application/json"}});
    if(!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}
function boundsCenters(points, max){
  const b=map.getBounds(), c=map.getCenter();
  const inside=points.filter(([lat,lon])=>b.pad(.35).contains([lat,lon]));
  const sorted=(inside.length?inside:points).slice().sort((a,b2)=>map.distance(c,a)-map.distance(c,b2));
  const out=[[c.lat,c.lng]];
  for(const p of sorted){ if(out.length>=max) break; if(out.every(q=>map.distance(q,p)>350000)) out.push(p); }
  return out;
}
function classifyFlight(a, militaryIds){
  const flight=(a.flight||"").trim().toUpperCase(), prefix=flight.slice(0,3), type=(a.t||"").toUpperCase();
  if(militaryIds.has((a.hex||"").toLowerCase()) || militaryPrefixes.has(prefix) || militaryTypes.has(type) || a.dbFlags===1) return "militari";
  if(cargoPrefixes.has(prefix) || /cargo|freight|logistics/i.test(a.ownOp||"")) return "cargo";
  if(/^[A-Z]{3}\d/.test(flight)) return "linea";
  return "altri";
}
async function loadFlights(){
  const centers=boundsCenters(hubs, map.getZoom()<=3?9:5);
  const radius=map.getZoom()<=3?250:clamp(Math.round(map.distance(map.getCenter(),map.getBounds().getNorthEast())/1852),35,250);
  const militaryIds=new Set(); let ok=0, errors=0; const found=new Map();
  try{
    const mil=await fetchJson("https://api.airplanes.live/v2/mil",10000);
    for(const a of mil.ac||[]) if(a.hex) militaryIds.add(a.hex.toLowerCase());
  }catch(e){ errors++; }
  for(const [lat,lon] of centers){
    try{
      const data=await fetchJson(`https://api.airplanes.live/v2/point/${lat.toFixed(3)}/${lon.toFixed(3)}/${radius}`,12000);
      ok++;
      for(const a of data.ac||[]){
        if(typeof a.lat!=="number"||typeof a.lon!=="number"||!a.hex) continue;
        found.set(a.hex.toLowerCase(), {...a, category:classifyFlight(a,militaryIds), source:"airplanes.live"});
      }
    }catch(e){ errors++; }
    await sleep(260);
  }
  // Fallback dichiarato: adsb.lol/adsb.fi rispondono ai server ma senza CORS;
  // il browser può bloccarli. Li proviamo solo se la fonte principale non dà nulla.
  if(!found.size){
    const c=map.getCenter();
    for(const url of [
      `https://api.adsb.lol/v2/lat/${c.lat.toFixed(3)}/lon/${c.lng.toFixed(3)}/dist/${radius}`,
      `https://opendata.adsb.fi/api/v3/lat/${c.lat.toFixed(3)}/lon/${c.lng.toFixed(3)}/dist/${radius}`
    ]){
      try{
        const data=await fetchJson(url,9000);
        for(const a of data.ac||data.aircraft||[]){
          if(typeof a.lat!=="number"||typeof a.lon!=="number"||!a.hex) continue;
          found.set(a.hex.toLowerCase(), {...a, category:classifyFlight(a,militaryIds), source:url.includes("adsb.lol")?"adsb.lol":"adsb.fi"});
        }
        if(found.size) break;
      }catch(e){ errors++; }
    }
  }
  if(found.size) flights=found;
  return {ok,errors,count:found.size};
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
  found.set(String(s.mmsi), {...old,...s, category:shipCategory(s.type)});
}
async function loadShips(){
  const found=new Map(); let ok=0,errors=0;
  const b=map.getBounds();
  const boxes=[];
  if(map.getZoom()>=4){
    const south=clamp(b.getSouth(),-80,80), north=clamp(b.getNorth(),-80,80);
    const west=clamp(b.getWest(),-180,180), east=clamp(b.getEast(),-180,180);
    const latStep=Math.max(2,(north-south)/3), lonStep=Math.max(2,(east-west)/3);
    for(let lat=south;lat<north&&boxes.length<6;lat+=latStep)
      for(let lon=west;lon<east&&boxes.length<6;lon+=lonStep)
        boxes.push([lat,lon,Math.min(north,lat+latStep),Math.min(east,lon+lonStep)]);
  } else {
    for(const [lat,lon] of boundsCenters(ports,6)) boxes.push([lat-3,lon-4,lat+3,lon+4]);
  }
  for(const box of boxes){
    try{
      const data=await fetchJson(`https://ais.openwaters.io/v1/vessels?bbox=${box.map(v=>v.toFixed(3)).join(",")}&kind=vessel&max_age=2h`,12000);
      ok++;
      for(const f of data.features||[]){
        const p=f.properties||{}, coords=f.geometry?.coordinates||[];
        addShip(found,{mmsi:p.mmsi||f.id,name:p.name,type:p.type,lat:coords[1],lon:coords[0],
          sog:p.sog,cog:p.cog,heading:p.heading,destination:p.destination,source:"Open Waters AIS",positionAt:p.position_at});
      }
    }catch(e){ errors++; }
    await sleep(180);
  }
  if(found.size<20){
    for(const [lat,lon] of boundsCenters(ports,6)){
      try{
        const data=await fetchJson(`https://api.facha.dev/v1/ship/radius/${lat}/${lon}/30`,10000);
        ok++;
        for(const s of Array.isArray(data)?data:[]){
          addShip(found,{mmsi:s.mmsi,name:s.name,type:s.type,vesselType:s.vesselType,lat:s.latitude,lon:s.longitude,
            sog:s.speedOverGround,cog:s.courseOverGround,heading:s.heading,destination:s.destination,
            imo:s.imoNumber,callSign:s.callSign,source:"facha.dev AIS",positionAt:s.timestamp});
        }
      }catch(e){ errors++; }
      await sleep(180);
    }
  }
  if(b.intersects(L.latLngBounds([54,10],[66,31]))){
    try{
      const [loc,meta]=await Promise.all([
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/locations",12000),
        fetchJson("https://meri.digitraffic.fi/api/ais/v1/vessels",12000)
      ]);
      const byMmsi=new Map((meta||[]).map(v=>[String(v.mmsi),v])); ok++;
      for(const f of loc.features||[]){
        const p=f.properties||{}, m=byMmsi.get(String(p.mmsi))||{}, coords=f.geometry?.coordinates||[];
        addShip(found,{mmsi:p.mmsi,name:m.name,type:m.shipType,lat:coords[1],lon:coords[0],sog:p.sog,cog:p.cog,
          heading:p.heading,destination:m.destination,imo:m.imo,callSign:m.callSign,source:"Digitraffic AIS"});
      }
    }catch(e){ errors++; }
  }
  if(found.size) ships=found;
  return {ok,errors,count:found.size};
}
function planeIcon(cat,track){
  const color=flightCats[cat].color, deg=Number.isFinite(track)?track:0;
  return L.divIcon({className:"vehicle-icon",iconSize:[22,22],iconAnchor:[11,11],
    html:`<div class="vehicle" style="transform:rotate(${deg}deg)"><svg viewBox="0 0 24 24"><path fill="${color}" stroke="rgba(0,0,0,.65)" stroke-width=".7" d="M12 1.5 14 9l7.5 4.2v2.3L14 13.4V19l2.4 1.8v1.7L12 21.2l-4.4 1.3v-1.7L10 19v-5.6L2.5 15.5v-2.3L10 9z"/></svg></div>`});
}
function shipIcon(cat,heading){
  const color=shipCats[cat].color, deg=Number.isFinite(heading)?heading:0;
  return L.divIcon({className:"vehicle-icon",iconSize:[18,20],iconAnchor:[9,10],
    html:`<div class="vehicle" style="color:${color};transform:rotate(${deg}deg)"><div class="ship-marker"></div></div>`});
}
function renderMarkers(){
  const bounds=map.getBounds().pad(.12);
  const visibleFlights=[...flights.values()].filter(a=>activeFlights.has(a.category)&&bounds.contains([a.lat,a.lon])).slice(0,2200);
  const visibleShips=[...ships.values()].filter(s=>activeShips.has(s.category)&&bounds.contains([s.lat,s.lon])).slice(0,2200);
  const keepF=new Set(), keepS=new Set();
  for(const a of visibleFlights){
    const id=a.hex.toLowerCase(); keepF.add(id);
    let m=flightMarkers.get(id);
    if(!m){ m=L.marker([a.lat,a.lon],{icon:planeIcon(a.category,a.track)}).addTo(flightLayer); m.on("click",()=>showFlight(a)); flightMarkers.set(id,m); }
    else { m.setLatLng([a.lat,a.lon]); m.setIcon(planeIcon(a.category,a.track)); m.off("click"); m.on("click",()=>showFlight(a)); }
  }
  for(const [id,m] of flightMarkers) if(!keepF.has(id)){ flightLayer.removeLayer(m); flightMarkers.delete(id); }
  for(const s of visibleShips){
    const id=String(s.mmsi); keepS.add(id);
    const heading=Number.isFinite(s.heading)&&s.heading!==511?s.heading:s.cog;
    let m=shipMarkers.get(id);
    if(!m){ m=L.marker([s.lat,s.lon],{icon:shipIcon(s.category,heading)}).addTo(shipLayer); m.on("click",()=>showShip(s)); shipMarkers.set(id,m); }
    else { m.setLatLng([s.lat,s.lon]); m.setIcon(shipIcon(s.category,heading)); m.off("click"); m.on("click",()=>showShip(s)); }
  }
  for(const [id,m] of shipMarkers) if(!keepS.has(id)){ shipLayer.removeLayer(m); shipMarkers.delete(id); }
  updateCounts();
}
function updateCounts(){
  $(".plane-count").textContent=`✈ ${flights.size}`;
  $(".ship-count").textContent=`▲ ${ships.size}`;
  for(const k of Object.keys(flightCats)) $("#count-flight-"+k).textContent=[...flights.values()].filter(a=>a.category===k).length;
  for(const k of Object.keys(shipCats)) $("#count-ship-"+k).textContent=[...ships.values()].filter(s=>s.category===k).length;
}
function distanceText(lat,lon){
  if(!userLatLng) return "";
  const km=map.distance(userLatLng,[lat,lon])/1000;
  return `<p>Distanza da te: <strong>${km<10?km.toFixed(1):Math.round(km)} km</strong></p>`;
}
async function showFlight(a){
  selected={kind:"flight",id:a.hex};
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
      const data=await fetchJson(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(name)}`,9000);
      const route=data.response?.flightroute;
      if(route && selected?.id===a.hex){
        const o=route.origin,d=route.destination;
        $("#routeInfo").innerHTML=`<span class="route">${esc(o?.iata_code||o?.icao_code||"?")} → ${esc(d?.iata_code||d?.icao_code||"?")}</span><br>
          ${esc(route.airline?.name||"")} · ${esc(o?.municipality||o?.name||"")} → ${esc(d?.municipality||d?.name||"")}`;
        if(o?.latitude&&d?.latitude){
          L.polyline([[o.latitude,o.longitude],[a.lat,a.lon],[d.latitude,d.longitude]],
            {color:"#ffb02e",weight:2,dashArray:"6 7",opacity:.85}).addTo(routeLayer);
        }
      } else if(selected?.id===a.hex) $("#routeInfo").textContent="Rotta non disponibile nella banca dati.";
    }catch(e){ if(selected?.id===a.hex) $("#routeInfo").textContent="Rotta non disponibile al momento."; }
  }
}
function showShip(s){
  selected={kind:"ship",id:String(s.mmsi)};
  $("#detailBody").innerHTML=`<h2>▲ ${esc(s.name||("MMSI "+s.mmsi))}</h2>
    <p>${esc(shipCats[s.category].label)}${s.vesselType?" · "+esc(s.vesselType):""} · MMSI ${esc(s.mmsi)}${s.imo?" · IMO "+esc(s.imo):""}</p>
    <p>Velocità: <strong>${Number.isFinite(s.sog)?Number(s.sog).toFixed(1)+" nodi":"—"}</strong>
    · Rotta: <strong>${Number.isFinite(s.cog)?Math.round(s.cog)+"°":"—"}</strong>
    ${s.destination?`· Destinazione dichiarata: <strong>${esc(s.destination)}</strong>`:""}</p>
    ${distanceText(s.lat,s.lon)}<p>Fonte: ${esc(s.source||"AIS")}${s.positionAt?" · posizione "+esc(new Date(s.positionAt).toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})):""}</p>`;
  $("#detail").hidden=false; routeLayer.clearLayers();
}
async function refresh(){
  if(paused) return;
  if(refreshing){ refreshQueued=true; return; }
  refreshing=true;
  setStatus("Aggiornamento dati reali…");
  try{
    const [f,s]=await Promise.allSettled([loadFlights(),loadShips()]);
    renderMarkers(); // aggiorna solo marker: mai setView/fitBounds qui
    const now=new Date().toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
    const fCount=f.status==="fulfilled"?f.value.count:0, sCount=s.status==="fulfilled"?s.value.count:0;
    if(!flights.size&&!ships.size) setStatus("Fonti non raggiungibili dal browser in questo momento");
    else setStatus(`Aggiornato ${now} · voli ${fCount} · navi ${sCount}`);
  } finally {
    refreshing=false;
    if(refreshQueued&&!paused){ refreshQueued=false; setTimeout(refresh,350); }
  }
}
let refreshDebounce=null;
function scheduleRefresh(delay=700){
  clearTimeout(refreshDebounce);
  refreshDebounce=setTimeout(()=>{ if(!paused) refresh(); },delay);
}
map.on("moveend zoomend",()=>{ renderMarkers(); scheduleRefresh(900); if(weatherOn.size) scheduleWeather(900); });
setInterval(()=>{ if(!paused&&!document.hidden) refresh(); },REFRESH_MS);
document.addEventListener("visibilitychange",()=>{ if(!document.hidden&&!paused) scheduleRefresh(100); });

async function search(){
  const q=$("#search").value.trim(); if(!q) return;
  const ql=q.toLowerCase();
  const f=[...flights.values()].find(a=>(a.flight||"").trim().toLowerCase()===ql||(a.r||"").toLowerCase()===ql||a.hex.toLowerCase()===ql);
  if(f){ map.setView([f.lat,f.lon],Math.max(map.getZoom(),7)); showFlight(f); setPanel(false); return; }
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
        ship.category=shipCategory(ship.type); ships.set(String(ship.mmsi),ship); renderMarkers();
        map.setView([ship.lat,ship.lon],8); showShip(ship); setPanel(false); return;
      }
    }
  }catch(e){}
  setStatus(`Nessun mezzo trovato per “${q}” nei dati caricati`);
}
$("#searchBtn").onclick=search;
$("#search").addEventListener("keydown",e=>{ if(e.key==="Enter") search(); });

function locate(center=false){
  if(!navigator.geolocation){ setStatus("Geolocalizzazione non supportata"); return; }
  navigator.geolocation.watchPosition(pos=>{
    userLatLng=[pos.coords.latitude,pos.coords.longitude];
    if(!userMarker){
      userMarker=L.marker(userLatLng,{icon:L.divIcon({className:"vehicle-icon",html:'<div class="user-dot"></div>',iconSize:[18,18],iconAnchor:[9,9]}),zIndexOffset:1000}).addTo(map);
      userCircle=L.circle(userLatLng,{radius:pos.coords.accuracy||0,color:"#2f8cff",weight:1,fillOpacity:.08}).addTo(map);
    } else { userMarker.setLatLng(userLatLng); userCircle.setLatLng(userLatLng).setRadius(pos.coords.accuracy||0); }
    if(center){ map.setView(userLatLng,Math.max(map.getZoom(),9)); center=false; }
  },err=>setStatus("Posizione non disponibile: controlla il permesso"),{enableHighAccuracy:true,maximumAge:10000,timeout:15000});
}
$("#locateBtn").onclick=()=>{ if(userLatLng) map.setView(userLatLng,Math.max(map.getZoom(),9)); else locate(true); };
locate(false);

async function loadWeather(){
  if(!weatherOn.size){ weatherLayer.clearLayers(); $("#weatherLegend").hidden=true; $("#weatherStatus").textContent=""; return; }
  $("#weatherStatus").textContent="carico…";
  const b=map.getBounds(), points=[];
  for(let i=0;i<5;i++) for(let j=0;j<4;j++)
    points.push([b.getSouth()+(b.getNorth()-b.getSouth())*(j+.5)/4,b.getWest()+(b.getEast()-b.getWest())*(i+.5)/5]);
  try{
    const lat=points.map(p=>p[0].toFixed(3)).join(","), lon=points.map(p=>p[1].toFixed(3)).join(",");
    const data=await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,rain,snowfall,wind_speed_10m,wind_direction_10m&timezone=auto`,15000);
    const rows=Array.isArray(data)?data:[data];
    weatherLayer.clearLayers();
    rows.forEach((row,i)=>{
      const [la,lo]=points[i], cur=row.current||{};
      if(weatherOn.has("rain")&&(cur.precipitation>0||cur.rain>0||cur.snowfall>0)){
        L.circle([la,lo],{radius:Math.max(25000,map.distance([la,lo],[la,lo+1])*.45),
          color:cur.snowfall>0?"#e0f2fe":"#38bdf8",weight:1,fillColor:cur.snowfall>0?"#e0f2fe":"#0284c7",fillOpacity:.28})
          .bindTooltip(`${cur.snowfall>0?"Neve":"Pioggia"} ${cur.precipitation??0} mm`).addTo(weatherLayer);
      }
      if(weatherOn.has("wind")&&Number.isFinite(cur.wind_direction_10m)){
        const deg=(cur.wind_direction_10m+180)%360, size=clamp(16+(cur.wind_speed_10m||0)*.45,16,34);
        L.marker([la,lo],{interactive:false,icon:L.divIcon({className:"vehicle-icon",iconSize:[36,36],iconAnchor:[18,18],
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
  }catch(e){ $("#weatherStatus").textContent="meteo non disponibile"; }
}
function scheduleWeather(delay=500){ clearTimeout(weatherTimer); weatherTimer=setTimeout(loadWeather,delay); }
document.querySelectorAll("[data-weather]").forEach(b=>b.onclick=()=>{
  const key=b.dataset.weather;
  weatherOn.has(key)?weatherOn.delete(key):weatherOn.add(key);
  b.setAttribute("aria-pressed",String(weatherOn.has(key)));
  scheduleWeather(0);
});

refresh();
console.info("Mappa voli e navi build",BUILD);
