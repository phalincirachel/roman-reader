// Das Bild der Karte: Jede Figur (oder jeder Konflikt) hat eine eigene Bahn, ihre Linie läuft darin gerade
// nach unten und kreuzt keine andere. Waagrecht liegen die Kapitel. Hier wird gerechnet und gezeichnet:
//   berechne()  Modell + Ansicht -> Lage aller Bahnen, Zeilen und Punkte (ohne Browser, prüfbar)
//   Bild        zeichnet eine Lage und bewegt alles weich von der alten zur neuen
// Was ein Klick bewirkt, steht in karte.js.

import * as K from "./karte-daten.js";

export const LINIE = 24; // so breit ist eine Bahn, wenn nur ihre Linie zu sehen ist
export const BREITE = { min: 132, auto: 168, max: 236, grenze: 640 };
export const KAPITEL = { min: 118, auto: 196, max: 460 };
export const DETAIL = { min: 0, auto: 2, max: 6 }; // 0 Punkte · 1 Titel gekürzt · 2 Titel ganz · ab 3 mit Text
const SPUR = 8; // Abstand der Abzweigung vom Stamm

/** Schriftgrade und Abstände: am Laptop enger, unter dem Finger weiter. */
export const MASSE = {
  laptop: { titel: 17, text: 16, polster: 5, punkt: 20, geist: 24, name: 19, kern: 15, zeile: 34, teil: 34, marke: 14 },
  handy: { titel: 21, text: 19, polster: 9, punkt: 40, geist: 40, name: 23, kern: 18, zeile: 40, teil: 48, marke: 16 },
};

export const bahnSchluessel = (sicht, id) => `${sicht === "konflikte" ? "strang" : "figur"}:${id}`;
export const istAus = (a, art, id) => Boolean(a.aus[`${art}:${id}`]);

// ------------------------------------------------------------------ Bahnen

/** Zu welcher Abzweigung gehört ein Punkt: zu einer offenen Variante („wahl/weg“) oder zu seinem Konflikt. */
const astVon = (p, wahlen) => (K.istOffen(p, wahlen) ? p.wahl.find((ref) => wahlen.has(ref.split("/")[0])) : p.strang || "");

function wegName(m, ref) {
  const [id, weg] = ref.split("/");
  return m.wahlen.get(id)?.wege?.find((w) => w.id === weg)?.name || "";
}

/** Alle Bahnen der gewählten Sicht, die nicht ausgeblendet sind – noch ohne Lage. */
function bahnenListe(m, a) {
  if (a.sicht === "konflikte") {
    const liste = [...m.straenge.values()].filter((s) => !istAus(a, "strang", s.id))
      .map((s) => ({ key: `strang:${s.id}`, id: s.id, art: "strang", name: s.name, kurz: s.name, gruppe: null, zuerst: true }));
    liste.push({ key: "strang:", id: "", art: "strang", name: "Ohne Konflikt", kurz: "Ohne Konflikt", gruppe: null, zuerst: false });
    return liste;
  }
  return m.gruppen.flatMap((g) => g.figuren.filter((f) => !istAus(a, "figur", f.id)).map((f) => ({
    key: `figur:${f.id}`, id: f.id, art: "figur", name: f.name, kurz: f.kurz || f.name, gruppe: g, farbe: f.farbe || "#777777",
    zuerst: Boolean(g.offen) && !f.schmal,
  })));
}

/** Unter welcher Bahn steht ein Punkt? Führt eine ausgeblendete Figur, rückt die nächste sichtbare nach. */
function bahnVon(p, a, nach) {
  if (a.sicht === "konflikte") return nach.get(`strang:${p.strang || ""}`) || (p.strang ? null : nach.get("strang:")) || null;
  for (const id of p.figuren || []) if (nach.has(`figur:${id}`)) return nach.get(`figur:${id}`);
  return null;
}

export function punktZeigen(p, a) {
  return !(p.strang && istAus(a, "strang", p.strang)) && !istAus(a, "stand", p.stand || "plan");
}

// ------------------------------------------------------------------ Rechnen

/**
 * Lage der ganzen Karte.
 *   m        Modell (karte-daten.js)
 *   a        Ansicht: { sicht, offen, breite, aus, teile, hoehen, kap, detail, orte, chronik, nur }
 *   breite   Platz in der Breite; handy: schmaler Bildschirm (Punkte untereinander)
 *   messen   (anfragen) -> Map(Schlüssel -> Zeilenzahl); Anfrage: { key, art, text, breite }
 *   ab       erstes Jahr des Romans (davor: Chronik)
 *   zweige   (Bahn) -> soll sie ihre Abzweigungen zeigen? Sonst hat jede Bahn genau eine Linie.
 *   gewaehlt Kennung des gewählten Punkts: seine möglichen Orte sind auch in schmalen Bahnen zu sehen
 */
