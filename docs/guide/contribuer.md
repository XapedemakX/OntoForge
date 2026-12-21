# Contribuer : comment l'équipe d'agents travaille {#contribuer-comment-l-equipe-d-agents-travaille}

OntoForge est construit par une équipe d'agents Claude qui s'auto-valident, sous le pilotage de Jerem (qui ne valide que les démos, D-009). Ce guide décrit le fonctionnement, pour qu'un nouvel agent ou un humain puisse reprendre le travail sans historique. Sources : `docs/TEAM.md` (protocole normatif), `docs/PLAN.md`, `docs/PLAN-IT2.md`, `lots/`, `journal/decisions.md`, `skills/ontoforge-delivery/SKILL.md`.

## 1. Les rôles {#les-roles}

| id | Agent | Fiche | Skill maintenu |
|---|---|---|---|
| `chef` | Chef de projet : contrats de lot, backlog MoSCoW, décisions, recette ; ne code jamais | `.claude/agents/chef-de-projet.md` | `skills/ontoforge-delivery` |
| `lead` | Lead dev : orchestration, moteur de mapping, front, assistant IA, stockage, API | — | `skills/owl-to-property-graph`, `skills/ontology-rapid-design` |
| `w3c` | Expert W3C : import/export RDF, conformité OWL 2, oracle, revues sémantiques | `.claude/agents/expert-w3c.md` | `skills/w3c-ontology-conformance` |
| `shacl` | Expert SHACL : import/export, génération, validation, traduction vers contraintes PG | `.claude/agents/expert-shacl.md` | `skills/shacl-modeling` |
| `query` | Expert requêtage : traduction SPARQL, GraphQL, questions de compétence | `.claude/agents/expert-requetage.md` | `skills/graph-query-translation` |
| `curiosity` | Expert Curiosity : profil et générateur C# | `.claude/agents/expert-curiosity.md` | `skills/curiosity-schema-design` |
| `neo4j` | Expert Neo4j : profil et générateur Cypher | `.claude/agents/expert-neo4j.md` | `skills/neo4j-schema-design` |
| `doc` | Documentaliste (itération 2) : tout le guide ; aucune clôture de lot sans son passage | `.claude/agents/documentaliste.md` | `skills/technical-documentation` |
| `scout` | Éclaireur produit (itération 2) : carnet d'idées, priorisé ; ne code pas | `.claude/agents/eclaireur-produit.md` | `skills/product-discovery` |

La liste complète des agents, dont `web` (webmaster), `cm` (community manager) et `edito` (éditorialiste) du lot L54, est dans `docs/TEAM.md`. Le site vitrine (`site/`) et les textes de communication (`docs/editorial/`) sont décrits dans `lots/L54.md`.

Modèles (chaque fiche d'agent porte un champ `model` obligatoire, sinon l'agent hérite du modèle de la session) : Haiku pour le mécanique (publication GitHub, Salle des agents, relance de recettes, doc-ok simple), Sonnet par défaut, Opus seulement pour les relectures sémantiques W3C sensibles et le design visuel (`docs/TEAM.md`). Quatre agents en parallèle au maximum.

## 2. Le cycle d'un lot {#le-cycle-d-un-lot}

Un lot (`lots/Lx.md`) est l'unité de travail. Son cycle (`docs/TEAM.md`) :

1. Contrat (chef) : objectif, livrables, fichiers possédés par agent, critères d'acceptation exécutables (commande + résultat attendu), relecteurs.
2. Production (pilote) : code, tests, mise à jour de son skill ; il ne touche qu'aux fichiers que le contrat lui attribue.
3. Auto-contrôle : `cd backend && pytest -q` (ou la commande du contrat) vert, build du front vert.
4. Revue croisée : chaque relecteur écrit `journal/Lx/review-<relecteur>-it<N>.md` :
   ```
   verdict: OK | KO
   bloquants:
     - [fichier:ligne] constat → correction attendue
   non-bloquants:
     - ...
   skill: <remarque à intégrer dans un skill, ou "rien">
   ```
5. Correction : le pilote répond à chaque bloquant dans `journal/Lx/fix-it<N>.md` (ce qui a été fait, ou pourquoi refusé), relance les tests, redemande une revue (itération N+1).
6. Escalade : après 3 itérations sans OK, le chef tranche (`journal/decisions.md`). Question métier → `journal/questions-jerem.md` : on avance avec l'hypothèse la plus raisonnable, notée.
7. Clôture : tests verts + tous les verdicts OK + skills à jour + `journal/Lx/cloture.md` (chef) + `journal/Lx/doc-ok.md` (documentaliste) depuis l'itération 2.

