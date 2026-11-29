# Dépose le site vitrine OntoForge sur l'hébergement mutualisé (https://www.ajlx.fr/ontoforge/), depuis le poste de Jerem.
# PowerShell 5.1 (Windows) et 7. Aucun identifiant n'est stocké : le mot de passe (ou la phrase de la clé) est demandé
# au lancement, par sftp lui-même (SFTP) ou par ce script (FTPS), puis effacé. Voir site/README.md, « Mettre en ligne ».
#
# Usage, depuis la racine du dépôt :
#   .\tools\site\deposer-site.ps1 -Server <serveur> -User <identifiant>                 # SFTP, brouillon (noindex)
#   .\tools\site\deposer-site.ps1 -Server <serveur> -User <identifiant> -DryRun         # tout sauf le dépôt
#   .\tools\site\deposer-site.ps1 -Server <serveur> -User <identifiant> -Protocol ftps  # FTP explicite TLS (curl)
#   .\tools\site\deposer-site.ps1 -Server <serveur> -User <identifiant> -Index          # ouvre l'indexation (décision de Jerem)
#   .\tools\site\deposer-site.ps1 -Server <serveur> -User <identifiant> -FromArchive tools\site\archives\site-AAAAMMJJ-HHmm.zip   # retour arrière
#   (si PowerShell refuse les scripts :  powershell -ExecutionPolicy Bypass -File .\tools\site\deposer-site.ps1 -Server ... -User ...)
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Server,
  [Parameter(Mandatory = $true)][string]$User,
  [string]$RemotePath = "/www/ontoforge",            # À VÉRIFIER chez l'hébergeur (dossier du site vu par SFTP/FTP)
  [ValidateSet("sftp", "ftps", "ftp")][string]$Protocol = "sftp",
  [int]$Port = 0,                                      # 0 = port par défaut du protocole (22 SFTP, 21 FTP/FTPS)
  [string]$SiteUrl = "https://www.ajlx.fr/ontoforge",
  [switch]$DryRun,
  [switch]$Index,
  [switch]$AllowPlainFtp,
  [string]$FromArchive = ""
)
$ErrorActionPreference = "Stop"
Set-StrictMode -Version 2

$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $Root
$Dist = Join-Path $Root "site-dist"
$Archives = Join-Path $PSScriptRoot "archives"
$RemotePath = "/" + $RemotePath.Trim("/")
$SiteUrl = $SiteUrl.TrimEnd("/")
if ($Port -eq 0) { $Port = if ($Protocol -eq "sftp") { 22 } else { 21 } }
if ($Protocol -eq "ftp" -and -not $AllowPlainFtp) { throw "FTP en clair refusé : le mot de passe et les fichiers circuleraient sans chiffrement. Utilisez -Protocol sftp ou ftps (ou -AllowPlainFtp en connaissance de cause)." }
if ($Protocol -eq "ftp") { Write-Warning "FTP en clair : le mot de passe circule sans chiffrement sur le réseau. À n'utiliser que si l'hébergeur ne propose ni SFTP ni FTPS." }

# ---------------------------------------------------------------------------------------------------------------------- 1. dossier à déposer
if ($FromArchive) {
  Write-Host "1/5  Retour arrière : dossier tiré de l'archive $FromArchive" -ForegroundColor Cyan
  if (-not (Test-Path $FromArchive)) { throw "Archive introuvable : $FromArchive" }
  if (Test-Path $Dist) { Remove-Item -Recurse -Force $Dist }
  Expand-Archive -Path $FromArchive -DestinationPath $Dist
} else {
  Write-Host "1/5  Construction du dossier à déposer ($(if ($Index) { 'OUVERT à l''indexation' } else { 'brouillon, noindex' }))…" -ForegroundColor Cyan
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js est nécessaire pour construire le site (node site/_src/build.mjs). Installer Node.js LTS (par exemple : winget install OpenJS.NodeJS.LTS), puis relancer." }
  $env:SITE_URL = $SiteUrl
  try {
    $buildArgs = @("site/_src/build.mjs", "--out", "site-dist")
    if ($Index) { $buildArgs += "--index" }
    & node @buildArgs
    if ($LASTEXITCODE -ne 0) { throw "La construction a échoué : voir les lignes ci-dessus." }
  } finally { Remove-Item Env:SITE_URL -ErrorAction SilentlyContinue }
}

