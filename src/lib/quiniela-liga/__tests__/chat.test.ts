import { describe, expect, it } from "vitest";
import { filtrarTexto, mencionaATodos } from "../chat";

describe("chat de la quiniela", () => {
  it("limpia, tapa insultos graves y quita enlaces de fuera", () => {
    expect(filtrarTexto("   ")).toBeNull();
    expect(filtrarTexto("  ¡Vaya golazo!  ")).toBe("¡Vaya golazo!");
    expect(filtrarTexto("eres un subnormal")).toBe("eres un s********");
    expect(filtrarTexto("mira https://estafa.xyz/premio")).toBe("mira [enlace quitado]");
    expect(filtrarTexto("mi quiniela https://www.soyreinaldo.com/adivina")).toContain("soyreinaldo.com");
    // Las palabrotas de fútbol de siempre se dejan.
    expect(filtrarTexto("qué penalti más tonto, joder")).toBe("qué penalti más tonto, joder");
  });

  it("detecta @todos como palabra suelta", () => {
    expect(mencionaATodos("@todos a votar")).toBe(true);
    expect(mencionaATodos("ojo @Todos, que empieza")).toBe(true);
    expect(mencionaATodos("vamos (@todos)")).toBe(true);
    expect(mencionaATodos("@todosfuera")).toBe(false);
    expect(mencionaATodos("correo@todos.com")).toBe(false);
    expect(mencionaATodos("todos a votar")).toBe(false);
  });
});
