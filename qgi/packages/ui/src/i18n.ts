/**
 * Messages de l'interface (clés `qgi.*`), français et anglais livrés avec le composant. Un hôte peut fournir un adaptateur `I18n`
 * (`config.providers.i18n`) : sa traduction est essayée d'abord, le catalogue livré sert de repli. Les paramètres sont insérés
 * comme TEXTE (le rendu React échappe tout) ; un paramètre absent laisse la marque `{nom}` visible.
 */
import type { I18nAdapter } from './adapters.js'

export type Translate = (key: string, params?: Record<string, string | number>) => string

const fr: Record<string, string> = {
  'qgi.start': '{a}, {b}, {c}… Choisis une classe, puis suis les relations pour préciser ta question.',
  'qgi.loading': 'Chargement du vocabulaire…',
  // L99 : initialisation depuis un endpoint
  'qgi.init.title': "Préparation de la recherche",
  'qgi.init.sub': "QGI lit le schéma et un échantillon des données de la source. Rien n’est modifié.",
  'qgi.init.step.connect': "Connexion à la source",
  'qgi.init.step.classes': "Classes",
  'qgi.init.step.properties': "Relations et attributs",
  'qgi.init.step.usage': "Usage réel dans les données",
  'qgi.init.step.labels': "Libellés",
  'qgi.init.step.values': "Listes de valeurs",
  'qgi.init.step.build': "Configuration",
  'qgi.init.warn.step-failed': "{step} : une lecture a échoué ({n}), la recherche fonctionne sans.",
  'qgi.init.warn.classes-truncated': "Beaucoup de classes ({n}) : seules les plus utilisées sont proposées.",
  'qgi.init.warn.properties-truncated': "Beaucoup de propriétés ({n}) : une partie seulement est proposée.",
  'qgi.init.warn.usage-partial': "Usage observé sur un échantillon ({n} classes lues) : certaines relations rares peuvent manquer.",
  'qgi.init.warn.counts-missing': "La source n’a pas pu compter les individus.",
  'qgi.init.warn.no-instances': "Aucun individu typé trouvé : seul le schéma est connu.",
  'qgi.init.warn.no-declared-schema': "Aucun schéma déclaré : classes et relations sont déduites des données.",
  'qgi.init.warn.time-budget': "Source lente : l’étape « {step} » a été écourtée.",
  'qgi.init.warn.labels-missing': "{n} classe(s) sans libellé : leur nom technique est affiché.",
  'qgi.src.line': "{c} classes, {r} relations, {a} attributs",
  'qgi.src.instances': "{n} individus typés dans la source.",
  'qgi.src.read': "Lue le {d}.",
  'qgi.src.reread': "Relire la source",
  'qgi.err.init.endpoint': "L’adresse de la source n’est pas utilisable.",
  'qgi.err.init.endpoint.help': "Vérifiez que c’est une adresse SPARQL en http(s), sans mot de passe dedans.",
  'qgi.err.init.cors': "La source ne répond pas à cette page.",
  'qgi.err.init.cors.help': "Soit elle est arrêtée, soit elle refuse les appels venant d’un navigateur (CORS). Dans ce cas, passez par le relais fourni avec QGI.",
  'qgi.err.init.denied': "La source refuse l’accès.",
  'qgi.err.init.denied.help': "Elle demande un identifiant. Gardez-le sur votre serveur, dans le relais fourni avec QGI.",
  'qgi.err.init.timeout': "La source met trop de temps à répondre.",
  'qgi.err.init.timeout.help': "Réessayez, ou préparez l’initialisation à l’avance avec « qgi init ».",
  'qgi.err.init.empty': "La source répond, mais rien d’exploitable n’y a été trouvé.",
  'qgi.err.init.empty.help': "Elle est vide, ses données sont dans des graphes nommés, ou aucun individu n’a de type.",
  'qgi.err.init.origin': "Adresse refusée dans l’attribut « endpoint ».",
  'qgi.err.init.origin.help': "L’attribut n’accepte que le site de la page. Pour une autre adresse, utilisez mountQgi() dans votre code.",
  'qgi.err.init.setup': "Le fichier d’initialisation n’est pas lisible.",
  'qgi.err.init.setup.help': "Il vient d’une autre version : relancez « qgi init ».",
  'qgi.err.init.failed': "L’initialisation a échoué.",
  'qgi.err.init.failed.help': "Réessayez ; si l’erreur persiste, vérifiez la source.",
  // L84, revue mobile
  // Devinette
  'qgi.retry': 'Réessayer',
  'qgi.err.config': 'Configuration du composant invalide.',
  'qgi.err.noVocabulary': 'Aucun fournisseur de vocabulaire n’est enregistré.',
  'qgi.err.vocabulary': 'Le vocabulaire n’a pas pu être chargé.',
  'qgi.err.invalid-vocabulary': 'Le vocabulaire reçu n’est pas conforme au contrat.',
  'qgi.err.invalid-query': 'Requête invalide.',
  'qgi.err.read-only': 'Requête refusée : seules les requêtes en lecture (SELECT, ASK, CONSTRUCT, DESCRIBE), sans SERVICE ni FROM, sont autorisées.',
  'qgi.err.timeout': 'Délai dépassé.',
  'qgi.err.rate-limited': 'Trop de requêtes : réessayez dans un instant.',
  'qgi.err.unreachable': 'Source injoignable.',
  'qgi.err.not-configured': 'Exécution non configurée pour cette source.',
  'qgi.err.too-large': 'Requête ou réponse trop volumineuse.',
  'qgi.err.predefined': 'Les requêtes prêtes à l’emploi de cette page sont invalides : elles ne sont pas affichées.',
  'qgi.err.internal': 'Erreur inattendue.',
}

