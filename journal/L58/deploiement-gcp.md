# L58 : déployer OntoForge (atelier Data Therapy) sur Cloud Run, `ontoforge.ajlx.fr`

Agent : deploy. Branche : `lot/L58-deploiement` (non poussée, non fusionnée). Rédigé le 06/12/2026.
Commandes pour **PowerShell sous Windows**, à lancer depuis la racine du dépôt (`Documents\GIT\OntoForge`). Aucune commande ci-dessous n'affiche un secret ; ne colle jamais un mot de passe, une clé ou un hachage dans une conversation, un ticket ou le dépôt.

Détail de référence : `deploy/cloudrun/README.md` (étapes 0 à 8, plafonds mémoire).

## 0. Ce qui a été vérifié ici, et ce qui ne l'a pas été

| Contrôle | Résultat |
|---|---|
| `npm ci` + `npm run build` du front (même commande que l'étape 1 du Dockerfile) | OK, `dist` de 19 Mo |
| Dépendances Python aux versions de `backend/constraints.txt` (`.[reasoner]`) | OK (sur Python 3.13 ici ; l'image utilise 3.12 : écart non testé) |
| Backend lancé avec toutes les variables de `deploy/cloudrun/env.yaml` + `ONTOFORGE_PUBLIC=1`, `ONTOFORGE_AUTH=password`, secrets générés pour l'essai, front servi par FastAPI | OK |
| `GET /api/health` sans connexion | 200, `{"status":"ok"}` |
| `GET /api/projects`, `/api/workshop…` sans connexion | 401 ; la racine `/` (page de connexion) répond 200 |
| Connexion : mauvais mot de passe 401, bon mot de passe 200, cookie `HttpOnly; Secure; SameSite=lax` | OK |
| Parcours atelier : prendre la plume, créer une séance, projection, couverture, fiches de règle, matrice des sources, boîte de contributions, terme du glossaire, note du mur | OK (200/201) |
| Flux SSE `/workshop/events` : `text/event-stream`, `X-Accel-Buffering: no`, pas de `Content-Encoding`, `tick` toutes les 15 s | OK en direct (pas derrière le frontal Google) |
| Endpoints SPARQL vers `169.254.169.254`, `metadata.google.internal`, `127.0.0.1`, `10.0.0.1`, `example.org` (hors liste) | enregistrés puis refusés au test d'appel : « appel sortant refusé par la protection des adresses » |
| `tests/test_netguard.py` (39) et tests `cloudrun / deploy / l53 / l39` (103) | passent, dont la somme au pire de `env.yaml` (1933 Mo sous 2048) |
| Mémoire du serveur après ce parcours | 163 Mo résidents (175 retenus dans le calcul) |
| Écritures du nouveau code | uniquement dans le dossier du projet sous `ONTOFORGE_DATA` (`workshop-board.json`, boîte de contributions, `workshop-seat.json`, `project.json`), via `store.write_file` (nom sans `/`, écriture atomique). Aucun `open`, `tempfile`, `subprocess` ou `/tmp` nouveau dans les 18 commits de L58 |
| Minuteurs de phase | calculés à partir d'horodatages enregistrés (`phase_started_at`, `elapsed_s`), pas de fil de fond : ils survivent à un redémarrage |
| Dépendances, `Dockerfile`, `constraints.txt`, `package-lock.json` | inchangés par L58 |

**Non vérifié (Docker Hub est refusé par le mandataire de cet environnement : `python:3.12-slim` et `node:22-alpine` ne sont pas téléchargeables).** L'image n'a donc **pas** été construite ici, ni le montage du bucket, ni Secret Manager, ni le passage du SSE par le frontal Google. La première vraie construction a lieu dans Cloud Build (environ 10 min) : si elle échoue, le message est dans le journal de construction (§5).

## 1. Plafonds de L58 (revue)

- Mémoire 2 Gio, `--max-instances 1` : **inchangé et nécessaire** (bus d'événements, tampon de 500 événements, présence, verrous, plume de l'atelier : en mémoire). Les minuteurs n'en dépendent pas. Après un redémarrage, les flux reçoivent `reset` et rechargent l'atelier.
- `--timeout 300` : inchangé ; les flux durent 240 s (`ONTOFORGE_WORKSHOP_STREAM_SECONDS`) puis `EventSource` se reconnecte avec `Last-Event-ID`.
- `--concurrency 120` : **ajouté par ce lot** à `deploy-demo.ps1`, à l'étape 5 du README et à `cloudbuild-trigger.yaml` (jusqu'ici seulement recommandé). Raison : 60 flux au plus (`ONTOFORGE_WORKSHOP_STREAMS_TOTAL`) sur les 80 requêtes simultanées par défaut laisseraient 20 places aux autres requêtes. L'option `--concurrency` existe dans `gcloud run services update` (vérifié dans l'aide locale de gcloud) ; la valeur maximale acceptée par Cloud Run reste **À VÉRIFIER** dans la documentation Google.
- Un onglet d'atelier ouvert garde l'instance éveillée (coût : instance facturée tant qu'un flux est ouvert). Limites par compte (4) et par projet (30) en place.
- Pas de nouvelle variable obligatoire dans `env.yaml` : les valeurs par défaut de l'atelier conviennent.

## 2. Avant de commencer

1. **Fusionner** `lot/L58-deploiement` dans `main` (après relecture par `w3c` ou `query`, `scout`, puis doc et humain), parce que `deploy-demo.ps1` fait `git pull --ff-only origin main`. Sans fusion, `main` n'a pas `--concurrency 120` : utiliser alors la commande manuelle du §4.2.
2. Installer le Google Cloud CLI, puis `gcloud auth login` (ouvre ton navigateur ; aucun identifiant ne transite par l'équipe d'agents).
3. Variables de la session (ne pas les mettre dans un fichier du dépôt) :

```powershell
$PROJECT = "gen-lang-client-0070486409"      # identifiant lu dans deploy-demo.ps1 ; à corriger si le projet a changé
$REGION  = "europe-west1"
$BUCKET  = "$PROJECT-ontoforge-data"
$SA      = "ontoforge-run@$PROJECT.iam.gserviceaccount.com"
gcloud config set project $PROJECT
gcloud auth list                              # contrôle : le bon compte est actif
```

4. Le service existe-t-il déjà ?

```powershell
gcloud run services describe ontoforge --region $REGION --format="value(status.url)"
```

   - Une adresse `https://…run.app` s'affiche : **va au §4 (mise à jour)**.
   - Erreur « not found » : **première installation, §3**.

5. Sauvegarde des données (recommandé avant toute mise à jour, L58 ajoute de nouveaux fichiers dans les projets) :

```powershell
gcloud storage rsync --recursive "gs://$BUCKET" "$env:USERPROFILE\ontoforge-sauvegarde-$(Get-Date -Format yyyyMMdd)"
```

## 3. Première installation

Suivre `deploy/cloudrun/README.md`, étapes 1 à 6, dans cet ordre (les commandes y sont complètes et testées par Jerem lors du premier déploiement) :

1. Étape 1 : activer les services (`gcloud services enable …`).
2. Étape 2 : dépôt d'images, bucket, compte de service `ontoforge-run`, rôle `roles/storage.objectUser` sur le bucket.
3. Étape 3 : **secrets**. Le mot de passe se saisit sans écho : `docker compose exec backend python -m ontoforge.auth hash --user jerem` (demande le mot de passe au clavier ; copier uniquement la ligne `jerem:$argon2id$…` produite dans `$env:TEMP\of-users.txt`, créé par `notepad`). La clé maître vient de `python -m ontoforge.auth secret` écrite dans un fichier temporaire. Supprimer les fichiers temporaires juste après (`Remove-Item`).
4. Étape 4 : construire l'image :

```powershell
$IMAGE = "$REGION-docker.pkg.dev/$PROJECT/ontoforge/ontoforge:l58-$(Get-Date -Format yyyyMMdd-HHmm)"
gcloud builds submit --config deploy/cloudrun/cloudbuild.yaml --substitutions "_IMAGE=$IMAGE"
```

5. Étape 5 : déployer (déjà complétée avec `--concurrency 120` dans le README de cette branche) :

```powershell
gcloud run deploy ontoforge `
  --image $IMAGE --region $REGION --service-account $SA `
  --allow-unauthenticated `
  --max-instances 1 --min-instances 0 --cpu 1 --memory 2Gi --port 8080 --timeout 300 --concurrency 120 `
  --set-secrets "ONTOFORGE_SECRET_KEY=ontoforge-secret-key:latest,ONTOFORGE_AUTH_USERS=ontoforge-auth-users:latest" `
  --env-vars-file deploy/cloudrun/env.yaml `
  --add-volume "mount-path=/data,type=cloud-storage,bucket=$BUCKET,mount-options=uid=10001;gid=10001"
```

   Si PowerShell interprète le `;` du montage, mettre l'argument entre apostrophes simples. Ajouter `--add-volume-mount` si gcloud le réclame (**À VÉRIFIER** : le README ne l'a pas besoin selon son dernier essai, la syntaxe de gcloud a évolué).
