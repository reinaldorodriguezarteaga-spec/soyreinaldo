"""Exporta de la base de Transfermarkt los traspasos con precio (y sus jugadores) a CSV.

Uso (duckdb de Python, en un entorno aparte):
  python3 -m venv <entorno> && <entorno>/bin/pip install duckdb
  <entorno>/bin/python -I scripts/transfermarkt/exportar.py \
      ~/dev/datos/transfermarkt/transfermarkt-datasets.duckdb <carpeta-salida>

Deja jugadores.csv y traspasos.csv en <carpeta-salida>; luego scripts/transfermarkt/cargar.mjs.
La base sale de github.com/dcaribou/transfermarkt-datasets (congelada a julio de 2026).
"""
import sys
from pathlib import Path

import duckdb

base, salida = sys.argv[1], Path(sys.argv[2])
salida.mkdir(parents=True, exist_ok=True)
c = duckdb.connect(base, read_only=True)

c.execute("""
  create temp table t as
  select player_id, transfer_date, from_club_name, to_club_name, cast(transfer_fee as bigint) importe
  from transfers
  where transfer_fee > 0 and transfer_date is not null
""")
c.execute(f"""
  copy (
    select p.player_id id, p.name nombre, cast(p.date_of_birth as date) nacimiento
    from players p
    where p.date_of_birth is not null and p.name is not null
      and p.player_id in (select player_id from t)
  ) to '{salida / "jugadores.csv"}' (header, force_quote *)
""")
c.execute(f"""
  copy (
    select t.player_id jugador_id, t.transfer_date fecha, t.from_club_name de, t.to_club_name a, t.importe
    from t join players p on p.player_id = t.player_id
    where p.date_of_birth is not null and p.name is not null
  ) to '{salida / "traspasos.csv"}' (header, force_quote *)
""")
for f in ("jugadores.csv", "traspasos.csv"):
    n = sum(1 for _ in open(salida / f)) - 1
    print(f, n)
