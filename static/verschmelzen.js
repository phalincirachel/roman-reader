// Zwei Bearbeitungen desselben Textes zusammenführen – wie bei Google Docs. Dieselben Regeln wie
// reader/verschmelzen.py (dort sind sie erklärt); tests/test_verschmelzen.py vergleicht beide an
// vielen zufälligen Fällen. Wer hier etwas ändert, ändert es dort mit.
import { hasText, pyStrip, stripNewlines } from "./pytext.js";

const TRENNER = new Set([..." \t\n\u00a0.,;:!?\"'„“”‚‘’»«›‹()[]{}<>–—-…/\\*_#=+|~`"]);
const AEHNLICH = 500;
const MAX_ZELLEN = 4_000_000;

const leer = (zeile) => !/[^ \t\u00a0]/.test(zeile);
const laenge = (text) => {
  let n = 0;
  for (const _ of text) n += 1; // Zeichen wie in Python, nicht UTF-16-Einheiten
  return n;
};

/** Wörter und einzelne Trennzeichen. */
export function stuecke(text) {
  const result = [];
  let wort = "";
  for (const zeichen of text) {
    if (TRENNER.has(zeichen)) {
      if (wort) result.push(wort);
      wort = "";
      result.push(zeichen);
    } else wort += zeichen;
  }
  if (wort) result.push(wort);
  return result;
}

/** Welches Element von a welchem gleichen in b entspricht (-1: keinem) – größte gemeinsame Folge. */
function ausrichten(a, b, gewicht) {
  const karte = new Array(a.length).fill(-1);
  let vorn = 0;
  while (vorn < a.length && vorn < b.length && a[vorn] === b[vorn]) {
    karte[vorn] = vorn;
    vorn += 1;
  }
  let endeA = a.length;
  let endeB = b.length;
  while (endeA > vorn && endeB > vorn && a[endeA - 1] === b[endeB - 1]) {
    endeA -= 1;
    endeB -= 1;
    karte[endeA] = endeB;
  }
  const n = endeA - vorn;
  const m = endeB - vorn;
  if (!n || !m) return karte;
  if (n * m > MAX_ZELLEN) return null;
  const werte = a.slice(vorn, endeA).map(gewicht);
  const breite = m + 1;
  const tafel = new Int32Array((n + 1) * breite);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const unten = tafel[(i + 1) * breite + j];
      const rechts = tafel[i * breite + j + 1];
      let best = unten >= rechts ? unten : rechts;
      if (a[vorn + i] === b[vorn + j]) best = Math.max(best, tafel[(i + 1) * breite + j + 1] + werte[i]);
      tafel[i * breite + j] = best;
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[vorn + i] === b[vorn + j] && tafel[i * breite + j] === tafel[(i + 1) * breite + j + 1] + werte[i]) {
      karte[vorn + i] = vorn + j;
      i += 1;
      j += 1;
    } else if (tafel[(i + 1) * breite + j] >= tafel[i * breite + j + 1]) i += 1;
    else j += 1;
  }
  return karte;
}

/** Aus einer Zuordnung die Abschnitte [a0, a1, b0, b1], in denen sich etwas geändert hat. */
function abschnitteAus(karte, nA, nB, gleich) {
  const result = [];
  let i = 0;
  let j = 0;
  while (i < nA || j < nB) {
    if (i < nA && karte[i] === j) {
      if (!gleich(i)) result.push([i, i + 1, j, j + 1]);
      i += 1;
      j += 1;
      continue;
    }
    const a0 = i;
    const b0 = j;
    while (i < nA && karte[i] < 0) i += 1;
    j = i < nA ? karte[i] : nB;
    result.push([a0, i, b0, j]);
  }
  return result;
}

function wortmengen(zeile) {
  const menge = new Map();
  let zahl = 0;
  for (const wort of stuecke(zeile)) {
    if (TRENNER.has(wort)) continue;
    menge.set(wort, (menge.get(wort) || 0) + 1);
    zahl += 1;
  }
  return [menge, zahl];
}

