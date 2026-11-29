# L54 : clôture (29/11/2026)

**Livré.**
- Trois nouveaux agents : webmaster (`web`, Opus), community manager (`cm`, Sonnet), éditorialiste (`edito`, Sonnet). Leurs échanges sont dans `journal/L54/echanges-site.md`.
- Site vitrine statique dans `site/`, généré sans dépendance par `site/_src/build.mjs`.
  - Anglais à la racine, français sous `/fr/`, 16 pages, clair et sombre.
  - Style sobre inspiré de curiosity.ai, sans rien copier.
  - Promesse « Model your data, from ontology to property graph ».
  - Krakie très limitée : 5 questions, réponses écrites à l'avance, rien d'envoyé.
  - Aucun traceur ni ressource tierce, `noindex` tant que `SITE_URL` est vide.
- Ligne éditoriale, codes du web, calendrier de 39 publications sur 9 semaines (LinkedIn et Instagram d'abord, anglais d'abord), voix, manifeste, trois plans et un premier article : tout est dans `docs/editorial/`. Rien n'est publié.
- Visuels réseaux « Krakie explains » et captures, en 1080×1350 et 1080×1920 : `journal/L54/site/social/`.
- Skills : `skills/site-vitrine-sobre`, `skills/ligne-editoriale-calendrier`.

**Décisions de Jerem.** D-L54-01 (agents et site), D-L54-02 (modélisation mise en avant, licence et dépôt reportés), D-L54-03 (simplicité, anglais d'abord pour la communication), D-L55-04 (l'appli reste bilingue).

**Relectures.**
- Site : edito OK, devfront OK, secu OK en it1 ; cm KO en it1 (adresses absolues, captures mobiles) puis OK en it2 ; mobile KO en it1 (en-tête FR, zones sûres des stories, visuels avec capture) puis OK en it2.
- Documentaliste : `doc-ok.md`. Humaniseur : `humaniseur.md`.

**Vérification.** Recette `capture.mjs it4` verte : 16 pages, 400 et 1440 px, clair et sombre, en-tête de 768 à 1024 px, CSP sans erreur, aucune requête tierce. Suite backend : 1724 réussis.

**Reste ouvert, à décider par Jerem.**
- Licence du code (aucune pour l'instant).
- Compte GitHub dédié OntoForge et dépôt public avant la mise en ligne.
- Hébergement et `SITE_URL`, adresses en dossiers.
- Adresse de contact, comptes LinkedIn et Instagram.
- Règle de publication en français (11 publications sur 39).
- `docs/skills-inventaire.md` à compléter avec les deux skills.
