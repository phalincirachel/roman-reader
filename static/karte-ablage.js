// Speichern der Karte: zeilenweise über den gewöhnlichen Weg für Material (quelle.materialAendern).
//
// Jeder geänderte Satz ist eine eigene kleine Änderung. Getipptes geht nicht verloren:
// - Was noch nicht gespeichert ist, liegt sofort als Rettungskopie im Browser und kommt beim nächsten Öffnen wieder.
// - Scheitert das Speichern, wird es von selbst wiederholt; vorher wird der Stand neu gelesen (vielleicht kam
//   die Änderung doch an).
// - Wurde derselbe Satz anderswo geändert, werden beide Fassungen Feld für Feld zusammengeführt.
// Ohne Browser testbar (karte.test.mjs).

import { KARTE_DATEI, lesen, mischen, naechsteAenderung, zeile } from "./karte-daten.js";

const gleich = (a, b) => (a ? zeile(a) : "") === (b ? zeile(b) : "");

export class KarteAblage {
  /**
   * quelle: Funktion, die die Quelle liefert; kopien: Rettungskopien (kopien.js); uid: neue Kennung je Speichervorgang;
   * geaendert(): der sichtbare Stand hat sich von außen geändert; zustand(): Speicherzustand hat sich geändert;
   * antwort(result): Antwort der Quelle (für die Anzeige des Standes auf GitHub).
   */
  constructor({ quelle, kopien, uid, geaendert = () => {}, zustand = () => {}, antwort = () => {}, pause = 1500 }) {
    Object.assign(this, { quelle, kopien, uid, geaendert, zustand, antwort, pause });
    this.text = null;
    this.server = new Map(); // Schlüssel -> Satz, wie er gespeichert ist
    this.offen = new Map(); // Schlüssel -> { neu, basis }: noch nicht gespeichert
    this.saetze = new Map(); // Schlüssel -> Satz, wie er angezeigt wird
    this.unterwegs = new Set(); // Schlüssel, die gerade gesendet werden
    this.lauf = null;
    this.versuche = 0;
    this.fehler = "";
    this.timer = null;
  }

  get geladen() {
    return this.text !== null;
  }

  async laden() {
    const text = await this.quelle().materialText(KARTE_DATEI);
    await this.verwaiste();
    this.uebernimm(text);
    if (this.offen.size) this.planen(0);
  }

  /** Was ein geschlossenes Fenster nicht mehr speichern konnte, wird hier gespeichert. true = es war etwas da. */
  async verwaiste() {
    if (!this.kopien.fremde) return false;
    let neu = false;
    for (const kopie of await this.kopien.verwaiste()) {
      if (this.offen.has(kopie.key)) continue; // erst das Eigene
      this.kopien.annehmen(kopie);
      this.offen.set(kopie.key, { neu: kopie.wert.neu ?? null, basis: kopie.wert.basis ?? null });
      neu = true;
    }
    return neu;
  }

  /** Neuer Stand der Datei: Offenes darauf anwenden. true = es ist etwas anders als vorher. */
  uebernimm(text) {
    const vorher = this.saetze;
    const stand = lesen(text);
    this.text = text;
    this.kopf = stand.kopf?.satz || null;
    this.server = new Map([...stand.saetze].map(([key, e]) => [key, e.satz]));
    for (const [key, o] of [...this.offen]) {
      const da = this.server.get(key) ?? null;
      if (!gleich(da, o.basis)) {
        o.neu = mischen(o.basis, da, o.neu);
        o.basis = da;
      }
      if (gleich(da, o.neu)) this.offen.delete(key);
    }
    this.merken();
    this.zusammensetzen();
    if (vorher.size !== this.saetze.size) return true;
    for (const [key, satz] of this.saetze) if (!gleich(satz, vorher.get(key))) return true;
    return false;
  }

  zusammensetzen() {
    const neu = new Map(this.server);
    for (const [key, o] of this.offen) {
      if (o.neu) neu.set(key, o.neu);
      else neu.delete(key);
    }
    this.saetze = neu;
  }

  merken() {
    for (const [key, o] of this.offen) this.kopien.merken(key, { neu: o.neu, basis: o.basis });
    for (const key of this.kopien.eintraege) if (!this.offen.has(key)) this.kopien.loeschen(key);
  }

