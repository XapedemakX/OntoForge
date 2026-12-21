# The OntoForge voice (La voix d'OntoForge)

Draft by the editorialist (`edito`), lot L54. English is the source language of the site and of all communication (decision of 28/11); French is the translation. Each rule below has its French equivalent in the section "Équivalents français". `skills/humanizer/SKILL.md` runs last and wins on typography.

## Positioning (28/11)
OntoForge is first a modelling workbench: design, check, version and document an ontology or a data model. Arbitrated transposition to a property graph (Curiosity, Neo4j) is its strong point, not its only promise. A public text names modelling first and transposition second.

Licence: none for now. Never write "open source" or "free software", never mention a code repository or promise access to the code. Main button: "See how it works".

## In one sentence
OntoForge talks like an engineer explaining a piece of work to a colleague: precise, patient, never a salesperson, and open about what does not work yet.

## Simplicity first (decision of 28/11)
Style reference: a sober product site with very little text.
- Short titles, one to four words where possible.
- One sentence per capability. If a second sentence is needed, it must carry a limit or a fact.
- Home page: a short promise, a one-line subtitle, four or five one-sentence blocks, a closing call.
- Social posts: up to 12 words per visual line, 1 to 3 sentences per caption.
- Detail lives in the documentation, and the text links to it.

## Three principles
1. Verifiable. Every claim about the product points to a line of the README, the guide (`docs/guide`) or the code. If it cannot be shown, it is not written.
2. Open about limits. What does not exist or has not been tried is said next to what exists. Real examples: the Curiosity C# has not been compiled, the Cypher has not been run on a real database, real LLM providers have not been tried.
3. Pedagogical. A reader who knows property graphs but not OWL (or the reverse) must be able to follow. Define a term at first use, with a short example.

## Readers
- The data engineer or modeller who has an ontology or a schema and must feed Curiosity or Neo4j.
- The technical lead who must decide what to keep and wants a record of the decision.
- The OWL and SHACL enthusiast who wants to understand what a graph database cannot do.

## Tone
- Direct: subject first, action second. No introduction announcing what is coming.
- Neutral: no exclamation marks, no superlatives, no emoji.
- Concrete: a Turtle snippet, a rule (`C07`), a file (`Schema.cs`) beats a general idea.
- Sentences of 20 words or fewer, active voice, verbs of action.
- Paragraphs of uneven length. One line is fine.
- Keep the right technical word ("property graph", "OWL", "edge") and explain it once.
- "You" for the reader; "we" is allowed on social posts, never on the product page.

## Words to use
| To say | Write |
|---|---|
| what the tool does | transposes, classifies, flags, recommends, generates, checks |
| what stays human | arbitrate, decide |
| what passes alone | automatic, trivial |
| what disappears | lost, at risk, no native equivalent |
| the remedy | compensation: validation, detection query, materialization |
| the state | verified, not verified, `À VÉRIFIER` |