export function berechne(m, a, { breite, handy = false, messen, ab = 0, gewaehlt = null, zweige = () => false }) {
  const M = handy ? MASSE.handy : MASSE.laptop;
  const alleBahnen = bahnenListe(m, a);
  const nur = handy ? (a.nur || []).filter((key) => alleBahnen.some((b) => b.key === key)) : [];
  const bahnen = nur.length ? alleBahnen.filter((b) => nur.includes(b.key)) : alleBahnen;
  const nach = new Map(bahnen.map((b) => [b.key, b]));
  const kapitelZeigen = (k) => a.chronik || !k.jahr || k.jahr >= ab;
  const teilFaktor = (teil) => a.teile[teil.id] ?? (handy ? Number(teil.id === ersterTeil(m)) : 1);

  // Was steht in welchem Feld (Kapitel × Bahn)?
  const zeilen = [];
  const inBahn = new Map(bahnen.map((b) => [b.key, []])); // Punkte jeder Bahn in Lesereihenfolge
  const beteiligt = new Map(bahnen.map((b) => [b.key, []]));
  const wahlOrte = new Map(); // Kapitel -> offene Entscheidungen, die dort fallen
  for (const w of m.wahlen.values()) {
    if (w.gewaehlt || (w.wege || []).filter((x) => !x.weg).length < 2) continue;
    const punkte = m.punkte.filter((p) => p.wahl?.some((r) => r.startsWith(`${w.id}/`)));
    const folge = (id) => m.zeilen.get(id)?.nr ?? -1; // immer wie im Roman: die Entscheidung wandert beim Umordnen nicht
    const erster = [...punkte].sort((x, y) => folge(x.ort) - folge(y.ort) || (x.rang ?? 0) - (y.rang ?? 0))[0];
    const ort = m.zeilen.has(w.ort) ? w.ort : erster?.ort;
    const bahn = (a.sicht === "figuren" && nach.get(`figur:${w.figur}`)) || (erster && bahnVon(erster, a, nach));
    if (!ort || !bahn) continue;
    if (!wahlOrte.has(ort)) wahlOrte.set(ort, []);
    wahlOrte.get(ort).push({ w, bahn });
  }
  for (const teil of m.teile) {
    const kapitel = teil.kapitel.filter(kapitelZeigen);
    if (!kapitel.length) continue;
    const faktor = teilFaktor(teil);
    const kopf = { key: `teil:${teil.id}`, art: "teil", teil, faktor, name: teil.name, zahl: 0 };
    zeilen.push(kopf);
    for (const k of kapitel) {
      const felder = new Map();
      const dazu = (bahn, item) => {
        if (!felder.has(bahn.key)) felder.set(bahn.key, []);
        felder.get(bahn.key).push(item);
      };
      for (const { w, bahn } of wahlOrte.get(k.id) || []) dazu(bahn, { key: `wahl:${w.id}`, art: "wahl", wahl: w, bahn, titel: w.name });
      for (const p of k.punkte) {
        if (!punktZeigen(p, a)) continue;
        const bahn = bahnVon(p, a, nach);
        if (!bahn) continue;
        const item = { key: `punkt:${p.id}`, art: "punkt", p, bahn, titel: p.titel || "…", text: p.text || "" };
        dazu(bahn, item);
        inBahn.get(bahn.key).push(item);
        kopf.zahl += 1;
        for (const id of p.figuren || []) if (a.sicht === "figuren" && beteiligt.has(`figur:${id}`)) beteiligt.get(`figur:${id}`).push(item);
      }
      if (a.orte) {
        for (const { punkt: p, ort } of k.geister) {
          const bahn = punktZeigen(p, a) && bahnVon(p, a, nach);
          if (bahn) dazu(bahn, { key: `geist:${p.id}@${k.id}`, art: "geist", p, ort, bahn, titel: p.titel || "…" });
        }
      }
      if (nur.length && !felder.size) continue;
      zeilen.push({ key: `kapitel:${k.id}`, art: "kapitel", k, teil, kopf, faktor, felder, chronik: Boolean(k.jahr && k.jahr < ab) });
    }
  }

  // Abzweigungen: höchstens eine links und eine rechts vom Stamm – so kreuzt sich auch in der Bahn nichts
  for (const b of bahnen) {
    const punkte = inBahn.get(b.key);
    const von = (item) => (a.sicht === "konflikte" ? (K.istOffen(item.p, m.wahlen) ? astVon(item.p, m.wahlen) : "") : astVon(item.p, m.wahlen));
    const { stamm, aeste } = K.aeste(punkte, { schluessel: von, variante: (item) => K.istOffen(item.p, m.wahlen), max: 2 });
    b.aeste = new Map([...aeste].map(([key, ast]) => [key, { ...ast, seite: ast.spur === 1 ? 1 : -1, name: key.includes("/") ? wegName(m, key) : m.straenge.get(key)?.name || "", items: [] }]));
    b.stamm = stamm;
    b.zweige = b.aeste.size > 0 && Boolean(zweige(b));
    const begonnen = new Set();
    for (const item of punkte) {
      const key = von(item);
      const ast = b.aeste.get(key);
      item.seite = b.zweige ? ast?.seite || 0 : 0;
      ast?.items.push(item);
      if (key && (ast || key === stamm) && !begonnen.has(key)) {
        begonnen.add(key);
        item.marke = ast ? ast.name : m.straenge.get(key)?.name || ""; // hier beginnt der Konflikt: sein Name steht dabei
        item.markeKey = key;
      }
    }
    b.punkte = punkte;
    b.mit = beteiligt.get(b.key);
  }
  // Wo Farbe allein nicht genügt, steht die führende Figur dabei: unter einem Konflikt, sobald sie wechselt,
  // am Handy über jedem Punkt der gemeinsamen Liste
  const name = (p) => m.figuren.get(p.figuren?.[0])?.kurz || m.figuren.get(p.figuren?.[0])?.name || "";
  if (a.sicht === "konflikte" || (handy && nur.length !== 1)) {
    for (const b of bahnen) {
      let letzte = "";
      for (const item of b.punkte) {
        const wer = name(item.p);
        item.marke = (handy && nur.length !== 1) || wer !== letzte ? wer : "";
        letzte = wer;
      }
    }
  }

  const kapBreite = handy ? breite : Math.min(KAPITEL.max, Math.max(KAPITEL.min, a.kap || KAPITEL.auto));
  const gesamt = handy ? handyBahnen(bahnen, a, nur, breite) : laptopBahnen(bahnen, a, breite, kapBreite);

  // Zeilenzahlen auf einmal messen
  const anfragen = [];
  const schriftKey = (art, text, w) => `${art}|${w}|${text}`;
  const frage = (art, text, w) => anfragen.push({ key: schriftKey(art, text, w), art, text, breite: w });
  const textBreite = (item) => item.bahn.w - item.bahn.text - 8;
  const mitPunkten = (item) => (item.p?.figuren?.length > 1 && item.art === "punkt" ? "+".repeat(Math.min(4, item.p.figuren.length - 1)) : "");
  for (const z of zeilen) {
    if (z.art !== "kapitel" || !z.faktor) continue;
    frage(handy ? "handyname" : "name", kapText(z.k), kapBreite - (handy ? 40 : 34));
    for (const items of z.felder.values()) {
      for (const item of items) {
        if (!item.bahn.offen) continue;
        const w = textBreite(item);
        item.schrift = `${handy ? "handy" : ""}titel${item.p?.wende ? "fett" : ""}${mitPunkten(item)}`;
        frage(item.schrift, item.titel, w);
        if (item.text) frage(`${handy ? "handy" : ""}text`, item.text, w);
      }
    }
  }
  const zahl = messen(anfragen);
  const zeilenVon = (art, text, w) => zahl.get(schriftKey(art, text, w)) || 1;

  /** Höhe eines Punkts, wenn er so weit aufgeklappt ist: { h, titel: Zeilen, text: Zeilen }. */
  const stufe = (item, d) => {
    if (!item.bahn.offen || (d < 1 && !handy)) return { h: M.punkt, titel: 0, text: 0 };
    const w = textBreite(item);
    const marke = item.marke ? M.marke : 0;
    if (item.art === "geist") return { h: M.geist, titel: 1, text: 0 };
    const titel = d < 2 ? 1 : zeilenVon(item.schrift, item.titel, w);
    const text = d < 3 || !item.text ? 0 : Math.min(zeilenVon(`${handy ? "handy" : ""}text`, item.text, w), d >= DETAIL.max ? 99 : (d - 2) * 2);
    return { h: Math.max(M.punkt + 8, titel * M.titel + 2 * M.polster + marke) + (text ? text * M.text + 2 : 0), titel, text };
  };
  /** So viel wie in `platz` passt: erst Punkte, dann Titel, dann nach und nach Text. */
  const einpassen = (items, platz) => {
    let beste = items.map((i) => stufe(i, 0));
    const summe = (l) => l.reduce((n, s) => n + s.h, 0);
    for (let d = 1; d <= 22; d += 1) {
      const neu = items.map((i) => (d < 3 ? stufe(i, d) : { ...stufe(i, 2), ...mitText(i, d - 2) }));
      if (summe(neu) > platz) break;
      beste = neu;
    }
    const zuviel = summe(beste);
    return zuviel > platz ? beste.map((s) => ({ ...s, h: Math.max(7, (s.h * platz) / zuviel) })) : beste;
  };
  const mitText = (item, n) => {
    const basis = stufe(item, 2);
    if (!item.bahn.offen || item.art !== "punkt" || !item.text) return basis;
    const text = Math.min(n, zeilenVon(`${handy ? "handy" : ""}text`, item.text, textBreite(item)));
    return { h: basis.h + text * M.text + 2, titel: basis.titel, text };
  };

  const items = [];
  const detail = handy ? Math.max(1, a.detail) : a.detail;
  let y = 0;
  for (const z of zeilen) {
    z.y = y;
    if (z.art === "teil") {
      z.h = M.teil;
      y += z.h;
      continue;
    }
    const nameZeilen = z.faktor ? Math.min(3, zeilenVon(handy ? "handyname" : "name", kapText(z.k), kapBreite - (handy ? 40 : 34))) : 1;
    const nameH = nameZeilen * M.name;
    const offen = z.faktor > 0;
    const rand = handy ? 6 : 5;
    const reihen = handy ? [handyReihe([...z.felder.values()].flat())] : [...z.felder.values()].map((l) => ordne(l));
    const kopfH = handy ? nameH + 16 : 0;
    let hoehe = 0;
    if (offen) {
      const natur = Math.max(handy ? 0 : detail < 1 ? 26 : nameH + 14, handy ? 0 : 26, ...reihen.map((l) => l.reduce((n, i) => n + stufe(i, detail).h, 0) + 2 * rand));
      const eigene = a.hoehen[z.k.id];
      z.natur = natur + kopfH;
      hoehe = Math.max(22, Math.round((eigene ? Math.max(eigene, kopfH + 22) : natur + kopfH) * z.faktor));
      for (const liste of reihen) {
        const frei = hoehe - kopfH - 2 * rand;
        const passt = eigene || z.faktor !== 1 ? einpassen(liste, frei) : liste.map((i) => stufe(i, detail));
        let dy = kopfH + rand;
        liste.forEach((item, i) => {
          Object.assign(item, { stufe: passt[i], y: y + dy, h: passt[i].h, zeile: z, o: 1 });
          item.c = item.y + mitteVon(item, M);
          dy += passt[i].h;
          items.push(item);
        });
      }
    } else { // zugeklappt: alles liegt unsichtbar auf der Zeile des Teils, die Linien laufen hindurch
      const c = z.kopf.y + z.kopf.h / 2;
      for (const item of reihen.flat()) {
        Object.assign(item, { stufe: { h: M.punkt, titel: 0, text: 0 }, y: c - M.punkt / 2, h: M.punkt, c, zeile: z, o: 0 });
        items.push(item);
      }
    }
    z.h = hoehe;
    z.o = offen ? 1 : 0;
    z.nameZeilen = Math.max(1, Math.min(nameZeilen, Math.floor((hoehe - 6) / M.name) || 1));
    const rest = hoehe - 12 - z.nameZeilen * M.name;
    z.kern = handy ? 0 : detail < 1 ? 0 : Math.floor(rest / M.kern);
    if (z.kern < 2) z.kern = 0; // eine einzelne abgeschnittene Zeile sagt nichts
    if (!offen) z.y = z.kopf.y + z.kopf.h;
    y += hoehe;
  }
  // Mögliche Orte in schmalen Bahnen nur zeigen, wenn es gerade um diesen Punkt geht
  for (const item of items) if (item.art === "geist" && !item.bahn.offen && item.p.id !== gewaehlt) item.o = 0;
  for (const item of items) Object.assign(item, { x: item.bahn.x, w: item.bahn.w });
  return { m, a, handy, M, bahnen, zeilen, items, nach, breite: gesamt, hoehe: y, kap: kapBreite,
    punkte: new Map(items.filter((i) => i.art === "punkt").map((i) => [i.p.id, i])) };
}

