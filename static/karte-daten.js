// Karte: Figuren, Konfliktstränge und Plotpunkte des Romans – Lesen, Ändern, Vergleichen, Ausgeben.
//
// Die Datei (Karte.jsonl im Projekt) hat einen Satz je Zeile. So lassen sich zwei Geräte
// zeilenweise zusammenführen, und jede Änderung betrifft genau eine Zeile.
//   karte    Kopfzeile (bleibt immer gleich; neue Sätze werden direkt darunter eingefügt); ab = Jahr, in dem der Roman beginnt
//   teil     Romanteil: ab welchem Kapitel er gilt
//   gruppe   Figurengruppe
//   figur    Name, Farbe, Rolle, Bogen
//   strang   Konflikt, der mehrere Figuren verbindet
//   wahl     eine Entscheidung mit mehreren Wegen: text = worum es geht, rat = empfohlener Weg, warum = weshalb dieser
//   kapitel  Kern und Notiz zu einem Kapitel (id = Zettelnummer)
//   punkt    Plotpunkt: Figuren (die erste führt), Strang
//   kommentar  Einschätzung zur Dramaturgie: text, abstrakt, konkret (Vorschläge), antwort; zu = woran er hängt
// Wohin etwas gehört (punkt, wahl, kommentar): ort = Zettelnummer des Kapitels. Ist das noch offen, ist ort das empfohlene,
// und orte nennt die anderen möglichen: [{ id, warum }]. Weshalb gerade ort, steht beim Punkt in warum, sonst in ortwarum.
// Was im Reader geändert wurde, steht im Satz selbst: neu:true, weg:true oder alt:{Feld: früherer Wert}.
// reader/karte.py zeigt diese Änderungen und hakt sie ab, wenn sie eingearbeitet sind.
// Reine Funktionen ohne Browser – auch mit Node testbar.

export const KARTE_DATEI = "Karte.jsonl";
export const STAENDE = ["roman", "plan", "vorschlag"];
export const STAND_NAMEN = { roman: "Steht im Kapitel", plan: "Geplant", vorschlag: "Vorschlag" };
const ARTEN = ["karte", "teil", "gruppe", "figur", "strang", "wahl", "kapitel", "punkt", "kommentar"];

// Reihenfolge der Felder in einer Zeile: gleich bleibende Zeilen, gleich egal, was zuletzt geändert wurde
const FELDER = {
  karte: ["format", "ab"],
  teil: ["id", "name", "von", "offen"],
  gruppe: ["id", "name", "offen"],
  figur: ["id", "name", "kurz", "gruppe", "farbe", "schmal", "rolle", "bogen", "notiz"],
  strang: ["id", "name", "frage", "notiz"],
  wahl: ["id", "name", "figur", "ort", "ortwarum", "orte", "text", "wege", "rat", "warum", "gewaehlt"],
  kapitel: ["id", "kern", "notiz"],
  punkt: ["id", "ort", "rang", "titel", "text", "figuren", "strang", "stand", "wende", "tod", "orte", "warum", "wahl", "notiz"],
  kommentar: ["id", "zu", "gewicht", "titel", "ort", "ortwarum", "orte", "text", "abstrakt", "konkret", "antwort", "erledigt"],
};
const MARKEN = ["neu", "weg", "alt"];
export const FELD_NAMEN = {
  name: "Name", kurz: "Kurzname", gruppe: "Gruppe", farbe: "Farbe", rolle: "Rolle", bogen: "Bogen", notiz: "Notiz", frage: "Frage",
  kern: "Kern", ort: "Ort", rang: "Reihenfolge", titel: "Titel", text: "Text", figuren: "Figuren", strang: "Strang", stand: "Stand",
  wende: "Wendepunkt", tod: "Tod", orte: "Mögliche Orte", ortwarum: "Warum hier", warum: "Begründung", wahl: "Variante", wege: "Wege", rat: "Empfehlung",
  gewaehlt: "Entscheidung", von: "Beginn", zu: "Zu", gewicht: "Gewicht", abstrakt: "Abstrakt", konkret: "Konkret", antwort: "Antwort",
  erledigt: "Erledigt",
};
const ART_NAMEN = { teil: "Teil", gruppe: "Gruppe", figur: "Figur", strang: "Konflikt", wahl: "Variante", kapitel: "Kapitel", punkt: "Punkt", kommentar: "Kommentar" };
export const GEWICHTE = { 1: "Zentral", 2: "Wichtig", 3: "Klein" };

