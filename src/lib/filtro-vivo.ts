"use client";

import { useSyncExternalStore } from "react";

/**
 * Filtro «En vivo» de la portada (18-dic, pedido del dueño con FotMob de
 * modelo): al tocar la pastilla EN VIVO estando en la portada, la lista se
 * queda solo con los partidos en juego al instante, sin cargar otra página.
 * Lo comparten la pastilla (Header) y los marcadores (HomeScoreboardTabs).
 */
let soloVivo = false;
const oyentes = new Set<() => void>();

function avisar() {
  for (const o of oyentes) o();
}

export function ponerSoloVivo(valor: boolean) {
  if (soloVivo === valor) return;
  soloVivo = valor;
  avisar();
}

export function alternarSoloVivo() {
  ponerSoloVivo(!soloVivo);
}

export function useSoloVivo(): boolean {
  return useSyncExternalStore(
    o => { oyentes.add(o); return () => oyentes.delete(o); },
    () => soloVivo,
    () => false,
  );
}
