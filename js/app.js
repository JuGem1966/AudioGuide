/* AudioGuide Schottland – Standortbasierte Audio-Führung, komplett offlinefähig. */
"use strict";

window.addEventListener("error", (e) => {
  const el = document.getElementById("gps-status");
  if (el) {
    el.textContent = "Fehler: " + e.message;
    el.className = "gps-status err";
  }
});

const CATEGORY_LABELS = {
  sight: "Sehenswürdigkeit",
  distillery: "Brennerei",
  nature: "Natur & Ausblick",
  food: "Essen & Trinken",
  hotel: "Hotel",
  practical: "Praktisch",
  live: "Live-Info",
};

const state = {
  points: [],
  texts: {},
  position: null,
  filter: "all",
  search: "",
  speakingId: null,
  auto: {
    enabled: true,
    radius: 250,       // Meter
    counting: null,    // Ort-ID, fuer die gerade heruntergezaehlt wird
    snoozed: {},       // Ort-ID -> true, bis der Radius wieder verlassen wurde
  },
};

// ---------- Persistenz (Einstellungen + 24h-Gedaechtnis) ----------
const LS_SETTINGS = "audioguide_settings";
const LS_SPOKEN = "audioguide_last_spoken";
const DAY_MS = 24 * 60 * 60 * 1000;

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_SETTINGS) || "{}");
    if (typeof s.enabled === "boolean") state.auto.enabled = s.enabled;
    if ([100, 250, 500, 1000, 2000].includes(s.radius)) state.auto.radius = s.radius;
  } catch (e) { /* Defaults behalten */ }
}

function saveSettings() {
  localStorage.setItem(LS_SETTINGS, JSON.stringify({
    enabled: state.auto.enabled,
    radius: state.auto.radius,
  }));
}

function getLastSpoken() {
  try {
    return JSON.parse(localStorage.getItem(LS_SPOKEN) || "{}");
  } catch (e) {
    return {};
  }
}

function wasSpokenRecently(id) {
  const ts = getLastSpoken()[id];
  return !!ts && Date.now() - ts < DAY_MS;
}

function recordSpoken(id) {
  const map = getLastSpoken();
  map[id] = Date.now();
  // Eintraege aelter als 7 Tage entfernen, damit der Speicher nicht waechst.
  for (const k of Object.keys(map)) {
    if (Date.now() - map[k] > 7 * DAY_MS) delete map[k];
  }
  localStorage.setItem(LS_SPOKEN, JSON.stringify(map));
}

const els = {
  gpsStatus: document.getElementById("gps-status"),
  nearby: document.getElementById("nearby"),
  list: document.getElementById("list"),
  search: document.getElementById("search"),
  filters: document.getElementById("filters"),
  playerBar: document.getElementById("player-bar"),
  playerTitle: document.getElementById("player-title"),
  playerProgress: document.getElementById("player-progress"),
  btnStop: document.getElementById("btn-stop"),
  detail: document.getElementById("detail"),
  detailClose: document.getElementById("detail-close"),
  detailCategory: document.getElementById("detail-category"),
  detailTitle: document.getElementById("detail-title"),
  detailDistance: document.getElementById("detail-distance"),
  detailNote: document.getElementById("detail-note"),
  detailText: document.getElementById("detail-text"),
  btnSpeak: document.getElementById("btn-speak"),
  btnSpeakLabel: document.getElementById("btn-speak-label"),
  autoEnabled: document.getElementById("auto-enabled"),
  autoRadius: document.getElementById("auto-radius"),
  autoBanner: document.getElementById("autoplay-banner"),
  autoText: document.getElementById("autoplay-text"),
  autoCancel: document.getElementById("autoplay-cancel"),
  mapView: document.getElementById("map-view"),
  mainView: document.getElementById("main-view"),
  mapLegend: document.getElementById("map-legend"),
  btnMapToggle: document.getElementById("btn-map-toggle"),
  btnMapClose: document.getElementById("btn-map-close"),
  btnRecenter: document.getElementById("btn-recenter"),
  btnHere: document.getElementById("btn-here"),
};

