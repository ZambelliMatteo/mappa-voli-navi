## Build 20270101c — cono direzione istantaneo (2027-01-01)

Matteo: il cono non si aggiornava e deve essere sempre aggiornato.
Cause rimosse: smoothing bussola/GPS (35% verso il nuovo heading a ogni
evento), transizione CSS del cono di 0,25 s e, in modalità navigatore,
rotazione mappa limitata a variazioni oltre 2° e al massimo ogni 250 ms.
Ora ogni evento DeviceOrientation applica subito l'heading grezzo al DOM
e un loop requestAnimationFrame riapplica l'ultimo heading a ogni frame
del display, senza throttle: il limite reale è la frequenza con cui iOS
consegna gli eventi bussola (tipicamente circa 60 Hz) e il refresh dello
schermo, non un timer dell'app. Se arrivano sia evento assoluto sia
relativo, vince l'assoluto per evitare salti tra due alpha diversi.
Cono piccolo come build 20261231l e permessi bussola invariati.

## Build 20270101b — selettore mappa Satellitare più chiaro (2027-01-01)

- Nel selettore dei 3 stili mappa la scritta abbreviata **Sat.** diventa **Satellitare** completa.
- Anteprime con icone riconoscibili: luna per **Nero**, montagne per **Verde**, globo con satellite per **Satellitare**.
- Riga telefono 360–430 px compattata senza togliere le icone accanto a Voli/Navi/Satelliti; scelta stile sempre ricordata in localStorage.

## Build 20270101a — cono direzione ripristinato come build 20261231l (2027-01-01)

- Su richiesta di Matteo (aveva visto la versione vecchia in cache): cono direzione tornato esattamente come build 20261231l — 64 px sfumato, punto blu 18 px, transizione 0,25 s, cono nascosto finché non arriva una direzione.
- Restano i permessi bussola della build m (richiesta diretta nel tocco, stati chiari, fallback GPS), che non cambiano l'aspetto del cono.
- Resto del sito invariato.

## Build 20261231m — cono direzione telefono ben visibile (2026-12-31)

- Cono direzione molto piu grande e contrastato (120 px, bordo chiaro, sopra veicoli/etichette): il cono blu mostra dove punta il telefono.
- Permesso bussola iOS richiesto direttamente nel tocco del pulsante posizione (niente attese prima della richiesta, che potevano far perdere il gesto utente).
- Stati chiari: bussola autorizzata/attiva, negata, senza dati o non supportata, con il percorso Impostazioni iPhone > Safari > Movimento e orientamento.
- Fallback GPS rafforzato: direzione da rotta GPS anche a bassa velocita o ricavata dallo spostamento tra due posizioni.
- Correzione rotazione schermo in landscape; senza direzione il cono resta tenue invece di sparire del tutto.

## Build 20261231l — fusi orari (2026-12-31)

- Toggle **Fusi orari** nella barra meteo in basso, scelta ricordata.
- Confini semplificati dichiarati: meridiani teorici ogni 15°, i confini reali seguono stati/regioni e ora legale.
- Etichette zone principali del mondo con ora locale e offset UTC veri calcolati dal browser (Intl/IANA), aggiornati ogni minuto, sopra la mappa e sotto i veicoli.

# WAVRadar — voli, navi e satelliti in tempo reale

## Build 20261231k — icone modalità ripristinate (2026-12-31)

- Icone accanto a Voli/Navi/Satelliti di nuovo visibili anche su telefono, come prima degli stili mappa.
- Riga modalità + selettore stili compattata (font, padding, icone e campioni più piccoli a 360–430 px) per far stare tutto nella stessa riga senza sovrapposizioni.

## Build 20261231j — 3 stili mappa (2026-12-31)

- Selettore stile mappa compatto a destra, nella stessa riga di Voli/Navi/Satelliti: **Nero** (Esri Dark Gray, quella di prima tutta nera), **Verde** (Esri World Topo: pianure verdi, montagne e rilievi disegnati), **Sat.** (Esri World Imagery, foto satellite con etichette e confini sopra).
- Tile verificate dal vivo 2026-12-31: tutte 200 con CORS *. Scelta ricordata in localStorage (`waradar-map-style`).
- Veicoli, meteo e velo giorno/notte restano sopra ogni stile; etichette leggibili sopra il meteo (il Terreno le ha già nella base, niente doppie).
- Playlist/condividi spostati in colonna a destra sotto il selettore; su telefono 360–430 px modalità e stili stanno nella stessa riga senza sovrapporsi (icone modalità nascoste su telefono, testi restano).

## Build 20261231g — veicoli nascosti durante lo zoom

- Su richiesta di Matteo: durante pinch/zoom gli aerei (e gli altri veicoli) scompaiono un attimo con dissolvenza breve (0,14 s) e ricompaiono appena molla, già ridisegnati alla dimensione corretta del nuovo zoom. Niente effetto ingrandimento delle forme.
- In pan i veicoli restano visibili e seguono la mappa con sola traslazione, come prima. Nessun ridisegno veicoli a ogni frame del pinch: meno lavoro per il telefono durante lo zoom.
- Con animazioni disattivate o prefers-reduced-motion la dissolvenza è istantanea, comportamento invariato.

## Build 20261231f — forme costanti durante lo zoom (ritorno a prima di e)

- Su richiesta di Matteo, annullata la scala CSS del canvas veicoli introdotta in e: zoommando la mappa si ingrandisce ma le forme restano come sono, non si ingrandiscono con la mappa.
- Durante il pinch le sagome vengono ridisegnate a ogni frame (coalescenza rAF) sulla proiezione corrente, con dimensione e cap congelati a inizio gesto; a fine zoom la misura si adegua al nuovo livello. In pan il canvas segue con sola traslazione, senza scala.
- Riduzione sfarfallio mantenuta senza scalare le forme: niente fade out/in, opacità sempre 1, campione stabile per hash e celle geografiche, refresh dati rinviato a fine gesto, cache sprite con sfratto parziale.
- Solo il meteo continua a scalare col gesto, perché è geografia. Categoria Elicotteri militari rossa (build d) invariata.

## Build 20261231e — niente sfarfallio veicoli in zoom/pan

- Rimossa la dissolvenza dei veicoli durante il pinch (fade out/in era lo sfarfallio segnalato): veicoli e meteo restano visibili per tutto il gesto.
- Durante pan e pinch i canvas non vengono ridisegnati: gli stessi pixel seguono la geografia con transform CSS ancorata (traslazione in pan, scala attorno al punto ancorato in pinch, coalescenza a un aggiornamento per frame). Ridisegno nitido solo a fine gesto, o un solo ri-ancoraggio se il pan supera il margine pre-disegnato.
- Refresh dati durante il gesto rinviato a fine gesto: niente clearRect a metà movimento.
- Campione a vista larga su celle geografiche fisse (non più celle schermo): spostando la mappa i veicoli mostrati non si rimescolano. Cap disegno stabile durante il gesto e adattamento più dolce fuori gesto; misura sagome continua con lo zoom frazionario; cache sprite con sfratto parziale invece di svuotamento totale.

## Build 20261231d — categoria Elicotteri militari (sagoma rossa)

- Nuova categoria/filtro **Elicotteri militari**: elicotteri militari e delle forze dell'ordine (es. AW169 VOLPE Guardia di Finanza, AW139 IAM Aeronautica) restano militari ma con sagoma elicottero **rossa** e categoria propria in scheda, distinta da Militari (aerei) e da Elicotteri civili ciano. Legenda in Filtri.
- SAMU e soccorso medico civile non sono militari: prima il prefisso SAM li classificava Militari (SAMU38 EC45 medico francese); ora SAMU resta Elicotteri, SAM+numero resta Special Air Mission. Evidenze militari: feed militari, dbFlags, operatore, callsign noti (VOLPE/IAM/polizia/carabinieri/guardia di finanza...), registrazione militare italiana MMxxxxx.
- Se il filtro Militari era nascosto, la nuova categoria nasce nascosta; altrimenti visibile. Cache vecchia riclassificata.
- Limite: classificazione dedotta da callsign/operatore/tipo/feed; se nessuna fonte dichiara operatore o evidenza militare, un elicottero militare può restare in Elicotteri.

## Build 20261231c — elicotteri riconosciuti in tutto il mondo

- Causa: lista tipi elicottero corta (mancavano AW139=A139, AW169=A169, AW189=A189, H125=AS50, H130=EC30, Bell 429/505, MD902 e molti altri) e categoria militare/privata prima di elicottero: foto elicottero ma sagoma/categoria aereo.
- Designatori ICAO globali Leonardo/Agusta, Airbus/Eurocopter, Bell, Sikorsky, MD, Robinson, Mil/Kamov, HAL, cinesi e militari; emettitore ADS-B A7 e descrizione; elicottero ha priorità su militare/linea/privato in categoria, sagoma e filtro.
- Tipo mancante da alcune fonti: verifica hexdb per hex all'apertura scheda e riclassificazione se elicottero. Cache mezzi vecchia riclassificata.
- Limite: se nessuna fonte dichiara tipo/emettitore e hexdb non lo conosce, resta categoria dedotta; foto planespotters per registrazione può essere di un mezzo precedente con stessa registrazione.


WAVRadar è il nome del sito (titolo pagina, intestazione e README): **W** = Water (navi), **A** = Air (aerei), **V** = Void (il vuoto, satelliti). Rinominato da WARadar il 2026-12-30; le chiavi localStorage `waradar-*` restano invariate per non perdere impostazioni e playlist salvate. L'URL resta https://zambellimatteo.github.io/mappa-voli-navi/ perché la repository GitHub si chiama ancora `mappa-voli-navi`: rinominarla cambierebbe l'URL e va deciso a parte.

Sito statico per GitHub Pages con mappa mondiale interattiva di voli, navi e meteo.

## Build 20261231b — tutte le fonti gratuite raggiungibili

Ricerca esaustiva altre API America/Europa/Asia/Oceania/Africa,
verificate dal vivo 2026-12-31 (status, CORS, conteggi):