Exemple vécu : la revue W3C de L4 (`journal/L4/review-w3c-it1.md`, KO) a fait corriger le traducteur (classe absente = motif vide + perte). L'itération 2 (KO) a révélé le même défaut pour les propriétés, corrigé ensuite.

## 3. Règles du jeu {#regles-du-jeu}

- Un fichier = un propriétaire par lot. Le fichier d'un autre agent ne se modifie pas : on le demande dans la revue ou via le lead. Fichiers transverses à propriétaire permanent : `backend/pyproject.toml`, `Dockerfile`, `docker-compose.yml`, `main.py`, `tests/conftest.py`, `frontend/**` → lead (D-015).
- Les contrats d'interface sont normatifs : `backend/ontoforge/core/*.py` et `docs/CONTRACTS.md` (D-028) ne changent que par une décision tracée dans `journal/decisions.md`. Une demande d'évolution s'écrit dans `journal/Lx/demandes-contrat.md`.
- Décisions numérotées, jamais réécrites : `D-NNN | date | décideur | décision | justification`. Une nouvelle décision en remplace une ancienne (« remplace D-xxx »).
- Rien d'inventé : une API externe dont on n'est pas sûr (Curiosity.Library, Neo4j, pySHACL…) est marquée `À VÉRIFIER` dans le code et listée dans le rapport du lot.
- Aucune perte silencieuse : tout ce qui n'est pas transposé produit un signal visible (constat, G01, note du rapport).
- Un oracle écrit par un autre agent : l'expert W3C a écrit `samples/trap/` + `expected-findings.yaml` en parallèle du moteur ; les tests du moteur le rejouent.
- Pas de données réelles dans le dépôt : exemples génériques uniquement (domaine : maintenance automobile, espace de noms `am:` = `https://w3id.org/ontoforge/automaint#`).
- Langues : français pour la documentation et les messages, anglais pour le code.
- Ordre de coupe si le délai menace (D-018) : HermiT/owlready2 → traduction Curiosity des requêtes → GraphQL → ingestion/validations Neo4j → fournisseurs LLM autres qu'Anthropic → DDL Neo4j. Jamais coupés : import, conformité de base, validation SHACL, analyse et génération Curiosity, arbitrage, export.
- Limite d'usage : au premier refus (429), ne rien relancer. La reprise est programmée à l'heure de remise à zéro (`journal/reprise.md`).

## 4. Questions aux experts (documentaliste) {#questions-aux-experts-documentaliste}

Quand une décision ou une limite n'est pas expliquée par le code, le documentaliste ne devine jamais : il écrit la question dans `journal/doc/questions.md` (question, destinataire parmi `w3c`, `shacl`, `query`, `curiosity`, `neo4j`, `lead`, `chef`, contexte). Le lead relaie et note la réponse ; en attendant, le guide porte la mention `À CONFIRMER`.

## 5. Salle des agents (suivi en direct) {#salle-des-agents-suivi-en-direct}

Base de données de l'artifact `https://claude.ai/artifact/UoUzdNu1a6md7T9GN6qmKq`, collection `events`. Chaque agent publie avec l'outil `ArtifactData` (à charger via `ToolSearch` : `select:ArtifactData`) :

```
action: "set", url: <URL>, collection: "events", doc_id: "e<YYYYMMDDHHMMSS>-<agent>",
data: { ts: "<ISO 8601 UTC>", agent: "<id>", type: "<start|progress|message|review_ok|review_ko|fix|decision|done|blocked|question>",
        status: "<working|reviewing|fixing|waiting|blocked|done|idle>", lot: "Lx", to: "<id destinataire, optionnel>",
        task: "<ce sur quoi je travaille, 1 ligne>", text: "<message lisible par Jerem, 1-3 phrases>" }
```

Au minimum : au démarrage, à chaque verdict de revue (avec `to` = pilote), à chaque correction (avec `to` = relecteur), à la fin. Pas plus d'un événement toutes les quelques minutes. Outil indisponible : ajouter la même ligne JSON dans `journal/events.jsonl` (le lead la republiera).

## 6. Skills {#skills}

