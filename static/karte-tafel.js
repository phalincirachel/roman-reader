// Die Tafel der Karte: Einzelheiten zu einem Punkt, einer Figur, einem Konflikt, einer Entscheidung oder
// einem Kapitel zum Lesen und Hineinschreiben, dazu Ebenen, Entscheidungen, Änderungen und Suchtreffer.
// Hier entsteht nur der Inhalt; was die Knöpfe tun (data-act), steht in karte.js.

import * as K from "./karte-daten.js";
import { istAus } from "./karte-bild.js";

const pfad = (d) => `<path d="${d}"/>`;
const kreis = (x, y, r = 2) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const ICON = {
  ebenen: pfad("M12 3.5 3.5 8 12 12.5 20.5 8 12 3.5ZM3.5 12 12 16.5 20.5 12M3.5 16 12 20.5 20.5 16"),
  gabel: pfad("M12 21v-6.5c0-4-6-3.5-6-8M12 14.5c0-4 6-3.5 6-8") + kreis(6, 4.5) + kreis(18, 4.5),
  zweig: pfad("M7 3v18M7 5c0 5 9 3 9 8v8"),
  konflikt: pfad("M7 3.5v5c0 4 10 3 10 7v5M17 3.5v5c0 1.6-1.6 2.4-3.4 3.1M7 20.5v-5c0-1.6 1.6-2.4 3.4-3.1"),
  aenderungen: pfad("M6 3.5h8.5L18.5 7.5v13H6zM9.3 10.5h6M12.3 7.5v6M9.3 17h6"),
  wenig: pfad("M5 8h14M5 16h14"),
  viel: pfad("M5 5h14M5 9.7h14M5 14.4h14M5 19h9"),
  kommentar: pfad("M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7.5L7 20.5v-4H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5Z"),
  plus: pfad("M12 5v14M5 12h14"),
  zu: pfad("M6 6l12 12M18 6 6 18"),
  zurueck: pfad("M14.5 5.5 8 12l6.5 6.5"),
  winkel: pfad("M8 10l4 4 4-4"),
  korb: pfad("M4.5 6.5h15M9.5 6V4h5v2M6.5 6.5l1 13.5h9l1-13.5M10 10.5v6M14 10.5v6"),
  buch: pfad("M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5ZM12 6.5V20"),
  uhr: `<circle cx="12" cy="12" r="8.2"/>${pfad("M12 7.2V12l3.2 2")}`,
  stift: pfad("M5 19l1-4L16.5 4.5l3 3L9 18l-4 1ZM14.5 6.5l3 3"),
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
  fassen: `<g fill="currentColor" stroke="none">${kreis(9, 6, 1.4)}${kreis(15, 6, 1.4)}${kreis(9, 12, 1.4)}${kreis(15, 12, 1.4)}${kreis(9, 18, 1.4)}${kreis(15, 18, 1.4)}</g>`,
};
export const icon = (name) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${ICON[name]}</svg>`;
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const taste = (act, name, titel, attr = "") => `<button type="button" class="k-taste" data-act="${act}" title="${esc(titel)}" aria-label="${esc(titel)}" ${attr}>${icon(name)}</button>`;

/** Das Zeichen eines Punkts: voll = im Roman, Ring = geplant, gestrichelt = Idee, klein = auch hier möglich. */
export function knoten(p, { geist = false, klein = false } = {}) {
  const art = geist ? "geist" : p.tod ? "tod" : p.stand || "plan";
  return `<i class="k-knoten ${art}${p.wende && !geist ? " wende" : ""}${klein ? " klein" : ""}" aria-hidden="true">${p.tod && !geist ? "†" : ""}</i>`;
}

/**
 * z liefert den Stand: { m, a, h, satz(key), saetze(), blatt, stapel, gesucht, frage, offeneFragen() }.
 * Ergebnis: ein Objekt mit je einer Funktion je Art der Tafel.
 */
export function tafeln(z) {
  const m = () => z.m;
  const farbeVon = (id) => {
    const f = m().figuren.get(id);
    return `--h:${esc(f?.farbe || "#777777")};--d:${esc(K.dunkleFarbe(f?.farbe))}`;
  };
  const kurz = (id) => m().figuren.get(id)?.kurz || m().figuren.get(id)?.name || "?";
  const ortName = (id) => m().zeilen.get(id)?.name || "Ohne Ort";
  const kopf = (inhalt, tasten = "") => `<div class="k-tkopf">${z.stapel.length ? taste("zurueck", "zurueck", "Zurück") : ""}<strong>${inhalt}</strong>`
    + `<span class="k-ttasten">${tasten}${taste("zu", "zu", "Schließen")}</span></div>`;
  const text = (key, name, wert, platz, klasse = "") => `<textarea rows="1" class="k-eingabe ${klasse}" data-satz="${esc(key)}" data-feld="${name}" placeholder="${esc(platz)}" aria-label="${esc(platz)}" spellcheck="true">${esc(wert)}</textarea>`;
  const option = (wert, name, ist) => `<option value="${esc(wert)}"${ist ? " selected" : ""}>${esc(name)}</option>`;
  const kapitelOptionen = (ist) => m().teile.filter((t) => t.id !== "ohne").map((t) => `<optgroup label="${esc(t.name)}">${t.kapitel.map((k) => option(k.id, k.zeit ? `${k.name} · ${k.zeit}` : k.name, k.id === ist)).join("")}</optgroup>`).join("");
  const figurenOptionen = (ohne = []) => m().gruppen.map((g) => `<optgroup label="${esc(g.name)}">${g.figuren.filter((f) => !ohne.includes(f.id)).map((f) => option(f.id, f.kurz || f.name)).join("")}</optgroup>`).join("");
  const alleInFolge = () => m().kapitel.concat(m().ohneOrt).flatMap((k) => k.punkte);

  function punktZeile(p, { ort = true, tasten = "" } = {}) {
    return `<li><button type="button" class="k-eintrag kf" data-act="punkt" data-punkt="${esc(p.id)}" data-zieh="punkt" style="${farbeVon(p.figuren?.[0])}">${knoten(p, { klein: true })}`
      + `<span><b>${esc(p.titel) || "…"}</b><small>${esc(ort ? ortName(p.ort) : (p.figuren || []).map(kurz).join(", "))}</small></span></button>${tasten}</li>`;
  }

  /** Punkte nach Kapiteln, für den Bogen einer Figur oder eines Konflikts. */
  function bogen(punkte) {
    if (!punkte.length) return "";
    let letztes = null;
    return `<ol class="k-liste k-bogen">${punkte.map((p) => {
      const kopfzeile = p.ort !== letztes ? `<li class="k-ortzeile">${esc(ortName(p.ort))}</li>` : "";
      letztes = p.ort;
      return kopfzeile + punktZeile(p, { ort: false });
    }).join("")}</ol>`;
  }

  const stern = `<span class="k-rat" title="Empfehlung" aria-label="Empfehlung">${icon("stern")}</span>`;
  /** Der Ort ist eine Empfehlung, solange noch andere offen sind und ihn niemand selbst geändert hat. */
  const empfohlen = (s) => Boolean(s.orte?.length) && !("ort" in (s.alt || {}));
  /** Woran ein Knopf für einen Ort erkennt, um wessen Ort es geht. */
  const wessen = (s) => (s.t === "punkt" ? `data-punkt="${esc(s.id)}"` : `data-von="${esc(K.schluessel(s))}"`);

  /** Die möglichen Kapitel als Knöpfe: ein Klick legt es fest. */
  function orteKnoepfe(s) {
    return `<div class="k-orteknoepfe">${K.moegliche(s).map((o, i) => `<button type="button" class="k-ortknopf${!i && empfohlen(s) ? " rat" : ""}" data-act="festlegen" ${wessen(s)} data-ort="${esc(o.id)}" title="${esc(`Hier festlegen${o.warum ? `: ${o.warum}` : ""}`)}">${esc(ortName(o.id))}</button>`).join("")}</div>`;
  }
  const ortTasten = (s, id) => `<span class="k-pfeile">${taste("festlegen", "haken", "Hier festlegen", `${wessen(s)} data-ort="${esc(id)}"`)}${taste("kappen", "schere", "Diesen Ort streichen", `${wessen(s)} data-ort="${esc(id)}"`)}</span>`;

  /** In welches Kapitel etwas gehört: das empfohlene, darunter die anderen möglichen, jedes mit seiner Begründung. */
  function ortBlock(s, hier = s.ort) {
    const key = K.schluessel(s);
    const feld = K.warumHier(s);
    const orte = s.orte || [];
    const weitere = m().kapitel.filter((k) => k.id !== hier && !orte.some((o) => o.id === k.id));
    return `<h4>Ort</h4><ul class="k-orte"><li class="ist"><div class="k-ortkopf">${icon("ort")}<select class="k-auswahl" data-satz="${esc(key)}" data-feld="ort" aria-label="Kapitel">${m().zeilen.has(hier) ? "" : option("", "–", true)}${kapitelOptionen(hier)}</select>${empfohlen(s) ? stern : ""}${orte.length ? ortTasten(s, hier) : ""}</div>${hier ? text(key, feld, s[feld], "Warum hier?", "k-klein") : ""}</li>`
      + orte.map((o) => `<li><div class="k-ortkopf"><i class="k-ring"></i><button type="button" class="k-ortname" data-act="hin" data-ort="${esc(o.id)}">${esc(ortName(o.id))}</button>${ortTasten(s, o.id)}</div>`
        + `<textarea rows="1" class="k-eingabe k-klein" data-satz="${esc(key)}" data-feld="orte" data-teil="${esc(o.id)}" placeholder="Warum hier?" aria-label="Warum hier?" spellcheck="true">${esc(o.warum)}</textarea></li>`).join("")
      + (hier ? `<li><label class="k-ortdazu">${icon("plus")}<select data-wahl="ortdazu" aria-label="Weiterer möglicher Ort"><option value="">Auch möglich …</option>${weitere.map((k) => option(k.id, k.zeit ? `${k.name} · ${k.zeit}` : k.name)).join("")}</select></label></li>` : "") + "</ul>";
  }

  /** Die Wege einer Entscheidung; knapp: ohne Begründungen, ein Klick auf den Namen öffnet sie. */
  function wege(w, { knapp = false } = {}) {
    const offen = !w.gewaehlt;
    return `<ul class="k-wege" data-wahlid="${esc(w.id)}">${(w.wege || []).map((weg) => {
      const ist = w.gewaehlt === weg.id;
      const raus = weg.weg || (w.gewaehlt && !ist);
      const punkte = m().punkte.filter((p) => p.wahl?.includes(`${w.id}/${weg.id}`));
      const wo = [...new Set(punkte.map((p) => ortName(p.ort)))].slice(0, 2).join(", ");
      return `<li class="${ist ? "ist" : raus ? "raus" : ""}"><div class="k-ortkopf k-ziehbar" data-zieh="weg" data-wahlid="${esc(w.id)}" data-weg="${esc(weg.id)}"><span class="k-fassen">${icon("fassen")}</span><b${knapp ? ` data-act="wahl"` : ""}>${esc(weg.name)}</b>${offen && w.rat === weg.id ? stern : ""}`
        + `<span class="k-pfeile"><button type="button" class="k-taste" data-act="waehlen" data-weg="${esc(weg.id)}" aria-pressed="${ist}" title="Festlegen" aria-label="${esc(weg.name)}: festlegen">${icon("haken")}</button>`
        + `<button type="button" class="k-taste" data-act="verwerfen" data-weg="${esc(weg.id)}" aria-pressed="${Boolean(weg.weg)}" title="Streichen" aria-label="${esc(weg.name)}: streichen">${icon("schere")}</button></span></div>`
        + `${wo && !raus ? `<small class="k-wo">${esc(wo)}</small>` : ""}`
        + `${knapp ? "" : `<textarea rows="1" class="k-eingabe" data-satz="wahl:${esc(w.id)}" data-feld="wege" data-teil="${esc(weg.id)}" placeholder="Was dafür und was dagegen spricht" aria-label="Begründung" spellcheck="true">${esc(weg.warum)}</textarea>`}</li>`;
    }).join("")}</ul>`;
  }

  const auge = (an) => icon(an ? "auge" : "augezu");

  /** Woran ein Kommentar hängt: Schlüssel, die es noch gibt. */
  const ziele = (k) => (k.zu || []).map((key) => {
    const [art, id] = key.split(":");
    const s = art === "kapitel" ? m().zeilen.get(id) : { punkt: { get: (x) => m().punkte.find((p) => p.id === x) }, figur: m().figuren, strang: m().straenge, wahl: m().wahlen }[art]?.get(id);
    return s && { key, art, id, name: s.titel && art === "punkt" ? s.titel : s.kurz || s.name || "…", s };
  }).filter(Boolean);
  const zielZeichen = ({ art, id, s }) => (art === "punkt" ? knoten(s, { klein: true }) : art === "figur" ? '<i class="k-farbpunkt"></i>' : icon({ strang: "konflikt", wahl: "gabel", kapitel: "ort" }[art]));
  const zielFarbe = ({ art, id, s }) => (art === "punkt" ? farbeVon(s.figuren?.[0]) : art === "figur" ? farbeVon(id) : "");
  /** „Showdown“ oder, solange es offen ist, „Showdown oder Schrotflinte“. */
  const ortWorte = (s) => K.moegliche(s).map((o) => ortName(o.id)).join(", ").replace(/, (?=[^,]*$)/, " oder ");
  const kommentarZeile = (k, { mitZiel = false, tasten = "" } = {}) => `<li class="${k.erledigt ? "aus" : ""}"><button type="button" class="k-eintrag k-kommentar" data-act="kommentar" data-kommentar="${esc(k.id)}">${icon("kommentar")}`
    + `<span><b>${esc(k.titel || k.text) || "…"}</b>${mitZiel ? `<small>${esc(ortWorte(k) || ziele(k).slice(0, 2).map((x) => x.name).join(" · "))}</small>` : ""}</span>${k.antwort ? `<span class="k-beantwortet" title="Beantwortet">${icon("stift")}</span>` : ""}</button>${tasten}</li>`;
  const wahlZeile = (w, tasten = "") => `<li><button type="button" class="k-eintrag k-wahlzeile kf" data-act="wahl" data-wahlid="${esc(w.id)}" data-zieh="wahl" style="${farbeVon(w.figur)}">${icon("gabel")}<span><b>${esc(w.name)}</b></span></button>${tasten}</li>`;
  /** Die offenen Kommentare zu einem Eintrag, in dessen Tafel. */
  const kommentare = (key) => {
    const liste = m().kommentarZu.get(key) || [];
    return liste.length ? `<ul class="k-liste k-kommentare">${liste.map((k) => kommentarZeile(k)).join("")}</ul>` : "";
  };
  const kommentarNeu = (key) => `<button type="button" class="k-ortdazu k-kommentarneu" data-act="kommentarneu" data-zu="${esc(key)}">${icon("kommentar")}Kommentar</button>`;

  return {
    punkt(p) {
      const key = `punkt:${p.id}`;
      const figuren = (p.figuren || []).map((id, i) => `<span class="k-chip kf${i ? "" : " fuehrt"}" style="${farbeVon(id)}"><button type="button" data-act="${i ? "fuehrt" : "figur"}" data-figur="${esc(id)}" title="${i ? `${esc(kurz(id))} führt den Punkt` : esc(m().figuren.get(id)?.name || id)}"><i></i>${esc(kurz(id))}</button>`
        + `${p.figuren.length > 1 ? `<button type="button" class="k-chipweg" data-act="figurweg" data-figur="${esc(id)}" aria-label="${esc(kurz(id))} entfernen">×</button>` : ""}</span>`).join("");
      const staende = K.STAENDE.map((s) => `<button type="button" data-act="stand" data-stand="${s}" aria-pressed="${(p.stand || "plan") === s}">${knoten({ stand: s }, { klein: true })}${K.STAND_NAMEN[s]}</button>`).join("");
      const wahlen = [...new Set((p.wahl || []).map((r) => r.split("/")[0]))].map((id) => m().wahlen.get(id)).filter(Boolean);
      return kopf(`<span class="kf" style="${farbeVon(p.figuren?.[0])}">${knoten(p)}</span>`,
        taste("frueher", "auf", "Früher im Kapitel") + taste("spaeter", "ab", "Später im Kapitel") + (p.ort ? taste("lesen", "buch", "Kapitel lesen", `data-kap="${esc(p.ort)}"`) : "") + taste("loeschen", "korb", "Punkt löschen"))
        + text(key, "titel", p.titel, "Titel", "k-gross") + text(key, "text", p.text, "Was geschieht?") + kommentare(key)
        + `<div class="k-chipreihe">${figuren}<label class="k-chip k-dazu" title="Figur hinzufügen">${icon("plus")}<select data-wahl="figurdazu" aria-label="Figur hinzufügen"><option value=""></option>${figurenOptionen(p.figuren)}</select></label></div>`
        + `<div class="k-feldreihe"><span class="k-label">Konflikt</span><select class="k-auswahl" data-satz="${esc(key)}" data-feld="strang" aria-label="Konflikt">${option("", "–", !p.strang)}${[...m().straenge.values()].map((s) => option(s.id, s.name, s.id === p.strang)).join("")}</select>`
        + `${p.strang && m().straenge.has(p.strang) ? taste("strang", "konflikt", m().straenge.get(p.strang).name, `data-strang="${esc(p.strang)}"`) : ""}</div>`
        + `<div class="k-stand" role="group" aria-label="Stand">${staende}</div>`
        + `<div class="k-stand k-zeichen"><button type="button" data-act="schalter" data-feld="wende" aria-pressed="${Boolean(p.wende)}">${icon("wende")}Wendepunkt</button><button type="button" data-act="schalter" data-feld="tod" aria-pressed="${Boolean(p.tod)}">${icon("tod")}Tod</button></div>`
        + ortBlock(p)
        + wahlen.map((w) => `<h4><button type="button" class="k-ortname" data-act="wahl" data-wahlid="${esc(w.id)}">${esc(w.name)}</button></h4>${wege(w)}`).join("")
        + text(key, "notiz", p.notiz, "Notiz", "k-notizfeld") + kommentarNeu(key);
    },
    figur(f) {
      const key = `figur:${f.id}`;
      const aus = istAus(z.a, "figur", f.id);
      const punkte = alleInFolge().filter((p) => p.figuren?.includes(f.id));
      return kopf(`<label class="k-farbe kf" style="${farbeVon(f.id)}" title="Farbe"><input type="color" value="${esc(f.farbe || "#777777")}" data-satz="${esc(key)}" data-feld="farbe" aria-label="Farbe"></label>`,
        taste("sicht", aus ? "augezu" : "auge", aus ? "Einblenden" : "Ausblenden", `data-schicht="figur:${esc(f.id)}"`) + taste("neu", "plus", "Neuer Punkt", `data-figur="${esc(f.id)}"`) + taste("loeschen", "korb", "Figur löschen"))
        + text(key, "name", f.name, "Name", "k-gross")
        + `<div class="k-zwei">${text(key, "kurz", f.kurz, "Kurzname", "k-klein")}<select class="k-auswahl" data-satz="${esc(key)}" data-feld="gruppe" aria-label="Gruppe">${m().gruppen.filter((x) => x.id).map((x) => option(x.id, x.name, x.id === f.gruppe)).join("")}</select></div>`
        + text(key, "rolle", f.rolle, "Rolle") + text(key, "bogen", f.bogen, "Bogen") + text(key, "notiz", f.notiz, "Notiz", "k-notizfeld")
        + kommentare(key) + kommentarNeu(key)
        + bogen(punkte);
    },
    strang(s) {
      const key = `strang:${s.id}`;
      const aus = istAus(z.a, "strang", s.id);
      const punkte = alleInFolge().filter((p) => p.strang === s.id);
      const wer = new Map();
      for (const p of punkte) for (const id of p.figuren || []) wer.set(id, (wer.get(id) || 0) + 1);
      const beteiligte = [...wer].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => `<span class="k-chip kf" style="${farbeVon(id)}"><button type="button" data-act="figur" data-figur="${esc(id)}"><i></i>${esc(kurz(id))}</button></span>`).join("");
      return kopf(icon("konflikt"), taste("sicht", aus ? "augezu" : "auge", aus ? "Einblenden" : "Ausblenden", `data-schicht="strang:${esc(s.id)}"`) + taste("loeschen", "korb", "Konflikt löschen"))
        + text(key, "name", s.name, "Konflikt", "k-gross") + text(key, "frage", s.frage, "Die Frage dahinter") + `<div class="k-chipreihe">${beteiligte}</div>`
        + text(key, "notiz", s.notiz, "Notiz", "k-notizfeld") + kommentare(key) + kommentarNeu(key) + bogen(punkte);
    },
    wahl(w) {
      const key = `wahl:${w.id}`;
      const punkte = alleInFolge().filter((p) => p.wahl?.some((r) => r.startsWith(`${w.id}/`)));
      const rat = w.wege?.find((x) => x.id === (w.gewaehlt || w.rat));
      return kopf(icon("gabel")) + text(key, "name", w.name, "Entscheidung", "k-gross") + text(key, "text", w.text, "Worum geht es?")
        + wege(w) + (rat ? `<h4 class="k-ratkopf">${w.gewaehlt ? icon("haken") : stern}${esc(rat.name)}</h4>` : "") + text(key, "warum", w.warum, "Begründung")
        + ortBlock(w, K.wahlOrt(w, m())) + kommentare(key) + kommentarNeu(key) + bogen(punkte);
    },
    kapitel(_, id) {
      const k = m().zeilen.get(id);
      if (!k) return kopf("");
      const key = `kapitel:${id}`;
      const auch = k.wahlen.filter((x) => x.ort).map((x) => wahlZeile(x.wahl, ortTasten(x.wahl, id))).join("")
        + k.geister.map(({ punkt: p }) => punktZeile(p, { tasten: ortTasten(p, id) })).join("")
        + k.kommentare.map(({ kommentar: x }) => kommentarZeile(x, { tasten: ortTasten(x, id) })).join("");
      const pfeile = (p) => `<span class="k-pfeile">${taste("frueher", "auf", "Früher", `data-punkt="${esc(p.id)}"`)}${taste("spaeter", "ab", "Später", `data-punkt="${esc(p.id)}"`)}</span>`;
      return kopf(`<span class="k-kapt">${esc(k.name)}</span><small>${esc(k.zeit)}</small>`,
        taste("neu", "plus", "Neuer Punkt", `data-kap="${esc(id)}"`) + taste("lesen", "buch", "Kapitel lesen", `data-kap="${esc(id)}"`))
        + text(key, "kern", k.satz?.kern, "Kern des Kapitels") + text(key, "notiz", k.satz?.notiz, "Notiz", "k-notizfeld") + kommentare(key) + kommentarNeu(key)
        + `<ol class="k-liste">${k.wahlen.filter((x) => !x.ort).map((x) => wahlZeile(x.wahl)).join("")}${k.punkte.map((p) => punktZeile(p, { ort: false, tasten: pfeile(p) })).join("")}</ol>`
        + (auch ? `<h4>Auch hier möglich</h4><ul class="k-liste k-moeglich">${auch}</ul>` : "");
    },
    ebenen() {
      const schalter = (schicht, an, name, zeichen, act = "sicht") => `<li class="${an ? "" : "aus"}"><button type="button" class="k-eintrag" data-act="${act}" data-schicht="${esc(schicht)}" aria-pressed="${an}">${zeichen}<span><b>${esc(name)}</b></span><span class="k-auge">${auge(an)}</span></button></li>`;
      const gruppen = m().gruppen.map((g) => {
        const zeilen = g.figuren.map((f) => {
          const an = !istAus(z.a, "figur", f.id);
          return `<li class="${an ? "" : "aus"}"><button type="button" class="k-eintrag kf" data-act="figur" data-figur="${esc(f.id)}" style="${farbeVon(f.id)}"><i class="k-farbpunkt"></i><span><b>${esc(f.name)}</b></span></button>`
            + `<span class="k-pfeile"><button type="button" class="k-taste" data-act="sicht" data-schicht="figur:${esc(f.id)}" title="${an ? "Ausblenden" : "Einblenden"}" aria-label="${esc(f.kurz)}: ${an ? "ausblenden" : "einblenden"}">${auge(an)}</button></span></li>`;
        }).join("");
        const an = g.figuren.some((f) => !istAus(z.a, "figur", f.id));
        return `<h4 class="k-gruppenkopf" data-gruppe="${esc(g.id)}"><input class="k-eingabe" value="${esc(g.name)}" data-satz="gruppe:${esc(g.id)}" data-feld="name" aria-label="Gruppe"${g.id ? "" : " disabled"}>`
          + `<span class="k-pfeile">${g.id ? taste("neuefigur", "plus", "Neue Figur") : ""}<button type="button" class="k-taste" data-act="gruppensicht" title="${an ? "Alle ausblenden" : "Alle einblenden"}" aria-label="${esc(g.name)}: ${an ? "ausblenden" : "einblenden"}">${auge(an)}</button></span></h4><ul class="k-liste">${zeilen}</ul>`;
      }).join("");
      const straenge = [...m().straenge.values()].map((s) => {
        const an = !istAus(z.a, "strang", s.id);
        return `<li class="${an ? "" : "aus"}"><button type="button" class="k-eintrag" data-act="strang" data-strang="${esc(s.id)}"><span><b>${esc(s.name)}</b></span></button>`
          + `<span class="k-pfeile"><button type="button" class="k-taste" data-act="sicht" data-schicht="strang:${esc(s.id)}" title="${an ? "Ausblenden" : "Einblenden"}" aria-label="${esc(s.name)}: ${an ? "ausblenden" : "einblenden"}">${auge(an)}</button></span></li>`;
      }).join("");
      return kopf("Ebenen", taste("standard", "zuruecknehmen", "Anfangsansicht"))
        + `<ul class="k-liste k-zeichenliste">${K.STAENDE.map((s) => schalter(`stand:${s}`, !istAus(z.a, "stand", s), K.STAND_NAMEN[s], knoten({ stand: s }, { klein: true }))).join("")}`
        + `${schalter("orte", z.a.orte, "Mögliche Orte", knoten({}, { geist: true, klein: true }), "schicht")}${schalter("aeste", z.a.aeste, "Abzweigungen", `<i class="k-zweig">${icon("zweig")}</i>`, "schicht")}${schalter("chronik", z.a.chronik, "Jahre der Chronik", '<i class="k-farbpunkt k-jahr"></i>', "schicht")}${schalter("kommentare", z.a.kommentare, "Kommentare", `<i class="k-zweig">${icon("kommentar")}</i>`, "schicht")}</ul>`
        + `${gruppen}<h4 class="k-gruppenkopf"><span>Konflikte</span><span class="k-pfeile">${taste("neuerstrang", "plus", "Neuer Konflikt")}</span></h4><ul class="k-liste">${straenge}</ul>`;
    },
    fragen() {
      const { orte, wahlen } = z.offeneFragen();
      const entschieden = [...m().wahlen.values()].filter((w) => !wahlen.includes(w));
      return kopf("Entscheidungen")
        + wahlen.map((w) => `<section class="k-frage"><h4><button type="button" class="k-ortname" data-act="wahl" data-wahlid="${esc(w.id)}" data-zieh="wahl">${esc(w.name)}</button></h4>${text(`wahl:${w.id}`, "text", w.text, "Worum geht es?")}${wege(w, { knapp: true })}${w.orte?.length ? `<div class="k-wofrage">${icon("ort")}${orteKnoepfe(w)}</div>` : ""}</section>`).join("")
        + (orte.length ? `<h4 class="k-abschnitt">In welchem Kapitel?</h4><ul class="k-liste k-ortsfragen">${orte.map((p) => `<li><button type="button" class="k-eintrag kf" data-act="punkt" data-punkt="${esc(p.id)}" data-zieh="punkt" style="${farbeVon(p.figuren?.[0])}">${knoten(p, { klein: true })}<span><b>${esc(p.titel) || "…"}</b></span><span class="k-fassen">${icon("fassen")}</span></button>${orteKnoepfe(p)}</li>`).join("")}</ul>` : "")
        + (entschieden.length ? `<details class="k-entschieden"><summary>Entschieden</summary>${entschieden.map((w) => `<section class="k-frage"><h4><button type="button" class="k-ortname" data-act="wahl" data-wahlid="${esc(w.id)}">${esc(w.name)}</button></h4>${wege(w, { knapp: true })}</section>`).join("")}</details>` : "");
    },
    kommentar(k) {
      const key = `kommentar:${k.id}`;
      const teil = (i, wert) => `<textarea rows="1" class="k-eingabe" data-satz="${esc(key)}" data-feld="konkret" data-teil="${i}" placeholder="Konkret" aria-label="Konkret ${i + 1}" spellcheck="true">${esc(wert)}</textarea>`;
      return kopf(`<span class="k-kommentar">${icon("kommentar")}</span>`,
        taste("kommentarweiter", "auf", "Voriger Kommentar", 'data-schritt="-1"') + taste("kommentarweiter", "ab", "Nächster Kommentar", 'data-schritt="1"')
          + taste("erledigt", "haken", "Erledigt", `aria-pressed="${Boolean(k.erledigt)}"`) + taste("loeschen", "korb", "Kommentar löschen"))
        + text(key, "titel", k.titel, "Titel", "k-gross")
        + `<div class="k-chipreihe">${ziele(k).map((x) => `<span class="k-chip kf" style="${zielFarbe(x)}"><button type="button" data-act="ziel" data-key="${esc(x.key)}">${zielZeichen(x)}<span>${esc(x.name)}</span></button></span>`).join("")}</div>`
        + text(key, "text", k.text, "Kommentar")
        + (k.abstrakt ? `<h4>Abstrakt</h4>${text(key, "abstrakt", k.abstrakt, "Abstrakt")}` : "")
        + (k.konkret?.length ? `<h4>Konkret</h4><div class="k-konkret">${k.konkret.map((t, i) => teil(i, t)).join("")}</div>` : "")
        + ortBlock(k)
        + `<h4>Antwort</h4>${text(key, "antwort", k.antwort, "Antwort", "k-notizfeld k-antwort")}`
        + `<div class="k-stand" role="group" aria-label="Gewicht">${Object.entries(K.GEWICHTE).map(([g, name]) => `<button type="button" data-act="gewicht" data-gewicht="${g}" aria-pressed="${String(k.gewicht || 2) === g}">${name}</button>`).join("")}</div>`;
    },
    kommentare() {
      const alle = m().kommentare;
      const offen = alle.filter((k) => !k.erledigt);
      const fertig = alle.filter((k) => k.erledigt);
      return kopf(`Kommentare<small>${offen.length}</small>`, taste("schicht", z.a.kommentare ? "auge" : "augezu", z.a.kommentare ? "In der Karte ausblenden" : "In der Karte einblenden", 'data-schicht="kommentare"'))
        + Object.entries(K.GEWICHTE).map(([g, name]) => {
          const liste = offen.filter((k) => String(k.gewicht || 2) === g);
          return liste.length ? `<h4>${name}</h4><ul class="k-liste">${liste.map((k) => kommentarZeile(k, { mitZiel: true })).join("")}</ul>` : "";
        }).join("")
        + (fertig.length ? `<details class="k-entschieden"><summary>Erledigt</summary><ul class="k-liste">${fertig.map((k) => kommentarZeile(k, { mitZiel: true })).join("")}</ul></details>` : "")
        + (alle.length ? "" : '<p class="k-leer">Keine Kommentare</p>');
    },
    aenderungen() {
      const liste = K.aenderungen(z.saetze());
      const n = K.namen(z.saetze(), z.h.kapitel());
      const wert = (feld, w, s) => { const t = feld === "gewaehlt" ? s.wege?.find((x) => x.id === w)?.name || "–" : n.wert(feld, w); return t.length > 90 ? `${t.slice(0, 88)}…` : t; };
      return kopf("Änderungen", (liste.length ? taste("kopieren", "kopieren", "Änderungen kopieren") + taste("laden", "laden", "Änderungen herunterladen") : "")
          + `<label class="k-taste" title="Datei einlesen">${icon("einlesen")}<input type="file" accept=".md,.txt,.jsonl" data-wahl="einlesen" aria-label="Datei einlesen" hidden></label>`)
        + (liste.length ? `<ul class="k-liste k-aenderungen">${liste.map(({ satz: s, art, felder }) => `<li><button type="button" class="k-eintrag" data-act="zusatz" data-key="${esc(K.schluessel(s))}"><i class="k-art ${art === "neu" ? "neu" : art === "gelöscht" ? "weg" : "alt"}"></i><span><b>${esc(n.satz(s))}</b>`
          + `<small>${art === "geändert" ? felder.map(({ feld, alt, neu }) => (feld === "rang" ? "Reihenfolge" : `${esc(K.FELD_NAMEN[feld] || feld)}: <del>${esc(wert(feld, alt, s))}</del> → ${esc(wert(feld, neu, s))}`)).join("<br>") : esc(`${n.art(s)} ${art}`)}</small></span></button>`
          + `<span class="k-pfeile">${taste("zuruecknehmen", "zuruecknehmen", "Zurücknehmen", `data-key="${esc(K.schluessel(s))}"`)}</span></li>`).join("")}</ul>` : '<p class="k-leer">Keine Änderungen</p>')
        + `<button type="button" class="k-ganze" data-act="ganzekarte">${icon("laden")}Ganze Karte</button>`;
    },
    suche() {
      const punkte = m().punkte.filter((p) => z.gesucht?.has(p.id));
      const folge = new Map(m().kapitel.map((k, i) => [k.id, i]));
      punkte.sort((a, b) => (folge.get(a.ort) ?? 999) - (folge.get(b.ort) ?? 999) || (a.rang ?? 0) - (b.rang ?? 0));
      const dazu = K.sucheKommentare(m(), z.frage);
      return kopf(`„${esc(z.frage)}“<small>${punkte.length + dazu.length}</small>`) + bogen(punkte)
        + (dazu.length ? `<h4>Kommentare</h4><ul class="k-liste">${dazu.map((k) => kommentarZeile(k, { mitZiel: true })).join("")}</ul>` : "");
    },
  };
}
