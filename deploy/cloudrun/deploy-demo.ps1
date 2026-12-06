# Met a jour l'instance OntoForge en ligne (https://ontoforge.ajlx.fr) avec la version du depot.
# Usage, depuis la racine du depot dans PowerShell :  .\deploy\cloudrun\deploy-demo.ps1
#   (si PowerShell refuse les scripts :  powershell -ExecutionPolicy Bypass -File .\deploy\cloudrun\deploy-demo.ps1)
# Fichier volontairement en ASCII pur : aucun accent, aucun caractere special (PowerShell 5.1 lit mal l'UTF-8 sans BOM).
# gcloud et git ecrivent leur progression sur stderr : elle serait affichee en rouge. On la convertit en texte normal
# (Run-Native) et on juge sur les codes de sortie.
$ErrorActionPreference = "Continue"
$PROJECT = "gen-lang-client-0070486409"
$REGION  = "europe-west1"
$TAG     = "demo-" + (Get-Date -Format "yyyyMMdd-HHmm")
$IMAGE   = "$REGION-docker.pkg.dev/$PROJECT/ontoforge/ontoforge:$TAG"

function Run-Native {
    param([string]$Exe, [string[]]$Arguments)
    & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host ("" + $_) }
    return $LASTEXITCODE
}

Write-Host "1/3  Mise a jour du depot (git pull)..." -ForegroundColor Cyan
$code = Run-Native "git" @("pull", "--ff-only", "origin", "main")
if ($code -ne 0) { throw "git pull a echoue : voir les lignes ci-dessus." }

Write-Host "2/3  Construction de l'image $TAG par Cloud Build (2 a 10 min)..." -ForegroundColor Cyan
$code = Run-Native "gcloud.cmd" @("builds", "submit", "--project", $PROJECT, "--config", "deploy/cloudrun/cloudbuild.yaml", "--substitutions", "_IMAGE=$IMAGE")
if ($code -ne 0) { throw "La construction a echoue : voir les lignes ci-dessus." }

Write-Host "3/3  Mise a jour du service Cloud Run..." -ForegroundColor Cyan
# Applique aussi deploy/cloudrun/env.yaml (plafonds des processus fils), 2 Gi et une seule instance :
# le calcul de la somme au pire (README, "Plafonds et somme au pire") suppose ces reglages.
# Les deux secrets sont redonnes tels quels (--env-vars-file pourrait retirer les variables issues de Secret Manager : a verifier).
$code = Run-Native "gcloud.cmd" @("run", "services", "update", "ontoforge", "--project", $PROJECT, "--region", $REGION, "--image", $IMAGE,
    "--memory", "2Gi", "--max-instances", "1", "--concurrency", "120", "--timeout", "300",
    "--env-vars-file", "deploy/cloudrun/env.yaml",
    "--set-secrets", "ONTOFORGE_SECRET_KEY=ontoforge-secret-key:latest,ONTOFORGE_AUTH_USERS=ontoforge-auth-users:latest")
if ($code -ne 0) { throw "La mise a jour du service a echoue : voir les lignes ci-dessus." }

Write-Host "Termine : https://ontoforge.ajlx.fr (image $TAG). Controle des reglages : voir deploy/cloudrun/README.md, section 7." -ForegroundColor Green
