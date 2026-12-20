-- Precios de traspasos de Transfermarkt (20-dic-2026).
--
-- API-Football solo da el importe en ~4 % de los traspasos ("N/A" o
-- "Transfer" en el resto). Transfermarkt sí lo tiene. La fuente es el conjunto
-- abierto github.com/dcaribou/transfermarkt-datasets, CONGELADO a julio de 2026
-- (su recolector dejó de funcionar): por eso solo se guardan los precios, que
-- no caducan. Ni valor de mercado ni contrato: cambian y aquí no se renovarían.
--
-- Se carga con scripts/transfermarkt/ (exportar.py + cargar.mjs). Solo
-- traspasos con importe > 0 y los jugadores que los tienen.
-- No comparte id con API-Football: se casa por fecha de nacimiento + nombre
-- (src/lib/sports/transfermarkt.ts).

create table public.tm_jugadores (
  id integer primary key,
  nombre text not null,
  nacimiento date not null
);
create index tm_jugadores_nacimiento on public.tm_jugadores (nacimiento);

create table public.tm_traspasos (
  jugador_id integer not null references public.tm_jugadores (id) on delete cascade,
  fecha date not null,
  de text,
  a text,
  importe bigint not null check (importe > 0)
);
create index tm_traspasos_jugador on public.tm_traspasos (jugador_id);

-- Solo servidor (service role), como apif_archivo: RLS sin políticas.
alter table public.tm_jugadores enable row level security;
alter table public.tm_traspasos enable row level security;
