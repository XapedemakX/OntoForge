/**
 * @qgi/core (nom À CONFIRMER, D-L72-01) : cœur sans interface de QGI. ESM, sans dépendance d'exécution, sans accès réseau,
 * sans DOM : navigateur, Node, Electron. Validation par schémas JSON : point d'entrée séparé `@qgi/core/schema`.
 */
export { QgiError, GuidedError, PredefinedError, type QgiErrorCode } from './errors.js'
export {
  Vocabulary, DEFAULT_VOCABULARY_LIMITS, type VocabularyDocument, type VocabularyLimits, type Iri, type ValueKind,
  type ClassView, type TargetClasses,
} from './vocabulary.js'
export {
  parse, tokenize, logicTree, noteText, varFor, nameProp, NOTE_CODES, MAX_TEXT, MAX_TOKENS, MAX_NGRAM, MAX_VOCAB, LIVE_LIMIT,
  CONTRACT_VERSION, type Analysis, type Token, type Note, type NoteCode, type TokenRole, type TokenUse, type ParseOptions,
} from './parse.js'
export {
  toSparql, type ColumnInfo, readTree, validateTree, validateStructure, lowerLogic, defaultFreeSparql, defaultPrefixes, Terms, num, validIri,
  isVar, KINDS, FILTER_KINDS, MAX_LIMIT, MAX_LOGIC_DEPTH, MAX_LOGIC_NODES, MAX_PATH_HOPS, MAX_LOGIC_VALUE, MAX_LOGIC_VALUES,
  type QueryTree, type Root, type Step, type Filter, type FilterKind, type Cond, type PathHop, type SelectItem, type OrderItem, type Json,
} from './tree.js'
export {
  vocabItems, suggest, tryInstead, currentWord, applySuggestion, type VocabItem, type VocabKind, type Suggestion, type SuggestOptions, vocabContext, contextFit, type VocabContext,
} from './complete.js'
export {
  check as checkPredefined, bind as bindPredefined, coerce as coerceParameter, whereBrace, resolvePointer, MAX_FILE_BYTES,
  type PredefinedDocument, type PredefinedQuery, type Parameter,
} from './predefined.js'
export { fold, toAscii, stem, osa, tolerance, accentRegex, anyOf, localName, STOP } from './text.js'
export { CONSTANTS } from './generated/constants.js'
export { EndpointRegistry, parseUrl, isLiteralInternalHost, MAX_ENDPOINTS, HARD_MAX_ROWS, type Endpoint, type EndpointConfig, type EndpointPolicy,
  type EndpointsConfig, type ConfigIssue } from './endpoints.js'
export { SparqlHttpExecutor, DEFAULT_MAX_RESPONSE_BYTES, type Executor, type ExecutorOptions, type RunOptions, type RunResult, type Row, type Term,
  type FetchLike, type FetchInit, type FetchResponseLike, type AuthProvider, type SignalLike } from './executor.js'
export { queryForm, forceLimit, MAX_QUERY_CHARS, type QueryForm as SparqlForm } from './protocol.js'
export { PredefinedRegistry, MAX_OPTIONS, type QuerySummary, type QueryForm, type FormField, type FieldInput, type RegistryOptions,
  type LoadIssue } from './registry.js'
export { pickLabel, type Labels } from './labels.js'
export { stepsToLogic, type LogicForm } from './logicform.js'
export { sparqlHints, SPARQL_KEYWORDS, type SparqlHint, type SparqlHintType } from './sparqlhints.js'
export { openEndpoint, directUrl, type DirectOptions } from './direct.js'
export { introspect, valueKind, prefixesFor, INIT_STEPS, INIT_QUERIES, type InitStep, type InitProgress, type InitReport, type InitWarning, type InitWarningCode, type IntrospectOptions } from './introspect.js'
export { sparqlVocabulary, type ProviderOptions } from './provider.js'
export { createSetup, readSetup, SETUP_VERSION, LIVE_MAX_LATENCY_MS, type Setup } from './setup.js'
export { GuessTable, GuessError, normalizeQ, step as guessStep, toGuided as guessToGuided, guessKey, guessQuestionText, guessQuestionView, maskCount, maskHas, parseGuessNumber, parseGuessDate, GUESS_MAX_CANDIDATES, GUESS_FEW, GUESS_LAST_RESORT, GUESS_STUCK_LIST, GUESS_MAX_ANSWERS, GUESS_MAX_DISTINCT, type GuessKind, type GuessReply, type GuessQ, type GuessAnswer, type GuessCand, type GuessQuestionView, type GuessDescription, type GuessStep, type GuessStateName, type GuessErrorReason, type Mask } from './guess.js'
export { buildGuessTable, guessFeatures, guessPageQuery, guessLabelsQuery, GUESS_PAGE_ROWS, GUESS_START_PAGE, GUESS_MIN_PAGE, GUESS_MAX_ROWS, GUESS_DEADLINE_MS, type GuessLoadOptions, type GuessFeatures } from './guessload.js'
export { objectCard, objectPage, objectIri, OBJECT_PAGE, OBJECT_ITEMS_PER_GROUP, OBJECT_GROUPS_LIMIT, OBJECT_FACTS_LIMIT, type ObjectCard, type ObjectPageResult, type ObjectLinks, type ObjectRef, type ObjectAttribute, type ObjectValue, type ObjectType, type ObjectDirection, type ObjectExecute } from './objects.js'