const leer = (v) => v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && !v.length)
  || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
const gleich = (a, b) => (leer(a) && leer(b)) || JSON.stringify(a) === JSON.stringify(b);

export const schluessel = (satz) => `${satz.t}:${satz.id ?? ""}`;

/** Eine Zeile der Datei. Leere Felder fallen weg, unbekannte bleiben erhalten. */
export function zeile(satz) {
  const aus = { t: satz.t };
  const bekannt = FELDER[satz.t] || [];
  for (const feld of bekannt) if (!leer(satz[feld])) aus[feld] = satz[feld];
  for (const feld of Object.keys(satz)) {
    if (feld !== "t" && !bekannt.includes(feld) && !MARKEN.includes(feld) && !leer(satz[feld])) aus[feld] = satz[feld];
  }
  for (const feld of MARKEN) if (!leer(satz[feld])) aus[feld] = satz[feld];
  return JSON.stringify(aus);
}

/** Datei -> Map(Schlüssel -> { satz, zeile, start }). Unlesbare Zeilen bleiben in der Datei unberührt. */
export function lesen(text) {
  const saetze = new Map();
  const fehler = [];
  let start = 0;
  let kopf = null;
  for (const roh of String(text ?? "").split("\n")) {
    if (roh.trim()) {
      let satz = null;
      try {
        satz = JSON.parse(roh);
      } catch {
        fehler.push(roh);
      }
      if (satz && ARTEN.includes(satz.t)) {
        const eintrag = { satz, zeile: roh, start };
        if (satz.t === "karte") kopf ??= eintrag;
        else if (satz.id) saetze.set(schluessel(satz), eintrag);
      } else if (satz) fehler.push(roh);
    }
    start += roh.length + 1;
  }
  return { saetze, kopf, fehler };
}

// ------------------------------------------------------------------ Ändern

/** Setzt ein Feld und merkt sich dabei den früheren Wert (außer bei neuen Sätzen). */
export function setze(satz, feld, wert) {
  const neu = { ...satz };
  if (leer(wert)) delete neu[feld];
  else neu[feld] = wert;
  if (neu.neu) return neu;
  const alt = { ...(satz.alt || {}) };
  if (!(feld in alt) && !gleich(satz[feld], wert)) alt[feld] = leer(satz[feld]) ? null : satz[feld];
  if (feld in alt && gleich(alt[feld], wert)) delete alt[feld];
  if (Object.keys(alt).length) neu.alt = alt;
  else delete neu.alt;
  return neu;
}

export function setzeAlle(satz, felder) {
  return Object.entries(felder).reduce((s, [feld, wert]) => setze(s, feld, wert), satz);
}

/** Löschen: Ein neuer Satz verschwindet ganz (null), ein alter bleibt als „weg“ stehen, bis er eingearbeitet ist. */
export const entferne = (satz) => (satz.neu ? null : { ...satz, weg: true });

/** Nach dem Einarbeiten: ohne Änderungsmarken (null = der Satz entfällt). */
export function abgehakt(satz) {
  if (satz.weg) return null;
  const { neu, alt, ...rest } = satz; // eslint-disable-line no-unused-vars
  return rest;
}

/**
 * Zwei Fassungen desselben Satzes zusammenführen: Was ich seit `basis` geändert habe, gilt;
 * alles andere kommt vom Server. null steht für „gibt es nicht“.
 */
export function mischen(basis, server, meins) {
  if (!meins) return server && basis && zeile(server) !== zeile(basis) ? server : null;
  if (!server || !basis) return meins;
  const aus = { ...server };
  for (const feld of new Set([...Object.keys(basis), ...Object.keys(meins)])) {
    if (feld === "alt" || gleich(basis[feld], meins[feld])) continue;
    if (leer(meins[feld])) delete aus[feld];
    else aus[feld] = meins[feld];
  }
  const alt = { ...(server.alt || {}) };
  for (const [feld, wert] of Object.entries(meins.alt || {})) if (!(feld in alt)) alt[feld] = wert;
  for (const feld of Object.keys(alt)) if (gleich(alt[feld], aus[feld])) delete alt[feld];
  if (Object.keys(alt).length) aus.alt = alt;
  else delete aus.alt;
  return aus;
}

/**
 * Ein Satz wurde an zwei Orten geändert: beide Fassungen Feld für Feld in die Datei einsetzen.
 * Dieselbe Regel wie mische_zeile in reader/karte.py. null: kein einzelner Satz.
 */