6. Étape 6 : domaine `ontoforge.ajlx.fr`. `gcloud domains verify ajlx.fr` (Search Console, chez toi), puis :

```powershell
gcloud beta run domain-mappings create --service ontoforge --domain ontoforge.ajlx.fr --region $REGION
gcloud beta run domain-mappings describe --domain ontoforge.ajlx.fr --region $REGION
```

   Chez le registraire d'`ajlx.fr`, créer l'enregistrement DNS demandé par la dernière commande (en général `CNAME ontoforge → ghs.googlehosted.com.`). Le certificat HTTPS arrive en 15 min à quelques heures : l'adresse `…run.app` fonctionne en attendant. Les manipulations chez le registraire sont les tiennes ; ne donne ni identifiant ni jeton à un agent.
7. Alerte de budget (recommandée) : console Facturation > Budgets et alertes > créer un budget avec seuils à 50 %, 90 % et 100 % ; ou `gcloud billing budgets create --billing-account=<ID> --display-name=ontoforge --budget-amount=20EUR --threshold-rule=percent=0.5 --threshold-rule=percent=0.9` (**À VÉRIFIER** : syntaxe et droits `billing.budgets`).

## 4. Mise à jour d'une instance existante

### 4.1 En une commande

```powershell
.\deploy\cloudrun\deploy-demo.ps1
```