// ---------- Daten laden ----------
async function loadData() {
  const [pointsRes, textsRes] = await Promise.all([
    fetch("data/points.json"),
    fetch("data/texts.json"),
  ]);
  state.points = await pointsRes.json();
  state.texts = await textsRes.json();
  render();
}

// ---------- Geolocation ----------
// Test/ Demo per URL-Parameter: ?demo-lat=57.14&demo-lon=-4.68 setzt einen festen Standort.
// ?open=<id> oeffnet direkt die Detailansicht eines Ortes (Deeplink).
function applyUrlParams() {
  const q = new URLSearchParams(location.search);
  const lat = parseFloat(q.get("demo-lat"));
  const lon = parseFloat(q.get("demo-lon"));
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    state.position = { lat, lon, accuracy: 10 };
    setGpsStatus("Demo-Standort aktiv (URL-Parameter)", "ok");
  }
  const openId = q.get("open");
  if (openId) {
    const p = state.points.find((pt) => pt.id === openId);
    if (p) {
      openDetail({ ...p, dist: state.position ? distanceKm(state.position, p) : null });
      if (q.get("speak")) speakCurrent();
    }
  }
  checkAutoTrigger();
}

function initGeolocation() {
  if (!("geolocation" in navigator)) {
    setGpsStatus("GPS nicht verfügbar – Liste ist trotzdem nutzbar.", "err");
    return;
  }
  navigator.geolocation.watchPosition(
    (pos) => {
      state.position = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
      setGpsStatus(
        `Standort aktiv (Genauigkeit ca. ${Math.round(state.position.accuracy)} m)`,
        "ok"
      );
      render();
      checkAutoTrigger();
      updateUserMarker();
      centerOnPosition();
    },
    (err) => {
      const msgs = {
        1: "Standortfreigabe verweigert – bitte in den Browser-Einstellungen erlauben.",
        2: "Standortmomentan nicht verfügbar.",
        3: "Zeitüberschreitung bei der Standortbestimmung.",
      };
      setGpsStatus(msgs[err.code] || "Standortfehler.", "err");
    },
    { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 }
  );
}

function setGpsStatus(text, cls) {
  els.gpsStatus.textContent = text;
  els.gpsStatus.className = "gps-status " + (cls || "");
}

// ---------- Auto-Vorlesen (Annäherung -> Countdown -> Vorlesen) ----------
let countdownTimer = null;

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
    osc.onended = () => ctx.close();
  } catch (e) { /* Audio nicht verfuegbar */ }
}

function setCountdownText(name, seconds) {
  els.autoText.textContent =
    "In der Nähe: " + name + " – Vorlesen in " + seconds + " s";
}

function startAutoCountdown(p) {
  state.auto.counting = p.id;
  let remaining = 5;
  els.autoBanner.classList.remove("hidden");
  setCountdownText(p.name, remaining);
  beep();
  countdownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      stopCountdown();
      openDetail({
        ...p,
        dist: state.position ? distanceKm(state.position, p) : null,
      });
      speakCurrent();
      return;
    }
    setCountdownText(p.name, remaining);
    beep();
  }, 1000);
}

function stopCountdown() {
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = null;
  state.auto.counting = null;
  els.autoBanner.classList.add("hidden");
}

function checkAutoTrigger() {
  if (!state.auto.enabled || !state.position) return;
  if (state.speakingId || state.auto.counting) return;
  const radiusKm = state.auto.radius / 1000;
  const near = state.points
    .map((p) => ({ p, d: distanceKm(state.position, p) }))
    .filter((x) => x.d < radiusKm)
    .sort((a, b) => a.d - b.d)[0];
  if (!near) {
    // Radius komplett verlassen: Snoozes zuruecksetzen.
    state.auto.snoozed = {};
    return;
  }
  const id = near.p.id;
  if (state.auto.snoozed[id]) return;
  if (wasSpokenRecently(id)) return;
  startAutoCountdown(near.p);
}