export function mischeZeile(text, vorher, nachher) {
  try {
    const basis = JSON.parse(vorher);
    const meins = nachher.trim() ? JSON.parse(nachher) : null;
    if (!basis?.t || (meins && schluessel(meins) !== schluessel(basis))) return null;
    const zeilen = text.split("\n");
    for (let i = 0; i < zeilen.length; i += 1) {
      if (!zeilen[i].trim()) continue;
      const aus = JSON.parse(zeilen[i]);
      if (schluessel(aus) !== schluessel(basis)) continue;
      if (!meins) return text; // hier gelöscht, dort geändert: die Änderung bleibt
      for (const feld of new Set([...Object.keys(basis), ...Object.keys(meins)])) {
        if (feld === "alt" || JSON.stringify(basis[feld]) === JSON.stringify(meins[feld])) continue;
        if (feld in meins) aus[feld] = meins[feld];
        else delete aus[feld];
      }
      const alt = Object.fromEntries(Object.entries({ ...(meins.alt || {}), ...(aus.alt || {}) })
        .filter(([feld, wert]) => JSON.stringify(wert) !== JSON.stringify(aus[feld] ?? null)));
      delete aus.alt;
      if (Object.keys(alt).length) aus.alt = alt;
      zeilen[i] = JSON.stringify(aus);
      return zeilen.join("\n");
    }
    if (!meins) return text;
    return [zeilen[0], nachher.trim(), ...zeilen.slice(1)].join("\n"); // dort gelöscht, hier geändert: sie bleibt
  } catch {
    return null;
  }
}

/**
 * Die nächste Zeilenänderung, die `offen` (Schlüssel -> Satz oder null) in die Datei bringt, oder null.
 * Neue Sätze kommen alle zusammen direkt unter die Kopfzeile: die ändert sich nie, dort passt es immer.
 */
export function naechsteAenderung(text, offen) {
  const { saetze, kopf } = lesen(text);
  const neue = [];
  for (const [key, satz] of offen) {
    const da = saetze.get(key);
    if (da) {
      const nachher = satz ? zeile(satz) : "";
      if (nachher !== da.zeile) return { schluessel: [key], start: da.start, vorher: da.zeile, nachher };
    } else if (satz) neue.push([key, zeile(satz)]);
  }
  if (!neue.length) return null;
  const zeilen = neue.map(([, z]) => z).join("\n");
  if (!kopf) {
    const erste = String(text ?? "").split("\n")[0];
    if (!erste.trim()) return { schluessel: neue.map(([k]) => k), start: 0, vorher: "", nachher: `${zeile({ t: "karte", format: 1 })}\n${zeilen}` };
    return { schluessel: neue.map(([k]) => k), start: 0, vorher: erste, nachher: `${erste}\n${zeilen}` };
  }
  return { schluessel: neue.map(([k]) => k), start: kopf.start, vorher: kopf.zeile, nachher: `${kopf.zeile}\n${zeilen}` };
}

// ------------------------------------------------------------------ Verknüpfen

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** „S 2073 05 - Great Dick“ -> { jahr, zeit: "Mai 2073", name: "Great Dick" } */
export function kapitelName(titel) {
  const m = /^\s*(?:\?|löschen\?)?\s*S\s+(\d{4})(?:\s+(\d{1,2}))?\s*(?:[-–:]\s*)?(.*)$/iu.exec(titel || "");
  if (!m) return { jahr: null, zeit: "", name: String(titel || "").trim() || "(ohne Titel)" };
  const monat = m[2] ? MONATE[Number(m[2]) - 1] : "";
  return { jahr: Number(m[1]), monat: monat ? Number(m[2]) : 0, zeit: monat ? `${monat} ${m[1]}` : m[1], name: m[3].trim() || m[1] };
}

const nachRang = (a, b) => (a.rang ?? 0) - (b.rang ?? 0) || String(a.id).localeCompare(String(b.id));

/** Alle nicht gelöschten Sätze einer Art; neue stehen hinten, in der Folge, in der sie entstanden sind. */
export function alle(saetze, art) {
  const liste = [...saetze].filter((s) => s.t === art && !s.weg);
  const neue = liste.filter((s) => s.neu).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return [...liste.filter((s) => !s.neu), ...neue];
}

