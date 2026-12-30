// Reader für den Roman – Grundlage ist überarbeitung33.html.
// Lesen und Bearbeiten: Der Text eines Zettels steht als durchgehender Text da und ist direkt
// beschreibbar – ebenso Titel, Sonstige Vermerke und das Material (Handlung, Figuren …).
// Fett, kursiv, unterstrichen, durchgestrichen und Farben werden mit den Codes des
// Zettelkasten-Programms gespeichert (format.js). Absatznummern stehen nur am Rand.
// Auf dem Laptop wird über den lokalen Dienst gespeichert (Schreibwerkzeug mit Sicherungskopie
// und Änderungsbuch; solange das Zettelkasten-Programm geöffnet ist, warten die Änderungen).
// Unterwegs (Chromebook) kommen Text und Änderungen über GitHub – siehe daten.js.
import {
  escapeHtml, findAll, snippetHtml, formatNumber, formatDate, readingMinutes, KIND_LABELS,
  paragraphSpans, countWords, bookTitle,
} from "./textsatz.js";
import { marked } from "./vendor/marked.esm.js";
import { LOKALER_RECHNER, waehleQuelle } from "./daten.js";
import { applyChange, enthalten, normalizeNachher, titelZeile, zeilenAenderung } from "./aenderung.js";
import { markdownSetzen, markdownLesen, markdownKlartext } from "./markdown.js";
import { kindOf } from "./zkn3.js";
import { FARBEN, OHNE_FARBE, auswahlFormatieren, domLesen, feldHtml, klartext, zerlege, zusammensetzen } from "./format.js";
import { exportHtml, exportName, leseExport } from "./export.js";
import { Verlauf, anwenden, schrittVon, textDiff } from "./verlauf.js";
import { rand } from "./griff.js";
import { Kopien } from "./kopien.js";
import { karteEinrichten } from "./karte.js";
import { KARTE_DATEI, karteMarkdown, unterschied } from "./karte-daten.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const doc = $("#doc");
const tocEl = $("#inhalt-liste");
const tocPanel = $("#inhalt");
const insp = $("#insp");
const toastEl = $("#toast");
const errorBox = $("#fehler");
const searchInput = $("#suche");
const leiste = $("#schreibleiste");

let quelle = null; // Laptop-Dienst oder GitHub (daten.js)
let karte = null; // die Ansicht „Karte“ (karte.js), beim Start eingerichtet
let toastTimer = null;
let pollTimer = null;
let saveTimer = null;
let scrollQueued = false;
let hitCounter = 0;

// ------------------------------------------------------------------ Fehler sichtbar machen

function reportError(message) {
  errorBox.textContent += message + "\n";
  console.error(message);
  toast("Im Reader ist ein Fehler aufgetreten", message, 8000);
}
window.addEventListener("error", (e) => reportError(`${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener("unhandledrejection", (e) => reportError(String(e.reason?.stack || e.reason)));

// ------------------------------------------------------------------ Einstellungen (nur Bequemlichkeit)

const store = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem("roman." + key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem("roman." + key, JSON.stringify(value));
      return true;
    } catch {
      return false; // ohne Speicher geht es auch (nur die Rettungskopie fehlt dann)
    }
  },
};

const gespeicherteEinstellungen = store.get("einstellungen", null);
const settings = Object.assign(
  { szenen: true, anm: true, nummern: false, inhaltOffen: null, szenenStandard: 1 },
  gespeicherteEinstellungen || {},
);
if (gespeicherteEinstellungen && !gespeicherteEinstellungen.szenenStandard) {
  settings.szenen = true;
  settings.szenenStandard = 1;
  store.set("einstellungen", settings);
}

function saveSettings() {
  store.set("einstellungen", settings);
}

function hdrHeight() {
  document.documentElement.style.setProperty("--hdr", `${$("header.bar").offsetHeight}px`);
  leistePlatz();
}

function wideScreen() {
  return window.innerWidth >= 1100;
}

/** Liegt das Inhaltsverzeichnis über der Seite (schmale Fenster, Karte) statt daneben? */
const tocSchwebt = () => !wideScreen() || state.view?.mode === "karte";

// Handy (schmaler Bildschirm): eine Zeile oben, der Rest im Menü „⋯“, die Schreibleiste unten
const handyAnsicht = window.matchMedia("(max-width: 640px)");
const istHandy = () => handyAnsicht.matches;
let tocSchmalOffen = false; // in schmalen Fenstern liegt das Inhaltsverzeichnis über dem Text: anfangs zu

function tocOpen() {
  return tocSchwebt() ? tocSchmalOffen : (settings.inhaltOffen ?? true);
}

function applySettings() {
  $$("#toggles input").forEach((cb) => { cb.checked = Boolean(settings[cb.dataset.t]); });
  document.body.classList.toggle("nur-szenen", settings.szenen);
  document.body.classList.toggle("no-anm", !settings.anm);
  document.body.classList.toggle("mit-nummern", settings.nummern);
  document.body.classList.toggle("inhalt-offen", tocOpen());
  $("#inhalt-knopf").setAttribute("aria-expanded", String(tocOpen()));
  hdrHeight();
}

function setTocOpen(open) {
  if (!tocSchwebt()) {
    settings.inhaltOffen = open;
    saveSettings();
  } else {
    tocSchmalOffen = open;
  }
  applySettings();
  if (open) markCurrent(state.view?.id);
  setTimeout(nummernSichtbare, 250); // die Breite des Blatts ändert sich
}

// In der schmalen Touch-Ansicht: rechts wischen öffnet den Inhalt, links wischen schließt ihn.
// Nur eine deutlich waagerechte Geste abfangen: Scrollen, Zoomen und Tippen bleiben beim Browser.
function inhaltWischen() {
  let geste = null;
  const hatAuswahl = () => window.getSelection()?.isCollapsed === false;
  document.addEventListener("touchstart", (event) => {
    geste = null;
    const target = event.target;
    if (event.defaultPrevented || wideScreen() || state.view?.mode === "karte" || event.touches.length !== 1 || !state.book || hatAuswahl()
        || !insp.hidden || !$("#menu").hidden
        || !target.closest?.("#doc, #inhalt")
        || target.closest("button:not(.nptitle), input, textarea, select, summary, [role=button]")
        || target.closest("#doc a")
        || document.activeElement?.isContentEditable
        || document.activeElement?.matches("input, textarea, select")) return;
    const touch = event.touches[0];
    // Am Bildschirmrand gehören Wischgesten weiterhin der Browser-Navigation.
    if (touch.clientX < 20 || touch.clientX > innerWidth - 20) return;
    for (let el = target; el && el !== document.body; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
    }
    geste = { x: touch.clientX, y: touch.clientY, id: touch.identifier, zeit: event.timeStamp, offen: tocOpen() };
  }, { passive: true });
  document.addEventListener("touchmove", (event) => {
    if (!geste) return;
    const touch = event.touches[0];
    if (event.defaultPrevented || event.touches.length !== 1 || touch.identifier !== geste.id
        || event.timeStamp - geste.zeit > 650 || hatAuswahl()
        || (Math.abs(touch.clientY - geste.y) > 12
            && Math.abs(touch.clientY - geste.y) >= Math.abs(touch.clientX - geste.x))) {
      geste = null;
      return;
    }
    const dx = touch.clientX - geste.x;
    if ((dx > 0) !== geste.offen && Math.abs(dx) >= 12
        && Math.abs(dx) >= 2 * Math.abs(touch.clientY - geste.y) && event.cancelable) event.preventDefault();
  }, { passive: false });
  document.addEventListener("touchcancel", () => { geste = null; }, { passive: true });
  document.addEventListener("touchend", (event) => {
    const start = geste;
    geste = null;
    if (!start || wideScreen() || event.touches.length || event.changedTouches.length !== 1
        || event.timeStamp - start.zeit > 650 || hatAuswahl() || tocOpen() !== start.offen) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (touch.identifier !== start.id || Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
    const auf = dx > 0;
    if (auf === start.offen || !event.cancelable) return;
    event.preventDefault(); // der Wischer darf anschließend weder einen Link noch ein Schreibfeld antippen
    setTocOpen(auf);
  }, { passive: false });
}

// ------------------------------------------------------------------ Zustand

const state = {
  book: null,
  version: null,
  entriesById: new Map(),
  extra: new Map(), // Zettel außerhalb der Anordnung, die gerade angezeigt werden
  material: [],
  materialText: null, // Text der gerade angezeigten Material-Datei
  view: null, // { mode, id | path }
  term: "",
  hitIndex: 0,
  git: null,
  edit: null,
  online: true,
  wholeKey: null,
  chapters: [],
  currentWhole: null,
  openMisc: new Set(), // Zettel, deren Sonstige Vermerke aufgeklappt sind
  saving: 0,
  sichernLaeuft: false,
  felderOffen: new Set(), // Felder (Zettel + Feld) mit neuem Stand von anderswo, der noch ins Feld muss
  strukturOffen: false, // die Gesamtansicht braucht eine neue Kapitelfolge, sobald niemand mehr schreibt
  lastError: null,
  title: "Roman",
};

// Bearbeitbare Felder eines Zettels: content (Text), title (Titel), misc (Sonstige Vermerke)
const fkey = (zettel, feld) => `${zettel}\u0000${feld}`;
const FELD_NAMEN = { content: "Text", misc: "Sonstige Vermerke", title: "Titel" };
const LEER_HINWEIS = {
  content: "Noch kein Text – hineinklicken und schreiben",
  misc: "Noch keine Vermerke – hineinklicken und schreiben",
  title: "(ohne Titel)",
};

function fieldText(entry, feld) {
  if (feld === "title") return entry.title;
  if (feld === "misc") return entry.misc ?? "";
  return entry.text;
}

function entryById(id) {
  return state.entriesById.get(String(id)) || state.extra.get(String(id));
}

function isVisible(entry) {
  return !settings.szenen || entry.kind === "szene";
}

function visibleEntries() {
  return state.book.entries.filter(isVisible);
}

function neighbors(entry) {
  const list = state.book.entries;
  let prev = null;
  let next = null;
  if (!entry.pos) return { prev, next };
  for (let i = entry.pos - 2; i >= 0; i -= 1) if (isVisible(list[i])) { prev = list[i]; break; }
  for (let i = entry.pos; i < list.length; i += 1) if (isVisible(list[i])) { next = list[i]; break; }
  return { prev, next };
}

function sectionName(entry) {
  return state.book.sections[entry.section]?.name ?? "";
}

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ------------------------------------------------------------------ Daten laden

async function loadBook() {
  buchUebernehmen(await quelle.buch());
}

function buchUebernehmen(book) {
  state.book = book;
  state.version = book.stand || book.file.version;
  state.title = bookTitle(book.file.name);
  $("#titel").textContent = state.title;
  state.entriesById = new Map();
  for (const entry of book.entries) if (!state.entriesById.has(entry.id)) state.entriesById.set(entry.id, entry);
  state.wholeKey = null;
  buildToc();
  updateDesktopButton();
}

async function loadMaterial() {
  try {
    const material = await quelle.material();
    if (JSON.stringify(material) === JSON.stringify(state.material)) return;
    state.material = material;
  } catch {
    return; // Bei einem Abruffehler das vorhandene Inhaltsverzeichnis behalten.
  }
  if (state.book) buildToc();
}

// ------------------------------------------------------------------ Inhaltsverzeichnis (klappt von links aus)

const tocPrefs = store.get("inhaltsleiste", {});
let drag = null;

function startDrag() {
  const d = drag;
  const box = d.link.getBoundingClientRect();
  d.ghost = document.createElement("div");
  d.ghost.className = "toc-ghost";
  d.ghost.textContent = d.link.textContent;
  d.ghost.style.width = box.width + "px";
  d.ghost.style.fontWeight = getComputedStyle(d.link).fontWeight;
  d.dx = box.left - d.x;
  d.dy = box.top - d.y;
  d.line = document.createElement("div");
  d.line.className = "toc-line";
  document.body.append(d.ghost, d.line);
  d.row.classList.add("toc-source");
  if (d.link.hasPointerCapture(d.id) === false) d.link.setPointerCapture(d.id);
  positionDrag();
}

function positionDrag() {
  const d = drag;
  d.ghost.style.transform = "translate(" + (d.x + d.dx + 12) + "px," + (d.y + d.dy + 10) + "px)";
  const panel = tocPanel.getBoundingClientRect();
  const box = d.list.getBoundingClientRect();
  d.line.hidden = true;
  if (d.x < panel.left || d.x > panel.right || d.y < panel.top || d.y > panel.bottom
      || d.y < box.top - 6 || d.y > box.bottom + 6) return;
  let y = box.top;
  d.before = null;
  for (const row of d.list.children) {
    const rect = row.getBoundingClientRect();
    if (!rect.height) continue;
    if (d.y < rect.top + rect.height / 2) {
      y = rect.top;
      d.before = row;
      break;
    }
    y = rect.bottom;
  }
  d.line.hidden = false;
  Object.assign(d.line.style, { left: box.left + "px", width: box.width + "px", top: (y - 1) + "px" });
}

function scrollDrag() {
  if (!drag?.ghost) return;
  const panel = tocPanel.getBoundingClientRect();
  const { x, y } = drag;
  if (x >= panel.left && x <= panel.right && y >= panel.top && y <= panel.bottom) {
    const delta = Math.min(0, y - panel.top - 36) + Math.max(0, y - panel.bottom + 36);
    if (delta) {
      tocPanel.scrollTop += delta / 4;
      positionDrag();
    }
  }
  drag.frame = requestAnimationFrame(scrollDrag);
}

function endDrag(commit = false) {
  const d = drag;
  if (!d) return;
  drag = null;
  clearTimeout(d.timer);
  if (!d.ghost) return;
  cancelAnimationFrame(d.frame);
  if (commit && !d.line.hidden) {
    d.list.insertBefore(d.row, d.before);
    tocPrefs[d.list.dataset.key].order = Array.from(d.list.children, li => li.dataset.item);
    store.set("inhaltsleiste", tocPrefs);
  }
  d.row.classList.remove("toc-source");
  d.ghost.remove();
  d.line.remove();
  // Das Loslassen darf den Link nicht ?ffnen.
  const block = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  tocEl.addEventListener("click", block, true);
  setTimeout(() => tocEl.removeEventListener("click", block, true), 0);
}

tocEl.addEventListener("pointerdown", event => {
  const link = event.target.closest("a.toc-e");
  if (!link || event.button !== 0 || !event.isPrimary || drag || event.ctrlKey || event.metaKey) return;
  const row = link.closest("li");
  if (row.parentNode.childElementCount < 2) return;
  drag = { link, row, list: row.parentNode, id: event.pointerId, x: event.clientX, y: event.clientY,
    touch: event.pointerType === "touch" };
  if (drag.touch) drag.timer = setTimeout(startDrag, 350);
});
tocEl.addEventListener("touchmove", event => {
  if (drag?.ghost && event.cancelable) event.preventDefault();
}, { passive: false });
tocEl.addEventListener("contextmenu", event => {
  if (drag?.touch) event.preventDefault();
});
window.addEventListener("pointermove", event => {
  if (event.pointerId !== drag?.id) return;
  if (!drag.ghost) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    if (drag.touch) return endDrag();
    startDrag();
  }
  drag.x = event.clientX;
  drag.y = event.clientY;
  positionDrag();
  if (!drag.frame) scrollDrag();
});
window.addEventListener("pointerup", event => {
  if (event.pointerId === drag?.id) endDrag(true);
});
window.addEventListener("pointercancel", () => endDrag());
window.addEventListener("blur", () => endDrag());
window.addEventListener("keydown", event => { if (event.key === "Escape") endDrag(); });

function prepareSection(section, key) {
  const prefs = tocPrefs[key] ??= {};
  const list = section.querySelector("ol");
  list.dataset.key = key;
  const title = section.querySelector(".nptitle");
  const toggle = document.createElement("button");
  toggle.className = "nptitle";
  toggle.textContent = title.textContent || "Kapitel";
  title.replaceWith(toggle);
  function fold(closed) {
    list.hidden = closed;
    toggle.setAttribute("aria-expanded", String(!closed));
  }
  fold(!!prefs.closed);
  toggle.onclick = () => {
    endDrag();
    fold(!list.hidden);
    prefs.closed = list.hidden;
    store.set("inhaltsleiste", tocPrefs);
  };
  const rows = [...list.children];
  const counts = new Map();
  for (const row of rows) {
    const link = row.querySelector("a");
    const n = counts.get(link.hash) || 0;
    counts.set(link.hash, n + 1);
    row.dataset.item = JSON.stringify([link.hash, n]);
    link.draggable = false;
  }
  if (prefs.order) {
    const rank = new Map(prefs.order.map((item, i) => [item, i]));
    const pos = row => rank.get(row.dataset.item) ?? rank.size;
    list.append(...rows.sort((a, b) => pos(a) - pos(b)));
  }
}

function buildToc() {
  const parts = [];
  for (const section of state.book.sections) {
    const items = section.entries.map((pos) => state.book.entries[pos - 1]).filter(Boolean);
    const scenes = items.some((e) => e.kind === "szene");
    parts.push(`<div class="toc-jahr${section.separator ? " trenner" : ""}${scenes ? "" : " ohne-szenen"}">`
      + `<div class="nptitle">${escapeHtml(section.name)}</div><ol>${items.map(tocItem).join("")}</ol></div>`);
  }
  if (state.book.extras?.length) {
    const rank = ({ id }) => id === "1696" ? 0 : id === "1694" ? 1 : id === "2349" ? 3 : 2;
    const extras = [...state.book.extras].sort((a, b) => rank(a) - rank(b));
    parts.push(`<div class="toc-jahr trenner"><div class="nptitle">Arbeitszettel</div><ol>${extras.map(({ id, title }) =>
      `<li><a class="toc-e" href="#zettel/${escapeHtml(id)}" data-extra="${escapeHtml(id)}">${escapeHtml(title || "Zettel " + id)}</a></li>`).join("")}</ol></div>`);
  }
  const material = state.material.filter((m) => m.path !== KARTE_DATEI); // die Karte hat ihren eigenen Knopf
  if (material.length) {
    parts.push(`<div class="toc-jahr trenner"><div class="nptitle">Material</div><ol>${material.map((m) =>
      `<li><a class="toc-e" href="#material/${escapeHtml(m.path)}" data-path="${escapeHtml(m.path)}">${escapeHtml(m.title)}</a></li>`).join("")}</ol></div>`);
  }
  endDrag();
  tocEl.innerHTML = parts.join("");
  const names = new Map();
  for (const [i, section] of [...tocEl.children].entries()) {
    const name = state.book.sections[i]?.name;
    const n = names.get(name) || 0;
    names.set(name, n + 1);
    prepareSection(section, name == null ? section.querySelector(".nptitle").textContent : JSON.stringify([name, n]));
  }
  if (state.view?.mode === "material") markCurrentMaterial(state.view.path);
  else if (state.view) markCurrent(state.view.id);
}

function tocItem(entry) {
  return `<li class="art-${entry.kind}"><a class="toc-e art-${entry.kind}" href="#kapitel/${escapeHtml(entry.id)}" data-id="${escapeHtml(entry.id)}">${escapeHtml(entry.title)}</a><span class="np-extra">${formatNumber(entry.words)}</span></li>`;
}

function scrollWithin(container, element) {
  if (!element.getClientRects().length) return;
  const box = container.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  if (rect.top < box.top || rect.bottom > box.bottom) container.scrollTop += rect.top - box.top - container.clientHeight / 2;
}

function markCurrent(id) {
  $$(".toc-e.aktuell", tocEl).forEach((a) => a.classList.remove("aktuell"));
  const attr = state.view?.mode === "zettel" ? "data-extra" : "data-id";
  const link = id ? tocEl.querySelector(`a.toc-e[${attr}="${CSS.escape(String(id))}"]`) : null;
  if (link) {
    link.classList.add("aktuell");
    if (tocOpen()) scrollWithin(tocPanel, link);
  }
}

function markCurrentMaterial(path) {
  $$(".toc-e.aktuell", tocEl).forEach((a) => a.classList.remove("aktuell"));
  tocEl.querySelector(`a.toc-e[data-path="${CSS.escape(path)}"]`)?.classList.add("aktuell");
}

// In der Gesamtansicht springt ein Klick an den Kapitelanfang – auch auf das schon markierte Kapitel
tocEl.addEventListener("click", (event) => {
  const link = event.target.closest("a.toc-e");
  if (!link) return;
  if (link.dataset.id && state.view?.mode === "gesamt") {
    event.preventDefault();
    go(`gesamt/${link.dataset.id}`);
  } else if (link.dataset.id && state.view?.mode === "karte") {
    event.preventDefault();
    go(`karte/${link.dataset.id}`);
  }
  if (tocSchwebt()) setTocOpen(false); // in schmalen Fenstern liegt es über dem Text
});

// ------------------------------------------------------------------ Navigation

function parseHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#/, ""));
  const [mode, ...rest] = raw.split("/");
  const arg = rest.join("/");
  if ((mode === "kapitel" || mode === "zettel") && arg) return { mode, id: arg };
  if (mode === "gesamt" || mode === "karte") return { mode, id: arg || null };
  if (mode === "material" && arg === KARTE_DATEI) return { mode: "karte", id: null };
  if (mode === "material" && arg) return { mode, path: arg };
  return null;
}

function go(hash) {
  if (location.hash === `#${hash}` || decodeURIComponent(location.hash) === `#${hash}`) route();
  else location.hash = hash;
}

async function route() {
  if (!state.book) return;
  document.activeElement?.closest?.("#doc .ed")?.blur();
  let target = parseHash();
  const saved = store.get("position", null);
  if (!target) {
    const fallback = state.book.entries.find((e) => e.kind === "szene") || state.book.entries[0];
    const id = saved && state.entriesById.has(saved.id) ? saved.id : fallback?.id;
    target = { mode: saved?.mode === "gesamt" ? "gesamt" : "kapitel", id };
    history.replaceState(null, "", `#${target.mode}/${target.id}`);
  }
  const first = !state.view || state.view.mode === "karte"; // auch aus der Karte zurück an die alte Stelle
  versteckeLeiste();
  if (target.mode === "kapitel") {
    showChapter(target.id, { restore: first && saved?.mode === "kapitel" && saved.id === target.id ? saved.scroll : null });
  } else if (target.mode === "gesamt") {
    showWhole(target.id, { offset: first && saved?.mode === "gesamt" && saved.id === target.id ? saved.offset : null });
  } else if (target.mode === "material") {
    await showMaterial(target.path);
  } else if (target.mode === "zettel") {
    await showZettel(target.id);
  } else if (target.mode === "karte") {
    await showKarte(target.id);
  }
}

/** Die Karte zeigen, beim Kapitel `id` aufgeschlagen (sonst dort, wo sie zuletzt stand). */
async function showKarte(id) {
  setView("karte");
  state.view = { mode: "karte", id: id && state.entriesById.has(String(id)) ? String(id) : null };
  doc.innerHTML = "";
  updatePlace(null, "Karte");
  tocSchmalOffen = false;
  applySettings();
  markCurrent(state.view.id);
  await karte.oeffnen(state.view.id);
}

function setView(mode) {
  document.body.classList.toggle("karte-an", mode === "karte");
  $("#btn-karte").setAttribute("aria-pressed", String(mode === "karte"));
  if (mode !== "karte" && karte?.aktiv) {
    karte.schliessen();
    if (searchInput.value) searchInput.value = "";
    state.view = null; // das Inhaltsverzeichnis steht wieder neben dem Text
    applySettings();
  }
  $$("#views button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === mode)));
  $("#vor").disabled = mode !== "kapitel";
  $("#weiter").disabled = mode !== "kapitel";
  if (mode !== "gesamt") {
    state.wholeKey = null;
    state.chapters = [];
  }
  if (mode !== "material") {
    state.materialText = null;
  }
  nummernSicht.disconnect();
  sichtbar.clear();
}

function currentEntryId() {
  if (state.view?.id && state.entriesById.has(String(state.view.id))) return state.view.id;
  const saved = store.get("position", null);
  if (saved && state.entriesById.has(saved.id)) return saved.id;
  return state.book.entries[0]?.id;
}

function updatePlace(entry, title) {
  // auf dem Handy steht nur der Titel da (der Abschnitt davor kostet dort zu viel Platz)
  if (entry) $("#ort").innerHTML = `<span class="ort-abschnitt">${escapeHtml(sectionName(entry))} · </span>${escapeHtml(entry.title)}`;
  else $("#ort").textContent = title || "";
  document.title = `${entry ? entry.title : title || "Reader"} · ${state.title}`;
  hdrHeight();
}

const shownTitle = (entry) => entry.title || "(ohne Titel)";

function navigate(step) {
  const entry = entryById(state.view?.id);
  if (!entry) return;
  const { prev, next } = neighbors(entry);
  const target = step < 0 ? prev : next;
  if (target) go(`kapitel/${target.id}`);
}

// ------------------------------------------------------------------ Kapitel setzen

function desktopNote(entry) {
  const d = entry.desktop;
  if (!d) return "";
  let text;
  if (d.same) text = "Im Zettelkasten-Programm hat dieses Kapitel eine eigene Schreibtisch-Fassung; sie stimmt mit dem Zettel überein.";
  else if (d.older) text = `Im Zettelkasten-Programm zeigt der Schreibtisch eine ältere Fassung (${formatNumber(d.missingWords)} Wörter des Zettels fehlen dort). Hier steht der Zettel.`;
  else text = `Der Schreibtisch im Zettelkasten-Programm zeigt dieses Kapitel mit ${d.extraLineCount === 1 ? "einer zusätzlichen Zeile" : `${d.extraLineCount} zusätzlichen Zeilen`}: ${d.extraLines.slice(0, 3).map((l) => `„${escapeHtml(l)}“`).join(" ")}`;
  return `<div class="pc"><b>Schreibtisch</b>${text}</div>`;
}

// Zwei schräg versetzte Quadrate, das vordere verdeckt das hintere
const COPY_ICON = '<svg class="symbol" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">'
  + '<rect x="1.5" y="1.5" width="9" height="9" rx="1.6"/><rect x="5.5" y="5.5" width="9" height="9" rx="1.6"/></svg>';

// Über einem Feld steht nur dann etwas, wenn es ein Problem gibt (Konflikt, nicht gespeichert,
// Programm offen). Wie es um das Hochladen steht, zeigt der Knopf oben rechts.
function toolbarHtml(feld) {
  return `<div class="blk-tools"><span class="tag">${FELD_NAMEN[feld]}<span class="zustand"></span></span>`
    + `<button type="button" class="tb" data-act="durchsetzen" hidden>Meine Fassung speichern</button>`
    + `<button type="button" class="tb" data-act="verwerfen" hidden>Meine Fassung verwerfen</button></div>`;
}

function titleHtml(entry, tag) {
  const titel = sitzungText(entry, "title") ?? entry.title;
  return `<div class="titelzeile"><div class="blk titel" data-feld="title">`
    + `${toolbarHtml("title")}<${tag} class="text ed" contenteditable="true" spellcheck="true" data-leer="${LEER_HINWEIS.title}">${escapeHtml(titel)}</${tag}></div>`
    + `<button type="button" class="kopieren" data-act="kopieren" title="Überschrift und Text kopieren (ohne Vermerke)" aria-label="Überschrift und Text kopieren">${COPY_ICON}</button></div>`;
}

/** Inhalt eines Feldes für den Browser (Text formatiert, Vermerke als reiner Text). */
function feldInnen(entry, feld, startIndex = 0) {
  const text = sitzungText(entry, feld) ?? fieldText(entry, feld);
  const misc = feld === "misc";
  const { html, hits } = feldHtml(text, { term: state.term, startIndex, markClass: misc ? "treffer-v" : "treffer", formate: feld === "content" });
  // Endet der Text mit einem Zeilenumbruch, braucht die letzte (leere) Zeile einen Platzhalter
  return { html: html + (text.endsWith("\n") ? '<br data-ende="">' : ""), hits };
}

/** Ein ganzes Feld als ein durchgehender, beschreibbarer Text. */
function feldBlockHtml(entry, feld) {
  const { html, hits } = feldInnen(entry, feld, feld === "content" ? hitCounter : 0);
  if (feld === "content") hitCounter += hits;
  return `<div class="blk feld" data-feld="${feld}">${toolbarHtml(feld)}`
    + (feld === "content" ? '<div class="nummern" aria-hidden="true"></div>' : "")
    + `<div class="text ed" contenteditable="true" spellcheck="true" data-leer="${LEER_HINWEIS[feld]}">${html}</div></div>`;
}

function vermerkeSumme(entry) {
  return entry.miscWords ? "Sonstige Vermerke" : "Sonstige Vermerke (keine)";
}

/** Die Zeile über dem Titel: Abschnitt, Art, Länge, Zettel, Datum. */
function kapitelOrt(entry) {
  return [
    entry.pos ? sectionName(entry) : "nicht in der Anordnung",
    KIND_LABELS[entry.kind],
    `${formatNumber(entry.words)} Wörter`,
    entry.words >= 300 ? `ca. ${readingMinutes(entry.words)} Min.` : null,
    `Zettel ${entry.id}`,
    entry.edited ? `geändert ${formatDate(entry.edited, false)}` : null,
  ].filter(Boolean).join(" · ");
}

function headingHtml(entry, level) {
  const meta = kapitelOrt(entry);
  const tag = level === 1 ? "h2" : "h3";
  // Aufgeklappt bleibt aufgeklappt, auch wenn das Kapitel neu gesetzt wird
  const open = state.openMisc.has(entry.id);
  const known = open && entry.misc !== undefined;
  const vermerke = `<details class="vermerke${entry.miscWords ? "" : " leer"}" data-id="${escapeHtml(entry.id)}"${open ? " open" : ""}${known ? ' data-geladen="1"' : ""}>`
    + `<summary>${vermerkeSumme(entry)}</summary><div class="vermerke-text">${known ? feldBlockHtml(entry, "misc") : '<p class="hint">Wird geladen …</p>'}</div></details>`;
  return `<section class="blk kind-heading lvl-${level}"><span class="kap-ort">${escapeHtml(meta)}</span>${titleHtml(entry, tag)}${vermerke}${desktopNote(entry)}</section>`;
}

function chapterHtml(entry, level) {
  return headingHtml(entry, level) + feldBlockHtml(entry, "content");
}

function navHtml(entry) {
  const { prev, next } = neighbors(entry);
  const link = (target, cls, label) => `<a class="${cls}" href="#kapitel/${escapeHtml(target.id)}"><small>${label}</small><span>${escapeHtml(target.title)}</span></a>`;
  return `<nav class="kap-nav" aria-label="Blättern">${prev ? link(prev, "zurueck", "← Zurück") : ""}${next ? link(next, "weiter", "Weiter →") : ""}</nav>`;
}

function showChapter(id, { restore = null, toHit = true } = {}) {
  const entry = entryById(id);
  if (!entry || !entry.pos) {
    showMissing(`Das Kapitel (Zettel ${id}) steht nicht in der Anordnung.`);
    return;
  }
  setView("kapitel");
  state.view = { mode: "kapitel", id: entry.id };
  hitCounter = 0;
  doc.innerHTML = `<div class="kapitel" data-zettel="${escapeHtml(entry.id)}">${chapterHtml(entry, 1)}</div>${navHtml(entry)}`;
  bindeSitzungen();
  loadOpenMisc();
  markCurrent(entry.id);
  updatePlace(entry);
  if (toHit && state.term && hitCounter) scrollToHit(state.hitIndex);
  else window.scrollTo(0, restore ?? 0);
  nummernAlle();
  savePosition();
}

function showMissing(message) {
  setView("other");
  state.view = { mode: "other" };
  markCurrent(null);
  updatePlace(null, "Nicht mehr vorhanden");
  const first = state.book.entries[0];
  doc.innerHTML = `<p class="leer">${escapeHtml(message)}${first ? ` <a href="#kapitel/${escapeHtml(first.id)}">Zum Anfang</a>` : ""}</p>`;
}

function scrollToHit(n) {
  const marks = $$("mark.treffer", doc);
  if (!marks.length) return;
  // Ein Treffer kann aus mehreren Stücken bestehen (etwa halb fett): alle tragen dieselbe Nummer
  const mark = doc.querySelector(`mark.treffer[data-n="${Number(n)}"]`) || marks[marks.length - 1];
  marks.forEach((m) => m.classList.remove("aktiv"));
  $$(`mark.treffer[data-n="${mark.dataset.n}"]`, doc).forEach((m) => m.classList.add("aktiv"));
  mark.scrollIntoView({ block: "center" });
}

// Sonstige Vermerke (misc) erst beim Aufklappen laden – danach beschreibbar wie der Text
async function loadMisc(details) {
  if (!details.open || details.dataset.geladen) return;
  details.dataset.geladen = "1";
  const box = $(".vermerke-text", details);
  try {
    const z = await quelle.zettel(details.dataset.id);
    const entry = containerEntry(details);
    if (!entry || !details.isConnected) return;
    entry.misc = z.misc;
    entry.miscWords = z.miscWords;
    box.innerHTML = feldBlockHtml(entry, "misc");
    bindeSitzungen(box);
  } catch (err) {
    box.innerHTML = `<p class="hint">${escapeHtml(err.message)}</p>`;
    delete details.dataset.geladen;
  }
}

function loadOpenMisc() {
  for (const details of $$("details.vermerke[open]:not([data-geladen])", doc)) loadMisc(details);
}

doc.addEventListener("toggle", (event) => {
  const details = event.target;
  if (!details.matches?.("details.vermerke")) return;
  if (details.open) state.openMisc.add(details.dataset.id);
  else state.openMisc.delete(details.dataset.id);
  loadMisc(details);
}, true);

// ------------------------------------------------------------------ Gesamtansicht

function estimateHeight(entry) {
  const blank = (entry.text.match(/\n(?=[ \t]*\n)/g) || []).length;
  return Math.round(entry.words * 2.1 + blank * 28 + 170);
}

function showWhole(id, { offset = null } = {}) {
  const key = gesamtSchluessel();
  if (state.wholeKey === key && state.chapters.length) {
    scrollToChapter(id, true);
    return;
  }
  setView("gesamt");
  hitCounter = 0;
  const entries = visibleEntries();
  const parts = [];
  let lastSection = -1;
  for (const entry of entries) {
    if (entry.section !== lastSection) {
      const section = state.book.sections[entry.section];
      parts.push(`<h2 class="jahr-titel${section?.separator ? " trenner" : ""}">${escapeHtml(section?.name ?? "")}</h2>`);
      lastSection = entry.section;
    }
    // Nur in der Gesamtansicht: Kapitel außerhalb des Bildes werden nicht gesetzt (schnelles Scrollen)
    parts.push(`<div class="kapitel" data-zettel="${escapeHtml(entry.id)}" style="content-visibility:auto;contain-intrinsic-size:auto ${estimateHeight(entry)}px">${chapterHtml(entry, 2)}</div>`);
  }
  doc.innerHTML = parts.join("");
  bindeSitzungen();
  loadOpenMisc();
  state.chapters = $$(".kapitel", doc);
  state.wholeKey = key;
  const target = entryById(id) && isVisible(entryById(id)) ? id : entries[0]?.id;
  state.view = { mode: "gesamt", id: target };
  state.currentWhole = null;
  const container = state.chapters.find((c) => c.dataset.zettel === String(target));
  if (container && offset) {
    // gemerkte Lesestelle: so weit im Kapitel, wie zuletzt gelesen
    const goal = () => readingLine() - offset;
    window.scrollBy(0, container.getBoundingClientRect().top - goal());
    settleOn(container, goal);
  } else {
    scrollToChapter(target, false);
  }
  trackWhole();
  nummernAlle();
}

const chapterGoal = () => readingTop() + 12; // Kapitelanfang knapp unter der Kopfleiste

function scrollToChapter(id, smooth) {
  const container = state.chapters.find((c) => c.dataset.zettel === String(id));
  if (!container) return;
  const top = container.getBoundingClientRect().top + window.scrollY - chapterGoal();
  const far = Math.abs(container.getBoundingClientRect().top) > window.innerHeight * 3;
  if (smooth && !far) {
    stopSettling();
    const run = settleRun;
    window.scrollTo({ top, behavior: "smooth" });
    afterSmoothScroll(() => { if (run === settleRun) settleOn(container, chapterGoal); }); // nicht, wenn inzwischen selbst gescrollt
  } else {
    window.scrollTo({ top, behavior: "auto" });
    trackWhole();
    settleOn(container, chapterGoal);
  }
}

// In der Gesamtansicht haben Kapitel außerhalb des Bildes nur eine geschätzte Höhe. Nach einem
// Sprung setzt der Browser die Nachbarn des Ziels wirklich – ist eins davon länger oder kürzer
// als geschätzt, verrutscht das Ziel. Darum wird die Stelle danach nachgeführt, bis sie steht.
// Scrollt man selbst, hört das sofort auf.
let settleRun = 0;
function stopSettling() {
  settleRun += 1;
}

function settleOn(container, goal) {
  const run = ++settleRun;
  let quiet = 0;
  let frames = 0;
  const step = () => {
    if (run !== settleRun || !container.isConnected || state.view?.mode !== "gesamt") return;
    const delta = Math.round(container.getBoundingClientRect().top - goal());
    if (Math.abs(delta) > 1) {
      window.scrollBy(0, delta);
      quiet = 0;
    } else {
      quiet += 1;
    }
    frames += 1;
    if (quiet < 4 && frames < 60) requestAnimationFrame(step);
    else trackWhole();
  };
  requestAnimationFrame(step);
}

function afterSmoothScroll(fn) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.removeEventListener("scrollend", finish);
    fn();
  };
  window.addEventListener("scrollend", finish);
  setTimeout(finish, 1500); // Browser ohne „scrollend“
}