const kapText = (k) => `${k.name} ${k.zeit || ""}`;

/** Abstand der Linie (Mitte des Zeichens) vom oberen Rand eines Punkts. */
function mitteVon(item, M) {
  if (!item.stufe.titel) return item.h / 2;
  if (item.art === "geist") return Math.min(item.h / 2, M.geist / 2);
  return Math.min(item.h - 6, M.polster + (item.marke ? M.marke : 0) + M.titel / 2 + (item.stufe.titel === 1 && !item.stufe.text && !item.marke ? (M.punkt + 8 - M.titel) / 2 - M.polster : 0));
}

const RANG = { wahl: 0, punkt: 1, geist: 2 };
const ordne = (liste) => [...liste].sort((x, y) => RANG[x.art] - RANG[y.art]);
const handyReihe = (liste) => [...liste].sort((x, y) => RANG[x.art] - RANG[y.art] || (x.p?.rang ?? 0) - (y.p?.rang ?? 0));
/** Handy: anfangs ist nur der Teil offen, der in der Datei als offen steht. */
const ersterTeil = (m) => (m.teile.find((t) => t.offen) || m.teile[0])?.id;

/** Laptop: offene Bahnen teilen sich den Platz, die anderen sind nur ihre Linie. */
function laptopBahnen(bahnen, a, breite, kap) {
  const luft = 10; // zwischen den Gruppen
  const gruppen = new Set(bahnen.map((b) => b.gruppe?.id ?? "")).size;
  const platz = breite - kap - 20 - luft * Math.max(0, gruppen - 1);
  // Von selbst offen: so viele der wichtigen Bahnen, wie nebeneinander gut lesbar sind (mindestens drei)
  const wichtig = bahnen.filter((b) => b.zuerst);
  const passen = Math.max(3, Math.floor((platz - bahnen.length * LINIE) / (BREITE.auto - LINIE)));
  const vonSelbst = new Set(wichtig.slice(0, passen).map((b) => b.key));
  let fest = 0;
  let frei = 0;
  for (const b of bahnen) {
    b.offen = a.offen[b.key] ?? vonSelbst.has(b.key);
    if (!b.offen) fest += LINIE;
    else if (a.breite[b.key]) fest += a.breite[b.key];
    else frei += 1;
  }
  const auto = Math.floor(Math.min(BREITE.max, Math.max(BREITE.auto, (platz - fest) / Math.max(1, frei))));
  let x = kap + 6;
  let gruppe = bahnen[0]?.gruppe?.id;
  for (const b of bahnen) {
    if (b.gruppe && b.gruppe.id !== gruppe) {
      x += luft;
      gruppe = b.gruppe.id;
    }
    b.x = x;
    b.w = b.offen ? a.breite[b.key] || auto : LINIE;
    b.x0 = b.offen ? 14 : LINIE / 2; // links und rechts bleibt Platz für die Abzweigungen, so verrutscht nichts, wenn sie erscheinen
    b.text = b.x0 + 19;
    x += b.w;
  }
  return x + 14;
}

