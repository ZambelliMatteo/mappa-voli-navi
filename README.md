# WARadar — voli e navi in tempo reale

WARadar è il nome del sito (titolo pagina, intestazione e README). L'URL resta https://zambellimatteo.github.io/mappa-voli-navi/ perché la repository GitHub si chiama ancora `mappa-voli-navi`: rinominarla cambierebbe l'URL e va deciso a parte.

Sito statico per GitHub Pages con mappa mondiale interattiva di voli, navi e meteo.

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

Build corrente: `20261229t` (visibile nel pannello filtri; asset con query `?v=20261229t` per evitare cache vecchie).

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

## Build 20261229q — impostazioni personali WARadar

Pulsante Impostazioni (ingranaggio) nella barra: avatar account da galleria o foto (input `accept="image/*"`, foto con `capture="environment"` su mobile; ritaglio quadrato centrale, ridimensionamento canvas max 256 px, JPEG compresso, ripiego 160 px se la quota localStorage non basta), nome account mostrato in barra, colore accento (palette + colore libero, applicato a UI e rotta), tema interfaccia (Scuro/Blu notte/Verde bosco/Chiaro), font (sistema, arrotondato, serif, monospazio, Poppins e Space Grotesk da Google Fonts caricati solo se scelti, con fallback), dimensione sagome ×0,70–1,50, animazioni on/off, unità velocità km/h o nodi, modalità e layer meteo predefiniti all'avvio, ripristino impostazioni. Tutto persistente in localStorage con chiave versionata `waradar-settings-v1` e ripristinato prima del primo disegno tramite script inline in `<head>` (niente flash): avatar, nome e preferenze restano solo su questo dispositivo/browser, nessuna trasmissione a server; cancellando i dati del browser si perdono.

## Build 20261229r — barra meteo fluttuante e pulsante aggiorna

Richieste da screenshot telefono 2026-12-29: (1) barra meteo in basso **fluttuante**, leggermente più in alto — staccata dal bordo inferiore (24 px + safe-area, sopra l'attribution), margini laterali 14 px, angoli più tondi e ombra marcata; scheda dettaglio e legenda meteo sollevate di conseguenza (96/92 px) così non vengono coperte. (2) Pulsante **⟳ Aggiorna** nella barra superiore: refresh manuale immediato dei mezzi nell'area visibile e del meteo attivo, con icona che ruota e stato "Aggiorno i dati…" durante il caricamento; svuota la cache breve (dati freschi, non quelli di 3 minuti fa), non tocca vista/zoom e, se era in pausa, riprende anche gli aggiornamenti automatici. (3) Barra superiore responsive a 390 px: avatar con pallino live sovrapposto, nome+stato su una riga con ellissi, contatore sotto il nome WARadar, icone compatte (posizione, pausa, aggiorna, impostazioni) e Filtri — tutto visibile senza tagli (breakpoint extra a 380 px).

## Build 20261229s — affidabilità rotta dedotta dal callsign

Screenshot telefono 2026-12-29: Ryanair RYR64DF (EI-IJA) in volo a 4.351 m, 652 km/h, prua 12°, a 12 km da Roma, ma scheda BOD→FAO (Bordeaux→Faro). La posizione ADS-B è reale; origine/destinazione invece sono dedotte da adsbdb a partire dal callsign, e i callsign Ryanair vengono riutilizzati e i voli riprogrammati, quindi la banca dati può restituire la rotta di un altro volo (in quel caso la posizione era a circa 1.000 km dalla diretta Bordeaux–Faro). Seconda fonte gratuita valutata per verifica incrociata: hexdb.io (`api.hexdb.io`) non risponde (connessione chiusa senza dati, verificato 2026-12-29 con Origin GitHub Pages; adsbdb invece 200 con CORS `*`), quindi controllo di plausibilità locale.

Logica (`routePlausibility`): distanza dalla diretta origine→destinazione, frazione percorsa, distanza da origine/destinazione, prua rispetto alla destinazione, stato a terra/in volo e velocità. Tre livelli: **plausibile** (come prima, curva che passa per l'aereo); **incerta** (fuori diretta oltre la tolleranza aerovie ma possibile diversione, o a terra in un altro aeroporto come possibile scalo: intestazione "Rotta non confermata", motivo esplicito, curva molto tenue tratteggiata); **implausibile** (oltre ~300 km dalla diretta in volo, oltre gli aeroporti, prua opposta alla destinazione in crociera lontano dagli aeroporti: intestazione "Rotta non confermata", nessuna curva disegnata, rotta dedotta solo dietro dettaglio espandibile "Mostra comunque la rotta dedotta"). In tutti i casi la scheda dichiara fonte rotta adsbdb e che origine/destinazione sono dedotte dal callsign e possono non essere aggiornate. Il livello si rivaluta a ogni refresh posizione e la scheda si aggiorna se cambia.

## Build 20261229t — rotta non corretta: non si mostra affatto

Su richiesta di Matteo (caso RYR64DF ancora con BOD→FAO visibile sul telefono): se il controllo di plausibilità giudica la rotta dedotta **incerta o implausibile**, la scheda mostra solo "Rotta non corretta / non disponibile" con un breve motivo. Nessun codice aeroporto, nessun nome città, nessuna curva e nessun dettaglio espandibile con la rotta dedotta. Solo le rotte plausibili mostrano origine→destinazione, curva e nota sulla fonte/deduzione dal callsign.

## Build 20261229u — icone moderne e finestra Impostazioni ridisegnata

Richiesta da screenshot telefono 2026-12-29: icone più moderne, niente emoji, contorni sistemati, X per chiudere la finestra Impostazioni, finestra rimodernizzata. Ora tutto il sito usa un set coerente di icone SVG lineari (stile Lucide, `stroke: currentColor`, sprite inline in `index.html`): ingranaggio impostazioni, galleria, fotocamera, rimuovi, posizione, pausa/play, aggiorna, filtri, ricerca, volo, nave, vento, pioggia, temperatura, chiusura X e avviso rotta — zero emoji/simboli nell'interfaccia (contatori e scheda dettaglio inclusi, con helper `icon()` in `app.js`).

Finestra Impostazioni ridisegnata: header con titolo, sottotitolo e pulsante X di chiusura ben visibile (chiusura anche toccando fuori dalla finestra o con Escape), sezioni raggruppate in card con contorni curati (Account, Aspetto, Mappa, All'avvio), controlli moderni (swatch colore con anello di selezione e spunta, select con chevron, slider con maniglia accento, switch on/off al posto delle checkbox, colore libero tondo), scroll interno fluido con la barra meteo fluttuante sempre libera in basso, animazione di apertura leggera (rispetta `prefers-reduced-motion` e l'impostazione Animazioni). Contorni coerenti anche su barre, pannello filtri e scheda dettaglio (bordi, ombre e highlight uniformi, stati hover/focus). Funzioni, prestazioni e persistenza localStorage invariati.