for (const type of ["wheel", "touchstart", "mousedown"]) window.addEventListener(type, stopSettling, { passive: true });
window.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) stopSettling();
});

function readingTop() {
  return $("header.bar").getBoundingClientRect().bottom;
}

function readingLine() {
  const top = readingTop();
  return top + Math.min((window.innerHeight - top) * 0.3, 240);
}

function trackWhole() {
  const chapters = state.chapters;
  if (!chapters.length) return;
  const line = readingLine();
  let lo = 0;
  let hi = chapters.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (chapters[mid].getBoundingClientRect().top <= line) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const id = chapters[found].dataset.zettel;
  if (id === state.currentWhole) return;
  state.currentWhole = id;
  state.view = { mode: "gesamt", id };
  markCurrent(id); // das Inhaltsverzeichnis links zeigt, wo man gerade liest
  updatePlace(entryById(id));
  history.replaceState(null, "", `#gesamt/${id}`);
}

// ------------------------------------------------------------------ Lesestand merken

function capturePosition() {
  const v = state.view;
  if (!v) return null;
  if (v.mode === "kapitel") return { mode: "kapitel", id: v.id, scroll: Math.round(window.scrollY) };
  if (v.mode === "gesamt") {
    const container = state.chapters.find((c) => c.dataset.zettel === v.id);
    const offset = container ? Math.round(readingLine() - container.getBoundingClientRect().top) : 0;
    return { mode: "gesamt", id: v.id, offset: Math.max(0, offset) };
  }
  return null;
}

function savePosition() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const position = capturePosition();
    if (position) store.set("position", position);
  }, 400);
}

window.addEventListener("scroll", () => {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => {
    scrollQueued = false;
    if (state.view?.mode === "gesamt") trackWhole();
    savePosition();
  });
}, { passive: true });

// ------------------------------------------------------------------ Absatznummern (nur am Rand)
// Der Text steht durchgehend da; die Nummern werden daneben gesetzt, wo ein Absatz beginnt
// (ein Absatz ist eine Folge nicht leerer Zeilen – wie beim Schreibwerkzeug und für den Agenten).

const sichtbar = new Set();
const nummernSicht = new IntersectionObserver((items) => {
  for (const item of items) {
    if (item.isIntersecting) {
      sichtbar.add(item.target);
      if (!item.target.dataset.nummern) nummernSetzen(item.target);
    } else {
      sichtbar.delete(item.target);
    }
  }
}, { rootMargin: "800px 0px" });

function textStellen(ed) {
  const stellen = []; // [Textknoten, Beginn im Klartext]
  let plain = "";
  const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 3) {
      stellen.push([node, plain.length]);
      plain += node.nodeValue;
    } else if (node.tagName === "BR" && !node.hasAttribute("data-ende")) {
      plain += "\n";
    }
  }
  return { stellen, plain };
}

function knotenBei(stellen, offset) {
  let lo = 0;
  let hi = stellen.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (stellen[mid][1] <= offset) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  // Ein Knoten, der genau hier endet, gehört nicht dazu (dann der nächste mit Text)
  while (found >= 0 && found < stellen.length - 1 && offset >= stellen[found][1] + stellen[found][0].length) found += 1;
  return found >= 0 ? stellen[found] : null;
}

function nummernSetzen(block) {
  const gutter = $(".nummern", block);
  const ed = $(".ed", block);
  if (!gutter || !ed) return;
  if (!settings.nummern || window.innerWidth <= 760) {
    gutter.textContent = "";
    delete block.dataset.nummern;
    return;
  }
  block.dataset.nummern = "1";
  if (istMaterial(ed)) {
    const oben = block.getBoundingClientRect().top;
    const abschnitte = $$('h1,h2,h3,h4,h5,h6,p,li,pre,tr', ed)
      .filter((el) => !el.matches('li:has(p),li:has(li)') && !el.closest('[hidden]'));
    gutter.innerHTML = abschnitte.map((el, i) => `<span style="top:${Math.round(el.getBoundingClientRect().top - oben)}px">${i + 1}</span>`).join('');
    return;
  }
  const { stellen, plain } = textStellen(ed);
  const oben = block.getBoundingClientRect().top;
  const range = document.createRange();
  const teile = [];
  paragraphSpans(plain).forEach((span, i) => {
    const found = knotenBei(stellen, span.start);
    if (!found) return;
    const [node, beginn] = found;
    const at = Math.max(0, Math.min(span.start - beginn, node.length - 1));
    range.setStart(node, at);
    range.setEnd(node, Math.min(at + 1, node.length));
    const rect = range.getClientRects()[0] || range.getBoundingClientRect();
    teile.push(`<span style="top:${Math.round(rect.top - oben)}px">${i + 1}</span>`);
  });
  gutter.innerHTML = teile.join("");
}

function nummernAlle() {
  const bloecke = $$('.blk.feld[data-feld="content"]', doc);
  if (!settings.nummern) {
    for (const block of bloecke) nummernSetzen(block);
    return;
  }
  if (state.view?.mode === "gesamt") {
    for (const block of bloecke) nummernSicht.observe(block);
  } else {
    for (const block of bloecke) nummernSetzen(block);
  }
}

function nummernSichtbare() {
  if (!settings.nummern) return;
  if (state.view?.mode === "gesamt") for (const block of sichtbar) nummernSetzen(block);
  else for (const block of $$('.blk.feld[data-feld="content"]', doc)) nummernSetzen(block);
}

const nummernTimer = new WeakMap();
function nummernBald(block) {
  if (!settings.nummern || !block) return;
  clearTimeout(nummernTimer.get(block));
  nummernTimer.set(block, setTimeout(() => nummernSetzen(block), 350));
}

// ------------------------------------------------------------------ Bearbeiten

const feldVonEd = (ed) => ed.closest(".blk")?.dataset.feld || "content";
const istMaterial = (ed) => ed?.classList.contains("md-editor");

/** Was im Feld steht: Text mit Formatcodes (Text), sonst reiner Text; ein Titel als eine Zeile. */
function edText(ed) {
  if (istMaterial(ed)) return markdownLesen(ed);
  const feld = feldVonEd(ed);
  const text = domLesen(ed, { formate: feld === "content" });
  return feld === "title" ? titelZeile(text) : text;
}

function containerEntry(element) {
  return entryById(element.closest("[data-zettel]")?.dataset.zettel);
}

/** Endet der Text mit einer leeren Zeile, braucht sie einen Platzhalter, sonst ist sie unsichtbar. */
function ensureEnde(ed) {
  if (istMaterial(ed)) return; // Markdown enthält echte Überschriften, Absätze, Listen und Tabellen
  // Ein Platzhalter mitten im Text (dahinter wurde weitergeschrieben) ist eine echte Zeile
  for (const br of $$("br[data-ende]", ed)) {
    if (br !== ed.lastChild) br.replaceWith(document.createTextNode("\n"));
  }
  const last = ed.lastChild;
  const hat = last?.nodeType === 1 && last.tagName === "BR" && last.hasAttribute("data-ende");
  const endetLeer = domLesen(ed, { formate: false }).endsWith("\n");
  if (endetLeer && !hat) {
    const br = document.createElement("br");
    br.setAttribute("data-ende", "");
    ed.append(br);
  } else if (!endetLeer && hat) {
    last.remove();
  }
}

