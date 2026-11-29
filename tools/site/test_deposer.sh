#!/usr/bin/env bash
# Guard test for the site upload scripts (no network, no real server): bash tools/site/test_deposer.sh
# 1. deposer-site.sh end to end with fake curl/sftp in PATH: the password never appears in a command line, only on curl's stdin;
#    sftp gets no secret at all; the dry run uploads nothing.
# 2. deposer-site.ps1 (no PowerShell here): static checks of the same rules.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export DEPOSER_ARCHIVES="$T/archives"   # never touch the real local archives
ko=0; ok() { echo "OK  $1"; }; nok() { echo "KO  $1"; ko=$((ko+1)); }
PW='Pa"ss wo\rd-$(echo x)-ŝ3cret'   # quotes, spaces, backslash, $( ) and a non-ASCII letter

mkdir -p "$T/bin"
cat > "$T/bin/curl" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$FAKE_LOG/curl-args"
if [ "$*" = "--config -" ]; then cat > "$FAKE_LOG/curl-stdin"; exit 0; fi
case "$*" in *"-w %{http_code}"*) printf 200 ;; *) printf '<meta name="robots" content="noindex, nofollow">' ;; esac
EOF
cat > "$T/bin/sftp" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$FAKE_LOG/sftp-args"
for a in "$@"; do [ -f "$a" ] && cp "$a" "$FAKE_LOG/sftp-batch"; done; exit 0
EOF
chmod +x "$T/bin/curl" "$T/bin/sftp"
export FAKE_LOG="$T" PATH="$T/bin:$PATH"
hide_lftp() { PATH="$T/bin:$(echo "$PATH" | tr ':' '\n' | grep -v "^$T/bin$" | while read -r d; do [ -x "$d/lftp" ] || echo "$d"; done | paste -sd:)"; }
hide_lftp

# dry run: nothing uploaded
out=$(bash tools/site/deposer-site.sh --server ftp.example.invalid --user jerem --dry-run 2>&1); rc=$?
[ $rc -eq 0 ] && grep -q -- '--dry-run : rien' <<<"$out" && [ ! -f "$T/curl-stdin" ] && [ ! -f "$T/sftp-args" ] && ok "dry run: builds, checks, uploads nothing" || nok "dry run ($rc)"
grep -q '\.htaccess' <<<"$out" && ! grep -q '_src' <<<"$out" && ok "dry run: .htaccess listed, no _src" || nok "dry run listing"

# FTPS: password read from stdin, sent to curl's stdin only
printf 'oui\n%s\n' "$PW" | bash tools/site/deposer-site.sh --server ftp.example.invalid --user jerem --protocol ftps >"$T/out" 2>&1; rc=$?
[ $rc -eq 0 ] && ok "ftps run completes (fake server)" || { nok "ftps run ($rc)"; tail -5 "$T/out"; }
if grep -qF -- "$PW" "$T/curl-args" 2>/dev/null; then nok "password in a curl command line"; else ok "password never in curl arguments"; fi
grep -qx -- '--config -' "$T/curl-args" && ok "curl called with --config - only" || nok "curl config call"
grep -qF -- 'ssl-reqd' "$T/curl-stdin" && grep -qF -- 'ftp-create-dirs' "$T/curl-stdin" && ok "ftps: ssl-reqd and ftp-create-dirs" || nok "ftps options"
esc=$(printf '%s' "jerem:$PW" | sed 's/\\/\\\\/g; s/"/\\"/g')
grep -qF -- "user = \"$esc\"" "$T/curl-stdin" && ok "password escaped correctly in the stdin config" || nok "stdin config escaping"
grep -qF -- "$PW" "$T/out" && nok "password echoed to the terminal" || ok "password not echoed"
n_up=$(grep -c '^upload-file' "$T/curl-stdin"); n_files=$(find site-dist -type f | wc -l)
[ "$n_up" -eq "$n_files" ] && ok "one curl call for all $n_files files" || nok "uploads $n_up / $n_files"
[ "$(grep -c -- '--config -' "$T/curl-args")" -eq 1 ] && ok "single curl upload call" || nok "several upload calls"
grep -q 'OK  mode noindex' "$T/out" && ok "post-upload checks: 200 and draft mode" || nok "post-upload checks"

# plain FTP refused without the explicit option
bash tools/site/deposer-site.sh --server s --user u --protocol ftp --dry-run >/dev/null 2>&1 && nok "plain ftp accepted" || ok "plain ftp refused without --allow-plain-ftp"

# SFTP: sftp asks for the password itself; nothing secret in its arguments or batch file
rm -f "$T"/curl-*; printf 'oui\n' | bash tools/site/deposer-site.sh --server sftp.example.invalid --user jerem >"$T/out" 2>&1; rc=$?
[ $rc -eq 0 ] && ok "sftp run completes (fake sftp)" || { nok "sftp run ($rc)"; tail -5 "$T/out"; }
grep -q -- '-oBatchMode=no -P 22 -b ' "$T/sftp-args" && ok "sftp: BatchMode=no before -b (password prompt allowed)" || nok "sftp args"
grep -q '^put ' "$T/sftp-batch" && ! grep -qi 'pass' "$T/sftp-batch" && ok "sftp batch: puts only, no secret" || nok "sftp batch"
ls "$T"/archives/site-*.tar.gz >/dev/null 2>&1 && ok "dated local archive written" || nok "archive"

# PowerShell script: static checks (no pwsh in this environment)
P=tools/site/deposer-site.ps1
grep -q 'Read-Host .*-AsSecureString' $P && ok "ps1: password read as SecureString" || nok "ps1 SecureString"
grep -q '\$psi.Arguments = "--config -"' $P && ok "ps1: curl gets --config - only" || nok "ps1 curl arguments"
grep -q 'ZeroFreeBSTR' $P && ok "ps1: password buffer zeroed" || nok "ps1 ZeroFreeBSTR"
grep -nE 'curl(\.exe)? .*(-u |--user|PtrToString)' $P && nok "ps1: credentials on a curl command line" || ok "ps1: no credentials on a command line"
grep -nE '\[string\]\$(Server|User) *=' $P && nok "ps1: default credential value" || ok "ps1: no default server or user"
grep -q -- '-oBatchMode=no -P \$Port -b' $P && ok "ps1: sftp BatchMode=no before -b" || nok "ps1 sftp"
grep -q 'AllowPlainFtp' $P && ok "ps1: plain FTP needs -AllowPlainFtp" || nok "ps1 plain ftp"
grep -nE 'Set-Content|Out-File|WriteAll' $P | grep -viE 'batch' && nok "ps1: something written to disk besides the sftp batch" || ok "ps1: only the sftp batch (no secret) is written"

# repository: nothing local committed
git check-ignore -q site-dist && git check-ignore -q tools/site/archives/x.zip && ok "site-dist/ and archives ignored by git" || nok "gitignore"
echo; [ $ko -eq 0 ] && echo "deposer-site: all OK" || { echo "deposer-site: $ko KO"; exit 1; }