# ---------------------------------------------------------------------------------------------------------------------- 2. contrôle du contenu
Write-Host "2/5  Contrôle du dossier…" -ForegroundColor Cyan
$allowed = @(".html", ".css", ".js", ".svg", ".webp", ".png", ".woff2", ".txt", ".xml", ".htaccess")
$files = @(Get-ChildItem -Path $Dist -Recurse -File -Force)
$bad = @($files | Where-Object { $_.FullName -match '[\\/]_src([\\/]|$)' -or ($allowed -notcontains $_.Extension.ToLower() -and $_.Name -ne ".htaccess") })
if ($bad.Count -gt 0) { $bad | ForEach-Object { Write-Host "   inattendu : $($_.FullName)" -ForegroundColor Red }; throw "Le dossier contient des fichiers inattendus : dépôt annulé." }
if (-not (Test-Path (Join-Path $Dist ".htaccess")) -or -not (Test-Path (Join-Path $Dist "index.html")) -or -not (Test-Path (Join-Path $Dist "fr\index.html"))) { throw "index.html, fr/index.html ou .htaccess manquant : dépôt annulé." }
$rel = { param($f) $f.FullName.Substring($Dist.Length + 1).Replace("\", "/") }
$total = ($files | Measure-Object -Property Length -Sum).Sum
$files | Sort-Object FullName | ForEach-Object { "   {0,8:N0} o  {1}" -f $_.Length, (& $rel $_) } | Write-Host
Write-Host ("   {0} fichiers, {1:N0} Ko" -f $files.Count, ($total / 1KB))

# ---------------------------------------------------------------------------------------------------------------------- 3. archive locale datée
if (-not $FromArchive) {
  New-Item -ItemType Directory -Force -Path $Archives | Out-Null
  $zip = Join-Path $Archives ("site-" + (Get-Date -Format "yyyyMMdd-HHmm") + ".zip")
  Compress-Archive -Path (Join-Path $Dist "*") -DestinationPath $zip -Force
  # Compress-Archive ignore les fichiers cachés sur certaines versions : on vérifie que .htaccess y est
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $z = [System.IO.Compression.ZipFile]::OpenRead($zip); $hasHt = @($z.Entries | Where-Object { $_.FullName -eq ".htaccess" }).Count -gt 0; $z.Dispose()
  if (-not $hasHt) { $z = [System.IO.Compression.ZipFile]::Open($zip, "Update"); [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, (Join-Path $Dist ".htaccess"), ".htaccess") | Out-Null; $z.Dispose() }
  Write-Host "3/5  Archive locale : $zip (pour revenir en arrière : -FromArchive)" -ForegroundColor Cyan
} else { Write-Host "3/5  Archive : non refaite (retour arrière)" -ForegroundColor Cyan }

$dirs = @($files | ForEach-Object { Split-Path (& $rel $_) -Parent } | Where-Object { $_ } | ForEach-Object { $_.Replace("\", "/") } | Sort-Object -Unique)
$target = "{0}://{1}@{2}:{3}{4}/" -f $Protocol, $User, $Server, $Port, $RemotePath
if ($DryRun) {
  Write-Host "4/5  -DryRun : rien n'est déposé. Le dépôt irait vers $target ($($files.Count) fichiers, $($dirs.Count) dossiers)." -ForegroundColor Yellow
  Write-Host "5/5  -DryRun : vérification HTTPS non faite. Ensuite : $SiteUrl/" -ForegroundColor Yellow
  return
}
$answer = Read-Host "Déposer $($files.Count) fichiers vers $target ? Les fichiers du même nom seront remplacés. (oui/non)"
if ($answer -ne "oui") { Write-Host "Annulé." ; return }

# ---------------------------------------------------------------------------------------------------------------------- 4. dépôt
Write-Host "4/5  Dépôt ($Protocol)…" -ForegroundColor Cyan
if ($Protocol -eq "sftp") {
  # OpenSSH de Windows. Le fichier de commandes ne contient que des mkdir et des put (aucun secret).
  # -oBatchMode=no AVANT -b : sftp ajoute BatchMode=yes pour -b, mais ssh garde la première valeur lue ; le mot de passe
  # ou la phrase de la clé est alors demandé par sftp lui-même dans la console. À VÉRIFIER au premier lancement.
  if (-not (Get-Command sftp -ErrorAction SilentlyContinue)) { throw "sftp introuvable : activer « Client OpenSSH » (Paramètres > Applications > Fonctionnalités facultatives)." }
  $batch = New-TemporaryFile
  try {
    $lines = New-Object System.Collections.Generic.List[string]
    $lines.Add("-mkdir `"$RemotePath`"")
    foreach ($d in $dirs) { $acc = ""; foreach ($p in $d.Split("/")) { $acc = if ($acc) { "$acc/$p" } else { $p }; $lines.Add("-mkdir `"$RemotePath/$acc`"") } }
    foreach ($f in $files) { $lines.Add("put `"$($f.FullName)`" `"$RemotePath/$(& $rel $f)`"") }
    $lines.Add("bye")
    [System.IO.File]::WriteAllLines($batch.FullName, ($lines | Select-Object -Unique))
    & sftp -oBatchMode=no -P $Port -b $batch.FullName "$User@$Server"
    if ($LASTEXITCODE -ne 0) { throw "sftp a échoué (code $LASTEXITCODE) : voir les lignes ci-dessus." }
  } finally { Remove-Item $batch.FullName -Force -ErrorAction SilentlyContinue }
} else {
  # curl.exe de Windows. Le mot de passe est lu sans écho, mis dans la configuration envoyée à curl par l'entrée standard
  # (curl -K -) : jamais en argument (visible dans la liste des processus), jamais sur disque. Un seul appel curl.
  $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
  if (-not $curl) { throw "curl.exe introuvable (présent par défaut sur Windows 10 1803 et suivants)." }
  $secure = Read-Host "Mot de passe $Protocol pour $User@$Server" -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $cfg = $null
  try {
    $q = { param($s) '"' + $s.Replace('\', '\\').Replace('"', '\"') + '"' }
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.AppendLine("user = " + (& $q ($User + ":" + [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr))))
    [void]$sb.AppendLine("ftp-create-dirs"); [void]$sb.AppendLine("show-error"); [void]$sb.AppendLine("fail")
    if ($Protocol -eq "ftps") { [void]$sb.AppendLine("ssl-reqd") }
    foreach ($f in $files) {
      [void]$sb.AppendLine("upload-file = " + (& $q $f.FullName))
      [void]$sb.AppendLine("url = " + (& $q ("ftp://{0}:{1}{2}/{3}" -f $Server, $Port, $RemotePath, ((& $rel $f).Split("/") | ForEach-Object { [uri]::EscapeDataString($_) }) -join "/")))
    }
    $cfg = $sb.ToString(); [void]$sb.Clear()
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $curl.Source
    $psi.Arguments = "--config -"          # rien d'autre en argument
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $proc.StandardInput.Write($cfg); $proc.StandardInput.Close()
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) { throw "curl a échoué (code $($proc.ExitCode)) : voir les lignes ci-dessus." }
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    $secure.Dispose(); $cfg = $null; [GC]::Collect()
  }
}

# ---------------------------------------------------------------------------------------------------------------------- 5. vérification HTTPS
Write-Host "5/5  Vérification en ligne…" -ForegroundColor Cyan
$ko = 0
function Get-Url([string]$u) {
  try { return Invoke-WebRequest -Uri $u -UseBasicParsing -MaximumRedirection 0 -ErrorAction Stop }
  catch { if ($_.Exception.Response) { return $_.Exception.Response } ; return $null }
}
foreach ($p in @("/", "/fr/", "/robots.txt", "/assets/og-en.png")) {
  $r = Get-Url ($SiteUrl + $p)
  $code = if ($r) { [int]$r.StatusCode } else { 0 }
  if ($code -eq 200) { Write-Host "   OK  200  $SiteUrl$p" -ForegroundColor Green } else { $ko++; Write-Host "   KO  $code  $SiteUrl$p" -ForegroundColor Red }
}
$homePage = Get-Url ($SiteUrl + "/")
if ($homePage -and $homePage.Content) {
  $hasNoindex = $homePage.Content -match 'name="robots" content="noindex'
  $wantNoindex = -not $Index
  if ($FromArchive) { Write-Host "   mode : $(if ($hasNoindex) { 'brouillon (noindex)' } else { 'ouvert à l''indexation' }) (celui de l'archive)" }
  elseif ($hasNoindex -eq $wantNoindex) { Write-Host "   OK  mode $(if ($hasNoindex) { 'brouillon (noindex)' } else { 'ouvert à l''indexation' })" -ForegroundColor Green }
  else { $ko++; Write-Host "   KO  mode inattendu (noindex présent : $hasNoindex)" -ForegroundColor Red }
}
if ($ko -gt 0) { Write-Host "Dépôt fait, mais $ko contrôle(s) en échec : voir site/README.md, « Mettre en ligne », liste de contrôle." -ForegroundColor Yellow; exit 1 }
Write-Host "Terminé : $SiteUrl/" -ForegroundColor Green