function insertText(text) {
  if (!document.execCommand("insertText", false, text)) {
    const selection = window.getSelection();
    if (!selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

/** Zustand eines Feldes: sichtbar nur, wenn etwas nicht stimmt (sonst zeigt der Knopf oben, wie es steht). */
function setBlockState(block, status, detail = "") {
  if (!block) return;
  block.dataset.zustand = status || "";
  block.classList.toggle("wartet", status === "wartet");
  block.classList.toggle("konflikt", status === "konflikt" || status === "fehler" || status === "nichtGespeichert");
  const label = {
    wartet: " · wartet, bis das Zettelkasten-Programm geschlossen ist",
    nichtGespeichert: ` · NOCH NICHT GESPEICHERT – ${quelle?.texte?.nichtErreichbar || "keine Verbindung"}; dein Text bleibt hier und wird von selbst gespeichert`,
    konflikt: ` · NICHT GESPEICHERT, Konflikt: ${detail} Dein Text bleibt hier.`,
    fehler: ` · nicht gespeichert: ${detail}`,
  }[status] || "";
  const zustandEl = $(":scope > .blk-tools .zustand", block);
  if (zustandEl) zustandEl.textContent = label;
  const durchsetzen = $(':scope > .blk-tools [data-act="durchsetzen"]', block);
  if (durchsetzen) durchsetzen.hidden = status !== "konflikt";
  const verwerfen = $(':scope > .blk-tools [data-act="verwerfen"]', block);
  if (verwerfen) verwerfen.hidden = status !== "konflikt";
}

const chapterContainer = (id) => doc.querySelector(`.kapitel[data-zettel="${CSS.escape(String(id))}"]`);

function updateEntryText(entry, text) {
  if (entry.text === text) return;
  entry.text = text;
  entry.words = countWords(text);
  state.wholeKey = null;
}

function updateMisc(entry, text) {
  if (entry.misc === text) return;
  entry.misc = text;
  entry.miscWords = countWords(text);
  state.wholeKey = null;
  const details = chapterContainer(entry.id)?.querySelector("details.vermerke");
  if (details) {
    details.classList.toggle("leer", !entry.miscWords);
    $("summary", details).textContent = vermerkeSumme(entry);
  }
}

/** Neuer Titel: Inhaltsverzeichnis und Kopfzeile ziehen mit (die Art – Szene usw. – hängt am Titel). */
function updateTitle(entry, text) {
  if (entry.title === text) return;
  const kind = kindOf(text);
  const same = state.book ? state.book.entries.filter((e) => e.id === entry.id) : [];
  for (const e of new Set([entry, ...same])) {
    e.title = text;
    e.kind = kind;
  }
  state.wholeKey = null;
  const extras = state.book?.extras;
  if (extras) {
    const index = extras.findIndex((z) => z.id === entry.id);
    if (["1696", "1694", "2349"].includes(entry.id) || /^\s*\(depot\)/i.test(text)) {
      if (index >= 0) extras[index].title = text;
      else extras.push({ id: entry.id, title: text });
    } else if (index >= 0) extras.splice(index, 1);
  }
  if (state.book) buildToc();
  if (String(state.view?.id) === entry.id) updatePlace(entry.pos ? entry : null, shownTitle(entry));
}

function updateField(entry, feld, text) {
  if (feld === "title") updateTitle(entry, text);
  else if (feld === "misc") updateMisc(entry, text);
  else updateEntryText(entry, text);
}

/** Die Änderung einer Eingabe: beim Titel der ganze Titel, sonst die geänderten Zeilen. */
function aenderungVon(session, jetzt) {
  if (session.feld === "title") return jetzt === session.raw ? null : { start: 0, vorher: session.raw, nachher: jetzt };
  return zeilenAenderung(session.raw, session.basis, jetzt);
}

const gleicheAenderung = (a, b) => Boolean(a && b) && a.start === b.start && a.vorher === b.vorher && a.nachher === b.nachher;

// ------------------------------------------------------------------ Sitzungen: Getipptes geht nicht verloren
// Eine Sitzung gehört zu einem Feld (Text, Vermerke oder Titel eines Zettels) – vom ersten
// Hineinklicken, bis der Text nachweislich gespeichert ist. Solange sie besteht:
// - zeigt das Feld IHREN Text, auch wenn das Kapitel neu gesetzt wird (Neuladen, Blättern, Suche);
// - liegt eine Rettungskopie im Browser (localStorage), die auch Neuladen und Absturz übersteht
//   und beim nächsten Öffnen wieder ins Feld kommt und gespeichert wird;
// - wird, wenn das Speichern scheitert (Dienst nicht erreichbar), von selbst erneut gesendet.
// Nur ein Konflikt (dieselbe Stelle wurde anderswo geändert) braucht deine Entscheidung.

const sitzungen = new Map(); // `${zettel}\0${feld}` -> Sitzung

// Welchen Stand des Zettels ein Feld gerade zeigt. Jede Änderung wird von diesem Stand aus berechnet, nie
// vom zuletzt geladenen: Kommt ein neuer Stand an, während das Feld ihn noch nicht zeigen kann (etwa weil
// gerade getippt wird), sähe es sonst aus, als hättest du alles Neue zurückgenommen – und genau das würde
// gespeichert (so überschrieb das Handy am 3.12.2026 ein Kapitel mit einem alten Stand).
const angezeigt = new WeakMap(); // Feld -> Text des Zettels, wie er darin steht
const zeigtStand = (ed, text) => angezeigt.set(ed, String(text ?? ""));

let rettungWarnung = false;
const rettungskopien = new Kopien("roman.rettung");
const rettungVergeblich = new Set(); // Kopien, die sich gerade nicht einspielen lassen: erst beim nächsten Öffnen wieder
const rettung = {
  merken(eintrag) {
    if (!rettungskopien.merken(eintrag.key, eintrag) && !rettungWarnung) {
      rettungWarnung = true;
      toast("Der Browser lässt keine Rettungskopie mehr zu", "Bitte bald speichern oder etwas Text kopieren.", 10000);
    }
  },
  loeschen: (key) => rettungskopien.loeschen(key),
};

function sitzungMerken(s) {
  if (s.ed?.isConnected) s.jetzt = edText(s.ed);
  rettung.merken({ key: s.key, art: "feld", zettel: s.zettel, feld: s.feld, sitzung: s.id, raw: s.raw, basis: s.basis,
    jetzt: s.jetzt, titel: s.titel, zeit: new Date().toISOString() });
}

/** Text, den das Feld gerade zeigen soll: der einer laufenden Sitzung, sonst der gespeicherte. */
function sitzungText(entry, feld) {
  const s = sitzungen.get(fkey(entry.id, feld));
  return s ? s.jetzt : null;
}

const kanonischeBasis = (feld, text) => (feld === "content" ? zusammensetzen(zerlege(text)) : text);

function startSitzung(ed, { ausDemZettel = false } = {}) {
  const block = ed.closest(".blk");
  const entry = containerEntry(ed);
  if (!entry || !block) return null;
  const feld = block.dataset.feld || "content";
  const key = fkey(entry.id, feld);
  const vorhanden = sitzungen.get(key);
  if (vorhanden) {
    ed._sitzung = vorhanden;
    vorhanden.ed = ed;
    return vorhanden;
  }
  const raw = angezeigt.get(ed) ?? fieldText(entry, feld);
  // basis: derselbe Stand, wie der Browser ihn zurückliest (sonst – wenn schon getippt wurde – die kanonische Fassung des Zettels)
  const basis = feld === "title" ? raw : ausDemZettel ? kanonischeBasis(feld, raw) : edText(ed);
  const s = { key, id: uid(), zettel: entry.id, feld, raw, basis, ursprung: raw, jetzt: feld === "title" ? raw : basis,
    titel: entry.title, sent: false, letzte: null, gesendet: null, aktiv: true, ed, zustand: null, meldung: "", versuche: 0 };
  sitzungen.set(key, s);
  ed._sitzung = s;
  return s;
}

/** Nach dem Setzen eines Kapitels: merken, welchen Stand die Felder zeigen, und laufende Sitzungen wieder binden. */
function bindeSitzungen(root = doc) {
  for (const ed of $$(".blk[data-feld] > .ed", root)) {
    const entry = containerEntry(ed);
    if (!entry) continue;
    const feld = ed.closest(".blk").dataset.feld;
    const s = sitzungen.get(fkey(entry.id, feld));
    zeigtStand(ed, s ? s.raw : fieldText(entry, feld));
    if (!s) continue;
    ed._sitzung = s;
    s.ed = ed;
    setBlockState(ed.closest(".blk"), s.zustand, s.meldung);
  }
}

function zustand(s, status, detail = "") {
  s.zustand = status;
  s.meldung = detail;
  if (s.ed?.isConnected) setBlockState(s.ed.closest(".blk"), status, detail);
  zeigeStatus();
}

function handleSaveResult(entry, block, session, result, fertig) {
  if (result.stand || result.version) state.version = result.stand || result.version;
  if (result.bearbeitung) updateEditStatus(result.bearbeitung);
  if (result.git) updateGit(result.git); // unterwegs: „Auf GitHub ✓“, sobald die Änderung oben ist
  if (entry && typeof result.text === "string") updateField(entry, session.feld, result.text);
  // Ein fertiger Titel steht so da, wie er gespeichert ist (eine Zeile, ohne Leerraum am Rand)
  const ed = block?.isConnected ? $(":scope > .ed", block) : null;
  if (entry && session.feld === "title" && fertig && !session.aktiv && ed && document.activeElement !== ed && ed.textContent !== entry.title) {
    ed.textContent = entry.title;
    session.jetzt = entry.title;
    zeigtStand(ed, entry.title);
  }
  const outcome = result.einspielen?.status;
  let status = null;
  let detail = "";
  if (outcome === "wartet") status = "wartet";
  else if (outcome === "lokal") status = "lokal";
  else if (outcome === "fehler") {
    status = "fehler";
    detail = result.einspielen.meldung || "";
    toast("Eingespielt werden konnte nicht", detail, 10000);
  } else if (outcome === "konflikt") {
    status = "fehler";
    detail = "siehe Hinweis oben";
  } else if (outcome === "gespeichert") status = "gespeichert";
  else if (result.status === "offen") status = "offen";
  session.ergebnisZustand = status;
  session.ergebnisMeldung = detail;
  zustand(session, status, detail);
}

/** Der Wortlaut, den der Speicher nach dieser Änderung hat – sofern anderswo nichts dazukam. */
function erwarteterText(s, change) {
  try {
    return applyChange(s.raw, { ...change, feld: s.feld });
  } catch {
    return null;
  }
}

function senden(session, change, fertig) {
  return quelle.aendern({ zettel: session.zettel, feld: session.feld, start: change.start, vorher: change.vorher,
    nachher: change.nachher, sitzung: session.id, fertig });
}

/** Dieselbe Eingabe läuft weiter, aber was bisher gesendet wurde, ist schon eingespielt: von dort aus rechnen. */
function neuAnsetzen(s, serverText, gesendet) {
  s.raw = serverText;
  s.basis = gesendet ?? kanonischeBasis(s.feld, serverText);
  s.id = uid();
  s.letzte = null;
  s.sent = false;
  if (s.ed) zeigtStand(s.ed, s.raw);
}

/** Gespeichert und fertig: Sitzung und Rettungskopie weg, das Feld zeigt den gespeicherten Stand. */
function abschliessen(s) {
  s.erledigt = true;
  clearTimeout(s.timer);
  clearTimeout(s.eingabeTimer);
  sitzungen.delete(s.key);
  rettung.loeschen(s.key);
  const ed = s.ed;
  if (ed && ed._sitzung === s) delete ed._sitzung;
  if (ed) setTimeout(() => nachEingabe(ed), 0);
  pruefeUpdate();
}

function planeWiederholung(s) {
  clearTimeout(s.timer);
  const pause = Math.min(30000, 1500 * 2 ** Math.min(Math.max(s.versuche - 1, 0), 5));
  s.timer = setTimeout(() => save(s, !s.aktiv), pause);
}

/** Wieder Verbindung: alles, was noch nicht gespeichert ist, gleich noch einmal senden. */
function wiederholeAlle() {
  for (const s of sitzungen.values()) {
    if (s.zustand === "nichtGespeichert") {
      clearTimeout(s.timer);
      save(s, !s.aktiv);
    }
  }
}

function save(s, fertig) {
  if (!s || s.erledigt) return Promise.resolve();
  const run = async () => {
    if (s.erledigt) return;
    const ed = s.ed?.isConnected ? s.ed : null;
    const block = ed?.closest(".blk") || null;
    if (ed) s.jetzt = edText(ed);
    let jetzt = s.jetzt;
    if (s.feld === "title" && !jetzt) {
      if (!fertig) return; // ein leerer Titel wird nicht gespeichert
      jetzt = s.letzte ? s.letzte.nachher : s.raw; // zurück zum zuletzt gespeicherten Titel
      s.jetzt = jetzt;
      if (ed) ed.textContent = jetzt;
      if (jetzt) toast("Ein Titel darf nicht leer sein", "Der bisherige Titel bleibt stehen.", 5000);
    }
    let change = aenderungVon(s, jetzt);
    if (!change) {
      if (!s.sent) {
        if (fertig && !s.aktiv) abschliessen(s); // nichts geändert
        else zustand(s, null);
        return;
      }
      change = { ...s.letzte, nachher: s.letzte.vorher }; // wieder wie am Anfang: zurücknehmen
    }
    if (!fertig && s.zustand !== "nichtGespeichert" && gleicheAenderung(change, s.letzte)) {
      // wieder genau das, was zuletzt gesendet wurde: das ist gespeichert
      if (s.zustand === "ungespeichert") zustand(s, s.ergebnisZustand ?? null, s.ergebnisMeldung ?? "");
      return;
    }
    s.sent = true;
    zustand(s, "speichert");
    sitzungMerken(s);
    state.saving += 1;
    try {
      let result = await senden(s, change, fertig);
      if (result.status === "neu-ansetzen") {
        // Was bisher gesendet wurde, ist schon eingespielt. Weiter geht es von dem Stand aus, den das
        // Feld zeigt – was inzwischen anderswo dazukam, setzt der Speicher an seiner Stelle ein (sonst
        // würde es hier überschrieben). Das Feld zeigt es, sobald hier nicht mehr getippt wird.
        const eigenerStand = s.letzte ? erwarteterText(s, s.letzte) : null;
        if (eigenerStand !== null && typeof result.text === "string" && eigenerStand !== result.text) state.felderOffen.add(s.key);
        neuAnsetzen(s, eigenerStand ?? result.text, s.gesendet);
        change = aenderungVon(s, jetzt);
        if (!change) {
          handleSaveResult(entryById(s.zettel), block, s, { ...result, status: "unveraendert" }, fertig);
          if (fertig && !s.aktiv) abschliessen(s);
          return;
        }
        s.sent = true;
        result = await senden(s, change, fertig);
      }
      s.versuche = 0;
      clearTimeout(s.timer);
      if (result.status === "konflikt" || result.status === "fehler") {
        // Nichts wird verworfen: der Text bleibt im Feld und in der Rettungskopie, bis du entscheidest
        s.konfliktText = typeof result.text === "string" ? result.text : null;
        zustand(s, "konflikt", result.meldung || "");
        toast("Nicht gespeichert: Konflikt", "Diese Stelle wurde inzwischen anderswo geändert. Dein Text bleibt im Feld – „Meine Fassung speichern“ oder „Bearbeitung verwerfen“.", 15000);
        return;
      }
      // Kam inzwischen anderswo etwas in dieses Feld, zeigt es das, sobald hier nicht mehr getippt wird
      const erwartet = erwarteterText(s, change);
      if (erwartet !== null && typeof result.text === "string" && result.text !== erwartet) state.felderOffen.add(s.key);
      s.letzte = change;
      s.gesendet = jetzt;
      handleSaveResult(entryById(s.zettel), block, s, result, fertig);
      if (fertig) {
        const weiter = s.aktiv || (s.ed?.isConnected && edText(s.ed) !== jetzt);
        // während des Speicherns weitergeschrieben: vom eigenen Stand aus weiter (wie bei neu-ansetzen)
        if (weiter) neuAnsetzen(s, erwartet ?? (typeof result.text === "string" ? result.text : jetzt), jetzt);
        else {
          // Das Feld zeigt jetzt den eigenen, gespeicherten Stand – was anderswo dazukam, setzt nachholen() gleich ein
          if (s.ed && s.feld !== "title") zeigtStand(s.ed, erwartet ?? s.raw);
          abschliessen(s);
        }
      }
    } catch (err) {
      // Der Dienst (bzw. das Gerät) war nicht erreichbar: Text bleibt, Rettungskopie bleibt, später noch einmal
      s.versuche += 1;
      zustand(s, "nichtGespeichert", err.message);
      sitzungMerken(s);
      if (s.versuche === 1) {
        toast("Noch nicht gespeichert", `${quelle?.texte?.nichtErreichbar || "Keine Verbindung"}. Dein Text bleibt im Feld und wird von selbst gespeichert, sobald es wieder geht.`, 12000);
      }
      planeWiederholung(s);
    } finally {
      state.saving -= 1;
      if (state.felderOffen.size || state.strukturOffen) planeNachholen();
    }
  };
  s.chain = (s.chain || Promise.resolve()).then(run, run);
  return s.chain;
}

/** Konflikt: deine Fassung trotzdem speichern (ersetzt, was anderswo an denselben Zeilen geändert wurde). */
function durchsetzen(s) {
  if (!window.confirm("Deine Fassung speichern? Was anderswo an denselben Zeilen geändert wurde, wird dabei ersetzt.")) return;
  const entry = entryById(s.zettel);
  const server = s.konfliktText ?? (entry ? fieldText(entry, s.feld) : null);
  if (server === null) return;
  neuAnsetzen(s, server, kanonischeBasis(s.feld, server));
  zustand(s, null);
  save(s, !s.aktiv);
}

/** Nicht gespeicherten Text eines Feldes bewusst verwerfen. */
function verwirfSitzung(s) {
  if (!window.confirm("Deinen nicht gespeicherten Text in diesem Feld verwerfen? Er lässt sich danach nicht wiederherstellen.")) return false;
  const ed = s.ed;
  abschliessen(s);
  if (ed?.isConnected) {
    delete ed._sitzung;
    setTimeout(() => feldNeuSetzen(ed), 0);
  }
  return true;
}

let wartendeRettung = null;

const schreibtGerade = () => Boolean(document.activeElement?.closest?.("#doc .ed"));

/** Rettungskopien geschlossener Fenster wieder in ihre Felder bringen und speichern (je Feld und Datei eine). */
async function rettungEinspielen({ spaeterSenden = false, imBetrieb = false } = {}) {
  let wieder = 0;
  const material = [];
  const offen = [];
  for (const kopie of await rettungskopien.verwaiste()) {
    const { key, wert: r } = kopie;
    if (rettungVergeblich.has(kopie.platz)) continue;
    if (imBetrieb && schreibtGerade()) break; // der Rest kommt danach
    if (r.art === "datei") {
      if (materialSitzungen.has(r.datei) || material.some((m) => m.datei === r.datei)) continue; // danach (rettungNachsehen)
      rettungskopien.annehmen(kopie);
      material.push(r);
      continue;
    }
    if (sitzungen.has(key)) continue;
    if (typeof r.jetzt !== "string" || typeof r.raw !== "string") {
      rettungVergeblich.add(kopie.platz);
      continue;
    }
    let entry = entryById(r.zettel);
    try {
      if (!entry || (r.feld === "misc" && entry.misc === undefined)) {
        const z = await quelle.zettel(r.zettel);
        if (entry) {
          entry.misc = z.misc;
          entry.miscWords = z.miscWords;
        } else {
          entry = { id: z.id, title: z.title, text: z.content, misc: z.misc, kind: z.kind, words: z.words, miscWords: z.miscWords,
            edited: z.edited, pos: null, section: null, desktop: null, comment: "" };
          state.extra.set(entry.id, entry);
        }
      }
    } catch {
      rettungVergeblich.add(kopie.platz);
      continue; // jetzt nicht lesbar – die Kopie bleibt für das nächste Mal
    }
    if (sitzungen.has(key) || (imBetrieb && schreibtGerade())) continue; // inzwischen wird hier geschrieben
    rettungskopien.annehmen(kopie);
    if (gleicherText(fieldText(entry, r.feld), r.jetzt, r.feld)) {
      rettung.loeschen(key); // ist schon gespeichert
      continue;
    }
    const s = { key, id: r.sitzung || uid(), zettel: String(r.zettel), feld: r.feld, raw: r.raw, basis: r.basis ?? kanonischeBasis(r.feld, r.raw),
      ursprung: r.raw, jetzt: r.jetzt, titel: r.titel || entry.title, sent: false, letzte: null, gesendet: null, aktiv: false,
      ed: null, zustand: null, meldung: "", versuche: 0 };
    sitzungen.set(key, s);
    if (r.feld === "misc") state.openMisc.add(String(r.zettel));
    wieder += 1;
    if (spaeterSenden) offen.push(s);
    else save(s, true);
  }
  if (spaeterSenden && (offen.length || material.length)) {
    wartendeRettung = { felder: offen, material };
    return;
  }
  if (wieder) {
    toast(`${wieder === 1 ? "Ein nicht gespeicherter Text" : `${wieder} nicht gespeicherte Texte`} wiederhergestellt`,
      "Er steht wieder im Feld und wird jetzt gespeichert.", 9000);
  }
  for (const r of material) materialRettung(r);
}

/** Im Betrieb: Schloss ein anderes Fenster mit Ungespeichertem, wird das hier gespeichert und gezeigt. */
async function rettungNachsehen() {
  if (wartendeRettung || !rettungskopien.fremde || sitzungen.size || materialSitzungen.size || schreibtGerade()) return;
  await rettungEinspielen({ imBetrieb: true });
  // Zeigen ohne zu laden: Wer inzwischen ins Feld klickt, darf es nicht verlieren (Material zeigt materialRettung selbst)
  if (!sitzungen.size || schreibtGerade()) return;
  const v = state.view;
  const y = window.scrollY;
  if (v?.mode === "kapitel") showChapter(v.id, { restore: y, toHit: false });
  else if (v?.mode === "gesamt") {
    const position = capturePosition();
    showWhole(position?.id, { offset: position?.offset });
  } else if (v?.mode === "zettel") await showZettel(v.id, { restore: y });
}

/** Nach dem ersten GitHub-Abgleich beim Wiederöffnen: nur noch wirklich fehlende Rettungskopien senden. */
async function rettungNachholen() {
  const plan = wartendeRettung;
  if (!plan) return;
  wartendeRettung = null;
  let gesendet = 0;
  for (const s of plan.felder) {
    if (s.erledigt) continue;
    const entry = entryById(s.zettel);
    if (entry && gleicherText(fieldText(entry, s.feld), s.jetzt, s.feld)) {
      abschliessen(s);
      continue;
    }
    gesendet += 1;
    save(s, true);
  }
  if (gesendet) {
    toast(`${gesendet === 1 ? "Ein nicht gespeicherter Text" : `${gesendet} nicht gespeicherte Texte`} wiederhergestellt`,
      "Er steht wieder im Feld und wird jetzt gespeichert.", 9000);
  }
  for (const r of plan.material) {
    try {
      if (typeof r.jetzt === "string" && (await quelle.materialText(r.datei)) === r.jetzt) {
        rettung.loeschen(r.key);
        continue;
      }
    } catch { /* nicht lesbar: normal einspielen */ }
    await materialRettung(r);
  }
}

const ohneRandZeilen = (t) => String(t ?? "").replace(/^(?:[ \t]*\n)+/, "").replace(/(?:\n[ \t]*)+$/, "");

function gleicherText(a, b, feld) {
  if (feld === "title") return titelZeile(a) === titelZeile(b);
  const norm = (t) => ohneRandZeilen(feld === "content" ? zusammensetzen(zerlege(t)) : t);
  return norm(a) === norm(b);
}

/** Stelle der Auswahl im Klartext eines Feldes (zum Wiederherstellen nach dem Neusetzen). */
function auswahlIn(ed) {
  const selection = window.getSelection();
  if (!selection.rangeCount || !ed.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0);
  const vor = (container, offset) => {
    const r = document.createRange();
    r.selectNodeContents(ed);
    r.setEnd(container, offset);
    return istMaterial(ed) ? textStellen(r.cloneContents()).plain.length : domLesen(r.cloneContents(), { formate: false }).length;
  };
  return { start: vor(range.startContainer, range.startOffset), end: vor(range.endContainer, range.endOffset) };
}

function setzeAuswahl(ed, stelle) {
  if (!stelle) return;
  const { stellen } = textStellen(ed);
  const punkt = (offset) => {
    const found = knotenBei(stellen, offset);
    if (!found) return [ed, ed.childNodes.length];
    return [found[0], Math.max(0, Math.min(offset - found[1], found[0].length))];
  };
  const range = document.createRange();
  range.setStart(...punkt(stelle.start));
  range.setEnd(...punkt(stelle.end));
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Nach einer gespeicherten Eingabe: das Feld so setzen, wie es gespeichert ist (Anmerkungen, Formatierung, Zeilen). */
function feldNeuSetzen(ed) {
  const block = ed.closest(".blk");
  const entry = containerEntry(ed);
  if (!entry || !block || ed._sitzung || sitzungen.has(fkey(entry.id, block.dataset.feld || "content"))) return; // nie über Ungespeichertes
  const feld = block.dataset.feld || "content";
  zeigtStand(ed, fieldText(entry, feld));
  if (feld === "title") {
    if (ed.textContent !== entry.title) ed.textContent = entry.title;
  } else {
    const aktiv = document.activeElement === ed;
    const stelle = aktiv ? auswahlIn(ed) : null;
    const { html } = feldInnen(entry, feld);
    if (ed.innerHTML !== html) {
      ed.innerHTML = html;
      if (aktiv) setzeAuswahl(ed, stelle);
    }
    if (feld === "content") nummernBald(block);
  }
}

function nachEingabe(ed) {
  if (ed.isConnected && !ed._sitzung && !(document.activeElement === ed && document.hasFocus())) feldNeuSetzen(ed);
  if (state.felderOffen.size || state.strukturOffen) planeNachholen();
}

/** Getippt (oder formatiert): Sitzung aktuell halten, Rettungskopie, gleich speichern. */
function eingabe(ed) {
  if (istMaterial(ed)) { materialEingabe(ed); return; }
  const s = ed._sitzung || startSitzung(ed, { ausDemZettel: true }); // auch ohne focusin (manche Browser)
  if (!s) return;
  s.aktiv = true;
  s.ed = ed;
  if (s.zustand !== "konflikt" && s.zustand !== "nichtGespeichert") zustand(s, "ungespeichert");
  clearTimeout(s.rettungTimer);
  s.rettungTimer = setTimeout(() => sitzungMerken(s), 400);
  clearTimeout(s.eingabeTimer);
  s.eingabeTimer = setTimeout(() => {
    if (s.zustand !== "konflikt") save(s, false);
  }, 1500);
}

doc.addEventListener("focusin", (event) => {
  const ed = event.target.closest?.(".ed");
  if (!ed) return;
  if (istMaterial(ed)) {
    materialSitzung(ed);
    zeigeLeiste(ed);
    return;
  }
  const s = ed._sitzung || startSitzung(ed);
  if (s) {
    s.aktiv = true;
    s.ed = ed;
  }
  zeigeLeiste(ed);
});

// Steht die Schreibmarke in einem Text, gehört die Schreibleiste dazu (auch wenn ein Browser kein focusin meldet)
document.addEventListener("selectionchange", () => {
  const ed = document.activeElement?.closest?.("#doc .ed");
  if (ed && leisteEd !== ed && (feldVonEd(ed) !== "title" || istHandy())) zeigeLeiste(ed);
  if (ed) markeSichtbar();
});

// Vor jeder Änderung im Feld: gehört sie zum laufenden Rückgängig-Schritt? (Rückgängig aus dem
// Menü des Browsers oder einer Geste der Bildschirmtastatur geht über denselben Verlauf.)
doc.addEventListener("beforeinput", (event) => {
  const ed = event.target.closest?.(".ed");
  if (!ed) return;
  if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
    event.preventDefault();
    rueckgaengig(event.inputType === "historyUndo");
    return;
  }
  if (!formatiertGerade) schrittBeginnen(ed, event.inputType || "");
});

doc.addEventListener("input", (event) => {
  const ed = event.target.closest?.(".ed");
  if (!ed) return;
  ensureEnde(ed);
  if (leisteEd !== ed && (feldVonEd(ed) !== "title" || istHandy())) zeigeLeiste(ed);
  if (offenerSchritt?.ed === ed) offenerSchritt.letzte = Date.now();
  eingabe(ed);
  if (feldVonEd(ed) === "content") nummernBald(ed.closest(".blk"));
  markeSichtbar();
});

// Solange die Bildschirmtastatur ein Wort zusammensetzt, wird das Feld nie von außen neu gesetzt
let komponiert = false;
doc.addEventListener("compositionstart", () => { komponiert = true; });
doc.addEventListener("compositionend", () => {
  komponiert = false;
  if (state.felderOffen.size) planeNachholen();
});

doc.addEventListener("focusout", (event) => {
  const ed = event.target.closest?.(".ed");
  if (!ed) return;
  komponiert = false;
  if (istMaterial(ed)) {
    if (offenerSchritt?.ed === ed) schrittAbschliessen();
    materialFertig(ed);
    if (!leiste.contains(event.relatedTarget)) versteckeLeiste();
    return;
  }
  if (offenerSchritt?.ed === ed) schrittAbschliessen();
  const s = ed._sitzung;
  if (s) {
    clearTimeout(s.eingabeTimer);
    s.jetzt = edText(ed);
    s.aktiv = false;
    if (s.zustand !== "konflikt") save(s, true);
    else sitzungMerken(s);
  }
  if (!leiste.contains(event.relatedTarget)) versteckeLeiste();
});

const FORMAT_TASTEN = { b: "bold", i: "italic", u: "underline" };

doc.addEventListener("keydown", (event) => {
  const ed = event.target.closest?.(".ed");
  if (!ed) return;
  const taste = (event.key || "").toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.altKey && (taste === "z" || taste === "y")) {
    event.preventDefault(); // Rückgängig (Strg+Z) und Wiederholen (Strg+Y, Strg+Umschalt+Z) über den eigenen Verlauf
    rueckgaengig(taste === "z" && !event.shiftKey);
    return;
  }
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    if (feldVonEd(ed) === "title") ed.blur(); // ein Titel ist eine Zeile: Enter beendet die Eingabe
    else {
      schrittBeginnen(ed, "insertParagraph");
      insertText(event.shiftKey ? "\n\n" : "\n"); // Enter: neue Zeile, Umschalt+Enter: neuer Absatz
    }
  } else if (event.key === "Escape") {
    event.preventDefault();
    ed.blur();
  } else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && FORMAT_TASTEN[event.key.toLowerCase()]) {
    event.preventDefault();
    const was = FORMAT_TASTEN[event.key.toLowerCase()];
    if (feldVonEd(ed) === "content") formatieren(was); // Titel und Vermerke bleiben reiner Text
  }
}, true);