// ---------- Distanz (Haversine) ----------
function distanceKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function formatDist(km) {
  if (km < 1) return Math.round(km * 1000) + " m";
  if (km < 10) return km.toFixed(1) + " km";
  return Math.round(km) + " km";
}

// ---------- Rendering ----------
function sortedByDistance() {
  const arr = state.points.map((p) => ({
    ...p,
    dist: state.position ? distanceKm(state.position, p) : null,
  }));
  if (state.position) {
    arr.sort((a, b) => a.dist - b.dist);
  } else {
    arr.sort((a, b) => a.name.localeCompare(b.name, "de"));
  }
  return arr;
}

function renderNearby() {
  if (!state.position) {
    els.nearby.className = "nearby-hint";
    els.nearby.textContent =
      "Standortfreigabe abwarten oder unten alle Orte durchsuchen.";
    return;
  }
  els.nearby.className = "list";
  els.nearby.innerHTML = "";
  sortedByDistance()
    .slice(0, 5)
    .forEach((p) => els.nearby.appendChild(placeElement(p, true)));
}

function renderList() {
  els.list.innerHTML = "";
  const q = state.search.trim().toLowerCase();
  const filtered = sortedByDistance().filter((p) => {
    const catOk = state.filter === "all" || p.category === state.filter;
    const qOk = !q || p.name.toLowerCase().includes(q);
    return catOk && qOk;
  });
  filtered.forEach((p) => els.list.appendChild(placeElement(p, false)));
  if (filtered.length === 0) {
    els.list.innerHTML =
      '<div class="nearby-hint">Kein Ort gefunden.</div>';
  }
}

function placeElement(p) {
  const el = document.createElement("div");
  el.className = "place";
  const distHtml = p.dist !== null
    ? `<div class="place-dist${p.dist > 0.05 ? " far" : ""}">${formatDist(p.dist)}</div>`
    : "";
  el.innerHTML = `
    <div>
      <div class="place-name"></div>
      <div class="place-sub">${CATEGORY_LABELS[p.category]}</div>
    </div>
    ${distHtml}`;
  el.querySelector(".place-name").textContent = p.name;
  el.addEventListener("click", () => openDetail(p));
  return el;
}

// ---------- Karte (Leaflet mit OpenStreetMap) ----------
const CAT_COLORS = {
  sight: "#d4a24c",
  distillery: "#b5651d",
  nature: "#7fc98f",
  food: "#e08585",
  hotel: "#7fa8c9",
  practical: "#b8c4bb",
  live: "#9a7fd4",
};

let map = null;
let userMarker = null;
let userAccuracyCircle = null;
let mapFollow = true;

function initMap() {
  if (map) return;
  if (typeof L === "undefined") {
    showMapError(
      "Karten-Bibliothek (Leaflet) nicht gefunden. Beim Hochladen den Ordner „vendor/“ mitkopieren."
    );
    return;
  }
  map = L.map("map", { zoomControl: true });
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',
  }).addTo(map);
  // Hinweis, wenn Kacheln nicht laden (z. B. offline).
  tiles.on("tileerror", () => {
    showMapError("Kartenkacheln konnten nicht geladen werden – Internetverbindung prüfen.");
  });

  state.points.forEach((p) => {
    const m = L.circleMarker([p.lat, p.lon], {
      radius: 8,
      fillColor: CAT_COLORS[p.category] || "#ffffff",
      color: "#ffffff",
      weight: 1,
      fillOpacity: 0.9,
    });
    m.bindTooltip(p.name, {
      className: "point-tooltip",
      direction: "top",
      offset: [0, -6],
    });
    m.on("click", () =>
      openDetail({
        ...p,
        dist: state.position ? distanceKm(state.position, p) : null,
      })
    );
    m.addTo(map);
  });

  // Folgen deaktivieren, sobald der Nutzer die Karte verschiebt.
  map.on("dragstart", () => {
    mapFollow = false;
    els.btnRecenter.classList.remove("hidden");
  });

  // Rechtsklick / langes Druecken: Live-Info zu genau dieser Stelle.
  map.on("contextmenu", (e) => {
    if (pickMarker) map.removeLayer(pickMarker);
    pickMarker = L.marker(e.latlng).addTo(map);
    mapFollow = false;
    els.btnRecenter.classList.remove("hidden");
    stopSpeaking();
    stopCountdown();
    liveInfoAt(e.latlng.lat, e.latlng.lng, null, "Gewählter Kartenpunkt");
  });
}