/** Gilt ein Punkt noch? Er entfällt, wenn alle Wege, zu denen er gehört, verworfen sind. */
export function giltNoch(punkt, wahlen) {
  if (!punkt.wahl?.length) return true;
  return punkt.wahl.some((ref) => {
    const [id, weg] = ref.split("/");
    const wahl = wahlen.get(id);
    if (!wahl) return true;
    if (wahl.gewaehlt) return wahl.gewaehlt === weg;
    return !wahl.wege?.find((w) => w.id === weg)?.weg;
  });
}

/** Offen = der Punkt hängt an einer noch nicht getroffenen Entscheidung. */
export function istOffen(punkt, wahlen) {
  return (punkt.wahl || []).some((ref) => {
    const wahl = wahlen.get(ref.split("/")[0]);
    if (!wahl || wahl.gewaehlt) return false;
    return (wahl.wege || []).filter((w) => !w.weg).length > 1;
  });
}

/** Ist eine Entscheidung noch zu treffen? Kein Weg gewählt, mindestens zwei übrig. */
export const wahlOffen = (w) => !w.gewaehlt && (w.wege || []).filter((x) => !x.weg).length > 1;

/** Das Feld, in dem steht, weshalb etwas in seinem Kapitel steht. */
export const warumHier = (satz) => (satz.t === "punkt" ? "warum" : "ortwarum");

/** Alle Kapitel, in die etwas gehören könnte, mit Begründung: zuerst sein Ort, dann die anderen möglichen. */
export const moegliche = (satz) => [...(satz.ort ? [{ id: satz.ort, warum: satz[warumHier(satz)] || "" }] : []), ...(satz.orte || [])];

/** Die Punkte einer Entscheidung, immer in der Folge des Romans. */
export function wahlPunkte(w, { punkte, zeilen }) {
  const folge = (p) => zeilen.get(p.ort)?.nr ?? -1;
  return punkte.filter((p) => p.wahl?.some((r) => r.startsWith(`${w.id}/`))).sort((x, y) => folge(x) - folge(y) || (x.rang ?? 0) - (y.rang ?? 0));
}

/** Das Kapitel, in dem eine Entscheidung steht: ihr eigenes, sonst das ihres ersten Punkts. */
export const wahlOrt = (w, m) => (m.zeilen.has(w.ort) ? w.ort : wahlPunkte(w, m)[0]?.ort || "");

/**
 * Baut aus den Sätzen und der Kapitelfolge des Romans das Modell der Karte.
 * kapitelfolge: [{ id, title, kind }] in der Reihenfolge der Anordnung.
 */
/**
 * chronologisch: Kapitel nach der Zeit der Handlung statt in der Reihenfolge des Romans. Jahre vor dem Romanbeginn
 * (ab, aus der Kopfzeile) stehen dann in Jahrzehnten vorn. Punkte und Orte bleiben dieselben, es ändert sich nur die Anordnung.
 */
