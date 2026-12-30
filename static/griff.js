// Ränder zum Ziehen: Größe von Fenstern, Spalten und Zeilen mit Maus, Finger oder Pfeiltasten ändern.

/**
 * Verfolgt ein Ziehen ab `event` (pointerdown) bis zum Loslassen.
 *   bewegt(dx, dy, event) höchstens einmal je Bild; ende(ok): ok = losgelassen, sonst abgebrochen (Esc)
 */
export function ziehen(event, { bewegt, ende = () => {}, zeiger = "" }) {
  const { clientX: x0, clientY: y0, pointerId } = event;
  const ziel = event.currentTarget instanceof Element && event.target instanceof Element ? event.target : document.body;
  let letztes = null;
  let takt = 0;
  const los = () => {
    takt = 0;
    if (letztes) bewegt(letztes.clientX - x0, letztes.clientY - y0, letztes);
  };
  const move = (e) => {
    if (e.pointerId !== pointerId) return;
    e.preventDefault();
    letztes = e;
    takt ||= requestAnimationFrame(los);
  };
  const schluss = (ok) => {
    if (takt) {
      cancelAnimationFrame(takt);
      if (ok) los();
    }
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", auf);
    window.removeEventListener("pointercancel", ab);
    window.removeEventListener("keydown", taste, true);
    document.documentElement.style.cursor = "";
    document.body.classList.remove("zieht-rand");
    ende(ok);
  };
  const auf = (e) => { if (e.pointerId === pointerId) schluss(true); };
  const ab = (e) => { if (e.pointerId === pointerId) schluss(false); };
  const taste = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    schluss(false);
  };
  event.preventDefault();
  try {
    ziel.setPointerCapture?.(pointerId);
  } catch {
    /* ohne Festhalten geht es auch */
  }
  document.documentElement.style.cursor = zeiger;
  document.body.classList.add("zieht-rand");
  window.addEventListener("pointermove", move, { passive: false });
  window.addEventListener("pointerup", auf);
  window.addEventListener("pointercancel", ab);
  window.addEventListener("keydown", taste, true);
}

/**
 * Ein Rand an einem Element: el bekommt einen Griff an `seite` ("links", "rechts", "oben").
 *   an: Element, das den Griff trägt (sonst el selbst – geht nicht, wenn el rollt)
 *   wert(): jetzige Größe in Pixeln; setze(px | null): neue Größe, null = wieder von selbst; merke(): am Ende
 */
export function rand(el, { seite, name, min, max, wert, setze, merke = () => {}, an = el }) {
  const griff = document.createElement("div");
  griff.className = `griff ${seite}`;
  griff.tabIndex = 0;
  griff.setAttribute("role", "separator");
  griff.setAttribute("aria-label", name);
  griff.setAttribute("aria-orientation", seite === "oben" ? "horizontal" : "vertical");
  an.append(griff);
  const grenzen = (px) => Math.min(typeof max === "function" ? max() : max, Math.max(min, px));
  const richtung = seite === "rechts" ? 1 : -1;
  const nutzen = (px) => {
    setze(px);
    griff.setAttribute("aria-valuenow", String(Math.round(wert())));
  };
  griff.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    const anfang = wert();
    ziehen(event, {
      zeiger: seite === "oben" ? "ns-resize" : "ew-resize",
      bewegt: (dx, dy) => nutzen(grenzen(anfang + richtung * (seite === "oben" ? dy : dx))),
      ende: (ok) => {
        if (!ok) nutzen(anfang);
        merke();
      },
    });
  });
  griff.addEventListener("dblclick", () => { nutzen(null); merke(); });
  griff.addEventListener("keydown", (event) => {
    const plus = seite === "oben" ? { ArrowUp: 1, ArrowDown: -1 }[event.key] : { ArrowRight: richtung, ArrowLeft: -richtung }[event.key];
    if (plus) nutzen(grenzen(wert() + plus * 24));
    else if (event.key === "Enter") nutzen(null);
    else return;
    event.preventDefault();
    event.stopPropagation();
    merke();
  });
  return griff;
}