(si PowerShell refuse : `powershell -ExecutionPolicy Bypass -File .\deploy\cloudrun\deploy-demo.ps1`). Le script fait `git pull --ff-only origin main`, construit l'image étiquetée `demo-AAAAMMJJ-HHMM`, puis `gcloud run services update` avec `--memory 2Gi --max-instances 1 --timeout 300 --concurrency 120`, `env.yaml` et les deux secrets. Les projets et comptes restent dans le bucket.

Être sur `main`, à jour et sans modification locale non voulue avant de lancer (le script tire `main` sans changer de branche).

### 4.2 À la main (si `main` n'a pas encore les changements, ou pour reprendre après un échec)

```powershell
$IMAGE = "$REGION-docker.pkg.dev/$PROJECT/ontoforge/ontoforge:l58-$(Get-Date -Format yyyyMMdd-HHmm)"
gcloud builds submit --config deploy/cloudrun/cloudbuild.yaml --substitutions "_IMAGE=$IMAGE"
gcloud run services update ontoforge --region $REGION --image $IMAGE `
  --memory 2Gi --max-instances 1 --timeout 300 --concurrency 120 `
  --env-vars-file deploy/cloudrun/env.yaml `
  --set-secrets "ONTOFORGE_SECRET_KEY=ontoforge-secret-key:latest,ONTOFORGE_AUTH_USERS=ontoforge-auth-users:latest"
