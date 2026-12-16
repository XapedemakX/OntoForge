#!/usr/bin/env bash
# Met a jour l'instance OntoForge en ligne (https://ontoforge.ajlx.fr) depuis Linux / Google Cloud Shell / Android (Termux).
# Equivalent bash de deploy-demo.ps1.
# Usage depuis la racine du depot :  ./deploy/cloudrun/deploy-demo.sh [--no-pull]
set -euo pipefail

NO_PULL=0
for arg in "$@"; do
  case "$arg" in
    --no-pull) NO_PULL=1 ;;
    -h|--help)
      echo "Usage : $0 [--no-pull]"
      exit 0
      ;;
    *)
      echo "Option inconnue : $arg" >&2
      exit 2
      ;;
  esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PROJECT="gen-lang-client-0070486409"
REGION="europe-west1"
TAG="demo-$(date +%Y%m%d-%H%M)"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/ontoforge/ontoforge:${TAG}"

if [ "$NO_PULL" -eq 0 ]; then
  echo "1/3  Mise a jour du depot (git pull)..."
  git pull --ff-only origin main
else
  echo "1/3  Mise a jour du depot ignoree (--no-pull)."
fi

echo "2/3  Construction de l'image ${TAG} par Cloud Build (2 a 10 min)..."
gcloud builds submit \
  --project "$PROJECT" \
  --config deploy/cloudrun/cloudbuild.yaml \
  --substitutions "_IMAGE=${IMAGE}"

echo "3/3  Mise a jour du service Cloud Run..."
gcloud run services update ontoforge \
  --project "$PROJECT" \
  --region "$REGION" \
  --image "$IMAGE" \
  --memory 2Gi \
  --max-instances=1 \
  --concurrency 120 \
  --timeout 300 \
  --env-vars-file deploy/cloudrun/env.yaml \
  --set-secrets "ONTOFORGE_SECRET_KEY=ontoforge-secret-key:latest,ONTOFORGE_AUTH_USERS=ontoforge-auth-users:latest"

echo "Termine : https://ontoforge.ajlx.fr (image ${TAG})."