Un skill (`skills/<nom>/SKILL.md`, frontmatter `name` / `description`) est une méthode réutilisable maintenue par son agent à chaque lot. Il garde ce que le projet a appris, hors du contexte d'OntoForge autant que possible. Les relecteurs y reportent leurs remarques (ligne `skill:` de la revue). État au 21 décembre 2026 : 22 skills dans `skills/`, inventoriés dans `docs/skills-inventaire.md`.

## 7. Travailler sur le code {#travailler-sur-le-code}

```bash
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"
ONTOFORGE_LLM_PROVIDER=mock uvicorn ontoforge.main:app --port 8000   # API sur :8000, /docs
pytest -q                                                             # 3901 tests collectés le 21 déc. 2026
cd ../frontend && npm install && npm run dev                          # http://localhost:5173, proxy /api → :8000
npm run build                                                         # doit rester vert
```

Conventions de test : `backend/tests/test_<module>.py`, fixtures dans `samples/`, aucun accès réseau (fournisseur `mock`). Les générateurs se testent par déterminisme, invariants et formes autorisées, pas par fichiers « golden » (D-038). Pour ajouter ou modifier une règle de transposition : modifier `mapping/rules/catalog.py` (source unique), la détection dans le module de famille correspondant, l'oracle si le comportement attendu change, puis régénérer `docs/RULES.md` ; le documentaliste met à jour [`regles.md`](regles.md).

## 8. Documentation : définition de « terminé » {#documentation-definition-de-termine}

Depuis l'itération 2, un lot n'est clos que si la documentation reflète le lot : `journal/<lot>/doc-ok.md` écrit par le documentaliste après vérification contre le code ou un test (chaque affirmation cite sa source). Le guide vit dans `docs/guide/` : [`utilisateur.md`](utilisateur.md), [`architecture.md`](architecture.md), [`api.md`](api.md), [`regles.md`](regles.md), [`glossaire.md`](glossaire.md), [`limites.md`](limites.md), [`CHANGELOG.md`](CHANGELOG.md) et ce fichier. `api.md` est généré depuis l'application FastAPI (`app.openapi()`) et complété d'exemples réels.

Chaque titre d'un fichier traduit se termine par un `{#id}` explicite. Les fichiers `<nom>.md` et `<nom>.en.md` d'une page portent les mêmes identifiants, car le bouton « ? », Krakie et `help_map.json` pointent vers `page#id`. On traduit le texte du titre, jamais l'identifiant. `backend/tests/test_help_map.py` échoue si les ancres françaises et anglaises diffèrent. `tools/doc_ids.py` pose les identifiants sur un fichier français qui n'en a pas.

**Captures.** Les images du guide vivent dans `docs/guide/img/fr/` et `docs/guide/img/en/` (une par écran et par langue, mêmes noms). On ne les retouche pas à la main : `node tools/docs/captures.mjs` les régénère toutes, après `cd frontend && npm run build` (voir `journal/L34/rapport-captures.md`). Un lot qui change un écran décrit dans le guide relance la commande, regarde quelques captures dans les deux langues et commite les images avec le texte. Elles sont embarquées dans l'application : fichiers séparés chargés à la demande, un clic les agrandit.

![Écran Documentation : liste des pages du guide, champ de recherche et sommaire à gauche, texte à droite](img/fr/documentation.png "La documentation intégrée : 1 les pages du guide, 2 la recherche, 3 le sommaire.")

## 9. Versionnage, publication et CI (agent `git`) {#versionnage-publication-et-ci-agent-git}

