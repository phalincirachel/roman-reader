// Die Karte: jede Figur eine Linie von oben nach unten, daran die Plotpunkte der Kapitel.
//
//   karte-daten.js   Datei, Regeln, Modell, Ausgabe      karte-bild.js    Lage berechnen, zeichnen, bewegen
//   karte-ablage.js  Speichern, Rettung, Abgleich        karte-tafel.js   Inhalt der Tafel (Einzelheiten, Listen)
//   griff.js         Ränder zum Ziehen
// Hier: was gerade gewählt und eingestellt ist, was Klicken, Ziehen und Tippen bewirken.

import * as K from "./karte-daten.js";
import { KarteAblage } from "./karte-ablage.js";
import { Kopien } from "./kopien.js";
import { teileEnde, Bild, BREITE, DETAIL, KAPITEL, LINIE, berechne, istAus, messer, punktZeigen, zeichenVon } from "./karte-bild.js";
import { esc, icon, knoten, tafeln } from "./karte-tafel.js";
import { rand, ziehen } from "./griff.js";

const TAFEL = { min: 280, auto: 380, max: 760 };
const ANFANG = { sicht: "figuren", folge: "roman", offen: {}, breite: {}, aus: {}, teile: {}, hoehen: {}, kap: null, detail: DETAIL.auto, orte: true, chronik: true, aeste: false, kommentare: true, nur: [] };
const grenzen = (wert, { min, max }) => Math.min(max, Math.max(min, wert));

/**
 * Richtet die Karte in `wurzel` ein; ihre Werkzeuge stehen in `leiste` (oben in der Kopfzeile). `h` verbindet sie mit dem Reader:
 *   quelle(), store, uid(), toast(titel, text, ms, knopf), kopieren(text), herunterladen(blob, name), kapitel(), istHandy(),
 *   leseKapitel(id), rueckgaengig(zurueck), neuerSchritt(schritt), schrittMerken(), zustand(), antwort(result), sucheZu(), ort(name)
 */
