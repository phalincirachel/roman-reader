// Was noch nicht gespeichert (oder hochgeladen) ist, liegt als Kopie im Browser (localStorage) – je Eintrag und
// Fenster unter einem eigenen Schlüssel: „<Name>:<Fenster>:<Eintrag>“.
//
// Bis zum 30.12.2026 lagen alle Kopien zusammen unter einem Schlüssel. Ein zweites Fenster – oder eine Seite,
// die gerade schloss – schrieb ihn als Ganzes und löschte damit die Kopien der anderen.
//
// Die Kopien gehören dem Fenster, das sie angelegt hat, solange es offen ist (das zeigt eine Sperre im Browser,
// navigator.locks). Ist es zu, übernimmt sie das nächste Fenster, das nachsieht: beim Öffnen oder im Betrieb.
// Ohne Browser testbar (kopien.test.mjs).

const SPERRE = "roman.fenster.";
export const FENSTER = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// Die Sperre hält, bis das Fenster schließt, neu lädt oder abstürzt
if (typeof window !== "undefined") {
  window.navigator.locks?.request(SPERRE + FENSTER, () => new Promise(() => {})).catch(() => {});
}

/** Kennungen aller offenen Fenster. Kennt der Browser keine Sperren, gilt jedes andere Fenster als zu. */
async function offeneFenster() {
  try {
    const { held } = await navigator.locks.query();
    return new Set(held.filter((l) => l.name.startsWith(SPERRE)).map((l) => l.name.slice(SPERRE.length)));
  } catch {
    return new Set();
  }
}

export class Kopien {
  /** name: Anfang der Schlüssel; speicher (wie localStorage), fenster und offen nur für Tests. */
  constructor(name, { speicher = null, fenster = FENSTER, offen = offeneFenster } = {}) {
    Object.assign(this, { name, fenster, offen });
    this.ort = speicher;
    this.eigene = new Map(); // Eintrag -> { platz, inhalt }
  }

  get speicher() {
    return this.ort || localStorage; // der Zugriff kann scheitern (gesperrter Speicher)
  }

  /** Einträge, von denen dieses Fenster eine Kopie hält. */
  get eintraege() {
    return [...this.eigene.keys()];
  }

  wert(key) {
    const e = this.eigene.get(key);
    return e ? JSON.parse(e.inhalt).wert : undefined;
  }

  /** false: Der Browser nimmt nichts mehr an. */
  merken(key, wert) {
    return this.schreibe(key, wert, false);
  }

  schreibe(key, wert, zu) {
    const da = this.eigene.get(key);
    const platz = da?.platz ?? `${this.name}:${this.fenster}:${key}`;
    const inhalt = JSON.stringify({ fenster: this.fenster, zu, wert });
    if (da?.inhalt === inhalt) return true;
    try {
      this.speicher.setItem(platz, inhalt);
    } catch {
      return false;
    }
    this.eigene.set(key, { platz, inhalt });
    return true;
  }

  loeschen(key) {
    const e = this.eigene.get(key);
    if (!e) return;
    this.eigene.delete(key);
    try {
      this.speicher.removeItem(e.platz);
    } catch {
      /* nichts zu tun */
    }
  }

  /** Die Seite schließt: Das nächste Fenster darf die Kopien sofort übernehmen. */
  freigeben() {
    for (const key of this.eintraege) this.schreibe(key, this.wert(key), true);
  }

  /** Liegen Kopien da, die nicht von diesem Fenster sind? */
  get fremde() {
    return this.liesFremde().length > 0;
  }

  liesFremde() {
    const anfang = `${this.name}:`;
    const eigene = new Set([...this.eigene.values()].map((e) => e.platz));
    const liste = [];
    try {
      this.alterBestand();
    } catch {
      /* unlesbar: bleibt liegen */
    }
    try {
      const { speicher } = this;
      for (let i = 0; i < speicher.length; i += 1) {
        const platz = speicher.key(i);
        if (!platz.startsWith(anfang) || eigene.has(platz)) continue;
        try {
          const { fenster, zu, wert } = JSON.parse(speicher.getItem(platz));
          liste.push({ platz, key: platz.slice(platz.indexOf(":", anfang.length) + 1), fenster, zu, wert });
        } catch {
          /* unlesbar: bleibt liegen */
        }
      }
    } catch {
      /* ohne Speicher gibt es keine Kopien */
    }
    return liste.sort((a, b) => (a.platz < b.platz ? -1 : 1));
  }

  /** Kopien geschlossener Fenster: [{ platz, key, wert }]. Wer eine davon weiterführt, ruft annehmen auf. */
  async verwaiste() {
    const liste = this.liesFremde();
    if (liste.every((k) => k.zu)) return liste;
    const offen = await this.offen();
    return liste.filter((k) => k.zu || !offen.has(k.fenster));
  }

  annehmen({ platz, key, wert }) {
    this.eigene.set(key, { platz, inhalt: "" });
    if (!this.schreibe(key, wert, false)) this.eigene.set(key, { platz, inhalt: JSON.stringify({ wert }) });
  }

  /** Alles unter einem Schlüssel (so war es bis zum 30.12.2026): auf eigene Schlüssel verteilen. */
  alterBestand() {
    const { speicher } = this;
    const alt = speicher.getItem(this.name);
    if (alt === null) return;
    const daten = JSON.parse(alt);
    const liste = Array.isArray(daten) ? daten.map((e) => [e.id, e]) : Object.entries(daten || {});
    speicher.removeItem(this.name); // zuerst: Der Platz im Speicher ist knapp
    try {
      for (const [key, wert] of liste) speicher.setItem(`${this.name}:alt:${key}`, JSON.stringify({ fenster: null, zu: true, wert }));
    } catch {
      for (const [key] of liste) speicher.removeItem(`${this.name}:alt:${key}`);
      speicher.setItem(this.name, alt);
    }
  }
}