- **Aerei — Flightradar24 aggiunto**: feed pubblico non ufficiale,
  diretto CORS solo proprio dominio, via proxy pubblici 200 CORS *,
  full_count circa 13.500 nel mondo, risposta cappata 1.500 per
  bounds. Vista suddivisa in max 6 tasselli, cache 45 s, background,
  dedupe hex. Aggiunge MLAT/FLARM/satellitare/FAA non visti da
  adsb.lol/adsb.fi/AvioADSB. Feed non ufficiale: può cambiare o
  limitare senza preavviso, fallback resta sulle altre fonti.
- **Navi — EuRIS aggiunto**: vie navigabili interne europee, via
  proxy 200 CORS * (diretto niente CORS), Rotterdam count 2.279,
  pagina max 100, max 5 pagine, dati anonimizzati senza MMSI/nome.
  Attribuzione: API/Service Tracks incorporated from EuRIS
  (eurisportal.eu).
- **Navi — Hormuz Ship Monitor aggiunto**: Golfo Persico/Oman, via
  proxy 200 CORS *, 2.670 navi, aggiornamento circa 30 min, CC BY
  4.0, payload circa 0,9 MB quindi solo con Golfo in vista e cache
  30 min.
- **Satelliti — 16 gruppi CelesTrak aggiunti**: oneweb 683, kuiper
  451, qianfan 275, hulianwang 266, globalstar 36, orbcomm 14, ses
  71, eutelsat 29, telesat 17, other-comm 31, x-comm 58, gnss 156,
  military 94, radar 10, engineering 34, education 6 (circa 2.200
  oggetti in più, CSV/CORS * verificati).

Scartate con motivo (verifica 2026-12-31): airplanes.live e
adsb.one 403 chiave richiesta anche via proxy; ADS-B Exchange 402
a pagamento; OpenSky 200 ma CORS solo propria origin e proxy 502;
FlyItalyADSB chiave gratuita ma chiave esposta in statico;
planedata.io 200 CORS * ma ignora bbox, mondo intero 1,9 MB a
richiesta; AISHub solo contributori ricevitore, MarineTraffic 403
Cloudflare, VesselFinder chiave/crediti, BarentsWatch OAuth con
segreto non statico, Danish Maritime solo ZIP storici ~0,5 GB,
Singapore MPA chiave, AIS-catcher chiave feeder; America/Oceania/
Africa/Asia navi: nessun feed governativo live aperto trovato
(archivi storici o commerciali). Satelliti: Space-Track/N2YO
chiave, SatNOGS niente CORS e metadati senza elementi orbitali
completi, active CelesTrak 17.026 oggetti/2,5 MB e Starlink
11.159 restano campione per propagazione telefono.

Limite onesto finale: "tutti" letteralmente non esiste gratis:
aerei senza ricevitore/satellite commerciale in oceani e regioni
remote, navi pieno oceano AIS satellitare a pagamento, satelliti
catalogo completo con detriti e Starlink intero troppo pesanti da
propagare sul telefono. WAVRadar ora unisce tutte le fonti
gratuite senza chiave raggiungibili da browser statico trovate.

## Build 20261231a — percorso durante Insegui, scheda fissa

Premendo "Insegui", percorso/rotta (e scia, o orbita per i satelliti)
resta visibile per tutta la durata dell'inseguimento, anche chiudendo
la scheda, aprendo altri pannelli, selezionando un altro mezzo o con
gli aggiornamenti dati: è disegnato su layer separati dalla selezione
e si rimuove solo con Stop o inseguendo un altro mezzo. Scheda mezzo
fissa: niente scroll orizzontale, pulsanti Insegui/Playlist/Condividi
in griglia a 3 colonne uguali che si restringono a 360-430px, testo a
capo se serve.

## Build 20261230v — zoom pulito e notte liscia

Dal video e dalla foto di Matteo: durante pinch+movimento le sagome
diventavano enormi/duplicate con etichette doppie, e la notte mostrava
un triangolo blu su Arabia/India con linee tratteggiate poco chiare.
Ora durante lo zoom animato sagome, meteo ed etichette svaniscono
dolcemente e tornano nitidi a fine gesto (niente ridisegni a metà
pinch, etichette aggiornate solo a zoom finito). La notte è un unico
poligono liscio per fascia (niente ventaglio di triangoli separati e
sovrapposizioni), senza linee tratteggiate: solo linea ambra
alba/tramonto e velo blu sfumato.

## Build 20261230t — veicoli ancorati alla geografia

Corretto lo slittamento di aerei e navi durante il trascinamento: i canvas
overlay di mezzi e meteo sono più grandi dello schermo (margine 35% e 25%
per lato) e ancorati alle coordinate Leaflet, così durante pan/zoom si
muovono insieme a tile e continenti. Nessun ridisegno o ri-ancoraggio a
metà gesto, anche quando arrivano dati nuovi: gli aggiornamenti visivi
sono rinviati a fine movimento e disegnano subito l'ultima posizione nota.
Prima ogni merge dati ri-ancorava il canvas all'angolo schermo corrente:
i veicoli restavano quasi fermi sullo schermo mentre la mappa scorreva
sotto, poi saltavano alla posizione giusta.

## Build 20261230s — linea giorno/notte geografica