/** Handy: höchstens fünf gewählte Linien nebeneinander, sonst ein gemeinsamer Strich mit farbigen Punkten. */
function handyBahnen(bahnen, a, nur, breite) {
  const einzeln = nur.length > 0 && nur.length <= 5;
  let x = 18;
  for (const b of bahnen) {
    Object.assign(b, { offen: true, x: 0, w: breite, x0: x, gemeinsam: !einzeln });
    if (einzeln) x += 16;
    if (nur.length !== 1) b.zweige = false; // Abzweigungen nur, wenn eine Bahn allein zu sehen ist
  }
  const text = Math.max(36, x + 2);
  for (const b of bahnen) {
    b.text = text;
    if (!b.zweige) for (const item of b.punkte) item.seite = 0;
  }
  return breite;
}

export const xVon = (bahn, seite = 0) => bahn.x0 + (bahn.offen ? seite * SPUR : 0);

// ------------------------------------------------------------------ Messen

/** Text und ein Zeichen dahinter, das mit dem letzten Wort zusammen umbricht und nie allein in einer Zeile steht. */
export function teileEnde(text) {
  const i = text.lastIndexOf(" ") + 1;
  return text.length - i > 16 ? [text, ""] : [text.slice(0, i), text.slice(i)];
}

function mitEnde(text, zeichen) {
  const [vorn, wort] = teileEnde(text);
  const ende = Object.assign(document.createElement("span"), { style: "white-space:nowrap" });
  ende.append(wort, zeichen);
  return [vorn, ende];
}

