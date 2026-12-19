// Eine lokale Sicherung des GitHub-Schlüssels. Die Datei enthält weder den Roman
// noch die Adresse des Repositorys. Alle Parameter außer Salz und IV sind durch
// die Version festgelegt und können nicht von der gewählten Datei bestimmt werden.
const encoder = new TextEncoder();
const kennung = encoder.encode("Roman-1\n");
const MAX_BYTES = 4096;

async function dateiSchluessel(passwort, salt, verwendung) {
  const basis = await crypto.subtle.importKey("raw", encoder.encode(passwort.normalize("NFC")),
    "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    basis, { name: "AES-GCM", length: 256 }, false, [verwendung]);
}

export async function verschluesseln(token, passwort) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await dateiSchluessel(passwort, salt, "encrypt");
  const inhalt = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(token));
  return new Blob([kennung, salt, iv, inhalt], { type: "application/octet-stream" });
}

export async function entschluesseln(datei, passwort) {
  // 8 Byte Kennung, 16 Byte Salz, 12 Byte IV, verschlüsselter Text mit 16 Byte Prüftag.
  if (datei.size <= 52 || datei.size > MAX_BYTES) throw new Error("Keine Zugangsdatei");
  const bytes = new Uint8Array(await datei.arrayBuffer());
  if (!kennung.every((b, i) => bytes[i] === b)) throw new Error("Unbekannte Zugangsdatei");
  const key = await dateiSchluessel(passwort, bytes.subarray(8, 24), "decrypt");
  const text = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(24, 36) }, key, bytes.subarray(36));
  return new TextDecoder().decode(text);
}