const en: Record<string, string> = {
  'qgi.start': '{a}, {b}, {c}… Pick a class, then follow the relations to refine your question.',
  'qgi.loading': 'Loading the vocabulary…',
  // L99 : initialisation depuis un endpoint
  'qgi.init.title': "Getting the search ready",
  'qgi.init.sub': "QGI reads the schema and a sample of the data. Nothing is changed.",
  'qgi.init.step.connect': "Connecting to the source",
  'qgi.init.step.classes': "Classes",
  'qgi.init.step.properties': "Relations and attributes",
  'qgi.init.step.usage': "Actual use in the data",
  'qgi.init.step.labels': "Labels",
  'qgi.init.step.values': "Value lists",
  'qgi.init.step.build': "Configuration",
  'qgi.init.warn.step-failed': "{step}: one read failed ({n}); search works without it.",
  'qgi.init.warn.classes-truncated': "Many classes ({n}): only the most used are offered.",
  'qgi.init.warn.properties-truncated': "Many properties ({n}): only some are offered.",
  'qgi.init.warn.usage-partial': "Use observed on a sample ({n} classes read): some rare relations may be missing.",
  'qgi.init.warn.counts-missing': "The source could not count individuals.",
  'qgi.init.warn.no-instances': "No typed individual found: only the schema is known.",
  'qgi.init.warn.no-declared-schema': "No declared schema: classes and relations are inferred from the data.",
  'qgi.init.warn.time-budget': "Slow source: the “{step}” step was cut short.",
  'qgi.init.warn.labels-missing': "{n} class(es) without a label: their technical name is shown.",
  'qgi.src.line': "{c} classes, {r} relations, {a} attributes",
  'qgi.src.instances': "{n} typed individuals in the source.",
  'qgi.src.read': "Read on {d}.",
  'qgi.src.reread': "Read the source again",
  'qgi.err.init.endpoint': "The source address cannot be used.",
  'qgi.err.init.endpoint.help': "Check that it is an http(s) SPARQL address with no password in it.",
  'qgi.err.init.cors': "The source does not answer this page.",
  'qgi.err.init.cors.help': "Either it is down, or it refuses calls from a browser (CORS). In that case, use the relay shipped with QGI.",
  'qgi.err.init.denied': "The source denies access.",
  'qgi.err.init.denied.help': "It needs credentials. Keep them on your server, in the relay shipped with QGI.",
  'qgi.err.init.timeout': "The source takes too long to answer.",
  'qgi.err.init.timeout.help': "Try again, or prepare the setup beforehand with “qgi init”.",
  'qgi.err.init.empty': "The source answers, but nothing usable was found.",
  'qgi.err.init.empty.help': "It is empty, its data sits in named graphs, or no individual has a type.",
  'qgi.err.init.origin': "Address refused in the “endpoint” attribute.",
  'qgi.err.init.origin.help': "The attribute only accepts the page’s own site. For another address, use mountQgi() in your code.",
  'qgi.err.init.setup': "The setup file cannot be read.",
  'qgi.err.init.setup.help': "It comes from another version: run “qgi init” again.",
  'qgi.err.init.failed': "Setup failed.",
  'qgi.err.init.failed.help': "Try again; if it keeps failing, check the source.",
  // L84, mobile review
  // Devinette
  'qgi.retry': 'Try again',
  'qgi.err.config': 'Invalid component configuration.',
  'qgi.err.noVocabulary': 'No vocabulary provider is registered.',
  'qgi.err.vocabulary': 'The vocabulary could not be loaded.',
  'qgi.err.invalid-vocabulary': 'The vocabulary received does not match the contract.',
  'qgi.err.invalid-query': 'Invalid query.',
  'qgi.err.read-only': 'Query refused: only read queries (SELECT, ASK, CONSTRUCT, DESCRIBE), without SERVICE or FROM, are allowed.',
  'qgi.err.timeout': 'Timed out.',
  'qgi.err.rate-limited': 'Too many requests: try again in a moment.',
  'qgi.err.unreachable': 'Source unreachable.',
  'qgi.err.not-configured': 'Execution is not configured for this source.',
  'qgi.err.too-large': 'Query or response too large.',
  'qgi.err.predefined': 'This page’s ready-made queries are invalid and are not shown.',
  'qgi.err.internal': 'Unexpected error.',
}

export const CATALOGS: Readonly<Record<'fr' | 'en', Readonly<Record<string, string>>>> = Object.freeze({ fr: Object.freeze(fr), en: Object.freeze(en) })

/** Remplace `{nom}` par la valeur du paramètre (texte). */
export function format(msg: string, params?: Record<string, string | number>): string {
  if (!params) return msg
  return msg.replace(/\{([a-z_]{1,20})\}/gi, (m, k: string) => (Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m))
}

/** Traduction pour `lang` (fr, en, ou base de l'étiquette), adaptateur de l'hôte d'abord, puis catalogue livré, puis la clé. */
export function createTranslator(lang: string, host?: I18nAdapter | null): Translate {
  const base = (lang || 'fr').split('-')[0].toLowerCase()
  const cat = base === 'en' ? CATALOGS.en : CATALOGS.fr
  return (key, params) => {
    if (host) {
      try {
        const v = host.t(key, params)
        if (typeof v === 'string' && v && v !== key) return v.slice(0, 2000)
      } catch { /* adaptateur défaillant : catalogue livré */ }
    }
    const m = cat[key] ?? CATALOGS.fr[key]
    return m === undefined ? key : format(m, params)
  }
}
