#!/usr/bin/env bash
# Dépose le site vitrine OntoForge sur l'hébergement mutualisé (équivalent de deposer-site.ps1, pour Linux ou macOS).
# Aucun identifiant n'est stocké : sftp (ou lftp) demande lui-même le mot de passe ; en FTPS, il est lu sans écho et passé
# à curl par l'entrée standard (curl --config -), jamais en argument ni sur disque.
# Usage, depuis la racine du dépôt :
#   tools/site/deposer-site.sh --server <serveur> --user <identifiant> [--remote-path /www/ontoforge] [--protocol sftp|ftps|ftp]
#                              [--port N] [--dry-run] [--index] [--allow-plain-ftp] [--from-archive tools/site/archives/site-….tar.gz]
set -euo pipefail
SERVER="" USER_NAME="" REMOTE_PATH="/www/ontoforge" PROTOCOL="sftp" PORT="" DRY=0 INDEX=0 PLAIN=0 ARCHIVE=""
SITE_URL="${SITE_URL:-https://www.ajlx.fr/ontoforge}"
while [ $# -gt 0 ]; do
  case "$1" in
    --server) SERVER="$2"; shift 2 ;; --user) USER_NAME="$2"; shift 2 ;; --remote-path) REMOTE_PATH="$2"; shift 2 ;;
    --protocol) PROTOCOL="$2"; shift 2 ;; --port) PORT="$2"; shift 2 ;; --from-archive) ARCHIVE="$2"; shift 2 ;;
    --dry-run) DRY=1; shift ;; --index) INDEX=1; shift ;; --allow-plain-ftp) PLAIN=1; shift ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done
[ -n "$SERVER" ] && [ -n "$USER_NAME" ] || { echo "--server et --user sont obligatoires" >&2; exit 2; }
case "$PROTOCOL" in sftp|ftps|ftp) ;; *) echo "--protocol : sftp, ftps ou ftp" >&2; exit 2 ;; esac
[ "$PROTOCOL" = ftp ] && [ "$PLAIN" -ne 1 ] && { echo "FTP en clair refusé (mot de passe non chiffré) : sftp ou ftps, ou --allow-plain-ftp" >&2; exit 2; }
[ "$PROTOCOL" = ftp ] && echo "ATTENTION : FTP en clair, le mot de passe circule sans chiffrement." >&2
[ -n "$PORT" ] || { [ "$PROTOCOL" = sftp ] && PORT=22 || PORT=21; }
REMOTE_PATH="/${REMOTE_PATH#/}"; REMOTE_PATH="${REMOTE_PATH%/}"; SITE_URL="${SITE_URL%/}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
DIST="$ROOT/site-dist"; ARCH_DIR="${DEPOSER_ARCHIVES:-$ROOT/tools/site/archives}"

# 1. dossier à déposer
if [ -n "$ARCHIVE" ]; then
  echo "1/5  Retour arrière depuis $ARCHIVE"; rm -rf "$DIST"; mkdir -p "$DIST"; tar -xzf "$ARCHIVE" -C "$DIST"
else
  echo "1/5  Construction ($([ $INDEX -eq 1 ] && echo 'OUVERT à l indexation' || echo 'brouillon, noindex'))"
  command -v node >/dev/null || { echo "node est nécessaire (node site/_src/build.mjs)" >&2; exit 1; }
  if [ $INDEX -eq 1 ]; then SITE_URL="$SITE_URL" node site/_src/build.mjs --out site-dist --index; else SITE_URL="$SITE_URL" node site/_src/build.mjs --out site-dist; fi
fi

# 2. contrôle du contenu
echo "2/5  Contrôle du dossier"
bad=$(cd "$DIST" && find . -type f ! -name '.htaccess' ! -regex '.*\.\(html\|css\|js\|svg\|webp\|png\|woff2\|txt\|xml\)$' -o -path '*/_src/*' | head -20)
[ -z "$bad" ] || { echo "fichiers inattendus :"; echo "$bad"; echo "dépôt annulé" >&2; exit 1; }
for f in index.html fr/index.html .htaccess; do [ -f "$DIST/$f" ] || { echo "$f manquant : dépôt annulé" >&2; exit 1; }; done
(cd "$DIST" && find . -type f | sort | while read -r f; do printf '   %8s o  %s\n' "$(wc -c <"$f" | tr -d ' ')" "${f#./}"; done)
count=$(cd "$DIST" && find . -type f | wc -l | tr -d ' '); size=$(du -sk "$DIST" | cut -f1)
echo "   $count fichiers, ${size} Ko"