export function modell(saetze, kapitelfolge, { chronologisch = false, ab = 0 } = {}) {
  const liste = [...saetze];
  const figuren = new Map(alle(liste, "figur").map((f) => [f.id, f]));
  const gruppen = alle(liste, "gruppe").map((g) => ({ ...g, figuren: [...figuren.values()].filter((f) => f.gruppe === g.id) }));
  const ohneGruppe = [...figuren.values()].filter((f) => !gruppen.some((g) => g.id === f.gruppe));
  if (ohneGruppe.length) gruppen.push({ t: "gruppe", id: "", name: "Weitere", figuren: ohneGruppe });
  const straenge = new Map(alle(liste, "strang").map((s) => [s.id, s]));
  const wahlen = new Map(alle(liste, "wahl").map((w) => [w.id, w]));
  const zuKapitel = new Map(alle(liste, "kapitel").map((k) => [k.id, k]));
  const punkte = alle(liste, "punkt").filter((p) => giltNoch(p, wahlen)).sort(nachRang);

  const offeneWahlen = [...wahlen.values()].filter(wahlOffen);
  // Kommentare: das Wichtigste zuerst
  const kommentare = alle(liste, "kommentar").map((k, i) => [k, i]).sort((x, y) => (x[0].gewicht || 2) - (y[0].gewicht || 2) || x[1] - y[1]).map(([k]) => k);
  const offeneKommentare = kommentare.filter((k) => !k.erledigt);

  const orte = new Set([...punkte, ...offeneWahlen, ...offeneKommentare].flatMap((s) => moegliche(s).map((o) => o.id)));
  const kapitel = [];
  for (const k of kapitelfolge) {
    const id = String(k.id);
    const szene = k.kind === "szene" && !/löschen/i.test(k.title);
    if (!szene && !orte.has(id)) continue;
    kapitel.push({ id, titel: k.title, nr: kapitel.length, ...kapitelName(k.title), satz: zuKapitel.get(id) || null, punkte: [], geister: [], wahlen: [], kommentare: [] });
  }
  const zeilen = new Map(kapitel.map((k) => [k.id, k]));
  const ohneOrt = { id: "", titel: "", jahr: null, zeit: "", name: "Ohne Ort", satz: null, punkte: [], geister: [], wahlen: [], kommentare: [] };
  for (const p of punkte) {
    (zeilen.get(p.ort) || ohneOrt).punkte.push(p);
    for (const o of p.orte || []) zeilen.get(o.id)?.geister.push({ punkt: p, ort: o });
  }
  for (const w of offeneWahlen) { // ort null: hier steht sie; sonst: auch hier möglich
    zeilen.get(wahlOrt(w, { punkte, zeilen }))?.wahlen.push({ wahl: w, ort: null });
    for (const o of w.orte || []) zeilen.get(o.id)?.wahlen.push({ wahl: w, ort: o });
  }
  for (const k of offeneKommentare) for (const o of k.orte || []) zeilen.get(o.id)?.kommentare.push({ kommentar: k, ort: o });

  // Teile: jeder reicht bis zum Beginn des nächsten
  const anfang = new Map(alle(liste, "teil").map((t) => [String(t.von), t]));
  const teile = [];
  for (const k of kapitel) {
    const t = anfang.get(k.id);
    if (t || !teile.length) teile.push({ id: t?.id || "anfang", name: t?.name || "", offen: Boolean(t?.offen), kapitel: [] });
    teile.at(-1).kapitel.push(k);
  }
  if (chronologisch) teile.splice(0, teile.length, ...nachZeit(kapitel, teile, ab));
  if (ohneOrt.punkte.length) teile.push({ id: "ohne", name: "Ohne Ort", kapitel: [ohneOrt] });
  const kommentarZu = new Map(); // Schlüssel -> die offenen Kommentare dazu; auch das Kapitel, in das ihr Vorschlag gehört
  for (const k of offeneKommentare) {
    for (const key of new Set([...(k.zu || []), ...(k.ort ? [`kapitel:${k.ort}`] : [])])) kommentarZu.set(key, [...(kommentarZu.get(key) || []), k]);
  }
  return { figuren, gruppen, straenge, wahlen, kapitel, zeilen, teile, punkte, ohneOrt, kommentare, kommentarZu };
}

/** Ordnet `kapitel` nach Jahr und Monat (Gleichzeitiges wie im Roman) und liefert die Abschnitte dazu. */
function nachZeit(kapitel, teile, ab) {
  const teilVon = new Map(teile.flatMap((t) => t.kapitel.map((k) => [k, t])));
  const wann = new Map();
  let zuletzt = 0; // ein Kapitel ohne Jahr bleibt bei seinem Vorgänger
  for (const k of kapitel) {
    if (k.jahr) zuletzt = k.jahr * 100 + k.monat;
    wann.set(k, zuletzt);
  }
  kapitel.sort((a, b) => wann.get(a) - wann.get(b) || a.nr - b.nr);
  const aus = [];
  const zahl = new Map();
  let bisher = null;
  for (const k of kapitel) {
    const jahr = Math.floor(wann.get(k) / 100);
    const t = jahr < ab ? null : teilVon.get(k);
    const id = t ? t.id : `jahre${Math.floor(jahr / 10) * 10}`;
    if (id !== bisher) {
      bisher = id;
      const n = (zahl.get(id) || 0) + 1; // springt ein Teil in der Zeit, kommt er mehrmals vor
      zahl.set(id, n);
      aus.push({ id: n > 1 ? `${id}~${n}` : id, name: t ? t.name : String(jahr), offen: Boolean(t?.offen) && n === 1, von: jahr, chronik: !t, kapitel: [] });
    }
    const teil = aus.at(-1);
    teil.kapitel.push(k);
    if (teil.chronik && jahr !== teil.von) teil.name = `${teil.von}–${jahr}`;
  }
  return aus;
}

/** Rang für einen Punkt an der Stelle `index` in einer sortierten Liste. */
export function rangBei(liste, index) {
  const vor = liste[index - 1]?.rang;
  const nach = liste[index]?.rang;
  if (vor === undefined && nach === undefined) return 10;
  if (vor === undefined) return nach - 10;
  if (nach === undefined) return vor + 10;
  return Math.round(((vor + nach) / 2) * 1000) / 1000;
}