Terminatore rifatto in coordinate geografiche: poligoni vettoriali Leaflet (ventaglio dall'antipode del punto subsolare ai cerchi di altezza Sole 0/-6/-12/-18°) replicati sulle tre copie del mondo (-360/0/+360), più marcatore Sole sulle tre copie. Linea ambra, velo notte e Sole restano fissi rispetto ai continenti durante pan/zoom, senza ridisegni a fine gesto (aggiornamento solo al minuto). Prima era un canvas ancorato allo schermo: nel video a vista mondo la linea si spostava rispetto alla geografia e le copie mondo erano disallineate.

## Build 20261230n — mappa leggibile sotto il meteo

Etichette di città/paesi e confini (Esri Reference) stanno in un pane sopra l'overlay meteo e sotto le sagome dei mezzi, con luminosità/contrasto rinforzati: la mappa resta visibile anche con Temperatura attiva. Opacità meteo ridotta e bilanciata per layer (temperatura, vento, pioggia/neve meno lattiginosi) e slider "Opacità meteo" in Impostazioni → Mappa, salvato nel browser.

## Build 20261230m — filtro Starlink e aerei Visibili a bassa quota

- **Starlink (campione)**: nuova categoria satelliti, **spenta di base**.
  Accendendola scarica gli elementi CelesTrak del gruppo Starlink in CSV
  leggero (solo allora, mai all'avvio) e mostra un **campione limitato**
  (max ~600: i più vicini alla vista/posizione più una selezione
  distribuita nel mondo), non tutta la costellazione di migliaia di
  satelliti. Campione in cache locale 2 ore; spostandosi molto il
  campione si ri-centra. In scheda: paese Stati Uniti (SpaceX), guscio
  orbitale da inclinazione/quota, foto/link Wikipedia e sito ufficiale.
  Limite onesto: la versione esatta (V1/V1.5/V2 Mini/Direct to Cell)
  non è distinguibile dal nome e dagli elementi pubblici.
- **Meteo Vento/Pioggia/Temp. rifatto**: copertura totale dello
  schermo senza rettangolo parziale (bordi estrapolati), griglia
  Open-Meteo più fitta con cache, buchi interpolati dal vicino,
  direzione vento con poche frecce chiare, pioggia e neve distinte,
  legenda mai tagliata con valori reali in area (min/max temperatura,
  vento max, pioggia/neve max). Prestazioni: composite unico a bassa
  risoluzione, nessun blur a pieno schermo.
- **Visibili ora · bassa quota** (Voli): filtro speciale per gli aerei
  **a bassa quota** (decollo/atterraggio/voli bassi): in volo, quota
  max 3.000 m, entro 60 km dalla posizione GPS (o dal centro mappa,
  dichiarato, se il GPS non è disponibile), elevazione almeno 2°.
  Lista "Visibili ora" ordinata con **quota ben visibile**, distanza,
  direzione cardinale, elevazione e dimensione apparente stimata;
  la quota pesa più della distanza, così i più bassi e vicini stanno
  in cima. Tocco su una riga centra l'aereo e apre la scheda. Stima a
  occhio nudo: nuvole e luce possono nasconderli comunque.

## Build 20261230l — app installabile (PWA): link e QR nell'app

Richiesta di Matteo: inquadrando un QR o aprendo un link WAVRadar, se l'app è sulla Home deve aprirsi l'app installata, non il browser; senza app, il browser. Implementato il massimo possibile per una PWA su GitHub Pages: manifest completo (`id`, `scope`, `start_url`, `display: standalone`, icone `any` + `maskable` 192/512, scorciatoie Voli/Navi/Satelliti) e service worker leggero `sw.js` per l'installabilità Android. Il SW è **network-first** e mette in cache solo l'interfaccia (HTML/CSS/JS/icone/manifest) come riserva offline: dati live, tile e API cross-origin non vengono mai serviti da cache vecchia.

Limiti onesti delle piattaforme: su **Android/Chrome**, con la PWA installata come WebAPK, i link del dominio `zambellimatteo.github.io/mappa-voli-navi/` possono essere catturati e aperti nell'app installata (comportamento deciso da Chrome/Android, non garantito per ogni app che apre il link). Su **iPhone/iOS**, anche con l'icona in Home, i link e QR esterni si aprono spesso comunque in Safari: è un limite Apple, non aggirabile da un sito statico; l'app a tutto schermo si apre dall'icona Home. Senza installazione, il link si apre normalmente nel browser su entrambe le piattaforme.

## Build 20261230h — filtri mai azzerati da zoom o refresh

Bug segnalato da Matteo: con filtri impostati, zoomando/allargando il sito si aggiornava e azzerava i filtri. Causa: il watchdog di auto-recupero (build a) e il refresh chiamavano `resetFilters` quando nell'area visibile c'erano mezzi ma nessuno delle categorie selezionate (tipico dopo uno zoom in un'area diversa). Ora i filtri utente non vengono **mai** azzerati in automatico: watchdog e refresh al massimo avvisano nello stato ("Nessun mezzo visibile coi filtri attivi… apri Filtri per cambiarli"); l'unico azzeramento è il pulsante esplicito "Azzera filtri". I filtri sono inoltre persistenti per modalità in `localStorage` (`waradar-filters-v1`, salvate le categorie nascoste, così categorie nuove future nascono visibili senza perdere le scelte).

## Build 20261230i — personaggio famoso solo per aerei e navi

Su richiesta di Matteo, in modalità Satelliti non compare più alcuna
indicazione "personaggio famoso": la legenda in Filtri (e nel pannello
Playlist) è nascosta quando la modalità attiva è Satelliti e resta visibile
solo in Voli e Navi. Scheda e sagome dei satelliti non hanno mai avuto
indicazioni famoso (la lista curata riguarda solo jet e yacht).

## Funzioni

- Mappa mondiale scura Leaflet + tile Esri World Dark Gray (dati OpenStreetMap), etichette solo da zoom 4 in su.
- **Modalità esclusiva Voli / Navi** (selettore ben visibile sotto la barra superiore, scelta ricordata in `localStorage`, default Voli): si carica e si mostra solo la fonte attiva, l'altra non viene nemmeno scaricata.
- Voli ADS-B con filtri: di linea, cargo, militari, altri. **Sagome diverse per tipo** (jet di linea, cargo tozzo con 4 motori, caccia a delta, elicottero/piccolo aereo) ruotate secondo la rotta, disegnate su un unico canvas.
- Navi AIS con filtri: passeggeri, cargo, petroliere, militari, altre. **Sagome diverse per tipo** (passeggeri con sovrastrutture, portacontainer, petroliera con cisterne, nave da guerra, altra imbarcazione) ruotate secondo la prua, su canvas unico; tocco = mezzo più vicino.
- Pannello filtri chiudibile, chiuso di default su telefono.
- Ricerca per numero di volo, registrazione, nome nave o MMSI.
- Dettaglio mezzo al tocco; per molti voli anche compagnia e rotta da adsbdb.
- Posizione utente via geolocalizzazione del browser, con pulsante per centrarsi.
- Barra meteo fluttuante in basso (staccata dal bordo, sopra attribution e safe-area) con **zone colorate interpolate** (heatmap su canvas da griglia Open-Meteo densa sull'area visibile, fino a 24×14 punti): Vento = zone per intensità con legenda km/h, Pioggia = zone azzurre/blu per intensità e bianche per la neve, Temperatura = gradiente blu freddo → rosso caldo con legenda °C. Niente frecce né etichette sparse.
- L'aggiornamento dati aggiorna solo i marker: non ricentra la mappa e non perde zoom o spostamento mentre ci si muove.

## Fonti e limiti onesti della versione statica

Verifica dal vivo del 2026-12-29:

- **Voli:** catena di rotte verificata dal vivo il 2026-12-29 con header `Origin: https://zambellimatteo.github.io`: (1) `api.airplanes.live` diretto — invia `Access-Control-Allow-Origin: *` ma risponde **403** su alcune reti/IP (verificato da IP datacenter e segnalato dal telefono); (2) `opendata.adsb.fi` via proxy CORS pubblico `corsproxy.link` — **200** con `Access-Control-Allow-Origin: *`, 54-78 aerei reali su Roma/Milano in ~1 s; (3) `api.adsb.lol` via `corsproxy.site` — **200** con `Access-Control-Allow-Origin: *`, 47-75 aerei in ~1,5-2,5 s. `adsb.fi`/`adsb.lol` diretti rispondono 200 ai server ma **senza header CORS** (il browser li blocca) e con rate-limit 429 se interrogati troppo spesso: per questo passano dai proxy, che sono servizi pubblici gratuiti senza garanzia di continuità — se un proxy cade, la catena prova la rotta successiva e la pagina dichiara la fonte usata nel dettaglio volo. La copertura dipende dai ricevitori volontari ADS-B e dalle query per area/centri.
- **Navi:** Open Waters AIS e facha.dev inviano header CORS; Digitraffic copre il Baltico. L'AIS gratuito è soprattutto costiero e nei porti: le navi in pieno oceano possono non comparire. Open Waters rifiuta box grandi (verificato 2026-12-29: 8°×10° = 200, 10°×14° = 400 "bbox not allowed for this key") e ha rate-limit 429: il sito usa box max 6°×8° su fino a 8 porti principali nell'area visibile, cache 3 min, backoff esponenziale su 429, e in parallelo facha.dev (raggio 30 km) su 4 porti, così se una fonte è in rate-limit l'altra copre e le navi compaiono a ogni zoom.
- **Meteo:** Open-Meteo invia header CORS; a zoom mondiale la griglia 24×14 viene richiesta a blocchi da 84 punti in parallelo (verificato 200 in ~0,7 s per blocco il 2026-12-29; la richiesta unica da 336 punti/185 KB andava in timeout nel browser). Le zone sono interpolate e sfumate da quella griglia, non un radar meteorologico continuo: i confini delle zone sono approssimati.
- **Rotte voli:** adsbdb invia header CORS, ma non tutti i callsign hanno una rotta nota. Origine/destinazione sono dedotte dal callsign, non trasmesse dall'aereo, e possono essere vecchie o di un altro volo (callsign riutilizzati): la build s le sottopone a controllo di plausibilità locale prima di mostrarle come certe (vedi sotto).
- Nessun dato viene inventato: se una fonte non risponde, la pagina lo segnala e conserva gli ultimi dati reali caricati.

## Sviluppo

Aprire `index.html` tramite un server statico locale. La geolocalizzazione richiede HTTPS o localhost.

Build corrente: `20261230t` (visibile nel pannello filtri; asset con query `?v=20261230t` per evitare cache vecchie).

## Ottimizzazioni prestazioni (build 20261229c, mantenute in 20261229d)

- **Solo l'area visibile:** voli, navi e meteo vengono richiesti solo per il viewport corrente (+ piccolo margine); i contatori indicano i mezzi "in quest'area". A zoom mondiale poche query sui principali hub/porti visibili, da vicino una sola query centrata.
- **Marker canvas:** niente migliaia di icone DOM; punti colorati disegnati su un unico canvas Leaflet (`preferCanvas`), aggiornati in modo incrementale per id (diff), con campionamento a griglia a zoom largo (max ~320 marker per tipo a zoom mondiale, militari sempre inclusi).
- **Refresh intelligente:** 45 s a zoom mondiale, 30 s a zoom medio, 15 s da vicino; pausa con scheda nascosta o dettaglio aperto da più di 20 s; nuovi dati solo 700 ms dopo che l'utente smette di muovere la mappa (debounce); fetch obsolete annullate con `AbortController`; cache breve per area (20-25 s) e meteo (10 min).
- **Meteo proporzionale:** griglia di punti ridotta a zoom largo, layer creati solo se attivi.
- **Tile leggere:** `updateWhenIdle`, niente aggiornamento durante lo zoom, `keepBuffer` minimo, `maxNativeZoom` limitato; niente filtri CSS sulle tile.
- **CSS leggero:** niente `backdrop-filter` su mobile (solo desktop), transizioni minime, rispetto di `prefers-reduced-motion`.

## Densità a zoom largo (build 20261229e)

- **Query su tutta l'area visibile:** i centri di query voli sono distribuiti sull'intero viewport (hub reali + griglia regolare, fino a 36 centri a vista mondiale, richieste in parallelo a gruppi di 6, cache 45 s); le navi a zoom largo usano box grandi centrate su fino a 8 porti principali distribuiti nell'area. Anche senza zoom la mappa mostra i mezzi di quella zona, non solo vicino a pochi hub.
- **Niente mappa vuota per campionamento:** sagome su canvas unico fino a ~5.000-6.500 mezzi disegnati; oltre, campione distribuito a griglia (round-robin per cella) così ogni zona resta popolata. I contatori mostrano i mezzi reali nell'area visibile.
- **Fusione dati:** se una query fallisce per rate-limit, i mezzi già noti (ultimi 12-20 minuti) restano visibili invece di svuotare la mappa.
- Limite residuo: il raggio massimo delle fonti voli è 250 nm per query (500 nm = HTTP 400 verificato) e Open Waters AIS applica un rate-limit severo (429 verificato con query ravvicinate): a vista mondiale la copertura è ampia ma non letteralmente ogni mezzo del pianeta.

Build 20261229j: copertura Americhe corretta — centri di query interlacciati per settore di longitudine (gli hub europei non riempiono più il tetto) e fallback per singolo centro tra le rotte proxy (adsb.fi in rate-limit 429 non lascia più l'America vuota; adsb.lol via corsproxy.link/site verificata 200 su New York, Chicago, Dallas, Los Angeles, Miami, San Paolo, Buenos Aires).

Build 20261229j: Sud America garantito — causa del buco trovata simulando il caricamento mondiale dal vivo (2026-12-29): i proxy CORS danno 429 dopo ~6 richieste/minuto; con ordine centri fisso e cache 60 s il budget andava sempre ai primi centri (Nord America/Europa) e la coda, Sud America incluso, non veniva mai raggiunta (simulazione: 6 centri ok, poi 429 su entrambe le rotte adsb.lol, 0 aerei sudamericani su 1.335 totali). Ora i centri sudamericani (San Paolo, Rio, Buenos Aires, Santiago, Lima, Bogotà, Manaus, Caracas) sono interrogati per primi a vista mondiale e Americhe — verificati 200 in testa alla coda: San Paolo 113, Rio 96, Buenos Aires 19, Santiago 5, Lima 1, Bogotà/Manaus/Caracas 0 (copertura ricevitori ADS-B scarsa lì) — l'ordine degli altri centri ruota a ogni refresh, la cache voli è 3 minuti (i centri già scaricati non consumano budget) e c'è un budget di 12 centri di rete per refresh: la copertura si accumula tra refresh invece di restare vuota in coda.

## Copertura voli progressiva (build 20261229j)
A vista mondiale il budget iniziale copre centri bilanciati per settore
di longitudine (tutti i continenti, Sud America garantito); i centri
restanti si caricano in background con pacing rispettoso dei rate-limit
dei proxy (~1 richiesta ogni 4 s, rotte alternate), con stato
"caricamento copertura X/Y" in pagina. I mezzi recenti sono salvati in
localStorage: alla riapertura la mappa è già popolata.

## Build 20261229k — correzione zoom/pan mobile

Bug dal video telefono 2026-12-29: pinch zoom-out con rettangolo grigio sempre più piccolo al centro e sfondo vuoto, etichette enormi sfocate dopo pan, contatore a 0 in area nuova. Causa: opzioni tile `updateWhenIdle:true` + `updateWhenZooming:false` + `keepBuffer:1`: durante il gesto Leaflet non richiedeva tile nuove e scalava le vecchie; con rete lenta il riempimento arrivava secondi dopo (riprodotto in locale headless 390×844 con tile ritardate 900 ms: 0 tile caricate a metà zoom-out). Correzione: `updateWhenIdle:false`, `updateWhenZooming:true`, `keepBuffer:2`, `fadeAnimation:true`; canvas mezzi ridimensionato solo quando cambia misura e ridisegnato (throttled) durante lo zoom; centro vista come prima query voli; status coerente col contatore in area e retry automatico se l'area nuova è ancora vuota; `invalidateSize` su rotazione/visualViewport (barre browser in-app).

## Build 20261229l — prestazioni: area visibile per prima

Screenshot telefono 4G 2026-12-29: Italia centrale, contatore 0, "Caricamento aerei in quest'area…" a lungo. Cause nel codice: (1) rendering solo dopo che TUTTI i centri del burst avevano finito (batch sequenziali, rotte provate una dopo l'altra con timeout 12 s); (2) il centro della vista, pur essendo il primo centro calcolato, veniva sepolto dall'ordine bilanciato per settori; (3) a zoom largo il feed militari bloccava tutto con fino a 3 tentativi sequenziali da 9 s prima del primo aereo; (4) `airplanes.live` ora richiede una API key (403 "Missing or invalid API key", verificato dal vivo 2026-12-29) ed era ancora nella catena; OpenSky ha CORS solo per la propria origin, inutilizzabile; adsb.fi/adsb.lol diretti restano senza CORS.

Correzione: centro vista/posizione utente interrogato per primo con **race parallela** sulle 4 rotte proxy (adsb.lol e adsb.fi via corsproxy.link e corsproxy.site, tutte verificate 200 con CORS `*`), prima risposta vince e le altre vengono annullate, timeout 7 s; **rendering progressivo** appena ogni centro risponde (voli e navi); feed militari solo in background con riclassificazione successiva; copertura mondiale solo dopo il burst locale, in coda a bassa priorità (1 richiesta ogni 5 s); centri a zoom medio ridotti (z7: 3, z6: 8); tile `keepBuffer:1` (l'aggiornamento durante il gesto della build k resta); canvas DPR max 1,5 e cap sagome 3.200 su telefono; persistenza localStorage ridotta (1.800 mezzi, debounce 8 s); preconnect a CDN/tile/proxy e script `defer`; meteo sempre solo su richiesta.

Misure dal vivo 2026-12-29 (centro Roma, raggio 184 nm, 136-137 aerei, 3 prove): race prima risposta **0,72-0,91 s** contro **2,1-2,3 s** della sequenza vecchia per un solo centro (due 429 da ~0,8-1,1 s prima del successo) — e la vecchia build disegnava solo dopo tutti i centri. Su 4G lenta il JSON (~40 KB) aggiunge pochi decimi: primi aerei locali attesi entro ~2 s tipici, obiettivo <5 s. Limite residuo: i proxy CORS gratuiti danno 429 sotto carico e senza garanzia; se tutte le rotte sono in rate-limit la prima risposta può ritardare, ma i dati in cache restano a schermo e i retry sono automatici.

## Build 20261229m — usabilità da video telefono (zoom Europa/Africa)

- **Sagome proporzionali allo zoom:** 8 px a vista mondiale, 9-11 px a zoom continentale, fino a 21 px da vicino (prima 16 px già a zoom continentale: massa arancione illeggibile su Europa/Iberia/Marocco). Sotto i 12 px solo sagoma senza dettagli fini.
- **Diradamento a zoom largo:** cap sagome su telefono 800 (mondo) / 1000 (continente) / 1300-3200 zoomando, campione distribuito a griglia 64×44 con ordine stabile per hash id (niente sfarfallio, nessuna zona vuota, cluster non dominanti).
- **Meteo a tutto schermo:** griglia Open-Meteo richiesta su bounds allargati del 70% per lato, così le zone coprono schermo e dintorni e non resta il rettangolo colorato della vecchia vista dopo pan/zoom; ricarica solo se la vista esce dalla copertura o lo zoom cambia di ≥2 livelli. Canvas layer calcolato una volta per dataset e riusato; longitudini normalizzate solo per l'API, disegno riportato nella copia del mondo del centro vista (antimeridiano).
- **Contatore stabile:** conteggio esatto nei confini della vista per le categorie attive, congelato durante pan/pinch e aggiornato una volta a gesto finito; stato di caricamento senza numeri che saltano a ogni centro scaricato.
- **Etichette singole:** `fadeAnimation` disattivata (tile vecchie+nuove sovrapposte sdoppiavano le etichette, es. "UKRAINE UKRAINE"); base Esri con nomi paesi + reference con città, verificato sulle tile.
- **Niente UI fantasma:** `touch-action:none` sull'app (pannello scorrevole con `pan-y`), viewport senza pinch-zoom del browser, overlay mezzi/meteo nascosti durante lo zoom (Leaflet scala il pane: sagome enormi a metà pinch) e ridisegnati nitidi a fine gesto; durante il pan il canvas trasla gratis col pane, zero ridisegni.
- **Prestazioni:** disegno mezzi in un solo passaggio (lista+conteggi), scritture DOM solo se i conteggi cambiano, blur meteo limitato a 20 px.

## Build 20261229n — rotta volo come curva ortodromica

Screenshot telefono 2026-12-29: Ryanair RYR5CN Girona (GRO) → Memmingen (FMM), aereo a terra vicino a Roma, linea tratteggiata con angolo spezzato netto all'altezza dell'aereo. Causa: la rotta era disegnata come due segmenti retti origine → posizione attuale → destinazione, quindi un aereo fuori rotta (scalo/diversione o rotta adsbdb non aggiornata) produceva una "L". Ora la rotta è la curva great-circle (slerp, punti ogni ~60 km) origine → destinazione: se l'aereo è vicino alla curva (entro max(120 km, 8% della rotta)) il tratto percorso è pieno e il restante tratteggiato; se è fuori rotta la curva resta intera tratteggiata, l'aereo resta separato senza linea forzata attraverso la sua posizione e il dettaglio lo spiega. Pallini su origine/destinazione; longitudini srotolate e copia del mondo vicina al centro vista per l'antimeridiano. Per le navi non c'è una rotta origine/destinazione con coordinate (solo destinazione dichiarata AIS in testo), quindi nessuna linea da correggere.

## Build 20261229o — rotta sincronizzata con l'aereo

Video telefono 2026-12-29: selezionando aerei in volo sull'Italia (AUA5RT FCO→VIE, ITY1360 TRS→FCO, SEH3MX ATH→MXP, WMT8RY TIA→PSA) la linea di rotta passava accanto all'icona senza toccarla. La posizione ADS-B è già la proiezione a terra (lat/lon): non va proiettato nulla, la linea deve passare per il centro dell'icona. Causa: la build n disegnava la curva ortodromica pura origine→destinazione, ma le rotte reali seguono aerovie e deviano normalmente 20–80 km dalla diretta. Ora la curva diretta viene tirata dolcemente fino alla posizione attuale con un peso a campana (0 agli aeroporti, 1 sull'aereo, tangente liscia, niente angolo spezzato): tratto percorso pieno e restante tratteggiato si incontrano esattamente sull'icona, e la linea si ridisegna nello stesso frame dell'icona a ogni refresh posizione. Tolleranza realistica: separata con nota solo se l'aereo è davvero lontano (oltre ~150–300 km dalla diretta) o a terra in un altro aeroporto (caso Ryanair Girona→Memmingen fermo a Roma). Inoltre: scheda dettaglio con token di selezione (solo l'ultima selezione scrive, niente testo ghost nei cambi rapidi, niente `innerHTML+=`, niente transform/backdrop-filter sulla scheda) e contatore congelato durante tutto il gesto con aggiornamento unico 400 ms dopo l'ultimo movimento e al massimo ogni 2 s durante i merge del refresh.

## Build 20261229p — prestazioni meteo + migliaia di aerei

Segnalazione telefono 2026-12-29: la mappa faceva fatica con Vento+Pioggia+Temperatura attivi insieme e in generale con molti aerei caricati. Cause nel percorso di disegno: (1) meteo disegnato a ogni ridisegno come fino a 3 layer a piena risoluzione retina (585×1266 px su telefono) ciascuno con `ctx.filter` blur — ~2,2 milioni di pixel filtrati per ridisegno; (2) ogni sagoma ridisegnata come path vettoriale (~20 operazioni fill/stroke + save/translate/rotate), ~64.000 operazioni per frame a 3.200 mezzi; (3) ridisegno completo a ogni centro scaricato durante il caricamento; (4) campione distribuito ordinato con hash ricalcolato a ogni confronto.

Correzioni: meteo composto una sola volta per dataset+layer attivi in un unico canvas a bassa risoluzione (griglia ×8, es. 224×128 px, blur a quella misura) e poi un solo `drawImage` ingrandito con smoothing per ridisegno, canvas meteo a DPR 1; sagome come sprite precalcolati per tipo/colore/dimensione/prua quantizzata a 10° (1 `drawImage` per mezzo), proiezione Mercatore manuale senza allocazioni per mezzo, hash precalcolato all'arrivo dei dati, record aereo ridotto ai soli campi usati; ridisegni coalesciti e limitati a uno ogni ~280 ms durante le raffiche di caricamento (immediati a fine gesto/filtri); cap sagome adattivo: se il frame di disegno supera ~26 ms il cap scende da solo (minimo 35% del massimo per zoom) e risale quando torna fluido; DPR mezzi 1,25 su telefono. Misure simulazione Node: sort campione 6.000 mezzi 4,78 → 1,72 ms; pixel meteo filtrati per ridisegno ~2,22 M → 0 (composite 28.672 px una tantum per dataset, upscale 329.160 px senza blur); operazioni sagome ~64.000 → 3.200 per frame a 3.200 mezzi. Aspetto zone/legende invariato.

## Build 20261229q — impostazioni personali WAVRadar

Pulsante Impostazioni (ingranaggio) nella barra: avatar account da galleria o foto (input `accept="image/*"`, foto con `capture="environment"` su mobile; ritaglio quadrato centrale, ridimensionamento canvas max 256 px, JPEG compresso, ripiego 160 px se la quota localStorage non basta), nome account mostrato in barra, colore accento (palette + colore libero, applicato a UI e rotta), tema interfaccia (Scuro/Blu notte/Verde bosco/Chiaro), font (sistema, arrotondato, serif, monospazio, Poppins e Space Grotesk da Google Fonts caricati solo se scelti, con fallback), dimensione sagome ×0,70–1,50, animazioni on/off, unità velocità km/h o nodi, modalità e layer meteo predefiniti all'avvio, ripristino impostazioni. Tutto persistente in localStorage con chiave versionata `waradar-settings-v1` e ripristinato prima del primo disegno tramite script inline in `<head>` (niente flash): avatar, nome e preferenze restano solo su questo dispositivo/browser, nessuna trasmissione a server; cancellando i dati del browser si perdono.

## Build 20261229r — barra meteo fluttuante e pulsante aggiorna

Richieste da screenshot telefono 2026-12-29: (1) barra meteo in basso **fluttuante**, leggermente più in alto — staccata dal bordo inferiore (24 px + safe-area, sopra l'attribution), margini laterali 14 px, angoli più tondi e ombra marcata; scheda dettaglio e legenda meteo sollevate di conseguenza (96/92 px) così non vengono coperte. (2) Pulsante **⟳ Aggiorna** nella barra superiore: refresh manuale immediato dei mezzi nell'area visibile e del meteo attivo, con icona che ruota e stato "Aggiorno i dati…" durante il caricamento; svuota la cache breve (dati freschi, non quelli di 3 minuti fa), non tocca vista/zoom e, se era in pausa, riprende anche gli aggiornamenti automatici. (3) Barra superiore responsive a 390 px: avatar con pallino live sovrapposto, nome+stato su una riga con ellissi, contatore sotto il nome WAVRadar, icone compatte (posizione, pausa, aggiorna, impostazioni) e Filtri — tutto visibile senza tagli (breakpoint extra a 380 px).

## Build 20261229s — affidabilità rotta dedotta dal callsign

Screenshot telefono 2026-12-29: Ryanair RYR64DF (EI-IJA) in volo a 4.351 m, 652 km/h, prua 12°, a 12 km da Roma, ma scheda BOD→FAO (Bordeaux→Faro). La posizione ADS-B è reale; origine/destinazione invece sono dedotte da adsbdb a partire dal callsign, e i callsign Ryanair vengono riutilizzati e i voli riprogrammati, quindi la banca dati può restituire la rotta di un altro volo (in quel caso la posizione era a circa 1.000 km dalla diretta Bordeaux–Faro). Seconda fonte gratuita valutata per verifica incrociata: hexdb.io (`api.hexdb.io`) non risponde (connessione chiusa senza dati, verificato 2026-12-29 con Origin GitHub Pages; adsbdb invece 200 con CORS `*`), quindi controllo di plausibilità locale.

Logica (`routePlausibility`): distanza dalla diretta origine→destinazione, frazione percorsa, distanza da origine/destinazione, prua rispetto alla destinazione, stato a terra/in volo e velocità. Tre livelli: **plausibile** (come prima, curva che passa per l'aereo); **incerta** (fuori diretta oltre la tolleranza aerovie ma possibile diversione, o a terra in un altro aeroporto come possibile scalo: intestazione "Rotta non confermata", motivo esplicito, curva molto tenue tratteggiata); **implausibile** (oltre ~300 km dalla diretta in volo, oltre gli aeroporti, prua opposta alla destinazione in crociera lontano dagli aeroporti: intestazione "Rotta non confermata", nessuna curva disegnata, rotta dedotta solo dietro dettaglio espandibile "Mostra comunque la rotta dedotta"). In tutti i casi la scheda dichiara fonte rotta adsbdb e che origine/destinazione sono dedotte dal callsign e possono non essere aggiornate. Il livello si rivaluta a ogni refresh posizione e la scheda si aggiorna se cambia.

## Build 20261229t — rotta non corretta: non si mostra affatto

Su richiesta di Matteo (caso RYR64DF ancora con BOD→FAO visibile sul telefono): se il controllo di plausibilità giudica la rotta dedotta **incerta o implausibile**, la scheda mostra solo "Rotta non corretta / non disponibile" con un breve motivo. Nessun codice aeroporto, nessun nome città, nessuna curva e nessun dettaglio espandibile con la rotta dedotta. Solo le rotte plausibili mostrano origine→destinazione, curva e nota sulla fonte/deduzione dal callsign.

## Build 20261229u — icone moderne e finestra Impostazioni ridisegnata

Richiesta da screenshot telefono 2026-12-29: icone più moderne, niente emoji, contorni sistemati, X per chiudere la finestra Impostazioni, finestra rimodernizzata. Ora tutto il sito usa un set coerente di icone SVG lineari (stile Lucide, `stroke: currentColor`, sprite inline in `index.html`): ingranaggio impostazioni, galleria, fotocamera, rimuovi, posizione, pausa/play, aggiorna, filtri, ricerca, volo, nave, vento, pioggia, temperatura, chiusura X e avviso rotta — zero emoji/simboli nell'interfaccia (contatori e scheda dettaglio inclusi, con helper `icon()` in `app.js`).

Finestra Impostazioni ridisegnata: header con titolo, sottotitolo e pulsante X di chiusura ben visibile (chiusura anche toccando fuori dalla finestra o con Escape), sezioni raggruppate in card con contorni curati (Account, Aspetto, Mappa, All'avvio), controlli moderni (swatch colore con anello di selezione e spunta, select con chevron, slider con maniglia accento, switch on/off al posto delle checkbox, colore libero tondo), scroll interno fluido con la barra meteo fluttuante sempre libera in basso, animazione di apertura leggera (rispetta `prefers-reduced-motion` e l'impostazione Animazioni). Contorni coerenti anche su barre, pannello filtri e scheda dettaglio (bordi, ombre e highlight uniformi, stati hover/focus). Funzioni, prestazioni e persistenza localStorage invariati.

## Build 20261229v — rotta volo da più fonti con consenso e plausibilità

Matteo chiede se le informazioni possono venire da più fonti, perché molti aerei danno problemi col percorso e i codici vengono riutilizzati (Ryanair e altre compagnie). Verifica dal vivo 2026-12-29 sera (curl con Origin GitHub Pages, senza chiave): **vrs-standing-data.adsb.lol** `GET /routes/{prime 2 lettere}/{callsign}.json` risponde 200 con CORS `*` e coordinate aeroporti (per RYR64DF: CIA→BUD, corretta); **hexdb.io** `GET /api/v2/routes/{callsign}` risponde 200 con coordinate (RYR64DF: CIA→BUD) ma senza header CORS, quindi raggiunto via corsproxy.link/site (CORS `*`, stesse rotte proxy dei voli); **adsbdb** `GET /v0/callsign/{callsign}` 200 CORS `*` ma per RYR64DF dava BOD→FAO, sbagliata. Scartate con evidenza: adsb.lol `/api/0/routeset` (POST callsign+lat/lng con flag `plausible`: preflight senza CORS e POST 201 con corpo vuoto anche per BAW117/ANZ4, inutilizzabile da sito statico), adsb.fi (nessuna rotta, solo posizioni), OpenSky historical flights (403 senza credenziali).

Ora le tre fonti utili vengono interrogate **in parallelo** (timeout 7 s, cache candidate per callsign 10 minuti; tratte multi-scalo espanse in singole leg). Ogni candidata è **punteggiata** contro posizione/prua reali (livello di plausibilità, distanza dalla diretta, prua verso destinazione, posizione a terra) più **consenso** tra fonti che danno la stessa coppia di aeroporti: vince la più coerente e la scheda indica "confermata da N fonti su M consultate". La scelta si rivaluta a ogni refresh posizione. Regola invariata: se nessuna candidata torna con la posizione reale, la rotta non si dice affatto ("Rotta non corretta / non disponibile", nessun codice, nessuna curva).

Limite residuo onesto: nessuna fonte gratuita trasmette la rotta dall'aereo — ADS-B porta solo posizione, prua e velocità; origine/destinazione sono sempre dedotte da callsign e orari. Con più fonti e il controllo di plausibilità molti casi prima sbagliati ora si risolvono (RYR64DF mostra CIA→BUD confermata da 2 fonti su 3) e gli altri restano "non disponibile" invece che sbagliati, ma una garanzia totale richiederebbe una fonte a pagamento con dati di schedule/operativi in tempo reale.

## Build 20261229w — rotte navi dalla destinazione AIS e messaggio militari

Matteo chiede le rotte anche per le navi e, per gli aerei militari, un messaggio chiaro invece di un errore. Fattibilità navi verificata dal vivo 2026-12-29 sera: a differenza degli aerei, le navi **trasmettono la destinazione via AIS** (campo testuale libero): campione Open Waters su 5 box, 6.843 navi, destinazioni più frequenti ROTTERDAM, AMSTERDAM, NLRTM, ANTWERPEN, BEANR, ITGOA, GENOVA, MALTA, JEBEL ALI, con varianti con spazio ("NL RTM", "IT GOA"), suffissi di banchina ("ROTTERDAM 3E PETROHA") e valori inutili (UNKNOWN, LAST UPDATE TIME, FISHING GROUNDS). Risoluzione destinazione→coordinate **locale**, senza API: dataset incorporato di circa 430 porti principali (codice UN/LOCODE, nome, coordinate, alias in italiano/inglese), pulizia stringhe AIS (maiuscole, accenti, padding `@`, prefissi "PORT OF"), match per LOCODE anche con spazio, nome esatto, nome con suffisso banchina o contenuto nella stringa (vince il più lungo, minimo 4 caratteri), lista di valori spazzatura scartati. Un geocoder gratuito è stato scartato con evidenza: Nominatim (CORS `*`) per "Port of Genoa" rispondeva un negozio in Pennsylvania, troppo inaffidabile per nomi porto ambigui.

Se la destinazione si risolve: scheda con porto (nome + LOCODE), destinazione dichiarata grezza, distanza in linea retta, arrivo stimato a velocità attuale (se ≥2 nodi) ed ETA dichiarata via AIS quando futura e recente (le ETA vecchie vengono nascoste); sulla mappa curva liscia tratteggiata dalla nave al porto, dichiarata come **stima verso la destinazione dichiarata, non percorso reale** (canali, rotte obbligate e soste lo allungano), ridisegnata a ogni refresh posizione come per gli aerei; se la nave è già in zona porto (<15 km) niente curva, solo marcatore e nota. Se la destinazione non si risolve, è sporca o incoerente (>20.000 km): "Destinazione non disponibile", senza inventare nulla. Navi militari senza destinazione riconoscibile: messaggio dedicato.

Aerei militari: la scheda non cerca più la rotta e non mostra errori; scrive "Rotta non disponibile — Per gli aerei militari origine e destinazione non sono pubbliche: non è possibile sapere che rotta abbia."

## Build 20261229x — scia, foto, satelliti, condividi, playlist

- **Scia:** storico posizioni in sessione del mezzo selezionato (punto ogni ≥20 s se spostato, max 80 punti/45 min, potatura memoria), linea che sfuma dietro aereo/nave. Solo dati visti in questa sessione: all'apertura la scia parte da zero.
- **Foto aereo (pigra):** solo all'apertura della scheda, miniatura piccola con credito da planespotters.net, timeout 6 s e cache per registrazione. Limite verificato 2026-12-29: la fonte ha CORS `*` ma la sua policy User-Agent rifiuta richieste server/proxy (403 con UA generico e con UA browser via curl; il browser non può impostare l'UA) e airport-data.com non invia CORS (Cloudflare via proxy). Quindi tentativo leggero: se risponde bene, altrimenti la scheda resta senza foto, senza attese né peso.
- **Satelliti (terza modalità):** elementi orbitali CelesTrak GP JSON verificati dal vivo 2026-12-29 con Origin GitHub Pages (CORS `*`, senza chiave): stations 7 KB, weather 30 KB, gps-ops 13 KB, science 18 KB; gruppo geo scartato (222 KB). Propagazione kepleriana locale (due corpi), aggiornamento ogni secondo, filtri Stazioni/Meteo/Navigazione GPS/Osservazione, sagome diverse per tipo, scheda con quota, velocità, periodo del giro, inclinazione, orbita completa tratteggiata e impronta di visibilità. ISS verificata/sostituita dalla posizione live wheretheiss.at (200, CORS `*`); se CelesTrak cade resta almeno l'ISS, se cade wheretheiss resta la propagazione. open-notify scartato: solo http, niente CORS, timeout. Limite onesto: propagazione semplificata (niente SGP4): con elementi di ~11 ore lo scarto misurato sull'ISS era ~194 km lungo l'orbita (quota/velocità/periodo corretti); elementi in cache 6 h.
- **Condividi:** pulsante su mezzo selezionato e su vista/area; link con modalità, centro, zoom e mezzo (`?m=&lat=&lon=&z=&sel=`) che riapre la stessa vista e selezione; QR generato con libreria caricata solo al momento della condivisione (qrcode-generator 20 KB da CDN, zero peso all'avvio), copia link e Web Share API se disponibile.
- **Playlist preferiti:** più playlist con nomi liberi (crea/rinomina/elimina), aggiungi mezzo a una o più playlist dalla scheda, lista con stato attuale (in volo/a terra, in navigazione/ferma, ultimo aggiornamento), rimozione, tutto in localStorage. Avvisi opzionali con permesso Notification solo mentre la pagina è aperta (decolli/atterraggi, salpi/arrivi): a pagina chiusa servirebbe un server push, che un sito statico non ha.


## Completezza multi-fonte (build 20261229y)

Verifiche dal vivo 2026-12-29 con `Origin: https://zambellimatteo.github.io`:

### Aerei
- **Unione adsb.lol + adsb.fi sul centro prioritario** (prima vinceva la prima
  rotta): misurato raggio 250 nm, unione vs migliore singola — New York
  690 vs 670, Roma 148 vs 145, Sydney 108 vs 103, Hawaii 66 vs 65,
  San Paolo 97 vs 94, Tokyo 62 vs 61, Dubai 82 vs 81. Dedupe per hex,
  vince la posizione più fresca (`seen_pos`).
- **AvioADSB aggiunto** (`avioadsb.org/v1/point`, diretto CORS `*`, Roma
  raggio 50 nm: 200, 13 aerei): anonimo max 100 nm, 1 richiesta/10 s,
  100/giorno per rete → terza fonte solo sul centro prioritario da
  zoom 6, con throttle 12 s, mai nella rotazione generale.
- Scartati con evidenza: adsb.one 403 (anche via proxy), airplanes.live
  403 API key, ADS-B Exchange 403, OpenSky CORS solo propria origin e
  502 via entrambi i proxy, TheAirTraffic/planes.live non raggiungibili.
- Centri deboli aggiunti (Africa, Asia centrale, Sud America interno,
  Pacifico, Europa orientale), tetto vista mondiale 48→56 centri,
  budget rete 11→13, coda copertura ogni 4 s. Retention aerei 12 min.

### Navi
- **Kystverket (Norvegia) aggiunto**: AIS ufficiale gratuito CORS `*`,
  200 con ~3.100 navi / 2,6 MB → solo con Norvegia in vista da zoom 4,
  cache 5 min. Open Waters resta la fonte mondiale costiera (box su
  10 porti, prima 8), facha.dev su 6 porti (prima 4), Digitraffic Baltico.
- Porti deboli aggiunti: Africa (Dakar, Abidjan, Mombasa, Dar es Salaam,
  Maputo, Durban), Asia (Karachi, Chennai, Kolkata, Jakarta, Haiphong,
  Busan, Kaohsiung, Vladivostok), Sud America (Valparaíso, Guayaquil,
  Cartagena, Panama), Pacifico/Nord (Honolulu, Anchorage, Reykjavík,
  Bergen, Tromsø, Murmansk). Dedupe per MMSI, retention 30 min.
- Conteggi Open Waters campione (box 6°×8°): Rotterdam 9.107, Singapore
  1.575, Genova 1.402, Oslo 1.152, New York 896, Santos 539, Tokyo 534,
  Dubai 519, Sydney 503, Auckland 374, Cape Town 144, Lagos 0.

### Satelliti
- Gruppi CelesTrak aggiunti (pesi verificati): galileo 32, glo-ops 29,
  beidou 37 (navigazione completa GPS+Galileo+GLONASS+BeiDou),
  iridium-NEXT 80 + intelsat 54 (nuova categoria Comunicazione),
  spire 72 (osservazione). Scartati per peso telefono: OneWeb 683/285 KB,
  geo 550/222 KB, active 17.016/7,1 MB, Starlink: niente catalogo completo.

### Limiti residui zona per zona
- Aerei ottimi: Europa, Nord America, Giappone, Australia sud-est.
  Buoni: Medio Oriente, Sud America costiero, Nuova Zelanda, Hawaii.
  Radi/quasi vuoti: Amazzonia (Manaus 0), Africa interna (Lagos 0,
  Nairobi 2), Asia centrale (Almaty 1), oceani (Azzorre 1): mancano
  ricevitori volontari, nessuna fonte gratuita li copre.
- Navi: costiere/portuali; pieno oceano scoperto (AIS satellitare a
  pagamento). Lagos 0 anche per le navi nelle fonti gratuite.
- Satelliti: gruppi principali, non decine di migliaia di oggetti.

## Build 20261229z — regressione caricamento mattina 2026-12-30

Screenshot Matteo 07:49: Italia centrale, contatore 0, nessun aereo.
Evidenza dal vivo stessa mattina (Origin GitHub Pages, centro Roma
41.9/12.5 raggio 250 nm): adsb.lol via entrambi i proxy **429**,
adsb.fi via entrambi i proxy **200 in ~1,0 s con 134-135 aerei**,
AvioADSB 429 (limite anonimo), Open Waters 200 in 1,4 s, facha 200.
Quindi i dati esistevano: il problema era il percorso di caricamento
sotto rate-limit parziale.

- Voli: l'unione multi-fonte non blocca più. Le due rotte primarie
  partono insieme e appena una risponde si prosegue dopo una breve
  grazia; la seconda e i fallback (ora in parallelo tra loro, non in
  serie) continuano in background e si fondono quando arrivano.
  Timeout rotta 7→5 s. Prima: attesa di entrambe + fallback seriali,
  fino a ~14 s di blocco del centro prioritario.
- Cache: un hit cache non salta più le richieste fresche (prima un
  hit vecchio/vuoto poteva lasciare l'area senza rete).
- Navi: fonti in parallelo con disegno a ogni risposta/box, invece
  di aspettare tutti i box Open Waters e poi facha in serie.
- Cooldown 429: primo colpo 45 s (prima 120 s), raddoppio solo a
  ripetizione, tetto 5 min. Retry area vuota con backoff
  8/16/32/60 s invece di martellare ogni 5 s prolungando il limite.
- Stato onesto: se l'area è vuota e le fonti sono al limite, la barra
  dice "Fonti voli/navi al limite di richieste · riprovo tra N s"
  invece di uno 0 muto. Contatore forzato a fine refresh e sblocco
  di sicurezza se un gesto non chiude pulito.

## Build 20261230a — ancora 0 aerei alle 08:07 + riga stato completa

Screenshot Matteo 08:07: Italia centrale, contatore 0, stato troncato
"Aerei caricati · ..." (quindi qualche mezzo era stato ricevuto, ma
contatore/disegno non lo mostravano), accento giallo salvato attivo.
Verifica dal vivo stessa mattina: adsb.lol via entrambi i proxy
**429**, adsb.fi via entrambi i proxy **200 in ~1,0 s con 135 aerei**
su Roma raggio 250 nm, AvioADSB 200 con 25 aerei, Open Waters 200
(516 navi box Italia), facha 200. Altri proxy gratuiti provati e
scartati con evidenza: allorigins 500, codetabs 521, corsproxy.org
200 senza CORS (HTML), cors.lol 401, cors.eu.org/test.cors.workers
429. Nessun service worker nel sito. Filtri e pausa NON sono salvati
in localStorage (sempre attivi/non in pausa all'avvio, e nello
screenshot il pulsante Filtri non mostrava categorie nascoste): cause
escluse per quel caso, ma ora gestite comunque.

- **Riga stato completa sotto il logo**: la scritta di aggiornamento
  ha una riga propria a tutta larghezza sotto logo/nome/contatore
  nella barra superiore, testo sempre intero anche su due righe,
  niente ellissi. Mode-switch, azioni rapide e pannelli scendono di
  conseguenza.
- **Watchdog auto-recupero**: se dopo 8 s ci sono 0 mezzi mostrati,
  WAVRadar si aiuta da solo — se i mezzi ci sono ma i filtri li
  nascondono, azzera i filtri con avviso; se non è arrivato nulla,
  svuota cache e cooldown fonti e riprova (max un recupero/30 s).
- **Rotte ordinate per salute fonte**: le primarie sono il miglior
  proxy di ciascun provider (adsb.lol + adsb.fi); chi è in cooldown
  429 va in fondo invece di sprecare una corsia a ogni refresh.
- **Diagnostica in Filtri**: build, modalità, pausa, zoom/centro,
  mezzi in memoria/in area/mostrati, filtri nascosti, ultimo refresh,
  esito per fonte (ok ms/mezzi, errore, pausa limite richieste),
  errori JS catturati, pulsanti "Riprova ora" e "Azzera filtri".
- **Robustezza avvio/disegno**: impostazioni salvate sanificate
  (valori corrotti non fermano più l'avvio prima del primo refresh),
  categoria mezzi sconosciuta corretta invece di far esplodere il
  disegno, fallback a tempo se requestAnimationFrame resta sospeso
  nel browser in-app iOS, sblocco gesturing/canvas se moveend non
  arriva, contatore immediato sulle transizioni 0 <-> mezzi.

## Build 20261230b — rinomina in WAVRadar

Nome cambiato da WARadar a **WAVRadar**: **W** = Water (navi),
**A** = Air (aerei), **V** = Void (il vuoto, satelliti). Aggiornati
titolo tab, barra superiore, meta/og, pannelli, testi di stato,
condivisione e README; spiegazione dell'acronimo in Impostazioni e
nel pannello filtri. URL e repository invariati. Le chiavi
localStorage `waradar-*` restano quelle esistenti, così impostazioni,
playlist e preferenze salvate non si perdono con la rinomina.

## Build 20261230c — disegno sagome a prova di bomba

Screenshot 2026-12-30 08:13-08:14: stato "in quest'area 57 aerei" ma contatore grande 0 e nessuna sagoma: i dati arrivavano, il disegno canvas no (o era invisibile). Cause possibili nel percorso draw: contatore congelato dal gesto/throttle con fonte di verità diversa dallo stato, canvas overlay rimasto a opacità 0 dopo zoom senza chiusura pulita del gesto nel browser in-app iOS, sprite offscreen falliti in silenzio (cache fino a 900 canvas/context: su iOS memoria/context possono esaurirsi), eccezione nel draw prima del conteggio.

Correzioni: contatore aggiornato prima delle sagome dalla stessa scansione (mai 0 se in area ci sono mezzi, anche durante gesto e anche se il disegno esplode); disegno forzato sincrono senza dipendere da `requestAnimationFrame`; canvas sempre riportato visibile fuori dallo zoom vero e ricreato se misura zero/contesto perso; sprite con cache contenuta (240) e fallback automatico a sagome vettoriali dirette (poi triangolo semplice) se la creazione sprite fallisce o se un frame disegna zero sagome con mezzi in area; cap minimo garantito 300; eccezioni draw registrate in diagnostica con recupero. Diagnostica in Filtri estesa: dimensioni canvas, sagome ultimo frame, cap corrente, sprite attivi/disattivati, fallback e ultimo errore disegno.

Foto aereo verificata: `loadFlightPhoto` è chiamata solo da `showFlight` all'apertura scheda, mai all'avvio né per ogni mezzo; ora usa solo la miniatura piccola (`thumbnail`, mai `thumbnail_large`) con `loading=lazy` e `decoding=async`.

## Build 20261230d — playlist tipizzate, modale scura, foto navi

- **Playlist tipizzate**: ogni playlist è Aerei, Navi o Satelliti e un
  mezzo può stare solo in playlist del suo tipo (prima un aereo poteva
  finire in "Navi da seguire"). Predefinite: Aerei preferiti, Navi da
  seguire, Satelliti preferiti. Migrazione automatica dei dati
  esistenti: tipo dedotto da nome/contenuto, mezzi di tipo sbagliato
  spostati nella playlist giusta, duplicati rimossi. Creazione con
  scelta tipo chiara, validazione nome vuoto/duplicato nello stesso
  tipo, invio per confermare, conteggio corretto ("1 mezzo").
- **Modale custom scura** in stile sito per rinomina/eliminazione
  playlist: niente più prompt/confirm nativi bianchi di iOS.
- **Scritte playlist allineate a sinistra** (righe, titoli, conteggi).
- **Foto navi — limite onesto**: nessuna fonte gratuita leggera e
  affidabile con CORS verificata dal vivo il 2026-12-30.
  VesselFinder ha le foto (`static.vesselfinder.net/ship-photo/...`
  risponde 200 JPEG con CORS `*`), ma per sapere quale foto serve la
  sua API `api/pub/click/{mmsi}`, che non invia header CORS e via
  proxy CORS pubblici risponde 403. MarineTraffic foto: timeout.
  Wikimedia Commons: ricerca in errore "too busy" e copertura sparsa
  per IMO; Openverse: throttling e risultati vuoti. Shipspotting:
  403. Quindi niente foto incorporate inventate o pesanti: nella
  scheda nave c'è un link leggero "Foto della nave su VesselFinder"
  che apre la pagina della nave. Le foto aereo restano come prima
  (solo miniatura lazy all'apertura scheda).

## Build 20261230e — X fissa, foto navi/satelliti, paese in scheda

- **X fissa su ogni finestra**: scheda mezzo, Filtri (ora con X propria),
  Impostazioni, Playlist, Aggiungi a playlist, Condividi e modale playlist
  hanno l'header/X fuori dall'area che scorre: scorrendo il contenuto la X
  resta in alto a destra.
- **Foto navi incorporate (pigra)**: verificato dal vivo 2026-12-30 con
  Origin GitHub Pages che la pagina VesselFinder della nave via proxy CORS
  pubblici (`corsproxy.link`/`corsproxy.site`) risponde 200 con CORS `*`
  (~52 KB) e contiene la foto `static.vesselfinder.net/ship-photo/...`
  (JPEG 200, CORS `*`, ~42 KB; esempio HMM PEARL MMSI 636024299). La scheda
  estrae quell'URL solo all'apertura, con cache per MMSI, timeout e
  credito/link VesselFinder; se la foto non c'è o le rotte cadono, resta
  il link esterno, senza attese.
- **Foto satelliti (pigra)**: Wikipedia REST summary (CORS `*` verificato
  dal vivo 2026-12-30, miniatura Wikimedia) solo per satelliti noti mappati
  a una voce certa (ISS, Hubble, NOAA, GOES, Meteosat, Galileo, GPS,
  GLONASS, BeiDou, Iridium, ecc.); per gli altri placeholder onesto
  "Foto non disponibile per questo satellite".
- **Paese/nazionalità in scheda**: aerei da prefisso registrazione (hex
  ICAO di riserva), navi da bandiera MID MMSI, satelliti da paese/operatore
  noto per nome/gruppo. Nome paese in italiano, testo senza bandiere
  emoji; se non determinabile: "Paese non disponibile", niente inventato.

## Build 20261230f — link stazioni e satelliti importanti

Nella scheda satellite, per stazioni e satelliti importanti già mappati a una voce Wikipedia certa: link "Scheda su Wikipedia" e, dove verificato, link ufficiale (NASA per ISS/Hubble, ESA per Galileo, NOAA per NOAA/GOES/Suomi-NPP, EUMETSAT per Meteosat/MetOp, Copernicus per Sentinel, GPS.gov per GPS). Nessun link generico per i satelliti non mappati.

## Build 20261230g — categorie per tipologia e personaggi famosi

- **Categoria in scheda e filtri**: aerei Di linea / Cargo / Business-privati
  jet / Privati leggeri / Elicotteri / Elicotteri militari / Alianti-palloni / Droni / Militari /
  Altri, dedotta da tipo ICAO, descrizione, operatore e categoria
  emettitore ADS-B; navi Passeggeri / Cargo / Petroliere / Rimorchiatori /
  Pesca / Diporto-yacht / Servizi-porto / Militari / Altre, dai codici
  tipo AIS (testo vesselType di riserva). Satelliti già categorizzati.
  Sagome dedicate per le nuove categorie.
- **Personaggio famoso**: lista curata e corta di mezzi di personaggi
  pubblici documentati da fonti pubbliche (jet: Elon Musk N628TS/N272BG,
  Taylor Swift N621MM, Donald Trump N757AF, Drake N767CJ, Kim Kardashian
  N1980K, Kylie Jenner N810KJ, Michael Jordan N236MJ, Bill Gates N887WM,
  Oprah Winfrey N540W, Mark Zuckerberg N528AP, Air Force One; yacht per
  IMO: Koru/Bezos, Azzam, Eclipse/Solaris/Luna/Abramovich, Dilbar/Usmanov,
  Launchpad/Zuckerberg, Rising Sun/Geffen, Octopus/Paul Allen,
  Christina O/Onassis, Nord/Mordashov). Sulla mappa sagoma **oro con alone
  viola**, legenda "Personaggio famoso" in Filtri (solo modalità Voli/Navi,
  dalla build i) e riga "Associato a" in scheda aereo/nave. Limite onesto: lista non completa, proprietà/uso possono
  cambiare, alcuni bloccano il tracciamento e l'associazione non significa
  che la persona sia a bordo. Nessun dato privato: solo personaggi
  pubblici e mezzi già tracciati pubblicamente.

## Build 20261230j — barra compatta e un pannello alla volta

- **Barra superiore**: il conteggio categorie nascoste non è più testo
  lungo "(4 nascoste)" che allargava il pulsante Filtri facendo
  sovrapporre nome/contatore alle icone: ora è un badge numerico
  compatto, il brand si restringe con ellissi e le icone restano
  sempre toccabili a 360–430px.
- **Regola dell'ultimo pannello**: una sola finestra aperta alla volta
  tra Filtri, Impostazioni, Playlist, Condividi, Aggiungi a playlist e
  scheda mezzo; aprirne una chiude le altre. Eccezione: la modale
  rinomina/elimina playlist resta sopra il suo pannello. Chiudendo la
  scheda per aprire un pannello, selezione/rotta/scia restano sulla
  mappa.

## Build 20261230k — icona WAVRadar e schermata Home

Icona ufficiale scelta da Matteo: satellite, aereo e nave frontali che
esplodono dai tre settori del cerchio (Void viola, Air ambra, Water
ciano). File nel repo: `icon-192.png`, `icon-512.png`,
`apple-touch-icon.png` (180), `favicon-32.png`, `favicon-16.png`,
`favicon.ico` e `manifest.webmanifest` (nome WAVRadar, display
standalone, tema navy). Collegati in `index.html` con meta
Apple/mobile-web-app: aggiungendo il sito alla schermata Home
dell'iPhone (Condividi → Aggiungi a Home) compare l'icona WAVRadar e
si apre a tutto schermo. L'icona è anche il logo nella barra
superiore, sostituita dall'avatar account se impostato nelle
Impostazioni.

## Build 20261230o — linea giorno/notte, insegui il mezzo, niente pausa

- **Linea giorno/notte**: terminatore solare astronomico (algoritmo
  NOAA, posizione del Sole da data/ora) con notte e fasce di
  crepuscolo civile (-6°), nautico (-12°) e astronomico (-18°)
  sfumate, linea alba/tramonto ambra, marcatore del Sole nel punto
  subsolare. Toggle "Giorno/notte" nella barra meteo, attivo di
  base e ricordato nel browser; aggiornamento ogni minuto e a fine
  gesto. Le etichette restano sopra la notte, i mezzi sopra tutto.
- **Insegui il mezzo**: pulsante "Insegui" nella scheda di aereo,
  nave o satellite; la mappa resta centrata sul mezzo e lo segue a
  ogni aggiornamento con pan dolce, zoom dell'utente rispettato.
  Indicatore "Inseguo …" con pulsante Stop; l'inseguimento si ferma
  anche trascinando la mappa o cambiando modalità.
- **Pulsante pausa eliminato** dalla barra superiore e dalla logica:
  gli aggiornamenti si sospendono solo a scheda nascosta.

## Build 20261230p — giorno chiaro, notte velo leggero

Correzione dal video di Matteo: la linea giorno/notte rendeva tutta la
mappa troppo scura. Ora il lato giorno resta completamente chiaro
(alpha 0 con Sole sopra l'orizzonte), la notte e solo un velo blu
semitrasparente (alpha massimo 105/255, circa 0,41), i crepuscoli
sfumano dolcemente senza salti, la linea ambra di alba/tramonto resta
netta, etichette e confini sono sempre visibili sopra la notte anche
a vista mondo, e i mezzi restano sopra tutto.

## Build 20261230q — linea giorno/notte stabile, niente effetto foglia

Correzione dal chiarimento di Matteo sul video: il frame laggava e la
linea gialla si muoveva come una foglia. Causa: ogni ridisegno
(mezzi, meteo o notte) riposizionava tutti i canvas overlay
all'angolo schermo corrente senza ridisegnarne il contenuto, cosi la
linea restava incollata allo schermo mentre la mappa scorreva sotto e
saltava al ridisegno successivo; in piu moveend+zoomend in coppia
ridisegnavano tutto due volte in sincrono e la griglia notte faceva
240x240 proiezioni con allocazioni.

- Ogni overlay si ancora alla geografia solo quando viene
  ridisegnato; durante pan/zoom il pane Leaflet lo muove gratis con
  tile e linea, zero ridisegni durante il gesto.
- Canvas notte con margine 30% per lato: pan e bordi coperti senza
  ridisegno; meteo e giorno/notte restano visibili durante lo zoom
  (scalano con la mappa), solo le sagome si nascondono.
- Ridisegni coalescenti: un solo lavoro per frame a fine gesto,
  meteo/notte nel frame successivo, dedupe stessa vista+minuto,
  timer al minuto mai durante un gesto.
- Griglia notte analitica max 160x160 con canvas riusato invece di
  57.600 proiezioni: costo per ridisegno molto piu basso con
  migliaia di aerei a schermo.

## Build 20261230r — barra stato e tasti modalità mai sovrapposti

Screenshot Matteo: la riga stato su due righe ("Aggiornato ... ·
caricamento copertura 1/56...") si sovrapponeva ai tasti
Voli/Navi/Satelliti. Causa: topbar ad altezza variabile (nome account
+ stato due righe) ma barra modalità, azioni rapide e pannelli a top
fisso. Ora app.js misura la topbar con ResizeObserver e imposta la
variabile CSS --topbar-h; modalità, azioni, pannelli e indicatore
inseguimento si posizionano sotto in base alla misura reale, a
360-430px come su desktop. Stato limitato a due righe con spazio
riservato (niente salti) e testo accorciato.

- Build 20261230u: canvas veicoli/meteo fissi al container e ridisegnati a ogni frame del gesto proiettando dal centro mappa corrente (allineamento per costruzione); worldCopyJump disattivato, tile noWrap, maxBounds una sola copia del mondo: niente etichette duplicate né veicoli offset rispetto alla geografia.


## Completezza massima fonti gratuite (build 20261231a)

Incluse anche le modifiche w: percorso/rotta visibile per tutto
l'Insegui e scheda mezzo fissa senza scroll orizzontale.

- **Aerei:** più centri hub in regioni deboli (Caraibi, Africa,
  Siberia/Asia centrale, Pacifico/Oceania, Artico), tetto centri vista
  mondiale 56→72, budget rete per refresh 13→18 centri, coda copertura
  ogni 2,5 s, retention 20 minuti, AvioADSB da zoom 5. Unione
  adsb.lol+adsb.fi sul centro prioritario invariata.
- **Navi:** più porti/regioni nella lista box AIS, box scelti 10→14,
  facha.dev 6→8 porti, Digitraffic/Kystverket da zoom 3, retention
  45 minuti.
- **Satelliti:** gruppi CelesTrak aggiunti goes, resource, sarsat,
  argos, planet, visual, cubesat, amateur e geo (conteggi verificati
  2026-12-31: circa 1.300 oggetti in più); campione Starlink
  600→850 (500 vicini + 350 distribuiti) su circa 11.159 totali.
  Prua dei satelliti ricalcolata ogni 15 s per fluidità telefono.
- **Cap disegno** sagome leggermente alzati ma sempre adattivi: i dati
  completi restano in memoria/area anche se a vista larga il disegno
  campiona per non bloccare il telefono.

Limiti che restano impossibili gratis: oceani e regioni remote senza
ricevitori ADS-B volontari, AIS satellitare in pieno oceano a
pagamento, catalogo satelliti letteralmente completo (decine di
migliaia di oggetti inclusi detriti: Starlink intero resta campione per peso sul telefono), militari che bloccano
il tracciamento.

## Build 20261231h — aereo sopra la testa non trovato (Roma, 2026-12-31)

Cause probabili diagnosticate: (1) filtri con categorie nascoste (negli
screenshot di Matteo il badge Filtri segnava 7 categorie nascoste: un
mezzo di una di quelle categorie non compare anche se le fonti lo
vedono); (2) a vista larga il campione di disegno per hash poteva
scartare proprio il mezzo vicino/basso; (3) il primo caricamento
partiva prima della posizione GPS e il centro utente era prioritario
solo da zoom 6; (4) limiti reali delle fonti: aerei senza ADS-B
(militari, alcuni privati/elicotteri), MLAT con ritardo, bassa quota
schermata da edifici/terreno per i ricevitori volontari.

Correzioni: query ravvicinata dedicata 50 nm attorno alla posizione
GPS in parallelo al primo giro; posizione utente sempre tra i primi
centri; refresh immediato alla prima posizione GPS e alla riapertura
da cache (pageshow); campione di disegno con priorita assoluta ad
aerei entro 80 km e sotto 3.000 m e ai piu vicini; riga di stato che
dichiara categorie nascoste dai Filtri e distanza dell'aereo mostrato
piu vicino (o che nessuno entro 25 km risulta nelle fonti). I filtri
utente non vengono mai azzerati in automatico.

## Build 20261231i — cono direzione e modalità navigatore (2026-12-31)

- Punto posizione con **cono di direzione** come Dov'è/Mappe: mostra
  dove stai guardando in quel momento.
- Direzione dalla **bussola** del telefono (DeviceOrientation; su iPhone
  il permesso viene chiesto al tocco del pulsante posizione) oppure, in
  movimento, dalla **rotta GPS** come ripiego.
- Pulsante posizione: primo tocco centra, zoom vicino e attiva la
  **modalità navigatore** — la mappa ti segue mentre ti sposti, ruotata
  con la tua direzione in alto e cono sempre in su. Secondo tocco o
  trascinamento della mappa: si spegne e la mappa si raddrizza.
- Limiti: bussola del browser meno precisa di Mappe e sensibile a
  interferenze; senza permesso bussola il cono segue solo la direzione
  di movimento GPS (da fermo può non comparire). In modalità navigatore
  anche le etichette ruotano con la mappa.
