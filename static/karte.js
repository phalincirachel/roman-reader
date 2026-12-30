// Die Karte: jede Figur eine Linie von oben nach unten, daran die Plotpunkte der Kapitel.
//
// Breite Bildschirme: eine Spalte je Figur (breit mit Titeln, schmal nur mit Punkten), links die Kapitel,
// rechts die Tafel zum Schreiben. Handy: die Linien als schmales Bündel links, die Punkte untereinander,
// die Tafel als Blatt von unten. Daten und Regeln: karte-daten.js, Speichern: karte-ablage.js.

import * as K from "./karte-daten.js";
import { KarteAblage } from "./karte-ablage.js";

const pfad = (d) => `<path d="${d}"/>`;
const kreis = (x, y, r = 2) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const ICON = {
  ebenen: pfad("M12 3.5 3.5 8 12 12.5 20.5 8 12 3.5ZM3.5 12 12 16.5 20.5 12M3.5 16 12 20.5 20.5 16"),
  gabel: pfad("M12 21v-6.5c0-4-6-3.5-6-8M12 14.5c0-4 6-3.5 6-8") + kreis(6, 4.5) + kreis(18, 4.5),
  aenderungen: pfad("M6 3.5h8.5L18.5 7.5v13H6zM9.3 10.5h6M12.3 7.5v6M9.3 17h6"),
  texte: pfad("M4 6h16M4 11h16M4 16h10"),
  plus: pfad("M12 5v14M5 12h14"),
  zu: pfad("M6 6l12 12M18 6 6 18"),
  zurueck: pfad("M14.5 5.5 8 12l6.5 6.5"),
  korb: pfad("M4.5 6.5h15M9.5 6V4h5v2M6.5 6.5l1 13.5h9l1-13.5M10 10.5v6M14 10.5v6"),
  buch: pfad("M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5ZM12 6.5V20"),
  haken: pfad("m5 12.5 4.5 4.5L19 7.5"),
  schere: `<circle cx="6" cy="6.5" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/>${pfad("M8.2 8 20 17M8.2 16 20 7")}`,
  auf: pfad("M12 19V5.5M6 11l6-6 6 6"),
  ab: pfad("M12 5v13.5M6 13l6 6 6-6"),
  auge: `${pfad("M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z")}<circle cx="12" cy="12" r="2.8"/>`,
  augezu: pfad("M4 4l16 16M9.5 5.9A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6 7.8A17 17 0 0 0 2.5 12S6 18.5 12 18.5c1.5 0 2.9-.4 4.1-1"),
  breit: pfad("M9 7l-5 5 5 5M15 7l5 5-5 5"),
  schmal: pfad("M4 7l5 5-5 5M20 7l-5 5 5 5"),
  stern: pfad("m12 4 2.4 5.1 5.6.7-4.1 3.8 1.1 5.5L12 16.4l-5 2.7 1.1-5.5L4 9.8l5.6-.7z"),
  kopieren: `<rect x="4" y="4" width="11" height="11" rx="2"/><rect x="9" y="9" width="11" height="11" rx="2"/>`,
  laden: pfad("M12 4v11M7 10.5l5 5 5-5M5 20h14"),
  einlesen: pfad("M12 15.5V4.5M7 9l5-5 5 5M5 20h14"),
  zuruecknehmen: pfad("M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"),
  wende: pfad("M12 4l8 8-8 8-8-8z"),
  tod: pfad("M12 3.5v17M7 8.5h10"),
  person: `<circle cx="12" cy="8" r="3.6"/>${pfad("M5 20c.6-4 3.3-6 7-6s6.4 2 7 6")}`,
  ort: `${pfad("M12 21s6.5-6.2 6.5-11A6.5 6.5 0 0 0 5.5 10c0 4.8 6.5 11 6.5 11Z")}<circle cx="12" cy="10" r="2.3"/>`,
};
const icon = (name) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${ICON[name]}</svg>`;

const SPALTE = { kapitel: 214, breit: 156, schmal: 21, astBreit: 11, astSchmal: 7, x0Breit: 13, x0Schmal: 10 };
const HANDY_BREITE = 78;

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Richtet die Karte in `wurzel` ein. `h` verbindet sie mit dem Reader:
 *   quelle(), store, uid(), toast(), kopieren(text), herunterladen(blob, name), kapitel(), istHandy(),
 *   leseKapitel(id), rueckgaengig(zurueck), neuerSchritt(schritt), schrittMerken(), zustand(), antwort(result), sucheZu()
 */
export function karteEinrichten(wurzel, h) {
  const $ = (sel, root = wurzel) => root.querySelector(sel);
  const $$ = (sel, root = wurzel) => [...root.querySelectorAll(sel)];

  wurzel.innerHTML = `<div class="k-feld" tabindex="-1"></div>
    <aside class="k-tafel" hidden aria-label="Einzelheiten"></aside>
    <div class="k-tipp" hidden role="tooltip"></div>`;
  const feld = $(".k-feld");
  const tafel = $(".k-tafel");
  const tipp = $(".k-tipp");

  const ansicht = { figuren: {}, straenge: {}, staende: {}, teile: {}, orte: true, chronik: true, texte: false, nur: [],
    ...h.store.get("karte.ansicht", {}) };
  const ansichtMerken = () => h.store.set("karte.ansicht", ansicht);

  let aktiv = false;
  let m = null; // Modell der Karte (karte-daten.js)
  let bild = null; // was gerade gezeichnet ist: Spalten, Lage der Punkte
  let blatt = null; // die offene Tafel { art, id }
  let stapel = []; // Tafeln, zu denen „zurück“ führt
  let auswahl = null; // gewählter Punkt
  let frage = ""; // Suche
  let gesucht = null; // Treffer der Suche
  let tippSchritt = null; // läuft gerade eine Eingabe, wächst ihr Schritt im Verlauf mit

  const ablage = new KarteAblage({
    quelle: h.quelle,
    store: h.store,
    uid: h.uid,
    zustand: () => h.zustand(),
    antwort: (result) => h.antwort(result),
    geaendert: () => { // von anderswo kam etwas dazu
      zeichnen();
      tafelZeichnen();
    },
  });
  const satz = (key) => ablage.saetze.get(key) || null;

  // ---------------------------------------------------------------- Ändern (mit Verlauf)

  function aendern(liste, { tippt = "", titel = "" } = {}) {
    const echt = liste.map(([key, neu]) => [key, neu, satz(key)]).filter(([, neu, alt]) => (neu ? K.zeile(neu) : "") !== (alt ? K.zeile(alt) : ""));
    if (!echt.length) return;
    const alt = echt.map(([key, , a]) => [key, a ? K.zeile(a) : null]);
    const neu = echt.map(([key, n]) => [key, n ? K.zeile(n) : null]);
    const name = titel || nameVon(echt[0][1] || echt[0][2]);
    if (tippt && tippSchritt?.feld === tippt && Date.now() - tippSchritt.zeit < 4000) {
      tippSchritt.schritt.neu = JSON.stringify(neu);
      tippSchritt.schritt.titel = name;
      tippSchritt.zeit = Date.now();
    } else {
      schrittBeenden();
      const schritt = { art: "karte", titel: name, alt: JSON.stringify(alt), neu: JSON.stringify(neu) };
      h.neuerSchritt(schritt);
      if (tippt) tippSchritt = { feld: tippt, schritt, zeit: Date.now() };
    }
    ablage.setze(echt.map(([key, n]) => [key, n]), { sofort: false });
    if (tippt) zeichnenBald();
    else {
      zeichnen();
      tafelZeichnen();
    }
  }

  function schrittBeenden() {
    if (!tippSchritt) return;
    tippSchritt = null;
    h.schrittMerken();
  }

  /** Rückgängig oder Wiederholen eines Schritts. Ergebnis: Meldung, wenn es nicht geht. */
  async function schrittAnwenden(schritt, zurueck) {
    schrittBeenden();
    if (!ablage.geladen) await ablage.laden();
    const von = new Map(JSON.parse(zurueck ? schritt.neu : schritt.alt));
    const nach = new Map(JSON.parse(zurueck ? schritt.alt : schritt.neu));
    const liste = [];
    let ziel = null;
    for (const [key, z] of nach) {
      const da = satz(key);
      const vorher = von.get(key) ? JSON.parse(von.get(key)) : null;
      const soll = z ? JSON.parse(z) : null;
      if (!soll && da && vorher && K.zeile(da) !== K.zeile(vorher)) return "Der Eintrag wurde inzwischen anderswo geändert.";
      liste.push([key, da && vorher && soll ? K.mischen(vorher, da, soll) : soll]);
      ziel ??= soll && !soll.weg ? key : null;
    }
    ablage.setze(liste);
    zeichnen();
    if (blatt && !satzZu(blatt)) tafelZu();
    else tafelZeichnen();
    if (aktiv && ziel?.startsWith("punkt:")) zeigePunkt(ziel.slice(6), { nurWennNoetig: true });
    return null;
  }

  const nameVon = (s) => (s ? (s.t === "kapitel" ? m?.zeilen.get(s.id)?.name : s.titel || s.name || s.kurz) || "Karte" : "Karte");
  const feldSetzen = (key, felder, extra) => aendern([[key, K.setzeAlle(satz(key), felder)]], extra);
  const neueId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`;

  // ---------------------------------------------------------------- Was ist zu sehen?

  function modusVon(figur, gruppe) {
    const eigen = ansicht.figuren[figur.id];
    if (eigen) return eigen;
    return gruppe?.offen && !figur.schmal ? "breit" : "schmal";
  }

  const strangAus = (id) => ansicht.straenge[id] === "aus";
  const standAus = (stand) => ansicht.staende[stand] === "aus";
  const punktZeigen = (p) => !(p.strang && strangAus(p.strang)) && !standAus(p.stand || "plan");
  const teilZu = (teil) => ansicht.teile[teil.id] ?? (h.istHandy() ? !ersterOffen(teil) : false);

  /** Handy: anfangs ist nur der Teil offen, der in der Datei als offen steht. */
  function ersterOffen(teil) {
    const angaben = satz(`teil:${teil.id}`);
    return Boolean(angaben?.offen) || !m.teile.some((t) => satz(`teil:${t.id}`)?.offen);
  }

  const kapitelZeigen = (k) => ansicht.chronik || !k.jahr || k.jahr >= chronikEnde();
  /** Kapitel vor dem Jahr, in dem der Roman beginnt, gehören zur Chronik (steht in der Kopfzeile der Datei). */
  const chronikEnde = () => ablage.kopf?.ab || 0;

  function modellBauen() {
    m = K.modell(ablage.saetze.values(), h.kapitel());
  }

  function wegName(ref) {
    const [id, weg] = ref.split("/");
    return m.wahlen.get(id)?.wege?.find((w) => w.id === weg)?.name || "";
  }

  /** Unter welcher Figur steht ein Punkt? Führt eine ausgeblendete Figur, rückt die nächste sichtbare nach. */
  function spaltenBauen() {
    const handy = h.istHandy();
    const nur = handy ? ansicht.nur.filter((id) => m.figuren.has(id)) : [];
    const spalten = new Map();
    const gruppen = [];
    for (const g of m.gruppen) {
      const liste = [];
      for (const f of g.figuren) {
        const modus = modusVon(f, g);
        if (modus === "aus" || (nur.length && !nur.includes(f.id))) continue;
        const spalte = { f, modus, punkte: [], hell: f.farbe || "#777777", dunkel: K.dunkleFarbe(f.farbe) };
        spalten.set(f.id, spalte);
        liste.push(spalte);
      }
      if (liste.length) gruppen.push({ g, spalten: liste });
    }
    const zu = new Map();
    for (const teil of m.teile) {
      for (const k of teil.kapitel) {
        if (!kapitelZeigen(k)) continue;
        for (const p of k.punkte) {
          if (!punktZeigen(p)) continue;
          const wer = (p.figuren || []).find((id) => spalten.has(id));
          if (!wer) continue;
          zu.set(p.id, wer);
          spalten.get(wer).punkte.push(p);
        }
      }
    }
    const mitAesten = !handy || nur.length;
    for (const s of spalten.values()) {
      const linien = K.aeste(s.punkte, { schluessel: schluesselVon, variante: (p) => K.istOffen(p, m.wahlen),
        max: s.modus === "breit" || handy ? 3 : 2 });
      s.aeste = mitAesten ? linien.aeste : new Map();
      s.spuren = Math.max(0, ...[...s.aeste.values()].map((a) => a.spur));
      s.spur = (p) => s.aeste.get(schluesselVon(p))?.spur || 0;
      // Wo ein Konflikt dieser Figur beginnt, steht sein Name
      s.beginn = new Map();
      for (const key of [linien.stamm, ...s.aeste.keys()].filter(Boolean)) {
        const erster = s.punkte.find((p) => schluesselVon(p) === key);
        s.beginn.set(erster.id, key.includes("/") ? wegName(key) : m.straenge.get(key)?.name || "");
      }
    }
    return { spalten, gruppen, zu, handy, nur };
  }

  // ---------------------------------------------------------------- Zeichnen

  let zeichnenTimer = null;
  function zeichnenBald() {
    clearTimeout(zeichnenTimer);
    zeichnenTimer = setTimeout(zeichnen, 220);
  }

  function zeichnen() {
    clearTimeout(zeichnenTimer);
    if (!aktiv || !ablage.geladen) return;
    const anker = ankerMerken();
    modellBauen();
    bild = spaltenBauen();
    gesucht = frage ? new Set(K.sucheIn(m, frage).map((p) => p.id)) : null;
    wurzel.classList.toggle("k-handy", bild.handy);
    wurzel.classList.toggle("k-mit-text", ansicht.texte);
    wurzel.classList.toggle("k-buendel", bild.handy && !bild.nur.length);
    wurzel.classList.toggle("k-einzeln", bild.handy && bild.nur.length === 1);
    tippZu();
    if (bild.handy) handyZeichnen();
    else spaltenZeichnen();
    linienZeichnen();
    fokusZeigen();
    ankerHalten(anker);
  }

  /** Das oberste sichtbare Kapitel bleibt beim Neuzeichnen an seiner Stelle. */
  function ankerMerken() {
    const oben = feld.getBoundingClientRect().top + ($(".k-kopf", feld)?.offsetHeight || 0);
    for (const z of $$("[data-anker]", feld)) {
      const r = z.getBoundingClientRect();
      if (r.bottom > oben + 4) return { id: z.dataset.anker, top: r.top };
    }
    return null;
  }

  function ankerHalten(anker) {
    if (!anker) return;
    const z = feld.querySelector(`[data-anker="${CSS.escape(anker.id)}"]`);
    if (z) feld.scrollTop += z.getBoundingClientRect().top - anker.top;
  }

  const farbe = (s) => `--h:${esc(s.hell)};--d:${esc(s.dunkel)}`;
  const farbeVon = (id) => {
    const f = m.figuren.get(id);
    return `--h:${esc(f?.farbe || "#777777")};--d:${esc(K.dunkleFarbe(f?.farbe))}`;
  };
  const kurz = (id) => m.figuren.get(id)?.kurz || m.figuren.get(id)?.name || "?";
  const taste = (act, name, titel, attr = "") => `<button type="button" class="k-taste" data-act="${act}" title="${esc(titel)}" aria-label="${esc(titel)}" ${attr}>${icon(name)}</button>`;

  /** Offene Orte und Varianten, die noch zu entscheiden sind. */
  function offeneFragen() {
    const wahlen = [...m.wahlen.values()].filter((w) => !w.gewaehlt && (w.wege || []).filter((x) => !x.weg).length > 1);
    const orte = m.punkte.filter((p) => p.orte?.length);
    return { wahlen, orte, zahl: wahlen.length + orte.length };
  }

  function werkzeug() {
    const fragen = offeneFragen().zahl;
    const neu = K.aenderungen(ablage.saetze.values()).length;
    const zahl = (n) => (n ? `<span class="k-zahl">${n}</span>` : "");
    return `<div class="k-werkzeug" role="toolbar" aria-label="Karte">`
      + taste("ebenen", "ebenen", "Figuren und Konflikte ein- und ausblenden")
      + taste("texte", "texte", "Texte an den Punkten", `aria-pressed="${ansicht.texte}"`)
      + `<button type="button" class="k-taste" data-act="fragen" title="Offene Entscheidungen" aria-label="Offene Entscheidungen (${fragen})">${icon("gabel")}${zahl(fragen)}</button>`
      + `<button type="button" class="k-taste" data-act="aenderungen" title="Änderungen und Export" aria-label="Änderungen und Export (${neu})">${icon("aenderungen")}${zahl(neu)}</button>`
      + `<button type="button" class="k-taste k-neu" data-act="neu" title="Neuer Punkt" aria-label="Neuer Punkt">${icon("plus")}</button></div>`;
  }

  function knoten(p, { geist = false, klein = false } = {}) {
    const art = geist ? "geist" : p.tod ? "tod" : p.stand || "plan";
    return `<i class="k-knoten ${art}${p.wende && !geist ? " wende" : ""}${klein ? " klein" : ""}" aria-hidden="true">${p.tod && !geist ? "†" : ""}</i>`;
  }

  const beschriftung = (p, k) => `${(p.figuren || []).map(kurz).join(", ")}: ${p.titel || "ohne Titel"} (${k.name})`;

  function punktHtml(p, k, spalte, { geist = null } = {}) {
    const spur = geist ? 0 : spalte.spur(p);
    const mit = (p.figuren || []).filter((id) => id !== spalte.f.id);
    const klassen = `k-punkt${geist ? " k-geist" : ""}${K.istOffen(p, m.wahlen) ? " k-offen" : ""}${p.wende ? " k-wende" : ""}`;
    const daten = geist ? `data-punkt="${esc(p.id)}" data-geist="${esc(k.id)}"` : `data-punkt="${esc(p.id)}"`;
    return `<div class="${klassen}" ${daten} role="button" tabindex="0" style="--s:${spur}" aria-label="${esc(beschriftung(p, k))}">`
      + knoten(p, { geist: Boolean(geist) })
      + `<span class="k-inhalt">${geist || !spalte.beginn.get(p.id) ? "" : `<span class="k-astname">${esc(spalte.beginn.get(p.id))}</span>`}<span class="k-titel">${esc(p.titel) || "…"}</span>`
      + (mit.length && !geist ? `<span class="k-mitfiguren">${mit.map((id) => `<i class="kf" style="${farbeVon(id)}"></i>`).join("")}</span>` : "")
      + (p.text && !geist ? `<span class="k-text">${esc(p.text)}</span>` : "")
      + "</span>"
      + (geist ? `<span class="k-schnell"><button type="button" data-act="festlegen" data-ort="${esc(k.id)}" title="Hier festlegen" aria-label="Hier festlegen">${icon("haken")}</button>`
        + `<button type="button" data-act="kappen" data-ort="${esc(k.id)}" title="Diesen Ort streichen" aria-label="Diesen Ort streichen">${icon("schere")}</button></span>` : "")
      + "</div>";
  }

  /** Punkte und mögliche Orte eines Kapitels, nach Spalten. */
  function zellen(k) {
    const aus = new Map();
    const dazu = (id, eintrag) => {
      if (!aus.has(id)) aus.set(id, []);
      aus.get(id).push(eintrag);
    };
    for (const p of k.punkte) if (bild.zu.has(p.id)) dazu(bild.zu.get(p.id), { p });
    if (ansicht.orte) {
      for (const { punkt: p, ort } of k.geister) {
        const wer = bild.zu.get(p.id) || (p.figuren || []).find((id) => bild.spalten.has(id));
        if (wer && punktZeigen(p)) dazu(wer, { p, geist: ort });
      }
    }
    return aus;
  }

  function spaltenZeichnen() {
    let x = SPALTE.kapitel;
    for (const g of bild.gruppen) {
      g.x = x;
      for (const s of g.spalten) {
        const breit = s.modus === "breit";
        s.x = x;
        s.ast = breit ? SPALTE.astBreit : SPALTE.astSchmal;
        s.x0 = breit ? SPALTE.x0Breit : SPALTE.x0Schmal;
        s.w = (breit ? SPALTE.breit : SPALTE.schmal) + s.ast * s.spuren;
        x += s.w;
      }
      x += 10; // Luft zwischen den Gruppen
      g.w = x - g.x - 10;
    }
    const breite = x + 24;
    const namen = bild.gruppen.flatMap((g) => g.spalten).map((s) => `<div class="k-name kf ${s.modus}" data-figur="${esc(s.f.id)}" style="left:${s.x}px;width:${s.w}px;${farbe(s)}">`
      + `<button type="button" class="k-namensknopf" data-act="figur" title="${esc(s.f.name)}"><i></i><span>${esc(s.f.kurz || s.f.name)}</span></button>`
      + `<button type="button" class="k-breite" data-act="modus" title="${s.modus === "breit" ? "Schmal" : "Breit"}" aria-label="${esc(s.f.kurz)}: ${s.modus === "breit" ? "schmal" : "breit"}">${icon(s.modus === "breit" ? "schmal" : "breit")}</button></div>`).join("");
    const gruppen = bild.gruppen.map((g) => {
      const auf = g.spalten.some((s) => s.modus === "breit");
      return `<button type="button" class="k-gruppe${g.w < 60 ? " eng" : ""}" data-act="gruppe" data-gruppe="${esc(g.g.id)}" aria-expanded="${auf}" title="${esc(g.g.name)}: ${auf ? "schmal" : "breit"}" style="left:${g.x}px;width:${g.w}px"><span>${esc(g.g.name)}</span></button>`;
    }).join("");
    const teile = m.teile.map((teil) => {
      const zu = teilZu(teil);
      const kapitel = teil.kapitel.filter(kapitelZeigen);
      if (!kapitel.length) return "";
      return `<section class="k-teil${zu ? " zu" : ""}" data-teil="${esc(teil.id)}">`
        + `<div class="k-teilkopf" data-anker="teil-${esc(teil.id)}"><button type="button" data-act="teil" aria-expanded="${!zu}"><i class="k-winkel"></i>${esc(teil.name)}</button></div>`
        + (zu ? "" : kapitel.map((k) => zeileHtml(k)).join("")) + "</section>";
    }).join("");
    feld.innerHTML = `<div class="k-karte" style="width:${breite}px">
      <div class="k-kopf"><div class="k-ecke">${werkzeug()}</div>${gruppen}${namen}</div>
      <div class="k-plan"><svg class="k-linien" aria-hidden="true"></svg>${teile}<button type="button" class="k-hier" data-act="hier" hidden title="Neuer Punkt" aria-label="Neuer Punkt an dieser Stelle">${icon("plus")}</button></div></div>`;
  }

  function zeileHtml(k) {
    const nach = zellen(k);
    let ende = SPALTE.kapitel;
    const felder = [];
    for (const s of bild.spalten.values()) {
      const inhalt = nach.get(s.f.id);
      if (!inhalt) continue;
      felder.push(`<div class="k-zelle kf ${s.modus}" data-figur="${esc(s.f.id)}" style="margin-left:${s.x - ende}px;width:${s.w}px;--x0:${s.x0}px;--ast:${s.ast}px;--spuren:${s.spuren};${farbe(s)}">`
        + `${inhalt.map(({ p, geist }) => punktHtml(p, k, s, { geist })).join("")}</div>`);
      ende = s.x + s.w;
    }
    const chronik = k.jahr && k.jahr < chronikEnde();
    return `<div class="k-zeile${chronik ? " k-chronik" : ""}" data-kap="${esc(k.id)}" data-anker="${esc(k.id)}">`
      + `<div class="k-kap"><button type="button" class="k-kapname" data-act="kapitel"><span class="k-kapt">${esc(k.name)}</span><small>${esc(k.zeit)}</small></button>`
      + `${k.satz?.kern ? `<p class="k-kern">${esc(k.satz.kern)}</p>` : ""}${k.satz?.notiz ? `<p class="k-kern k-notiz">${esc(k.satz.notiz)}</p>` : ""}</div>${felder.join("")}</div>`;
  }

  // -- Handy

  function handySpuren() {
    const spalten = [...bild.spalten.values()];
    const folge = new Map(m.kapitel.filter(kapitelZeigen).map((k, i) => [k.id, i]));
    const bereich = new Map();
    const merke = (id, i) => {
      if (!bild.spalten.has(id) || i === undefined) return;
      const b = bereich.get(id) || [i, i];
      bereich.set(id, [Math.min(b[0], i), Math.max(b[1], i)]);
    };
    for (const p of m.punkte) if (punktZeigen(p)) for (const id of p.figuren || []) merke(id, folge.get(p.ort));
    const enden = [];
    for (const s of spalten) {
      const b = bereich.get(s.f.id);
      if (!b) continue;
      let spur = bild.nur.length ? -1 : enden.findIndex((e) => e < b[0]);
      if (spur < 0) spur = enden.push(-1) - 1;
      enden[spur] = b[1];
      s.platz = spur;
    }
    const aeste = spalten.reduce((n, s) => n + s.spuren, 0);
    const abstand = Math.min(14, (HANDY_BREITE - 14) / Math.max(1, enden.length - 1 + aeste * 0.8));
    let versatz = 0;
    for (const s of spalten) {
      s.x = 0;
      s.ast = abstand * 0.8;
      s.x0 = 12 + (s.platz ?? 0) * abstand + versatz;
      if (bild.nur.length) versatz += s.spuren * s.ast;
    }
    bild.abstand = abstand;
    return Math.ceil(Math.max(28, 12 + (enden.length - 1) * abstand + versatz + 13));
  }

  function handyZeichnen() {
    const rand = handySpuren();
    const chips = m.gruppen.flatMap((g) => g.figuren.filter((f) => modusVon(f, g) !== "aus")).map((f) => {
      const an = ansicht.nur.includes(f.id);
      return `<button type="button" class="k-chip kf" data-act="nur" data-figur="${esc(f.id)}" aria-pressed="${an}" style="${farbeVon(f.id)}"><i></i>${esc(f.kurz || f.name)}</button>`;
    }).join("");
    const teile = m.teile.map((teil) => {
      const zu = teilZu(teil);
      const kapitel = teil.kapitel.filter(kapitelZeigen);
      if (!kapitel.length) return "";
      return `<section class="k-teil${zu ? " zu" : ""}" data-teil="${esc(teil.id)}">`
        + `<div class="k-teilkopf" data-anker="teil-${esc(teil.id)}"><button type="button" data-act="teil" aria-expanded="${!zu}"><i class="k-winkel"></i>${esc(teil.name)}</button></div>`
        + (zu ? "" : kapitel.map((k) => handyKapitel(k)).join("")) + "</section>";
    }).join("");
    const chipsLinks = $(".k-chips", feld)?.scrollLeft || 0;
    feld.innerHTML = `<div class="k-karte" style="--rand:${rand}px">
      <div class="k-kopf">${werkzeug()}<div class="k-chips">${chips}</div></div>
      <div class="k-plan"><svg class="k-linien" aria-hidden="true"></svg>${teile}</div></div>`;
    $(".k-chips", feld).scrollLeft = chipsLinks;
  }

  function handyKapitel(k) {
    const eintraege = [];
    for (const [id, liste] of zellen(k)) for (const e of liste) eintraege.push({ ...e, s: bild.spalten.get(id) });
    if (bild.nur.length && !eintraege.length) return "";
    eintraege.sort((a, b) => Boolean(a.geist) - Boolean(b.geist) || (a.p.rang ?? 0) - (b.p.rang ?? 0));
    return `<div class="k-kapitel" data-kap="${esc(k.id)}" data-anker="${esc(k.id)}"><div class="k-kap"><button type="button" class="k-kapname" data-act="kapitel"><span class="k-kapt">${esc(k.name)}</span><small>${esc(k.zeit)}</small></button>${ansicht.texte && k.satz?.kern ? `<p class="k-kern">${esc(k.satz.kern)}</p>` : ""}</div>`
      + eintraege.map(({ p, geist, s }) => `<div class="k-reihe kf" style="${farbe(s)};--x0:${s.x0}px;--ast:${s.ast}px"><span class="k-wer">${esc(s.f.kurz || s.f.name)}</span>${punktHtml(p, k, s, { geist })}</div>`).join("") + "</div>";
  }

  // -- Linien

  function linienZeichnen() {
    const plan = $(".k-plan", feld);
    const svg = $(".k-linien", feld);
    const r0 = plan.getBoundingClientRect();
    const lage = new Map(); // Punkt -> [x, y]
    const geister = [];
    for (const el of $$(".k-punkt", plan)) {
      const r = el.firstElementChild.getBoundingClientRect();
      const ort = [r.left + r.width / 2 - r0.left, r.top + r.height / 2 - r0.top];
      if (el.dataset.geist) geister.push({ id: el.dataset.punkt, kap: el.dataset.geist, ort });
      else lage.set(el.dataset.punkt, ort);
    }
    // Eingeklappte Teile: die Linien laufen durch, mit einer Perle, wo etwas geschieht
    const verdeckt = new Map();
    for (const teil of m.teile) {
      if (!teilZu(teil)) continue;
      const el = $(`.k-teil[data-teil="${CSS.escape(teil.id)}"] .k-teilkopf`, plan);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const y = r.top + r.height / 2 - r0.top;
      for (const k of teil.kapitel) if (kapitelZeigen(k)) for (const p of k.punkte) if (punktZeigen(p)) verdeckt.set(p.id, y);
    }
    const yVon = (p) => lage.get(p.id)?.[1] ?? verdeckt.get(p.id);
    const auftritte = new Map();
    for (const p of m.punkte) {
      if (!bild.zu.has(p.id)) continue;
      const y = yVon(p);
      if (y === undefined) continue;
      for (const id of p.figuren || []) if (bild.spalten.has(id)) (auftritte.get(id) || auftritte.set(id, []).get(id)).push([y, p]);
    }
    const n = (v) => Math.round(v * 10) / 10;
    const gruppen = [];
    for (const s of bild.spalten.values()) {
      const ys = auftritte.get(s.f.id);
      if (!ys) continue;
      const x = (s.x || 0) + s.x0;
      let von = Math.min(...ys.map(([y]) => y));
      let bis = Math.max(...ys.map(([y]) => y));
      const teile = [];
      for (const [key, ast] of s.aeste) {
        const eigene = s.punkte.filter((p) => (s.aeste.get(schluesselVon(p)) === ast)).map((p) => lage.get(p.id)?.[1]).filter((y) => y !== undefined);
        if (!eigene.length) continue;
        const oben = Math.min(...eigene);
        const unten = Math.max(...eigene);
        const bx = x + ast.spur * s.ast;
        const start = oben - 34;
        const ende = unten + 34;
        let d = `M${n(x)} ${n(start)}C${n(x)} ${n(oben - 16)} ${n(bx)} ${n(oben - 22)} ${n(bx)} ${n(oben - 4)}V${n(unten)}`;
        if (!ast.variante) {
          d += `V${n(unten + 4)}C${n(bx)} ${n(unten + 22)} ${n(x)} ${n(unten + 16)} ${n(x)} ${n(ende)}`;
          bis = Math.max(bis, ende);
        }
        von = Math.min(von, start);
        teile.push(`<path class="k-ast${ast.variante ? " offen" : ""}" data-ast="${esc(key)}" d="${d}"/>`);
      }
      const tod = s.punkte.find((p) => p.tod && p.figuren?.[0] === s.f.id);
      const yTod = tod && lage.get(tod.id)?.[1];
      teile.unshift(yTod && yTod < bis ? `<path d="M${n(x)} ${n(von)}V${n(yTod)}"/><path class="k-danach" d="M${n(x)} ${n(yTod)}V${n(bis)}"/>` : `<path d="M${n(x)} ${n(von)}V${n(bis)}"/>`);
      if (!bild.handy || bild.abstand >= 9) {
        const perlen = new Set(ys.filter(([, p]) => bild.zu.get(p.id) !== s.f.id || !lage.has(p.id)).map(([y]) => n(y)));
        teile.push(...[...perlen].map((y) => `<circle cx="${n(x)}" cy="${y}" r="3"/>`));
      }
      gruppen.push(`<g class="kf" data-figur="${esc(s.f.id)}" style="${farbe(s)}">${teile.join("")}</g>`);
    }
    svg.setAttribute("width", plan.scrollWidth);
    svg.setAttribute("height", plan.scrollHeight);
    svg.innerHTML = `${gruppen.join("")}<g class="k-bezug kf"></g>`;
    bild.lage = lage;
    bild.geister = geister;
  }

  /** Zu welcher Linie gehört ein Punkt: zu einer offenen Variante („wahl/weg“) oder zu seinem Konflikt. */
  const schluesselVon = (p) => (K.istOffen(p, m.wahlen) ? p.wahl.find((ref) => m.wahlen.has(ref.split("/")[0])) : p.strang || "");

  /** Wer ist an einem Punkt beteiligt, wo könnte er noch stehen? */
  function bezugZeigen(id) {
    const g = $(".k-bezug", feld);
    if (!g) return;
    const p = id && satz(`punkt:${id}`);
    const ort = p && bild.lage?.get(id);
    if (!ort) {
      g.innerHTML = "";
      return;
    }
    const wer = bild.zu.get(id);
    g.setAttribute("style", farbeVon(wer));
    const [x, y] = ort;
    const teile = [];
    if (!bild.handy) {
      for (const f of p.figuren || []) {
        const s = bild.spalten.get(f);
        if (s && f !== wer) teile.push(`<path d="M${x} ${y}H${s.x + s.x0}"/>`);
      }
    }
    for (const { ort: [gx, gy] } of bild.geister.filter((o) => o.id === id)) {
      const bogen = Math.min(9, x - 1);
      teile.push(`<path class="k-weg" d="M${x} ${y}C${x - bogen} ${y} ${gx - bogen} ${gy} ${gx} ${gy}"/>`);
    }
    g.innerHTML = teile.join("");
  }

  // ---------------------------------------------------------------- Hervorheben

  function fokusZeigen() {
    let punkte = null;
    let figuren = null;
    if (blatt?.art === "figur") {
      punkte = new Set(m.punkte.filter((p) => p.figuren?.includes(blatt.id)).map((p) => p.id));
      figuren = new Set([blatt.id]);
    } else if (blatt?.art === "strang") punkte = new Set(m.punkte.filter((p) => p.strang === blatt.id).map((p) => p.id));
    else if (blatt?.art === "wahl") punkte = new Set(m.punkte.filter((p) => p.wahl?.some((r) => r.startsWith(`${blatt.id}/`))).map((p) => p.id));
    else if (gesucht) punkte = gesucht;
    const plan = $(".k-karte", feld);
    if (!plan) return;
    plan.classList.toggle("mit-fokus", Boolean(punkte));
    if (punkte && !figuren) figuren = new Set(m.punkte.filter((p) => punkte.has(p.id)).map((p) => bild.zu.get(p.id)));
    for (const el of $$(".k-punkt", feld)) {
      el.classList.toggle("im-fokus", Boolean(punkte?.has(el.dataset.punkt)));
      el.classList.toggle("gewaehlt", el.dataset.punkt === auswahl);
    }
    for (const el of $$(".k-linien > g[data-figur], .k-name", feld)) el.classList.toggle("im-fokus", Boolean(figuren?.has(el.dataset.figur)));
    for (const el of $$("[data-kap]", feld)) el.classList.toggle("gewaehlt", blatt?.art === "kapitel" && blatt.id === el.dataset.kap);
    bezugZeigen(auswahl);
  }

  // -- Einblendung beim Zeigen mit der Maus

  let tippTimer = null;
  function tippBald(el) {
    clearTimeout(tippTimer);
    tippTimer = setTimeout(() => tippZeigen(el), 260);
  }

  function tippZu() {
    clearTimeout(tippTimer);
    tipp.hidden = true;
  }

  function tippZeigen(el) {
    if (!el.isConnected) return;
    const p = satz(`punkt:${el.dataset.punkt}`);
    if (!p) return;
    const strang = m.straenge.get(p.strang)?.name;
    const ort = el.dataset.geist ? (p.orte || []).find((o) => o.id === el.dataset.geist) : null;
    const orte = [p.ort, ...(p.orte || []).map((o) => o.id)].filter((id) => id !== el.dataset.geist && id !== (el.dataset.geist ? "" : p.ort));
    tipp.innerHTML = `<div class="k-tippwer">${(p.figuren || []).map((id) => `<span class="kf" style="${farbeVon(id)}"><i></i>${esc(kurz(id))}</span>`).join("")}</div>`
      + `<b>${esc(p.titel) || "…"}</b>${p.text ? `<p>${esc(p.text)}</p>` : ""}`
      + (ort?.warum ? `<p class="k-grund">${icon("ort")}${esc(ort.warum)}</p>` : "")
      + `<div class="k-tippfuss">${[strang, K.STAND_NAMEN[p.stand || "plan"]].filter(Boolean).map(esc).join(" · ")}`
      + `${orte.length ? `<br>${ort ? "Sonst" : "Auch"}: ${orte.map((id) => esc(m.zeilen.get(id)?.name || "")).join(", ")}` : ""}</div>`;
    tipp.hidden = false;
    const r = el.getBoundingClientRect();
    const t = tipp.getBoundingClientRect();
    let left = r.right + 8;
    if (left + t.width > window.innerWidth - 8) left = Math.max(8, r.left - t.width - 8);
    tipp.style.left = `${left}px`;
    tipp.style.top = `${Math.max(8, Math.min(r.top - 6, window.innerHeight - t.height - 8))}px`;
  }

  // ---------------------------------------------------------------- Tafel

  const satzZu = (b) => (["punkt", "figur", "strang", "wahl"].includes(b.art) ? satz(`${b.art}:${b.id}`) : true);

  function tafelAuf(art, id = "", { weiter = false } = {}) {
    schrittBeenden();
    leerePunkteWeg(art === "punkt" ? id : null);
    if (blatt && weiter && (blatt.art !== art || blatt.id !== id)) stapel.push(blatt);
    else if (!weiter) stapel = [];
    blatt = { art, id };
    auswahl = art === "punkt" ? id : null;
    tafelZeichnen({ neu: true });
    fokusZeigen();
    if (art === "figur" && !bild.handy && bild.spalten.has(id)) spalteZeigen(bild.spalten.get(id));
  }

  function tafelZu() {
    if (!blatt) return;
    schrittBeenden();
    if (frage) {
      frage = "";
      gesucht = null;
      h.sucheZu();
    }
    blatt = null;
    auswahl = null;
    stapel = [];
    tafel.hidden = true;
    tafel.innerHTML = "";
    wurzel.classList.remove("k-mit-tafel");
    leerePunkteWeg(null);
    if (aktiv && m) fokusZeigen();
  }

  /** Ein neuer Punkt, in den nichts geschrieben wurde, bleibt nicht liegen. */
  function leerePunkteWeg(ausser) {
    const leer = [...ablage.saetze.values()].filter((s) => s.t === "punkt" && s.neu && !s.weg && s.id !== ausser && !s.titel && !s.text && !s.notiz);
    if (!leer.length) return;
    ablage.setze(leer.map((s) => [K.schluessel(s), null]));
    zeichnen();
  }

  const kopf = (inhalt, tasten = "") => `<div class="k-tkopf">${stapel.length ? taste("zurueck", "zurueck", "Zurück") : ""}<strong>${inhalt}</strong>`
    + `<span class="k-ttasten">${tasten}${taste("zu", "zu", "Schließen")}</span></div>`;
  const text = (key, name, wert, platz, klasse = "") => `<textarea rows="1" class="k-eingabe ${klasse}" data-satz="${esc(key)}" data-feld="${name}" placeholder="${esc(platz)}" aria-label="${esc(platz)}" spellcheck="true">${esc(wert)}</textarea>`;
  const option = (wert, name, ist) => `<option value="${esc(wert)}"${ist ? " selected" : ""}>${esc(name)}</option>`;

  function kapitelOptionen(ist) {
    return m.teile.filter((t) => t.id !== "ohne").map((t) => `<optgroup label="${esc(t.name)}">${t.kapitel.map((k) => option(k.id, k.zeit ? `${k.name} · ${k.zeit}` : k.name, k.id === ist)).join("")}</optgroup>`).join("");
  }

  function figurenOptionen(ohne = []) {
    return m.gruppen.map((g) => `<optgroup label="${esc(g.name)}">${g.figuren.filter((f) => !ohne.includes(f.id)).map((f) => option(f.id, f.kurz || f.name)).join("")}</optgroup>`).join("");
  }

  function punktZeile(p, { ort = true, tasten = "" } = {}) {
    const wer = p.figuren?.[0];
    return `<li><button type="button" class="k-eintrag kf" data-act="punkt" data-punkt="${esc(p.id)}" style="${farbeVon(wer)}">${knoten(p, { klein: true })}`
      + `<span><b>${esc(p.titel) || "…"}</b><small>${esc(ort ? m.zeilen.get(p.ort)?.name || "Ohne Ort" : (p.figuren || []).map(kurz).join(", "))}</small></span></button>${tasten}</li>`;
  }

  /** Punkte nach Kapiteln, für den Bogen einer Figur oder eines Konflikts. */
  function bogenHtml(punkte) {
    if (!punkte.length) return "";
    let letztes = null;
    return `<ol class="k-liste k-bogen">${punkte.map((p) => {
      const kopfzeile = p.ort !== letztes ? `<li class="k-ortzeile">${esc(m.zeilen.get(p.ort)?.name || "Ohne Ort")}</li>` : "";
      letztes = p.ort;
      return kopfzeile + punktZeile(p, { ort: false });
    }).join("")}</ol>`;
  }

  const TAFELN = {
    punkt(p) {
      const key = `punkt:${p.id}`;
      const figuren = (p.figuren || []).map((id, i) => `<span class="k-chip kf${i ? "" : " fuehrt"}" style="${farbeVon(id)}"><button type="button" data-act="${i ? "fuehrt" : "figur"}" data-figur="${esc(id)}" title="${i ? `${esc(kurz(id))} führt den Punkt` : esc(m.figuren.get(id)?.name || id)}"><i></i>${esc(kurz(id))}</button>`
        + `${p.figuren.length > 1 ? `<button type="button" class="k-chipweg" data-act="figurweg" data-figur="${esc(id)}" aria-label="${esc(kurz(id))} entfernen">×</button>` : ""}</span>`).join("");
      const staende = K.STAENDE.map((s) => `<button type="button" data-act="stand" data-stand="${s}" aria-pressed="${(p.stand || "plan") === s}">${knoten({ stand: s }, { klein: true })}${K.STAND_NAMEN[s]}</button>`).join("");
      const orte = p.orte || [];
      const entscheiden = (id) => (orte.length ? `<button type="button" class="k-taste" data-act="festlegen" data-ort="${esc(id)}" title="Hier festlegen" aria-label="Hier festlegen">${icon("haken")}</button>`
        + `<button type="button" class="k-taste" data-act="kappen" data-ort="${esc(id)}" title="Diesen Ort streichen" aria-label="Diesen Ort streichen">${icon("schere")}</button>` : "");
      const weitere = m.kapitel.filter((k) => k.id !== p.ort && !orte.some((o) => o.id === k.id));
      const wahlen = [...new Set((p.wahl || []).map((r) => r.split("/")[0]))].map((id) => m.wahlen.get(id)).filter(Boolean);
      return kopf(`<span class="kf" style="${farbeVon(p.figuren?.[0])}">${knoten(p)}</span>`,
        taste("frueher", "auf", "Früher im Kapitel") + taste("spaeter", "ab", "Später im Kapitel") + (p.ort ? taste("lesen", "buch", "Kapitel lesen", `data-kap="${esc(p.ort)}"`) : "") + taste("loeschen", "korb", "Punkt löschen"))
        + text(key, "titel", p.titel, "Titel", "k-gross") + text(key, "text", p.text, "Was geschieht?")
        + `<div class="k-chipreihe">${figuren}<label class="k-chip k-dazu" title="Figur hinzufügen">${icon("plus")}<select data-wahl="figurdazu" aria-label="Figur hinzufügen"><option value=""></option>${figurenOptionen(p.figuren)}</select></label></div>`
        + `<div class="k-feldreihe"><span class="k-label">Konflikt</span><select class="k-auswahl" data-satz="${esc(key)}" data-feld="strang" aria-label="Konflikt">${option("", "–", !p.strang)}${[...m.straenge.values()].map((s) => option(s.id, s.name, s.id === p.strang)).join("")}</select>`
        + `${p.strang && m.straenge.has(p.strang) ? taste("strang", "gabel", m.straenge.get(p.strang).name, `data-strang="${esc(p.strang)}"`) : ""}</div>`
        + `<div class="k-stand" role="group" aria-label="Stand">${staende}</div>`
        + `<div class="k-stand k-zeichen"><button type="button" data-act="schalter" data-feld="wende" aria-pressed="${Boolean(p.wende)}">${icon("wende")}Wendepunkt</button><button type="button" data-act="schalter" data-feld="tod" aria-pressed="${Boolean(p.tod)}">${icon("tod")}Tod</button></div>`
        + `<h4>Ort</h4><ul class="k-orte"><li class="ist"><div class="k-ortkopf">${icon("ort")}<select class="k-auswahl" data-satz="${esc(key)}" data-feld="ort" aria-label="Kapitel">${m.zeilen.has(p.ort) ? "" : option("", "–", true)}${kapitelOptionen(p.ort)}</select>${entscheiden(p.ort)}</div>${text(key, "warum", p.warum, "Warum hier?", "k-klein")}</li>`
        + orte.map((o) => `<li><div class="k-ortkopf"><i class="k-ring"></i><button type="button" class="k-ortname" data-act="hin" data-ort="${esc(o.id)}">${esc(m.zeilen.get(o.id)?.name || o.id)}</button>${entscheiden(o.id)}</div>`
          + `<textarea rows="1" class="k-eingabe k-klein" data-satz="${esc(key)}" data-feld="orte" data-teil="${esc(o.id)}" placeholder="Warum hier?" aria-label="Warum hier?" spellcheck="true">${esc(o.warum)}</textarea></li>`).join("")
        + `<li><label class="k-ortdazu">${icon("plus")}<select data-wahl="ortdazu" aria-label="Weiterer möglicher Ort"><option value="">Auch möglich …</option>${weitere.map((k) => option(k.id, k.zeit ? `${k.name} · ${k.zeit}` : k.name)).join("")}</select></label></li></ul>`
        + wahlen.map((w) => `<h4>${esc(w.name)}</h4>${wegeHtml(w)}`).join("")
        + text(key, "notiz", p.notiz, "Notiz", "k-notizfeld");
    },
    figur(f) {
      const key = `figur:${f.id}`;
      const punkte = m.kapitel.concat(m.ohneOrt).flatMap((k) => k.punkte).filter((p) => p.figuren?.includes(f.id));
      const g = m.gruppen.find((x) => x.id === f.gruppe);
      const modus = modusVon(f, g);
      const knopf = (wert, name, bildname) => `<button type="button" data-act="setzemodus" data-modus="${wert}" aria-pressed="${modus === wert}">${icon(bildname)}${name}</button>`;
      return kopf(`<label class="k-farbe kf" style="${farbeVon(f.id)}" title="Farbe"><input type="color" value="${esc(f.farbe || "#777777")}" data-satz="${esc(key)}" data-feld="farbe" aria-label="Farbe"></label>`,
        taste("neu", "plus", "Neuer Punkt", `data-figur="${esc(f.id)}"`) + taste("loeschen", "korb", "Figur löschen"))
        + text(key, "name", f.name, "Name", "k-gross")
        + `<div class="k-zwei">${text(key, "kurz", f.kurz, "Kurzname", "k-klein")}<select class="k-auswahl" data-satz="${esc(key)}" data-feld="gruppe" aria-label="Gruppe">${m.gruppen.filter((x) => x.id).map((x) => option(x.id, x.name, x.id === f.gruppe)).join("")}</select></div>`
        + `<div class="k-stand">${h.istHandy() ? knopf(modus === "aus" ? "schmal" : modus, "Sichtbar", "auge") : knopf("breit", "Breit", "breit") + knopf("schmal", "Schmal", "schmal")}${knopf("aus", "Aus", "augezu")}</div>`
        + text(key, "rolle", f.rolle, "Rolle") + text(key, "bogen", f.bogen, "Bogen") + text(key, "notiz", f.notiz, "Notiz", "k-notizfeld")
        + bogenHtml(punkte);
    },
    strang(s) {
      const key = `strang:${s.id}`;
      const punkte = m.kapitel.concat(m.ohneOrt).flatMap((k) => k.punkte).filter((p) => p.strang === s.id);
      const wer = new Map();
      for (const p of punkte) for (const id of p.figuren || []) wer.set(id, (wer.get(id) || 0) + 1);
      const beteiligte = [...wer].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => `<span class="k-chip kf" style="${farbeVon(id)}"><button type="button" data-act="figur" data-figur="${esc(id)}"><i></i>${esc(kurz(id))}</button></span>`).join("");
      return kopf(icon("gabel"), taste("strangsicht", strangAus(s.id) ? "augezu" : "auge", strangAus(s.id) ? "Einblenden" : "Ausblenden", `data-strang="${esc(s.id)}"`) + taste("loeschen", "korb", "Konflikt löschen"))
        + text(key, "name", s.name, "Konflikt", "k-gross") + text(key, "frage", s.frage, "Die Frage dahinter") + `<div class="k-chipreihe">${beteiligte}</div>`
        + text(key, "notiz", s.notiz, "Notiz", "k-notizfeld") + bogenHtml(punkte);
    },
    wahl(w) {
      const punkte = m.kapitel.concat(m.ohneOrt).flatMap((k) => k.punkte).filter((p) => p.wahl?.some((r) => r.startsWith(`${w.id}/`)));
      return kopf(icon("gabel")) + text(`wahl:${w.id}`, "name", w.name, "Entscheidung", "k-gross") + wegeHtml(w)
        + text(`wahl:${w.id}`, "warum", w.warum, "Begründung") + bogenHtml(punkte);
    },
    kapitel(_, id) {
      const k = m.zeilen.get(id);
      if (!k) return kopf("");
      const key = `kapitel:${id}`;
      const pfeile = (p) => `<span class="k-pfeile">${taste("frueher", "auf", "Früher", `data-punkt="${esc(p.id)}"`)}${taste("spaeter", "ab", "Später", `data-punkt="${esc(p.id)}"`)}</span>`;
      return kopf(`<span class="k-kapt">${esc(k.name)}</span><small>${esc(k.zeit)}</small>`,
        taste("neu", "plus", "Neuer Punkt", `data-kap="${esc(id)}"`) + taste("lesen", "buch", "Kapitel lesen", `data-kap="${esc(id)}"`))
        + text(key, "kern", k.satz?.kern, "Kern des Kapitels") + text(key, "notiz", k.satz?.notiz, "Notiz", "k-notizfeld")
        + `<ol class="k-liste">${k.punkte.map((p) => punktZeile(p, { ort: false, tasten: pfeile(p) })).join("")}</ol>`
        + (k.geister.length ? `<h4>Auch hier möglich</h4><ul class="k-liste k-moeglich">${k.geister.map(({ punkt: p }) => punktZeile(p, { tasten: `<span class="k-pfeile">${taste("festlegen", "haken", "Hier festlegen", `data-punkt="${esc(p.id)}" data-ort="${esc(id)}"`)}${taste("kappen", "schere", "Diesen Ort streichen", `data-punkt="${esc(p.id)}" data-ort="${esc(id)}"`)}</span>` })).join("")}</ul>` : "");
    },
    ebenen() {
      const auge = (an) => icon(an ? "auge" : "augezu");
      const gruppen = m.gruppen.map((g) => {
        const zeilen = g.figuren.map((f) => {
          const modus = modusVon(f, g);
          return `<li class="${modus === "aus" ? "aus" : ""}" data-figur="${esc(f.id)}"><button type="button" class="k-eintrag kf" data-act="figur" style="${farbeVon(f.id)}"><i class="k-farbpunkt"></i><span><b>${esc(f.name)}</b></span></button>`
            + `<span class="k-pfeile">${modus === "aus" || h.istHandy() ? "" : taste("modus", modus === "breit" ? "schmal" : "breit", modus === "breit" ? "Schmal" : "Breit")}<button type="button" class="k-taste" data-act="sicht" title="${modus === "aus" ? "Einblenden" : "Ausblenden"}" aria-label="${esc(f.kurz)}: ${modus === "aus" ? "einblenden" : "ausblenden"}">${auge(modus !== "aus")}</button></span></li>`;
        }).join("");
        const an = g.figuren.some((f) => modusVon(f, g) !== "aus");
        return `<h4 class="k-gruppenkopf" data-gruppe="${esc(g.id)}"><input class="k-eingabe" value="${esc(g.name)}" data-satz="gruppe:${esc(g.id)}" data-feld="name" aria-label="Gruppe"${g.id ? "" : " disabled"}>`
          + `<span class="k-pfeile">${g.id ? taste("neuefigur", "plus", "Neue Figur") : ""}<button type="button" class="k-taste" data-act="gruppensicht" title="${an ? "Alle ausblenden" : "Alle einblenden"}" aria-label="${esc(g.name)}: ${an ? "ausblenden" : "einblenden"}">${auge(an)}</button></span></h4><ul class="k-liste">${zeilen}</ul>`;
      }).join("");
      const straenge = [...m.straenge.values()].map((s) => `<li class="${strangAus(s.id) ? "aus" : ""}"><button type="button" class="k-eintrag" data-act="strang" data-strang="${esc(s.id)}"><span><b>${esc(s.name)}</b></span></button>`
        + `<span class="k-pfeile"><button type="button" class="k-taste" data-act="strangsicht" data-strang="${esc(s.id)}" title="${strangAus(s.id) ? "Einblenden" : "Ausblenden"}" aria-label="${esc(s.name)}: ${strangAus(s.id) ? "einblenden" : "ausblenden"}">${auge(!strangAus(s.id))}</button></span></li>`).join("");
      const schalter = (act, an, name, zeichen) => `<li class="${an ? "" : "aus"}"><button type="button" class="k-eintrag" ${act} aria-pressed="${an}">${zeichen}<span><b>${name}</b></span></button><span class="k-pfeile"><button type="button" class="k-taste" ${act} aria-label="${name}: ${an ? "ausblenden" : "einblenden"}">${auge(an)}</button></span></li>`;
      return kopf("Ebenen", h.istHandy() ? "" : taste("alleschmal", "schmal", "Alle Spalten schmal") + taste("standard", "zuruecknehmen", "Anfangsansicht"))
        + `<ul class="k-liste k-zeichenliste">${K.STAENDE.map((s) => schalter(`data-act="standsicht" data-stand="${s}"`, !standAus(s), K.STAND_NAMEN[s], knoten({ stand: s }, { klein: true }))).join("")}`
        + `${schalter('data-act="orte"', ansicht.orte, "Mögliche Orte", knoten({}, { geist: true, klein: true }))}${schalter('data-act="chronik"', ansicht.chronik, "Jahre der Chronik", '<i class="k-farbpunkt k-jahr"></i>')}</ul>`
        + `${gruppen}<h4 class="k-gruppenkopf"><span>Konflikte</span><span class="k-pfeile">${taste("neuerstrang", "plus", "Neuer Konflikt")}</span></h4><ul class="k-liste">${straenge}</ul>`;
    },
    fragen() {
      const { orte } = offeneFragen();
      const wahlen = [...m.wahlen.values()];
      return kopf("Offene Entscheidungen")
        + wahlen.map((w) => `<h4><button type="button" class="k-ortname" data-act="wahl" data-wahlid="${esc(w.id)}">${esc(w.name)}</button></h4>${wegeHtml(w)}`).join("")
        + (orte.length ? `<h4>Orte</h4><ul class="k-liste">${orte.map((p) => {
          const alle = [p.ort, ...p.orte.map((o) => o.id)].map((id) => m.zeilen.get(id)?.name || "").join(" / ");
          return `<li><button type="button" class="k-eintrag kf" data-act="punkt" data-punkt="${esc(p.id)}" style="${farbeVon(p.figuren?.[0])}">${knoten(p, { klein: true })}<span><b>${esc(p.titel) || "…"}</b><small>${esc(alle)}</small></span></button></li>`;
        }).join("")}</ul>` : "");
    },
    aenderungen() {
      const liste = K.aenderungen(ablage.saetze.values());
      const n = K.namen(ablage.saetze.values(), h.kapitel());
      const wert = (feld, w) => { const t = n.wert(feld, w); return t.length > 90 ? `${t.slice(0, 88)}…` : t; };
      return kopf("Änderungen", (liste.length ? taste("kopieren", "kopieren", "Änderungen kopieren") + taste("laden", "laden", "Änderungen herunterladen") : "")
          + `<label class="k-taste" title="Datei einlesen">${icon("einlesen")}<input type="file" accept=".md,.txt,.jsonl" data-wahl="einlesen" aria-label="Datei einlesen" hidden></label>`)
        + (liste.length ? `<ul class="k-liste k-aenderungen">${liste.map(({ satz: s, art, felder }) => `<li><button type="button" class="k-eintrag" data-act="zusatz" data-key="${esc(K.schluessel(s))}"><i class="k-art ${art === "neu" ? "neu" : art === "gelöscht" ? "weg" : "alt"}"></i><span><b>${esc(n.satz(s))}</b>`
          + `<small>${art === "geändert" ? felder.map(({ feld, alt, neu }) => (feld === "rang" ? "Reihenfolge" : `${esc(K.FELD_NAMEN[feld] || feld)}: <del>${esc(wert(feld, alt))}</del> ${esc(wert(feld, neu))}`)).join("<br>") : esc(`${n.art(s)} ${art}`)}</small></span></button>`
          + `<span class="k-pfeile">${taste("zuruecknehmen", "zuruecknehmen", "Zurücknehmen", `data-key="${esc(K.schluessel(s))}"`)}</span></li>`).join("")}</ul>` : '<p class="k-leer">Keine Änderungen</p>')
        + `<button type="button" class="k-ganze" data-act="ganzekarte">${icon("laden")}Ganze Karte</button>`;
    },
    suche() {
      const punkte = m.punkte.filter((p) => gesucht?.has(p.id));
      const folge = new Map(m.kapitel.map((k, i) => [k.id, i]));
      punkte.sort((a, b) => (folge.get(a.ort) ?? 999) - (folge.get(b.ort) ?? 999) || (a.rang ?? 0) - (b.rang ?? 0));
      return kopf(`„${esc(frage)}“<small>${punkte.length}</small>`) + bogenHtml(punkte);
    },
  };

  function wegeHtml(w) {
    const offen = !w.gewaehlt;
    return `<ul class="k-wege" data-wahlid="${esc(w.id)}">${(w.wege || []).map((weg) => {
      const ist = w.gewaehlt === weg.id;
      const raus = weg.weg || (w.gewaehlt && !ist);
      return `<li class="${ist ? "ist" : raus ? "raus" : ""}"><div class="k-ortkopf"><b>${esc(weg.name)}</b>${offen && w.rat === weg.id ? `<span class="k-rat" title="Empfehlung" aria-label="Empfehlung">${icon("stern")}</span>` : ""}`
        + `<span class="k-pfeile"><button type="button" class="k-taste" data-act="waehlen" data-weg="${esc(weg.id)}" aria-pressed="${ist}" title="Festlegen" aria-label="${esc(weg.name)}: festlegen">${icon("haken")}</button>`
        + `<button type="button" class="k-taste" data-act="verwerfen" data-weg="${esc(weg.id)}" aria-pressed="${Boolean(weg.weg)}" title="Streichen" aria-label="${esc(weg.name)}: streichen">${icon("schere")}</button></span></div>`
        + `<textarea rows="1" class="k-eingabe k-klein" data-satz="wahl:${esc(w.id)}" data-feld="wege" data-teil="${esc(weg.id)}" placeholder="Begründung" aria-label="Begründung" spellcheck="true">${esc(weg.warum)}</textarea></li>`;
    }).join("")}</ul>`;
  }

  const wachsen = (el) => {
    if (el.tagName !== "TEXTAREA") return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  };

  /** Die Tafel neu setzen; die Schreibmarke und das, was gerade getippt wird, bleiben. */
  function tafelZeichnen({ neu = false } = {}) {
    if (!blatt || !aktiv || !m) return;
    const s = satzZu(blatt);
    if (!s || s.weg) {
      if (stapel.length) zurueck();
      else tafelZu();
      return;
    }
    const an = tafel.contains(document.activeElement) ? document.activeElement : null;
    const marke = an?.dataset.satz ? { satz: an.dataset.satz, feld: an.dataset.feld, teil: an.dataset.teil || "", von: an.selectionStart, bis: an.selectionEnd } : null;
    const roll = tafel.scrollTop;
    tafel.innerHTML = TAFELN[blatt.art](s, blatt.id);
    tafel.dataset.art = blatt.art;
    tafel.hidden = false;
    wurzel.classList.add("k-mit-tafel");
    $$("textarea", tafel).forEach(wachsen);
    tafel.scrollTop = neu ? 0 : roll;
    if (marke && !neu) {
      const el = $$("[data-satz]", tafel).find((e) => e.dataset.satz === marke.satz && e.dataset.feld === marke.feld && (e.dataset.teil || "") === marke.teil);
      el?.focus({ preventScroll: true });
      if (el?.setSelectionRange && marke.von !== null && el.tagName !== "SELECT" && el.type !== "color") el.setSelectionRange(marke.von, marke.bis);
    }
  }

  function zurueck() {
    schrittBeenden();
    const b = stapel.pop();
    if (!b) {
      tafelZu();
      return;
    }
    blatt = b;
    auswahl = b.art === "punkt" ? b.id : null;
    tafelZeichnen({ neu: true });
    fokusZeigen();
  }

  // ---------------------------------------------------------------- Handeln

  const punkteIn = (kap) => m.zeilen.get(kap)?.punkte || [];

  function neuerPunkt({ kap, figur, nach = null } = {}) {
    const ort = kap ?? kapitelImBild();
    const wer = figur || (blatt?.art === "figur" && blatt.id) || (h.istHandy() && ansicht.nur[0]) || bild.spalten.keys().next().value || m.figuren.keys().next().value;
    const liste = punkteIn(ort);
    const i = nach ? liste.findIndex((p) => p.id === nach) + 1 : liste.length;
    const id = neueId();
    const strang = blatt?.art === "strang" ? blatt.id : undefined;
    aendern([[`punkt:${id}`, { t: "punkt", id, ort, rang: K.rangBei(liste, i), figuren: wer ? [wer] : [], strang, stand: "plan", neu: true }]], { titel: "Neuer Punkt" });
    tafelAuf("punkt", id, { weiter: Boolean(blatt) });
    zeigePunkt(id, { nurWennNoetig: true });
    $(".k-gross", tafel)?.focus({ preventScroll: true });
  }

  /** Ort wechseln: ans Ende des neuen Kapitels, oder an eine bestimmte Stelle. */
  function verlegen(p, ort, { index = null, figuren = null } = {}) {
    const liste = punkteIn(ort).filter((x) => x.id !== p.id);
    const felder = { ort, rang: K.rangBei(liste, index ?? liste.length) };
    if (p.orte?.some((o) => o.id === ort)) felder.orte = p.orte.filter((o) => o.id !== ort);
    if (figuren) felder.figuren = figuren;
    aendern([[`punkt:${p.id}`, K.setzeAlle(p, felder)]]);
  }

  function festlegen(p, ort) {
    if (ort === p.ort) feldSetzen(`punkt:${p.id}`, { orte: [] });
    else {
      const liste = punkteIn(ort).filter((x) => x.id !== p.id);
      feldSetzen(`punkt:${p.id}`, { ort, rang: K.rangBei(liste, liste.length), warum: p.orte.find((o) => o.id === ort)?.warum || "", orte: [] });
    }
    zeigePunkt(p.id, { nurWennNoetig: true });
  }

  function kappen(p, ort) {
    const [erster, ...rest] = p.orte || [];
    if (ort === p.ort && erster) {
      const liste = punkteIn(erster.id).filter((x) => x.id !== p.id);
      feldSetzen(`punkt:${p.id}`, { ort: erster.id, rang: K.rangBei(liste, liste.length), warum: erster.warum || "", orte: rest });
      zeigePunkt(p.id, { nurWennNoetig: true });
    } else feldSetzen(`punkt:${p.id}`, { orte: (p.orte || []).filter((o) => o.id !== ort) });
  }

  function ruecken(p, schritt) {
    const liste = punkteIn(p.ort);
    const i = liste.findIndex((x) => x.id === p.id);
    const ziel = i + schritt;
    if (i < 0 || ziel < 0 || ziel >= liste.length) return;
    const ohne = liste.filter((x) => x.id !== p.id);
    feldSetzen(`punkt:${p.id}`, { rang: K.rangBei(ohne, ziel) });
  }

  function wegSetzen(id, weg, art) {
    const w = m.wahlen.get(id);
    if (!w) return;
    if (art === "waehlen") feldSetzen(`wahl:${id}`, { gewaehlt: w.gewaehlt === weg ? "" : weg });
    else {
      const wege = w.wege.map((x) => (x.id === weg ? (x.weg ? { id: x.id, name: x.name, warum: x.warum } : { ...x, weg: true }) : x));
      if (wege.every((x) => x.weg)) return; // ein Weg muss bleiben
      feldSetzen(`wahl:${id}`, { wege, ...(w.gewaehlt === weg ? { gewaehlt: "" } : {}) });
    }
  }

  function modusSetzen(ids, modus) {
    for (const id of ids) ansicht.figuren[id] = modus;
    ansichtMerken();
    zeichnen();
    tafelZeichnen();
  }

  function umschalten(gruppe, id, an) {
    if (an) delete ansicht[gruppe][id];
    else ansicht[gruppe][id] = "aus";
    ansichtMerken();
    zeichnen();
    tafelZeichnen();
  }

  function kapitelImBild() {
    const oben = feld.getBoundingClientRect().top + ($(".k-kopf", feld)?.offsetHeight || 0) + 40;
    for (const z of $$("[data-kap]", feld)) if (z.getBoundingClientRect().bottom > oben) return z.dataset.kap;
    return m.kapitel.at(-1)?.id || "";
  }

  function teilOeffnen(kap) {
    const teil = m.teile.find((t) => t.kapitel.some((k) => k.id === kap));
    if (!teil || !teilZu(teil)) return false;
    ansicht.teile[teil.id] = false;
    ansichtMerken();
    return true;
  }

  const kopfHoehe = () => $(".k-kopf", feld)?.offsetHeight || 0;

  function zeigeKapitel(id) {
    if (!m?.zeilen.has(String(id))) return false;
    const k = m.zeilen.get(String(id));
    if (!kapitelZeigen(k)) return false;
    if (teilOeffnen(k.id)) zeichnen();
    const el = feld.querySelector(`[data-kap="${CSS.escape(k.id)}"]`);
    if (!el) return false;
    feld.scrollTop += el.getBoundingClientRect().top - feld.getBoundingClientRect().top - kopfHoehe();
    return true;
  }

  function spalteZeigen(s) {
    const breite = feld.clientWidth - SPALTE.kapitel;
    const links = s.x - SPALTE.kapitel - feld.scrollLeft;
    if (links < 0 || links + s.w > breite) feld.scrollLeft = s.x - SPALTE.kapitel - Math.max(20, (breite - s.w) / 3);
  }

  /** Den Punkt ins Bild holen; ist seine Figur, sein Konflikt oder Teil ausgeblendet, wird eingeblendet. */
  function zeigePunkt(id, { nurWennNoetig = false, leise = false } = {}) {
    const p = satz(`punkt:${id}`);
    if (!p || p.weg || !m.zeilen.has(p.ort)) return;
    let neu = teilOeffnen(p.ort);
    if (!bild.zu.has(id)) {
      if (h.istHandy() && ansicht.nur.length) ansicht.nur = [];
      const f = m.figuren.get(p.figuren?.[0]);
      if (f && ansicht.figuren[f.id] === "aus") delete ansicht.figuren[f.id];
      if (p.strang) delete ansicht.straenge[p.strang];
      delete ansicht.staende[p.stand || "plan"];
      if (!kapitelZeigen(m.zeilen.get(p.ort))) ansicht.chronik = true;
      ansichtMerken();
      neu = true;
    }
    if (neu) zeichnen();
    const el = feld.querySelector(`.k-punkt[data-punkt="${CSS.escape(id)}"]:not([data-geist])`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const f = feld.getBoundingClientRect();
    const oben = f.top + kopfHoehe() + (h.istHandy() ? el.closest("[data-kap]").querySelector(".k-kap").offsetHeight : 0);
    const unten = h.istHandy() && !tafel.hidden ? tafel.getBoundingClientRect().top : f.bottom;
    if (!nurWennNoetig || r.top < oben + 8 || r.bottom > unten - 8) feld.scrollTop += r.top - oben - Math.max(20, (unten - oben) * 0.3);
    if (!h.istHandy()) spalteZeigen(bild.spalten.get(bild.zu.get(id)));
    if (leise) return;
    el.classList.add("leuchtet");
    setTimeout(() => el.classList.remove("leuchtet"), 1300);
  }

  function loeschen() {
    if (!["punkt", "figur", "strang"].includes(blatt?.art)) return;
    const key = `${blatt.art}:${blatt.id}`;
    const s = satz(key);
    if (blatt.art === "figur" && m.punkte.some((p) => p.figuren?.length === 1 && p.figuren[0] === blatt.id)) {
      h.toast("Diese Figur hat noch eigene Punkte");
      return;
    }
    const liste = [[key, K.entferne(s)]];
    for (const p of blatt.art === "punkt" ? [] : m.punkte) {
      if (blatt.art === "strang" && p.strang === s.id) liste.push([`punkt:${p.id}`, K.setze(p, "strang", "")]);
      if (blatt.art === "figur" && p.figuren?.includes(s.id)) liste.push([`punkt:${p.id}`, K.setze(p, "figuren", p.figuren.filter((f) => f !== s.id))]);
    }
    const vorige = stapel.pop() || null;
    blatt = vorige;
    auswahl = vorige?.art === "punkt" ? vorige.id : null;
    if (!vorige) tafelZu();
    aendern(liste, { titel: nameVon(s) });
  }

  const heute = () => {
    const d = new Date();
    const z = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  };
  const deutsch = () => new Date().toLocaleString("de-DE", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const datei = (inhalt, name) => h.herunterladen(new Blob([inhalt], { type: "text/markdown;charset=utf-8" }), name);

  async function einlesen(input) {
    const file = input.files?.[0];
    if (!file) return;
    const saetze = K.leseEinfuhr(await file.text());
    const liste = saetze.filter((s) => s.id && s.t !== "karte").map((s) => [K.schluessel(s), s]);
    if (!liste.length) h.toast("In der Datei steht keine Karte");
    else aendern(liste, { titel: file.name });
    input.value = "";
  }

  const HANDLUNG = {
    zu: tafelZu,
    zurueck,
    ebenen: () => (blatt?.art === "ebenen" ? tafelZu() : tafelAuf("ebenen")),
    fragen: () => (blatt?.art === "fragen" ? tafelZu() : tafelAuf("fragen")),
    aenderungen: () => (blatt?.art === "aenderungen" ? tafelZu() : tafelAuf("aenderungen")),
    texte() { ansicht.texte = !ansicht.texte; ansichtMerken(); zeichnen(); },
    neu: (el) => neuerPunkt({ kap: el.dataset.kap, figur: el.dataset.figur }),
    hier: (el) => neuerPunkt({ kap: el.dataset.kap, figur: el.dataset.figur, nach: el.dataset.nach || null }),
    figur: (el) => tafelAuf("figur", el.closest("[data-figur]").dataset.figur, { weiter: tafel.contains(el) }),
    strang: (el) => tafelAuf("strang", el.dataset.strang, { weiter: true }),
    wahl: (el) => tafelAuf("wahl", el.dataset.wahlid, { weiter: true }),
    kapitel: (el) => tafelAuf("kapitel", el.closest("[data-kap]").dataset.kap),
    punkt(el) {
      const id = el.dataset.punkt;
      tafelAuf("punkt", id, { weiter: true });
      zeigePunkt(id, { nurWennNoetig: true });
    },
    zusatz(el) {
      const [art, id] = el.dataset.key.split(":");
      if (satz(el.dataset.key)?.weg) return;
      if (art === "punkt") HANDLUNG.punkt({ dataset: { punkt: id } });
      else if (["figur", "strang", "wahl", "kapitel"].includes(art)) tafelAuf(art, id, { weiter: true });
    },
    zuruecknehmen: (el) => aendern([[el.dataset.key, K.zurueckgenommen(satz(el.dataset.key))]]),
    lesen: (el) => h.leseKapitel(el.dataset.kap),
    hin: (el) => zeigeKapitel(el.dataset.ort),
    gruppe(el) {
      const g = bild.gruppen.find((x) => x.g.id === el.dataset.gruppe);
      modusSetzen(g.spalten.map((s) => s.f.id), g.spalten.some((s) => s.modus === "breit") ? "schmal" : "breit");
    },
    modus(el) {
      const f = m.figuren.get(el.closest("[data-figur]").dataset.figur);
      modusSetzen([f.id], modusVon(f, m.gruppen.find((g) => g.id === f.gruppe)) === "breit" ? "schmal" : "breit");
    },
    setzemodus: (el) => modusSetzen([blatt.id], el.dataset.modus),
    sicht(el) {
      const id = el.closest("[data-figur]").dataset.figur;
      umschalten("figuren", id, ansicht.figuren[id] === "aus");
    },
    gruppensicht(el) {
      const g = m.gruppen.find((x) => x.id === el.closest("[data-gruppe]").dataset.gruppe);
      const an = g.figuren.some((f) => modusVon(f, g) !== "aus");
      for (const f of g.figuren) {
        if (an) ansicht.figuren[f.id] = "aus";
        else delete ansicht.figuren[f.id];
      }
      ansichtMerken();
      zeichnen();
      tafelZeichnen();
    },
    strangsicht: (el) => umschalten("straenge", el.dataset.strang, strangAus(el.dataset.strang)),
    standsicht: (el) => umschalten("staende", el.dataset.stand, standAus(el.dataset.stand)),
    orte() { ansicht.orte = !ansicht.orte; ansichtMerken(); zeichnen(); tafelZeichnen(); },
    chronik() { ansicht.chronik = !ansicht.chronik; ansichtMerken(); zeichnen(); tafelZeichnen(); },
    alleschmal: () => modusSetzen([...m.figuren.values()].filter((f) => ansicht.figuren[f.id] !== "aus").map((f) => f.id), "schmal"),
    standard() {
      Object.assign(ansicht, { figuren: {}, straenge: {}, staende: {}, teile: {}, orte: true, chronik: true, texte: false, nur: [] });
      ansichtMerken();
      zeichnen();
      tafelZeichnen();
    },
    nur(el) {
      const id = el.dataset.figur;
      ansicht.nur = ansicht.nur.includes(id) ? ansicht.nur.filter((x) => x !== id) : [...ansicht.nur, id];
      ansichtMerken();
      zeichnen();
    },
    teil(el) {
      const id = el.closest("[data-teil]").dataset.teil;
      ansicht.teile[id] = !teilZu(m.teile.find((t) => t.id === id));
      ansichtMerken();
      zeichnen();
    },
    neuefigur(el) {
      const id = neueId();
      const farben = ["#c03f5e", "#3362c6", "#179481", "#793ba2", "#c87502", "#0f729c", "#5ba044", "#9b513b", "#8d66d5", "#179fa6"];
      const benutzt = new Set([...m.figuren.values()].map((f) => f.farbe));
      const farbeNeu = farben.find((f) => !benutzt.has(f)) || farben[m.figuren.size % farben.length];
      ansicht.figuren[id] = "breit";
      ansichtMerken();
      aendern([[`figur:${id}`, { t: "figur", id, name: "Neue Figur", kurz: "Neue Figur", gruppe: el.closest("[data-gruppe]").dataset.gruppe, farbe: farbeNeu, neu: true }]]);
      tafelAuf("figur", id, { weiter: true });
      $(".k-gross", tafel)?.select();
    },
    neuerstrang() {
      const id = neueId();
      aendern([[`strang:${id}`, { t: "strang", id, name: "Neuer Konflikt", neu: true }]]);
      tafelAuf("strang", id, { weiter: true });
      $(".k-gross", tafel)?.select();
    },
    loeschen,
    frueher: (el) => ruecken(satz(`punkt:${el.dataset.punkt || blatt.id}`), -1),
    spaeter: (el) => ruecken(satz(`punkt:${el.dataset.punkt || blatt.id}`), 1),
    festlegen: (el) => festlegen(satz(`punkt:${el.dataset.punkt || el.closest(".k-punkt")?.dataset.punkt || blatt.id}`), el.dataset.ort),
    kappen: (el) => kappen(satz(`punkt:${el.dataset.punkt || el.closest(".k-punkt")?.dataset.punkt || blatt.id}`), el.dataset.ort),
    fuehrt(el) {
      const p = satz(`punkt:${blatt.id}`);
      feldSetzen(`punkt:${blatt.id}`, { figuren: [el.dataset.figur, ...p.figuren.filter((f) => f !== el.dataset.figur)] });
    },
    figurweg(el) {
      const p = satz(`punkt:${blatt.id}`);
      feldSetzen(`punkt:${blatt.id}`, { figuren: p.figuren.filter((f) => f !== el.dataset.figur) });
    },
    stand: (el) => feldSetzen(`punkt:${blatt.id}`, { stand: el.dataset.stand }),
    schalter(el) {
      const p = satz(`punkt:${blatt.id}`);
      feldSetzen(`punkt:${blatt.id}`, { [el.dataset.feld]: !p[el.dataset.feld] });
    },
    waehlen: (el) => wegSetzen(el.closest("[data-wahlid]").dataset.wahlid, el.dataset.weg, "waehlen"),
    verwerfen: (el) => wegSetzen(el.closest("[data-wahlid]").dataset.wahlid, el.dataset.weg, "verwerfen"),
    async kopieren() {
      if (await h.kopieren(K.aenderungenText(ablage.saetze.values(), h.kapitel(), deutsch()))) h.toast("Kopiert");
    },
    laden: () => datei(K.aenderungenText(ablage.saetze.values(), h.kapitel(), deutsch()), `Karte Änderungen ${heute()}.md`),
    ganzekarte: () => datei(`${K.karteMarkdown(ablage.text, h.kapitel())}\n\`\`\`jsonl\n${[...ablage.saetze.values()].map(K.zeile).join("\n")}\n\`\`\`\n`, `Karte ${heute()}.md`),
  };

  // ---------------------------------------------------------------- Ereignisse

  wurzel.addEventListener("click", (event) => {
    if (zug?.fertig) return;
    const el = event.target.closest("[data-act]");
    if (el && wurzel.contains(el)) {
      if (el.matches("button")) event.preventDefault();
      HANDLUNG[el.dataset.act]?.(el);
      return;
    }
    const punkt = event.target.closest(".k-punkt");
    if (punkt) {
      tippZu();
      if (auswahl === punkt.dataset.punkt && !tafel.hidden && !punkt.dataset.geist) tafelZu();
      else {
        tafelAuf("punkt", punkt.dataset.punkt);
        if (!punkt.dataset.geist) zeigePunkt(punkt.dataset.punkt, { nurWennNoetig: true, leise: true });
      }
      return;
    }
    if (blatt && !tafel.contains(event.target) && !gesucht) tafelZu();
  });

  function eingabe(el, { tippt = true } = {}) {
    const key = el.dataset.satz;
    const name = el.dataset.feld;
    let s = satz(key);
    if (!s && key.startsWith("kapitel:")) s = { t: "kapitel", id: key.slice(8), neu: true };
    if (!s) return;
    let wert = el.value;
    if (["titel", "name", "kurz"].includes(name) && /\n/.test(wert)) {
      wert = wert.replace(/\s*\n\s*/g, " ");
      el.value = wert;
    }
    const extra = tippt ? { tippt: `${key}|${name}|${el.dataset.teil || ""}` } : {};
    if (name === "orte") wert = s.orte.map((o) => (o.id === el.dataset.teil ? { ...o, warum: wert } : o));
    else if (name === "wege") wert = s.wege.map((w) => (w.id === el.dataset.teil ? { ...w, warum: wert } : w));
    if (name === "ort") verlegen(s, wert);
    else aendern([[key, K.setze(s, name, wert)]], extra);
  }

  tafel.addEventListener("input", (event) => {
    const el = event.target;
    if (!el.dataset.satz || el.tagName === "SELECT") return;
    wachsen(el);
    eingabe(el);
  });

  tafel.addEventListener("change", (event) => {
    const el = event.target;
    if (el.dataset.wahl === "einlesen") einlesen(el);
    else if (el.dataset.wahl === "figurdazu" && el.value) {
      const p = satz(`punkt:${blatt.id}`);
      feldSetzen(`punkt:${blatt.id}`, { figuren: [...(p.figuren || []), el.value] });
    } else if (el.dataset.wahl === "ortdazu" && el.value) {
      const p = satz(`punkt:${blatt.id}`);
      feldSetzen(`punkt:${blatt.id}`, { orte: [...(p.orte || []), { id: el.value }] });
    } else if (el.tagName === "SELECT" && el.dataset.satz) eingabe(el, { tippt: false });
    else if (el.dataset.satz) schrittBeenden();
  });

  tafel.addEventListener("focusout", (event) => {
    if (!event.target.dataset?.satz) return;
    schrittBeenden();
    if (ablage.offen.size) ablage.planen(200);
  });

  wurzel.addEventListener("keydown", (event) => {
    const t = (event.key || "").toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (t === "z" || t === "y")) {
      event.preventDefault();
      event.stopPropagation();
      schrittBeenden();
      h.rueckgaengig(t === "z" && !event.shiftKey);
      return;
    }
    if (event.key === "Escape") {
      if (zug) zugEnde(false);
      else if (blatt) {
        event.preventDefault();
        event.stopPropagation();
        const war = auswahl;
        tafelZu();
        if (war) feld.querySelector(`.k-punkt[data-punkt="${CSS.escape(war)}"]`)?.focus({ preventScroll: true });
      }
      return;
    }
    if (event.key === "Enter" && event.target.matches(".k-gross, .k-gruppenkopf input")) {
      event.preventDefault();
      const naechste = event.target.matches(".k-gross") ? event.target.nextElementSibling : null;
      if (naechste?.matches("textarea")) naechste.focus();
      else event.target.blur();
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && event.target.matches(".k-punkt")) {
      event.preventDefault();
      event.target.click();
      $(".k-gross", tafel)?.focus();
    }
  });

  // -- Maus: zeigen, neuer Punkt an der Linie, verschieben

  let zeigt = null;
  feld.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse" || zug) return;
    const el = event.target.closest(".k-punkt");
    if (el === zeigt) return;
    zeigt = el;
    if (el) {
      bezugZeigen(el.dataset.punkt);
      tippBald(el);
    } else {
      tippZu();
      bezugZeigen(auswahl);
    }
  });
  feld.addEventListener("pointerleave", () => {
    zeigt = null;
    tippZu();
    if (m) bezugZeigen(auswahl);
    const hier = $(".k-hier", feld);
    if (hier) hier.hidden = true;
  });
  feld.addEventListener("scroll", tippZu, { passive: true });

  const spalteBei = (clientX) => {
    const x = clientX - $(".k-plan", feld).getBoundingClientRect().left;
    return [...bild.spalten.values()].find((s) => x >= s.x && x < s.x + s.w) || null;
  };

  /** Vor welchem Punkt der Spalte liegt die Höhe y? -> { index im Kapitel, nach, y } */
  function stelleBei(zeile, spalte, clientY, ohne = null) {
    const kap = zeile.dataset.kap;
    const eigene = $$(`.k-zelle[data-figur="${CSS.escape(spalte.f.id)}"] .k-punkt:not([data-geist])`, zeile).filter((el) => el.dataset.punkt !== ohne);
    const davor = eigene.filter((el) => { const r = el.getBoundingClientRect(); return clientY > r.top + r.height / 2; }).at(-1);
    const danach = eigene[davor ? eigene.indexOf(davor) + 1 : 0];
    const liste = punkteIn(kap).filter((p) => p.id !== ohne);
    const index = davor ? liste.findIndex((p) => p.id === davor.dataset.punkt) + 1 : danach ? liste.findIndex((p) => p.id === danach.dataset.punkt) : liste.length;
    const r = zeile.getBoundingClientRect();
    const linie = davor ? davor.getBoundingClientRect().bottom : danach ? danach.getBoundingClientRect().top : r.top + 8;
    return { kap, index, nach: davor?.dataset.punkt || (danach ? null : liste.at(-1)?.id) || "", linie };
  }

  feld.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || zug || !bild || bild.handy) return;
    const hier = $(".k-hier", feld);
    if (!hier) return;
    const zeile = event.target.closest(".k-zeile");
    if (event.target.closest(".k-hier")) return;
    const s = zeile && !event.target.closest(".k-punkt, .k-kap") ? spalteBei(event.clientX) : null;
    if (!s) {
      hier.hidden = true;
      return;
    }
    const r0 = $(".k-plan", feld).getBoundingClientRect();
    const stelle = stelleBei(zeile, s, event.clientY);
    Object.assign(hier.dataset, { kap: zeile.dataset.kap, figur: s.f.id, nach: stelle.nach });
    hier.style.left = `${s.x + s.x0}px`;
    hier.style.top = `${event.clientY - r0.top}px`;
    hier.setAttribute("aria-label", `Neuer Punkt: ${s.f.kurz || s.f.name}, ${m.zeilen.get(zeile.dataset.kap)?.name}`);
    hier.title = `${s.f.kurz || s.f.name} · ${m.zeilen.get(zeile.dataset.kap)?.name}`;
    hier.hidden = false;
  });

  let zug = null;
  feld.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !bild || bild.handy) return;
    const el = event.target.closest(".k-punkt:not([data-geist])");
    if (!el || event.target.closest("button")) return;
    zug = { el, id: el.dataset.punkt, x: event.clientX, y: event.clientY, los: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (!zug || zug.fertig) return;
    if (!zug.los) {
      if (Math.hypot(event.clientX - zug.x, event.clientY - zug.y) < 6) return;
      zug.los = true;
      tippZu();
      zug.schatten = zug.el.cloneNode(true);
      zug.schatten.classList.add("k-schatten", "kf");
      zug.schatten.setAttribute("style", `width:${zug.el.offsetWidth}px;${farbeVon(bild.zu.get(zug.id))}`);
      wurzel.append(zug.schatten);
      zug.linie = Object.assign(document.createElement("div"), { className: "k-ziel" });
      $(".k-plan", feld).append(zug.linie);
      zug.el.classList.add("zieht");
      wurzel.classList.add("k-zieht");
      zug.takt = setInterval(() => zugRollen(), 30);
    }
    event.preventDefault();
    Object.assign(zug, { mx: event.clientX, my: event.clientY });
    zugZeigen();
  });

  function zugZeigen() {
    zug.schatten.style.transform = `translate(${zug.mx + 8}px, ${zug.my + 8}px)`;
    const unter = document.elementFromPoint(zug.mx, zug.my)?.closest?.(".k-zeile");
    const s = unter ? spalteBei(zug.mx) || bild.spalten.get(bild.zu.get(zug.id)) : null;
    zug.ziel = s ? { ...stelleBei(unter, s, zug.my, zug.id), figur: s.f.id } : null;
    zug.linie.hidden = !s;
    if (s) {
      const r0 = $(".k-plan", feld).getBoundingClientRect();
      zug.linie.style.cssText = `left:${s.x + s.x0 - 4}px;width:${s.w - 8}px;top:${zug.ziel.linie - r0.top}px;${farbeVon(s.f.id)}`;
      zug.linie.classList.add("kf");
    }
  }

  function zugRollen() {
    if (!zug?.los) return;
    const r = feld.getBoundingClientRect();
    const oben = r.top + kopfHoehe();
    const dy = zug.my < oben + 30 ? -14 : zug.my > r.bottom - 40 ? 14 : 0;
    const dx = zug.mx > r.right - 40 ? 14 : zug.mx < r.left + SPALTE.kapitel + 20 ? -14 : 0;
    if (!dx && !dy) return;
    feld.scrollBy(dx, dy);
    zugZeigen();
  }

  function zugEnde(ablegen) {
    const z = zug;
    if (!z) return;
    clearInterval(z.takt);
    z.schatten?.remove();
    z.linie?.remove();
    z.el.classList.remove("zieht");
    wurzel.classList.remove("k-zieht");
    if (!z.los) {
      zug = null;
      return;
    }
    zug = { fertig: true }; // der Klick, der noch folgt, öffnet nichts
    setTimeout(() => { zug = null; }, 0);
    if (!ablegen || !z.ziel) return;
    const p = satz(`punkt:${z.id}`);
    const vorher = bild.zu.get(z.id);
    const figuren = z.ziel.figur === vorher ? null : [z.ziel.figur, ...p.figuren.filter((f) => f !== vorher && f !== z.ziel.figur)];
    const gleicherPlatz = z.ziel.kap === p.ort && !figuren && punkteIn(p.ort).filter((x) => x.id !== p.id).length && punkteIn(p.ort).findIndex((x) => x.id === p.id) === z.ziel.index;
    if (!gleicherPlatz) verlegen(p, z.ziel.kap, { index: z.ziel.index, figuren });
  }
  window.addEventListener("pointerup", () => zugEnde(true));
  window.addEventListener("pointercancel", () => zugEnde(false));

  let groesseTimer = null;
  new ResizeObserver(() => {
    if (!aktiv || !bild) return;
    clearTimeout(groesseTimer);
    groesseTimer = setTimeout(() => {
      if (aktiv && bild && (bild.handy !== h.istHandy() || bild.breite !== wurzel.clientWidth)) {
        zeichnen();
        bild.breite = wurzel.clientWidth;
      }
    }, 120);
  }).observe(wurzel);

  // ---------------------------------------------------------------- Nach außen

  return {
    get aktiv() { return aktiv; },
    get stand() { return ablage.stand; },
    get fehler() { return ablage.fehler; },
    get saetze() { return ablage.saetze.values(); },
    /** Gerade in Arbeit: die Seite darf sich nicht von selbst neu laden. */
    get beschaeftigt() { return ablage.stand !== "ruhe" || Boolean(aktiv && blatt); },

    /** Karte zeigen und zum Kapitel `id` blättern. */
    async oeffnen(id = null) {
      aktiv = true;
      wurzel.hidden = false;
      if (!ablage.geladen) {
        feld.innerHTML = '<p class="k-laedt">…</p>';
        try {
          await ablage.laden();
        } catch (err) {
          const fehlt = /gehört nicht zum Material/.test(err.message);
          const grund = !fehlt ? err.message : h.quelle().modus === "github" ? "Die Karte liegt noch nicht auf GitHub." : "Bitte den Reader einmal neu starten.";
          if (aktiv) feld.innerHTML = `<p class="k-laedt">${esc(grund)}</p>`;
          return;
        }
        if (!aktiv) return;
      }
      zeichnen();
      bild.breite = wurzel.clientWidth;
      if (id) zeigeKapitel(id);
    },

    schliessen() {
      if (!aktiv) return;
      if (blatt) tafelZu();
      schrittBeenden();
      aktiv = false;
      wurzel.hidden = true;
      if (ablage.offen.size) ablage.speichern();
    },

    /** Regelmäßig: nachsehen, ob anderswo etwas geändert wurde (und Liegengebliebenes speichern). */
    async pruefen() {
      if (!ablage.geladen) {
        if (!aktiv && !Object.keys(h.store.get("karte.offen", {}) || {}).length) return;
        try {
          await ablage.laden();
        } catch {
          return; // beim nächsten Nachsehen noch einmal
        }
        if (aktiv) zeichnen();
        return;
      }
      if (aktiv || ablage.offen.size) await ablage.auffrischen();
      else ablage.text = null; // beim nächsten Öffnen frisch laden
    },

    /** Die Kapitel des Romans haben sich geändert (Titel, Reihenfolge). */
    kapitelNeu() {
      if (aktiv && ablage.geladen) {
        zeichnen();
        if (!tafel.contains(document.activeElement)) tafelZeichnen();
      }
    },

    suche(text) {
      frage = text.trim();
      if (!frage) {
        gesucht = null;
        if (blatt?.art === "suche") tafelZu();
        else if (aktiv && m) fokusZeigen();
        return;
      }
      gesucht = new Set(K.sucheIn(m, frage).map((p) => p.id));
      tafelAuf("suche");
      if (gesucht.size) zeigePunkt([...gesucht][0], { nurWennNoetig: true });
    },

    kapitelImBild: () => (aktiv && m ? kapitelImBild() : null),
    tafelZu: () => { if (aktiv) tafelZu(); },
    schritt: schrittAnwenden,
    speichern: () => (ablage.offen.size ? ablage.speichern() : Promise.resolve()),
    verlassen() {
      schrittBeenden();
      ablage.verlassen();
    },
  };
}