/**
 * Äste einer Figur: Der Konflikt, in dem sie am häufigsten führt, ist der Stamm. Jeder andere Konflikt mit
 * mindestens zwei eigenen Punkten und jede offene Variante zweigt vom ersten bis zum letzten Punkt ab.
 * punkte: die Punkte in der Spalte der Figur, in Lesereihenfolge. `max`: so viele Äste liegen höchstens nebeneinander.
 * Ergebnis: { stamm: Schlüssel, aeste: Map(Schlüssel -> { spur: 1…max, von, bis, variante }) }; was in keinem Ast steht,
 * liegt auf dem Stamm.
 */
export function aeste(punkte, { schluessel: von = (p) => p.strang || "", variante = () => false, max = 3 } = {}) {
  const nach = new Map();
  punkte.forEach((p, i) => {
    const key = von(p);
    if (!key) return;
    const s = nach.get(key) || { key, zahl: 0, von: i, bis: i, variante: variante(p) };
    s.zahl += 1;
    s.bis = i;
    nach.set(key, s);
  });
  const stamm = [...nach.values()].filter((s) => !s.variante).sort((a, b) => b.zahl - a.zahl || a.von - b.von)[0];
  const enden = Array.from({ length: max }, () => -1);
  const aus = new Map();
  for (const s of [...nach.values()].filter((x) => x !== stamm && (x.variante || x.zahl > 1)).sort((a, b) => a.von - b.von)) {
    const frei = enden.findIndex((ende) => ende < s.von);
    if (frei < 0) continue;
    enden[frei] = s.bis;
    aus.set(s.key, { spur: frei + 1, von: s.von, bis: s.bis, variante: s.variante });
  }
  return { stamm: stamm?.zahl > 1 ? stamm.key : "", aeste: aus };
}