```

Noter le nom de la révision précédente **avant** la mise à jour (utile au retour arrière, §6) :

```powershell
gcloud run revisions list --service ontoforge --region $REGION --limit 5
```

## 5. Vérifications après déploiement

```powershell
$URL = "https://ontoforge.ajlx.fr"           # ou l'adresse run.app tant que le DNS n'est pas prêt

# 1. Santé (doit répondre 200 sans connexion ; la première requête peut prendre 20 à 40 s : démarrage à froid)
Invoke-RestMethod "$URL/api/health"

# 2. L'authentification est exigée (attendu : 401)
curl.exe -s -o NUL -w "projets sans connexion : %{http_code}`n" "$URL/api/projects"
curl.exe -s -o NUL -w "atelier sans connexion : %{http_code}`n" "$URL/api/projects/x/workshop"

# 3. Réglages effectivement appliqués (noms seulement, aucune valeur de secret)
gcloud run services describe ontoforge --region $REGION --format="yaml(spec.template.spec.containers[0].env,spec.template.spec.containers[0].resources,spec.template.spec.containerConcurrency,spec.template.spec.timeoutSeconds,spec.template.metadata.annotations)"

# 4. Révision active et trafic
gcloud run services describe ontoforge --region $REGION --format="value(status.latestReadyRevisionName,status.traffic)"

# 5. Journaux récents (erreurs au démarrage, refus du montage, ONTOFORGE_EGRESS_ALLOW)
gcloud run services logs read ontoforge --region $REGION --limit 50
```

Attendu au point 3 : `ONTOFORGE_SECRET_KEY` et `ONTOFORGE_AUTH_USERS` avec `secretKeyRef` ; `ONTOFORGE_SHACL_MEMORY_MB: 320`, `ONTOFORGE_LOCAL_STORE_SLOTS: 1`, `ONTOFORGE_LOCAL_STORE_TOTAL_MB: 64` ; `memory: 2Gi` ; `containerConcurrency: 120` ; `timeoutSeconds: 300` ; `autoscaling.knative.dev/maxScale: '1'`.

À ouvrir dans le navigateur (à ton poste) :

1. `https://ontoforge.ajlx.fr` : la page de connexion (Krakie) s'affiche ; mauvais mot de passe refusé ; connexion avec `jerem` réussie. Cadenas HTTPS valide.
2. Les projets existants sont toujours là (preuve que le bucket est bien monté, sinon la liste est vide et les écritures échouent).
3. Créer un projet d'essai, puis l'atelier Data Therapy : prendre la plume, créer une séance, ajouter un terme au glossaire, une note sur le mur, ouvrir une fiche de règle, la matrice des sources.
4. **Flux en direct à travers le frontal de Google** (seul point jamais vérifié en ligne) : ouvrir l'atelier dans deux onglets (ou un second navigateur, compte différent) ; une note ajoutée dans l'un doit apparaître dans l'autre en moins de 2 s. Outils de développement (F12) > Réseau : la requête `events` reste ouverte, type `eventsource`, et des `tick` arrivent toutes les 15 s. Après 4 min, elle se referme et se rouvre seule (attendu). Si les événements arrivent par paquets ou avec retard, le frontal met le flux en mémoire tampon : le sondage court de secours (`?poll=1`) prend le relais ; noter le constat au journal.
5. Après la séance d'essai, ouvrir la console Cloud Storage : le dossier du projet contient `workshop-board.json` (preuve que l'écriture passe par le bucket).
6. Supprimer le projet d'essai.
7. Contrôle de la protection SSRF en ligne : Réglages > endpoints SPARQL, ajouter `http://169.254.169.254/` puis « Tester » : le message doit dire que l'appel sortant est refusé.
8. Facturation : une alerte de budget existe (§3, point 7).