let pickMarker = null;

function buildLegend() {
  els.mapLegend.innerHTML = Object.keys(CATEGORY_LABELS)
    .filter((c) => c !== "live")
    .map(
      (c) =>
        '<div class="legend-item"><span class="legend-dot" style="background:' +
        CAT_COLORS[c] +
        '"></span>' +
        CATEGORY_LABELS[c] +
        "</div>"
    )
    .join("");
}

function updateUserMarker() {
  if (!map || !state.position) return;
  const ll = [state.position.lat, state.position.lon];
  if (!userMarker) {
    userMarker = L.circleMarker(ll, {
      radius: 9,
      fillColor: "#4a90d9",
      color: "#ffffff",
      weight: 2,
      fillOpacity: 1,
    }).addTo(map);
    userAccuracyCircle = L.circle(ll, {
      radius: state.position.accuracy || 30,
      color: "#4a90d9",
      weight: 1,
      opacity: 0.4,
      fillOpacity: 0.08,
    }).addTo(map);
  } else {
    userMarker.setLatLng(ll);
    userAccuracyCircle.setLatLng(ll);
    userAccuracyCircle.setRadius(state.position.accuracy || 30);
  }
}

// Zentriert die Karte auf den aktuellen Standort (Follow-Modus).
function centerOnPosition() {
  if (!map || !state.position || !mapFollow) return;
  const z = map.getZoom();
  map.setView([state.position.lat, state.position.lon], z ? Math.max(z, 14) : 14);
}

function showMapError(text) {
  const el = document.getElementById("map-error");
  if (!el) return;
  el.textContent = text;
  el.classList.remove("hidden");
}

function clearMapError() {
  const el = document.getElementById("map-error");
  if (el) el.classList.add("hidden");
}

function openMap() {
  els.mapView.classList.remove("hidden");
  els.mainView.classList.add("hidden");
  clearMapError();
  // Nach dem Einblenden Groesse neu berechnen (sonst graue Kachel).
  setTimeout(() => {
    try {
      if (!map) {
        initMap();
        buildLegend();
      }
      if (!map) return; // initMap ist fehlgeschlagen und hat einen Hinweis gezeigt
      map.invalidateSize();
      if (state.position) {
        centerOnPosition();
        updateUserMarker();
      } else if (state.points.length > 0) {
        // Kein Standort: ganz Schottland zeigen.
        const bounds = L.latLngBounds(state.points.map((p) => [p.lat, p.lon]));
        map.fitBounds(bounds.pad(0.15));
      }
    } catch (err) {
      showMapError("Karte konnte nicht gestartet werden: " + err.message);
    }
  }, 80);
}

function closeMap() {
  els.mapView.classList.add("hidden");
  els.mainView.classList.remove("hidden");
}

// ---------- "Was ist hier?" – naechsten Ort finden und sofort vorlesen ----------
function handleHereRequest() {
  if (!state.position) {
    setGpsStatus("Standort unbekannt – bitte kurz warten, bis der Standort aktiv ist.", "err");
    return;
  }
  stopSpeaking();
  stopCountdown();
  const nearest = sortedByDistance()[0];
  if (nearest && nearest.dist !== null && nearest.dist <= 10) {
    openDetail(nearest);
    speakCurrent();
    return;
  }
  // Weiter als 10 km vom naechsten KML-Punkt: Live-Recherche zum Standort.
  liveInfoAt(state.position.lat, state.position.lon, nearest || null, "Live-Recherche – Standort");
}