  /** Änderungen übernehmen: [[Schlüssel, Satz oder null]] */
  setze(liste, { sofort = false } = {}) {
    for (const [key, satz] of liste) {
      const o = this.offen.get(key) || { basis: this.server.get(key) ?? null };
      o.neu = satz;
      if (gleich(satz, this.server.get(key) ?? null) && !this.unterwegs.has(key)) this.offen.delete(key);
      else this.offen.set(key, o);
      if (satz) this.saetze.set(key, satz);
      else this.saetze.delete(key);
    }
    this.merken();
    if (!this.versuche) this.planen(sofort ? 0 : this.pause);
    this.zustand();
  }

  planen(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.speichern(), ms);
  }

  /** Alles Offene speichern. Läuft schon ein Speichern, nimmt es das Neue mit. */
  speichern() {
    clearTimeout(this.timer);
    this.lauf ??= this.speichernLauf().finally(() => {
      this.lauf = null;
      this.unterwegs.clear();
      this.zustand();
    });
    this.zustand();
    return this.lauf;
  }

  async speichernLauf() {
    let anders = false;
    let konflikte = 0;
    try {
      if (this.versuche) anders = this.uebernimm(await this.quelle().materialText(KARTE_DATEI));
      while (this.offen.size) {
        const a = naechsteAenderung(this.text, new Map([...this.offen].map(([key, o]) => [key, o.neu])));
        if (!a) { // die Datei zeigt schon alles
          this.offen.clear();
          this.merken();
          break;
        }
        const gesendet = new Map(a.schluessel.map((key) => [key, this.offen.get(key).neu]));
        this.unterwegs = new Set(a.schluessel);
        const { start, vorher, nachher } = a;
        const result = await this.quelle().materialAendern({ datei: KARTE_DATEI, sitzung: this.uid(), start, vorher, nachher });
        this.unterwegs.clear();
        if (result.status === "konflikt" && typeof result.text === "string" && konflikte < 5) {
          konflikte += 1;
          anders = this.uebernimm(result.text) || anders;
          continue;
        }
        if (result.status === "konflikt" || result.status === "fehler" || typeof result.text !== "string") {
          throw new Error(result.meldung || "Die Karte ließ sich nicht speichern.");
        }
        for (const [key, satz] of gesendet) {
          const o = this.offen.get(key);
          if (o) o.basis = satz;
        }
        anders = this.uebernimm(result.text) || anders;
        this.versuche = 0;
        this.fehler = "";
        this.antwort(result);
      }
      this.versuche = 0;
      this.fehler = "";
    } catch (err) {
      this.versuche += 1;
      this.fehler = err.message;
      this.planen(Math.min(30000, 1500 * 2 ** Math.min(this.versuche - 1, 5)));
    }
    if (anders) this.geaendert();
  }

  /** Nachsehen, ob die Datei anderswo geändert wurde. */
  async auffrischen() {
    if (!this.geladen || this.lauf) return;
    if (this.versuche) {
      this.speichern();
      return;
    }
    let text;
    try {
      text = await this.quelle().materialText(KARTE_DATEI);
    } catch {
      return;
    }
    const verwaist = await this.verwaiste();
    if (verwaist) this.planen(0);
    if (!verwaist && (this.lauf || typeof text !== "string" || text === this.text)) return;
    if (this.uebernimm(this.lauf || typeof text !== "string" ? this.text : text)) this.geaendert();
    this.zustand();
  }

  /** Die Seite wird geschlossen: Offenes noch mitgeben. Was gerade gesendet wird, sichert die Rettungskopie. */
  verlassen() {
    if (!this.geladen) return;
    const rest = new Map([...this.offen].filter(([key]) => !this.unterwegs.has(key)).map(([key, o]) => [key, o.neu]));
    let text = this.text;
    for (let i = 0; i < 40 && rest.size; i += 1) {
      const a = naechsteAenderung(text, rest);
      if (!a) break;
      const { start, vorher, nachher } = a;
      this.quelle().materialVerlassen({ datei: KARTE_DATEI, sitzung: this.uid(), start, vorher, nachher });
      const ende = nachher ? start + vorher.length : Math.min(text.length, start + vorher.length + 1);
      text = text.slice(0, start) + nachher + text.slice(ende);
      for (const key of a.schluessel) rest.delete(key);
    }
    this.kopien.freigeben();
  }

  /** „fehlt“: ließ sich nicht speichern; „offen“: wird gleich gespeichert; „ruhe“: alles gespeichert. */
  get stand() {
    if (this.versuche) return "fehlt";
    return this.offen.size || this.lauf ? "offen" : "ruhe";
  }
}