// ------------------------------------------------------------------ Farben

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function zuOklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function vonOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** Dieselbe Farbe für den dunklen Hintergrund: heller, gleicher Farbton, so kräftig, wie der Bildschirm es zulässt. */
export function dunkleFarbe(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return "#a59e92";
  const [L, a, b] = zuOklab(hex);
  const hell = Math.min(0.695, Math.max(0.5, 0.5 + (L - 0.45) * 1.1)); // geprüft: alle Figurenfarben bleiben unterscheidbar
  for (let k = 1; k > 0; k -= 0.04) {
    const rgb = vonOklab([hell, a * k, b * k]);
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) {
      return `#${rgb.map((v) => Math.round(gamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return hex;
}

// ------------------------------------------------------------------ Suche

const falten = (t) => String(t ?? "").toLocaleLowerCase("de");

export function sucheIn(m, frage) {
  const woerter = falten(frage).split(/\s+/).filter(Boolean);
  if (!woerter.length) return [];
  return m.punkte.filter((p) => {
    const heu = falten([p.titel, p.text, p.notiz, p.warum, ...(p.figuren || []).map((f) => m.figuren.get(f)?.name),
      m.straenge.get(p.strang)?.name].join(" "));
    return woerter.every((w) => heu.includes(w));
  });
}

export function sucheKommentare(m, frage) {
  const woerter = falten(frage).split(/\s+/).filter(Boolean);
  if (!woerter.length) return [];
  return m.kommentare.filter((k) => {
    const heu = falten([k.titel, k.text, k.abstrakt, ...(k.konkret || []), k.antwort, ...moegliche(k).map((o) => o.warum)].join(" "));
    return woerter.every((w) => heu.includes(w));
  });
}

// ------------------------------------------------------------------ Änderungen und Ausgabe

/** Eine einzelne Änderung zurücknehmen (null = der neue Satz verschwindet). */
export function zurueckgenommen(satz) {
  if (satz.neu) return null;
  const { weg, alt, ...rest } = satz; // eslint-disable-line no-unused-vars
  for (const [feld, wert] of Object.entries(alt || {})) {
    if (leer(wert)) delete rest[feld];
    else rest[feld] = wert;
  }
  return rest;
}

/** Was seit dem letzten Abhaken geändert wurde. */
export function aenderungen(saetze) {
  const aus = [];
  for (const satz of saetze) {
    if (satz.weg) aus.push({ satz, art: "gelöscht", felder: [] });
    else if (satz.neu) aus.push({ satz, art: "neu", felder: [] });
    else if (satz.alt) aus.push({ satz, art: "geändert", felder: Object.keys(satz.alt).map((feld) => ({ feld, alt: satz.alt[feld], neu: satz[feld] })) });
  }
  return aus;
}

/** Namen statt Kennungen – für die lesbare Ausgabe. */
export function namen(saetze, kapitelfolge) {
  const nach = new Map([...saetze].map((s) => [schluessel(s), s]));
  const titel = new Map(kapitelfolge.map((k) => [String(k.id), k.title]));
  const figur = (id) => nach.get(`figur:${id}`)?.kurz || nach.get(`figur:${id}`)?.name || id;
  const ort = (id) => (id ? kapitelName(titel.get(String(id)) || "").name.replace("(ohne Titel)", `Zettel ${id}`) : "ohne Ort");
  const satzName = (s) => (s.t === "kapitel" ? ort(s.id) : s.titel || s.name || s.kurz || s.id);
  const zu = (key) => (nach.has(key) ? satzName(nach.get(key)) : key.startsWith("kapitel:") ? ort(key.slice(8)) : key);
  return {
    figur,
    ort,
    zu,
    strang: (id) => nach.get(`strang:${id}`)?.name || id || "",
    satz: satzName,
    art: (s) => ART_NAMEN[s.t] || s.t,
    wert(feld, wert) {
      if (leer(wert)) return "–";
      if (feld === "ort") return ort(wert);
      if (feld === "figuren") return wert.map(figur).join(", ");
      if (feld === "figur") return figur(wert);
      if (feld === "strang") return this.strang(wert);
      if (feld === "stand") return STAND_NAMEN[wert] || wert;
      if (feld === "orte") return wert.map((o) => ort(o.id)).join(", ");
      if (feld === "gruppe") return nach.get(`gruppe:${wert}`)?.name || wert;
      if (feld === "wege") return wert.map((w) => (w.weg ? `${w.name} (verworfen)` : w.name)).join(", ");
      if (feld === "zu") return wert.map(zu).join(", ");
      if (feld === "konkret") return wert.join(" / ");
      if (feld === "gewicht") return GEWICHTE[wert] || wert;
      if (wert === true) return "ja";
      return String(wert);
    },
  };
}

const DATEN_RE = /```jsonl\n([\s\S]*?)\n```/;

/** Die Änderungen als Text: oben lesbar, unten die Sätze selbst (zum Einarbeiten und Einlesen). */
export function aenderungenText(saetze, kapitelfolge, zeit = "") {
  const liste = aenderungen(saetze);
  const n = namen(saetze, kapitelfolge);
  const teile = [`# Änderungen an der Karte${zeit ? ` · ${zeit}` : ""}`, ""];
  for (const { satz, art, felder } of liste) {
    teile.push(`## ${n.art(satz)}: ${n.satz(satz)} (${art})`);
    if (art === "neu") {
      for (const feld of FELDER[satz.t] || []) {
        if (!["id", "rang", "t"].includes(feld) && !leer(satz[feld])) teile.push(`- ${FELD_NAMEN[feld] || feld}: ${n.wert(feld, satz[feld])}`);
      }
    }
    for (const { feld, alt, neu } of felder) {
      teile.push(feld === "rang" ? "- Reihenfolge geändert" : `- ${FELD_NAMEN[feld] || feld}: ${n.wert(feld, alt)} → ${n.wert(feld, neu)}`);
    }
    teile.push("");
  }
  teile.push("```jsonl", ...liste.map(({ satz }) => zeile(satz)), "```", "");
  return teile.join("\n");
}

/** Eine einzelne Änderung an der Datei (Zeilen vorher/nachher) in Worten: nur die Felder, die sich unterscheiden. */
export function unterschied(vorher, nachher, saetze = [], kapitelfolge = []) {
  const a = lesen(vorher).saetze;
  const b = lesen(nachher).saetze;
  const n = namen(saetze, kapitelfolge);
  const aus = { vorher: [], nachher: [] };
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const [x, y] = [a.get(key)?.satz, b.get(key)?.satz];
    if (x && y && zeile(x) === zeile(y)) continue;
    const kopf = `${n.art(x || y)} „${n.satz(x || y)}“`;
    if (!x || !y || Boolean(x.weg) !== Boolean(y.weg)) {
      aus[x && !x.weg ? "vorher" : "nachher"].push(kopf);
      continue;
    }
    for (const feld of FELDER[x.t] || []) {
      if (gleich(x[feld], y[feld])) continue;
      const name = `${kopf} · ${FELD_NAMEN[feld] || feld}`;
      if (feld === "rang") aus.nachher.push(name);
      else {
        aus.vorher.push(`${name}: ${n.wert(feld, x[feld])}`);
        aus.nachher.push(`${name}: ${n.wert(feld, y[feld])}`);
      }
    }
  }
  return { vorher: aus.vorher.join("\n"), nachher: aus.nachher.join("\n") };
}