// ---------- Live-Info fuer beliebige Standorte (OSM + Wikipedia, nur online) ----------
const LS_LIVE = "audioguide_live_cache";

function getLiveCache() {
  try {
    return JSON.parse(localStorage.getItem(LS_LIVE) || "{}");
  } catch (e) {
    return {};
  }
}

function saveLiveCache(key, value) {
  const map = getLiveCache();
  map[key] = value;
  for (const k of Object.keys(map)) {
    if (Date.now() - (map[k].ts || 0) > 7 * DAY_MS) delete map[k];
  }
  localStorage.setItem(LS_LIVE, JSON.stringify(map));
}

async function fetchHereInfo(lat, lon) {
  // 1) Standort aufloesen (Ortsname, Land) ueber OpenStreetMap Nominatim.
  const revUrl =
    "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" +
    lat + "&lon=" + lon + "&zoom=13&accept-language=de";
  const rev = await fetch(revUrl).then((r) => r.json());
  const addr = rev.address || {};
  const place =
    addr.city || addr.town || addr.village || addr.municipality ||
    addr.county || rev.name;
  if (!place) return null;
  const country = addr.country || "";

  // 2) Hauptartikel finden: exakte Titel probieren (mit Abkuerzungs-Varianten
  //    wie „Sankt" -> „St."), sonst Volltextsuche.
  const candidates = [place];
  const abbr = place.replace(/\bSankt\s+/i, "St. ");
  if (abbr !== place) candidates.push(abbr);

  let main = null;
  outer: for (const cand of candidates) {
    for (const wiki of ["de.wikipedia.org", "en.wikipedia.org"]) {
      try {
        const sum = await fetch(
          "https://" + wiki + "/api/rest_v1/page/summary/" +
          encodeURIComponent(cand)
        ).then((r) => (r.ok ? r.json() : null));
        if (sum && sum.extract && sum.type !== "disambiguation") {
          main = { title: sum.title || cand, extract: sum.extract };
          break outer;
        }
      } catch (e) { /* naechster Kandidat */ }
    }
  }

  if (!main) {
    const srchUrl =
      "https://de.wikipedia.org/w/api.php?action=query&list=search&srlimit=3" +
      "&format=json&origin=*&srsearch=" +
      encodeURIComponent(place + " " + country);
    const srch = await fetch(srchUrl).then((r) => r.json());
    let hits = (srch.query && srch.query.search) || [];
    hits = hits.slice().sort((a, b) => {
      const aExact = candidates.some((c) => a.title.toLowerCase() === c.toLowerCase()) ? 0 : 1;
      const bExact = candidates.some((c) => b.title.toLowerCase() === c.toLowerCase()) ? 0 : 1;
      return aExact - bExact;
    });
    outer2: for (const hit of hits) {
      for (const wiki of ["de.wikipedia.org", "en.wikipedia.org"]) {
        try {
          const sum = await fetch(
            "https://" + wiki + "/api/rest_v1/page/summary/" +
            encodeURIComponent(hit.title)
          ).then((r) => (r.ok ? r.json() : null));
          if (sum && sum.extract && sum.type !== "disambiguation") {
            main = { title: hit.title, extract: sum.extract };
            break outer2;
          }
        } catch (e) { /* naechster Versuch */ }
      }
    }
  }
  if (!main) return null;

  // 3) Text aufbauen: Einleitung + Sehenswuerdigkeiten + Umgebungstipps.
  let text =
    "Du befindest dich in der Naehe von " + main.title +
    (country ? " (" + country + ")" : "") +
    ". " + main.extract.replace(/\[[^\]]*\]/g, "");

  const sights = await fetchSightsSection(main.title);
  if (sights) text += " Sehenswürdigkeiten: " + sights;

  const nearby = await fetchNearbyTitles(lat, lon, main.title);
  if (nearby) {
    text += " In der Umgebung kannst du außerdem besuchen: " + nearby + ".";
  }

  return { name: main.title, text };
}

