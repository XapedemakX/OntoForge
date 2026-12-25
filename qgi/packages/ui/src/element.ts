/**
 * Élément personnalisé <qgi-view> : Shadow DOM ouvert, feuille de style construite (aucun style posé sur le document),
 * configuration par l'attribut `config` (JSON) ou la propriété `.config` (objet, prioritaire), adaptateurs par nom
 * (`registerAdapters`), événements `qgi-*` (bubbles + composed), thème `--qgi-*` clair / sombre / auto.
 */
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { adapterEvents } from './adapters.js'
import { readConfig, type ResolvedConfig } from './config.js'
import { attachEndpoint } from './mount.js'
import { emit, type QgiEventType } from './events.js'
import CSS from 'qgi:css'
import { installIcons } from './icons.js'
import { safeTokens } from './theme.js'
import type { AppApi, OpenRequest } from './open.js'
import { App } from './ui/App.js'
import { VERSION } from './version.js'

let sheet: CSSStyleSheet | null = null
let counter = 0

function styleSheet(): CSSStyleSheet | null {
  if (sheet) return sheet
  try {
    const s = new CSSStyleSheet()
    s.replaceSync(CSS)
    sheet = s
  } catch {
    sheet = null
  }
  return sheet
}

const HTMLElementBase: typeof HTMLElement = typeof HTMLElement === 'undefined' ? (class {} as unknown as typeof HTMLElement) : HTMLElement

export class QgiViewElement extends HTMLElementBase {
  static get observedAttributes(): string[] { return ['config', 'endpoint'] }

  private root: Root | null = null
  private mount: HTMLDivElement
  private api: AppApi | null = null
  private pending: OpenRequest | null = null
  private configProp: unknown = undefined
  private generation = 0
  private tokens: string[] = []
  private resolved: ResolvedConfig | null = null
  private readonly uid = `qgi${(++counter).toString(36)}`
  private readonly onAdapters = (e: Event) => {
    const name = (e as CustomEvent<string>).detail
    const p = this.resolved?.providers
    if (!p || Object.values(p).includes(name) || this.resolved?.endpoints) { this.generation++; this.render() }
  }

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    const s = styleSheet()
    if (s && 'adoptedStyleSheets' in shadow) shadow.adoptedStyleSheets = [s]
    else {
      const el = document.createElement('style') // repli pour un navigateur sans feuilles construites (CSP : 'unsafe-inline' nécessaire)
      el.textContent = CSS
      shadow.appendChild(el)
    }
    this.mount = document.createElement('div')
    shadow.appendChild(this.mount)
  }

  /** Version du composant. */
  get version(): string { return VERSION }

  /** Configuration (objet conforme à config.schema.json) ; prioritaire sur l'attribut `config`. */
  get config(): unknown { return this.configProp ?? this.getAttribute('config') }
  set config(v: unknown) {
    this.configProp = v === null ? undefined : v
    this.generation++
    this.render()
  }

  connectedCallback(): void {
    installIcons()
    adapterEvents.addEventListener('change', this.onAdapters)
    this.fromAttribute()
    this.render()
  }

  disconnectedCallback(): void {
    adapterEvents.removeEventListener('change', this.onAdapters)
    const r = this.root
    this.root = null
    this.api = null
    if (r) queueMicrotask(() => r.unmount())
  }

  private attached: string | null = null
  /** `<qgi-view endpoint="/sparql">` sans configuration : se branche seul, sur le site de la page uniquement (voir mount.ts). */
  private fromAttribute(): void {
    const url = this.getAttribute('endpoint')
    if (!url || this.attached === url || (this.attached === null && (this.configProp !== undefined || this.hasAttribute('config')))) return
    this.attached = url
    attachEndpoint(this, { endpoint: url }, true).ready.catch(() => undefined) // l'échec est affiché par le composant
  }

  attributeChangedCallback(name: string, oldV: string | null, newV: string | null): void {
    if (name === 'endpoint' && oldV !== newV && this.isConnected) this.fromAttribute()
    if (name === 'config' && oldV !== newV && this.configProp === undefined) { this.generation++; this.render() }
  }

  /** Ouvre une phrase (`text`), un arbre (`tree`, recherche guidée) ou du SPARQL (`sparql`) ; vrai si la vue l'a pris. */
  open(req: OpenRequest): boolean {
    if (!req || typeof req !== 'object') return false
    if (this.api) return this.api.open(req)
    this.pending = req
    return true
  }

  private emitter = (type: QgiEventType, d: object): void => emit(this, type, d)
  private setApi = (api: AppApi | null): void => {
    this.api = api
    if (api && this.pending) { const p = this.pending; this.pending = null; api.open(p) }
  }

  private applyTheme(cfg: ResolvedConfig | null): void {
    this.setAttribute('data-scheme', cfg?.theme.scheme ?? 'auto')
    for (const k of this.tokens) this.style.removeProperty(k)
    this.tokens = []
    if (!cfg) return
    const { accepted } = safeTokens(cfg.theme.tokens)
    for (const [k, v] of Object.entries(accepted)) { this.style.setProperty(k, v); this.tokens.push(k) }
  }

  private render(): void {
    if (!this.isConnected) return
    const { config, issues } = readConfig(this.config)
    this.resolved = config
    this.applyTheme(config)
    if (!this.root) this.root = createRoot(this.mount)
    this.root.render(createElement(App, { key: this.generation, cfg: config, issues, emit: this.emitter, uid: this.uid, version: VERSION, onApi: this.setApi }))
  }
}

/** Définit l'élément sous `tag` (par défaut `qgi-view`) s'il ne l'est pas déjà ; renvoie la classe utilisée. */
export function defineQgiView(tag = 'qgi-view'): CustomElementConstructor | undefined {
  if (typeof customElements === 'undefined') return undefined
  const existing = customElements.get(tag)
  if (existing) return existing
  customElements.define(tag, class extends QgiViewElement {})
  return customElements.get(tag)
}
