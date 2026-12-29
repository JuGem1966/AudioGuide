# AudioGuide Schottland

Standortbasierter Audio-Reisefuehrer als statische Web-App (PWA). Erkennt per GPS,
welcher der 178 gespeicherten Orte der KML-Datei in der Naehe ist, und liest auf
Knopfdruck einen deutschsprachigen Text zum Ort vor. Laeuft komplett offline –
alle Texte sind lokal in der App gespeichert, die Sprachausgabe nutzt die
Stimmen des Geraets (Web Speech API).

## Starten / Deployen

Die App ist reines statisches HTML/CSS/JS ohne Build-Schritt. Gehostet wird sie
wie die anderen Projekte auf GitHub Pages:

1. Neues Repository z. B. `AudioGuide` auf github.com/jugem1966 anlegen.
2. Folgende Dateien/Ordner ins Repository-Root kopieren:
   - `index.html`
   - `manifest.json`
   - `sw.js`
   - `css/`
   - `js/`
   - `vendor/` (Leaflet, lokal eingebunden)
   - `data/` (points.json, texts.json)
   - `icons/`
3. In den Repository-Einstellungen **Settings → Pages → Source: Deploy from a branch**
   (Branch `main`, Ordner `/root`) aktivieren.
4. Die App ist danach erreichbar unter
   `https://jugem1966.github.io/AudioGuide/`

## Nutzung

- Beim ersten Aufruf Standortfreigabe erteilen.
- **In deiner Naehe** zeigt die fuenf naechsten Orte mit Entfernung.
- Ort antippen → Detailansicht mit Text → **Vorlesen** (kompakter Button oben
  mit Lautsprecher-Icon).
- **„Was ist hier?"** (grosser Button oben): Findet sofort den naechsten Ort –
  egal wie weit weg – zeigt den Text und liest ihn direkt vor. Ein Tipp genuegt,
  ideal am Steuer. Ist der naechste KML-Punkt weiter als 10 km entfernt, startet
  stattdessen eine **Live-Recherche**: Der Standort wird ueber OpenStreetMap
  (Nominatim) aufgeloest und ein Text aus Wikipedia gebaut und vorgelesen
  (Quelle wird als „Live-Info" gekennzeichnet, benoetigt Internet). Der Text
  enthaelt die Artikel-Einleitung, einen „Sehenswürdigkeiten"-Abschnitt des
  Artikels (falls vorhanden) und Tipps zu Artikeln im Umkreis von 10 km
  (Burgen, Museen etc.). Ergebnisse werden lokal gecacht. Klappt die Recherche
  nicht, wird
  der naechste gespeicherte KML-Ort als Alternative genannt.
- Suche und Kategoriefilter (Sehenswuerdigkeiten, Brennereien, Natur, Essen & Trinken,
  Hotels, Praktisches) stehen zur Verfuegung.
- **Auto-Vorlesen** (oben, abschaltbar, Radius 100/250/500 m): Beim Annäheren an einen
  noch nicht gehörten Ort erscheint ein Countdown-Banner mit Signalton
  („Vorlesen in 5 s") – abbrechen mit einem Tipp auf **Abbrechen**, sonst oeffnet
  sich der Text und wird automatisch vorgelesen. Gilt beim Autofahren.
- **24h-Gedaechtnis**: Jeder Text wird pro Ort hoechstens einmal in 24 Stunden
  vorgelesen (manuell oder automatisch). Der Zeitpunkt wird lokal auf dem Geraet
  gespeichert.
- **Karte**: Button "Karte" oeffnet eine Vollbildkarte (Open-Source: Leaflet mit
  OpenStreetMap-Kacheln, lokal eingebunden). Alle 178 Orte als farbige Punkte
  nach Kategorie (Legende unten links), eigener Standort als blauer Punkt mit
  Genauigkeitskreis. Punkt antippen → Text anzeigen/vorlesen. Die Karte folgt
  dem Standort automatisch; nach dem Verschieben der Karte erscheint der
  Zentrier-Button (unten rechts). **Lange auf einen beliebigen Kartenausschnitt
  tippen (Handy) bzw. Rechtsklick (Desktop)** setzt einen Pin und startet die
  Live-Recherche (OSM + Wikipedia) zu genau dieser Stelle. Ohne Internet bleibt
  die Karte dunkel – Liste und Vorlesen funktionieren aber weiter offline.
- Auf dem Homescreen speichern ("Zum Home-Bildschirm hinzufuegen") → eigene App,
  startet danach auch offline.

## URL-Parameter (Test/Deeplink)

- `?demo-lat=57.14&demo-lon=-4.68` – festen Demo-Standort setzen (kein GPS noetig).
- `?open=<id>` – Detailansicht eines Ortes direkt oeffnen (z. B. `?open=the-kelpies`).
- Beides kombinierbar.

## Datenpflege

- `data/points.json` – 178 Orte (Name, Koordinaten, Kategorie, persoenliche Notiz),
  erzeugt aus der KML-Datei mit `parse_kml.py`.
- `data/texts.json` – Vorlese-Texte pro Ort (109 ausfuehrliche, 69 kurze),
  erzeugt mit `merge_texts.py` aus `texts/results/batch-*.json`.
- Kategorien: `sight`, `distillery`, `nature` (lange Texte) / `food`, `hotel`,
  `practical` (kurze Texte).

Aenderungen an points.json/texts.json erfordern ein erneutes Mergen und Deployen;
Besucher bekommen Updates automatisch (Service Worker, Network-first).

## Technik

- Keine Abhaengigkeiten, kein Build, kein Server, kein Tracking.
- Geolocation API (watchPosition), Haversine-Distanz, Web Speech API (deutsche Stimme),
  Service Worker (Network-first mit Cache-Fallback, voll offline nutzbar).