// Baut Wikitext in lesbare Floskeln um (Links, Vorlagen, Aufzaehlungen).
function wikitextToPlain(wt) {
  let s = wt;
  // Abschnitts-Ueberschriften und Datei-/Bildverweise ganz entfernen.
  s = s.replace(/^=+[^=\n]*=+\s*$/gm, " ");
  s = s.replace(/\[\[(?:Datei|Bild|File|Image):[^\]]*\]\]/gi, " ");
  s = s.replace(/<ref[\s\S]*?<\/ref>/gi, " ").replace(/<ref[^>]*\/>/gi, " ");
  for (let i = 0; i < 5; i++) s = s.replace(/\{\{[^{}]*\}\}/g, " ");
  s = s.replace(/\[\[([^|\]]*)\|([^\]]*)\]\]/g, "$2");
  s = s.replace(/\[\[([^\]]*)\]\]/g, "$1");
  s = s.replace(/\[\[[^\]]*\]\]/g, " ");
  s = s.replace(/^[*#:;]+\s*/gm, " ");
  s = s.replace(/'{2,}/g, "");
  s = s.replace(/<[^>]+>/g, " ");
  s = s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  s = s.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, ". ");
  s = s.replace(/\.{2,}/g, ".").trim();
  s = s.replace(/^[.\s]+/, "");
  if (s.length > 700) {
    s = s.slice(0, 700);
    const p = s.lastIndexOf(".");
    if (p > 300) s = s.slice(0, p + 1);
  }
  return s;
}

// Sucht im Artikel einen Abschnitt wie „Sehenswürdigkeiten" und verliest ihn.
async function fetchSightsSection(title) {
  const base = "https://de.wikipedia.org/w/api.php?action=parse&format=json&origin=*&page=" +
    encodeURIComponent(title);
  try {
    const parsed = await fetch(base + "&prop=sections").then((r) => r.json());
    const sections = (parsed.parse && parsed.parse.sections) || [];
    const hit = sections.find((sec) =>
      /sehenswürdigkeit|tourismus|bauwerke|kultur/i.test(sec.line || "")
    );
    if (!hit) return null;
    const sec = await fetch(base + "&prop=wikitext&section=" + hit.index).then((r) => r.json());
    const wt = sec.parse && sec.parse.wikitext && sec.parse.wikitext["*"];
    if (!wt) return null;
    return wikitextToPlain(wt) || null;
  } catch (e) {
    return null;
  }
}

// Artikel im Umkreis von 10 km mit Kurzbeschreibung (z. B. Burgen, Museen).
async function fetchNearbyTitles(lat, lon, excludeTitle) {
  try {
    const url =
      "https://de.wikipedia.org/w/api.php?action=query&list=geosearch&format=json&origin=*" +
      "&gscoord=" + lat + "|" + lon + "&gsradius=10000&gslimit=10";
    const data = await fetch(url).then((r) => r.json());
    const items = ((data.query && data.query.geosearch) || [])
      .filter((it) => it.title !== excludeTitle)
      .slice(0, 8);
    if (items.length === 0) return null;
    const parts = await Promise.all(items.map(async (it) => {
      try {
        const sum = await fetch(
          "https://de.wikipedia.org/api/rest_v1/page/summary/" +
          encodeURIComponent(it.title)
        ).then((r) => (r.ok ? r.json() : null));
        const desc = (sum && sum.description) || "";
        // Banale Treffer (Banken, Denkmaeler, Schulen, Firmen) ausblenden.
        if (/bank|denkmal|gymnasium|unternehmen/i.test(desc) ||
            /denkmal/i.test(it.title)) return null;
        return desc ? it.title + " (" + desc + ")" : it.title;
      } catch (e) {
        return it.title;
      }
    }));
    const cleaned = parts.filter(Boolean).slice(0, 5);
    return cleaned.length > 0 ? cleaned.join(", ") : null;
  } catch (e) {
    return null;
  }
}

async function liveInfoAt(lat, lon, nearest, sourceLabel) {
  const liveId = "live-" + lat.toFixed(3) + "-" + lon.toFixed(3);
  const pseudo = {
    id: liveId,
    name: "Umgebungssuche …",
    category: "live",
    note: "",
    dist: null,
  };
  state.texts[liveId] = "Informationen zum gewählten Punkt werden gesucht …";
  openDetail(pseudo);

  let result = getLiveCache()[liveId];
  if (!result || !result.data) {
    try {
      const data = await fetchHereInfo(lat, lon);
      if (data) {
        result = { ts: Date.now(), data };
        saveLiveCache(liveId, result);
      }
    } catch (e) {
      result = null;
    }
  }

  // Dialog nur aktualisieren, wenn er noch auf diesen Ort zeigt.
  if (els.detailTitle.dataset.id !== liveId) return;

  if (!result || !result.data) {
    let msg =
      "Für diesen Punkt konnte kein eigener Text gefunden werden. " +
      "Dafür wird eine Internetverbindung benötigt.";
    if (nearest) {
      msg +=
        " Der nächste gespeicherte Ort ist " + nearest.name +
        ", " + formatDist(nearest.dist) + " entfernt.";
    }
    els.detailTitle.textContent = "Kein Text gefunden";
    els.detailText.textContent = msg;
    state.texts[liveId] = msg;
    return;
  }

  els.detailTitle.textContent = result.data.name;
  els.detailDistance.textContent = sourceLabel + " ca. " +
    lat.toFixed(3) + ", " + lon.toFixed(3);
  state.texts[liveId] = result.data.text;
  els.detailText.textContent = result.data.text;
  speakCurrent();
}

function render() {
  renderNearby();
  renderList();
}

// ---------- Detailansicht ----------
function openDetail(p) {
  els.detailTitle.dataset.id = p.id;
  els.detailCategory.textContent = CATEGORY_LABELS[p.category];
  els.detailTitle.textContent = p.name;
  els.detailDistance.textContent =
    p.dist !== null ? "Entfernung: " + formatDist(p.dist) : "";
  const note = p.note || "";
  els.detailNote.textContent = note;
  els.detailNote.classList.toggle("hidden", !note);
  els.detailText.textContent = state.texts[p.id] || "Für diesen Ort liegt noch kein Text vor.";
  updateSpeakButton();
  els.detail.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeDetail() {
  els.detail.classList.add("hidden");
  document.body.style.overflow = "";
}

// ---------- Text-to-Speech ----------
let germanVoice = null;

function pickGermanVoice() {
  const voices = speechSynthesis.getVoices();
  const prefer = (v) =>
    v.lang.toLowerCase().startsWith("de") &&
    /google|natural|neural|premium/i.test(v.name);
  const anyDe = (v) => v.lang.toLowerCase().startsWith("de");
  germanVoice =
    voices.find(prefer) || voices.find(anyDe) || null;
}

if ("speechSynthesis" in window) {
  pickGermanVoice();
  speechSynthesis.onvoiceschanged = pickGermanVoice;
}

function speakCurrent() {
  if (state.speakingId) {
    stopSpeaking();
    return;
  }
  if (!("speechSynthesis" in window)) {
    setGpsStatus("Dieses Gerät unterstützt keine Sprachausgabe.", "err");
    return;
  }
  const id = els.detailTitle.dataset.id;
  const text = state.texts[id];
  if (!text) return;
  const utter = new SpeechSynthesisUtterance(text);
  if (germanVoice) utter.voice = germanVoice;
  utter.lang = "de-DE";
  utter.rate = 0.95;
  let failed = false;
  utter.onend = () => stopSpeaking();
  utter.onerror = (e) => {
    failed = true;
    stopSpeaking();
    if (e.error && e.error !== "canceled" && e.error !== "interrupted") {
      setGpsStatus("Sprachausgabe-Fehler: " + e.error, "err");
    }
  };
  state.speakingId = id;
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
  }
  // UI zuerst aktualisieren, dann sprechen: bei sofortigem Fehler bleibt der Zustand konsistent.
  if (!germanVoice) {
    setGpsStatus("Keine deutsche Stimme gefunden – Standardsprache wird verwendet.", "err");
  }
  els.playerBar.classList.remove("hidden");
  els.playerTitle.textContent = "Spricht: " + currentDetailName();
  updateSpeakButton();
  startProgress();
  speechSynthesis.speak(utter);
  if (!failed) recordSpoken(id);
}

function currentDetailName() {
  return els.detailTitle.textContent;
}

function stopSpeaking() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  state.speakingId = null;
  els.playerBar.classList.add("hidden");
  els.playerProgress.value = 0;
  updateSpeakButton();
}