/** Misst, wie viele Zeilen Texte in einer Breite brauchen – alle auf einmal, jeder nur einmal. */
export function messer(wurzel) {
  const kasten = document.createElement("div");
  kasten.className = "k-mass";
  kasten.setAttribute("aria-hidden", "true");
  wurzel.append(kasten);
  const bekannt = new Map();
  return (anfragen) => {
    if (bekannt.size > 9000) bekannt.clear();
    const neu = new Map();
    for (const f of anfragen) if (!bekannt.has(f.key) && !neu.has(f.key)) neu.set(f.key, f);
    if (neu.size) {
      const teile = [];
      for (const f of neu.values()) {
        const el = document.createElement("div");
        const plus = (f.art.match(/\+/g) || []).length;
        el.className = `k-m ${f.art.replace(/\+/g, "")}`;
        el.style.width = `${Math.max(20, f.breite)}px`;
        if (plus) el.append(...mitEnde(f.text, Object.assign(document.createElement("i"), { style: `display:inline-block;width:${plus * 8 + 2}px` })));
        else el.textContent = f.text;
        teile.push(el);
      }
      kasten.replaceChildren(...teile);
      const hoehen = teile.map((el) => el.offsetHeight);
      const zeile = teile.map((el) => parseFloat(getComputedStyle(el).lineHeight) || 17);
      [...neu.keys()].forEach((key, i) => bekannt.set(key, Math.max(1, Math.round(hoehen[i] / zeile[i]))));
      kasten.replaceChildren();
    }
    return bekannt;
  };
}

// ------------------------------------------------------------------ Zeichnen und Bewegen

const SVG = "http://www.w3.org/2000/svg";
const svg = (name, attr = {}) => {
  const el = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attr)) el.setAttribute(k, v);
  return el;
};
const weich = (t) => 1 - (1 - t) ** 3;
const r1 = (v) => Math.round(v * 10) / 10;

export class Bild {
  /**
   * feld: das Element mit den Rollbalken; html: { punkt(item), kapitel(zeile), teil(zeile), bahn(bahn), gruppe(g) }
   * liefern den Inhalt der Elemente.
   */
  constructor(feld, html) {
    this.feld = feld;
    this.html = html;
    feld.innerHTML = `<div class="k-karte"><div class="k-kopf"><div class="k-namen"></div><div class="k-ecke"></div></div>
      <div class="k-plan"><div class="k-grund"></div><svg class="k-linien" aria-hidden="true"><g class="k-strecken"></g><g class="k-bezug"></g></svg>
      <div class="k-punkte"></div><div class="k-spalte"></div></div></div>`;
    const $ = (sel) => feld.querySelector(sel);
    this.karte = $(".k-karte");
    this.kopf = $(".k-kopf");
    this.namen = $(".k-namen");
    this.ecke = $(".k-ecke");
    this.plan = $(".k-plan");
    this.grund = $(".k-grund");
    this.linien = $(".k-linien");
    this.strecken = $(".k-strecken");
    this.bezug = $(".k-bezug");
    this.punkte = $(".k-punkte");
    this.spalte = $(".k-spalte");
    this.lage = null; // die Lage, die gilt (Ziel der Bewegung)
    this.ist = new Map(); // was gerade zu sehen ist: Schlüssel -> { Zahlen }
    this.els = new Map(); // Schlüssel -> Element
    this.inhalt = new WeakMap(); // Element -> zuletzt gesetzter Inhalt
    this.takt = 0;
    this.rollt = 0;
    this.fest = null; // { key, x, y }: bleibt beim Bewegen auf dem Bildschirm stehen
    this.fertig = () => {};
    for (const art of ["wheel", "pointerdown", "touchstart"]) {
      feld.addEventListener(art, () => {
        cancelAnimationFrame(this.rollt);
        this.rollt = 0;
      }, { passive: true });
    }
  }

  get ruhig() {
    return !this.takt;
  }

