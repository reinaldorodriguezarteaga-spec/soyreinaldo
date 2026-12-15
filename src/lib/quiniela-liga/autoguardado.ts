type Campos = { home: string; away: string };

export function necesitaGuardar(actual: Campos, enviado: Campos) {
  return actual.home !== "" && actual.away !== "" &&
    (actual.home !== enviado.home || actual.away !== enviado.away);
}

export function trasGuardar(
  actual: Campos,
  enviado: Campos,
  resultado: "ok" | "locked" | "error",
) {
  if (resultado === "locked") return "locked";
  if (necesitaGuardar(actual, enviado)) return "repetir";
  if (resultado === "error") return "error";
  return actual.home && actual.away ? "saved" : "idle";
}