function updateSpeakButton() {
  const id = els.detailTitle.dataset.id;
  const speaking = state.speakingId === id;
  els.btnSpeakLabel.textContent = speaking ? "Stoppen" : "Vorlesen";
  els.btnSpeak.classList.toggle("speaking", speaking);
}

let progressTimer = null;
function startProgress() {
  stopProgress();
  const started = Date.now();
  const estMs = estimateDuration(state.texts[state.speakingId] || "");
  progressTimer = setInterval(() => {
    els.playerProgress.value = Math.min(1, (Date.now() - started) / estMs);
  }, 500);
}
function stopProgress() {
  if (progressTimer) clearInterval(progressTimer);
  progressTimer = null;
}
function estimateDuration(text) {
  // ~150 Wörter/Minute bei rate 0.95
  const words = text.split(/\s+/).length;
  return (words / 150) * 60000 / 0.95;
}

// ---------- Events ----------
els.search.addEventListener("input", () => {
  state.search = els.search.value;
  renderList();
});

els.filters.addEventListener("click", (e) => {
  const btn = e.target.closest(".filter");
  if (!btn) return;
  state.filter = btn.dataset.cat;
  document
    .querySelectorAll(".filter")
    .forEach((b) => b.classList.toggle("active", b === btn));
  renderList();
});