export function karteEinrichten(wurzel, leiste, h) {
  const $ = (sel, root = wurzel) => root.querySelector(sel);
  const $$ = (sel, root = wurzel) => [...root.querySelectorAll(sel)];

  wurzel.innerHTML = `<div class="k-feld" tabindex="-1"></div>
    <aside class="k-tafel" hidden aria-label="Einzelheiten"><div class="k-blatt"></div></aside>
    <button type="button" class="k-hier" data-act="hier" hidden>${icon("plus")}</button>
    <div class="k-tipp" hidden role="tooltip"></div>`;
  const feld = $(".k-feld");
  const tafel = $(".k-tafel");
  const inhalt = $(".k-blatt");
  const hier = $(".k-hier");
  const tipp = $(".k-tipp");
  const messen = messer(wurzel);

  const a = { ...structuredClone(ANFANG), ...h.store.get("karte.sicht", {}) }; // die Ansicht: was offen ist, wie breit, wie weit
  const merkeAnsicht = () => h.store.set("karte.sicht", a);

  let aktiv = false;
  let m = null; // Modell der Karte (karte-daten.js)
  let bild = null; // was gezeichnet ist (karte-bild.js)
  let blatt = null; // die offene Tafel { art, id }
  let stapel = []; // Tafeln, zu denen „zurück“ führt
  let auswahl = null; // gewählter Punkt
  let frage = ""; // Suche
  let gesucht = null; // Treffer der Suche
  let tippSchritt = null; // läuft gerade eine Eingabe, wächst ihr Schritt im Verlauf mit
  let zug = null; // ein Punkt, der gerade gezogen wird

  const ablage = new KarteAblage({
    quelle: h.quelle,
    kopien: new Kopien("roman.karte.offen"),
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

  function aendern(liste, { tippt = "", titel = "", anker = null } = {}) {
    const echt = liste.map(([key, neu]) => [key, neu, satz(key)]).filter(([, neu, alt]) => (neu ? K.zeile(neu) : "") !== (alt ? K.zeile(alt) : ""));
    if (!echt.length) return false;
    const alt = echt.map(([key, , vorher]) => [key, vorher ? K.zeile(vorher) : null]);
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
      zeichnen({ anker });
      tafelZeichnen();
    }
    return true;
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
      if (soll && !soll.weg && (!ziel || key.startsWith("punkt:"))) ziel = key;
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
  const kurz = (id) => m.figuren.get(id)?.kurz || m.figuren.get(id)?.name || "?";
  const ortName = (id) => m.zeilen.get(id)?.name || "Ohne Ort";
  const zurueckKnopf = { name: "Rückgängig", tun: () => h.rueckgaengig(true) };

  // ---------------------------------------------------------------- Zeichnen

  /** Kapitel vor dem Jahr, in dem der Roman beginnt, gehören zur Chronik (steht in der Kopfzeile der Datei). */
  const chronikEnde = () => ablage.kopf?.ab || 0;

  /** Kleine Sprechblase an allem, wozu es offene Kommentare gibt. */
  function blase(key, klickbar = true) {
    const liste = a.kommentare && m.kommentarZu.get(key);
    if (!liste) return "";
    const titel = esc(liste.map((k) => k.titel).join(" · "));
    return klickbar ? `<button type="button" class="k-blase" tabindex="-1" data-act="blase" data-key="${esc(key)}" title="${titel}" aria-label="Kommentar: ${titel}">${icon("kommentar")}</button>`
      : `<span class="k-blase">${icon("kommentar")}</span>`;
  }

  const HTML = {
    name: (item) => [item.wahl ? `Entscheidung: ${item.titel}` : item.titel, (item.p?.figuren || []).map(kurz).join(", "), item.zeile.k.name, item.ort ? "möglich" : ""].filter(Boolean).join(" · "),
    farbe: (item) => m.figuren.get(item.art === "wahl" ? item.wahl.figur : item.p.figuren?.[0])?.farbe || "#777777",
    punkt(item) {
      const schnell = () => `<span class="k-schnell">${[["festlegen", "haken", "Hier festlegen"], ["kappen", "schere", "Diesen Ort streichen"]].map(([act, zeichen, titel]) => `<button type="button" data-act="${act}" data-von="${esc(zeichenVon(item))}" data-ort="${esc(item.ort.id)}" title="${titel}" aria-label="${titel}">${icon(zeichen)}</button>`).join("")}</span>`;
      if (item.wahl) return `<i class="k-gabel" aria-hidden="true">${icon("gabel")}</i><span class="k-inhalt"><span class="k-titel">${esc(item.titel)}</span></span>${item.ort ? schnell() : blase(`wahl:${item.wahl.id}`)}`;
      const { p } = item;
      const geist = item.art === "geist";
      const mit = geist ? [] : (p.figuren || []).slice(1, 5);
      const [vorn, wort] = teileEnde(item.titel);
      return knoten(p, { geist })
        + `<span class="k-inhalt">${item.marke ? `<span class="k-marke">${esc(item.marke)}</span>` : ""}<span class="k-titel">${mit.length ? esc(vorn) : esc(item.titel)}`
        + `${mit.length ? `<span class="k-ende">${esc(wort)}<span class="k-mit">${mit.map((id) => `<i class="kf" style="--h:${esc(m.figuren.get(id)?.farbe || "#777")};--d:${esc(K.dunkleFarbe(m.figuren.get(id)?.farbe))}"></i>`).join("")}</span></span>` : ""}</span>`
        + `${item.text && !geist ? `<span class="k-text">${esc(item.text)}</span>` : ""}</span>${geist ? "" : blase(`punkt:${p.id}`)}`
        + (geist ? schnell() : "");
    },
    kapitel(z) {
      const { k } = z;
      const offen = [...k.wahlen.filter((x) => x.ort).map((x) => x.wahl.name), ...k.geister.map((x) => x.punkt.titel)];
      return `<button type="button" class="k-kapname" data-act="kapitel" title="${esc(k.satz?.kern || k.name)}" style="--zn:${z.nameZeilen}"><span class="k-kapt">${esc(k.name)}</span> <small>${esc(k.zeit)}</small></button>${blase(`kapitel:${k.id}`)}`
        + `${z.kern > 0 && k.satz?.kern ? `<p class="k-kern" style="--zk:${z.kern}">${esc(k.satz.kern)}</p>` : ""}`
        + `${offen.length && a.orte ? `<span class="k-offen" title="${esc(`Auch hier möglich: ${offen.join(" · ")}`)}">${offen.length}</span>` : ""}`
        + `<span class="k-griff y" data-griff="zeile" role="separator" aria-orientation="horizontal" aria-label="Höhe von ${esc(k.name)}"></span>`;
    },
    teil: (z) => `<button type="button" class="k-teilname" data-act="teil" aria-expanded="${z.faktor > 0}">${icon("winkel")}<span>${esc(z.name)}</span></button>`
      + `<span class="k-griff y" data-griff="teil" role="separator" aria-orientation="horizontal" aria-label="Höhe von ${esc(z.name)}"></span>`,
    bahn: (b) => `<button type="button" class="k-name" data-act="${b.offen ? "bahn" : "auf"}" title="${esc(b.name)}">${b.farbe ? "<i></i>" : ""}<span>${esc(b.kurz)}</span>${b.offen ? blase(b.key, false) : ""}</button>`
      + `${b.offen ? `<button type="button" class="k-schmal" data-act="zuklappen" title="Schmal" aria-label="${esc(b.kurz)}: nur die Linie">${icon("schmal")}</button>` : ""}`
      + `<span class="k-griff x" data-griff="bahn" role="separator" aria-orientation="vertical" aria-label="Breite von ${esc(b.kurz)}"></span>`,
    gruppe: (g) => `<button type="button" data-act="gruppe" aria-expanded="${g.offen}" title="${esc(g.g.name)}"><span>${esc(g.g.name)}</span></button>`,
  };

  let zeichnenTimer = null;
  function zeichnenBald() {
    clearTimeout(zeichnenTimer);
    zeichnenTimer = setTimeout(zeichnen, 220);
  }

  /** Platz für die Karte ohne Rollbalken; die Tafel zählt nicht mit, sonst verschöbe sich beim Öffnen alles. */
  const planBreite = () => wurzel.clientWidth - (feld.offsetWidth - feld.clientWidth);

  const modellLesen = () => K.modell(ablage.saetze.values(), h.kapitel(), { chronologisch: a.folge === "zeit", ab: chronikEnde() });

  /** Alles neu berechnen und weich dorthin bewegen. dauer 0: sofort (beim Ziehen von Rändern). */
  function zeichnen({ dauer = 260, anker = null, modell = true } = {}) {
    clearTimeout(zeichnenTimer);
    if (!aktiv || !ablage.geladen) return;
    if (modell || !m) m = modellLesen();
    gesucht = frage ? new Set(K.sucheIn(m, frage).map((p) => p.id)) : null;
    if (!bild) {
      feld.classList.remove("laedt");
      bild = new Bild(feld, HTML);
      bild.fertig = () => bezugZeigen();
      bild.zusatz = zusatz;
      $(".k-ecke").innerHTML = '<div class="k-folge" role="group" aria-label="Reihenfolge der Kapitel">'
        + `<button type="button" data-act="folge" data-folge="roman" title="Wie im Roman">${icon("buch")}<span>Roman</span></button>`
        + `<button type="button" data-act="folge" data-folge="zeit" title="Nach der Zeit der Handlung">${icon("uhr")}<span>Chronologisch</span></button></div>`
        + '<span class="k-griff x" data-griff="kap" role="separator" aria-orientation="vertical" aria-label="Breite der Kapitelspalte"></span>';
    }
    for (const knopf of $$(".k-folge [data-folge]")) knopf.setAttribute("aria-pressed", String(knopf.dataset.folge === a.folge));
    const handy = h.istHandy();
    wurzel.classList.toggle("k-handy", handy);
    const lage = berechne(m, a, { breite: planBreite(), handy, messen, ab: chronikEnde(), gewaehlt: gewaehlt(), zweige });
    fokusRechnen();
    if (dauer) tippZu();
    if (handy) chipsZeichnen();
    else $(".k-chips")?.remove();
    bild.zeige(lage, { dauer, anker });
    hier.hidden = true;
    feld.dataset.breite = wurzel.clientWidth;
    fokusZeigen();
    leisteZeichnen();
    ortMelden();
  }

  /** Abzweigungen zeigt die Bahn, um die es gerade geht (oder alle, wenn die Ebene an ist). */
  function zweige(b) {
    if (a.aeste) return true;
    if (blatt?.art === "wahl") return [...b.aeste.keys()].some((key) => key.startsWith(`${blatt.id}/`));
    return b.key === `${blatt?.art}:${blatt?.id}`;
  }
  let zweigtFuer = "";
  /** Nach dem Öffnen oder Schließen einer Tafel: nur neu rechnen, wenn sich dadurch an den Linien etwas ändert. */
  function nachTafel(noetig = false) {
    const jetzt = ["figur", "strang", "wahl"].includes(blatt?.art) ? `${blatt.art}:${blatt.id}` : "";
    if (noetig || (jetzt !== zweigtFuer && !a.aeste)) zeichnen({ modell: false });
    else fokusZeigen();
    zweigtFuer = jetzt;
    leisteZeichnen();
  }

  /** Handy: welche Figuren zu sehen sind (nichts gewählt = alle). */
  function chipsZeichnen() {
    let zeile = $(".k-chips");
    if (!zeile) {
      zeile = Object.assign(document.createElement("div"), { className: "k-chips" });
      bild.kopf.append(zeile);
    }
    const chip = (key, name, farbe) => `<button type="button" class="k-chip kf" data-act="nur" data-bahn="${esc(key)}" aria-pressed="${a.nur.includes(key)}" ${farbe ? `style="--h:${esc(farbe)};--d:${esc(K.dunkleFarbe(farbe))}"` : ""}>${farbe ? "<i></i>" : ""}${esc(name)}</button>`;
    const html = `<button type="button" class="k-chip k-zeit" data-act="folge" data-folge="${a.folge === "zeit" ? "roman" : "zeit"}" aria-pressed="${a.folge === "zeit"}" title="Chronologisch" aria-label="Chronologisch">${icon("uhr")}</button>`
      + (a.nur.length ? `<button type="button" class="k-chip k-alle" data-act="alle" aria-label="Alle zeigen">${icon("zu")}</button>` : "")
      + (a.sicht === "konflikte" ? [...m.straenge.values()].filter((s) => !istAus(a, "strang", s.id)).map((s) => chip(`strang:${s.id}`, s.name))
        : m.gruppen.flatMap((g) => g.figuren.filter((f) => !istAus(a, "figur", f.id)).map((f) => chip(`figur:${f.id}`, f.kurz || f.name, f.farbe || "#777777")))).join("");
    if (zeile.dataset.html === html) return;
    zeile.dataset.html = html;
    zeile.innerHTML = html;
  }

  /** Offene Orte und Varianten, die noch zu entscheiden sind. */
  function offeneFragen() {
    const wahlen = [...m.wahlen.values()].filter(K.wahlOffen);
    const orte = m.punkte.filter((p) => p.orte?.length);
    const folge = new Map(m.kapitel.map((k, i) => [k.id, i]));
    orte.sort((p, q) => (folge.get(p.ort) ?? 999) - (folge.get(q.ort) ?? 999));
    return { wahlen, orte, zahl: wahlen.length + orte.length };
  }

  /** Die Werkzeuge: Sicht, wie weit aufgeklappt, Ebenen, Entscheidungen, Änderungen, neuer Punkt. */
  function leisteZeichnen() {
    if (!leiste.firstChild) {
      leiste.innerHTML = `<div class="seg-group k-sicht" role="group" aria-label="Bahnen">`
        + `<button type="button" data-act="ansicht" data-sicht="figuren" title="Eine Bahn je Figur">${icon("person")}<span>Figuren</span></button>`
        + `<button type="button" data-act="ansicht" data-sicht="konflikte" title="Eine Bahn je Konflikt">${icon("konflikt")}<span>Konflikte</span></button></div>`
        + `<label class="k-detail" title="Wie viel zu sehen ist (Strg + Mausrad)">${icon("wenig")}<input type="range" min="${DETAIL.min}" max="${DETAIL.max}" step="1" aria-label="Wie viel zu sehen ist">${icon("viel")}</label>`
        + `<button type="button" class="k-taste" data-act="ebenen" title="Ebenen">${icon("ebenen")}</button>`
        + `<button type="button" class="k-taste" data-act="fragen" title="Entscheidungen">${icon("gabel")}<span class="k-zahl"></span></button>`
        + `<button type="button" class="k-taste" data-act="kommentare" title="Kommentare">${icon("kommentar")}<span class="k-zahl"></span></button>`
        + `<button type="button" class="k-taste" data-act="aenderungen" title="Änderungen und Export">${icon("aenderungen")}<span class="k-zahl"></span></button>`
        + `<button type="button" class="k-taste k-neu" data-act="neu" title="Neuer Punkt" aria-label="Neuer Punkt">${icon("plus")}</button>`;
    }
    const zahl = (act, n, name) => {
      const knopf = $(`[data-act=${act}]`, leiste);
      $(".k-zahl", knopf).textContent = n || "";
      knopf.setAttribute("aria-label", n ? `${name} (${n})` : name);
    };
    for (const knopf of $$("[data-sicht]", leiste)) knopf.setAttribute("aria-pressed", String(knopf.dataset.sicht === a.sicht));
    for (const act of ["ebenen", "fragen", "kommentare", "aenderungen"]) $(`[data-act=${act}]`, leiste).setAttribute("aria-pressed", String(blatt?.art === act));
    $(".k-detail input", leiste).value = a.detail;
    zahl("fragen", offeneFragen().zahl, "Entscheidungen");
    zahl("kommentare", m.kommentare.filter((k) => !k.erledigt).length, "Kommentare");
    zahl("aenderungen", K.aenderungen(ablage.saetze.values()).length, "Änderungen und Export");
    $("[data-act=ebenen]", leiste).setAttribute("aria-label", "Ebenen");
  }

  // ---------------------------------------------------------------- Hervorheben

  /** Der gewählte Punkt oder die offene Entscheidung, als Schlüssel. */
  const gewaehlt = () => (auswahl ? `punkt:${auswahl}` : blatt?.art === "wahl" ? `wahl:${blatt.id}` : null);
  let fokus = null; // { punkte: Set | null, bahnen: Set }
  function fokusRechnen() {
    let punkte = null;
    const bahnen = new Set();
    if (blatt?.art === "figur") {
      punkte = new Set(m.punkte.filter((p) => p.figuren?.includes(blatt.id)).map((p) => p.id));
      bahnen.add(`figur:${blatt.id}`);
    } else if (blatt?.art === "strang") {
      punkte = new Set(m.punkte.filter((p) => p.strang === blatt.id).map((p) => p.id));
      bahnen.add(`strang:${blatt.id}`);
    } else if (blatt?.art === "wahl") punkte = new Set(m.punkte.filter((p) => p.wahl?.some((r) => r.startsWith(`${blatt.id}/`))).map((p) => p.id));
    else if (blatt?.art === "kommentar") {
      punkte = kommentarPunkte(satz(`kommentar:${blatt.id}`));
      for (const key of satz(`kommentar:${blatt.id}`)?.zu || []) if (/^(figur|strang):/.test(key)) bahnen.add(key);
      if (!punkte.size) punkte = null;
    } else if (gesucht) punkte = gesucht;
    fokus = { punkte, bahnen };
  }

  /** Worum es in einem Kommentar geht: die genannten Punkte, sonst alle seiner Konflikte, Figuren und Kapitel. */
  function kommentarPunkte(k) {
    const zu = new Set(k?.zu || []);
    const direkt = m.punkte.filter((p) => zu.has(`punkt:${p.id}`));
    const alle = direkt.length ? direkt : m.punkte.filter((p) => zu.has(`strang:${p.strang}`) || zu.has(`kapitel:${p.ort}`) || (p.figuren || []).some((f) => zu.has(`figur:${f}`)) || (p.wahl || []).some((r) => zu.has(`wahl:${r.split("/")[0]}`)));
    return new Set(alle.map((p) => p.id));
  }

  const zusatz = (item) => {
    const id = item.p?.id;
    const imFokus = fokus?.punkte && (item.art === "wahl" ? blatt?.art === "wahl" && blatt.id === item.wahl.id : fokus.punkte.has(id));
    const gewaehlt = item.art === "wahl" ? blatt?.art === "wahl" && blatt.id === item.wahl.id : id === auswahl;
    return `${item.zeile.chronik ? " in-chronik" : ""}${imFokus ? " im-fokus" : ""}${gewaehlt ? " gewaehlt" : ""}`;
  };

  function fokusZeigen() {
    if (!bild?.lage) return;
    fokusRechnen();
    bild.karte.classList.toggle("mit-fokus", Boolean(fokus.punkte));
    const mit = new Set(fokus.bahnen);
    for (const item of bild.lage.items) {
      const el = bild.els.get(`i:${item.key}`);
      const klassen = zusatz(item);
      el.classList.toggle("im-fokus", klassen.includes("im-fokus"));
      el.classList.toggle("gewaehlt", klassen.includes("gewaehlt"));
      if (klassen.includes("im-fokus") && !fokus.bahnen.size) mit.add(item.bahn.key);
    }
    for (const b of bild.lage.bahnen) {
      bild.els.get(`l:${b.key}`)?.classList.toggle("im-fokus", mit.has(b.key));
      bild.els.get(`b:${b.key}`)?.classList.toggle("im-fokus", mit.has(b.key));
    }
    // Kapitel: das geöffnete, oder wohin der Vorschlag eines Kommentars gehört (und wohin noch)
    const orte = blatt?.art === "kapitel" ? [blatt.id] : blatt?.art === "kommentar" ? K.moegliche(satz(`kommentar:${blatt.id}`) || {}).map((o) => o.id) : [];
    for (const z of bild.lage.zeilen) {
      if (z.art !== "kapitel") continue;
      const el = bild.els.get(`z:${z.key}`);
      el.classList.toggle("gewaehlt", orte[0] === z.k.id);
      el.classList.toggle("in-frage", orte.indexOf(z.k.id) > 0);
    }
    if (bild.ruhig) bezugZeigen();
    if (!feld.contains(document.activeElement)) mitTab(auswahl && bild.els.get(`i:punkt:${auswahl}`));
  }

  /** Mit Tab erreichbar ist immer nur ein Punkt (der gewählte oder zuletzt besuchte); von dort geht es mit den Pfeiltasten. */
  let tabPunkt = null;
  function mitTab(el) {
    const neu = el || (tabPunkt?.isConnected && !tabPunkt.inert ? tabPunkt : $(".k-punkt:not(.verborgen)"));
    if (!neu) return;
    if (tabPunkt && tabPunkt !== neu) tabPunkt.tabIndex = -1;
    neu.tabIndex = 0;
    tabPunkt = neu;
  }
  feld.addEventListener("focusin", (event) => {
    if (event.target.matches(".k-punkt")) mitTab(event.target);
  });

  /** Zu einem Punkt oder einer Entscheidung: feine Striche zu den Linien der Beteiligten und am Rand der Bahn zu den anderen möglichen Kapiteln. */
  function bezugZeigen(key = gewaehlt()) {
    if (!bild?.lage || !bild.ruhig) return;
    const item = key && bild.lage.items.find((i) => !i.ort && zeichenVon(i) === key);
    const g = bild.bezug;
    bild.karte.classList.remove("mit-bezug");
    if (!item || !item.o) {
      g.replaceChildren();
      return;
    }
    const b = item.bahn;
    const x = b.x + b.x0 + (b.offen ? (item.seite || 0) * 10 : 0);
    const teile = [];
    if (!bild.lage.handy && a.sicht === "figuren") {
      for (const f of (item.p?.figuren || []).slice(1)) {
        const andere = bild.lage.nach.get(`figur:${f}`);
        if (!andere || andere === b) continue;
        const ax = andere.x + andere.x0;
        teile.push(`<g class="kf" style="--h:${esc(andere.farbe)};--d:${esc(K.dunkleFarbe(andere.farbe))}"><path d="M${x} ${item.c}H${ax}"/><circle cx="${ax}" cy="${item.c}" r="4"/></g>`);
      }
    }
    const geister = bild.lage.items.filter((i) => i.ort && i.o && zeichenVon(i) === key);
    const xr = b.x + (b.offen ? 5 : 3);
    for (const g2 of geister) {
      const r = g2.c > item.c ? 1 : -1;
      teile.push(`<path class="k-weg" d="M${x - 5} ${item.c}Q${xr} ${item.c} ${xr} ${item.c + 8 * r}V${g2.c - 8 * r}Q${xr} ${g2.c} ${x - 4} ${g2.c}"/>`);
    }
    const f = m.figuren.get(item.wahl ? item.wahl.figur : item.p.figuren?.[0]);
    g.setAttribute("class", "k-bezug kf");
    g.setAttribute("style", `--h:${f?.farbe || "#777777"};--d:${K.dunkleFarbe(f?.farbe)}`);
    g.innerHTML = teile.join("");
    bild.karte.classList.toggle("mit-bezug", teile.length > 0); // die Striche laufen hinter den Texten durch
  }

  // -- Einblendung beim Zeigen mit der Maus

  let tippTimer = null;
  function tippZu() {
    clearTimeout(tippTimer);
    tipp.hidden = true;
  }

  function tippSetzen(html, r) {
    tipp.innerHTML = html;
    tipp.hidden = false;
    const t = tipp.getBoundingClientRect();
    let left = r.right + 8;
    if (left + t.width > window.innerWidth - 8) left = Math.max(8, r.left - t.width - 8);
    tipp.style.left = `${left}px`;
    tipp.style.top = `${Math.max(8, Math.min(r.top - 6, window.innerHeight - t.height - 8))}px`;
  }

  const figurZeile = (ids) => `<div class="k-tippwer">${ids.map((id) => `<span class="kf" style="--h:${esc(m.figuren.get(id)?.farbe || "#777")};--d:${esc(K.dunkleFarbe(m.figuren.get(id)?.farbe))}"><i></i>${esc(kurz(id))}</span>`).join("")}</div>`;

  function tippPunkt(el) {
    if (!el.isConnected || zug) return;
    const w = el.dataset.wahlid && m.wahlen.get(el.dataset.wahlid);
    const s = w ? { ...w, ort: K.wahlOrt(w, m) } : satz(`punkt:${el.dataset.punkt}`);
    if (!s) return;
    const geist = el.dataset.geist;
    const r = el.getBoundingClientRect();
    const tasten = $(".k-schnell", el)?.getBoundingClientRect(); // Haken und Schere bleiben frei
    const hierWarum = geist || w ? K.moegliche(s).find((o) => o.id === (geist || s.ort))?.warum : "";
    const andere = K.moegliche(s).map((o) => o.id).filter((id) => id !== (geist || s.ort));
    const fuss = [w ? "" : [m.straenge.get(s.strang)?.name, K.STAND_NAMEN[s.stand || "plan"]].filter(Boolean).map(esc).join(" · "),
      andere.length ? `${geist ? "Sonst" : "Auch"}: ${andere.map((id) => esc(ortName(id))).join(", ")}` : ""].filter(Boolean).join("<br>");
    tippSetzen((w ? `<b>${esc(w.name)}</b><p>${(w.wege || []).filter((x) => !x.weg).map((x) => (w.rat === x.id ? `<span class="k-amstueck">${esc(x.name)}<span class="k-rat">${icon("stern")}</span></span>` : esc(x.name))).join(" · ")}</p>`
      : `${figurZeile(s.figuren || [])}<b>${esc(s.titel) || "…"}</b>${s.text ? `<p>${esc(s.text)}</p>` : ""}`)
      + (hierWarum ? `<p class="k-grund">${icon("ort")}<span>${esc(hierWarum)}</span></p>` : "")
      + (fuss ? `<div class="k-tippfuss">${fuss}</div>` : ""), { left: r.left, right: Math.max(r.right, tasten?.right || 0), top: r.top });
  }

  /** Name einer Linie oder Abzweigung, neben dem Mauszeiger. */
  function tippLinie(el, event) {
    const b = bild.lage.nach.get(el.closest("[data-bahn]").dataset.bahn);
    const ast = el.dataset.ast && b.aeste.get(el.dataset.ast);
    tippSetzen(`<b>${esc(ast ? ast.name : b.name)}</b>${ast ? `<div class="k-tippfuss">${esc(b.name)}</div>` : ""}`,
      { left: event.clientX, right: event.clientX + 6, top: event.clientY - 8 });
  }

  // ---------------------------------------------------------------- Tafel

  const TAFELN = tafeln({
    get m() { return m; },
    get a() { return a; },
    get stapel() { return stapel; },
    get gesucht() { return gesucht; },
    get frage() { return frage; },
    h,
    saetze: () => ablage.saetze.values(),
    offeneFragen,
  });
  const satzZu = (b) => (["punkt", "figur", "strang", "wahl", "kommentar"].includes(b.art) ? satz(`${b.art}:${b.id}`) : true);

  const tafelBreite = () => grenzen(h.store.get("karte.tafel", TAFEL.auto), { min: TAFEL.min, max: Math.min(TAFEL.max, window.innerWidth - 220) });
  let blattHoehe = h.store.get("karte.blatt", 0.6); // Handy: Anteil des Bildschirms
  function tafelGroesse() {
    tafel.style.width = h.istHandy() ? "" : `${tafelBreite()}px`;
    tafel.style.height = h.istHandy() ? `${Math.round(blattHoehe * 100)}dvh` : "";
  }
  rand(tafel, { seite: "links", name: "Breite der Tafel", min: TAFEL.min, max: () => Math.min(TAFEL.max, window.innerWidth - 220), wert: tafelBreite,
    setze: (px) => { h.store.set("karte.tafel", px ?? TAFEL.auto); tafelGroesse(); } });
  // Handy: das Blatt an seinem Griff höher oder tiefer ziehen, ganz nach unten schließt es
  const blattGriff = Object.assign(document.createElement("div"), { className: "k-blattgriff" });
  tafel.prepend(blattGriff);
  tafel.addEventListener("pointerdown", (event) => {
    if (!h.istHandy() || !event.target.closest(".k-blattgriff, .k-tkopf") || event.target.closest("button, label")) return;
    const anfang = tafel.offsetHeight;
    ziehen(event, {
      bewegt: (dx, dy) => { tafel.style.height = `${Math.max(60, Math.min(window.innerHeight * 0.94, anfang - dy))}px`; },
      ende: (ok) => {
        const teil = tafel.offsetHeight / window.innerHeight;
        if (ok && teil < 0.2) tafelZu();
        else if (ok) h.store.set("karte.blatt", blattHoehe = Math.max(0.28, teil));
        tafelGroesse();
      },
    });
  });

  function tafelAuf(art, id = "", { weiter = false } = {}) {
    schrittBeenden();
    leerePunkteWeg(art === "punkt" || art === "kommentar" ? id : null);
    if (blatt && weiter && (blatt.art !== art || blatt.id !== id)) stapel.push(blatt);
    else if (!weiter) stapel = [];
    const vorher = gewaehlt();
    blatt = { art, id };
    auswahl = art === "punkt" ? id : null;
    tafelZeichnen({ neu: true });
    nachTafel(orteWechseln(vorher));
  }

  /** Ändert sich mit der Auswahl, welche möglichen Orte in schmalen Bahnen zu sehen sind? */
  const orteWechseln = (vorher) => vorher !== gewaehlt() && [vorher, gewaehlt()].some((key) => satz(key)?.orte?.length);

  function tafelZu() {
    if (!blatt) return;
    schrittBeenden();
    if (frage) {
      frage = "";
      gesucht = null;
      h.sucheZu();
    }
    const vorher = gewaehlt();
    blatt = null;
    auswahl = null;
    stapel = [];
    tafel.hidden = true;
    inhalt.innerHTML = "";
    wurzel.classList.remove("k-mit-tafel");
    leerePunkteWeg(null);
    if (!aktiv || !m) return;
    nachTafel(orteWechseln(vorher));
  }

  /** Ein neuer Punkt, in den nichts geschrieben wurde, bleibt nicht liegen. */
  function leerePunkteWeg(ausser) {
    const leer = [...ablage.saetze.values()].filter((s) => (s.t === "punkt" || s.t === "kommentar") && s.neu && !s.weg && s.id !== ausser && !s.titel && !s.text && !s.notiz && !s.antwort);
    if (!leer.length) return;
    ablage.setze(leer.map((s) => [K.schluessel(s), null]));
    zeichnen();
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
    const an = inhalt.contains(document.activeElement) ? document.activeElement : null;
    const marke = an?.dataset.satz ? { satz: an.dataset.satz, feld: an.dataset.feld, teil: an.dataset.teil || "", von: an.selectionStart, bis: an.selectionEnd } : null;
    const roll = inhalt.scrollTop;
    const offen = Boolean($("details[open]", inhalt));
    inhalt.innerHTML = TAFELN[blatt.art](s, blatt.id);
    if (offen) $("details", inhalt)?.setAttribute("open", "");
    tafel.dataset.art = blatt.art;
    tafel.hidden = false;
    tafelGroesse();
    wurzel.classList.add("k-mit-tafel");
    $$("textarea", inhalt).forEach(wachsen);
    inhalt.scrollTop = neu ? 0 : roll;
    if (marke && !neu) {
      const el = $$("[data-satz]", inhalt).find((e) => e.dataset.satz === marke.satz && e.dataset.feld === marke.feld && (e.dataset.teil || "") === marke.teil);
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
    const vorher = gewaehlt();
    blatt = b;
    auswahl = b.art === "punkt" ? b.id : null;
    tafelZeichnen({ neu: true });
    nachTafel(orteWechseln(vorher));
  }

  // ---------------------------------------------------------------- Handeln

  const punkteIn = (kap) => m.zeilen.get(kap)?.punkte || [];

  function neuerPunkt({ kap, bahn, index = null, figur } = {}) {
    const ort = kap ?? kapitelImBild();
    const [art, bahnId] = (bahn || (h.istHandy() && a.nur[0]) || (blatt?.art === "figur" ? `figur:${blatt.id}` : blatt?.art === "strang" ? `strang:${blatt.id}` : "")).split(":");
    const wer = figur || (art === "figur" && bahnId) || bild.lage.bahnen.find((b) => b.art === "figur")?.id || m.figuren.keys().next().value;
    const strang = art === "strang" ? bahnId || undefined : undefined;
    const id = neueId();
    aendern([[`punkt:${id}`, { t: "punkt", id, ort, rang: K.rangBei(punkteIn(ort), index ?? punkteIn(ort).length), figuren: wer ? [wer] : [], strang, stand: "plan", neu: true }]], { titel: "Neuer Punkt" });
    tafelAuf("punkt", id, { weiter: Boolean(blatt) });
    zeigePunkt(id, { nurWennNoetig: true });
    $(".k-gross", inhalt)?.focus({ preventScroll: true });
  }

  /** Ort wechseln: ans Ende des neuen Kapitels, oder an eine bestimmte Stelle. */
  function verlegen(p, ort, { index = null, felder = {}, anker = null } = {}) {
    const liste = punkteIn(ort).filter((x) => x.id !== p.id);
    const neu = { ort, rang: K.rangBei(liste, index ?? liste.length), ...felder };
    if (!("orte" in neu) && p.orte?.some((o) => o.id === ort)) neu.orte = p.orte.filter((o) => o.id !== ort);
    return feldSetzen(`punkt:${p.id}`, neu, { anker });
  }

  /** Warum etwas in dieses Kapitel gehört, falls es unter den möglichen steht. */
  const grundFuer = (s, ort) => K.moegliche(s).find((o) => o.id === ort)?.warum || "";

  /** Entscheidung oder Kommentar in ein anderes Kapitel. Solange noch andere offen sind, bleibt das bisherige möglich. */
  function umlegen(s, ort) {
    const orte = s.orte?.length ? K.moegliche(s).filter((o) => o.id !== ort) : [];
    feldSetzen(K.schluessel(s), { ort, ortwarum: grundFuer(s, ort), orte });
  }

  /** Dieses Kapitel gilt, die anderen möglichen fallen weg. */
  function festlegen(p, ort, { index = null, felder = {} } = {}) {
    const anfang = p.orte?.length;
    if (p.t !== "punkt") feldSetzen(K.schluessel(p), { ort, ortwarum: grundFuer(p, ort), orte: [] });
    else if (ort === p.ort && index === null) feldSetzen(`punkt:${p.id}`, { orte: [], ...felder });
    else verlegen(p, ort, { index, felder: { warum: p.orte?.find((o) => o.id === ort)?.warum || (ort === p.ort ? p.warum : ""), orte: [], ...felder } });
    if (anfang) h.toast(`„${p.titel || p.name}“ steht fest`, ortName(ort), 6000, zurueckKnopf);
  }

  function kappen(p, ort) {
    const [erster, ...rest] = p.orte || [];
    if (p.t !== "punkt" && ort === p.ort && erster) feldSetzen(K.schluessel(p), { ort: erster.id, ortwarum: erster.warum || "", orte: rest });
    else if (ort === p.ort && erster) verlegen(p, erster.id, { felder: { warum: erster.warum || "", orte: rest } });
    else feldSetzen(K.schluessel(p), { orte: (p.orte || []).filter((o) => o.id !== ort) });
  }

  function ruecken(p, schritt) {
    const liste = punkteIn(p.ort);
    const i = liste.findIndex((x) => x.id === p.id);
    const ziel = i + schritt;
    if (i < 0 || ziel < 0 || ziel >= liste.length) return;
    feldSetzen(`punkt:${p.id}`, { rang: K.rangBei(liste.filter((x) => x.id !== p.id), ziel) });
  }

  function wegSetzen(id, weg, art) {
    const w = m.wahlen.get(id);
    if (!w) return;
    if (art === "waehlen") {
      const auf = w.gewaehlt === weg;
      feldSetzen(`wahl:${id}`, { gewaehlt: auf ? "" : weg });
      if (!auf) h.toast(w.name, w.wege.find((x) => x.id === weg)?.name || "", 6000, zurueckKnopf);
      return;
    }
    const wege = w.wege.map((x) => (x.id === weg ? (x.weg ? { id: x.id, name: x.name, warum: x.warum } : { ...x, weg: true }) : x));
    if (wege.every((x) => x.weg)) return; // ein Weg muss bleiben
    feldSetzen(`wahl:${id}`, { wege, ...(w.gewaehlt === weg ? { gewaehlt: "" } : {}) });
  }

  /** Ein Weg wird in ein Kapitel gelegt: Er gilt, und zwar dort. Was erst danach geschieht, bleibt danach. */
  function wegLegen(id, weg, ort) {
    const w = m.wahlen.get(id);
    const folge = new Map(m.kapitel.map((k, i) => [k.id, i]));
    const punkte = m.punkte.filter((p) => p.wahl?.includes(`${id}/${weg}`)).sort((p, q) => (folge.get(p.ort) ?? 999) - (folge.get(q.ort) ?? 999) || (p.rang ?? 0) - (q.rang ?? 0));
    const liste = [[`wahl:${id}`, K.setzeAlle(w, { gewaehlt: weg, ort, ortwarum: grundFuer(w, ort), orte: [] })]];
    const da = [...punkteIn(ort)].filter((p) => !punkte.includes(p));
    punkte.forEach((p, i) => {
      if (i && (folge.get(p.ort) ?? 999) > folge.get(ort)) return;
      const rang = K.rangBei(da, da.length);
      const neu = K.setzeAlle(p, { ort, rang, orte: [] });
      da.push(neu);
      liste.push([`punkt:${p.id}`, neu]);
    });
    aendern(liste, { titel: w.name });
    h.toast(`${w.name} ${w.wege.find((x) => x.id === weg)?.name || ""}`, ortName(ort), 6000, zurueckKnopf);
  }

  // -- Ansicht

  function ansichtSetzen(tun, optionen = {}) {
    tun();
    merkeAnsicht();
    zeichnen({ modell: false, ...optionen });
    if (blatt && ["ebenen", "figur", "strang", "kommentare"].includes(blatt.art)) tafelZeichnen();
  }

  const bahnOeffnen = (key, offen) => ansichtSetzen(() => { a.offen[key] = offen; if (offen && a.breite[key] < BREITE.min) delete a.breite[key]; }, { anker: `b:${key}` });

  function detailSetzen(wert) {
    const neu = grenzen(Math.round(wert), DETAIL);
    if (neu === a.detail) return;
    ansichtSetzen(() => { a.detail = neu; a.hoehen = {}; }, { anker: auswahl && bild.lage.punkte.get(auswahl)?.o ? `i:punkt:${auswahl}` : null });
  }

  function kapitelImBild() {
    const oben = feld.scrollTop + 30;
    const zeilen = (bild?.lage?.zeilen || []).filter((z) => z.art === "kapitel" && z.h > 0);
    return (zeilen.find((z) => z.y + z.h > oben) || zeilen.at(-1))?.k.id || m.kapitel.at(-1)?.id || "";
  }

  let ortTimer = 0;
  function ortMelden() {
    ortTimer ||= requestAnimationFrame(() => {
      ortTimer = 0;
      if (aktiv && bild?.lage) h.ort(ortName(kapitelImBild()));
    });
  }

  function teilOeffnen(kap) {
    const zeile = bild.lage.zeilen.find((z) => z.art === "kapitel" && z.k.id === kap);
    if (!zeile || zeile.faktor) return false;
    a.teile[zeile.teil.id] = 1;
    merkeAnsicht();
    return true;
  }

  const rollen = (ziel, sanft = true) => bild.rolle(ziel, sanft ? 280 : 0);
  const kopfHoehe = () => bild.kopf.offsetHeight;

  function zeigeKapitel(id, { sanft = false } = {}) {
    const k = m?.zeilen.get(String(id));
    if (!k) return false;
    let neu = teilOeffnen(k.id);
    if (k.jahr && k.jahr < chronikEnde() && !a.chronik) {
      a.chronik = true;
      neu = true;
    }
    if (neu) zeichnen({ dauer: 0, modell: false });
    const zeile = bild.lage.zeilen.find((z) => z.art === "kapitel" && z.k.id === k.id);
    if (!zeile) return false;
    rollen({ top: zeile.y }, sanft);
    return true;
  }

  /** Den Punkt ins Bild holen; ist seine Figur, sein Konflikt oder Teil ausgeblendet, wird eingeblendet. */
  function zeigePunkt(id, { nurWennNoetig = false, leise = false } = {}) {
    const p = satz(`punkt:${id}`);
    if (!p || p.weg || !m.zeilen.has(p.ort)) return;
    let neu = teilOeffnen(p.ort);
    if (!bild.lage.punkte.has(id)) {
      a.nur = [];
      if (!punktZeigen(p, a) || (a.sicht === "konflikte" && istAus(a, "strang", p.strang))) {
        delete a.aus[`strang:${p.strang}`];
        delete a.aus[`stand:${p.stand || "plan"}`];
      }
      if (!(p.figuren || []).some((f) => !istAus(a, "figur", f))) delete a.aus[`figur:${p.figuren?.[0]}`];
      a.chronik = true;
      merkeAnsicht();
      neu = true;
    }
    if (neu) zeichnen({ dauer: 0, modell: false });
    const item = bild.lage.punkte.get(id);
    if (!item) return;
    insBild(item, nurWennNoetig);
    if (leise) return;
    const el = bild.els.get(`i:punkt:${id}`);
    el.classList.add("leuchtet");
    setTimeout(() => el.classList.remove("leuchtet"), 1300);
  }

  /** Das Zeichen einer Entscheidung ins Bild holen: in ihrem Kapitel oder dort, wo es angeklickt wurde. */
  function zeigeWahl(id, kap = "") {
    const ort = kap || m.kapitel.find((k) => k.wahlen.some((x) => x.wahl.id === id && !x.ort))?.id;
    if (!ort) return;
    if (teilOeffnen(ort)) zeichnen({ dauer: 0, modell: false });
    const item = bild.lage.items.find((i) => i.key === `wahl:${id}${kap ? `@${kap}` : ""}`);
    if (item) insBild(item, true);
    else zeigeKapitel(ort, { sanft: true });
  }

  /** So weit rollen, dass ein Zeichen neben der Tafel zu sehen ist. */
  function insBild(item, nurWennNoetig) {
    const unten = h.istHandy() && !tafel.hidden ? window.innerHeight - tafel.offsetHeight - feld.getBoundingClientRect().top : feld.clientHeight;
    const hoehe = unten - kopfHoehe();
    const ziel = {};
    if (!nurWennNoetig || item.y < feld.scrollTop + 8 || item.y + item.h > feld.scrollTop + hoehe - 8) ziel.top = item.y - Math.max(20, hoehe * 0.3);
    if (!h.istHandy()) {
      const breite = feld.clientWidth - bild.lage.kap;
      const links = item.x - bild.lage.kap - feld.scrollLeft;
      if (links < 0 || links + item.w > breite) ziel.left = item.x - bild.lage.kap - Math.max(20, (breite - item.w) / 3);
    }
    if (Object.keys(ziel).length) rollen(ziel);
  }

  function loeschen() {
    if (!["punkt", "figur", "strang", "kommentar"].includes(blatt?.art)) return;
    const key = `${blatt.art}:${blatt.id}`;
    const s = satz(key);
    if (blatt.art === "figur" && m.punkte.some((p) => p.figuren?.length === 1 && p.figuren[0] === blatt.id)) {
      h.toast("Diese Figur hat noch eigene Punkte");
      return;
    }
    const liste = [[key, K.entferne(s)]];
    for (const p of ["punkt", "kommentar"].includes(blatt.art) ? [] : m.punkte) {
      if (blatt.art === "strang" && p.strang === s.id) liste.push([`punkt:${p.id}`, K.setze(p, "strang", "")]);
      if (blatt.art === "figur" && p.figuren?.includes(s.id)) liste.push([`punkt:${p.id}`, K.setze(p, "figuren", p.figuren.filter((f) => f !== s.id))]);
    }
    const vorige = stapel.pop() || null;
    blatt = vorige;
    auswahl = vorige?.art === "punkt" ? vorige.id : null;
    if (!vorige) {
      tafel.hidden = true;
      inhalt.innerHTML = "";
      wurzel.classList.remove("k-mit-tafel");
    }
    aendern(liste, { titel: nameVon(s) });
    h.toast(`„${nameVon(s)}“ gelöscht`, "", 6000, zurueckKnopf);
  }

  function wahlAuf(id, { weiter = false, kap = "" } = {}) {
    tafelAuf("wahl", id, { weiter });
    zeigeWahl(id, kap);
  }

  /** Einen Kommentar öffnen; die Stelle, an die sein Vorschlag gehört, kommt ins Bild, sonst der erste Punkt, um den es geht. */
  function kommentarAuf(id, { weiter = false } = {}) {
    tafelAuf("kommentar", id, { weiter });
    const { zu = [], ort = "" } = satz(`kommentar:${id}`) || {};
    const da = kommentarPunkte({ zu: zu.filter((key) => key.startsWith("punkt:")) });
    const punkt = m.kapitel.flatMap((k) => k.punkte).find((p) => da.has(p.id) && (!ort || p.ort === ort));
    const kap = ort || zu.find((key) => key.startsWith("kapitel:"))?.slice(8);
    if (punkt) zeigePunkt(punkt.id, { nurWennNoetig: true, leise: true });
    else if (kap) zeigeKapitel(kap, { sanft: true });
  }

  const heute = () => {
    const d = new Date();
    const zz = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${zz(d.getMonth() + 1)}-${zz(d.getDate())}`;
  };
  const deutsch = () => new Date().toLocaleString("de-DE", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const datei = (text, name) => h.herunterladen(new Blob([text], { type: "text/markdown;charset=utf-8" }), name);

  async function einlesen(input) {
    const file = input.files?.[0];
    if (!file) return;
    const liste = K.leseEinfuhr(await file.text()).filter((s) => s.id && s.t !== "karte").map((s) => [K.schluessel(s), s]);
    if (!liste.length) h.toast("In der Datei steht keine Karte");
    else aendern(liste, { titel: file.name });
    input.value = "";
  }

  const umschalten = (art) => () => (blatt?.art === art ? tafelZu() : tafelAuf(art));
  const punktVon = (el) => satz(`punkt:${el.dataset.punkt || blatt.id}`);
  const ortVon = (el) => satz(el.dataset.von || `punkt:${el.dataset.punkt}`); // wessen Ort: Punkt, Entscheidung oder Kommentar

  const HANDLUNG = {
    zu: tafelZu,
    zurueck,
    ebenen: umschalten("ebenen"),
    fragen: umschalten("fragen"),
    aenderungen: umschalten("aenderungen"),
    kommentare: umschalten("kommentare"),
    kommentar: (el) => kommentarAuf(el.dataset.kommentar, { weiter: tafel.contains(el) }),
    blase(el) { // mehrere: die Tafel des Eintrags zeigt sie alle
      const liste = m.kommentarZu.get(el.dataset.key) || [];
      const [art, id] = el.dataset.key.split(":");
      if (liste.length === 1) kommentarAuf(liste[0].id, { weiter: false });
      else tafelAuf(art, id);
    },
    kommentarweiter(el) {
      const offen = m.kommentare.filter((k) => !k.erledigt || k.id === blatt.id);
      const i = offen.findIndex((k) => k.id === blatt.id);
      const ziel = offen[(i + Number(el.dataset.schritt) + offen.length) % offen.length];
      if (!ziel || ziel.id === blatt.id) return;
      const zurueckZu = stapel;
      kommentarAuf(ziel.id, { weiter: false });
      stapel = zurueckZu; // „zurück“ führt weiter dorthin, woher man kam
      tafelZeichnen({ neu: true });
    },
    kommentarneu(el) {
      const id = neueId();
      aendern([[`kommentar:${id}`, { t: "kommentar", id, zu: [el.dataset.zu], neu: true }]], { titel: "Neuer Kommentar" });
      tafelAuf("kommentar", id, { weiter: true });
      $(".k-gross", inhalt)?.focus({ preventScroll: true });
    },
    ziel(el) {
      const [art, id] = el.dataset.key.split(":");
      if (art === "kapitel") zeigeKapitel(id, { sanft: true });
      if (art === "punkt") HANDLUNG.punkt({ dataset: { punkt: id } });
      else tafelAuf(art, id, { weiter: true });
    },
    erledigt: () => feldSetzen(`kommentar:${blatt.id}`, { erledigt: !satz(`kommentar:${blatt.id}`).erledigt }),
    gewicht: (el) => feldSetzen(`kommentar:${blatt.id}`, { gewicht: Number(el.dataset.gewicht) }),
    ansicht(el) {
      if (a.sicht === el.dataset.sicht) return;
      ansichtSetzen(() => { a.sicht = el.dataset.sicht; a.nur = []; });
    },
    folge(el) {
      if (a.folge === el.dataset.folge) return;
      const kap = (auswahl && satz(`punkt:${auswahl}`)?.ort) || kapitelImBild(); // was man gerade ansieht, bleibt im Bild
      a.folge = el.dataset.folge;
      m = modellLesen();
      const teil = m.teile.find((t) => t.kapitel.some((k) => k.id === kap));
      if (teil && h.istHandy()) a.teile[teil.id] = 1;
      ansichtSetzen(() => {}, { anker: `z:kapitel:${kap}`, dauer: 420 });
      if (blatt) tafelZeichnen();
    },
    neu: (el) => neuerPunkt({ kap: el.dataset.kap, figur: el.dataset.figur }),
    hier: () => neuerPunkt(JSON.parse(hier.dataset.stelle)),
    figur: (el) => tafelAuf("figur", el.dataset.figur, { weiter: tafel.contains(el) }),
    strang: (el) => tafelAuf("strang", el.dataset.strang, { weiter: tafel.contains(el) }),
    wahl: (el) => wahlAuf(el.closest("[data-wahlid]").dataset.wahlid, { weiter: tafel.contains(el) }),
    kapitel: (el) => tafelAuf("kapitel", el.closest("[data-kap]").dataset.kap),
    punkt(el) {
      tafelAuf("punkt", el.dataset.punkt, { weiter: true });
      zeigePunkt(el.dataset.punkt, { nurWennNoetig: true });
    },
    zusatz(el) {
      const [art, id] = el.dataset.key.split(":");
      if (satz(el.dataset.key)?.weg) return;
      if (art === "punkt") HANDLUNG.punkt({ dataset: { punkt: id } });
      else if (["figur", "strang", "wahl", "kapitel", "kommentar"].includes(art)) tafelAuf(art, id, { weiter: true });
    },
    zuruecknehmen: (el) => aendern([[el.dataset.key, K.zurueckgenommen(satz(el.dataset.key))]]),
    lesen: (el) => h.leseKapitel(el.dataset.kap),
    hin: (el) => zeigeKapitel(el.dataset.ort, { sanft: true }),
    auf: (el) => bahnOeffnen(el.closest("[data-bahn]").dataset.bahn, true),
    zuklappen: (el) => bahnOeffnen(el.closest("[data-bahn]").dataset.bahn, false),
    bahn(el) {
      const [art, id] = el.closest("[data-bahn]").dataset.bahn.split(":");
      if (id) tafelAuf(art, id);
    },
    gruppe(el) {
      const id = el.closest("[data-gruppe]").dataset.gruppe;
      const bahnen = bild.lage.bahnen.filter((b) => b.gruppe?.id === id);
      const auf = !bahnen.some((b) => b.offen);
      ansichtSetzen(() => { for (const b of bahnen) a.offen[b.key] = auf; }, { anker: `b:${bahnen[0].key}` });
    },
    teil(el) {
      const id = el.closest("[data-teil]").dataset.teil;
      const zeile = bild.lage.zeilen.find((z) => z.key === `teil:${id}`);
      ansichtSetzen(() => { a.teile[id] = zeile.faktor > 0 ? 0 : 1; }, { anker: `z:teil:${id}`, dauer: 320 });
    },
    sicht: (el) => ansichtSetzen(() => {
      if (a.aus[el.dataset.schicht]) delete a.aus[el.dataset.schicht];
      else a.aus[el.dataset.schicht] = true;
      if (el.dataset.schicht.startsWith("figur:")) a.nur = a.nur.filter((k) => k !== el.dataset.schicht);
    }),
    schicht: (el) => ansichtSetzen(() => { a[el.dataset.schicht] = !a[el.dataset.schicht]; }),
    gruppensicht: (el) => ansichtSetzen(() => {
      const g = m.gruppen.find((x) => x.id === el.closest("[data-gruppe]").dataset.gruppe);
      const an = g.figuren.some((f) => !istAus(a, "figur", f.id));
      for (const f of g.figuren) {
        if (an) a.aus[`figur:${f.id}`] = true;
        else delete a.aus[`figur:${f.id}`];
      }
    }),
    standard: () => ansichtSetzen(() => Object.assign(a, structuredClone(ANFANG))),
    nur: (el) => ansichtSetzen(() => {
      const key = el.dataset.bahn;
      a.nur = a.nur.includes(key) ? a.nur.filter((x) => x !== key) : [...a.nur, key];
    }),
    alle: () => ansichtSetzen(() => { a.nur = []; }),
    neuefigur(el) {
      const id = neueId();
      const farben = ["#c03f5e", "#3362c6", "#179481", "#793ba2", "#c87502", "#0f729c", "#5ba044", "#9b513b", "#8d66d5", "#179fa6"];
      const benutzt = new Set([...m.figuren.values()].map((f) => f.farbe));
      const farbe = farben.find((f) => !benutzt.has(f)) || farben[m.figuren.size % farben.length];
      a.offen[`figur:${id}`] = true;
      merkeAnsicht();
      aendern([[`figur:${id}`, { t: "figur", id, name: "Neue Figur", kurz: "Neue Figur", gruppe: el.closest("[data-gruppe]").dataset.gruppe, farbe, neu: true }]]);
      tafelAuf("figur", id, { weiter: true });
      $(".k-gross", inhalt)?.select();
    },
    neuerstrang() {
      const id = neueId();
      a.offen[`strang:${id}`] = true;
      merkeAnsicht();
      aendern([[`strang:${id}`, { t: "strang", id, name: "Neuer Konflikt", neu: true }]]);
      tafelAuf("strang", id, { weiter: true });
      $(".k-gross", inhalt)?.select();
    },
    loeschen,
    frueher: (el) => ruecken(punktVon(el), -1),
    spaeter: (el) => ruecken(punktVon(el), 1),
    festlegen: (el) => festlegen(ortVon(el), el.dataset.ort),
    kappen: (el) => kappen(ortVon(el), el.dataset.ort),
    fuehrt: (el) => feldSetzen(`punkt:${blatt.id}`, { figuren: [el.dataset.figur, ...punktVon({ dataset: {} }).figuren.filter((f) => f !== el.dataset.figur)] }),
    figurweg: (el) => feldSetzen(`punkt:${blatt.id}`, { figuren: punktVon({ dataset: {} }).figuren.filter((f) => f !== el.dataset.figur) }),
    stand: (el) => feldSetzen(`punkt:${blatt.id}`, { stand: el.dataset.stand }),
    schalter: (el) => feldSetzen(`punkt:${blatt.id}`, { [el.dataset.feld]: !satz(`punkt:${blatt.id}`)[el.dataset.feld] }),
    waehlen: (el) => wegSetzen(el.closest("[data-wahlid]").dataset.wahlid, el.dataset.weg, "waehlen"),
    verwerfen: (el) => wegSetzen(el.closest("[data-wahlid]").dataset.wahlid, el.dataset.weg, "verwerfen"),
    async kopieren() {
      if (await h.kopieren(K.aenderungenText(ablage.saetze.values(), h.kapitel(), deutsch()))) h.toast("Kopiert");
    },
    laden: () => datei(K.aenderungenText(ablage.saetze.values(), h.kapitel(), deutsch()), `Karte Änderungen ${heute()}.md`),
    ganzekarte: () => datei(`${K.karteMarkdown(ablage.text, h.kapitel())}\n\`\`\`jsonl\n${[...ablage.saetze.values()].map(K.zeile).join("\n")}\n\`\`\`\n`, `Karte ${heute()}.md`),
  };

  // ---------------------------------------------------------------- Klicken

  let keinKlick = false; // nach dem Ziehen folgt noch ein Klick: der öffnet nichts
  function klick(event) {
    if (keinKlick) return;
    const el = event.target.closest("[data-act]");
    if (el) {
      if (el.matches("button")) event.preventDefault();
      HANDLUNG[el.dataset.act]?.(el);
      return;
    }
    if (!feld.contains(event.target)) return;
    const punkt = event.target.closest(".k-punkt");
    if (punkt) {
      tippZu();
      if (punkt.dataset.wahlid) {
        if (blatt?.art === "wahl" && blatt.id === punkt.dataset.wahlid) tafelZu();
        else wahlAuf(punkt.dataset.wahlid, { kap: punkt.dataset.geist || "" });
      } else if (auswahl === punkt.dataset.punkt && !punkt.dataset.geist) tafelZu();
      else {
        tafelAuf("punkt", punkt.dataset.punkt);
        if (!punkt.dataset.geist) zeigePunkt(punkt.dataset.punkt, { nurWennNoetig: true, leise: true });
      }
      return;
    }
    const linie = event.target.closest(".k-treffer");
    const bahn = linie ? bild.lage.nach.get(linie.closest("[data-bahn]").dataset.bahn) : bild.bahnBei(bild.imPlan(event.clientX, event.clientY)[0]);
    if (bahn && !bahn.offen && event.target.closest(".k-plan")) {
      tippZu();
      bahnOeffnen(bahn.key, true);
      return;
    }
    if (linie) {
      tippZu();
      const ast = linie.dataset.ast;
      if (ast?.includes("/")) tafelAuf("wahl", ast.split("/")[0]);
      else if (ast) tafelAuf("strang", ast);
      else if (bahn.id) tafelAuf(bahn.art, bahn.id);
      return;
    }
    if (blatt && !gesucht) tafelZu();
  }
  wurzel.addEventListener("click", klick);
  const leisteOben = () => !wurzel.contains(leiste); // unten liegt sie in der Karte: dort kommt das Ereignis schon an
  leiste.addEventListener("click", (event) => { if (leisteOben()) klick(event); });
  leiste.addEventListener("input", (event) => { if (event.target.type === "range") detailSetzen(Number(event.target.value)); });

  feld.addEventListener("dblclick", (event) => {
    if (h.istHandy() || event.target.closest(".k-punkt, .k-spalte, .k-kopf, .k-treffer, button")) return;
    const [x, y] = bild.imPlan(event.clientX, event.clientY);
    const stelle = bild.stelleBei(x, y);
    if (stelle) neuerPunkt({ kap: stelle.zeile.k.id, bahn: stelle.bahn.key, index: stelle.index });
  });

  feld.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (Date.now() - (feld.radZeit || 0) < 120) return;
    feld.radZeit = Date.now();
    detailSetzen(a.detail + (event.deltaY < 0 ? 1 : -1));
  }, { passive: false });

  // ---------------------------------------------------------------- Schreiben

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
    else if (name === "konkret") wert = s.konkret.map((t, i) => (String(i) === el.dataset.teil ? wert : t));
    else if (name === "wege") wert = s.wege.map((w) => (w.id === el.dataset.teil ? { ...w, warum: wert } : w));
    if (name === "ort" && s.t === "punkt") {
      verlegen(s, wert);
      zeigePunkt(s.id, { nurWennNoetig: true });
    } else if (name === "ort") umlegen(s, wert);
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
      feldSetzen(`punkt:${blatt.id}`, { figuren: [...(satz(`punkt:${blatt.id}`).figuren || []), el.value] });
    } else if (el.dataset.wahl === "ortdazu" && el.value) {
      const s = satz(`${blatt.art}:${blatt.id}`);
      feldSetzen(K.schluessel(s), { ...(blatt.art === "wahl" ? { ort: K.wahlOrt(s, m) } : {}), orte: [...(s.orte || []), { id: el.value }] });
    } else if (el.tagName === "SELECT" && el.dataset.satz) eingabe(el, { tippt: false });
    else if (el.dataset.satz) schrittBeenden();
  });

  tafel.addEventListener("focusout", (event) => {
    if (!event.target.dataset?.satz) return;
    schrittBeenden();
    if (ablage.offen.size) ablage.planen(200);
  });

  // ---------------------------------------------------------------- Tastatur

  /** Pfeiltasten: in der Bahn auf und ab, nach links und rechts zum nächsten Punkt der Nachbarbahn. */
  function nachbar(el, taste) {
    const item = bild.lage.items.find((i) => bild.els.get(`i:${i.key}`) === el);
    if (!item) return null;
    const sichtbar = bild.lage.items.filter((i) => i.o);
    if (taste === "ArrowUp" || taste === "ArrowDown") {
      const reihe = sichtbar.filter((i) => bild.lage.handy || i.bahn === item.bahn).sort((p, q) => p.y - q.y);
      return reihe[reihe.indexOf(item) + (taste === "ArrowDown" ? 1 : -1)];
    }
    const richtung = taste === "ArrowRight" ? 1 : -1;
    const bahnen = bild.lage.bahnen;
    for (let i = bahnen.indexOf(item.bahn) + richtung; i >= 0 && i < bahnen.length; i += richtung) {
      const reihe = sichtbar.filter((x) => x.bahn === bahnen[i]);
      if (reihe.length) return reihe.reduce((p, q) => (Math.abs(q.c - item.c) < Math.abs(p.c - item.c) ? q : p));
    }
    return null;
  }

  function tasten(event) {
    const t = (event.key || "").toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (t === "z" || t === "y")) {
      event.preventDefault();
      event.stopPropagation();
      schrittBeenden();
      h.rueckgaengig(t === "z" && !event.shiftKey);
      return;
    }
    if (event.key === "Escape") {
      if (zug) {
        event.preventDefault();
        event.stopPropagation();
        zugEnde(false, { gehalten: true });
      } else if (blatt) {
        event.preventDefault();
        event.stopPropagation();
        const war = auswahl;
        tafelZu();
        if (war) bild.els.get(`i:punkt:${war}`)?.focus({ preventScroll: true });
      }
      return;
    }
    const griff = event.target.closest?.("[data-griff]");
    if (griff && griffTaste(griff, event)) return;
    if (event.key === "Enter" && event.target.matches(".k-gross, .k-gruppenkopf input")) {
      event.preventDefault();
      const naechste = event.target.matches(".k-gross") ? event.target.nextElementSibling : null;
      if (naechste?.matches("textarea")) naechste.focus();
      else event.target.blur();
      return;
    }
    const punkt = event.target.matches?.(".k-punkt") ? event.target : null;
    if (!punkt) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      punkt.click();
      $(".k-gross", inhalt)?.focus();
    } else if (event.key.startsWith("Arrow") && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const ziel = nachbar(punkt, event.key);
      if (!ziel) return;
      event.preventDefault();
      event.stopPropagation();
      const el = bild.els.get(`i:${ziel.key}`);
      el.focus({ preventScroll: true });
      if (ziel.art === "punkt") zeigePunkt(ziel.p.id, { nurWennNoetig: true, leise: true });
    }
  }
  wurzel.addEventListener("keydown", tasten);
  leiste.addEventListener("keydown", (event) => { if (leisteOben() && event.key === "Escape") tasten(event); });

  // ---------------------------------------------------------------- Größen: Bahn, Zeile, Teil, Kapitelspalte

  /** Was ein Griff verändert: { wert, setze(px), auto() } */
  function griffVon(el) {
    const art = el.dataset.griff;
    if (art === "kap") return { achse: "x", wert: bild.lage.kap, setze: (px) => { a.kap = grenzen(px, KAPITEL); }, auto: () => { a.kap = null; } };
    if (art === "bahn") {
      const key = el.closest("[data-bahn]").dataset.bahn;
      const b = bild.lage.nach.get(key);
      return { achse: "x", wert: b.w, anker: `b:${key}`,
        setze(px) { // sehr schmal gezogen bleibt nur die Linie
          a.offen[key] = px > (BREITE.min + LINIE) / 2;
          if (a.offen[key]) a.breite[key] = grenzen(px, { min: BREITE.min, max: BREITE.grenze });
        },
        auto() { a.offen[key] = true; delete a.breite[key]; } };
    }
    if (art === "zeile") {
      const id = el.closest("[data-kap]").dataset.kap;
      const z = bild.lage.zeilen.find((x) => x.key === `kapitel:${id}`);
      return { achse: "y", wert: z.h, anker: `z:kapitel:${id}`, setze: (px) => { a.hoehen[id] = Math.max(24, px) / (z.faktor || 1); }, auto: () => { delete a.hoehen[id]; } };
    }
    const id = el.closest("[data-teil]").dataset.teil;
    const kapitel = bild.lage.zeilen.filter((x) => x.art === "kapitel" && x.teil.id === id);
    // wie hoch der Teil ist, wenn er ganz offen steht
    const probe = berechne(modellLesen(), { ...a, teile: { ...a.teile, [id]: 1 } }, { breite: planBreite(), handy: h.istHandy(), messen, ab: chronikEnde() });
    const ganz = probe.zeilen.filter((x) => x.art === "kapitel" && x.teil.id === id).reduce((n, x) => n + x.h, 0);
    const jetzt = kapitel.reduce((n, x) => n + x.h, 0);
    return { achse: "y", wert: jetzt, anker: `z:teil:${id}`,
      setze(px) { // von zu bis weit offen: die Kapitel wachsen gleichmäßig mit
        const f = grenzen(px / Math.max(1, ganz), { min: 0, max: 2.5 });
        a.teile[id] = f < 0.05 ? 0 : Math.abs(f - 1) < 0.03 ? 1 : f;
      },
      auto() { a.teile[id] = 1; } };
  }

  wurzel.addEventListener("pointerdown", (event) => {
    const el = event.target.closest("[data-griff]");
    if (!el || event.button) return;
    event.stopPropagation();
    tippZu();
    const g = griffVon(el);
    const vorher = structuredClone(a);
    el.classList.add("aktiv");
    ziehen(event, {
      zeiger: g.achse === "x" ? "col-resize" : "row-resize",
      bewegt(dx, dy) {
        g.setze(g.wert + (g.achse === "x" ? dx : dy));
        zeichnen({ dauer: 0, modell: false, anker: g.anker });
      },
      ende(ok) {
        el.classList.remove("aktiv");
        if (!ok) Object.assign(a, vorher);
        merkeAnsicht();
        zeichnen({ modell: false, anker: g.anker, dauer: ok ? 140 : 200 });
        keinKlick = true;
        setTimeout(() => { keinKlick = false; }, 0);
      },
    });
  }, true);

  wurzel.addEventListener("dblclick", (event) => {
    const el = event.target.closest("[data-griff]");
    if (!el) return;
    event.stopPropagation();
    const g = griffVon(el);
    ansichtSetzen(() => g.auto(), { anker: g.anker });
  }, true);

  function griffTaste(el, event) {
    const g = griffVon(el);
    const schritt = (g.achse === "x" ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 })[event.key];
    if (!schritt && event.key !== "Enter") return false;
    event.preventDefault();
    event.stopPropagation();
    ansichtSetzen(() => (schritt ? g.setze(g.wert + schritt * 24) : g.auto()), { anker: g.anker });
    return true;
  }

  // ---------------------------------------------------------------- Zeigen mit der Maus

  let zeigt = null;
  feld.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse" || zug) return;
    const el = event.target.closest(".k-punkt, .k-treffer");
    if (el === zeigt) return;
    zeigt?.closest?.(".k-strecke")?.classList.remove("heiss");
    zeigt = el;
    clearTimeout(tippTimer);
    if (!el) {
      tippZu();
      bezugZeigen();
    } else if (el.matches(".k-punkt")) {
      bezugZeigen(el.dataset.wahlid ? `wahl:${el.dataset.wahlid}` : `punkt:${el.dataset.punkt}`);
      const eng = el.classList.contains("klein");
      tipp.hidden = true;
      tippTimer = setTimeout(() => tippPunkt(el), eng ? 60 : 550);
    } else {
      el.closest(".k-strecke").classList.add("heiss");
      tippTimer = setTimeout(() => { if (zeigt === el) tippLinie(el, event); }, 80);
    }
  });
  feld.addEventListener("pointerleave", (event) => {
    if (event.relatedTarget === hier || hier.contains(event.relatedTarget)) return;
    zeigt?.closest?.(".k-strecke")?.classList.remove("heiss");
    zeigt = null;
    tippZu();
    bezugZeigen();
    hier.hidden = true;
  });
  feld.addEventListener("scroll", () => {
    tippZu();
    hier.hidden = true;
    ortMelden();
  }, { passive: true });

  // „+“ in einem leeren Feld: legt dort einen Punkt an
  feld.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || zug || schwenk || !bild?.lage || bild.lage.handy || !bild.ruhig) return;
    const [x, y] = bild.imPlan(event.clientX, event.clientY);
    const frei = event.target.closest(".k-plan") && !event.target.closest(".k-punkt, .k-spalte, .k-treffer");
    const stelle = frei && bild.stelleBei(x, y);
    if (!stelle || !stelle.bahn?.offen) {
      hier.hidden = true;
      return;
    }
    const r = wurzel.getBoundingClientRect();
    const plan = bild.plan.getBoundingClientRect();
    hier.style.left = `${plan.left - r.left + stelle.bahn.x + stelle.bahn.text - 4}px`;
    hier.style.top = `${event.clientY - r.top - 11}px`;
    hier.dataset.stelle = JSON.stringify({ kap: stelle.zeile.k.id, bahn: stelle.bahn.key, index: stelle.index });
    hier.title = `${stelle.bahn.kurz} · ${stelle.zeile.k.name}`;
    hier.setAttribute("aria-label", `Neuer Punkt: ${hier.title}`);
    hier.hidden = false;
  });

  // Leere Fläche anfassen und schieben (Maus; Finger rollen von selbst)
  let schwenk = null;
  feld.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !event.target.closest(".k-plan") || event.target.closest(".k-punkt, .k-spalte, button, [data-griff]")) return;
    schwenk = { x: event.clientX, y: event.clientY, l: feld.scrollLeft, t: feld.scrollTop, los: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (!schwenk) return;
    const dx = event.clientX - schwenk.x;
    const dy = event.clientY - schwenk.y;
    if (!schwenk.los && Math.hypot(dx, dy) < 5) return;
    schwenk.los = true;
    wurzel.classList.add("k-schwenkt");
    hier.hidden = true;
    feld.scrollLeft = schwenk.l - dx;
    feld.scrollTop = schwenk.t - dy;
  });
  window.addEventListener("pointerup", () => {
    if (schwenk?.los) {
      keinKlick = true;
      setTimeout(() => { keinKlick = false; }, 0);
    }
    schwenk = null;
    wurzel.classList.remove("k-schwenkt");
  });

  // ---------------------------------------------------------------- Punkte, Entscheidungen und Wege ziehen

  /** Was angefasst wurde: { art: "punkt" | "wahl" | "weg", id, weg } */
  function angefasst(target) {
    if (target.closest("button:not([data-zieh]), select, textarea, input, [data-griff]")) return null;
    const imFeld = target.closest(".k-punkt");
    if (imFeld) return { el: imFeld, art: imFeld.dataset.wahlid ? "wahl" : "punkt", id: imFeld.dataset.wahlid || imFeld.dataset.punkt, geist: imFeld.dataset.geist };
    const el = target.closest("[data-zieh]");
    if (!el) return null;
    const art = el.dataset.zieh;
    return { el, art, id: art === "punkt" ? el.dataset.punkt : el.dataset.wahlid, weg: el.dataset.weg };
  }

  wurzel.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || zug || !bild?.lage) return;
    const was = angefasst(event.target);
    if (!was) return;
    zug = { ...was, x: event.clientX, y: event.clientY, mx: event.clientX, my: event.clientY, zeiger: event.pointerId, los: false, finger: event.pointerType !== "mouse" };
    // Finger: erst nach kurzem Halten, sonst rollt die Karte
    if (zug.finger) zug.warte = setTimeout(() => { if (zug) { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(12); zugLos(); } }, 380);
  });

  window.addEventListener("pointermove", (event) => {
    if (!zug || event.pointerId !== zug.zeiger) return;
    zug.mx = event.clientX;
    zug.my = event.clientY;
    if (!zug.los) {
      const weit = Math.hypot(event.clientX - zug.x, event.clientY - zug.y);
      if (zug.finger) {
        if (weit > 9) zugEnde(false);
        return;
      }
      if (weit < 5) return;
      zugLos();
    }
    event.preventDefault();
    zugZeigen();
  });
  wurzel.addEventListener("touchmove", (event) => { if (zug?.los) event.preventDefault(); }, { passive: false });
  wurzel.addEventListener("contextmenu", (event) => { if (zug?.finger) event.preventDefault(); });

  function zugLos() {
    zug.los = true;
    tippZu();
    bezugZeigen(null);
    hier.hidden = true;
    window.getSelection()?.removeAllRanges();
    const p = zug.art === "punkt" ? satz(`punkt:${zug.id}`) : null;
    const w = zug.art === "punkt" ? null : m.wahlen.get(zug.id);
    zug.schatten = document.createElement("div");
    zug.schatten.className = "k-schatten kf";
    const farbe = m.figuren.get(p ? p.figuren?.[0] : w.figur)?.farbe || "#777777";
    zug.schatten.setAttribute("style", `--h:${farbe};--d:${K.dunkleFarbe(farbe)}`);
    zug.schatten.innerHTML = p ? `${knoten(p, { klein: true })}<span>${esc(p.titel) || "…"}</span>`
      : `${icon("gabel")}<span>${esc(zug.weg ? w.wege.find((x) => x.id === zug.weg)?.name : w.name)}</span>`;
    wurzel.append(zug.schatten);
    zug.linie = Object.assign(document.createElement("div"), { className: "k-ziel kf", hidden: true });
    bild.plan.append(zug.linie);
    zug.el.classList.add("zieht");
    wurzel.classList.add("k-zieht");
    // Wo er noch in Frage kommt, leuchtet das Kapitel
    if ((p || w).orte?.length) for (const ort of K.moegliche(p || w)) bild.els.get(`h:kapitel:${ort.id}`)?.classList.add("moeglich");
    if (h.istHandy() && tafel.contains(zug.el)) tafel.classList.add("weicht"); // die Karte darunter wird frei
    zug.takt = setInterval(zugRollen, 16);
    zugZeigen();
  }

  function zugZeigen() {
    if (!zug?.los) return;
    zug.schatten.style.transform = `translate(${zug.mx + (zug.finger ? -40 : 10)}px, ${zug.my + (zug.finger ? -54 : 8)}px)`;
    const f = feld.getBoundingClientRect();
    const t = tafel.hidden || tafel.classList.contains("weicht") ? null : tafel.getBoundingClientRect();
    const drin = zug.mx >= f.left && zug.mx <= f.right && zug.my >= f.top + kopfHoehe() && zug.my <= f.bottom && !(t && zug.mx >= t.left && zug.my >= t.top);
    const [x, y] = bild.imPlan(zug.mx, zug.my);
    const eigene = bild.lage.punkte.get(zug.id)?.bahn;
    let bahn = zug.art === "punkt" ? bild.bahnBei(x) : null;
    if (bild.lage.handy || x < feld.scrollLeft + bild.lage.kap || !bahn) bahn = eigene || bild.lage.bahnen[0];
    const ziel = drin ? bild.stelleBei(x, y, { ohne: zug.id, bahn }) : null;
    const zeile = ziel?.zeile || null;
    if (zug.zeile !== zeile) {
      if (zug.zeile) bild.els.get(`h:${zug.zeile.key}`)?.classList.remove("ziel");
      if (zeile) bild.els.get(`h:${zeile.key}`)?.classList.add("ziel");
      if (zug.zeile) bild.els.get(`z:${zug.zeile.key}`)?.classList.remove("ziel");
      if (zeile) bild.els.get(`z:${zeile.key}`)?.classList.add("ziel");
      zug.zeile = zeile;
    }
    zug.ziel = ziel;
    zug.linie.hidden = !ziel || zug.art !== "punkt";
    if (ziel && zug.art === "punkt") {
      const b = ziel.bahn;
      zug.linie.style.cssText = bild.lage.handy ? `left:${b.text}px;width:${bild.lage.breite - b.text - 16}px;top:${ziel.y - 1}px` : `left:${b.x + b.x0 - 5}px;width:${Math.max(12, b.w - b.x0)}px;top:${ziel.y - 1}px`;
      zug.linie.style.setProperty("--h", zug.schatten.style.getPropertyValue("--h"));
      zug.linie.style.setProperty("--d", zug.schatten.style.getPropertyValue("--d"));
    }
  }

  function zugRollen() {
    if (!zug?.los) return;
    const r = feld.getBoundingClientRect();
    const oben = r.top + kopfHoehe();
    const naehe = (abstand) => (abstand < 30 ? Math.ceil((30 - Math.max(-10, abstand)) / 4) : 0);
    const dy = naehe(r.bottom - zug.my) - (zug.my > r.top ? naehe(zug.my - oben) : 0);
    const dx = bild.lage.handy || zug.mx > r.right ? 0 : naehe(r.right - zug.mx) - (zug.mx > r.left + bild.lage.kap - 10 ? naehe(zug.mx - r.left - bild.lage.kap) : 0);
    if (!dx && !dy) {
      zug.amRand = 0;
      return;
    }
    zug.amRand ||= Date.now(); // erst wer kurz am Rand bleibt, rollt – sonst verfehlt man die oberste Zeile
    if (Date.now() - zug.amRand < 300) return;
    feld.scrollBy({ left: dx, top: dy, behavior: "instant" });
    zugZeigen();
  }

  function zugEnde(ablegen, { gehalten = false } = {}) {
    const z = zug;
    zug = null;
    if (!z) return;
    clearTimeout(z.warte);
    clearInterval(z.takt);
    if (!z.los) return;
    z.schatten.remove();
    z.linie.remove();
    z.el.classList.remove("zieht");
    tafel.classList.remove("weicht");
    wurzel.classList.remove("k-zieht");
    for (const el of $$(".ziel, .moeglich")) el.classList.remove("ziel", "moeglich");
    keinKlick = true;
    const wieder = () => setTimeout(() => { keinKlick = false; }, 0);
    if (gehalten) window.addEventListener("pointerup", wieder, { once: true }); // Esc: die Taste ist noch gedrückt
    else wieder();
    if (!ablegen || !z.ziel) return;
    const kap = z.ziel.zeile.k.id;
    if (z.art === "weg") {
      wegLegen(z.id, z.weg, kap);
      return;
    }
    if (z.art === "wahl") {
      festlegen(m.wahlen.get(z.id), kap);
      return;
    }
    const p = satz(`punkt:${z.id}`);
    const felder = {};
    const von = bild.lage.punkte.get(z.id)?.bahn;
    if (!bild.lage.handy && von && z.ziel.bahn !== von) { // in eine andere Bahn: dort führt jetzt diese Figur bzw. dieser Konflikt
      if (a.sicht === "konflikte") felder.strang = z.ziel.bahn.id;
      else felder.figuren = [z.ziel.bahn.id, ...p.figuren.filter((f) => f !== von.id && f !== z.ziel.bahn.id)];
    }
    const andere = punkteIn(p.ort).filter((x) => x.id !== p.id);
    const gleich = kap === p.ort && !Object.keys(felder).length && andere.length === punkteIn(p.ort).length - 1 && punkteIn(p.ort).findIndex((x) => x.id === p.id) === z.ziel.index;
    if (gleich && !p.orte?.length) return;
    // Von der Stelle, an der losgelassen wurde, gleitet der Punkt an seinen Platz
    const ist = bild.ist.get(`i:punkt:${p.id}`);
    if (ist) {
      const [x, y] = bild.imPlan(z.mx, z.my);
      bild.ist.set(`i:punkt:${p.id}`, { ...ist, x: x - 10, y: y - 8, c: y, o: 1 });
    }
    if (p.orte?.length) festlegen(p, kap, { index: gleich ? null : z.ziel.index, felder });
    else verlegen(p, kap, { index: z.ziel.index, felder });
  }
  window.addEventListener("pointerup", (event) => { if (zug?.zeiger === event.pointerId) zugEnde(true); });
  window.addEventListener("pointercancel", (event) => { if (zug?.zeiger === event.pointerId) zugEnde(false); });

  // ---------------------------------------------------------------- Fenstergröße

  const unten = window.matchMedia("(max-width: 1200px)");
  const oben = leiste.parentNode && document.createComment("karte-leiste");
  if (oben) leiste.before(oben);
  /** Schmale Fenster: die Werkzeuge liegen als Leiste unten in der Karte, sonst oben in der Kopfzeile. */
  function leisteLegen() {
    if (unten.matches) wurzel.append(leiste);
    else oben.after(leiste);
    wurzel.classList.toggle("k-leiste-unten", unten.matches);
  }
  unten.addEventListener("change", leisteLegen);
  leisteLegen();

  let groesseTimer = null;
  new ResizeObserver(() => {
    if (!aktiv || !bild?.lage) return;
    clearTimeout(groesseTimer);
    groesseTimer = setTimeout(() => {
      if (aktiv && Number(feld.dataset.breite) !== wurzel.clientWidth) {
        zeichnen({ dauer: 0, modell: false });
        if (blatt) tafelGroesse();
      }
    }, 80);
  }).observe(wurzel);

  // ---------------------------------------------------------------- Nach außen

  const meldung = (text) => {
    bild = null;
    feld.innerHTML = `<p class="k-laedt">${esc(text)}</p>`;
  };

  return {
    get aktiv() { return aktiv; },
    get stand() { return ablage.stand; },
    get fehler() { return ablage.fehler; },
    get saetze() { return ablage.saetze.values(); },
    /** Gerade in Arbeit: die Seite darf sich nicht von selbst neu laden. */
    get beschaeftigt() { return ablage.stand !== "ruhe" || Boolean(aktiv && (blatt || zug)); },

    /** Karte zeigen und zum Kapitel `id` blättern. */
    async oeffnen(id = null) {
      aktiv = true;
      wurzel.hidden = false;
      leiste.hidden = false;
      if (!ablage.geladen) {
        meldung("…");
        try {
          await ablage.laden();
        } catch (err) {
          const fehlt = /gehört nicht zum Material/.test(err.message);
          if (aktiv) meldung(!fehlt ? err.message : h.quelle().modus === "github" ? "Die Karte liegt noch nicht auf GitHub." : "Bitte den Reader einmal neu starten.");
          return;
        }
        if (!aktiv) return;
      }
      zeichnen({ dauer: 0 });
      if (id) zeigeKapitel(id);
    },

    schliessen() {
      if (!aktiv) return;
      if (blatt) tafelZu();
      schrittBeenden();
      aktiv = false;
      wurzel.hidden = true;
      leiste.hidden = true;
      if (ablage.offen.size) ablage.speichern();
    },

    /** Regelmäßig: nachsehen, ob anderswo etwas geändert wurde (und Liegengebliebenes speichern). */
    async pruefen() {
      if (!ablage.geladen) {
        if (!aktiv && !ablage.kopien.fremde) return;
        try {
          await ablage.laden();
        } catch {
          return; // beim nächsten Nachsehen noch einmal
        }
        if (aktiv) zeichnen();
        return;
      }
      if (aktiv || ablage.offen.size || ablage.kopien.fremde) await ablage.auffrischen();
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
      const erster = m.kapitel.flatMap((k) => k.punkte).find((p) => gesucht.has(p.id));
      if (erster) zeigePunkt(erster.id, { nurWennNoetig: true });
    },

    kapitelImBild: () => (aktiv && bild?.lage ? kapitelImBild() : null),
    tafelZu: () => { if (aktiv) tafelZu(); },
    schritt: schrittAnwenden,
    speichern: () => (ablage.offen.size ? ablage.speichern() : Promise.resolve()),
    verlassen() {
      schrittBeenden();
      ablage.verlassen();
    },
  };
}