/** 0 bis 1000: Anteil gemeinsamer Wörter. Kurze Zeilen müssen sich mehr gleichen (oder ganz enthalten sein). */
function aehnlichkeit(x, y) {
  if (!x[1] || !y[1] || x[1] * 3 < y[1] || y[1] * 3 < x[1]) return 0;
  let gemeinsam = 0;
  for (const [wort, zahl] of x[0]) gemeinsam += Math.min(zahl, y[0].get(wort) || 0);
  const wert = Math.floor((2000 * gemeinsam) / (x[1] + y[1]));
  const kurz = Math.min(x[1], y[1]);
  if (kurz < 5 && wert < 700) return gemeinsam === kurz && kurz >= 2 ? Math.max(wert, AEHNLICH) : 0;
  return wert;
}

/** Ist „lang“ derselbe Text wie „kurz“, nur mit etwas darin dazu? (Alle Stücke in derselben Folge.) */
function weitergeschrieben(kurz, lang) {
  const kern = pyStrip(kurz);
  if (laenge(kern) < 12) return false;
  const gesucht = stuecke(kern);
  let i = 0;
  for (const stueck of stuecke(lang)) if (stueck === gesucht[i]) i += 1;
  return i >= gesucht.length;
}

const zeilengewicht = (zeile) => (leer(zeile) ? 1 : 1000 + Math.min(laenge(zeile), 500));
const wortgewicht = (stueck) => (TRENNER.has(stueck) ? 1 : 10 + Math.min(laenge(stueck), 20));

/** Zeilen von vorher im heutigen Text wiederfinden: wörtlich, sonst als bearbeiteter Absatz. */
function zuordnen(vorher, jetzt, erwartet) {
  const va = [...vorher.keys()].filter((i) => !leer(vorher[i]));
  const ja = [...jetzt.keys()].filter((j) => !leer(jetzt[j]));
  const grob = ausrichten(va.map((i) => vorher[i]), ja.map((j) => jetzt[j]), zeilengewicht);
  if (!grob) return null;
  const karte = new Array(vorher.length).fill(-1);
  const genau = new Array(vorher.length).fill(false);
  va.forEach((i, k) => {
    if (grob[k] < 0) return;
    karte[i] = ja[grob[k]];
    genau[i] = true;
  });
  const mengenV = new Map();
  const mengenJ = new Map();
  const mengen = (speicher, zeilen, i) => {
    if (!speicher.has(i)) speicher.set(i, wortmengen(zeilen[i]));
    return speicher.get(i);
  };
  const grenzen = [[-1, -1], ...va.map((_, k) => [k, grob[k]]).filter((g) => g[1] >= 0), [va.length, ja.length]];
  for (let g = 0; g + 1 < grenzen.length; g += 1) {
    const [k0, m0] = grenzen[g];
    const [k1, m1] = grenzen[g + 1];
    const n = k1 - k0 - 1;
    const m = m1 - m0 - 1;
    if (n <= 0 || m <= 0) continue;
    if (n * m > 60000) return null;
    const punkte = Array.from({ length: n }, () => new Array(m).fill(0));
    for (let x = 0; x < n; x += 1) {
      const i = va[k0 + 1 + x];
      for (let y = 0; y < m; y += 1) {
        const j = ja[m0 + 1 + y];
        const gleich = aehnlichkeit(mengen(mengenV, vorher, i), mengen(mengenJ, jetzt, j));
        if (gleich >= AEHNLICH) punkte[x][y] = gleich * 1000 - Math.min(Math.abs(j - (erwartet + i)), 999);
      }
    }
    const tafel = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let x = n - 1; x >= 0; x -= 1) {
      for (let y = m - 1; y >= 0; y -= 1) {
        let best = Math.max(tafel[x + 1][y], tafel[x][y + 1]);
        if (punkte[x][y]) best = Math.max(best, tafel[x + 1][y + 1] + punkte[x][y]);
        tafel[x][y] = best;
      }
    }
    let x = 0;
    let y = 0;
    while (x < n && y < m) {
      if (punkte[x][y] && tafel[x][y] === tafel[x + 1][y + 1] + punkte[x][y]) {
        karte[va[k0 + 1 + x]] = ja[m0 + 1 + y];
        x += 1;
        y += 1;
      } else if (tafel[x + 1][y] >= tafel[x][y + 1]) x += 1;
      else y += 1;
    }
  }
  // Leerzeilen gehören zu der Zeile, an der sie hängen
  for (let i = 1; i < vorher.length; i += 1) {
    if (karte[i] >= 0 || !leer(vorher[i]) || karte[i - 1] < 0) continue;
    const j = karte[i - 1] + 1;
    if (j < jetzt.length && leer(jetzt[j]) && !karte.includes(j)) {
      karte[i] = j;
      genau[i] = vorher[i] === jetzt[j];
    }
  }
  for (let i = vorher.length - 2; i >= 0; i -= 1) {
    if (karte[i] >= 0 || !leer(vorher[i]) || karte[i + 1] <= 0) continue;
    const j = karte[i + 1] - 1;
    if (leer(jetzt[j]) && !karte.includes(j)) {
      karte[i] = j;
      genau[i] = vorher[i] === jetzt[j];
    }
  }
  return { karte, genau };
}