els.detailClose.addEventListener("click", closeDetail);
els.detail.addEventListener("click", (e) => {
  if (e.target === els.detail) closeDetail();
});
els.btnSpeak.addEventListener("click", speakCurrent);
els.btnStop.addEventListener("click", stopSpeaking);

els.autoCancel.addEventListener("click", () => {
  if (state.auto.counting) state.auto.snoozed[state.auto.counting] = true;
  stopCountdown();
});

els.autoEnabled.addEventListener("change", () => {
  state.auto.enabled = els.autoEnabled.checked;
  saveSettings();
  if (!state.auto.enabled) stopCountdown();
});

els.autoRadius.addEventListener("change", () => {
  state.auto.radius = parseInt(els.autoRadius.value, 10);
  saveSettings();
  state.auto.snoozed = {};
});

els.btnMapToggle.addEventListener("click", openMap);
els.btnMapClose.addEventListener("click", closeMap);
els.btnHere.addEventListener("click", handleHereRequest);
els.btnRecenter.addEventListener("click", () => {
  mapFollow = true;
  els.btnRecenter.classList.add("hidden");
  centerOnPosition();
  updateUserMarker();
});

// Einstellungen beim Start laden
loadSettings();
els.autoEnabled.checked = state.auto.enabled;
els.autoRadius.value = String(state.auto.radius);

// ---------- Service Worker (Offline) ----------
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  // Nur bei bereits aktivem Controller (Wiederkehrer): Update sofort anwenden.
  if (navigator.serviceWorker.controller) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });
  }
  navigator.serviceWorker.register("sw.js");
}

// ---------- Start ----------
loadData()
  .then(() => {
    applyUrlParams();
    render();
    if (!state.position) initGeolocation();
  })
  .catch((err) => {
  setGpsStatus("Daten konnten nicht geladen: " + err.message, "err");
});