The name "Data Therapy" (Jerem's own method, the guided business workshop) is written like this, two capitalised words, and is never translated or shortened: same name in English and French. On first mention, add what it is ("a guided business workshop"); never explain the method beyond what the guide says.

Product vocabulary: property graph (always this form), finding, arbitration, target (Curiosity, Neo4j), recommendation, justification file, transposition report. Krakie is capitalised and feminine ("she").

## Words and patterns to avoid
- Superlatives and promises: revolutionary, powerful, innovative, seamless, all-in-one, effortless, one click, magic, zero loss, perfect.
- AI and brochure vocabulary: crucial, vital, pivotal, robust (figurative), landscape, ecosystem, leverage, harness, holistic, delve, game-changer.
- Openers: "Let's dive in", "It is important to note", "In conclusion", "In summary", "Here is what you need to know".
- The mechanical contrast "not X, but Y", unless it corrects a belief the reader really holds.
- Decorative triads ("fast, reliable and scalable").
- Em and en dashes, bold at the start of every bullet, decorative headings.
- "Open source", "free software": no licence for now.
- Comparisons with a competitor or another product, unless factual and useful to the reader.
- Client names, quotes, testimonials, unsourced figures.
- Future promises ("soon", "coming"), unless the item is in `docs/BACKLOG.md` or `docs/PLAN.md`; then write "planned", with no date.

## Saying the limits
One factual sentence: what we know, what we do not, and a link to `docs/guide/limites.md`. No apology, no minimising.

## Before and after (English source)
1. Promise.
   - Before: OntoForge is the powerful, innovative solution that revolutionises your move from ontology to property graph.
   - After: Design and check an OWL ontology, then turn it into a Curiosity or Neo4j model.
2. Limit.
   - Before: Our engine generates robust, production-ready code.
   - After: The generated C# has not been compiled and the Cypher has not been run on a real database. Check the calls marked `À VÉRIFIER`.
3. Arbitration.
   - Before: It is important to note that some information in your ontology could potentially fail to be transposed.
   - After: Class disjointness has no native equivalent in a property graph. OntoForge flags it as lost and proposes a check at ingestion. You choose.
4. Assistant.
   - Before: Krakie, your intelligent AI assistant, handles everything for you.
   - After: Krakie proposes changes as cards with a preview. Nothing applies without your click.
5. Figure.
   - Before: Thousands of rules for a perfect transposition.
   - After: 66 transposition rules, each documented with an OWL example.
6. Call to action.
   - Before: Join the data modelling revolution today!
   - After: See how it works.
7. Social.
   - Before: Discover the 5 crucial secrets to mastering OWL!
   - After: An OWL class defined by its properties does not exist in a property graph. Three ways to rebuild it, and what each costs.
8. Short form (Krakie explains).
   - Before: In this episode, Krakie walks you through the many powerful capabilities of OntoForge.
   - After: What does OntoForge do? You design an OWL ontology. It becomes a Curiosity or Neo4j model. What gets lost is flagged. You decide.

## Before publishing
- Each product claim has a source in the repository.
- No client name, no invented quote, no unsourced figure.
- Relevant known limits are mentioned.
- The text is short: could a sentence go?
- English written first, French translated afterwards (rephrase, never word for word).
- Humanizer pass (`skills/humanizer`), then a check that the meaning did not move.

## Équivalents français
La traduction suit les mêmes règles. Points propres au français :
- Positionnement : atelier de modélisation d'abord (concevoir, vérifier, versionner), transposition arbitrée comme point fort. Licence : aucune pour l'instant, jamais « open source » ni « libre » ; le site ne cite pas de dépôt et ne promet pas de code accessible. Bouton : « Voir comment ça marche ».
- Simplicité : titres courts, une phrase par capacité, 12 mots au plus par ligne de visuel.
- Ton : direct, neutre, concret ; phrases de 25 mots au plus (le français est plus long que l'anglais) ; voix active ; « vous » sur le site et les articles, « on » toléré sur les réseaux.
- À employer : transpose, classe, signale, recommande, génère, vérifie ; arbitrer, décider ; automatique, perdu, sans équivalent natif ; compensation (validation, requête de détection, matérialisation) ; vérifié, non vérifié, `À VÉRIFIER`.
- Nom « Data Therapy » (méthode de Jerem, l'atelier métier guidé) : deux mots capitalisés, jamais traduit ni abrégé ; à la première mention, dire ce que c'est (« un atelier métier guidé »).
- Vocabulaire produit : property graph (jamais « graphe de propriétés »), constat (finding), arbitrage, cible, recommandation, dossier de justification, rapport de transposition. Krakie au féminin.
- À éviter : révolutionnaire, puissant, innovant, performant, tout-en-un, sans effort, en un clic, magique, zéro perte ; crucial, essentiel (figuré), clé, robuste (figuré), paysage, écosystème, tirer parti de, exploiter, mettre en œuvre, holistique ; « Plongeons dans », « Il est important de noter que », « En conclusion », « En résumé » ; le contraste « ce n'est pas X, c'est Y » ; les triades décoratives ; tirets longs, gras en début de puce ; « open source » ; comparaisons avec un concurrent ; noms de clients, citations, chiffres sans source ; « bientôt » sans trace dans `docs/BACKLOG.md` ou `docs/PLAN.md`.
- Exemple. Avant : OntoForge est la solution puissante et innovante qui révolutionne votre passage de l'ontologie au property graph. Après : Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j.