doc.addEventListener("paste", (event) => {
  const ed = event.target.closest?.(".ed");
  if (!ed) return;
  event.preventDefault();
  const text = (event.clipboardData?.getData("text/plain") || "").replace(/\r\n?/g, "\n");
  schrittBeginnen(ed, "einfuegen");
  insertText(feldVonEd(ed) === "title" ? text.replace(/\s*\n\s*/g, " ") : text);
  schrittBeginnen(ed, "einfuegen"); // was danach getippt wird, ist ein neuer Schritt
});

doc.addEventListener("drop", (event) => {
  if (event.target.closest?.(".ed")) event.preventDefault();
});

window.addEventListener("pagehide", () => {
  schrittAbschliessen(); // der laufende Rückgängig-Schritt bleibt gemerkt
  // Erst die Rettungskopien (die bleiben, bis beim nächsten Öffnen feststeht, dass alles gespeichert ist) …
  const bodies = [];
  for (const s of sitzungen.values()) {
    sitzungMerken(s);
    if (s.zustand === "konflikt") continue;
    let jetzt = s.jetzt;
    if (s.feld === "title" && !jetzt) jetzt = s.raw;
    const change = aenderungVon(s, jetzt) || (s.sent ? { ...s.letzte, nachher: s.letzte.vorher } : null);
    if (!change) continue;
    bodies.push({ zettel: s.zettel, feld: s.feld, start: change.start, vorher: change.vorher,
      nachher: change.nachher, sitzung: s.id, fertig: true });
  }
  for (const s of materialSitzungen.values()) materialMerken(s.ed);
  // … dann noch schnell senden (ohne auf Antwort zu warten)
  if (bodies.length && quelle) quelle.verlassen(bodies);
  for (const s of materialSitzungen.values()) {
    const change = zeilenAenderung(s.vorher, s.vorher, edText(s.ed));
    if (change && !s.promise && !s.konflikt) quelle?.materialVerlassen?.({ datei: s.datei, sitzung: s.id, ...change });
  }
  karte?.verlassen();
  rettungskopien.freigeben();
  quelle?.fensterZu?.();
});

/** Was „Kopieren“ in die Zwischenablage legt: Überschrift und Text (ohne Formatcodes, Vermerke und Angaben). */
function copyText(container) {
  if (container.matches(".material")) return markdownKlartext($(".md-editor", container));
  const title = titelZeile(domLesen($('.blk[data-feld="title"] .ed', container), { formate: false }));
  const ed = $('.blk[data-feld="content"] .ed', container);
  const text = ed ? domLesen(ed, { formate: false }) : "";
  const paragraphs = paragraphSpans(text).map((s) => text.slice(s.start, s.end));
  return [title, ...paragraphs].filter(Boolean).join("\n\n");
}

async function toClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // ältere Browser oder keine Erlaubnis: über ein unsichtbares Textfeld
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

async function copyChapter(button) {
  const container = button.closest(".kapitel, .material");
  if (!container) return;
  const text = copyText(container);
  if (await toClipboard(text)) {
    button.classList.add("kopiert");
    setTimeout(() => button.classList.remove("kopiert"), 1500);
    const title = text.split("\n", 1)[0];
    toast("Kopiert", `„${title.length > 60 ? `${title.slice(0, 60)} …` : title}“ – Überschrift und Text, ${formatNumber(countWords(text))} Wörter`);
  } else {
    toast("Kopieren ging nicht", "Der Browser hat den Zugriff auf die Zwischenablage verweigert.", 8000);
  }
}

doc.addEventListener("click", (event) => {
  const copy = event.target.closest('[data-act="kopieren"]');
  if (copy) {
    copyChapter(copy);
    return;
  }
  const button = event.target.closest('[data-act="verwerfen"]');
  if (button) {
    const material = $(".md-editor", button.closest(".blk"));
    if (material) { materialKonflikt(material, false); return; }
    // nur bei einem Konflikt da: deinen Text bewusst aufgeben (sonst gibt es „Rückgängig“)
    const s = $(":scope > .ed", button.closest(".blk"))?._sitzung;
    if (s) verwirfSitzung(s);
    return;
  }
  const durch = event.target.closest('[data-act="durchsetzen"]');
  if (durch) {
    const material = $(".md-editor", durch.closest(".blk"));
    if (material) { materialKonflikt(material, true); return; }
    const s = $(":scope > .ed", durch.closest(".blk"))?._sitzung;
    if (s) durchsetzen(s);
    return;
  }
  const link = event.target.closest(".md-editor a[href]");
  if (link && !String(window.getSelection()).trim()) {
    event.preventDefault();
    document.activeElement?.closest?.(".ed")?.blur();
    if (link.getAttribute("href").startsWith("#")) location.hash = link.getAttribute("href");
    else window.open(link.href, "_blank", "noopener,noreferrer");
  }
});

// ------------------------------------------------------------------ Schreibleiste: Rückgängig, fett, kursiv, Farbe …
// Erscheint, solange in einem Text oder in den Vermerken geschrieben wird: am Laptop oben rechts am
// Blatt, auf dem Handy unten über der Tastatur (dort auch beim Titel, mit „Fertig“ statt Esc).

let leisteEd = null;

function zeigeLeiste(ed) {
  const feld = feldVonEd(ed);
  if (feld === "title" && !istHandy()) {
    versteckeLeiste();
    return;
  }
  leisteEd = ed;
  $(".formate", leiste).hidden = feld !== "content";
  leiste.hidden = false;
  document.body.classList.add("schreibt");
  zeigeVerlaufKnoepfe();
  leistePlatz();
}

function versteckeLeiste() {
  leiste.hidden = true;
  leisteEd = null;
  document.body.classList.remove("schreibt");
  $(".farbwahl", leiste).hidden = true;
}

function leistePlatz() {
  if (!leiste || leiste.hidden) return;
  if (istHandy()) {
    // unten, genau über der Bildschirmtastatur (visualViewport: der sichtbare Teil der Seite)
    const vv = window.visualViewport;
    const unten = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    Object.assign(leiste.style, { top: "auto", right: "0px", left: "0px", bottom: `${unten}px` });
    return;
  }
  Object.assign(leiste.style, { bottom: "", left: "" });
  leiste.style.top = `${Math.round(readingTop() + 8)}px`;
  const box = doc.getBoundingClientRect();
  leiste.style.right = window.innerWidth <= 760 ? "8px" : `${Math.max(8, Math.round(window.innerWidth - box.right + 10))}px`;
}

// Auf dem Handy bleibt die Schreibmarke über der Leiste (sonst schriebe man unter ihr)
let markeQueued = false;
function markeSichtbar() {
  if (markeQueued || !istHandy() || leiste.hidden) return;
  markeQueued = true;
  requestAnimationFrame(() => {
    markeQueued = false;
    const selection = window.getSelection();
    if (!selection.rangeCount || !leisteEd?.contains(selection.focusNode)) return;
    const range = selection.getRangeAt(0).cloneRange();
    range.collapse(false);
    const rect = range.getClientRects()[0] || range.getBoundingClientRect();
    if (!rect || (!rect.top && !rect.bottom)) return;
    const vv = window.visualViewport;
    const sichtUnten = (vv ? vv.offsetTop + vv.height : window.innerHeight) - leiste.offsetHeight - 12;
    const sichtOben = readingTop() + 8;
    if (rect.bottom > sichtUnten) window.scrollBy(0, rect.bottom - sichtUnten);
    else if (rect.top < sichtOben) window.scrollBy(0, rect.top - sichtOben);
  });
}

function planeSpeichern(ed) {
  if (ed) eingabe(ed);
}

let formatiertGerade = false;
function formatieren(befehl, wert) {
  const ed = document.activeElement?.closest?.(".ed");
  if (!ed || feldVonEd(ed) !== "content") return;
  schrittBeginnen(ed, "formatieren"); // Formatieren ist ein eigener Schritt (Rückgängig)
  formatiertGerade = true;
  try {
    auswahlFormatieren(ed, befehl, wert);
  } finally {
    formatiertGerade = false;
  }
  ensureEnde(ed);
  schrittBeginnen(ed, "formatieren");
  planeSpeichern(ed); // nicht jeder Browser meldet Formatierungen als Eingabe
}

function baueLeiste() {
  $(".farbwahl", leiste).innerHTML = [...FARBEN, [OHNE_FARBE, "Standardfarbe"]].map(([farbe, name]) =>
    `<button type="button" class="farbe${farbe === OHNE_FARBE ? " ohne" : ""}" data-farbe="${farbe}" title="${name}" aria-label="${name}"${farbe === OHNE_FARBE ? "" : ` style="--f:${farbe}"`}></button>`).join("");
  // Die Leiste nimmt der Eingabe nie die Schreibmarke (sonst ginge die Auswahl verloren)
  leiste.addEventListener("mousedown", (event) => event.preventDefault());
  leiste.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.fmt) formatieren(button.dataset.fmt);
    else if (button.dataset.act === "farben") $(".farbwahl", leiste).hidden = !$(".farbwahl", leiste).hidden;
    else if (button.dataset.farbe) {
      formatieren("foreColor", button.dataset.farbe);
      $(".farbwahl", leiste).hidden = true;
    } else if (button.dataset.act === "zurueck") rueckgaengig(true);
    else if (button.dataset.act === "wieder") rueckgaengig(false);
    else if (button.dataset.act === "fertig") document.activeElement?.closest?.(".ed")?.blur();
  });
  try {
    document.execCommand("styleWithCSS", false, false); // fett als <b> usw., nicht als style-Angabe
  } catch {
    /* ältere Browser */
  }
}

// ------------------------------------------------------------------ Rückgängig und Wiederholen
// Ein eigener Verlauf statt dem des Browsers: Der vergisst alles, sobald ein Feld neu gesetzt wird
// (nach dem Speichern, beim Blättern). Dieser gilt über Felder und Kapitel hinweg, auch für Titel,
// Vermerke und Material, und übersteht das Neuladen der Seite (siehe verlauf.js). Ein Schritt endet
// nach einer Sekunde Pause, bei Zeilenumbruch, Einfügen, Ausschneiden und Formatieren.
// Rückgängig gemacht wird wie getippt: über die Sitzung des Feldes, also mit Rettungskopie und
// Speichern wie jede Eingabe.

const verlauf = new Verlauf({ laden: () => store.get("verlauf", null), speichern: (daten) => store.set("verlauf", daten) });
// Ein Zeilenumbruch beginnt einen neuen Schritt (was danach getippt wird, gehört dazu); Einfügen,
// Ausschneiden, Formatieren und Ersetzen (Rechtschreibvorschlag) sind je ein Schritt für sich.
const BEGINN = new Set(["insertParagraph", "insertLineBreak"]);
const BRUCH = new Set(["insertFromPaste", "insertFromDrop", "deleteByCut", "deleteByDrag", "insertReplacementText",
  "insertFromYank", "formatieren", "einfuegen"]);
let offenerSchritt = null;

/** Vor einer Änderung (das Feld zeigt noch den alten Stand): gehört sie zum laufenden Schritt? */
function schrittBeginnen(ed, typ = "") {
  if (!ed) return;
  const block = ed.closest(".blk");
  const entry = containerEntry(ed);
  const material = istMaterial(ed) ? materialSitzung(ed) : null;
  if ((!entry && !material) || !block) return;
  const feld = block.dataset.feld || "content";
  const key = material ? `datei\u0000${material.datei}` : fkey(entry.id, feld);
  const now = Date.now();
  const loeschen = typ.startsWith("delete");
  const o = offenerSchritt;
  const weiter = o && o.key === key && o.ed === ed && now - o.letzte < 1000 && !o.bruch && !BRUCH.has(typ) && !BEGINN.has(typ)
    && o.loeschen === loeschen;
  if (!weiter) {
    schrittAbschliessen();
    offenerSchritt = { key, art: material ? "datei" : "feld", datei: material?.datei, zettel: entry?.id, feld,
      titel: entry?.title || state.material.find((m) => m.path === material?.datei)?.title,
      vorText: edText(ed), vorAuswahl: material ? auswahlIn(ed) : null, ed, loeschen, bruch: BRUCH.has(typ), letzte: now };
    zeigeVerlaufKnoepfe();
  }
  offenerSchritt.letzte = now;
}

/** Den laufenden Schritt festhalten (vor Rückgängig, beim Verlassen des Feldes, beim nächsten Schritt). */
function schrittAbschliessen() {
  const o = offenerSchritt;
  if (!o) return;
  offenerSchritt = null;
  const nach = o.ed?.isConnected || o.art === "datei" ? edText(o.ed) : sitzungen.get(o.key)?.jetzt;
  if (typeof nach !== "string") return;
  const schritt = schrittVon(o.vorText, nach, { art: o.art, key: o.key, datei: o.datei, zettel: o.zettel, feld: o.feld, titel: o.titel,
    ...(o.art === "datei" ? { vorAuswahl: o.vorAuswahl, nachAuswahl: auswahlIn(o.ed) } : {}) });
  if (schritt) {
    verlauf.neu(schritt);
    zeigeVerlaufKnoepfe();
  }
}

function schrittName(schritt) {
  if (!schritt) return "";
  if (schritt.art === "datei") return `Material „${schritt.titel || schritt.datei}“`;
  if (schritt.art === "karte") return `Karte „${schritt.titel}“`;
  return `${FELD_NAMEN[schritt.feld] || "Text"} in „${schritt.titel || `Zettel ${schritt.zettel}`}“`;
}

function zeigeVerlaufKnoepfe() {
  const zurueck = verlauf.zurueck[verlauf.zurueck.length - 1] || (offenerSchritt ? { art: "feld", ...offenerSchritt } : null);
  const vor = offenerSchritt ? null : verlauf.vor[verlauf.vor.length - 1];
  for (const button of $$('[data-act="zurueck"]')) {
    button.disabled = !zurueck;
    button.title = zurueck ? `Rückgängig: ${schrittName(zurueck)} (Strg+Z)` : "Rückgängig (Strg+Z) – noch nichts zu tun";
  }
  for (const button of $$('[data-act="wieder"]')) {
    button.disabled = !vor;
    button.title = vor ? `Wiederholen: ${schrittName(vor)} (Strg+Y)` : "Wiederholen (Strg+Y)";
  }
}

/** Das Feld eines Zettels zeigen (Kapitel aufschlagen, Vermerke aufklappen) – liefert sein Eingabefeld. */
async function feldZeigen(zettel, feld) {
  let container = chapterContainer(zettel);
  if (!container) {
    let entry = entryById(zettel);
    if (!entry) {
      try {
        await quelle.zettel(zettel);
      } catch {
        return null;
      }
      entry = entryById(zettel);
    }
    document.activeElement?.closest?.("#doc .ed")?.blur();
    versteckeLeiste();
    if (entry?.pos) {
      history.pushState(null, "", `#kapitel/${zettel}`);
      showChapter(zettel, { toHit: false });
    } else {
      history.pushState(null, "", `#zettel/${zettel}`);
      await showZettel(zettel);
    }
    container = chapterContainer(zettel);
  }
  if (!container) return null;
  if (feld === "misc") {
    const details = $("details.vermerke", container);
    if (!details) return null;
    if (!details.open) {
      details.open = true;
      state.openMisc.add(String(zettel));
    }
    await loadMisc(details);
    await waitFrame();
  }
  return container.querySelector(`.blk[data-feld="${feld}"] > .ed`);
}

const waitFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** Wie viele Zeichen der Leser vor dieser Stelle sieht (Formatcodes zählen nicht). */
function sichtbareLaenge(feld, text) {
  return feld === "content" ? klartext(text).length : text.length;
}

/** Ein Feld auf einen neuen Wortlaut setzen – wie getippt (Sitzung, Rettungskopie, Speichern). */
function feldSetzen(ed, text, stelle) {
  const block = ed.closest(".blk");
  const feld = block?.dataset.feld || "content";
  const fokus = document.activeElement === ed;
  const s = ed._sitzung || startSitzung(ed);
  if (!s) return false;
  if (feld === "title") ed.textContent = text;
  else {
    const { html } = feldHtml(text, { term: state.term, markClass: feld === "misc" ? "treffer-v" : "treffer", formate: feld === "content" });
    ed.innerHTML = html + (text.endsWith("\n") ? '<br data-ende="">' : "");
  }
  ensureEnde(ed);
  if (feld === "content") nummernBald(block);
  s.jetzt = edText(ed);
  sitzungMerken(s);
  const von = sichtbareLaenge(feld, text.slice(0, stelle.at));
  const bis = sichtbareLaenge(feld, text.slice(0, stelle.ende));
  if (fokus) {
    setzeAuswahl(ed, { start: bis, end: bis });
    eingabe(ed);
  } else {
    s.aktiv = false;
    clearTimeout(s.eingabeTimer);
    save(s, true);
  }
  zeigeStelle(ed, von, bis);
  return true;
}