# 3. archive locale datée
if [ -z "$ARCHIVE" ]; then
  mkdir -p "$ARCH_DIR"; zipf="$ARCH_DIR/site-$(date +%Y%m%d-%H%M).tar.gz"; tar -czf "$zipf" -C "$DIST" .
  echo "3/5  Archive locale : $zipf (retour arrière : --from-archive)"
fi
TARGET="$PROTOCOL://$USER_NAME@$SERVER:$PORT$REMOTE_PATH/"
if [ $DRY -eq 1 ]; then echo "4/5  --dry-run : rien n'est déposé (cible : $TARGET)"; echo "5/5  --dry-run : pas de vérification en ligne"; exit 0; fi
read -r -p "Déposer $count fichiers vers $TARGET ? (oui/non) " ok; [ "$ok" = oui ] || { echo "Annulé."; exit 0; }

# 4. dépôt
echo "4/5  Dépôt ($PROTOCOL)"
if [ "$PROTOCOL" = sftp ]; then
  if command -v lftp >/dev/null; then
    # lftp demande le mot de passe lui-même (identifiant sans mot de passe)
    lftp -u "$USER_NAME" -p "$PORT" "sftp://$SERVER" -e "mirror -R --verbose --no-perms \"$DIST\" \"$REMOTE_PATH\"; bye"
  else
    batch=$(mktemp); trap 'rm -f "$batch"' EXIT
    { echo "-mkdir \"$REMOTE_PATH\""
      (cd "$DIST" && find . -mindepth 1 -type d | sort | sed "s|^\./|-mkdir \"$REMOTE_PATH/|; s|$|\"|")
      (cd "$DIST" && find . -type f | sort | while read -r f; do echo "put \"$DIST/${f#./}\" \"$REMOTE_PATH/${f#./}\""; done)
      echo bye; } > "$batch"
    sftp -oBatchMode=no -P "$PORT" -b "$batch" "$USER_NAME@$SERVER"
  fi
else
  read -r -s -p "Mot de passe $PROTOCOL pour $USER_NAME@$SERVER : " pw; echo
  q() { local s="${1//\\/\\\\}"; printf '"%s"' "${s//\"/\\\"}"; }
  {
    printf 'user = %s\n' "$(q "$USER_NAME:$pw")"
    printf 'ftp-create-dirs\nshow-error\nfail\n'
    [ "$PROTOCOL" = ftps ] && printf 'ssl-reqd\n'
    (cd "$DIST" && find . -type f | sort | while read -r f; do
      printf 'upload-file = %s\nurl = %s\n' "$(q "$DIST/${f#./}")" "$(q "ftp://$SERVER:$PORT$REMOTE_PATH/${f#./}")"; done)
  } | curl --config -
  unset pw
fi

# 5. vérification HTTPS
echo "5/5  Vérification en ligne"; ko=0
for p in / /fr/ /robots.txt /assets/og-en.png; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$SITE_URL$p" || echo 000)
  if [ "$code" = 200 ]; then echo "   OK  200  $SITE_URL$p"; else echo "   KO  $code  $SITE_URL$p"; ko=$((ko+1)); fi
done
if [ -z "$ARCHIVE" ]; then
  if curl -s "$SITE_URL/" | grep -q 'name="robots" content="noindex'; then mode=noindex; else mode=index; fi
  want=$([ $INDEX -eq 1 ] && echo index || echo noindex)
  [ "$mode" = "$want" ] && echo "   OK  mode $mode" || { echo "   KO  mode $mode (attendu : $want)"; ko=$((ko+1)); }
fi
[ $ko -eq 0 ] && echo "Terminé : $SITE_URL/" || { echo "$ko contrôle(s) en échec : voir site/README.md"; exit 1; }
