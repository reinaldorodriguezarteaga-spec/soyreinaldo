#!/usr/bin/env node
/**
 * Carga en Supabase (tm_jugadores, tm_traspasos; migración 132) los CSV que
 * deja scripts/transfermarkt/exportar.py. Vacía las tablas y las rellena en
 * una transacción: se puede repetir sin duplicar.
 *
 *   node scripts/transfermarkt/cargar.mjs <carpeta-con-los-csv>
 *
 * Lee DATABASE_URL de .env.local, como scripts/db.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const carpeta = process.argv[2];
if (!carpeta) {
  console.error("Uso: node scripts/transfermarkt/cargar.mjs <carpeta-con-los-csv>");
  process.exit(1);
}
const env = fs.readFileSync(path.resolve(".env.local"), "utf8");
const url = env.match(/^DATABASE_URL=(.+)$/m)?.[1].trim();
if (!url) {
  console.error("✘ DATABASE_URL no está en .env.local");
  process.exit(1);
}

/** CSV con los campos entre comillas (force_quote de duckdb); vacío sin comillas = null. */
function leerCsv(archivo) {
  const filas = [];
  const texto = fs.readFileSync(path.join(carpeta, archivo), "utf8");
  let campo = "";
  let fila = [];
  let dentro = false;
  let entrecomillado = false;
  const cerrarCampo = () => {
    fila.push(entrecomillado || campo ? campo : null);
    campo = "";
    entrecomillado = false;
  };
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (dentro) {
      if (ch === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (ch === '"') dentro = false;
      else campo += ch;
    } else if (ch === '"') {
      dentro = true;
      entrecomillado = true;
    } else if (ch === ",") cerrarCampo();
    else if (ch === "\n") {
      cerrarCampo();
      filas.push(fila);
      fila = [];
    } else if (ch !== "\r") campo += ch;
  }
  if (campo || fila.length) {
    cerrarCampo();
    filas.push(fila);
  }
  const [cab, ...resto] = filas;
  return { cab, filas: resto.filter((f) => f.length === cab.length) };
}

async function insertar(db, tabla, { cab, filas }) {
  const LOTE = 1000;
  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    const valores = [];
    const marcas = lote.map((f, j) => {
      valores.push(...f);
      return `(${f.map((_, k) => `$${j * f.length + k + 1}`).join(",")})`;
    });
    await db.query(`insert into public.${tabla} (${cab.join(",")}) values ${marcas.join(",")}`, valores);
  }
  console.log(`✔ ${tabla}: ${filas.length}`);
}

const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  await db.query("begin");
  await db.query("delete from public.tm_traspasos");
  await db.query("delete from public.tm_jugadores");
  await insertar(db, "tm_jugadores", leerCsv("jugadores.csv"));
  await insertar(db, "tm_traspasos", leerCsv("traspasos.csv"));
  await db.query("commit");
} catch (e) {
  await db.query("rollback");
  console.error("✘", e.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