/** Die geänderte Stelle ins Bild holen und kurz hervorheben. */
function zeigeStelle(ed, von, bis) {
  const { stellen } = textStellen(ed);
  const punkt = (offset) => {
    const found = knotenBei(stellen, offset);
    return found ? [found[0], Math.max(0, Math.min(offset - found[1], found[0].length))] : [ed, ed.childNodes.length];
  };
  try {
    const range = document.createRange();
    range.setStart(...punkt(von));
    range.setEnd(...punkt(Math.max(von, bis)));
    const rect = range.getClientRects()[0] || range.getBoundingClientRect() || ed.getBoundingClientRect();
    const oben = readingTop() + 12;
    const unten = (window.visualViewport ? window.visualViewport.height : window.innerHeight) - (leiste.hidden ? 24 : leiste.offsetHeight + 24);
    if (rect.top < oben || rect.bottom > unten) window.scrollBy(0, rect.top - oben - (unten - oben) / 3);
    if (typeof Highlight === "function" && CSS.highlights) {
      CSS.highlights.set("rueckgaengig", new Highlight(range));
      clearTimeout(zeigeStelle.timer);
      zeigeStelle.timer = setTimeout(() => CSS.highlights.delete("rueckgaengig"), 1600);
    }
  } catch {
    /* nur Komfort */
  }
}

async function feldSchritt(schritt, zurueck) {
  const ed = await feldZeigen(schritt.zettel, schritt.feld);
  if (!ed) return "Der Zettel ließ sich nicht öffnen.";
  const ergebnis = anwenden(edText(ed), schritt, zurueck);
  if (!ergebnis) return "Die Stelle wurde inzwischen anderswo geändert.";
  return feldSetzen(ed, ergebnis.text, ergebnis) ? null : "Das Feld lässt sich gerade nicht bearbeiten.";
}

async function materialSchritt(schritt, zurueck) {
  if (state.view?.mode !== "material" || state.view.path !== schritt.datei) {
    history.pushState(null, "", `#material/${schritt.datei}`);
    await showMaterial(schritt.datei);
  }
  const ed = $(".md-editor", doc);
  if (!ed) return "Die Datei ließ sich nicht öffnen.";
  const ergebnis = anwenden(edText(ed), schritt, zurueck);
  if (!ergebnis) return "Die Stelle wurde inzwischen anderswo geändert.";
  materialSitzung(ed);
  materialSetzen(ed, ergebnis.text);
  materialMerken(ed);
  if (document.activeElement === ed) {
    // Die Einfügemarke bleibt im selben Feld; der nächste Tastendruck schreibt hier weiter.
    setzeAuswahl(ed, (zurueck ? schritt.vorAuswahl : schritt.nachAuswahl) || { start: 0, end: 0 });
    materialEingabe(ed);
  } else await materialFertig(ed);
  return null;
}

async function karteSchritt(schritt, zurueck) {
  if (state.view?.mode !== "karte") {
    history.pushState(null, "", "#karte");
    await showKarte(null);
  }
  return karte.schritt(schritt, zurueck);
}

// Mehrmals schnell hintereinander geklickt: jeder Klick ist ein Schritt, der Reihe nach
let verlaufKette = Promise.resolve();

/** Rückgängig (zurueck = true) oder Wiederholen. */
function rueckgaengig(zurueck = true) {
  verlaufKette = verlaufKette.then(() => verlaufSchritt(zurueck), () => verlaufSchritt(zurueck));
  return verlaufKette;
}

async function verlaufSchritt(zurueck) {
  try {
    schrittAbschliessen();
    const stapelVon = zurueck ? verlauf.zurueck : verlauf.vor;
    const schritt = stapelVon.pop();
    if (!schritt) {
      toast(zurueck ? "Nichts zum Rückgängigmachen" : "Nichts zum Wiederholen");
      return;
    }
    let problem;
    try {
      problem = schritt.art === "karte" ? await karteSchritt(schritt, zurueck)
        : schritt.art === "datei" ? await materialSchritt(schritt, zurueck) : await feldSchritt(schritt, zurueck);
    } catch (err) {
      problem = err.message;
    }
    if (problem) {
      toast(zurueck ? "Ließ sich nicht rückgängig machen" : "Ließ sich nicht wiederholen", `${schrittName(schritt)}: ${problem}`, 8000);
    } else {
      (zurueck ? verlauf.vor : verlauf.zurueck).push(schritt);
      // feldSetzen hat den Stand wie eine Eingabe übernommen: das ist kein neuer Schritt
      if (offenerSchritt?.key === schritt.key) offenerSchritt = null;
    }
    verlauf.merken();
  } finally {
    zeigeVerlaufKnoepfe();
  }
}

// ------------------------------------------------------------------ Inspektor: Suche, Hinweise

function openInsp(title, where, html, kind) {
  $("#insp-title").textContent = title;
  $("#insp-where").textContent = where || "";
  $("#insp-body").innerHTML = html;
  insp.dataset.art = kind || "";
  insp.hidden = false;
}

function closeInsp() {
  if (insp.hidden) return;
  const wasSearch = insp.dataset.art === "suche";
  insp.hidden = true;
  if (wasSearch) clearSearch();
}

$("#insp-close").addEventListener("click", closeInsp);

// Ein Klick außerhalb schließt die Suche (und andere Einblendungen)
document.addEventListener("click", (event) => {
  if (insp.hidden) return;
  const target = event.target;
  if (!target.isConnected || insp.contains(target) || target === searchInput || target.closest?.("[data-oeffnet], .griff")) return;
  closeInsp();
});

searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    menuZu(); // auf dem Handy: die Treffer erscheinen unten, das Menü geht zu
    searchInput.blur();
    runSearch(searchInput.value);
  } else if (event.key === "Escape") {
    closeInsp();
    clearSearch();
  }
});
searchInput.addEventListener("search", () => { if (!searchInput.value) clearSearch(); });

function runSearch(raw) {
  const term = raw.trim();
  if (state.view?.mode === "karte") {
    karte.suche(term);
    return;
  }
  if (term.length < 2) {
    toast("Bitte mindestens zwei Zeichen eingeben.");
    return;
  }
  removeMarks();
  state.term = term;
  state.hitIndex = 0;
  state.wholeKey = null;
  const results = [];
  for (const entry of state.book.entries) {
    const plain = klartext(entry.text); // gesucht wird im Text, wie er dasteht (ohne Formatcodes)
    const found = findAll(plain, term).filter((hit) => !plain.slice(hit.index, hit.index + hit.length).includes("\n"));
    if (found.length) results.push({ entry, plain, found });
  }
  const total = results.reduce((n, r) => n + r.found.length, 0);
  const parts = [`<p class="treffer-kopf">${formatNumber(total)} Treffer in ${formatNumber(results.length)} Kapiteln · <a href="#" id="suche-alle">auch in allen übrigen Zetteln suchen</a></p>`];
  for (const { entry, plain, found } of results) {
    parts.push(`<div class="treffer-kap">${escapeHtml(entry.title)} <span class="hint">${found.length}</span></div>`);
    found.slice(0, 5).forEach((hit, n) => parts.push(`<a class="treffer" href="#kapitel/${escapeHtml(entry.id)}" data-id="${escapeHtml(entry.id)}" data-n="${n}">${snippetHtml(plain, hit.index, hit.length)}</a>`));
    if (found.length > 5) parts.push(`<p class="hint">… und ${found.length - 5} weitere in diesem Kapitel</p>`);
  }
  if (!results.length) parts.push('<p class="hint">Im Roman nichts gefunden.</p>');
  parts.push('<div id="suche-weitere"></div>');
  openInsp(`Suche: „${term}“`, "", parts.join(""), "suche");
  refreshView();
}

async function searchOthers() {
  const box = $("#suche-weitere");
  box.innerHTML = '<p class="hint">Suche in allen Zetteln …</p>';
  try {
    const data = await quelle.suche(state.term);
    const others = data.hits.filter((hit) => !state.entriesById.has(hit.id));
    box.innerHTML = `<div class="treffer-kap">Übrige Zettel (${formatNumber(others.length)})</div>` + others.map((hit) => {
      const where = { title: "Titel", content: "Text", misc: "Sonstige Vermerke" }[hit.field] || hit.field;
      return `<a class="treffer" href="#zettel/${escapeHtml(hit.id)}" data-zettel="${escapeHtml(hit.id)}"><b>${escapeHtml(hit.title || `Zettel ${hit.id}`)}</b> <span class="hint">· ${where}</span><br>${escapeHtml(hit.context)}</a>`;
    }).join("");
  } catch (err) {
    box.innerHTML = `<p class="hint">${escapeHtml(err.message)}</p>`;
  }
}

insp.addEventListener("click", (event) => {
  if (event.target.id === "suche-alle") {
    event.preventDefault();
    searchOthers();
    return;
  }
  const link = event.target.closest("a.treffer");
  if (!link) return;
  event.preventDefault();
  $$("a.treffer.aktuell", insp).forEach((a) => a.classList.remove("aktuell"));
  link.classList.add("aktuell");
  state.hitIndex = Number(link.dataset.n || 0);
  if (link.dataset.zettel) go(`zettel/${link.dataset.zettel}`);
  else if (state.view?.mode === "kapitel" && state.view.id === link.dataset.id) scrollToHit(state.hitIndex);
  else go(`kapitel/${link.dataset.id}`);
});

function removeMarks() {
  // Markierungen direkt entfernen – auch in einem Feld, in dem gerade geschrieben wird
  for (const mark of $$("mark.treffer, mark.treffer-v", doc)) {
    const parent = mark.parentNode;
    mark.replaceWith(...mark.childNodes);
    parent.normalize();
  }
}

function clearSearch() {
  searchInput.value = "";
  if (state.view?.mode === "karte") karte.suche("");
  if (!state.term) return;
  state.term = "";
  state.wholeKey = null;
  removeMarks();
}

function refreshView() {
  if (document.activeElement?.closest?.("#doc .ed")) return;
  const v = state.view;
  const y = window.scrollY;
  if (v?.mode === "kapitel") showChapter(v.id, { restore: y, toHit: false });
  else if (v?.mode === "gesamt") {
    const position = capturePosition();
    showWhole(position?.id, { offset: position?.offset });
  } else if (v?.mode === "zettel") showZettel(v.id, { restore: y });
}

function updateDesktopButton() {
  const list = state.book.entries.filter((e) => e.desktop);
  const button = $("#btn-schreibtisch");
  button.hidden = list.length === 0;
  button.textContent = `Schreibtisch-Fassungen (${list.length})`;
  button.dataset.oeffnet = "1";
  button.onclick = () => openInsp("Schreibtisch-Fassungen", `${list.length}`,
    `<p class="hint">Diese Kapitel zeigt das Zettelkasten-Programm auf dem Schreibtisch in einer eigenen, eingefrorenen Fassung. Der Reader zeigt immer den Zettel.</p><ul>${list.map((e) => `<li><a href="#kapitel/${escapeHtml(e.id)}">${escapeHtml(e.title)}</a></li>`).join("")}</ul>`);
}

// Einträge in den Listen des Speicherstands (Änderungen, Konflikte, verlorene Änderungen)
const HERKUNFT = { Chromebook: "vom Chromebook", Handy: "vom Handy", Tablet: "vom Tablet" };

function herkunftVon(change) {
  if (!(change.unterwegs || String(change.id || "").startsWith("u-"))) return "";
  return ` · ${HERKUNFT[change.geraet] || "von unterwegs"}`;
}

function changeWo(change) {
  const feld = { title: " · Titel", misc: " · Sonstige Vermerke" }[change.feld] || "";
  const wo = change.datei
    ? `<a href="#material/${escapeHtml(change.datei)}">${escapeHtml(change.titel || change.datei)}</a>`
    : `<a href="#kapitel/${escapeHtml(change.zettel)}">${escapeHtml(change.titel || `Zettel ${change.zettel}`)}</a>`;
  return `${wo}${feld}`;
}

function changeItem(change, actions) {
  const when = change.eingespielt || change.geaendert || change.erstellt;
  const text = change.datei === KARTE_DATEI ? unterschied(change.vorher, change.nachher, karte?.saetze || [], state.book?.entries || []) : change;
  const buttons = actions.map(([action, label]) => `<button class="tb" data-aktion="${action}" data-id="${escapeHtml(change.id)}">${label}</button>`).join("");
  return `<li><div class="wo">${escapeHtml(formatDate(when))}${herkunftVon(change)} · ${changeWo(change)}${change.grund ? ` · ${escapeHtml(change.grund)}` : ""}</div>`
    + `<span class="vorher">${escapeHtml(text.vorher || "")}</span><span class="nachher">${escapeHtml(text.nachher || "(gelöscht)")}</span>${buttons}</li>`;
}

/** Kurz: wann, woher, wo – für lange Listen (was auf den Laptop wartet). */
function changeZeile(change) {
  const when = change.geaendert || change.erstellt;
  return `<li><div class="wo">${escapeHtml(kurzeZeit(when) || formatDate(when))}${herkunftVon(change)} · ${changeWo(change)}</div></li>`;
}

/**
 * Der Speicherstand im Überblick, auf beiden Geräten gleich aufgebaut: oben ein Satz, wie es steht;
 * darunter, was noch nicht auf GitHub ist, was auf den Laptop wartet und was nicht passt.
 */
async function openStatus() {
  const github = quelle.modus === "github";
  if (insp.hidden || insp.dataset.art !== "status") openInsp("Speicherstand", "", '<p class="hint">Wird geladen …</p>', "status");
  let o;
  try {
    o = await quelle.aenderungen();
  } catch (err) {
    $("#insp-body").innerHTML = `<p class="st-kopf st-problem">${escapeHtml(statusArt().satz)}</p><p class="hint">${escapeHtml(err.message)}</p>`;
    return;
  }
  if (insp.hidden || insp.dataset.art !== "status") return;
  const git = state.git || {};
  const a = statusArt();
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  const parts = [`<p class="st-kopf st-${a.art}">${escapeHtml(a.satz)}</p>`];
  const hochladen = github ? o.hochladen.length : (git.changeCount || git.ahead);
  if (hochladen || a.art === "unten" || a.art === "offline") {
    parts.push(`<p><button class="btn primary" type="button" data-status="hochladen"${state.sichernLaeuft ? " disabled" : ""}>${state.sichernLaeuft ? "Lädt hoch …" : "Jetzt hochladen"}</button></p>`);
  }
  const felder = ungespeicherte();
  if (felder.length) {
    parts.push(`<h4>Noch nicht gespeichert</h4><ul class="aend-liste kurz">${felder.map((f) => `<li><a href="${escapeHtml(f.ziel)}">${escapeHtml(f.name)}</a>${f.konflikt ? " · Konflikt" : ""}</li>`).join("")}</ul>`);
  }
  if (o.konflikte.length) {
    parts.push(`<h4>Welche Fassung gilt?</h4><ul class="aend-liste">${o.konflikte.map((c) => changeItem(c, [["meine", "Diese einsetzen"], ["verwerfen", "Verwerfen"]])).join("")}</ul>`);
  }
  if (github) {
    if (o.hochladen.length) {
      parts.push(`<h4>Noch nicht auf GitHub (auf diesem Gerät gespeichert)</h4><ul class="aend-liste kurz">${o.hochladen.map(changeZeile).join("")}</ul>`);
    }
    if (o.offen.length) {
      parts.push(`<h4>Auf GitHub – wartet auf den Laptop</h4><p class="hint">${n(o.offen.length, "Änderung von unterwegs ist", "Änderungen von unterwegs sind")} sicher auf GitHub und hier schon zu sehen. In die zkn3 (und damit ins Zettelkasten-Programm) kommen sie, sobald der Reader-Dienst auf dem Laptop läuft; wenige Minuten danach meldet der Laptop das zurück.</p>`
        + `<ul class="aend-liste kurz">${o.offen.map(changeZeile).join("")}</ul>`);
    }
    const grundlage = o.stand?.datum ? `Grundlage ist die zkn3, wie der Laptop sie ${kurzeZeit(o.stand.datum, { lang: true })} gesichert hat${o.offen.length ? ", mit den Änderungen von unterwegs darüber" : ""}.` : "";
    const oben = o.zuletztOben ? ` Dieses Gerät (${o.geraet}) hat zuletzt ${kurzeZeit(o.zuletztOben, { lang: true })} hochgeladen.` : "";
    if (grundlage || oben) parts.push(`<p class="hint">${escapeHtml(grundlage + oben)}</p>`);
    if (o.ohneNetz) parts.push('<p class="hint">Ohne Verbindung geöffnet: Angezeigt wird der Stand, der zuletzt auf dieses Gerät geladen wurde.</p>');
    parts.push('<h4 class="zugang">Zugang</h4>');
    parts.push('<p><button class="btn" type="button" data-github="datei">Zugangsdatei erstellen</button></p>'
      + '<p class="hint">Mit der Datei und deinem Passwort kannst du den Reader auch nach dem Löschen der Websitedaten wieder öffnen.</p>');
    if (quelle.passwortmanager) {
      parts.push('<p><button class="btn" type="button" data-github="merken">Schlüssel im Passwortmanager speichern</button></p>'
        + '<p class="hint">So kannst du den Zugang nach dem Löschen der Websitedaten wiederherstellen. Je nach Einstellung synchronisiert dein Passwortmanager den Schlüssel mit deinen anderen Geräten.</p>');
    }
    parts.push('<p><button class="tb" data-github="abmelden">Zugang aus dem Reader entfernen</button></p>');
  } else {
    if (git.changeCount) {
      const files = (git.changes || []).slice(0, 12).map((c) => `<li><div class="wo">${escapeHtml(c.path)}</div></li>`).join("");
      parts.push(`<h4>Noch nicht auf GitHub</h4><ul class="aend-liste kurz">${files}${git.changeCount > 12 ? `<li><div class="wo">… und ${git.changeCount - 12} weitere</div></li>` : ""}</ul>`);
    }
    if (o.fehler) parts.push(`<p class="hint">Beim letzten Einspielen: ${escapeHtml(o.fehler)}</p>`);
    if (o.verloren.length) {
      parts.push(`<p class="knopfreihe"><button class="btn primary" data-aktion="wiedereinsetzen">Wieder einsetzen</button><button class="btn" data-aktion="ignorieren">So lassen</button></p>`
        + `<ul class="aend-liste">${o.verloren.map((c) => changeItem(c, [])).join("")}</ul>`);
    }
    if (o.offen.length) parts.push(`<h4>Noch nicht in der zkn3</h4><p class="hint">${o.programm ? "Das Zettelkasten-Programm ist geöffnet – sie kommen hinein, sobald du es schließt." : "Sie werden gleich eingespielt."}</p><ul class="aend-liste">${o.offen.map((c) => changeItem(c, [])).join("")}</ul>`);
    const geholt = git.unterwegsFehler ? `GitHub ist gerade nicht erreichbar (${git.unterwegsFehler}); Änderungen von unterwegs kommen, sobald es wieder geht.`
      : git.unterwegsGeholt ? `Nach Änderungen von unterwegs (Chromebook, Handy) zuletzt ${kurzeZeit(git.unterwegsGeholt, { lang: true })} gesehen – das geschieht jede Minute.` : "";
    if (geholt) parts.push(`<p class="hint">${escapeHtml(geholt)}</p>`);
  }
  $("#insp-body").innerHTML = parts.join("");
}

insp.addEventListener("click", (event) => {
  const button = event.target.closest('[data-status="hochladen"]');
  if (!button) return;
  button.disabled = true;
  button.textContent = "Lädt hoch …";
  sichern();
});

insp.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-aktion]");
  if (!button) return;
  button.disabled = true;
  try {
    const result = await quelle.aktion(button.dataset.aktion, button.dataset.id || "");
    if (!result.ok) toast("Das ging nicht", result.meldung || "", 9000);
    if (result.bearbeitung) updateEditStatus(result.bearbeitung);
    await reloadBook(true);
    await openStatus();
  } catch (err) {
    toast("Das ging nicht", err.message, 9000);
    button.disabled = false;
  }
});

// ------------------------------------------------------------------ Material: durchgehendes Schreibfeld

const materialSitzungen = new Map(); // ungespeicherte Felder bleiben auch beim Blättern erhalten
const materialKey = (s) => `datei\u0000${s.datei}\u0000${s.id}`;

function resolvePath(base, href) {
  try { return decodeURIComponent(new URL(href, `http://x/${base}`).pathname.slice(1)); }
  catch { return href; }
}

function materialSetzen(ed, text) {
  const path = ed.closest('[data-datei]').dataset.datei;
  markdownSetzen(ed, text, (node) => {
    for (const a of $$('a[href]', node)) {
      const href = a.getAttribute('href');
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      } else if (!href.startsWith('#')) {
        const target = state.material.find((m) => m.path === resolvePath(path, href.split('#')[0]));
        if (target) a.setAttribute('href', `#material/${target.path}`);
        else a.removeAttribute('href');
      }
    }
  });
}

function zeigeMaterial(path, { scroll = null } = {}) {
  const item = state.material.find((m) => m.path === path);
  doc.innerHTML = `<div class="material" data-datei="${escapeHtml(path)}"><span class="kap-ort">Material · ${escapeHtml(item?.group ?? '')}</span>`
    + `<button type="button" class="kopieren" data-act="kopieren" title="Überschrift und Text kopieren" aria-label="Überschrift und Text kopieren">${COPY_ICON}</button>`
    + `<div class="blk feld material-feld" data-feld="content">${toolbarHtml('content')}<div class="nummern" aria-hidden="true"></div>`
    + `<div class="text ed md md-editor" contenteditable="true" spellcheck="true" data-leer="${LEER_HINWEIS.content}"></div></div></div>`;
  const ed = $('.md-editor', doc);
  const offen = materialSitzungen.get(path);
  if (offen) {
    ed.replaceWith(offen.ed); // das DOM enthält die Zuordnung zum ursprünglichen Markdown
    setBlockState(offen.ed.closest('.blk'), offen.konflikt ? 'konflikt' : offen.versuche ? 'nichtGespeichert' : '');
  } else materialSetzen(ed, state.materialText);
  if (scroll !== null) window.scrollTo(0, scroll);
  nummernAlle();
}

async function showMaterial(path) {
  setView('material');
  state.view = { mode: 'material', path };
  const item = state.material.find((m) => m.path === path);
  updatePlace(null, item?.title || path);
  markCurrentMaterial(path);
  doc.innerHTML = '<p class="leer">Wird geladen …</p>';
  try {
    const text = materialSitzungen.get(path)?.vorher ?? await quelle.materialText(path);
    if (state.view?.path !== path) return;
    state.materialText = text;
    zeigeMaterial(path);
  } catch (err) {
    if (state.view?.path === path) doc.innerHTML = `<p class="leer">Die Datei ließ sich nicht laden (${escapeHtml(err.message)}).</p>`;
  }
  window.scrollTo(0, 0);
}

