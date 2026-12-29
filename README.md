# Mappa voli e navi in tempo reale

Sito statico per GitHub Pages con mappa mondiale interattiva di voli, navi e meteo.

## Funzioni

- Mappa mondiale scura Leaflet + tile Esri World Dark Gray (dati OpenStreetMap), etichette solo da zoom 4 in su.
- Voli ADS-B con filtri: di linea, cargo, militari, altri.
- Navi AIS con filtri: passeggeri, cargo, petroliere, militari, altre.
- Pannello filtri chiudibile, chiuso di default su telefono.
- Ricerca per numero di volo, registrazione, nome nave o MMSI.
- Dettaglio mezzo al tocco; per molti voli anche compagnia e rotta da adsbdb.
- Posizione utente via geolocalizzazione del browser, con pulsante per centrarsi.
- Barra meteo fissa in basso: vento, pioggia/neve e temperatura da Open-Meteo.
- L'aggiornamento dati aggiorna solo i marker: non ricentra la mappa e non perde zoom o spostamento mentre ci si muove.

## Fonti e limiti onesti della versione statica

Verifica dal vivo del 2026-12-29:

- **Voli:** la fonte principale nel browser è `api.airplanes.live`, che invia header CORS. `api.adsb.lol` e `opendata.adsb.fi` rispondono ai server ma **non inviano header CORS**, quindi una pagina GitHub Pages non può leggerli direttamente: sono solo un tentativo di riserva e il browser può bloccarli. La copertura dipende dai ricevitori volontari ADS-B e dalle query per area/centri: a zoom mondiale non è garantita la stessa completezza della Space Muse con server.
- **Navi:** Open Waters AIS e facha.dev inviano header CORS; Digitraffic copre il Baltico. L'AIS gratuito è soprattutto costiero e nei porti: le navi in pieno oceano possono non comparire. I limiti anonimi delle fonti possono ridurre temporaneamente i risultati.
- **Meteo:** Open-Meteo invia header CORS; i valori sono su una griglia di punti nell'area visibile, non un radar meteorologico continuo.
- **Rotte voli:** adsbdb invia header CORS, ma non tutti i callsign hanno una rotta nota.
- Nessun dato viene inventato: se una fonte non risponde, la pagina lo segnala e conserva gli ultimi dati reali caricati.

## Sviluppo

Aprire `index.html` tramite un server statico locale. La geolocalizzazione richiede HTTPS o localhost.

Build corrente: `20261229c` (visibile nel pannello filtri; asset con query `?v=20261229c` per evitare cache vecchie).

## Ottimizzazioni prestazioni (build 20261229c)

- **Solo l'area visibile:** voli, navi e meteo vengono richiesti solo per il viewport corrente (+ piccolo margine); i contatori indicano i mezzi "in quest'area". A zoom mondiale poche query sui principali hub/porti visibili, da vicino una sola query centrata.
- **Marker canvas:** niente migliaia di icone DOM; punti colorati disegnati su un unico canvas Leaflet (`preferCanvas`), aggiornati in modo incrementale per id (diff), con campionamento a griglia a zoom largo (max ~320 marker per tipo a zoom mondiale, militari sempre inclusi).
- **Refresh intelligente:** 45 s a zoom mondiale, 30 s a zoom medio, 15 s da vicino; pausa con scheda nascosta o dettaglio aperto da più di 20 s; nuovi dati solo 700 ms dopo che l'utente smette di muovere la mappa (debounce); fetch obsolete annullate con `AbortController`; cache breve per area (20-25 s) e meteo (10 min).
- **Meteo proporzionale:** griglia di punti ridotta a zoom largo, layer creati solo se attivi.
- **Tile leggere:** `updateWhenIdle`, niente aggiornamento durante lo zoom, `keepBuffer` minimo, `maxNativeZoom` limitato; niente filtri CSS sulle tile.
- **CSS leggero:** niente `backdrop-filter` su mobile (solo desktop), transizioni minime, rispetto di `prefers-reduced-motion`.
