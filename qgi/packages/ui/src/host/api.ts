/** Remplace frontend/src/api.ts dans le composant : l'écran Requêtes n'en utilise que l'erreur typée et la traduction. */
import { request } from './http.js'

export class ApiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string) { super(message); this.status = status }
}
export const api = {
  async translate(pid: string, _target: string, sparql: string): Promise<unknown> {
    const o = await request(`/api/projects/${encodeURIComponent(pid)}/queries/translate`, { method: 'POST', body: JSON.stringify({ sparql }) })
    if (!o.ok) throw new ApiError(o.status, o.message)
    return o.res.json()
  },
}