function materialSitzung(ed) {
  if (ed._material) return ed._material;
  const datei = ed.closest('[data-datei]').dataset.datei;
  const s = { id: uid(), datei, vorher: edText(ed), ed, versuche: 0 };
  ed._material = s;
  materialSitzungen.set(datei, s);
  return s;
}

function materialMerken(ed) {
  const s = ed._material;
  if (!s) return;
  const change = zeilenAenderung(s.vorher, s.vorher, edText(ed));
  if (!change && !s.promise) { rettung.loeschen(materialKey(s)); return; }
  if (change) rettung.merken({ key: materialKey(s), art: 'datei', datei: s.datei, ...change,
    raw: s.vorher, jetzt: edText(ed), sitzung: s.id, zeit: new Date().toISOString() });
}

function materialEingabe(ed) {
  const s = materialSitzung(ed);
  clearTimeout(s.rettungTimer);
  s.rettungTimer = setTimeout(() => materialMerken(ed), 400);
  clearTimeout(s.timer);
  s.timer = setTimeout(() => materialFertig(ed), 1500);
  zeigeStatus();
}

function materialAbschliessen(s) {
  if (document.activeElement === s.ed || edText(s.ed) !== s.vorher || s.promise || s.konflikt) return;
  rettung.loeschen(materialKey(s));
  materialSitzungen.delete(s.datei);
  delete s.ed._material;
  if (s.ed.isConnected) {
    if (s.stand !== undefined) {
      materialSetzen(s.ed, s.stand);
      if (state.view?.path === s.datei) state.materialText = s.stand;
    }
    nummernBald(s.ed.closest('.blk'));
  }
  pruefeUpdate();
}

async function materialFertig(ed) {
  const s = ed._material;
  if (!s || s.konflikt) return;
  clearTimeout(s.timer);
  clearTimeout(s.rettungTimer);
  materialMerken(ed);
  if (s.promise) {
    await s.promise;
    if (!s.konflikt && !s.versuche) return materialFertig(ed);
    return;
  }
  const jetzt = edText(ed);
  const change = zeilenAenderung(s.vorher, s.vorher, jetzt);
  if (!change) { materialAbschliessen(s); return; }
  const block = () => s.ed.closest('.blk');
  const senden = async () => {
    try {
      const result = await quelle.materialAendern({ datei: s.datei, sitzung: s.id, ...change });
      if (result.git) updateGit(result.git);
      const erwartet = applyChange(s.vorher, change);
      // Eine verlorene Antwort darf beim erneuten Senden keine doppelte Änderung erzeugen.
      if (['konflikt', 'fehler'].includes(result.status) && result.text !== erwartet) {
        s.konflikt = true;
        s.stand = result.text;
        setBlockState(block(), 'konflikt', result.meldung || 'Die Stelle wurde anderswo geändert.');
        return;
      }
      rettung.loeschen(materialKey(s));
      s.id = uid(); // unterwegs ist jeder gespeicherte Schritt abgeschlossen
      s.vorher = jetzt;
      s.stand = result.text ?? erwartet;
      s.versuche = 0;
      setBlockState(block(), '');
      if (state.view?.path === s.datei) {
        // Kam inzwischen anderswo etwas in die Datei, steht es noch nicht im Feld: dann merkt sich
        // materialText den Stand ohne das – materialAuffrischen holt es, sobald hier niemand tippt.
        let eigenerStand = null;
        try {
          eigenerStand = typeof state.materialText === 'string' ? applyChange(state.materialText, change) : null;
        } catch { /* unbekannt: dann der gespeicherte Stand */ }
        state.materialText = eigenerStand ?? s.stand;
        const title = $('h1', ed)?.textContent;
        if (title) updatePlace(null, title);
      }
      materialMerken(ed);
      loadMaterial();
    } catch (err) {
      s.versuche += 1;
      setBlockState(block(), 'nichtGespeichert');
      materialMerken(ed);
      s.timer = setTimeout(() => materialFertig(ed), Math.min(30000, 1500 * 2 ** Math.min(s.versuche - 1, 5)));
    }
  };
  s.promise = senden();
  zeigeStatus();
  await s.promise;
  s.promise = null;
  if (!s.konflikt && !s.versuche) {
    if (edText(ed) !== s.vorher) {
      if (document.activeElement !== ed) return materialFertig(ed);
      materialEingabe(ed);
    } else {
      materialAbschliessen(s);
      // Kam beim Speichern etwas von anderswo dazu: gleich ins Feld (die Schreibmarke bleibt)
      if (state.view?.path === s.datei && state.materialText !== s.stand) materialAuffrischen();
    }
  }
  zeigeStatus();
}

async function materialKonflikt(ed, speichern) {
  const s = ed?._material;
  if (!s) return;
  if (!speichern && !confirm('Deine nicht gespeicherte Fassung verwerfen?')) return;
  try {
    const aktuell = await quelle.materialText(s.datei);
    rettung.loeschen(materialKey(s));
    s.vorher = aktuell;
    s.stand = aktuell;
    s.konflikt = false;
    s.versuche = 0;
    if (!speichern) materialSetzen(ed, aktuell);
    materialMerken(ed);
    setBlockState(ed.closest('.blk'), '');
    await materialFertig(ed);
  } catch (err) { toast('Nicht gespeichert', err.message); }
}


/** Beim Öffnen: eine Rettungskopie aus dem Material noch einmal speichern – oder zum Kopieren zeigen. */
async function materialRettung(r) {
  if (typeof r.raw === 'string' && typeof r.jetzt === 'string') {
    const container = document.createElement('div');
    container.dataset.datei = r.datei;
    const ed = document.createElement('div');
    ed.className = 'text ed md md-editor';
    ed.contentEditable = 'true';
    ed.spellcheck = true;
    ed.dataset.leer = LEER_HINWEIS.content;
    container.append(ed);
    materialSetzen(ed, r.jetzt);
    const s = { id: r.sitzung || uid(), datei: r.datei, vorher: r.raw, ed, versuche: 0 };
    ed._material = s;
    materialSitzungen.set(r.datei, s);
    if (state.view?.mode === 'material' && state.view.path === r.datei) zeigeMaterial(r.datei);
    await materialFertig(ed);
    return;
  }
  try {
    const result = await quelle.materialAendern({ datei: r.datei, start: r.start, vorher: r.vorher, nachher: r.nachher, sitzung: r.sitzung });
    const schonDa = Boolean(r.nachher?.trim()) && typeof result.text === "string" && result.text.includes(String(r.nachher).replace(/^\n+|\n+$/g, ""));
    if (result.status !== "konflikt" && result.status !== "fehler") {
      rettung.loeschen(r.key);
      toast("Nicht gespeicherter Text wiederhergestellt", `${r.datei} – jetzt gespeichert.`, 8000);
      if (result.status === "gespeichert") loadMaterial();
      return;
    }
    if (schonDa) {
      rettung.loeschen(r.key);
      return;
    }
    openInsp("Nicht gespeichert", r.datei, `<p>Dieser Text aus dem Material wurde nicht gespeichert, weil der Abschnitt inzwischen anderswo geändert wurde. Kopiere ihn und füge ihn von Hand ein.</p>`
      + `<pre class="rettung-text">${escapeHtml(r.nachher)}</pre>`
      + `<p><button class="tb" type="button" data-rettung-kopieren="${escapeHtml(r.key)}">Kopieren</button> `
      + `<button class="tb" type="button" data-rettung-weg="${escapeHtml(r.key)}">Erledigt – Kopie löschen</button></p>`, "rettung");
  } catch {
    /* jetzt nicht erreichbar: die Kopie bleibt für das nächste Mal */
  }
}

insp.addEventListener("click", async (event) => {
  const kopieren = event.target.closest("[data-rettung-kopieren]");
  if (kopieren) {
    const r = rettungskopien.wert(kopieren.dataset.rettungKopieren);
    if (r && (await toClipboard(r.nachher))) toast("Kopiert");
    return;
  }
  const weg = event.target.closest("[data-rettung-weg]");
  if (weg) {
    rettung.loeschen(weg.dataset.rettungWeg);
    closeInsp();
  }
});

// ------------------------------------------------------------------ Zettel außerhalb der Anordnung

async function showZettel(id, { restore = null } = {}) {
  if (state.entriesById.has(String(id))) {
    history.replaceState(null, "", `#kapitel/${id}`);
    showChapter(id);
    return;
  }
  setView("zettel");
  state.view = { mode: "zettel", id: String(id) };
  doc.innerHTML = '<p class="leer">Wird geladen …</p>';
  try {
    const z = await quelle.zettel(id);
    const entry = { id: z.id, title: z.title, text: z.content, misc: z.misc, kind: z.kind, words: z.words,
      miscWords: z.miscWords, edited: z.edited, pos: null, section: null, desktop: null, comment: "" };
    state.extra.set(entry.id, entry);
    updatePlace(null, shownTitle(entry));
    markCurrent(id);
    hitCounter = 0;
    doc.innerHTML = `<div class="kapitel" data-zettel="${escapeHtml(entry.id)}">${chapterHtml(entry, 1)}</div>`;
    bindeSitzungen();
    loadOpenMisc();
    if (state.term && hitCounter && restore === null) scrollToHit(state.hitIndex);
    else window.scrollTo(0, restore ?? 0);
    nummernAlle();
  } catch (err) {
    doc.innerHTML = `<p class="leer">${escapeHtml(err.message)}</p>`;
  }
}

// ------------------------------------------------------------------ Speicherstand, Sichern, Status

/** Neue Zahlen aus der Werkstatt (Konflikte, wartende und fehlende Änderungen, Programm offen). */
function updateEditStatus(b) {
  state.edit = b;
  zeigeStatus();
}

const pad2 = (n) => String(n).padStart(2, "0");

/** Kurze Zeitangabe für den Knopf: „9:48“, „gestern 23:12“, „12.11. 23:12“. */
function kurzeZeit(iso, { lang = false } = {}) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const hm = `${d.getHours()}:${pad2(d.getMinutes())}`;
  const tag = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const tage = Math.round((tag(new Date()) - tag(d)) / 86400000);
  if (tage === 0) return lang ? `heute um ${hm}` : hm;
  if (tage === 1) return lang ? `gestern um ${hm}` : `gestern ${hm}`;
  return lang ? `am ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear() === new Date().getFullYear() ? "" : d.getFullYear()} um ${hm}`
    : `${d.getDate()}.${d.getMonth() + 1}. ${hm}`;
}

/**
 * Wie es um das Speichern steht – EIN Zustand für den Knopf oben, auf beiden Geräten:
 *   oben     alles (auch das eben Getippte) ist auf GitHub          „Auf GitHub ✓ 9:48“
 *   unten    etwas ist noch nicht oben (geht gleich von selbst hoch) „Noch nicht auf GitHub“
 *   laedt    wird gerade hochgeladen                                 „Lädt hoch …“
 *   offline  keine Verbindung: alles bleibt auf dem Gerät             „Offline“
 *   problem  etwas ist nicht gespeichert oder gestört                „Nicht gespeichert“ …
 */
function statusArt() {
  const git = state.git;
  const github = quelle?.modus === "github";
  const sitz = [...sitzungen.values()];
  const nichtGespeichert = sitz.filter((s) => s.zustand === "nichtGespeichert").length + [...materialSitzungen.values()].filter((s) => s.versuche && !s.konflikt).length + (karte?.stand === "fehlt" ? 1 : 0);
  const konflikte = sitz.filter((s) => s.zustand === "konflikt").length + [...materialSitzungen.values()].filter((s) => s.konflikt).length;
  const tippt = sitz.some((s) => s.zustand === "ungespeichert" || s.zustand === "speichert") || [...materialSitzungen.values()].some((s) => s.promise || edText(s.ed) !== s.vorher)
    || karte?.stand === "offen";
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  if (!github && !state.online) {
    return { art: "problem", text: "Dienst antwortet nicht",
      satz: "Der Reader-Dienst auf dem Laptop antwortet nicht. Was du tippst, bleibt im Feld und wird gespeichert, sobald er wieder läuft (Doppelklick auf „Roman“)." };
  }
  if (nichtGespeichert) {
    return { art: "problem", text: "Nicht gespeichert",
      satz: `${n(nichtGespeichert, "Ein Text ist", "Texte sind")} noch nicht gespeichert – ${quelle?.texte?.nichtErreichbar || "keine Verbindung"}. Dein Text bleibt im Feld und wird von selbst gespeichert.` };
  }
  // Der Text bleibt stehen, wo er steht; hier geht es um Änderungen, die nicht (mehr) in der zkn3 sind
  const edit = state.edit || {};
  if (edit.fehler && !github) return { art: "problem", text: "Speichern gestört", satz: `Beim letzten Einspielen in die zkn3: ${edit.fehler}` };
  if (edit.verloren) {
    return { art: "problem", text: n(edit.verloren, "Änderung fehlt", "Änderungen fehlen"),
      satz: `Das Zettelkasten-Programm hat einen älteren Stand gespeichert: ${n(edit.verloren, "Änderung steht", "Änderungen stehen")} nicht mehr in der zkn3.` };
  }
  if (konflikte) return { art: "problem", text: "Konflikt", satz: "Dieselben Wörter wurden inzwischen auch anderswo geändert – im Feld steht, was gilt." };
  if (edit.konflikte) return { art: "problem", text: n(edit.konflikte, "Konflikt", "Konflikte"), satz: "Dieselben Wörter wurden an zwei Orten verschieden geändert." };
  if (edit.programm && edit.offen) {
    return { art: "unten", text: "Wartet auf das Programm",
      satz: `${n(edit.offen, "Änderung wartet", "Änderungen warten")}: Sobald du das Zettelkasten-Programm schließt, kommen sie in die zkn3.` };
  }
  if (!git) return { art: "unbekannt", text: github ? "GitHub …" : "Sichern", satz: "Wird geprüft …" };
  const offen = (git.changeCount || 0) + (git.ahead || 0);
  const wartend = offen || tippt;
  if (github && git.offline) {
    return { art: "offline", text: wartend ? "Offline · auf dem Gerät" : "Offline", zeit: wartend ? null : git.standOben,
      satz: `Keine Verbindung zu GitHub. Du kannst weiterschreiben: ${wartend ? "Deine Änderungen sind auf diesem Gerät gespeichert und gehen" : "Was du schreibst, bleibt auf diesem Gerät und geht"} von selbst hoch, sobald wieder Verbindung besteht.` };
  }
  if (git.ok === false) {
    return { art: "problem", text: github ? "GitHub-Zugang" : "Git-Problem", satz: git.error || "Git meldet ein Problem." };
  }
  if (state.sichernLaeuft || git.laeuft) return { art: "laedt", text: "Lädt hoch …", satz: "Wird gerade zu GitHub hochgeladen …" };
  if (github && git.fehler) return { art: "problem", text: "Hochladen gestört", satz: `${git.fehler} Deine Änderungen sind auf diesem Gerät gespeichert.` };
  if (wartend) {
    const satz = github
      ? `${offen ? n(offen, "Änderung ist", "Änderungen sind") : "Was du eben getippt hast, ist"} noch nicht auf GitHub (auf diesem Gerät gespeichert). Das geht in wenigen Sekunden von selbst.`
      : git.ahead && !git.changeCount
        ? "Auf dem Laptop gesichert, aber noch nicht hochgeladen (keine Verbindung?). Wird von selbst wiederholt."
        : `Auf dem Laptop gespeichert, aber noch nicht auf GitHub. ${git.auto || "Lädt von selbst hoch, kurz nachdem du etwas geändert hast."}`;
    return { art: "unten", text: "Noch nicht auf GitHub", satz };
  }
  const zeit = github ? git.standOben : git.zuletztOben || git.lastCommit?.time;
  if (github && git.prueft) return { art: "unbekannt", text: "Stand wird abgeglichen …", zeit,
    satz: "Der gespeicherte Stand ist geöffnet. Änderungen von GitHub werden im Hintergrund abgeholt." };
  return { art: "oben", text: "Auf GitHub ✓", zeit,
    satz: `Alles ist auf GitHub${zeit ? ` – Stand ${kurzeZeit(zeit, { lang: true })}` : ""}.`
      + `${edit.programm ? " Das Zettelkasten-Programm ist offen: Was du jetzt schreibst, kommt beim Schließen in die zkn3." : ""}` };
}

/** Felder, deren Text noch nirgends gespeichert ist: { ziel, name, konflikt }. */
function ungespeicherte() {
  const titel = (id) => state.book?.entries.find((e) => String(e.id) === String(id))?.title || `Zettel ${id}`;
  return [
    ...[...sitzungen.values()].filter((s) => s.zustand === "nichtGespeichert" || s.zustand === "konflikt")
      .map((s) => ({ ziel: `#kapitel/${encodeURIComponent(s.zettel)}`, name: titel(s.zettel), konflikt: s.zustand === "konflikt" })),
    ...[...materialSitzungen.values()].filter((s) => s.versuche || s.konflikt)
      .map((s) => ({ ziel: `#material/${s.datei}`, name: state.material?.find((m) => m.path === s.datei)?.title || s.datei, konflikt: Boolean(s.konflikt) })),
    ...(karte?.stand === "fehlt" ? [{ ziel: "#karte", name: "Karte", konflikt: false }] : []),
  ];
}

/** Knopf oben rechts: zeigt den Stand, ein Klick zeigt Einzelheiten (und lädt hoch, wenn etwas fehlt). */
function zeigeStatus() {
  const button = $("#btn-sichern");
  if (!button || !quelle) return;
  const a = statusArt();
  const zeit = a.zeit ? kurzeZeit(a.zeit) : "";
  button.dataset.stand = a.art;
  button.classList.remove("primary", "oben", "unten");
  for (const art of ["oben", "unten", "laedt", "offline", "problem", "unbekannt"]) button.classList.toggle(`st-${art}`, a.art === art);
  // Auf dem Handy steht statt des Textes ein Zeichen (die Uhrzeit bleibt): ✓ oben, ↑ fehlt noch, ⚠ Problem
  const kurz = { oben: "✓", unten: "↑", laedt: "↑", offline: "Offline", problem: "⚠", unbekannt: "…" }[a.art];
  button.innerHTML = `<span class="st-kurz" aria-hidden="true">${kurz}</span><span class="st-text">${escapeHtml(a.text)}</span>`
    + `${zeit ? `<span class="st-zeit">${escapeHtml(zeit)}</span>` : ""}`;
  button.title = `${a.satz}\nEin Klick zeigt Einzelheiten${a.art === "unten" || a.art === "offline" ? " und lädt sofort hoch" : ""}.`;
  button.setAttribute("aria-label", `${a.text}${zeit ? ` (${zeit})` : ""}`);
  const meldung = a.art === "problem" ? a.satz : ""; // wird vorgelesen, sobald etwas nicht stimmt
  if ($("#meldung").textContent !== meldung) $("#meldung").textContent = meldung;
  const kopf = !insp.hidden && insp.dataset.art === "status" ? $(".st-kopf", insp) : null;
  if (kopf) {
    kopf.className = `st-kopf st-${a.art}`;
    kopf.textContent = a.satz;
  }
}

function updateGit(git) {
  if (!git) return;
  state.git = git;
  zeigeStatus();
}

async function sichern() {
  if (state.sichernLaeuft) return;
  state.sichernLaeuft = true;
  zeigeStatus();
  try {
    // Was eben noch im Feld stand (der Klick hat die Eingabe beendet), erst fertig speichern
    await Promise.all([...[...sitzungen.values()].map((s) => s.chain).filter(Boolean), karte?.speichern()]);
    const result = await quelle.sichern();
    if (result.git) state.git = result.git;
    if (!result.ok) toast(result.message, result.detail || "", 10000);
  } catch (err) {
    toast("Sichern ist fehlgeschlagen", err.message, 10000);
  } finally {
    state.sichernLaeuft = false;
    zeigeStatus();
    if (!insp.hidden && insp.dataset.art === "status") openStatus();
  }
}

/** Klick auf den Knopf: Einzelheiten zeigen – und hochladen, wenn noch etwas fehlt. */
function statusKlick() {
  const a = statusArt();
  openStatus();
  if (a.art === "unten" || a.art === "offline" || (a.art === "problem" && state.git?.changeCount)) sichern();
}

/** Kurze Meldung unten; knopf { name, tun } bietet an, sie gleich zurückzunehmen. */
function toast(title, detail = "", ms = 3500, knopf = null) {
  toastEl.innerHTML = `<span>${escapeHtml(title)}${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</span>${knopf ? `<button type="button">${escapeHtml(knopf.name)}</button>` : ""}`;
  if (knopf) {
    $("button", toastEl).addEventListener("click", () => {
      toastEl.hidden = true;
      knopf.tun();
    });
  }
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
}

function schedulePoll(ms) {
  clearTimeout(pollTimer);
  const pause = quelle.pause;
  pollTimer = setTimeout(poll, ms ?? (document.hidden ? pause.versteckt : state.online ? pause.sichtbar : pause.offline));
}

// Nie zwei Abfragen zugleich: Wer fragt, während eine läuft, bekommt die nächste (die dann auch
// sieht, was sich inzwischen getan hat).
let pollLauf = null;
let pollDanach = null;
function poll() {
  if (pollLauf) {
    const weiter = () => {
      pollDanach = null;
      return poll();
    };
    pollDanach ??= pollLauf.then(weiter, weiter);
    return pollDanach;
  }
  pollLauf = pollEinmal().finally(() => { pollLauf = null; });
  return pollLauf;
}

async function pollEinmal() {
  clearTimeout(pollTimer);
  try {
    const status = await quelle.status();
    if (!state.online) toast(quelle.texte.wieder);
    state.online = true;
    wiederholeAlle();
    state.git = status.git || state.git;
    zeigeStatus();
    if (status.bearbeitung) updateEditStatus(status.bearbeitung);
    if (status.error && status.error !== state.lastError) toast(status.error, "", 8000);
    state.lastError = status.error;
    // Material kann sich ändern, ohne dass die zkn3 einen neuen Stand bekommt.
    // Nur die Navigation erneuern: ein offenes Schreibfeld bleibt dabei erhalten.
    await loadMaterial();
    if (state.view?.mode === "material" && !state.material.some((m) => m.path === state.view.path)
        && !document.activeElement?.closest?.("#doc .ed") && !state.saving
        && !materialSitzungen.has(state.view.path)) {
      showMissing("Diese Datei gehört nicht mehr zum Material.");
    }
    // Neuer Stand von anderswo: in die offene Seite einsetzen – auch während hier geschrieben wird
    const stand = status.stand || status.version;
    if (stand && state.book && stand !== state.version) {
      await auffrischen();
      karte?.kapitelNeu();
    }
    else if (state.felderOffen.size || state.strukturOffen) nachholen();
    await materialAuffrischen();
    await karte?.pruefen();
    await rettungNachholen();
    await rettungNachsehen();
    pruefeUpdate();
  } catch (err) {
    if (err?.zugang) {
      zeigeEinrichtung(err.message);
      return;
    }
    if (state.online) toast(...quelle.texte.offline, 8000);
    state.online = false;
    zeigeStatus();
    await rettungNachholen();
  }
  schedulePoll();
}

