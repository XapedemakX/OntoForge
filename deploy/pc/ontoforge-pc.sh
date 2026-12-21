#!/usr/bin/env bash
# OntoForge sur ton PC — lanceur Linux / macOS depuis les sources (L91). Sous Windows, utilisez OntoForge.exe (voir docs/guide/pc.md).
#   ./deploy/pc/ontoforge-pc.sh            démarre (premier lancement : installe les dépendances, construit le front)
#   ./deploy/pc/ontoforge-pc.sh stop       arrête l'instance lancée avec ce dossier (fichier-signal ; aucun processus n'est tué)
#   ./deploy/pc/ontoforge-pc.sh status     dit si elle tourne
# Options passées au lanceur : --port N, --home DIR, --no-browser, --no-example. Variables : ONTOFORGE_HOME (défaut ~/OntoForge), ONTOFORGE_PORT.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HOME_DIR="${ONTOFORGE_HOME:-$HOME/OntoForge}"
VENV="${ONTOFORGE_PC_VENV:-$HOME_DIR/venv}"

die() { echo "ERREUR : $*" >&2; exit 1; }

find_python() {
  for c in python3.13 python3.12 python3.11 python3 python; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
      echo "$c"; return 0
    fi
  done
  return 1
}

cmd="${1:-start}"
case "$cmd" in
  stop|status)
    [ -x "$VENV/bin/python" ] || { echo "Rien n'est installé dans $HOME_DIR : OntoForge n'a pas été lancé depuis ce dossier."; exit 0; }
    exec env PYTHONPATH="$ROOT/backend" "$VENV/bin/python" -m ontoforge.pclauncher --home "$HOME_DIR" "--$cmd"
    ;;
  start) shift || true ;;
  -h|--help) sed -n 2,8p "$0"; exit 0 ;;
  *) ;;   # options directes (--port 9000 ...) : démarrage
esac

PY="$(find_python)" || die "Python 3.11 ou plus récent est requis (3.12 conseillé). Linux : sudo apt install python3 python3-venv ; macOS : brew install python@3.12"
if [ ! -x "$VENV/bin/python" ]; then
  echo "Premier lancement : création de l'environnement Python dans $VENV"
  "$PY" -m venv "$VENV" || die "Impossible de créer l'environnement (Debian/Ubuntu : sudo apt install python3-venv)."
fi
if [ ! -f "$VENV/.ontoforge-installed" ]; then
  echo "Installation des dépendances (une seule fois, quelques minutes, accès Internet requis cette fois-ci)..."
  "$VENV/bin/pip" install --quiet -c "$ROOT/backend/constraints.txt" "$ROOT/backend" || die "Installation des dépendances échouée."
  touch "$VENV/.ontoforge-installed"
fi
if [ ! -f "$ROOT/frontend/dist/index.html" ]; then
  command -v npm >/dev/null 2>&1 || die "Le front n'est pas construit et Node.js 22 (npm) est absent. Installez Node.js (https://nodejs.org) puis relancez, ou utilisez Docker (docker compose up --build)."
  echo "Construction du front (une seule fois)..."
  (cd "$ROOT/frontend" && npm ci --no-audit --no-fund && npm run build) || die "Construction du front échouée."
fi
exec env PYTHONPATH="$ROOT/backend" "$VENV/bin/python" -m ontoforge.pclauncher --home "$HOME_DIR" "$@"
