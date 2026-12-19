"use client";

import { useCallback, useEffect, useRef, type PointerEvent as PE } from "react";

/** Alto de la hoja estirada, en fracción de la ventana. */
const ALTO_MAX = 0.94;
/** Lo que hay que mover el dedo antes de que cuente como arrastre. */
const UMBRAL = 6;
const DURACION = 260;

type Arrastre = { y0: number; h0: number; d: number; y: number; t: number; vy: number };

/**
 * Hoja que se arrastra con el dedo (19-dic, pedido del dueño con FotMob de
 * modelo): hacia arriba se estira casi a pantalla completa, hacia abajo
 * vuelve a su tamaño y, si se baja del todo o se lanza, se cierra.
 *
 * Se agarra por el asa y la cabecera (`tirador`) o por el cuerpo cuando
 * este está arriba del todo (`cuerpo`), como en las apps nativas. Todo se
 * mueve tocando el estilo directamente: re-renderizar en cada píxel iría
 * a tirones en móviles flojos.
 */
export function useArrastrarHoja(onCerrar: () => void) {
  const hojaRef = useRef<HTMLDivElement>(null);
  const fondoRef = useRef<HTMLDivElement>(null);
  const cuerpoRef = useRef<HTMLDivElement>(null);
  const alta = useRef(false);
  const arr = useRef<Arrastre | null>(null);
  const cerrando = useRef(false);
  const pendiente = useRef<{ y: number; id: number } | null>(null);
  const finArrastre = useRef(0);
  const alCerrar = useRef(onCerrar);
  useEffect(() => { alCerrar.current = onCerrar; }, [onCerrar]);

  const altoMax = () => Math.round(window.innerHeight * ALTO_MAX);

  const fondo = (opacidad: number) => {
    if (fondoRef.current) fondoRef.current.style.backgroundColor = `rgb(0 0 0 / ${(0.5 * opacidad).toFixed(3)})`;
  };

  const cerrar = useCallback(() => {
    const el = hojaRef.current;
    if (cerrando.current) return;
    cerrando.current = true;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { alCerrar.current(); return; }
    el.style.transition = `transform ${DURACION - 60}ms cubic-bezier(0.4, 0, 1, 1)`;
    el.style.transform = "translateY(105%)";
    fondo(0);
    window.setTimeout(() => alCerrar.current(), DURACION - 60);
  }, []);

  const empezar = (y: number) => {
    const el = hojaRef.current;
    if (!el || cerrando.current) return;
    const h0 = el.offsetHeight;
    el.style.transition = "none";
    el.style.height = `${h0}px`;
    el.style.maxHeight = "none";
    if (fondoRef.current) fondoRef.current.style.transition = "none";
    arr.current = { y0: y, h0, d: 0, y, t: performance.now(), vy: 0 };
  };

  const mover = (y: number) => {
    const a = arr.current;
    const el = hojaRef.current;
    if (!a || !el) return;
    const ahora = performance.now();
    const dt = Math.max(1, ahora - a.t);
    a.vy = 0.7 * ((y - a.y) / dt) + 0.3 * a.vy;
    a.y = y;
    a.t = ahora;
    a.d = y - a.y0;
    if (a.d >= 0) {
      el.style.height = `${a.h0}px`;
      el.style.transform = `translateY(${a.d}px)`;
      fondo(1 - Math.min(1, a.d / a.h0));
    } else {
      // Hacia arriba crece; pasado el tope, con resistencia de goma.
      const max = altoMax();
      let h = a.h0 - a.d;
      if (h > max) h = max + (h - max) * 0.2;
      el.style.transform = "";
      el.style.height = `${Math.min(h, window.innerHeight - 4)}px`;
      fondo(1);
    }
  };

  /** Anima el alto hasta `hasta` px; con `null`, vuelve a su alto natural. */
  const llevarA = (el: HTMLDivElement, hasta: number | null) => {
    const desde = el.offsetHeight;
    let destino = hasta;
    if (destino === null) {
      el.style.height = "";
      el.style.maxHeight = "";
      destino = el.offsetHeight;
      el.style.height = `${desde}px`;
      el.style.maxHeight = "none";
      void el.offsetHeight; // fija el punto de partida antes de animar
    }
    el.style.transition = "";
    el.style.transform = "";
    el.style.height = `${destino}px`;
    if (fondoRef.current) fondoRef.current.style.transition = "";
    fondo(1);
    if (hasta === null) {
      window.setTimeout(() => {
        if (!alta.current && !arr.current) { el.style.height = ""; el.style.maxHeight = ""; }
      }, DURACION + 40);
    }
  };

  const soltar = () => {
    const a = arr.current;
    const el = hojaRef.current;
    arr.current = null;
    if (!a || !el) return;
    finArrastre.current = performance.now();
    if (a.d > 0) {
      if (a.vy > 0.5 || a.d > a.h0 * 0.35) return cerrar();
      if (alta.current && a.d > 50) {
        alta.current = false;
        return llevarA(el, null);
      }
    } else if (a.d < 0 && !alta.current && (a.d < -40 || a.vy < -0.4)) {
      alta.current = true;
      return llevarA(el, altoMax());
    }
    llevarA(el, alta.current ? altoMax() : null);
  };

  // Asa y cabecera: se arrastran con cualquier puntero (dedo o ratón). La
  // captura llega solo al pasar el umbral, para no robar el toque a los
  // botones de la cabecera.
  const tirador = {
    onPointerDown: (e: PE<HTMLDivElement>) => {
      if (e.button !== 0) return;
      pendiente.current = { y: e.clientY, id: e.pointerId };
    },
    onPointerMove: (e: PE<HTMLDivElement>) => {
      const p = pendiente.current;
      if (p && p.id === e.pointerId && Math.abs(e.clientY - p.y) > UMBRAL) {
        pendiente.current = null;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* puntero ya suelto */ }
        empezar(p.y);
      }
      if (arr.current) mover(e.clientY);
    },
    onPointerUp: () => { pendiente.current = null; soltar(); },
    onPointerCancel: () => { pendiente.current = null; soltar(); },
  };

  // Cuerpo: con el dedo, la hoja se lleva el gesto solo si el contenido está
  // arriba del todo y se baja, o si aún no está estirada y se sube. Si no,
  // el contenido se desplaza como siempre.
  useEffect(() => {
    const c = cuerpoRef.current;
    if (!c) return;
    let inicio: number | null = null;
    let inicioX = 0;
    let decidido = false;
    const ini = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      inicio = e.touches[0].clientY;
      inicioX = e.touches[0].clientX;
      decidido = false;
    };
    const mov = (e: TouchEvent) => {
      if (inicio === null) return;
      const y = e.touches[0].clientY;
      if (!decidido) {
        const d = y - inicio;
        const dx = e.touches[0].clientX - inicioX;
        if (Math.abs(d) < UMBRAL && Math.abs(dx) < UMBRAL) return;
        decidido = true;
        // De lado es la fila de favoritos: no es cosa de la hoja.
        if (Math.abs(dx) > Math.abs(d)) return;
        if ((d > 0 && c.scrollTop <= 0) || (d < 0 && !alta.current)) empezar(inicio);
      }
      if (arr.current) {
        e.preventDefault();
        mover(y);
      }
    };
    const fin = () => {
      inicio = null;
      if (arr.current) soltar();
    };
    c.addEventListener("touchstart", ini, { passive: true });
    c.addEventListener("touchmove", mov, { passive: false });
    c.addEventListener("touchend", fin);
    c.addEventListener("touchcancel", fin);
    return () => {
      c.removeEventListener("touchstart", ini);
      c.removeEventListener("touchmove", mov);
      c.removeEventListener("touchend", fin);
      c.removeEventListener("touchcancel", fin);
    };
    // Los manejadores leen refs: basta con engancharlos una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Al soltar fuera de la hoja, el navegador manda un «clic» al fondo: no
  // es un toque para cerrar.
  const tocarFondo = () => {
    if (performance.now() - finArrastre.current > 350) cerrar();
  };

  return { hojaRef, fondoRef, cuerpoRef, tirador, cerrar, tocarFondo };
}