async function reloadBook(quiet, status = null) {
  const position = capturePosition();
  const y = window.scrollY;
  await loadBook();
  await loadMaterial();
  const v = state.view;
  if (v?.mode === "kapitel") showChapter(v.id, { restore: y, toHit: false });
  else if (v?.mode === "gesamt") showWhole(position?.id, { offset: position?.offset });
  else if (v?.mode === "zettel") await showZettel(v.id, { restore: y });
  else if (v?.mode === "material" && state.material.some((m) => m.path === v.path)) {
    await showMaterial(v.path);
    window.scrollTo(0, y);
  }
  if (!quiet) toast(quelle.modus === "github" ? "Neuer Stand von GitHub geladen" : "Neuer Stand des Romans geladen",
    status?.modified ? `zkn3 gesichert ${kurzeZeit(status.modified, { lang: true })}` : "");
}

document.addEventListener("visibilitychange", () => {
  if (!quelle || !state.book) return;
  // Unterwegs endet eine Eingabe, wenn die Seite in den Hintergrund geht (Deckel zu, andere App): dann wird hochgeladen.
  if (document.hidden) schrittAbschliessen();
  if (document.hidden && quelle.modus === "github") document.activeElement?.closest?.(".ed")?.blur();
  if (!document.hidden) {
    poll();
    sucheUpdate();
  } else schedulePoll();
});

// Zurück in dieses Fenster (etwa vom Handy wieder ans Chromebook): gleich nachsehen
window.addEventListener("focus", () => {
  if (quelle && state.book && !document.hidden) {
    poll();
    sucheUpdate();
  }
});

// ------------------------------------------------------------------ Service Worker: Updates zeitnah übernehmen
// Neue Fassungen des Readers (z. B. Kategorien links, Standardeinstellungen) lädt sw.js im Hintergrund.
// Sobald eine neue Fassung vollständig geladen und aktiv ist, wechselt die Seite – sobald niemand
// schreibt und nichts ungespeichert ist – selbst auf die neue Fassung, ohne ein zweites manuelles Laden.

let swReg = null;
let letzterUpdateCheck = 0;
let updateBereit = false;
let updateLaedt = false;

function beschaeftigt() {
  return Boolean(document.activeElement?.closest?.("#doc .ed"))
    || state.saving > 0 || sitzungen.size > 0 || materialSitzungen.size > 0
    || karte?.beschaeftigt || state.sichernLaeuft || !insp.hidden || document.body.dataset.einrichten === "1"
    || Boolean(state.git?.changeCount);
}

function pruefeUpdate() {
  if (!updateBereit || updateLaedt || beschaeftigt()) return;
  updateLaedt = true;
  const pos = capturePosition();
  if (pos) store.set("position", pos);
  location.reload();
}

function sucheUpdate(erzwingen = false) {
  if (!swReg || navigator.onLine === false) return;
  const now = Date.now();
  if (!erzwingen && now - letzterUpdateCheck < 180000) return;
  letzterUpdateCheck = now;
  swReg.update().catch(() => {});
}

function starteServiceWorker() {
  if ((LOKALER_RECHNER && !new URLSearchParams(location.search).has("sw")) || !("serviceWorker" in navigator)) return;
  const hatteController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hatteController) return;
    updateBereit = true;
    pruefeUpdate();
  });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    swReg = reg;
    sucheUpdate(true);
  }).catch(() => {});
  window.addEventListener("online", () => sucheUpdate(true));
}

// ------------------------------------------------------------------ Neuer Stand von anderswo – wie bei Google Docs
// Kommt ein neuer Stand (vom anderen Gerät über GitHub, auf dem Laptop von unterwegs oder aus einem
// zweiten Fenster), wird er in die offene Seite eingesetzt, ohne sie neu aufzubauen: Geänderte
// Felder bekommen den neuen Wortlaut, die Schreibmarke und das, was gerade im Bild ist, bleiben an
// ihrer Stelle im Text, die neue Stelle leuchtet kurz auf. Das gilt auch für das Feld, in dem die
// Schreibmarke steht. Wird darin gerade getippt, kommt der neue Stand dazu, sobald das Getippte
// gespeichert ist (gut eine Sekunde Pause) – Getipptes wird nie überschrieben.

const ANZEIGE_FELDER = ["title", "content", "misc"];
const BLOECKE = "h1,h2,h3,h4,h5,h6,p,li,pre,td,th";
let neueStellen = [];

/** Der Klartext eines Feldes, so gezählt, wie setzeAuswahl die Stellen zählt. */
const klarText = (ed) => textStellen(ed).plain;

function klarOffset(ed, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(ed);
  r.setEnd(node, offset);
  return textStellen(r.cloneContents()).plain.length;
}

/** Wo die Auswahl im Klartext eines Feldes steht (oder null). */
function auswahlKlar(ed) {
  const selection = window.getSelection();
  if (!selection.rangeCount || !ed.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0);
  return { start: klarOffset(ed, range.startContainer, range.startOffset), end: klarOffset(ed, range.endContainer, range.endOffset) };
}

/** Wohin eine Stelle im alten Text im neuen Text gehört. */
function neueStelle(offset, alt, neu) {
  const d = textDiff(alt, neu);
  if (offset <= d.at) return offset;
  if (offset >= d.at + d.alt.length) return offset + d.neu.length - d.alt.length;
  // Mitten im geänderten Bereich (etwa zwischen zwei Änderungen): dieselbe Umgebung wiederfinden
  const vor = alt.slice(Math.max(0, offset - 40), offset);
  const nach = alt.slice(offset, offset + 40);
  for (const [muster, versatz] of [[vor + nach, vor.length], [vor, vor.length], [nach, 0]]) {
    if (!muster) continue;
    let best = -1;
    for (let i = neu.indexOf(muster); i >= 0; i = neu.indexOf(muster, i + 1)) {
      if (best < 0 || Math.abs(i + versatz - offset) < Math.abs(best + versatz - offset)) best = i;
    }
    if (best >= 0) return best + versatz;
  }
  return Math.min(offset, neu.length);
}

function rechteckBei(ed, offset) {
  const found = knotenBei(textStellen(ed).stellen, offset);
  if (!found) return null;
  const at = Math.max(0, Math.min(offset - found[1], found[0].length));
  const r = document.createRange();
  r.setStart(found[0], at);
  r.setEnd(found[0], at);
  const rect = r.getClientRects()[0] || r.getBoundingClientRect();
  return rect && (rect.height || rect.top) ? rect : null; // ein leeres Rechteck sagt nichts über die Lage
}

/** Was von diesem Feld gerade im Bild ist: die Schreibmarke, sonst die oberste Zeile. */
function sichtMerken(ed, stelle) {
  const box = ed.getBoundingClientRect();
  const oben = readingTop() + 4;
  const unten = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  if (box.bottom <= oben || box.top >= unten) return null;
  const imBild = (rect) => rect && rect.bottom > oben && rect.top < unten;
  if (stelle) {
    const rect = rechteckBei(ed, stelle.end);
    if (imBild(rect)) return { offset: stelle.end, top: rect.top };
  }
  const x = box.left + Math.min(24, box.width / 2);
  const y = Math.max(box.top + 2, oben + 2);
  let node = null;
  let offset = 0;
  try {
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      node = p?.offsetNode;
      offset = p?.offset ?? 0;
    } else if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      node = r?.startContainer;
      offset = r?.startOffset ?? 0;
    }
  } catch {
    return null;
  }
  if (!node || !ed.contains(node)) return null;
  const klar = klarOffset(ed, node, offset);
  const rect = rechteckBei(ed, klar);
  return rect ? { offset: klar, top: rect.top } : null;
}

function sichtHalten(ed, anker, alt, neu) {
  if (!anker) return;
  const rect = rechteckBei(ed, neueStelle(anker.offset, alt, neu));
  const d = rect ? rect.top - anker.top : 0;
  if (Math.abs(d) > 1) window.scrollBy(0, d);
}

/** Neue Zeilen eines Feldes merken: Sie leuchten gleich kurz auf. */
function neueZeilenMerken(ed, alt) {
  const uebrig = new Map();
  for (const zeile of alt.split("\n")) uebrig.set(zeile, (uebrig.get(zeile) || 0) + 1);
  const { stellen, plain } = textStellen(ed);
  const punkt = (offset) => {
    const found = knotenBei(stellen, offset);
    return found ? [found[0], Math.max(0, Math.min(offset - found[1], found[0].length))] : [ed, ed.childNodes.length];
  };
  let pos = 0;
  for (const zeile of plain.split("\n")) {
    const n = uebrig.get(zeile) || 0;
    if (n) uebrig.set(zeile, n - 1);
    else if (zeile.trim()) {
      try {
        const range = document.createRange();
        range.setStart(...punkt(pos));
        range.setEnd(...punkt(pos + zeile.length));
        neueStellen.push(range);
      } catch {
        /* nur Komfort */
      }
    }
    pos += zeile.length + 1;
  }
}

const blattBloecke = (ed) => $$(BLOECKE, ed).filter((el) => !el.querySelector(BLOECKE));

function neueBloeckeMerken(ed, alt) {
  const uebrig = new Map();
  for (const text of alt) uebrig.set(text, (uebrig.get(text) || 0) + 1);
  for (const el of blattBloecke(ed)) {
    const n = uebrig.get(el.textContent) || 0;
    if (n) uebrig.set(el.textContent, n - 1);
    else if (el.textContent.trim()) {
      const range = document.createRange();
      range.selectNodeContents(el);
      neueStellen.push(range);
    }
  }
}

function zeigeNeues() {
  const ranges = neueStellen;
  neueStellen = [];
  if (!ranges.length || typeof Highlight !== "function" || !CSS.highlights) return;
  CSS.highlights.set("anderswo", new Highlight(...ranges));
  clearTimeout(zeigeNeues.timer);
  zeigeNeues.timer = setTimeout(() => CSS.highlights.delete("anderswo"), 2500);
}

/** Wird in diesem Feld gerade nichts getan (nichts Ungespeichertes, kein Speichern, kein Konflikt)? */
function sitzungRuhig(s) {
  if (!s || s.erledigt) return true;
  if (["ungespeichert", "speichert", "nichtGespeichert", "konflikt", "fehler"].includes(s.zustand)) return false;
  const ed = s.ed?.isConnected ? s.ed : null;
  if (!ed || (komponiert && document.activeElement === ed)) return false;
  const jetzt = edText(ed);
  return s.sent ? jetzt === s.gesendet : !aenderungVon(s, jetzt);
}

/** Steht die eigene, schon gesendete Änderung im neuen Stand – auch zusammengeführt? (Sonst ist es ein Konflikt.) */
function enthaeltEigenes(text, change, feld) {
  if (feld === "title") return titelZeile(change.nachher) === text;
  if (!normalizeNachher(change.nachher).trim()) return true; // gelöscht: das lässt sich nicht nachsehen
  return enthalten(text, { ...change, feld });
}

/** Die Sitzung eines Feldes, das eben den neuen Stand bekam, rechnet ab jetzt von dort aus. */
function neuVerankern(s, ed, neu) {
  // Was sie schon gesendet hat, ist gespeichert: als fertig melden, damit es gleich eingespielt wird
  if (s.sent && s.letzte) {
    quelle.aendern({ zettel: s.zettel, feld: s.feld, start: s.letzte.start, vorher: s.letzte.vorher, nachher: s.letzte.nachher,
      sitzung: s.id, fertig: true }).catch(() => {});
  }
  rettung.loeschen(s.key);
  s.raw = neu;
  s.ursprung = neu;
  s.basis = s.feld === "title" ? neu : edText(ed);
  s.jetzt = s.basis;
  s.id = uid();
  s.letzte = null;
  s.sent = false;
  s.gesendet = null;
  s.konfliktText = null;
}

/** Ein Feld auf den neuen Stand setzen. false: Hier wird gerade geschrieben – später noch einmal. */
function feldAuffrischen(ed, entry, feld) {
  if (!ed.isConnected) return true;
  const s = sitzungen.get(fkey(entry.id, feld));
  if (s && !sitzungRuhig(s)) return false;
  if (!s && komponiert && document.activeElement === ed) return false;
  const neu = fieldText(entry, feld);
  if (gleicherText(neu, edText(ed), feld)) {
    if (!s) zeigtStand(ed, neu);
    return true;
  }
  // Fehlt darin, was hier eben gespeichert wurde, wurde dieselbe Stelle zugleich anderswo geändert:
  // Dann bleibt das Feld, wie es ist – beim Verlassen meldet das Speichern den Konflikt.
  if (s?.sent && s.letzte && !enthaeltEigenes(neu, s.letzte, feld)) return true;
  if (offenerSchritt?.ed === ed) schrittAbschliessen(); // Rückgängig nimmt nur Eigenes zurück
  const alt = klarText(ed);
  const stelle = document.activeElement === ed ? auswahlKlar(ed) : null;
  const anker = sichtMerken(ed, stelle);
  if (feld === "title") ed.textContent = neu;
  else {
    const { html } = feldHtml(neu, { term: state.term, markClass: feld === "misc" ? "treffer-v" : "treffer", formate: feld === "content" });
    ed.innerHTML = html + (neu.endsWith("\n") ? '<br data-ende="">' : "");
  }
  zeigtStand(ed, neu);
  const jetzt = klarText(ed);
  if (stelle) setzeAuswahl(ed, { start: neueStelle(stelle.start, alt, jetzt), end: neueStelle(stelle.end, alt, jetzt) });
  sichtHalten(ed, anker, alt, jetzt);
  if (s) neuVerankern(s, ed, neu);
  if (feld === "content") nummernBald(ed.closest(".blk"));
  neueZeilenMerken(ed, alt);
  return true;
}

/** Ein Kapitel (oder einen Zettel) auf den neuen Stand bringen, ohne es neu zu setzen. */
function kapitelAuffrischen(container, entry, geaendert) {
  if (!container || !entry) return;
  const heading = $(":scope > .kind-heading", container);
  if (heading) {
    const ort = $(":scope > .kap-ort", heading);
    const text = kapitelOrt(entry);
    if (ort && ort.textContent !== text) ort.textContent = text;
    const pc = $(":scope > .pc", heading);
    const note = desktopNote(entry);
    if (!note) pc?.remove();
    else {
      const neu = document.createElement("div");
      neu.innerHTML = note;
      if (!pc) heading.append(neu.firstElementChild);
      else if (pc.innerHTML !== neu.firstElementChild.innerHTML) pc.replaceWith(neu.firstElementChild);
    }
    const details = $(":scope > details.vermerke", heading);
    if (details) {
      details.classList.toggle("leer", !entry.miscWords);
      const summary = $("summary", details);
      if (summary && summary.textContent !== vermerkeSumme(entry)) summary.textContent = vermerkeSumme(entry);
    }
  }
  for (const ed of $$(".blk[data-feld] > .ed", container)) {
    const feld = feldVonEd(ed);
    const key = fkey(entry.id, feld);
    if (!geaendert.has(key) || (feld === "misc" && entry.misc === undefined)) continue;
    if (!feldAuffrischen(ed, entry, feld)) state.felderOffen.add(key);
  }
}

const gesamtSchluessel = () => [state.version, settings.szenen, state.term, state.book.entries.length].join("|");
const gesamtFolge = () => (state.book ? JSON.stringify([state.book.sections.map((x) => [x.name, x.separator]),
  visibleEntries().map((e) => [e.id, e.section])]) : "");

/** Die Ansicht ganz neu setzen (an derselben Stelle). */
async function ansichtNeuSetzen() {
  const position = capturePosition();
  const y = window.scrollY;
  const v = state.view;
  if (v?.mode === "kapitel") showChapter(v.id, { restore: y, toHit: false });
  else if (v?.mode === "gesamt") showWhole(position?.id, { offset: position?.offset });
  else if (v?.mode === "zettel") await showZettel(v.id, { restore: y });
}

/** Noch dieselbe Ansicht? (In der Gesamtansicht wechselt beim Scrollen nur das Kapitel, an dem man liest.) */
function gleicheAnsicht(a, b) {
  if (!a || !b || a.mode !== b.mode) return a === b;
  return a.mode === "gesamt" || (a.id === b.id && a.path === b.path);
}

let auffrischenKette = Promise.resolve();
/** Neuer Stand von anderswo: in die offene Seite einsetzen (nie zwei zugleich). */
function auffrischen() {
  auffrischenKette = auffrischenKette.then(auffrischenLauf, auffrischenLauf);
  return auffrischenKette;
}

async function auffrischenLauf() {
  const v = state.view;
  const alt = new Map([...[...state.extra].map(([id, e]) => [id, { ...e }]), ...state.entriesById]);
  const altFolge = gesamtFolge();
  const book = await quelle.buch();
  // Sonstige Vermerke kommen nicht mit dem Buch: die angezeigten neu holen
  const miscIds = [...new Set($$("details.vermerke[data-geladen]", doc).map((d) => d.dataset.id))];
  const misc = new Map();
  await Promise.all(miscIds.map(async (id) => {
    try {
      misc.set(id, await quelle.zettel(id));
    } catch {
      /* dann bleibt der bekannte Stand */
    }
  }));
  let extra = null;
  if (v?.mode === "zettel" && state.extra.has(String(v.id))) {
    try {
      extra = await quelle.zettel(v.id);
    } catch {
      /* dito */
    }
  }
  if (!gleicheAnsicht(state.view, v)) return; // inzwischen woanders: das nächste Nachsehen holt es nach
  buchUebernehmen(book);
  for (const id of miscIds) {
    const entry = entryById(id);
    const z = misc.get(id);
    if (!entry) continue;
    if (z) {
      entry.misc = z.misc;
      entry.miscWords = z.miscWords;
    } else if (alt.get(id)?.misc !== undefined) entry.misc = alt.get(id).misc;
  }
  if (extra) {
    Object.assign(state.extra.get(String(v.id)), { title: extra.title, text: extra.content, misc: extra.misc, kind: extra.kind,
      words: extra.words, miscWords: extra.miscWords, edited: extra.edited });
  }
  const geaendert = new Set(state.felderOffen);
  state.felderOffen = new Set();
  for (const [id, entry] of [...state.extra, ...state.entriesById]) {
    const vorher = alt.get(id);
    if (!vorher) continue;
    for (const feld of ANZEIGE_FELDER) {
      if (feld === "misc" && (entry.misc === undefined || vorher.misc === undefined)) continue;
      if (fieldText(vorher, feld) !== fieldText(entry, feld)) geaendert.add(fkey(id, feld));
    }
  }
  if (v?.mode === "kapitel") {
    const entry = entryById(v.id);
    const container = chapterContainer(v.id);
    if (!entry?.pos || !container) {
      showChapter(v.id, { restore: window.scrollY, toHit: false }); // nicht mehr in der Anordnung: das sagt die Seite
    } else {
      kapitelAuffrischen(container, entry, geaendert);
      const nav = $(":scope > .kap-nav", doc);
      const html = navHtml(entry);
      if (nav) nav.outerHTML = html;
      else if (html) doc.insertAdjacentHTML("beforeend", html);
      updatePlace(entry);
      markCurrent(entry.id);
    }
  } else if (v?.mode === "gesamt") {
    for (const container of state.chapters) kapitelAuffrischen(container, entryById(container.dataset.zettel), geaendert);
    if (gesamtFolge() !== altFolge) {
      // Kapitel kamen dazu, fielen weg oder stehen anders: neu setzen – aber nie unter der Schreibmarke
      if (document.activeElement?.closest?.("#doc .ed") || state.saving) state.strukturOffen = true;
      else await ansichtNeuSetzen();
    } else {
      state.wholeKey = gesamtSchluessel();
      if (state.currentWhole && entryById(state.currentWhole)) updatePlace(entryById(state.currentWhole));
    }
  } else if (v?.mode === "zettel") {
    kapitelAuffrischen(chapterContainer(v.id), entryById(v.id), geaendert);
  }
  zeigeNeues();
}

let nachholenTimer = null;
function planeNachholen() {
  clearTimeout(nachholenTimer);
  nachholenTimer = setTimeout(nachholen, 50);
}

/** Was eben nicht ging (es wurde gerade geschrieben), jetzt nachholen. */
function nachholen() {
  clearTimeout(nachholenTimer);
  if (state.felderOffen.size) {
    const keys = [...state.felderOffen];
    state.felderOffen = new Set();
    for (const key of keys) {
      const [zettel, feld] = key.split("\u0000");
      const entry = entryById(zettel);
      if (!entry || (feld === "misc" && entry.misc === undefined)) continue;
      for (const ed of $$(`.kapitel[data-zettel="${CSS.escape(zettel)}"] .blk[data-feld="${feld}"] > .ed`, doc)) {
        if (!feldAuffrischen(ed, entry, feld)) state.felderOffen.add(key);
      }
    }
  }
  if (state.strukturOffen && !document.activeElement?.closest?.("#doc .ed") && !state.saving) {
    state.strukturOffen = false;
    ansichtNeuSetzen();
  }
  zeigeNeues();
}

/** Das offene Material auf den neuen Stand bringen (wie ein Feld: nie über Getipptes). */
let materialLauf = null;
function materialAuffrischen() {
  // Eine Datei, die nicht mehr zum Material gehört, nicht mehr abfragen (siehe poll: Hinweis nach dem Verlassen)
  if (state.view?.mode !== "material" || !state.material.some((m) => m.path === state.view.path)) return Promise.resolve();
  materialLauf ??= materialAuffrischenLauf().finally(() => { materialLauf = null; });
  return materialLauf;
}

async function materialAuffrischenLauf() {
  const v = state.view;
  const vorher = state.materialText;
  let text;
  try {
    text = await quelle.materialText(v.path);
  } catch {
    return; // nicht erreichbar oder nicht mehr da: siehe poll
  }
  if (state.materialText !== vorher) return; // inzwischen hier gespeichert: Das Gelesene ist vielleicht älter
  const ed = $(".md-editor", doc);
  if (!gleicheAnsicht(state.view, v) || !ed || typeof text !== "string" || text === state.materialText) return;
  const s = ed._material;
  if (s && (s.promise || s.konflikt || s.versuche || edText(ed) !== s.vorher)) return; // es wird geschrieben: beim nächsten Mal
  if (komponiert && document.activeElement === ed) return;
  if (offenerSchritt?.ed === ed) schrittAbschliessen();
  const alteBloecke = blattBloecke(ed).map((el) => el.textContent);
  const alt = klarText(ed);
  const stelle = document.activeElement === ed ? auswahlKlar(ed) : null;
  const anker = sichtMerken(ed, stelle);
  materialSetzen(ed, text);
  state.materialText = text;
  if (s) {
    rettung.loeschen(materialKey(s));
    s.id = uid();
    s.vorher = edText(ed);
    s.stand = text;
  }
  const jetzt = klarText(ed);
  if (stelle) setzeAuswahl(ed, { start: neueStelle(stelle.start, alt, jetzt), end: neueStelle(stelle.end, alt, jetzt) });
  sichtHalten(ed, anker, alt, jetzt);
  nummernBald(ed.closest(".blk"));
  const titel = $("h1", ed)?.textContent;
  if (titel) updatePlace(null, titel);
  neueBloeckeMerken(ed, alteBloecke);
  zeigeNeues();
}

// ------------------------------------------------------------------ Export: der ganze Stand als Datei