/** Liest Sätze aus einer Änderungsdatei oder aus einer ganzen Karte. */
export function leseEinfuhr(text) {
  const roh = String(text ?? "").replace(/\r\n?/g, "\n");
  const block = DATEN_RE.exec(roh);
  const { saetze } = lesen(block ? block[1] : roh);
  return [...saetze.values()].map((e) => e.satz);
}

const zeileText = (t) => String(t ?? "").replace(/\s*\n\s*/g, " ").trim();

/** Die ganze Karte als lesbarer Text (für den Export des Romans). */
export function karteMarkdown(text, kapitelfolge) {
  const saetze = [...lesen(text).saetze.values()].map((e) => e.satz);
  const m = modell(saetze, kapitelfolge);
  const n = namen(saetze, kapitelfolge);
  const wo = (s) => moegliche(s).map((o, i) => `- ${i || !s.orte?.length ? (i ? "Auch möglich" : "Ort") : "Empfohlener Ort"}: ${n.ort(o.id)}${o.warum ? ` – ${zeileText(o.warum)}` : ""}`);
  const aus = ["# Karte", "", "## Figuren", ""];
  for (const g of m.gruppen) {
    aus.push(`### ${g.name}`, "");
    for (const f of g.figuren) aus.push(`- **${f.name}**${f.rolle ? ` (${zeileText(f.rolle)})` : ""}: ${zeileText(f.bogen)}${f.notiz ? ` *${zeileText(f.notiz)}*` : ""}`);
    aus.push("");
  }
  for (const w of m.wahlen.values()) {
    aus.push(`### ${w.name}`, "", ...(w.text ? [zeileText(w.text), ""] : []));
    for (const weg of w.wege || []) {
      const marke = w.gewaehlt === weg.id ? " (gewählt)" : weg.weg ? " (verworfen)" : !w.gewaehlt && w.rat === weg.id ? " (empfohlen)" : "";
      aus.push(`- **${weg.name}**${marke}: ${zeileText(weg.warum)}`);
    }
    if (w.warum) aus.push("", zeileText(w.warum));
    if (w.ort) aus.push("", ...wo(w));
    aus.push("");
  }
  for (const teil of m.teile) {
    aus.push(`## ${teil.name}`, "");
    for (const k of teil.kapitel) {
      if (!k.punkte.length && !k.satz) continue;
      aus.push(`### ${k.name}${k.zeit ? ` (${k.zeit})` : ""}`, "");
      if (k.satz?.kern) aus.push(`*${zeileText(k.satz.kern)}*`, "");
      if (k.satz?.notiz) aus.push(zeileText(k.satz.notiz), "");
      for (const p of k.punkte) {
        const wer = (p.figuren || []).map(n.figur).join(", ");
        const stand = p.stand && p.stand !== "roman" ? ` [${STAND_NAMEN[p.stand]}]` : "";
        aus.push(`- **${zeileText(p.titel)}** (${wer})${stand}: ${zeileText(p.text)}${p.notiz ? ` *${zeileText(p.notiz)}*` : ""}`);
        if (p.orte?.length) aus.push(`  Auch möglich: ${p.orte.map((o) => `${n.ort(o.id)} – ${zeileText(o.warum)}`).join("; ")}`);
      }
      aus.push("");
    }
  }
  const offen = m.kommentare.filter((k) => !k.erledigt);
  if (offen.length) aus.push("## Kommentare", "");
  for (const k of offen) {
    aus.push(`### ${zeileText(k.titel) || "Kommentar"}`, "", `*${(k.zu || []).map(n.zu).join(", ")}*`, "");
    for (const t of [k.text, k.abstrakt, ...(k.konkret || []).map((x) => `- ${zeileText(x)}`), wo(k).join("\n"), k.antwort && `Antwort: ${zeileText(k.antwort)}`]) if (t) aus.push(t, "");
  }
  return aus.join("\n");
}
