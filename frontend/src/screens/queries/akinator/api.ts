// L77 : client du prototype « Devinette » (fichier à part : qapi.ts n'est pas modifié, le prototype reste isolable).
import { useEffect, useState } from 'react'
import { request } from '../../../lib/http'
import { ApiError } from '../../../api'
import type { Guided, InlineOrLocal } from '../qapi'
import type { AnswerIn, QRef } from './logic'

export interface QView extends QRef { text: string; prop_label: string | null; value_label: string | null; yes?: number }
export interface Cand { iri: string; label: string; props: { label: string; values: string[] }[]; types: string[] }
export interface StepResult {
  state: 'question' | 'found' | 'few' | 'stuck' | 'none'
  total: number; remaining: number; est_questions: number; conflict: number | null
  question: QView | null; candidates: Cand[]
  answers: { q: QView; a: AnswerIn['a']; remaining: number }[]
  class: string; class_label: string; cached: boolean
  guided: Guided | null; sparql: string | null; inexpressible: number[]
}
export interface Source { endpoint_id?: string; endpoint?: InlineOrLocal; config_endpoint?: string }

export async function step(pid: string, cls: string, answers: AnswerIn[], lang: string, source: Source, refresh = false): Promise<StepResult> {
  const o = await request(`/api/projects/${encodeURIComponent(pid)}/query/akinator/step`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ class: cls, answers, lang, refresh, ...source }),
  })
  if (!o.ok) throw new ApiError(o.status, o.message)
  return o.res.json() as Promise<StepResult>
}

let flag: Promise<boolean> | null = null
/** Drapeau serveur (ONTOFORGE_AKINATOR) : l'onglet n'existe pas tant que le serveur ne l'active pas. */
export function useAkinatorEnabled(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    flag ??= request('/api/features/akinator').then(o => (o.ok ? o.res.json().then((j: { enabled?: boolean }) => !!j.enabled) : false)).catch(() => false)
    let live = true
    void flag.then(v => { if (live) setOn(v) })
    return () => { live = false }
  }, [])
  return on
}
