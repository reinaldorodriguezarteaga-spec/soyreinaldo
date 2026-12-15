"use client";

import Image from "next/image";
import { useState } from "react";
import { fotoJugador } from "@/lib/juegos/caras";

type Props = {
  id: number | null;
  nombre: string;
  size: number;
  loading?: "lazy" | "eager";
};

/** Decorativa, siempre junto al nombre del jugador. */
export default function FotoJugador({ id, nombre, size, loading = "lazy" }: Props) {
  const [fallida, setFallida] = useState<string | null>(null);
  const src = id ? fotoJugador(id) : null;
  const clase = "shrink-0 rounded-full bg-surface-2";
  const medidas = { width: size, height: size };
  if (src && src !== fallida) {
    return (
      <Image key={src} src={src} alt="" width={size} height={size} unoptimized
        loading={loading} onError={() => setFallida(src)}
        className={`${clase} object-cover`} style={medidas} />
    );
  }
  const partes = nombre.trim().split(/\s+/);
  const iniciales = partes[0].charAt(0) + (partes.length > 1 ? partes.at(-1)!.charAt(0) : "");
  return (
    <span aria-hidden className={`${clase} inline-grid place-items-center font-semibold text-text-dim`}
      style={{ ...medidas, fontSize: size * 0.36 }}>
      {iniciales.toUpperCase()}
    </span>
  );
}
