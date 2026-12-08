# Évaluation des sources : corpus NotebookLM « Semantic approach »

Auteur : agent `sources` (analyste de corpus). Date : 7 déc. 2026. Rapport associé : [rapport.md](rapport.md).

## Inventaire

- Origine : export Google Takeout d'un carnet NotebookLM, dossier `Sources`. 102 fichiers, soit 51 sources (un `.html` et un `metadata.json` chacune). Toutes ont été ajoutées au carnet entre le 24 sept. et le 24 oct. 2025.
- Les métadonnées donnent le titre et le type d'origine (PDF, URL, vidéo YouTube, Markdown), mais **aucune URL** : l'origine web est déduite du contenu de la page.
- Types d'origine : 22 PDF, 15 pages web, 7 vidéos YouTube (transcriptions), 3 notes Markdown générées dans NotebookLM, 4 normes W3C au format web.
- Travail fait sur des copies (dossier de travail de la session). Les originaux du poste de Jerem n'ont pas été modifiés.

**Écartés ou à part :**

| Fichier | Motif |
|---|---|
| `graph de connaissance - raisonnement et apprentissage.pdf` | Doublon exact de `ESIA-2023-Adrien-Coulet.pdf` (même texte, même empreinte). |
| `Ashleigh Faith - YouTube` | Page vide : seul le pied de page YouTube a été exporté. |
| `ISRRM.pdf` | Une seule image (diagramme d'ontologie de risque cyber), sans texte. Document de contexte client : regardé, non exploité ici. |
| `GitHub - bragai_bRAG-langchain…` | Hors sujet (tutoriel RAG générique). |
| `Ontotext`, `Linked Data … Sparna`, `Knowledge graphs on the rise…` | Pages d'accueil ou billets commerciaux, sans contenu technique. |
| `documentation.eccenca.com` | Menu de navigation seulement (index des pages). |
| `[2303.13948] …arXiv` | Page de résumé seulement : l'article n'est pas dans le corpus. |
| Trois notes Markdown (`Glossaire Détaillé…`, `Graphes de Propriétés vs Graphes de Connaissance…`, `organisation en modules`) | Synthèses générées par NotebookLM à partir des autres sources. Ce sont des sources dérivées : elles ne prouvent rien par elles-mêmes. |

**Documents de contexte client.** Trois fichiers (S04, S42, S27) et le destinataire de S32 relèvent d'un contexte client. Leur nom est masqué ou abrégé ci-dessous et aucun nom d'entreprise, de projet ou de personne n'en est repris. Les idées réutilisables sont reformulées en termes génériques.

## Légende des notes (0 à 3)

- **Autorité** : 3 = norme ou travail académique relu ; 2 = cours, formateur ou consultant reconnu ; 1 = blog, vidéo ou billet d'opinion ; 0 = texte généré ou sans auteur.
- **Actualité** : 3 = version en vigueur, moins d'un an ; 2 = encore valable ; 1 = daté ou remplacé par une version plus récente ; 0 = obsolète.
- **Pertinence** pour OntoForge (conception, transposition vers Curiosity et Neo4j, SHACL, atelier Data Therapy) : 3 = au cœur ; 0 = hors sujet.
- **Actionnabilité** : 3 = on en tire directement une règle, un écran ou un test ; 0 = rien.
- **Recouvrement** avec l'existant d'OntoForge : 3 = déjà couvert ; 0 = entièrement neuf. *Une note basse est donc une bonne nouvelle quand la pertinence est haute.*
- **Risque** : 3 = élevé (document confidentiel, affirmation fausse ou commerciale) ; 0 = aucun.

## Tableau

| Id | Source (nom de fichier) | Type, auteur, date | Aut. | Act. | Pert. | Action. | Recouv. | Risque | Justification en une phrase |
|---|---|---|---|---|---|---|---|---|---|
| S01 | [2303.13948] Knowledge Graphs_ Opportunities and Challenges | Résumé arXiv, 2023 | 2 | 1 | 0 | 0 | 1 | 1 | Revue générale (plongements, complétion) ; seul le résumé est présent. |
| S02 | 0- Qu_est-ce qu_une ontologie.pdf | Cours universitaire (X. Aimé), non daté | 2 | 1 | 2 | 1 | 2 | 1 | Ontologie = vision d'un groupe dans un contexte, méthodes (Methontology), ontologies de haut niveau ; utile pour cadrer l'atelier. |
| S03 | 10 WebProtege Tips You May Not Know | Vidéo (A. Faith) | 1 | 2 | 1 | 1 | 2 | 1 | Collaboration, notes par entité, affichage par `skos:prefLabel` ; rejoint P-18. |
| S04 | Taxinomie (préfixe masqué) - 20220923.pdf | Cours (X. Aimé), sept. 2022, contexte client | 2 | 1 | 2 | 3 | 2 | 1 | Cinq étapes pour bâtir une taxinomie et dix règles de qualité vérifiables (au moins deux enfants, un seul terme préféré par langue…). |
| S05 | 6- Consruire des ontologies avec Protgégé 5.pdf | Cours (X. Aimé) | 2 | 1 | 1 | 1 | 3 | 1 | En-tête d'ontologie, Dublin Core, SKOS, imports : déjà couvert par L49. |
| S06 | 6.1- … Créer des concepts.pdf | Cours (X. Aimé) | 2 | 1 | 2 | 1 | 3 | 1 | Disjonctions, libellés, `prefLabel`/`altLabel`, fiche de concept ; « l'IRI est une référence, pas un terme ». |
| S07 | 6.2- … Créer des relations.pdf | Cours (X. Aimé) citant le catalogue OOPS! | 2 | 1 | 3 | 3 | 2 | 1 | Quinze pièges OOPS! sur les relations, dont plusieurs détectables et absents du lint (P25, P26, P05). |
| S08 | 6.3- … Créer des propriétés.pdf | Cours (X. Aimé) | 2 | 1 | 2 | 2 | 3 | 1 | Facettes de types (`xsd:integer[>100]`, motif, longueur) ; D09 les couvre déjà. |
| S09 | 6.4- … Créer des restrictions.pdf | Cours (X. Aimé) | 2 | 1 | 3 | 2 | 2 | 1 | Monde ouvert, axiome de clôture `some` + `only` : motif fréquent que le moteur pourrait reconnaître comme « cibles autorisées ». |
| S10 | 6.6 - … Rappels sur l_utilisation du raisonneur.pdf | Cours (X. Aimé) | 2 | 1 | 2 | 2 | 2 | 1 | Classification, causes typiques d'insatisfiabilité (`and`/`or` confondus, fonctionnelle utilisée deux fois) : matière pour les explications de P-28. |
| S11 | 8- L_industrialisation.pdf | Cours (X. Aimé) | 2 | 1 | 2 | 1 | 2 | 1 | Cycle de vie, tickets, rôles de gouvernance, protection ; classe tout ajout comme mise à jour majeure. |
| S12 | Ashleigh Faith - YouTube | Page vide | 0 | 0 | 0 | 0 | 0 | 0 | Rien d'exportable. |
| S13 | Automating Taxonomy and Ontology Data Governance… | Vidéo (H. Hedden, démonstration d'un éditeur commercial), 2023 | 2 | 2 | 2 | 3 | 1 | 2 | Contrôles qualité réglables par règle : ignorer, signaler, bloquer ; contrôles SKOS (conflits de relations, libellés partagés). |
| S14 | Blog — The Knowledge Graph Guys | Liste de billets (consultant), 2024-2025 | 1 | 2 | 1 | 0 | 1 | 2 | Accroches d'opinion (« l'ontologie, votre propriété intellectuelle ») ; rien de technique. |
| S15 | cours OWL_2019_avec_regles_et_instances_propriétés.pdf | Cours universitaire (J. Dibie), 2019 | 2 | 1 | 2 | 2 | 3 | 1 | OWL complet avec exemples ; mentionne les règles SWRL, qu'OntoForge ne traite pas. |
| S16 | Cours5-MRC-Ontologies.pdf | Cours universitaire (T. Hamon), 2023 | 2 | 2 | 1 | 1 | 3 | 1 | Logiques de description et méthodes ; fond théorique sans apport produit. |
| S17 | Data Therapy & Using Ontologies To Translate Business Rules For Devs | Vidéo, entretien avec une ontologue en entreprise | 1 | 1 | 3 | 2 | 2 | 1 | Origine publique du terme « Data Therapy » : termes, regroupements, puis relations ; propriétaire nommé (personne et équipe) pour chaque vocabulaire. |
| S18 | Des graphes de propriétés aux graphes de connaissances | Thèse de doctorat (J. Bruyat, INSA Lyon), 2024 | 3 | 2 | 2 | 2 | 1 | 0 | Interopérabilité PG vers RDF, conversions réversibles prouvées, critique de n10s ; utile pour la rétro-ingénierie (P-15). |
| S19 | documentation.eccenca.com | Documentation commerciale (menu seul) | 2 | 1 | 1 | 1 | 1 | 2 | Pistes seulement : génération de shapes depuis les données, export vers Neo4j, annotations de triplets. |
| S20 | ESIA-2023-Adrien-Coulet.pdf | Cours (Inria), 2023 | 3 | 2 | 2 | 1 | 2 | 1 | Comparaison PG et RDF claire ; affirme qu'il n'existe pas de langage de requête standard pour les PG, ce que GQL (ISO, 2024) a rendu faux. |
| S21 | From Property Graph, to RDF, to Relational Database- Starting Out | Vidéo (A. Faith) | 1 | 1 | 2 | 1 | 3 | 2 | Bonne intuition pédagogique, mais affirme qu'une relation RDF ne peut pas porter de valeur (RDF-star et RDF 1.2 le permettent). |
| S22 | GitHub - bragai_bRAG-langchain… | Dépôt de tutoriels RAG | 1 | 2 | 0 | 0 | 0 | 1 | Hors sujet. |
| S23 | GitHub - w3c-cg_awesome-semantic-shapes… | Liste du groupe communautaire W3C, 2025 | 2 | 3 | 3 | 3 | 1 | 1 | Carte des outils SHACL : OWL vers SHACL ouvert, semi-fermé ou fermé ; extraction de shapes depuis les données ; DCTAP (profils en tableur) ; formulaires. |
| S24 | Glossaire Détaillé des Graphes de Connaissance… | Synthèse générée par NotebookLM | 0 | 2 | 2 | 1 | 2 | 2 | Glossaire utile pour la documentation ou l'atelier, mais dérivé des autres sources. |
| S25 | graph de connaissance - raisonnement et apprentissage.pdf | Doublon de S20 | – | – | – | – | – | – | Doublon exact. |
| S26 | Graphes de Propriétés vs Graphes de Connaissance… | Synthèse générée par NotebookLM | 0 | 2 | 1 | 0 | 3 | 2 | Résumé de S20 et S21, sans apport. |
| S27 | ISRRM.pdf | Image seule, contexte client | – | – | 1 | 0 | – | 3 | Diagramme interne ; confidentiel, non exploité. |
| S28 | Knowledge graphs on the rise… | Billet d'éditeur, 2024 | 1 | 2 | 0 | 0 | 0 | 2 | Marketing autour d'un rapport d'analyste. |
| S29 | Linked Data … Sparna | Page d'accueil d'un cabinet | 1 | 2 | 1 | 0 | 0 | 1 | Pointeurs (Sparnatural, graphes pilotés par SHACL). |
| S30 | Most Popular Knowledge Graph Visualization Types… | Vidéo (A. Faith) | 1 | 1 | 1 | 1 | 2 | 1 | Échelles micro, local, global et accessibilité des couleurs ; rejoint P-32. |
| S31 | Ontologie et Knowledge Graph - DASSIGNIES Avocat | Billet, 2023 | 1 | 1 | 1 | 0 | 3 | 1 | Introduction générale ; limites de la génération automatique d'ontologies. |
| S32 | Ontology best practices guide v1.0 .pdf | Guide, 23 oct. 2023, destinataire masqué | 2 | 2 | 3 | 3 | 2 | 2 | Fiche d'entité, justification des caractéristiques, critères qualité, tests de non-régression, SemVer ; classe l'ajout de concept en majeure (contraire à D-L49-03). |
| S33 | Ontotext | Page d'accueil d'éditeur | 1 | 2 | 0 | 0 | 0 | 2 | Marketing. |
| S34 | organisation en modules | Synthèse générée par NotebookLM | 0 | 2 | 2 | 1 | 2 | 2 | Plan de formation en cinq modules, dérivé des autres sources. |
| S35 | RDF - Semantic Web Standards | Page wiki du W3C | 2 | 1 | 1 | 0 | 3 | 0 | Portail, sans contenu propre. |
| S36 | RDF 1.1 Concepts and Abstract Syntax | Recommandation W3C, 2014 | 3 | 1 | 2 | 1 | 3 | 0 | Référence pour littéraux, langues, Skolem ; RDF 1.2 est candidate à la recommandation depuis avril 2026. |
| S37 | RDF 1.1 Semantics | Recommandation W3C, 2014 | 3 | 1 | 2 | 0 | 3 | 0 | Base des pièges rdfs2/rdfs3 déjà codés (O21, D12). |
| S38 | rdf-structure-turtle.pdf | Cours (T. Francart), CC BY-SA | 2 | 1 | 1 | 0 | 3 | 0 | Initiation RDF et Turtle. |
| S39 | REC-owl2-direct-semantics-20121211.pdf | Recommandation W3C, 2012 | 3 | 2 | 1 | 0 | 3 | 0 | Sémantique formelle ; rien à en tirer directement. |
| S40 | REC-owl2-profiles-20121211.pdf | Recommandation W3C, 2012 | 3 | 2 | 2 | 2 | 2 | 0 | Les règles OWL 2 RL (prp-trp, prp-spo1, prp-inv1, cax-sco…) donnent une référence normative à chaque matérialisation du moteur. |
| S41 | REC-owl2-rdf-based-semantics-20121211.pdf | Recommandation W3C, 2012 | 3 | 2 | 1 | 0 | 3 | 0 | Sommaire seulement ; aucun besoin pour OntoForge. |
| S42 | Reco_modelisation_ontologie (suffixe masqué).pdf | Note de recommandations d'un consultant, nov. 2023, contexte client | 2 | 2 | 3 | 3 | 1 | 3 | La source la plus utile : union en domaine comme signal d'alerte, couches « tel quel » et extension, SHACL à plat, listes de référence cachées, documentation du mapping. Confidentielle. |
| S43 | SHACL 1.2 Core | Brouillon W3C du 1er sept. 2025 | 3 | 1 | 3 | 2 | 1 | 2 | `sh:reifierShape`, contraintes de liste, `sh:closed sh:ByTypes`, sous-classes lues dans le graphe des shapes ; brouillon plus ancien que celui suivi par la veille (02/11/2026). |
| S44 | SHACL-v5-en.pdf | Formation (T. Francart) | 2 | 2 | 3 | 3 | 2 | 1 | Frontière OWL / SHACL et typologie des règles : structurelle ou métier, sur une source seule ou en contexte du graphe. |
| S45 | Shapes Constraint Language (SHACL) | Recommandation W3C, 2017 | 3 | 2 | 3 | 2 | 3 | 0 | Déjà très couvert ; `sh:languageIn` et `sh:uniqueLang` sont lus à l'import mais pas utilisés par le moteur. |
| S46 | SPARQL 1.1 Overview | Recommandation W3C, 2013 | 3 | 1 | 1 | 0 | 3 | 0 | Vue d'ensemble ; SPARQL 1.2 en brouillon. |
| S47 | SPARQL 1.1 Query Language | Recommandation W3C, 2013 | 3 | 2 | 2 | 0 | 3 | 0 | Chemins de propriétés et jeux de données (§13) déjà traités (D-L19-01). |
| S48 | Techniques for Updating Knowledge Graph & Ontology Data Models | Vidéo (A. Faith) | 1 | 2 | 2 | 2 | 2 | 1 | Versions complètes, par sous-graphe, par nœud ; copie de travail et production ; un libellé utilisé comme identifiant rend tout renommage cassant. |
| S49 | TP Introduction aux ontologies RDFS OWL inferences.pdf | Support de formation (J.-B. Pressac, CNRS), 2020, CC BY | 2 | 1 | 1 | 0 | 3 | 0 | Initiation ; rien de neuf. |
| S50 | What is an Instance in an Ontology or Knowledge Graph_ w_Examples | Vidéo (A. Faith) | 1 | 2 | 2 | 2 | 2 | 1 | Classe ou individu : se décide d'après les questions posées au graphe ; complète la question « passeport ou tampon ». |
| S51 | What_s the Difference Between an Ontology and a Knowledge Graph_ | Billet de cabinet de conseil, 2020 | 1 | 1 | 1 | 0 | 3 | 1 | Ontologie + données = graphe de connaissances ; introduction. |

## Lecture

- Lues en entier : toutes les sources de moins de 80 000 caractères (S02 à S17, S19 à S24, S26, S28 à S34, S38, S42, S44, S48 à S51).
- Normes longues, lues par sommaire et sections utiles : S36 (littéraux, Skolem), S37 (rdfs2, rdfs3), S40 (tables OWL 2 RL), S43 (§1.5, §2.1.3.3, §5.3, §6.4 à §6.9), S45 (sommaire), S47 (sommaire). S39 et S41 : sommaire seulement. S46 : en-tête.
- Thèse S18 : résumé substantiel, chapitre 1 et état de l'art (§2.1, §2.2) lus ; chapitres 3 à 7 (définitions formelles, preuves, outil Shacled Turtle) non lus ; 19 figures non regardées.