function ohneRand(zeilen) {
  let a = 0;
  let b = zeilen.length;
  while (a < b && leer(zeilen[a])) a += 1;
  while (b > a && leer(zeilen[b - 1])) b -= 1;
  return zeilen.slice(a, b);
}

function einsetzen(teile, ersetzt, trenner) {
  const ergebnis = [];
  let pos = 0;
  for (const [von, bis, neu] of [...ersetzt].sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    if (von < pos) return null;
    ergebnis.push(...teile.slice(pos, von), ...neu);
    pos = bis;
  }
  ergebnis.push(...teile.slice(pos));
  return ergebnis.join(trenner);
}

/** Derselbe Absatz in drei Fassungen: gemeinsamer Ausgangsstand und zwei Bearbeitungen. */
export function woerterVerschmelzen(basis, meine, ihre, schonDa = () => false) {
  if (meine === basis || meine === ihre) return ihre;
  if (ihre === basis) return meine;
  const a = stuecke(basis);
  const b = stuecke(meine);
  const c = stuecke(ihre);
  const zuB = ausrichten(a, b, wortgewicht);
  const karte = ausrichten(a, c, wortgewicht);
  if (!zuB || !karte) return null;
  const ersetzt = [];
  for (const [a0, a1, b0, b1] of abschnitteAus(zuB, a.length, b.length, () => true)) {
    const neu = b.slice(b0, b1);
    const links = a0 ? karte[a0 - 1] : -1;
    const rechts = a1 < a.length ? karte[a1] : c.length;
    const steht = (von, bis) => c.slice(von, bis).join("") === neu.join("");
    if (a0 === a1) { // eingefügt
      if (a0 && links < 0 && rechts < 0) return null;
      let von = rechts;
      let bis = rechts;
      if (links >= 0 || !a0) {
        von = links + 1;
        bis = rechts >= von ? rechts : von;
      }
      const dort = c.slice(von, Math.max(von, bis)).join("");
      // auf beiden Seiten dasselbe (dort vielleicht schon weitergeschrieben)
      if (steht(von, bis) || schonDa(neu.join("")) || weitergeschrieben(neu.join(""), dort)) continue;
      if (weitergeschrieben(dort, neu.join(""))) {
        ersetzt.push([von, bis, neu]);
        continue;
      }
      const stelle = rechts >= von ? bis : von;
      ersetzt.push([stelle, stelle, neu]);
      continue;
    }
    const ziele = karte.slice(a0, a1);
    if (ziele.every((z) => z >= 0) && ziele[ziele.length - 1] - ziele[0] === a1 - a0 - 1) {
      ersetzt.push([ziele[0], ziele[ziele.length - 1] + 1, neu]);
      continue;
    }
    const zwischen = (links >= 0 || !a0) && rechts >= 0;
    if (zwischen && steht(links + 1, rechts)) continue;
    if (!hasText(neu.join(""))) continue; // hier gelöscht, dort geändert: der geänderte Text bleibt
    if (ziele.every((z) => z < 0) && zwischen && !hasText(c.slice(links + 1, rechts).join(""))) {
      ersetzt.push([links + 1, rechts, neu]); // dort gelöscht, hier geändert: der geänderte Text bleibt
      continue;
    }
    return null;
  }
  return einsetzen(c, ersetzt, "");
}