  /** Eine neue Lage zeigen. dauer 0: sofort. anker: Schlüssel, der auf dem Bildschirm an seiner Stelle bleibt. */
  zeige(lage, { dauer = 260, anker = null } = {}) {
    cancelAnimationFrame(this.takt);
    this.takt = 0;
    const erstes = !this.lage;
    this.lage = lage;
    this.karte.classList.toggle("ohne-spalte", lage.handy);
    const soll = new Map();
    const da = new Set();
    this.#kopf(lage, soll, da);
    this.#zeilen(lage, soll, da);
    this.#punkte(lage, soll, da);
    this.#strecken(lage, da);

    // Was es nicht mehr gibt, verschwindet an Ort und Stelle
    const weg = [];
    for (const [key, el] of this.els) {
      if (da.has(key)) continue;
      const ist = this.ist.get(key);
      if (ist && "o" in ist && !erstes && dauer) {
        soll.set(key, { ...ist, o: 0 });
        el.classList.add("k-geht");
      }
      weg.push(key);
    }
    const start = new Map();
    for (const [key, s] of soll) {
      const ist = this.ist.get(key);
      start.set(key, ist ? { ...s, ...ist } : { ...s, ...this.#herkunft(key, s, lage), ...("o" in s ? { o: 0 } : {}) });
    }
    this.fest = this.rollt ? null : this.#anker(anker, soll);
    const groesse = () => {
      this.karte.style.width = `${lage.breite}px`;
      this.plan.style.height = `${lage.hoehe}px`;
      this.linien.setAttribute("width", lage.breite);
      this.linien.setAttribute("height", lage.hoehe);
    };
    const ende = () => {
      this.takt = 0;
      for (const key of weg) {
        this.els.get(key)?.remove();
        this.els.delete(key);
        this.ist.delete(key);
      }
      for (const [key, s] of soll) if (!weg.includes(key)) this.ist.set(key, s);
      this.#male(this.ist, lage);
      groesse();
      this.#halte();
      this.fertig();
    };
    this.bezug.replaceChildren();
    // Bewegt wird auch, wenn die Animationen in Windows abgeschaltet sind: so ist es ausdrücklich gewünscht
    if (!dauer || erstes || document.hidden) {
      ende();
      return;
    }
    // Der Plan ist während der Bewegung so groß, dass nichts abgeschnitten wird und die Rollstellung hält
    this.karte.style.width = `${Math.max(lage.breite, parseFloat(this.karte.style.width) || 0)}px`;
    this.plan.style.height = `${Math.max(lage.hoehe, parseFloat(this.plan.style.height) || 0)}px`;
    this.linien.setAttribute("height", this.plan.offsetHeight);
    this.linien.setAttribute("width", this.karte.offsetWidth);
    const t0 = performance.now();
    const schritt = (jetzt) => {
      const t = Math.min(1, Math.max(0, (jetzt - t0) / dauer));
      if (t >= 1) {
        ende();
        return;
      }
      const e = weich(t);
      for (const [key, s] of soll) {
        const v = start.get(key);
        const neu = {};
        for (const f of Object.keys(s)) neu[f] = v[f] + (s[f] - v[f]) * e;
        this.ist.set(key, neu);
      }
      this.#male(this.ist, lage);
      this.#halte();
      this.takt = requestAnimationFrame(schritt);
    };
    schritt(t0);
  }

  /** Woher ein neues Element kommt: ein Punkt aus der Mitte seiner Bahn, eine Zeile aus der darüber. */
  #herkunft(key, s, lage) {
    if (key.startsWith("i:")) {
      const bahn = lage.nach.get(this.els.get(key)?.dataset.bahn);
      const da = bahn && this.ist.get(`b:${bahn.key}`);
      return da ? { x: da.x } : {};
    }
    return {};
  }

  // Der Ankerpunkt bleibt beim Bewegen auf dem Bildschirm stehen
  #anker(key, soll) {
    const k = key && soll.has(key) && this.ist.has(key) ? key : null;
    if (k) {
      const ist = this.ist.get(k);
      return { key: k, y: "y" in ist ? ist.y - this.feld.scrollTop : null, x: "x" in ist ? ist.x - this.feld.scrollLeft : null };
    }
    const oben = this.feld.scrollTop;
    if (oben < 4) return null;
    for (const z of this.lage.zeilen) {
      const ist = this.ist.get(`z:${z.key}`);
      if (ist && ist.y + ist.h > oben + 4 && ist.h > 0 && soll.get(`z:${z.key}`)?.h > 0) return { key: `z:${z.key}`, y: ist.y - oben, x: null };
    }
    return null;
  }

