import { describe, expect, it } from "vitest";
import { importarMarkdown } from "../importar-md";

describe("importarMarkdown", () => {
  it("saca título, entradilla y cuerpo de un markdown normal", () => {
    const md = `# El Barça no necesita un nueve

Necesita un **plan**, y lo tiene
en la cantera.

## La presión

Texto del cuerpo.`;
    const r = importarMarkdown(md);
    expect(r.titulo).toBe("El Barça no necesita un nueve");
    expect(r.entradilla).toBe("Necesita un plan, y lo tiene en la cantera.");
    expect(r.cuerpo).toBe("## La presión\n\nTexto del cuerpo.");
  });

  it("lee la cabecera entre --- y no toca el cuerpo", () => {
    const md = `---
titulo: "Flick y la defensa adelantada"
entradilla: Diez fueras de juego por partido.
portada: https://example.com/a.jpg
---

Primer párrafo del cuerpo.

Segundo.`;
    const r = importarMarkdown(md);
    expect(r.titulo).toBe("Flick y la defensa adelantada");
    expect(r.entradilla).toBe("Diez fueras de juego por partido.");
    expect(r.portada).toBe("https://example.com/a.jpg");
    expect(r.cuerpo).toBe("Primer párrafo del cuerpo.\n\nSegundo.");
  });

  it("acepta la entradilla como cita y quita sus marcas", () => {
    const r = importarMarkdown("# Título\n\n> *Una frase.*\n\nCuerpo.");
    expect(r.entradilla).toBe("Una frase.");
    expect(r.cuerpo).toBe("Cuerpo.");
  });

  it("si tras el título viene un subtítulo, no hay entradilla", () => {
    const r = importarMarkdown("# Título\n\n## Parte 1\n\nTexto.");
    expect(r.entradilla).toBe("");
    expect(r.cuerpo).toBe("## Parte 1\n\nTexto.");
  });

  it("sin «#» usa el nombre del archivo como título", () => {
    const r = importarMarkdown("Una entradilla.\n\nEl cuerpo.", "lamine-vs-nico.md");
    expect(r.titulo).toBe("lamine vs nico");
    expect(r.entradilla).toBe("Una entradilla.");
    expect(r.cuerpo).toBe("El cuerpo.");
  });

  it("toma la miniatura del primer vídeo de YouTube como portada", () => {
    const r = importarMarkdown("# T\n\nE.\n\nhttps://www.youtube.com/watch?v=abcdefghijk");
    expect(r.portada).toBe("https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg");
  });

  it("aguanta saltos de línea de Windows y BOM", () => {
    const r = importarMarkdown("﻿# Título\r\n\r\nEntrada.\r\n\r\nCuerpo.");
    expect(r).toMatchObject({ titulo: "Título", entradilla: "Entrada.", cuerpo: "Cuerpo." });
  });

  it("lee el formato con etiquetas TÍTULO / ENTRADILLA / CUERPO", () => {
    const md = `TÍTULO
El Barça no necesita un nueve

ENTRADILLA
Necesita un plan,
y lo tiene en la cantera.

CUERPO
## La presión

Título: esto ya es cuerpo y no se toca.`;
    const r = importarMarkdown(md);
    expect(r.titulo).toBe("El Barça no necesita un nueve");
    expect(r.entradilla).toBe("Necesita un plan, y lo tiene en la cantera.");
    expect(r.cuerpo).toBe("## La presión\n\nTítulo: esto ya es cuerpo y no se toca.");
  });

  it("acepta etiquetas con dos puntos, negrita y el texto en la misma línea", () => {
    const md = "**Título:** Flick y la línea\n\nEntrada: Diez fueras de juego.\n\n# Cuerpo\n\nTexto.";
    const r = importarMarkdown(md);
    expect(r).toMatchObject({ titulo: "Flick y la línea", entradilla: "Diez fueras de juego.", cuerpo: "Texto." });
  });

  it("una frase que empieza por «Título» no activa las etiquetas", () => {
    const r = importarMarkdown("# Real\n\nTítulo de liga en juego.\n\nCuerpo.");
    expect(r).toMatchObject({ titulo: "Real", entradilla: "Título de liga en juego.", cuerpo: "Cuerpo." });
  });
});
