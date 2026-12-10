#!/bin/bash
# Actualiza la copia privada de la web que ejecuta crons en el VPS de Hetzner
# (10-dic-2026, recorte de gastos de Vercel). Ver AGENTS.md → «Crons en Hetzner».
#
# Copia origin/main tal cual (git archive), recompila y reinicia. Las claves
# (.env.production.local) y node_modules se conservan. Mientras recompila,
# llamar.sh cae a Vercel: ningún cron se pierde.
#
# Uso: scripts/desplegar-crons.sh
set -euo pipefail
VPS=root@167.233.66.19
KEY=~/.ssh/conos_mundial_vps
git fetch -q origin main
REV=$(git rev-parse --short origin/main)
echo "→ desplegando $REV en el VPS"
git archive --format=tar origin/main | ssh -i "$KEY" -o BatchMode=yes "$VPS" "
  set -e
  rm -rf /opt/crons/nueva && mkdir -p /opt/crons/nueva && tar -xf - -C /opt/crons/nueva
  cd /opt/crons/web
  find . -mindepth 1 -maxdepth 1 ! -name node_modules ! -name .next ! -name .env.production.local -exec rm -rf {} +
  cp -a /opt/crons/nueva/. . && rm -rf /opt/crons/nueva
  echo $REV > REVISION && chown -R crons:crons /opt/crons/web
  sudo -u crons -H bash -c 'npm ci --no-audit --no-fund --loglevel=error >/tmp/npm.log 2>&1 && NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=2560 npx next build >/tmp/build.log 2>&1' \
    || { echo 'FALLO al compilar (ver /tmp/build.log en el VPS); sigue la versión anterior'; exit 1; }
  systemctl restart crons-web && sleep 6 && systemctl is-active crons-web
"
echo "✓ crons del VPS en $REV"