Contrôles de sécurité à faire une fois : `gcloud secrets versions list ontoforge-auth-users` (la version existe, aucune valeur affichée) ; `gcloud run services get-iam-policy ontoforge --region $REGION` (seul `allUsers` en `run.invoker`, voulu ; l'application impose sa connexion).

## 6. Retour arrière

```powershell
gcloud run revisions list --service ontoforge --region $REGION                 # repérer la révision précédente
gcloud run services update-traffic ontoforge --region $REGION --to-revisions=<nom-de-la-révision>=100
# plus tard, pour suivre de nouveau la dernière révision :
gcloud run services update-traffic ontoforge --region $REGION --to-latest
```

- Le retour est immédiat, sans reconstruction. Il ne défait **pas** les données : les fichiers que L58 a écrits dans le bucket restent (`workshop-board.json`, champs ajoutés à `project.json`). Que l'ancienne révision les ignore sans erreur est **À VÉRIFIER** ; c'est pourquoi la sauvegarde du §2 (point 5) est demandée avant la première mise à jour L58. Restauration : `gcloud storage rsync --recursive "<dossier de sauvegarde>" "gs://$BUCKET"` (attention : sans `--delete-unmatched-destination-objects`, elle n'efface rien).
- Si les secrets ont changé entre-temps, l'ancienne révision garde la version de secret qu'elle référençait (`:latest` est résolu au démarrage de l'instance : **À VÉRIFIER**).
- Arrêt complet de la démo : `gcloud run services delete ontoforge --region $REGION` (bucket et secrets restent).

## 7. Si ça ne marche pas

| Symptôme | Piste |
|---|---|
| Construction en échec | `gcloud builds list --limit 3`, puis `gcloud builds log <ID>` ; aucune dépendance n'a changé dans L58, l'échec viendrait de l'environnement (réseau, quota, compte) |
| Le service ne démarre pas, « ONTOFORGE_EGRESS_ALLOW est requise » | `env.yaml` n'a pas été appliqué : refaire la commande avec `--env-vars-file` |
| Connexion impossible, 401 permanent | secret `ontoforge-auth-users` absent ou mal formé (guillemets, retour à la ligne) ; ajouter une version propre puis redéployer |
| Projets vides, erreurs d'écriture | montage `/data` : option `uid=10001;gid=10001` oubliée, ou rôle `storage.objectUser` manquant sur le bucket |
| 429 `too_many_streams` ou lenteurs | trop d'onglets ouverts : 4 flux par compte, 30 par projet, 60 au total |
| 503 `Retry-After` sur un calcul | une seule place par famille de calcul, voulu (une instance, 2 Gio) |
| Instance arrêtée sous charge (« memory limit exceeded » dans les journaux) | ne pas relever les plafonds de `env.yaml` sans refaire la somme (`test_b13_cloudrun_env_sum_at_worst_fits_in_2_gib`) |

## 8. Points À VÉRIFIER (rien n'est confirmé en ligne)

1. Image jamais construite avec Docker ici (Docker Hub refusé) : la première construction Cloud Build est le vrai test.
2. Valeur maximale de `--concurrency` et comportement des flux longs derrière le frontal de Google (documentation Cloud Run) ; événements sans retard à travers ce frontal (recette du §5, point 4).
3. Python 3.12 de l'image contre 3.13 de l'essai local, sur les versions épinglées de `constraints.txt`.
4. Syntaxe exacte de `--add-volume` / `--add-volume-mount` selon la version de gcloud installée ; échappement du `;` dans PowerShell.
5. `--env-vars-file` conserve-t-il les variables issues de Secret Manager ? Le script redonne les deux secrets pour ne pas dépendre de la réponse.
6. Compatibilité de l'ancienne révision avec les fichiers écrits par L58 (retour arrière).
7. Alerte de budget : syntaxe `gcloud billing budgets` et droits.
8. Bucket monté (latence d'écriture, atomicité du renommage de `_atomic_write` sur le montage FUSE) : le code écrit par fichier temporaire puis renommage, non éprouvé sur ce montage pour les nouveaux fichiers de L58 ; à surveiller si un fichier annexe apparaît vide ou en double.
9. Coût : un flux ouvert garde l'instance facturée ; surveiller la facture après la première séance réelle.
