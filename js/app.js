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
};

const state = {
  points: [],
  texts: {},
  position: null,
  filter: "all",
  search: "",
  speakingId: null,
};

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
  utter.onend = () => stopSpeaking();
  utter.onerror = (e) => {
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
  els.btnSpeak.textContent = speaking ? "Stoppen" : "Vorlesen";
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
