"use client";

import { useReportWebVitals } from "next/web-vitals";
import { eventoVital, medir } from "@/lib/metricas";

// Una muestra por carga de documento, también al restaurarlo desde la caché atrás/adelante.
let muestra: number | undefined;
const enviados = new Set<string>();
if (typeof window !== "undefined") {
  window.addEventListener("pageshow", e => {
    if (e.persisted) {
      muestra = undefined;
      enviados.clear();
    }
  });
}

const reportar: Parameters<typeof useReportWebVitals>[0] = ({ name, value }) => {
  muestra ??= Math.random();
  const evento = eventoVital(name, value, muestra, enviados);
  if (!evento) return;
  enviados.add(name);
  medir(evento);
};

export function VelocidadReal() {
  useReportWebVitals(reportar);
  return null;
}