const zaehle = (text, teil) => text.split(teil).length - 1;

function zeilenweise(text, vorher, nachher, hint, vorrang) {
  const v = vorher.split("\n");
  const n = nachher.split("\n");
  const t = text.split("\n");
  const erwartet = hint > 0 ? zaehle(text.slice(0, hint), "\n") : 0;
  const zuordnung = zuordnen(v, t, erwartet);
  const selbst = zuordnen(v, n, 0);
  if (!zuordnung || !selbst || zuordnung.karte.every((j) => j < 0)) return null;
  const { karte, genau } = zuordnung;
  const ersetzt = [];

  /** Dieser neue Text steht schon da (dieselbe Änderung kam zweimal an). */
  const schonDa = (neu) => {
    const kern = neu.replace(/^[ \t\n]+|[ \t\n]+$/g, "");
    return laenge(kern) >= 12 && zaehle(text, kern) > zaehle(vorher, kern);
  };
  const nachbarn = (a0, a1) => {
    let p = a0 - 1;
    let q = a1;
    while (p >= 0 && (karte[p] < 0 || leer(v[p]))) p -= 1;
    while (q < v.length && (karte[q] < 0 || leer(v[q]))) q += 1;
    return [p, q];
  };
  /** Neue Zeilen zwischen die Nachbarn setzen, die es noch gibt – mit den Leerzeilen, die sie dort hatten. */
  const einfuegen = (a0, a1, zeilen) => {
    const [p, q] = nachbarn(a0, a1);
    const kern = ohneRand(zeilen);
    const leere = (k) => new Array(k).fill("");
    if (p >= 0) {
      let vorn = 0;
      while (leer(zeilen[vorn])) vorn += 1;
      const davor = v.slice(p + 1, a0).filter(leer).length;
      ersetzt.push([karte[p] + 1, karte[p] + 1, [...leere(davor + vorn), ...kern]]);
    } else if (q < v.length) {
      let hinten = 0;
      while (leer(zeilen[zeilen.length - 1 - hinten])) hinten += 1;
      const danach = v.slice(a1, q).filter(leer).length;
      ersetzt.push([karte[q], karte[q], [...kern, ...leere(hinten + danach)]]);
    } else return false;
    return true;
  };

  for (const [a0, a1, b0, b1] of abschnitteAus(selbst.karte, v.length, n.length, (i) => selbst.genau[i])) {
    const neu = n.slice(b0, b1);
    const kern = ohneRand(neu);
    if (a0 === a1) { // neue Zeilen
      if (schonDa(neu.join("\n"))) continue;
      // Steht an dieser Stelle derselbe Text, nur weiter (oder weniger weit) geschrieben?
      const von = a0 && karte[a0 - 1] >= 0 ? karte[a0 - 1] + 1 : -1;
      let bis = a0 === v.length ? t.length : -1;
      if (a0 < v.length && karte[a0] >= 0) bis = karte[a0];
      const fremd = [];
      if (von >= 0) for (let j = von; j < bis; j += 1) if (!leer(t[j]) && !karte.includes(j)) fremd.push(j);
      if (kern.length && fremd.length) {
        const dort = t.slice(fremd[0], fremd[fremd.length - 1] + 1).join("\n");
        if (weitergeschrieben(kern.join("\n"), dort)) continue;
        if (weitergeschrieben(dort, kern.join("\n"))) {
          ersetzt.push([fremd[0], fremd[fremd.length - 1] + 1, kern]);
          continue;
        }
      }
      if (a0 && karte[a0 - 1] >= 0) ersetzt.push([karte[a0 - 1] + 1, karte[a0 - 1] + 1, neu]);
      else if (a0 < v.length && karte[a0] >= 0) ersetzt.push([karte[a0], karte[a0], neu]);
      else if (kern.length && !einfuegen(a0, a1, neu)) return null;
      continue;
    }
    const ziele = karte.slice(a0, a1);
    if (genau.slice(a0, a1).every(Boolean) && ziele[ziele.length - 1] - ziele[0] === a1 - a0 - 1) { // dort noch wie vorher
      ersetzt.push([ziele[0], ziele[ziele.length - 1] + 1, neu]);
      continue;
    }
    const gefunden = [];
    for (let i = a0; i < a1; i += 1) if (karte[i] >= 0 && !leer(v[i])) gefunden.push(i);
    if (!kern.length) { // hier gelöscht: nur wegnehmen, was dort noch genau so steht
      const bearbeitet = gefunden.some((i) => !genau[i]);
      for (let i = a0; i < a1; i += 1) if (genau[i] && !(bearbeitet && leer(v[i]))) ersetzt.push([karte[i], karte[i] + 1, []]);
      continue;
    }
    if (gefunden.length) {
      const i0 = gefunden[0];
      const i1 = gefunden[gefunden.length - 1];
      const ihre = t.slice(karte[i0], karte[i1] + 1);
      let zusammen = woerterVerschmelzen(v.slice(i0, i1 + 1).join("\n"), kern.join("\n"), ihre.join("\n"), schonDa);
      if (zusammen === null) {
        if (schonDa(kern.join("\n"))) continue;
        if (!vorrang) return null;
        zusammen = kern.join("\n");
      }
      ersetzt.push([karte[i0], karte[i1] + 1, zusammen.split("\n")]);
      continue;
    }
    if (schonDa(kern.join("\n"))) continue;
    const [p, q] = nachbarn(a0, a1);
    const zwischen = t.slice(p >= 0 ? karte[p] + 1 : 0, q < v.length ? karte[q] : t.length);
    if (!vorrang && (p < 0 || q >= v.length || zwischen.some((z) => !leer(z)))) return null; // dort steht jetzt ganz anderer Text
    einfuegen(a0, a1, neu); // dort gelöscht, hier geändert: der geänderte Text bleibt
  }
  return einsetzen(t, ersetzt, "\n");
}

/**
 * Der Text mit dieser Änderung darin – oder null, wenn sie sich nicht eindeutig einsetzen lässt.
 * vorrang: Haben beide dieselben Wörter verschieden geändert, gilt diese Änderung (der Mensch hat so entschieden).
 */
export function verschmelze(text, vorher, nachher, hint = -1, vorrang = false) {
  const neu = stripNewlines(String(nachher ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n"));
  if (!hasText(vorher)) { // das Feld war leer, inzwischen steht anderswo etwas darin: beides behalten
    return text.includes(pyStrip(neu)) ? text : `${text.replace(/\n+$/, "")}\n\n${neu}`;
  }
  if (!hasText(text)) return null;
  const ergebnis = zeilenweise(text, vorher, neu, hint, vorrang);
  if (ergebnis === null && hasText(neu)) {
    // Steht das Ergebnis schon wörtlich da (doppelt gesendet), ist nichts mehr zu tun
    for (let pos = text.indexOf(neu); pos >= 0; pos = text.indexOf(neu, pos + 1)) {
      const ende = pos + neu.length;
      if ((pos === 0 || text[pos - 1] === "\n") && (ende === text.length || text[ende] === "\n")) return text;
    }
  }
  return ergebnis;
}