Deux dépôts coexistent : le dépôt de travail (`/home/claude/OntoForge`, historique local lourd, jamais poussé tel quel) et le clone de publication (`/home/claude/ontoforge-pub`, branche `main` de `https://github.com/XapedemakX/ontoforge`). Seul le second reçoit un `push`, et seulement sur demande du lead (tests verts, revues OK, `doc-ok.md`, passe de l'humaniseur ; voir `docs/TEAM.md`).

### Branches et commits {#branches-et-commits}

- Un lot = une branche `lot/Lxx-sujet` (par exemple `lot/L22-editeur-de-fichiers`), fusionnée dans `main` après revue. Les agents ne touchent qu'à leurs fichiers (un fichier = un propriétaire) : on commite avec `git add` ciblé, jamais `git add -A` dans le dépôt de travail.
- Messages en français, une ligne de titre qui commence par le lot (« L22 : … »), terminés par les trailers `Co-Authored-By` et `Claude-Session` demandés par la session.

### Publication avec `tools/git/publish.sh` {#publication-avec-tools-git-publish-sh}

```bash
tools/git/publish.sh "Lot L22 : éditeur de fichiers"          # commit local dans le clone, pas de push
tools/git/publish.sh "Lot L22 : éditeur de fichiers" --push   # idem puis git push origin main
```

Le script :

1. exporte l'état committé du dépôt de travail (`git archive HEAD` : les modifications non commitées ne partent pas) ;
2. exclut `ref/`, `journal/L18/video/`, `journal/securite/`, tout `*.whl` et le contenu de `dist/windows/` sauf son `LISEZMOI.md` (refus s'il reste un pointeur Git LFS ailleurs) ;
3. cherche des secrets dans ce qui va partir : motifs `sk-ant-`, `AIza`, `AQ.Ab`, `ghp_`, `nvapi-`, `-----BEGIN`, fichiers `.env` (le modèle `.env.example` est permis) et `settings.json` contenant `api_key`. Il s'arrête sans rien committer s'il trouve une clé qui n'est pas un exemple de test connu (liste `KNOWN_EXAMPLES` dans le script) ;
4. remplace le contenu du clone (sauf `.git`) et committe ;
5. ne pousse que si `--push` est passé.

Pour annuler un commit d'essai : `git -C /home/claude/ontoforge-pub reset --hard HEAD~1` (dans le clone de publication uniquement). Variables facultatives : `ONTOFORGE_SRC`, `ONTOFORGE_PUB`, `PUBLISH_BRANCH`.

### Tags de version {#tags-de-version}

Un tag `vX.Y.Z` par livraison, posé sur le clone de publication après le push (`git tag -a v0.2.0 -m "Itération 2"` puis `git push origin v0.2.0`). Les notes de version viennent de [`CHANGELOG.md`](CHANGELOG.md) : ajouter l'entrée de la version avant de tagger, et garder la version de `backend/pyproject.toml` alignée.

### Intégration continue {#integration-continue}

Le workflow `.github/workflows/ci.yml` ne demande aucun secret :

| Job | Déclencheur | Contenu |
|---|---|---|
| `backend` | push sur `main`, pull request | Python 3.12, `pip install -e "backend[dev]"`, `pytest -q` (fournisseur `mock`, aucun réseau) |
| `frontend` | idem | Node 22, `npm ci`, `npm run build` (`frontend/package-lock.json` est obligatoire), `npm test` |
| `audit-dependances` | idem | `pip-audit` sur `backend/constraints.txt` (bloquant) ; dépendances de développement signalées seulement |
| `qgi-core` | idem | `qgi/` : `npm ci`, `npm test`, `npm run size` |
| `recettes` | lancement manuel (`workflow_dispatch`, case « recettes ») | Playwright et Chromium installés dans la CI, `tools/recette/e2e_ui.mjs` et `e2e_api.py` |

Les actions sont épinglées par SHA de commit (version en commentaire) ; caches pip et npm activés. Neo4j et Curiosity ne sont pas testés en CI : Jerem valide les fichiers générés à la main (D-L21-03).

### Dépendances {#dependances}

Dependabot (`.github/dependabot.yml`) signale les mises à jour, ignore les versions majeures et limite les demandes ouvertes. Rien n'est fusionné sans l'accord de Jerem, mises à jour de sécurité comprises (D-L21-02).

### Épingler les images et les dépendances {#epingler-images}

Les constructions Docker sont reproductibles : le front s'installe avec `npm ci` seul (le verrou `package-lock.json` fait foi), le backend avec `pip install -c backend/constraints.txt`, fichier qui fixe la version exacte de chaque dépendance de production, directe ou transitive. Ce fichier ne change aucune version à lui seul : il fige celles qui ont passé la recette. La CI y applique `pip-audit` (échec sur toute vulnérabilité connue). Pour le régénérer après une montée de version décidée par Jerem, relevez le `pip freeze` de l'environnement de test, restreint aux dépendances de production, et vérifiez-le avec `pytest tests/test_sec_network.py`.

Les images de base (`python:3.12-slim`, `node:22-alpine`, `nginxinc/nginx-unprivileged:1.27-alpine`) sont désignées par étiquette. Pour les épingler par condensat, à faire sur une machine connectée : `docker buildx imagetools inspect <image>:<étiquette>`, puis écrire `image:étiquette@sha256:…` dans les `FROM`. Le condensat n'a pas pu être relevé hors ligne : À VÉRIFIER avant la mise en production.