function exportOeffnen() {
  const lokal = quelle.modus === "lokal";
  openInsp("Export", "", `<p>Lädt den ganzen Stand als eine Datei herunter: alle Kapitel der Anordnung mit Titel, Text und Sonstigen Vermerken, das Material und alle Änderungen, die noch nicht in der zkn3 stehen. Die Datei lässt sich ohne Internet in jedem Browser lesen.</p>`
    + '<p><button class="btn primary" type="button" data-export="laden">Herunterladen</button></p>'
    + (lokal
      ? '<h4>Datei vom Chromebook einlesen</h4><p class="hint">Bringt Änderungen, die unterwegs ohne Internet entstanden sind, in die zkn3 – genau wie beim Abholen über GitHub (mit Sicherungskopie und Änderungsbuch). Was schon da ist, wird übersprungen.</p>'
        + '<p><label class="btn">Datei wählen …<input type="file" accept=".html,.htm,.json" data-export="einlesen" hidden></label></p>'
      : '<p class="hint">Ohne Internet bleiben deine Änderungen auf diesem Gerät und gehen später von selbst auf GitHub. Die Datei ist die Sicherheit für den Notfall – der Reader auf dem Laptop kann sie unter „Export“ einlesen.</p>'), "export");
}

function herunterladen(inhalt, name) {
  const url = URL.createObjectURL(inhalt instanceof Blob ? inhalt : new Blob([inhalt], { type: "text/html;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function exportieren(button) {
  button.disabled = true;
  button.textContent = "Wird zusammengestellt …";
  try {
    await karte?.speichern();
    const daten = await quelle.exportDaten();
    for (const m of daten.material || []) if (m.path === KARTE_DATEI) m.text = karteMarkdown(m.text, daten.kapitel);
    const html = exportHtml({ titel: state.title, ...daten }, { markdown: (t) => marked.parse(t, { gfm: true }) });
    const name = exportName(state.title);
    herunterladen(html, name);
    toast("Export heruntergeladen", `${name} – ${formatNumber(daten.kapitel.length)} Kapitel, ${daten.aenderungen.length} offene Änderungen`, 6000);
  } catch (err) {
    toast("Export ging nicht", err.message, 9000);
  } finally {
    button.disabled = false;
    button.textContent = "Herunterladen";
  }
}

async function einlesen(input) {
  const file = input.files?.[0];
  if (!file) return;
  try {
    const daten = leseExport(await file.text());
    const result = await quelle.einlesen(daten.aenderungen);
    toast(result.neu ? `${result.neu === 1 ? "Eine Änderung" : `${result.neu} Änderungen`} übernommen` : "Nichts Neues in der Datei",
      result.meldung || "", 8000);
    if (result.bearbeitung) updateEditStatus(result.bearbeitung);
    await reloadBook(true);
  } catch (err) {
    toast("Einlesen ging nicht", err.message, 9000);
  } finally {
    input.value = "";
  }
}

insp.addEventListener("click", (event) => {
  const button = event.target.closest('[data-export="laden"]');
  if (button) exportieren(button);
});
insp.addEventListener("change", (event) => {
  if (event.target.matches?.('[data-export="einlesen"]')) einlesen(event.target);
});

// ------------------------------------------------------------------ Unterwegs: Zugang einrichten, Stand auf GitHub

// Separates Formular, damit das Dateipasswort nie als GitHub-Schlüssel übermittelt wird.
function zugangsDialog({ oeffnen, weiter } = {}) {
  const dialog = document.createElement("dialog");
  dialog.className = "einrichten dateidialog";
  dialog.setAttribute("aria-labelledby", "dateititel");
  dialog.innerHTML = `<h2 id="dateititel">${oeffnen ? "Mit Datei und Passwort öffnen" : "Zugangsdatei erstellen"}</h2>
    <p>${oeffnen ? "Wähle deine .romanzugang-Datei und gib das Passwort für diese Datei ein."
      : "Wähle ein eigenes Passwort mit mindestens 12 Zeichen, am besten mehrere zufällige Wörter. Es schützt deinen GitHub-Schlüssel in der Datei."}</p>
    <form method="post" autocomplete="off">
      ${oeffnen ? '<label>Zugangsdatei<input type="file" id="zugangsdatei" required></label>' : ""}
      <label>${oeffnen ? "Dateipasswort" : "Neues Dateipasswort"}
        <input type="password" id="dateipasswort" autocomplete="${oeffnen ? "off" : "new-password"}" required>
      </label>
      ${oeffnen ? "" : '<label>Passwort wiederholen<input type="password" id="wiederholung" autocomplete="new-password" required></label>'}
      <p class="problem" role="alert" hidden></p>
      <button class="btn primary" type="submit">${oeffnen ? "Roman öffnen" : "Datei herunterladen"}</button>
      <button class="btn" type="button">${weiter ? "Weiter zum Roman" : "Abbrechen"}</button>
    </form>
    <p class="hint">${oeffnen ? "Der Reader entschlüsselt die Datei auf diesem Gerät. Nur der Zugangsschlüssel geht an GitHub."
      : "Bewahre die Datei getrennt vom Passwort auf. Sie enthält keine Texte. Ein vergessenes Dateipasswort lässt sich nicht zurücksetzen."}</p>`;
  document.body.append(dialog);
  const form = $("form", dialog);
  const passwort = $("#dateipasswort", dialog);
  const ok = $("button[type=submit]", form);
  const schliessen = $("button[type=button]", form);
  const problem = $(".problem", form);
  function fehler(text) {
    problem.textContent = text;
    problem.hidden = false;
  }
  schliessen.onclick = () => dialog.close();
  dialog.onclose = () => {
    form.reset();
    dialog.remove();
    weiter?.();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (ok.disabled) return;
    if (!oeffnen) {
      if (passwort.value.trim().length < 12) return fehler("Bitte mindestens 12 Zeichen wählen.");
      if (passwort.value !== $("#wiederholung", form).value) return fehler("Die Passwörter stimmen nicht überein.");
    }
    ok.disabled = true;
    problem.hidden = true;
    try {
      if (oeffnen) {
        const token = await quelle.ausZugangsdatei($("#zugangsdatei", form).files[0], passwort.value);
        if (!dialog.open) return;
        dialog.close();
        oeffnen(token);
      } else {
        const datei = await quelle.zugangsdatei(passwort.value);
        if (!dialog.open) return;
        herunterladen(datei, "Roman.romanzugang");
        form.reset();
        form.replaceChildren(schliessen);
        $("p", dialog).textContent = "Prüfe, ob „Roman.romanzugang“ in deinen Downloads liegt. Zum Wiederöffnen wähle „Mit Datei und Passwort öffnen“.";
        if (!weiter) schliessen.textContent = "Fertig";
        schliessen.focus();
      }
    } catch {
      fehler(oeffnen ? "Die Datei ließ sich nicht öffnen. Prüfe die Datei und das Dateipasswort."
        : "Die Zugangsdatei ließ sich nicht erstellen. Dein Zugang im Reader bleibt erhalten.");
    } finally {
      ok.disabled = false;
    }
  };
  dialog.showModal();
}

function zeigeEinrichtung(meldung = "", { auswahl = [], frageRepo = false, schluessel = "" } = {}) {
  clearTimeout(pollTimer);
  closeInsp();
  setView("other");
  state.view = { mode: "other" };
  document.body.dataset.einrichten = "1";
  $("#ort").textContent = "";
  const repoFeld = auswahl.length
    ? `<label>Repository <select id="repo">${auswahl.map((r) => `<option>${escapeHtml(r)}</option>`).join("")}</select></label>`
    : frageRepo ? '<label>Repository <input type="text" id="repo" placeholder="name/repository" autocomplete="off" spellcheck="false"></label>' : "";
  doc.innerHTML = `<div class="einrichten">
    <h2>Den Roman hier öffnen</h2>
    ${frageRepo ? "" : `<div class="zugangswege">
      <button class="btn" type="button" id="datei-oeffnen">Mit Datei und Passwort öffnen</button>
      ${quelle.passwortmanager ? '<button class="btn" type="button" id="passwortmanager">Mit Passwortmanager öffnen</button>'
        : '<details><summary>Passwortmanager verwenden</summary><p class="hint">Dieser Browser lässt den Reader den Passwortmanager nicht direkt öffnen. Tippe ins Schlüsselfeld und wähle den gespeicherten Eintrag für diese Website. Du kannst den Schlüssel auch aus deinem Passwortmanager kopieren.</p></details>'}
    </div>
    <p>Keine Zugangsdatei und kein gespeicherter Schlüssel? <a href="${escapeHtml(quelle.schluesselLink)}" target="_blank" rel="noopener noreferrer">Schlüssel bei GitHub anlegen</a></p>`}
    <details>
      <summary>So richtest du den Zugang ein</summary>
      <ol>
        <li>Wähle bei GitHub unter <b>Repository access</b> zuerst <b>Only select repositories</b> und dann dein Roman-Repository.</li>
        <li>Klicke unten auf <b>Generate token</b> und kopiere den Schlüssel in das Feld unten.</li>
        <li>Wähle <b>Verbinden und sichern</b>. Lege ein Passwort für die Zugangsdatei fest und lade sie herunter.</li>
      </ol>
    </details>
    <form id="verbinden" method="post">
      <input type="text" name="username" autocomplete="username" value="${escapeHtml(quelle.zugangsname)}" hidden>
      <label for="schluessel">GitHub-Zugangsschlüssel</label>
      <input type="password" id="schluessel" name="password" autocomplete="current-password" placeholder="github_pat_…" required>
      ${repoFeld}
      <div class="zugangswege">
        <button class="btn" type="submit">Verbinden</button>
        <button class="btn primary" id="mit-sicherung" type="submit">Verbinden und sichern</button>
      </div>
    </form>
    <p class="problem" role="alert"${meldung ? "" : " hidden"}>${escapeHtml(meldung)}</p>
    <p class="hint">Der Reader merkt sich den Zugang in diesem Browser. „Verbinden und sichern“ speichert zusätzlich eine verschlüsselte Datei für die nächste Anmeldung.</p>
  </div>`;
  const form = $("#verbinden");
  const feld = $("#schluessel");
  const manager = $("#passwortmanager");
  const knoepfe = $$("button", doc);
  const sperren = (wert) => knoepfe.forEach((b) => { b.disabled = wert; });
  if (schluessel) feld.value = schluessel;
  async function verbinden(token, mitDatei = false) {
    sperren(true);
    const result = await quelle.verbinden(token, $("#repo")?.value || "");
    if (result.ok) {
      if (mitDatei) {
        feld.value = "";
        zugangsDialog({ weiter: () => location.reload() });
      } else location.reload();
      return;
    }
    zeigeEinrichtung(result.meldung, { ...result, schluessel: result.frageRepo ? token : "" });
  }
  $("#datei-oeffnen")?.addEventListener("click", () => zugangsDialog({ oeffnen: verbinden }));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (event.submitter?.disabled) return;
    if (event.submitter) event.submitter.textContent = "Verbinde …";
    verbinden(feld.value, event.submitter?.id === "mit-sicherung");
  });
  manager?.addEventListener("click", async () => {
    sperren(true);
    const token = await quelle.schluesselWaehlen().catch(() => null);
    if (token) return verbinden(token);
    sperren(false);
    const problem = $(".problem", doc);
    problem.textContent = "Kein Schlüssel ausgewählt. Du kannst ihn auch im Feld auswählen oder einfügen.";
    problem.hidden = false;
    feld.focus();
  });
}

insp.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-github]");
  if (!button) return;
  if (button.dataset.github === "datei") {
    zugangsDialog();
    return;
  }
  if (button.dataset.github === "merken") {
    button.disabled = true;
    try {
      await quelle.schluesselMerken();
      toast("Passwortmanager", `Bestätige die Rückfrage des Browsers oder prüfe, ob „${quelle.zugangsname}“ schon gespeichert ist.`, 10000);
    } catch {
      toast("Passwortmanager nicht erreichbar", "Dein Zugang im Reader bleibt erhalten. Prüfe, ob der Browser Passwörter speichern darf.", 10000);
    } finally {
      button.disabled = false;
    }
    return;
  }
  if (button.dataset.github === "abmelden") {
    const o = await quelle.aenderungen();
    if (o.hochladen.length) {
      toast("Erst hochladen", `${o.hochladen.length === 1 ? "Eine Änderung ist" : `${o.hochladen.length} Änderungen sind`} noch nicht auf GitHub.`, 8000);
      return;
    }
    if (!window.confirm("Den Zugang aus diesem Reader entfernen? Zugangsdateien und Einträge im Passwortmanager bleiben erhalten.")) return;
    quelle.abmelden();
    location.reload();
  }
});

// ------------------------------------------------------------------ Handy: eine Zeile oben, der Rest im Menü
// Auf schmalen Bildschirmen wandern Ansicht, Blättern, Suche, Schalter, Export ins Menü „⋯“. Es sind
// dieselben Bedienelemente wie am Laptop (nur woanders), damit es nur einen Reader gibt.

// Die Kopfleiste bleibt immer eine Zeile: Was nicht mehr hineinpasst, wandert ins Menü „⋯“ (bis zu dieser Breite).
const [HANDY, SCHMAL, MITTEL] = ["(max-width: 640px)", "(max-width: 1000px)", "(max-width: 1400px)"].map((q) => window.matchMedia(q));
const MENU_TEILE = [["#views", "ansicht", HANDY], ["#vor", "ansicht", HANDY], ["#weiter", "ansicht", HANDY], ["#suche", "suche", SCHMAL],
  ["#toggles", "anzeige", MITTEL], ["#btn-schreibtisch", "mehr", MITTEL], ["#btn-export", "mehr", MITTEL]];
const platzhalter = new Map();

function layoutAnpassen() {
  const handy = istHandy();
  document.body.classList.toggle("handy", handy);
  const menu = $("#menu");
  document.body.classList.toggle("mit-menu", MITTEL.matches);
  for (const [sel, gruppe, bis] of MENU_TEILE) {
    const el = $(sel);
    if (!el) continue;
    const insMenue = bis.matches;
    if (insMenue && !platzhalter.has(sel)) {
      const marke = document.createComment(sel);
      el.before(marke);
      platzhalter.set(sel, marke);
      $(`.menu-gruppe[data-g="${gruppe}"]`, menu).append(el);
    } else if (!insMenue && platzhalter.has(sel)) {
      platzhalter.get(sel).replaceWith(el);
      platzhalter.delete(sel);
    }
  }
  menuZu();
  hdrHeight();
  leistePlatz();
}

function menuZu() {
  $("#menu").hidden = true;
  $("#btn-menu").setAttribute("aria-expanded", "false");
}

function menuUmschalten() {
  const auf = $("#menu").hidden;
  $("#menu").hidden = !auf;
  $("#btn-menu").setAttribute("aria-expanded", String(auf));
  if (auf) closeInsp();
}

// ------------------------------------------------------------------ Bedienelemente

/** Ränder von Inhaltsverzeichnis und Fenster unten rechts: ziehen, Doppelklick = wieder von selbst. */
function wireRaender() {
  const masse = store.get("fenster", {}) || {};
  const wurzel = document.documentElement.style;
  const nutze = () => {
    for (const [name, wert] of [["--toc", masse.toc], ["--insp-b", masse.inspB], ["--insp-h", masse.inspH], ["--insp-max", masse.inspH && "calc(100dvh - 5rem)"]]) {
      if (wert) wurzel.setProperty(name, typeof wert === "number" ? `${wert}px` : wert);
      else wurzel.removeProperty(name);
    }
  };
  const merke = () => store.set("fenster", masse);
  const setze = (feld) => (px) => {
    masse[feld] = px ? Math.round(px) : null;
    nutze();
  };
  nutze();
  rand(tocPanel, { an: document.body, seite: "rechts", name: "Breite des Inhalts", min: 200, max: () => Math.min(620, window.innerWidth * 0.6), wert: () => tocPanel.offsetWidth, setze: setze("toc"), merke })
    .classList.add("toc-griff");
  rand(insp, { seite: "links", name: "Breite des Fensters", min: 280, max: () => Math.min(900, window.innerWidth - 32), wert: () => insp.offsetWidth, setze: setze("inspB"), merke });
  rand(insp, { seite: "oben", name: "Höhe des Fensters", min: 160, max: () => window.innerHeight - 80, wert: () => insp.offsetHeight, setze: setze("inspH"), merke });
}

function wireUi() {
  baueLeiste();
  wireRaender();
  $("#views").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    go(`${button.dataset.view}/${currentEntryId()}`);
  });
  karte = karteEinrichten($("#karte"), $("#karte-leiste"), {
    quelle: () => quelle,
    store,
    uid,
    toast,
    istHandy,
    kapitel: () => state.book?.entries || [],
    kopieren: toClipboard,
    herunterladen,
    rueckgaengig,
    leseKapitel: (id) => go(`${state.entriesById.has(String(id)) ? "kapitel" : "zettel"}/${id}`),
    neuerSchritt: (schritt) => {
      verlauf.neu(schritt);
      zeigeVerlaufKnoepfe();
    },
    schrittMerken: () => verlauf.merken(),
    zustand: () => {
      zeigeStatus();
    },
    antwort: (result) => {
      if (result.git) updateGit(result.git);
      if (result.bearbeitung) updateEditStatus(result.bearbeitung);
    },
    sucheZu: () => { searchInput.value = ""; },
    ort: (name) => { if (state.view?.mode === "karte") $("#ort").textContent = name; },
  });
  $("#btn-karte").addEventListener("click", () => {
    if (state.view?.mode !== "karte") go(`karte/${currentEntryId()}`);
    else go(`${store.get("position", null)?.mode === "gesamt" ? "gesamt" : "kapitel"}/${currentEntryId()}`);
  });
  $("#toggles").addEventListener("change", (event) => {
    const box = event.target;
    if (!box.dataset.t) return;
    settings[box.dataset.t] = box.checked;
    saveSettings();
    applySettings();
    if (box.dataset.t === "szenen") {
      state.wholeKey = null;
      refreshView();
    } else if (box.dataset.t === "nummern") {
      nummernSicht.disconnect();
      sichtbar.clear();
      nummernAlle();
    }
  });
  $("#inhalt-knopf").addEventListener("click", () => setTocOpen(!tocOpen()));
  inhaltWischen();
  $("#vor").addEventListener("click", () => navigate(-1));
  $("#weiter").addEventListener("click", () => navigate(1));
  $("#btn-sichern").addEventListener("click", statusKlick);
  $("#btn-export").addEventListener("click", exportOeffnen);
  // Rückgängig/Wiederholen oben: nehmen dem Feld die Schreibmarke nicht (die Eingabe läuft weiter)
  for (const button of $$("header.bar [data-act]")) button.addEventListener("mousedown", (event) => event.preventDefault());
  $("header.bar").addEventListener("click", (event) => {
    const act = event.target.closest("[data-act]")?.dataset.act;
    if (act === "zurueck") rueckgaengig(true);
    else if (act === "wieder") rueckgaengig(false);
  });
  $("#btn-menu").addEventListener("click", menuUmschalten);
  $("#menu").addEventListener("click", (event) => {
    // Eine Wahl im Menü schließt es (außer Schalter und Suchfeld)
    if (event.target.closest("button") && !event.target.closest("#toggles")) setTimeout(menuZu, 0);
  });
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!$("#menu").hidden && !target.closest?.("#menu, #btn-menu")) menuZu();
    // In schmalen Fenstern liegt das Inhaltsverzeichnis über dem Text: ein Tipp daneben schließt es
    if (tocSchwebt() && tocOpen() && target.isConnected && !target.closest?.("#inhalt, #inhalt-knopf")) setTocOpen(false);
  });
  for (const breite of [HANDY, SCHMAL, MITTEL]) breite.addEventListener("change", layoutAnpassen);
  window.visualViewport?.addEventListener("resize", () => { leistePlatz(); markeSichtbar(); });
  window.visualViewport?.addEventListener("scroll", leistePlatz);
  layoutAnpassen();
  zeigeVerlaufKnoepfe();

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if (target.closest?.(".dateidialog")) return;
    const taste = (event.key || "").toLowerCase();
    // Strg+Z / Strg+Y auch außerhalb der Felder (in einem Feld fängt der Reader sie schon ab)
    if (!event.defaultPrevented && (event.ctrlKey || event.metaKey) && !event.altKey && (taste === "z" || taste === "y")
        && !target.closest?.(".ed") && !target.matches?.("input, textarea, select")) {
      event.preventDefault();
      rueckgaengig(taste === "z" && !event.shiftKey);
      return;
    }
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") {
      closeInsp();
      menuZu();
      karte.tafelZu();
    }
    if (target.closest?.(".ed") || target.matches?.("input, textarea, select")) return;
    if (event.key === "ArrowLeft" && state.view?.mode === "kapitel") { navigate(-1); event.preventDefault(); }
    else if (event.key === "ArrowRight" && state.view?.mode === "kapitel") { navigate(1); event.preventDefault(); }
    else if (event.key === "/") { event.preventDefault(); searchInput.focus(); searchInput.select(); }
  });
  window.addEventListener("hashchange", () => route());
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    hdrHeight();
    leistePlatz();
    applySettings();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(nummernSichtbare, 250);
  });
  document.fonts?.ready?.then(() => nummernSichtbare());
}

// ------------------------------------------------------------------ Start

async function init() {
  wireUi();
  applySettings();
  quelle = await waehleQuelle();
  if (LOKALER_RECHNER) { // für die Tests
    window.romanQuelle = quelle;
    window.romanPruefen = () => poll();
  }
  if (quelle.modus === "github") document.body.classList.add("unterwegs");
  // Der Stand ändert sich auch ohne Abfrage (Hochladen fertig, Verbindung weg): dann gleich zeigen
  quelle.beobachten?.((z) => {
    if (z.git) state.git = z.git;
    if (z.bearbeitung) updateEditStatus(z.bearbeitung);
    else zeigeStatus();
  });
  zeigeStatus();
  // Unterwegs: die Seite selbst bleibt auch ohne Netz zu öffnen (sw.js legt sie im Browser ab)
  starteServiceWorker();
  if (!(await quelle.bereit())) {
    zeigeEinrichtung();
    return;
  }
  try {
    // Unterwegs braucht das Material eigene Downloads – das Inhaltsverzeichnis bekommt es nach.
    await Promise.all([loadBook(), quelle.modus === "lokal" ? loadMaterial() : null]);
  } catch (err) {
    if (err?.zugang) {
      zeigeEinrichtung(err.message);
      return;
    }
    const neu = quelle.modus === "github" ? ' <button class="btn" type="button" id="neu-einrichten">Zugang neu einrichten</button>' : "";
    doc.innerHTML = `<p class="leer">Der Roman ließ sich nicht laden: ${escapeHtml(err.message)} <button class="btn" type="button" id="neu-laden">Noch einmal versuchen</button>${neu}</p>`;
    $("#neu-laden").addEventListener("click", () => location.reload());
    $("#neu-einrichten")?.addEventListener("click", () => zeigeEinrichtung());
    if (quelle.modus === "lokal") schedulePoll();
    return;
  }
  if (quelle.modus !== "lokal") loadMaterial();
  await rettungEinspielen({ spaeterSenden: Boolean(quelle.modus === "github" && quelle.gitZustand?.().prueft) });
  await route();
  document.body.dataset.bereit = "1";
  poll();
}

export const bereit = init();