  #halte() {
    const { fest } = this;
    const v = fest && this.ist.get(fest.key);
    if (!v) return;
    if (fest.y !== null) this.feld.scrollTop = v.y - fest.y;
    if (fest.x !== null) this.feld.scrollLeft = v.x - fest.x;
  }

  /** Zu einer Stelle rollen: weich, auch während sich die Karte noch bewegt. Wer selbst rollt, hat Vorrang. */
  rolle({ top = null, left = null }, dauer = 280) {
    cancelAnimationFrame(this.rollt);
    this.rollt = 0;
    this.fest = null;
    const { feld } = this;
    const von = { top: feld.scrollTop, left: feld.scrollLeft };
    const setze = (e) => {
      if (top !== null) feld.scrollTop = von.top + (Math.max(0, top) - von.top) * e;
      if (left !== null) feld.scrollLeft = von.left + (Math.max(0, left) - von.left) * e;
    };
    if (!dauer || document.hidden) {
      setze(1);
      return;
    }
    const t0 = performance.now();
    const schritt = (jetzt) => {
      const t = Math.min(1, Math.max(0, (jetzt - t0) / dauer));
      setze(weich(t));
      this.rollt = t < 1 ? requestAnimationFrame(schritt) : 0;
    };
    this.rollt = requestAnimationFrame(schritt);
  }

  #element(key, art, mutter, klasse) {
    let el = this.els.get(key);
    if (!el) {
      el = document.createElement(art);
      el.className = klasse;
      this.els.set(key, el);
      mutter.append(el);
    } else el.classList.remove("k-geht");
    return el;
  }

  #setze(el, html) {
    if (this.inhalt.get(el) === html) return;
    el.innerHTML = html;
    this.inhalt.set(el, html);
  }

  #kopf(lage, soll, da) {
    const gruppen = new Map();
    this.kopf.classList.toggle("mit-linien", lage.bahnen.some((b) => !b.offen));
    this.kopf.classList.toggle("ohne-gruppen", !lage.bahnen.some((b) => b.gruppe));
    this.ecke.style.width = `${lage.kap}px`;
    if (lage.handy) return;
    for (const b of lage.bahnen) {
      const key = `b:${b.key}`;
      const el = this.#element(key, "div", this.namen, "");
      el.className = `k-bahn kf ${b.offen ? "offen" : "linie"}`;
      el.dataset.bahn = b.key;
      if (b.farbe) farbeSetzen(el, b.farbe);
      this.#setze(el, this.html.bahn(b));
      soll.set(key, { x: b.x, w: b.w, o: 1 });
      da.add(key);
      if (b.gruppe) {
        const g = gruppen.get(b.gruppe.id) || { g: b.gruppe, x: b.x, w: 0, offen: false };
        g.w = b.x + b.w - g.x;
        g.offen ||= b.offen;
        gruppen.set(b.gruppe.id, g);
      }
    }
    for (const g of gruppen.values()) {
      const key = `g:${g.g.id}`;
      const el = this.#element(key, "div", this.namen, "k-gruppe");
      el.dataset.gruppe = g.g.id;
      this.#setze(el, this.html.gruppe(g));
      soll.set(key, { x: g.x, w: g.w, o: 1 });
      da.add(key);
    }
  }

  #zeilen(lage, soll, da) {
    this.spalte.style.width = `${lage.kap}px`;
    for (const z of lage.zeilen) {
      const key = `z:${z.key}`;
      const el = this.#element(key, "div", this.spalte, "");
      el.className = z.art === "teil" ? `k-teil${z.faktor ? "" : " zu"}` : `k-kap${z.chronik ? " k-chronik" : ""}`;
      el.dataset[z.art === "teil" ? "teil" : "kap"] = z.art === "teil" ? z.teil.id : z.k.id;
      this.#setze(el, z.art === "teil" ? this.html.teil(z) : this.html.kapitel(z));
      soll.set(key, { y: z.y, h: z.h, o: z.art === "teil" ? 1 : z.o });
      da.add(key);
      const boden = this.#element(`h:${z.key}`, "div", this.grund, "");
      boden.className = `k-boden${z.art === "teil" ? " teil" : ""}${z.chronik ? " k-chronik" : ""}`;
      boden.dataset.zeile = z.key;
      soll.set(`h:${z.key}`, { y: z.y, h: z.h, o: z.art === "teil" ? 1 : z.o });
      da.add(`h:${z.key}`);
    }
  }

  #punkte(lage, soll, da) {
    for (const item of lage.items) {
      const key = `i:${item.key}`;
      const el = this.#element(key, "div", this.punkte, "");
      const { titel, text } = item.stufe;
      const p = item.p;
      el.className = `k-punkt kf k-${item.art}${titel ? "" : " klein"}${p?.wende && item.art === "punkt" ? " k-wende" : ""}${item.o ? "" : " verborgen"}${this.zusatz?.(item) || ""}`;
      el.dataset.bahn = item.bahn.key;
      if (item.art === "wahl") el.dataset.wahlid = item.wahl.id;
      else el.dataset.punkt = p.id;
      if (item.art === "geist") el.dataset.geist = item.zeile.k.id;
      farbeSetzen(el, this.html.farbe(item));
      el.style.width = `${item.w - (item.bahn.offen && !lage.handy ? 4 : 0)}px`;
      el.style.height = `${r1(item.h)}px`;
      el.style.setProperty("--px", `${xVon(item.bahn, item.seite || 0)}px`);
      el.style.setProperty("--py", `${r1(item.c - item.y)}px`);
      el.style.setProperty("--tx", `${item.bahn.text}px`);
      el.style.setProperty("--zt", titel || 1);
      el.style.setProperty("--zx", text || 1);
      el.classList.toggle("mit-text", text > 0);
      el.inert = !item.o;
      if (!el.hasAttribute("tabindex")) {
        el.tabIndex = -1;
        el.setAttribute("role", "button");
      }
      el.setAttribute("aria-label", this.html.name(item));
      this.#setze(el, this.html.punkt(item));
      soll.set(key, { x: item.x, y: item.y, c: item.c, o: item.o });
      da.add(key);
    }
  }

  /** Für jede Bahn: ein Stamm, seine Abzweigungen und darunter breite, unsichtbare Flächen zum Anklicken. */
  #strecken(lage, da) {
    for (const b of lage.bahnen) {
      const key = `l:${b.key}`;
      let g = this.els.get(key);
      const bau = `${[...b.aeste.keys()].join("|")}#${b.gemeinsam ? 1 : 0}`;
      if (!g) {
        g = svg("g");
        this.els.set(key, g);
        this.strecken.append(g);
      }
      da.add(key);
      g.setAttribute("class", `k-strecke kf${b.offen ? " offen" : ""}${b.art === "strang" ? " neutral" : ""}${b.gemeinsam ? " gemeinsam" : ""}${b.zweige && b.offen ? " zweigt" : ""}`);
      g.dataset.bahn = b.key;
      if (b.farbe) farbeSetzen(g, b.farbe);
      if (g.dataset.bau !== bau) {
        g.dataset.bau = bau;
        g.replaceChildren(svg("path", { class: "k-treffer" }), svg("path", { class: "k-stamm" }), svg("path", { class: "k-danach" }), svg("path", { class: "k-perlen" }),
          ...[...b.aeste].flatMap(([ast, s]) => {
            const t = svg("path", { class: "k-treffer", "data-ast": ast });
            const l = svg("path", { class: `k-ast${s.variante ? " offen" : ""}`, "data-ast": ast });
            return [t, l];
          }));
      }
    }
    // Reihenfolge der Punkte im Baum = Lesereihenfolge (Tastatur, Vorlesen) – nur beim ersten Mal nötig
  }

  #male(ist, lage) {
    for (const [key, el] of this.els) {
      const v = ist.get(key);
      if (!v) continue;
      const art = key[0];
      if (art === "i") {
        el.style.transform = `translate(${r1(v.x)}px,${r1(v.y)}px)`;
        el.style.opacity = v.o === 1 ? "" : r1(v.o * 10) / 10;
      } else if (art === "b" || art === "g") {
        el.style.transform = `translateX(${r1(v.x)}px)`;
        el.style.width = `${r1(v.w)}px`;
        el.style.opacity = v.o === 1 ? "" : v.o;
      } else {
        el.style.transform = `translateY(${r1(v.y)}px)`;
        el.style.height = `${r1(v.h)}px`;
        el.style.opacity = v.o === 1 ? "" : v.o;
        el.style.visibility = v.o < 0.02 ? "hidden" : "";
      }
    }
    const c = (item) => ist.get(`i:${item.key}`)?.c ?? item.c;
    let oben = Infinity;
    let unten = -Infinity;
    for (const b of lage.bahnen) {
      const g = this.els.get(`l:${b.key}`);
      const lx = lage.handy ? b.x : ist.get(`b:${b.key}`)?.x ?? b.x;
      const x = r1(lx + b.x0);
      const [treffer, stamm, danach, perlen, ...rest] = g.children;
      const alle = b.mit.length ? b.mit : b.punkte;
      if (!alle.length) {
        for (const el of g.children) el.removeAttribute("d");
        continue;
      }
      let von = Infinity;
      let bis = -Infinity;
      for (const item of alle) {
        const y = c(item);
        if (y < von) von = y;
        if (y > bis) bis = y;
      }
      oben = Math.min(oben, von);
      unten = Math.max(unten, bis);
      if (b.gemeinsam) {
        for (const el of g.children) el.removeAttribute("d");
        continue;
      }
      [...b.aeste.values()].forEach((ast, i) => {
        if (!ast.items.length) return;
        const ys = ast.items.map(c);
        const a0 = Math.min(...ys);
        const a1 = Math.max(...ys);
        const ax = r1(lx + b.x0 + ast.seite * SPUR);
        const start = a0 - 30;
        let d = "";
        if (b.offen) {
          d = `M${x} ${r1(start)}C${x} ${r1(a0 - 14)} ${ax} ${r1(a0 - 20)} ${ax} ${r1(a0 - 4)}V${r1(a1 + 4)}`;
          if (!ast.variante) {
            d += `C${ax} ${r1(a1 + 20)} ${x} ${r1(a1 + 14)} ${x} ${r1(a1 + 30)}`;
            if (b.zweige) bis = Math.max(bis, a1 + 30);
          }
          if (b.zweige) von = Math.min(von, start);
        }
        rest[i * 2].setAttribute("d", d);
        rest[i * 2 + 1].setAttribute("d", d);
      });
      const tod = b.punkte.find((item) => item.p.tod && b.art === "figur" && item.p.figuren?.[0] === b.id);
      const yTod = tod && tod.o ? c(tod) : null;
      treffer.setAttribute("d", `M${x} ${r1(von - 6)}V${r1(bis + 6)}`);
      stamm.setAttribute("d", `M${x} ${r1(von)}V${r1(yTod !== null && yTod < bis ? yTod : bis)}`);
      danach.setAttribute("d", yTod !== null && yTod < bis ? `M${x} ${r1(yTod)}V${r1(bis)}` : "");
      // Wo etwas in einem zugeklappten Teil liegt, sitzt eine kleine Perle auf der Linie
      const verdeckt = new Set(b.punkte.filter((item) => !item.zeile.faktor).map((item) => r1(c(item))));
      perlen.setAttribute("d", [...verdeckt].map((y) => `M${x - 2.5} ${y}a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0`).join(""));
    }
    if (lage.handy && lage.bahnen.some((b) => b.gemeinsam)) {
      let el = this.gemeinsam;
      if (!el) {
        el = svg("path", { class: "k-rueckgrat" });
        this.gemeinsam = el;
      }
      if (!el.isConnected) this.strecken.prepend(el);
      el.setAttribute("d", unten > oben ? `M18 ${r1(oben)}V${r1(unten)}` : "");
    } else this.gemeinsam?.remove();
  }

  // ---------------------------------------------------------------- Auskunft für Klicks und Ziehen

  /** Lage eines Bildschirmpunkts im Plan. */
  imPlan(clientX, clientY) {
    const r = this.plan.getBoundingClientRect();
    return [clientX - r.left, clientY - r.top];
  }

  bahnBei(x) {
    if (this.lage.handy) return null;
    return this.lage.bahnen.find((b) => x >= b.x - 1 && x < b.x + b.w + 1) || null;
  }

  zeileBei(y) {
    return this.lage.zeilen.find((z) => z.h > 0 && y >= z.y && y < z.y + z.h) || null;
  }

  /** Wohin fiele ein Punkt an dieser Stelle? { zeile, bahn, index (unter den Punkten des Kapitels), y } */
  stelleBei(x, y, { ohne = null, bahn = this.bahnBei(x) } = {}) {
    const zeile = this.zeileBei(y);
    if (!zeile || zeile.art !== "kapitel" || !(bahn || this.lage.handy)) return null;
    const nachbarn = this.lage.items.filter((i) => i.zeile === zeile && i.art === "punkt" && i.p.id !== ohne && (this.lage.handy || i.bahn === bahn))
      .sort((p, q) => p.y - q.y);
    const davor = nachbarn.filter((i) => y > i.y + i.h / 2).at(-1);
    const danach = nachbarn[davor ? nachbarn.indexOf(davor) + 1 : 0];
    const alle = zeile.k.punkte.filter((p) => p.id !== ohne);
    const index = davor ? alle.indexOf(davor.p) + 1 : danach ? alle.indexOf(danach.p) : alle.length;
    const kopf = this.lage.handy ? zeile.h - (nachbarn.length ? zeile.y + zeile.h - nachbarn[0].y : 12) : 5;
    return { zeile, bahn, index, y: davor ? davor.y + davor.h : danach ? danach.y : zeile.y + kopf + 2 };
  }
}

/** Die Farbe einer Figur: hell und dunkel; welche gilt, entscheidet das Stylesheet (.kf). */
export function farbeSetzen(el, hex) {
  if (el.dataset.farbe === hex) return;
  el.dataset.farbe = hex;
  el.style.setProperty("--h", hex);
  el.style.setProperty("--d", K.dunkleFarbe(hex));
}
