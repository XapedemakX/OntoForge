// Appels API de l'assistant (contrat : docs/CONTRACTS.md §4).
import { request } from '../../lib/http'
import type { OntoModel, ShapesModel, Target } from '../../api'

export interface ProviderInfo { id: string; name: string; kind: string; model: string; configured: boolean; default: boolean }
export interface AStatus { provider: string; model: string; configured: boolean; default_provider_id?: string; providers?: ProviderInfo[] }
export type FileKind = 'csv' | 'sql' | 'text' | 'markdown'
export interface UploadedFile {
  name: string; kind: FileKind; size: number; content: string
  preview: { lines: string[]; total_lines: number; truncated: boolean; columns?: string[]; tables?: (string | { name: string; columns?: unknown[] })[] }
}
export interface DocPage { page: number; text: string }
export interface DocFile { name: string; size: number; pages: DocPage[]; page_count: number; chars: number; limits: { max_bytes: number; max_pages: number; max_chars: number; chunk_chars: number } }
export interface DocPlan { chunks: number; calls: number; chars_sent: number; chars_total: number; hosted: boolean; engine: 'llm' | 'heuristic'; provider: string; model: string; pages: number; chars: number }
export interface DocSource { document: string; page: number; excerpt: string }
export interface DocQuestion { id: string; text: string; covered: boolean; terms: string[] }
export interface DocIssue { level: 'error' | 'warning' | 'info'; code: string; subject: string | null; message: string }
export interface DocDraft {
  document: { name: string; pages: number; chars: number; lang?: string }; engine: 'llm' | 'heuristic'; approximate: boolean; provider: string
  stats: { chunks: number; calls: number; chars_sent: number; merged: number; dropped: number; items: number }
  questions: DocQuestion[]; proposal: OntoModel; provenance: Record<string, DocSource>; lint: DocIssue[]
  skipped: { name: string; iri: string; reason: string }[]; warnings: string[]; explanation: string
}
export interface ChatReply { reply: string; proposal: OntoModel | null; warnings: string[] }

async function call<T>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
  const o = await request('/api' + path, { method, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined), headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined })
  if (!o.ok) throw Object.assign(new Error(o.message), { status: o.status })
  const r = o.res
  return r.json() as Promise<T>
}
export const aapi = {
  /** L90 : avec un projet, la liste ajoute ses fournisseurs par code utilisables par ce compte (portée, approbation). */
  status: (projectId?: string) => call<AStatus>('GET', '/assistant/status' + (projectId ? '?project_id=' + encodeURIComponent(projectId) : '')),
  upload: (file: File) => { const f = new FormData(); f.append('file', file); return call<UploadedFile>('POST', '/assistant/upload', undefined, f) },
  chat: (project_id: string, messages: { role: 'user' | 'assistant'; content: string }[], provider_id: string | undefined, attachments: { name: string; kind: FileKind; content: string }[]) =>
    call<ChatReply>('POST', '/assistant/chat', { project_id, messages, provider_id, attachments: attachments.length ? attachments : undefined }),
  shapes: (project_id: string, provider_id?: string) => call<{ proposal: ShapesModel; explanation: string }>('POST', '/assistant/shapes', { project_id, provider_id }),
  explain: (project_id: string, target: Target, finding_id: string, provider_id?: string) => call<{ text: string }>('POST', '/assistant/explain', { project_id, target, finding_id, provider_id }),
  docUpload: (file: File) => { const f = new FormData(); f.append('file', file); return call<DocFile>('POST', '/assistant/document/upload', undefined, f) },
  /** L90 : project_id requis pour un fournisseur par code (il ne sert que dans son projet). */
  docEstimate: (document: { name: string; pages: DocPage[] }, provider_id?: string, project_id?: string) => call<DocPlan>('POST', '/assistant/document/estimate', { document, provider_id: provider_id || undefined, project_id: project_id || undefined }),
  docDraft: (project_id: string, document: { name: string; pages: DocPage[] }, provider_id: string | undefined, confirm_hosted: boolean) =>
    call<DocDraft>('POST', '/assistant/document/draft', { project_id, document, provider_id: provider_id || undefined, confirm_hosted }),
}
