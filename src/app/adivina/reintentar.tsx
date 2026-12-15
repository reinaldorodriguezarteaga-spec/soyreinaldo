"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export default function Reintentar() {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  return (
    <button type="button" className="btn" disabled={pendiente} onClick={() => iniciar(() => router.refresh())}>
      {pendiente ? "Cargando…" : "Reintentar"}
    </button>
  );
}
