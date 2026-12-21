import { request } from '../../lib/http'
import type { CustomProvider, CustomTest, Diagnostic, PackagesView, Template } from './customLlm'
import { blockedFrom, featureFrom } from './customLlm'
// L90 : client des routes d'administration /api/admin/llm-custom (administrateurs seulement, drapeau ONTOFORGE_CUSTOM_LLM).

export class CustomLlmError extends Error {
  status: number
  constructor(status: number, m: string) { super(m); this.status = status }
}
async function creq<T>(method: string, path: string, body?: unknown, raw?: FormData): Promise<T> {
  const init: RequestInit = { method }
  if (raw) init.body = raw
  else if (body !== undefined) { init.headers = { 'Content-Type': 'application/json' }; init.body = JSON.stringify(body) }
  const o = await request('/api/admin/llm-custom' + path, init, { withLoc: true })
  if (!o.ok) throw new CustomLlmError(o.status, o.message)
  return o.res.json() as Promise<T>
}
const P = (pid: string) => `/projects/${encodeURIComponent(pid)}`
export type ProviderInput = Partial<Pick<CustomProvider, 'name' | 'model' | 'code' | 'env' | 'extra' | 'shared' | 'timeout_s'>> & { id?: string }

export const customLlmApi = {
  feature: async () => (await customLlmApi.featureInfo()).enabled,
  /** L93 : état du drapeau et raison d'un refus (« noauth »). */
  featureInfo: async (): Promise<{ enabled: boolean; blocked: string }> => {
    const o = await request('/api/features/custom-llm'); if (!o.ok) return { enabled: false, blocked: '' }
    const j = await o.res.json().catch(() => null); return { enabled: featureFrom(j), blocked: blockedFrom(j) }
  },
  templates: () => creq<{ templates: Record<string, Template>; factory: string }>('GET', '/templates'),
  diagnostics: (code: string) => creq<{ diagnostics: Diagnostic[]; sha256: string }>('POST', '/diagnostics', { code }),
  list: (pid: string) => creq<{ project: string; providers: CustomProvider[]; limits: { code_max: number; response_max: number; max_providers: number } }>('GET', P(pid)),
  create: (pid: string, b: ProviderInput) => creq<CustomProvider>('POST', P(pid), b),
  update: (pid: string, id: string, b: ProviderInput) => creq<CustomProvider>('PUT', `${P(pid)}/${encodeURIComponent(id)}`, b),
  remove: (pid: string, id: string) => creq<{ deleted: string }>('DELETE', `${P(pid)}/${encodeURIComponent(id)}`),
  approve: (pid: string, id: string, sha256: string, fingerprint: string) => creq<CustomProvider>('POST', `${P(pid)}/${encodeURIComponent(id)}/approve`, { sha256, fingerprint }),
  revoke: (pid: string, id: string) => creq<CustomProvider>('POST', `${P(pid)}/${encodeURIComponent(id)}/revoke`),
  enable: (pid: string, id: string, enabled: boolean) => creq<CustomProvider>('POST', `${P(pid)}/${encodeURIComponent(id)}/enable`, { enabled }),
  test: (pid: string, id: string, b: ProviderInput) => creq<CustomTest>('POST', `${P(pid)}/${encodeURIComponent(id)}/test`, b),
  packages: () => creq<PackagesView>('GET', '/packages'),
  install: (requirements: string[]) => creq<PackagesView>('POST', '/packages/install', { requirements }),
  upload: (f: File) => { const fd = new FormData(); fd.append('file', f); return creq<PackagesView & { name: string; sha256: string; size: number }>('POST', '/packages/upload', undefined, fd) },
  installUploads: (names: string[]) => creq<PackagesView>('POST', '/packages/install-uploads', { names }),
  removeUpload: (name: string) => creq<PackagesView>('DELETE', `/packages/uploads/${encodeURIComponent(name)}`),
  reset: () => creq<PackagesView>('POST', '/packages/reset'),
}
