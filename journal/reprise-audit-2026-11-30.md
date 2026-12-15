# Session Claude — Corrections audit code & sécurité (30 nov. 2026)

Ce document sert de point d'entrée pour ouvrir une session Claude Code (ou reprendre le travail en équipe selon `docs/TEAM.md`) afin de corriger les constats de l'audit du 30/11/2026.

## Fichiers à lire en début de session

1. `CLAUDE.md` et `docs/TEAM.md` (règles du dépôt et protocole de relecture)
2. `journal/securite/audit-2026-11-30.md` (constats détaillés, fichiers:lignes, impacts, corrections minimales)
3. `lots/secu-2026-11-30.md` (contrat de lot, périmètre, critères d'acceptation)

## Prompt prêt à copier pour démarrer la session Claude

```markdown
Lis `CLAUDE.md`, `docs/TEAM.md`, `journal/securite/audit-2026-11-30.md` et `lots/secu-2026-11-30.md`.

Nous exécutons le lot `lots/secu-2026-11-30.md` (corrections issues de l'audit code & sécurité du 30/11/2026) sur une branche dédiée `lot/secu-2026-11-30`.

Consignes :
1. Respecte strictement le périmètre de `lots/secu-2026-11-30.md` :
   - Traite SEC-A01, SEC-A02, SEC-A03, SEC-A04, SEC-A05, SEC-A07, QUAL-01, QUAL-02, QUAL-03.
   - Ne touche pas aux versions de dépendances ni aux digests Docker (SEC-A06, hors lot — décision Jerem) ni au support Windows de `childproc.py` (QUAL-04).
2. Ajoute des tests de non-régression ciblés pour chaque correctif (SSE session/rôle invalidés en cours de flux, `X-Forwarded-Proto` non UTF-8, `X-Forwarded-Host` avec `proxy_hops=0`, redirection `307`/`308` inter-origine dans `netguard`, normalisation `filename`, `read_file` / `saved.py`).
3. Exécute les vérifications complètes :
   - `cd backend && pytest -q`
   - `cd frontend && npm test && npm run build`
4. Si tu travailles en mode équipe (`docs/TEAM.md`) :
   - Pilote corrections : `devback` (backend) / `devfront` (front + `nginx.conf`)
   - Relecteurs obligatoires : `secu` (`journal/secu-2026-11-30/review-secu-it1.md`), `devback`, `devfront`, `deploy`
   - Ne mets aucun détail d'exploitation sensible dans les fichiers publics (garder les détails dans `journal/securite/`).
5. À la fin, produis le rapport de correction (`journal/secu-2026-11-30/rapport.md`) et mets à jour le statut des constats dans `journal/securite/audit-2026-11-30.md`.
```

## Notes de contexte pour l'exécution

- **Environnement** : sous Windows natif, `childproc.py` (`import resource`, `cwd="/"`) ne permet pas de lancer SHACL / localstore / OWL RL hors Docker/WSL ; exécuter `pytest -q` dans WSL, Linux ou le conteneur backend pour la suite complète.
- **Publication** : `tools/git/publish.sh` exclut automatiquement `journal/securite/` lors de la synchronisation vers le clone public.
- **Sujet laissé à la décision de Jerem** : `SEC-A06` (épinglage des images Docker par `@sha256:...` dans `backend/Dockerfile`, `frontend/Dockerfile`, `deploy/cloudrun/Dockerfile` et `--require-hashes` dans `backend/constraints.txt`).
