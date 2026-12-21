import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Card, EmptyState, Field, Icon, Select } from '../../kit'
import { useT } from '../../i18n'
import { api, type ProjectSummary } from '../../api'
import { CodeEditor } from '../../CodeEditor'
import { errMsg } from './settingsApi'
import { ErrorLine } from './shared'
import { customLlmApi } from './customLlmApi'
import { addressText, badEnv, badRequirement, canApprove, editorErrors, extraText, parseEnv, parseExtra, shortSha, statusOf, type CustomProvider, type CustomTest, type Diagnostic, type PackagesView, type Template } from './customLlm'

// L90 : fournisseurs LLM par code, liés à un projet (lots/L90.md). Visible d'un administrateur, drapeau ONTOFORGE_CUSTOM_LLM allumé.
// Le code n'est exécuté que par « Tester » (code affiché dans l'éditeur) ou, après approbation de son empreinte, quand on l'utilise.

const STATUS_CHIP: Record<string, string> = { pending: 'warn', stale: 'warn', approved: '', active: 'on' }

function TestPanel({ r }: { r: CustomTest | 'loading' | undefined }) {
  const t = useT()
  if (!r) return null
  if (r === 'loading') return <div className="set-res" role="status"><Icon name="spinner" /> {t('settings.test.running')}</div>
  return (
    <div className={'set-res ' + (r.ok ? 'ok' : 'ko')} role="status" data-testid="cllm-test-result">
      <Icon name={r.ok ? 'circle-check' : 'circle-xmark'} />
      <div>
        <b>{r.ok ? t('settings.test.ok') : t('settings.test.ko')}</b>{r.executed && <> · {r.latency_ms} ms</>} — {r.message}
        {r.sample != null && <div className="mono">{t('cllm.test.sample')} : {r.sample}</div>}
        {r.stream && <div>{t('cllm.test.stream', { n: r.stream.chunks, c: r.stream.chars })}</div>}
        {r.limits && <div>{t('cllm.test.limits', { ctx: r.limits.context_limit ?? '—', out: r.limits.output_limit ?? '—' })}</div>}
        {r.usage && <div>{t('cllm.test.usage', { i: r.usage.input_tokens, o: r.usage.output_tokens, c: r.usage.cost ? `${r.usage.cost} ${r.usage.currency}` : '—' })}</div>}
        {r.diagnostics?.length > 0 && <ul className="cllm-diags">{r.diagnostics.map((d, i) => <li key={i}>{d.line ? t('cllm.line', { n: d.line }) + ' : ' : ''}{d.message}</li>)}</ul>}
      </div>
    </div>)
}

function ProviderForm({ pid, initial, templates, onDone, onCancel }: { pid: string; initial?: CustomProvider; templates: Record<string, Template>; onDone: () => void; onCancel: () => void }) {
  const t = useT()
  const [cur, setCur] = useState<CustomProvider | undefined>(initial)
  const [name, setName] = useState(initial?.name ?? '')
  const [model, setModel] = useState(initial?.model ?? '')
  const [code, setCode] = useState(initial?.code ?? templates.echo?.code ?? '')
  const [env, setEnv] = useState((initial?.env ?? []).join(', '))
  const [extra, setExtra] = useState(extraText(initial?.extra ?? {}))
  const [shared, setShared] = useState(initial?.shared ?? false)
  const [timeout, setTimeoutS] = useState(String(initial?.timeout_s ?? 120))
  const [diags, setDiags] = useState<Diagnostic[]>([])
  const [test, setTest] = useState<CustomTest | 'loading'>()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const envNames = parseEnv(env)
  const envBad = badEnv(envNames)
  const dirty = !cur || code !== cur.code || name !== cur.name || model !== cur.model || shared !== cur.shared
    || envNames.join() !== cur.env.join() || extraText(parseExtra(extra)) !== extraText(cur.extra) || Number(timeout) !== cur.timeout_s
  const body = () => ({ name: name.trim(), model: model.trim(), code, env: envNames, extra: parseExtra(extra), shared, timeout_s: Number(timeout) || 120 })
  const run = async (fn: () => Promise<void>) => { setErr(''); setBusy(true); try { await fn() } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) } }
  // compilation seule, sans exécution, après une pause de frappe
  useEffect(() => { const h = setTimeout(() => { customLlmApi.diagnostics(code).then(r => setDiags(r.diagnostics)).catch(() => {}) }, 600); return () => clearTimeout(h) }, [code])
  const applyTemplate = (k: string) => {
    const tp = templates[k]; if (!tp) return
    setCode(tp.code); setEnv(tp.env.join(', ')); setExtra(extraText(tp.extra)); if (tp.model) setModel(tp.model)
  }
  const save = () => run(async () => {
    if (!name.trim()) throw new Error(t('settings.llm.nameRequired'))
    if (envBad.length) throw new Error(t('cllm.envBad', { names: envBad.join(', ') }))
    const r = cur ? await customLlmApi.update(pid, cur.id, body()) : await customLlmApi.create(pid, body())
    setCur(r)
  })
  const doTest = () => run(async () => {
    if (!cur) throw new Error(t('cllm.saveFirst'))
    setTest('loading')
    try { const r = await customLlmApi.test(pid, cur.id, { code, model: model.trim(), env: envNames, extra: parseExtra(extra), timeout_s: Number(timeout) || 120 }); setTest(r); setDiags(r.diagnostics) }
    catch (e) { setTest({ ok: false, executed: false, draft: true, approved: false, sha256: '', latency_ms: 0, diagnostics: [], message: errMsg(e) }) }
  })
  // L93 (SEC-L90-05, 10) : approbation en deux temps : le code enregistré est affiché dans l'éditeur, puis une confirmation montre
  // les empreintes entières, le nombre de lignes, les variables, réglages et la portée ; la case « J'ai relu » est exigée.
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const approvable = canApprove(cur, dirty, diags)
  const approve = () => run(async () => { if (cur && reviewed) { setCur(await customLlmApi.approve(pid, cur.id, cur.sha256, cur.fingerprint)); setConfirmOpen(false); setReviewed(false) } })
  const revoke = () => run(async () => { if (cur) setCur(await customLlmApi.revoke(pid, cur.id)) })
  const enable = (on: boolean) => run(async () => { if (cur) setCur(await customLlmApi.enable(pid, cur.id, on)) })
  const st = cur ? statusOf(cur) : 'pending'
  return (
    <form className="set-form cllm-form" onSubmit={e => { e.preventDefault(); save() }} aria-label={cur ? t('cllm.edit') : t('cllm.add')} data-testid="cllm-form">
      <h3>{cur ? t('cllm.edit') : t('cllm.add')}</h3>
      <p className="set-hint">{t('cllm.formHint')}</p>
      <div className="set-grid">
        <Field label={t('settings.llm.name')}><input type="text" value={name} maxLength={80} onChange={e => setName(e.target.value)} data-testid="cllm-name" /></Field>
        <Field label={t('settings.llm.model')}><input type="text" value={model} maxLength={200} onChange={e => setModel(e.target.value)} /></Field>
        <Field label={t('cllm.template')}>
          <Select aria-label={t('cllm.template')} value="" onChange={e => applyTemplate(e.target.value)} data-testid="cllm-template"
            options={[{ value: '', label: t('cllm.template.choose') }, ...Object.keys(templates).map(k => ({ value: k, label: t('cllm.template.' + k) }))]} /></Field>
        <Field label={t('cllm.timeout')}><input type="number" min={1} max={600} value={timeout} onChange={e => setTimeoutS(e.target.value)} /></Field>
      </div>
      <Field label={t('cllm.env')} hint={t('cllm.envHint')}>
        <input type="text" value={env} onChange={e => setEnv(e.target.value)} placeholder="AWS_REGION, AWS_ACCESS_KEY_ID" data-testid="cllm-env" /></Field>
      {envNames.length > 0 && cur && <div className="set-row">{envNames.map(n => (
        <span key={n} className={'set-chip' + (cur.env_present?.[n] ? ' on' : ' warn')}>{n} · {cur.env_present?.[n] ? t('cllm.envSet') : t('cllm.envMissing')}</span>))}</div>}
      {envBad.length > 0 && <ErrorLine msg={t('cllm.envBad', { names: envBad.join(', ') })} />}
      <Field label={t('cllm.extra')} hint={t('cllm.extraHint')}><textarea rows={2} value={extra} onChange={e => setExtra(e.target.value)} className="mono" /></Field>
      <label className="cllm-scope"><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} data-testid="cllm-shared" /> <b>{t('cllm.shared')}</b>
        <span className="set-hint"> {t('cllm.sharedHint')}</span></label>
      <div className="cllm-editor" aria-label={t('cllm.code')} data-testid="cllm-code">
        <CodeEditor value={code} onChange={setCode} filename="provider.py" errors={editorErrors(diags)} minHeight={280} />
      </div>
      {diags.filter(d => d.severity === 'error').map((d, i) => <ErrorLine key={i} msg={(d.line ? t('cllm.line', { n: d.line }) + ' : ' : '') + d.message} />)}
      <p className="set-hint"><Icon name="shield-halved" /> {t('cllm.warnInProcess')}</p>
      {cur && (
        <div className="cllm-gov" data-testid="cllm-gov">
          <span className={'set-chip ' + STATUS_CHIP[st]} data-testid="cllm-status">{t('cllm.status.' + st)}</span>
          <span className="mono" title={cur.sha256}>SHA-256 {shortSha(cur.sha256)}…</span>
          {cur.approval && <span className="muted">{t('cllm.approvedBy', { by: cur.approval.by, at: cur.approval.at.slice(0, 16).replace('T', ' ') })}</span>}
          <div className="set-row">
            {!cur.approved && <Button icon="stamp" disabled={busy || !approvable} onClick={() => { setReviewed(false); setConfirmOpen(true) }} data-testid="cllm-approve" title={cur.sha256}>{t('cllm.approve', { sha: shortSha(cur.sha256) })}</Button>}
            {cur.approved && <Button icon="ban" disabled={busy} onClick={revoke}>{t('cllm.revoke')}</Button>}
            {cur.approved && !cur.enabled && <Button variant="primary" icon="power-off" disabled={busy} onClick={() => enable(true)} data-testid="cllm-enable">{t('cllm.enable')}</Button>}
            {cur.enabled && <Button icon="power-off" disabled={busy} onClick={() => enable(false)} data-testid="cllm-disable">{t('cllm.disable')}</Button>}
          </div>
          {dirty && !cur.approved && <p className="set-hint">{t('cllm.saveBeforeApprove')}</p>}
          {!dirty && !cur.approved && !approvable && <p className="set-hint">{t('cllm.confirm.blocked')}</p>}
          {confirmOpen && approvable && (
            <div className="set-confirm cllm-confirm" role="alertdialog" aria-label={t('cllm.confirm.title')} data-testid="cllm-approve-confirm">
              <b>{t('cllm.confirm.title')}</b>
              <ul className="cllm-diags">
                <li>{t('cllm.confirm.lines', { n: cur.code_lines })}</li>
                <li className="mono">{t('cllm.confirm.sha', { sha: cur.sha256 })}</li>
                <li className="mono">{t('cllm.confirm.config', { fp: cur.fingerprint })}</li>
                <li>{t('cllm.confirm.env', { names: cur.env.join(', ') || t('cllm.none.short') })}</li>
                <li>{t('cllm.confirm.extra', { extra: extraText(cur.extra).replace(/\n/g, ' ; ') || t('cllm.none.short') })}</li>
                <li data-testid="cllm-approve-addresses">{t('cllm.confirm.addresses', { list: (cur.addresses ?? []).map(addressText).join(' ; ') || t('cllm.none.short') })}</li>
                <li>{t('cllm.confirm.scope', { scope: cur.shared ? t('cllm.scope.shared') : t('cllm.scope.admins'), s: cur.timeout_s })}</li>
              </ul>
              <label><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} data-testid="cllm-approve-reviewed" /> {t('cllm.confirm.check')}</label>
              <div className="set-row">
                <Button variant="primary" icon="stamp" disabled={busy || !reviewed} onClick={approve} data-testid="cllm-approve-go">{t('cllm.confirm.go')}</Button>
                <Button onClick={() => setConfirmOpen(false)}>{t('common.cancel')}</Button>
              </div>
            </div>)}
        </div>)}
      <div className="set-row">
        <Button variant="primary" icon="floppy-disk" disabled={busy || !dirty} onClick={save} data-testid="cllm-save">{t('common.save')}</Button>
        <Button icon="plug" disabled={busy || !cur} onClick={doTest} data-testid="cllm-test">{t('cllm.test')}</Button>
        <Button variant="ghost" onClick={() => { onCancel(); onDone() }}>{t('common.close')}</Button>
      </div>
      {!cur && <p className="set-hint">{t('cllm.saveFirst')}</p>}
      <ErrorLine msg={err} />
      <TestPanel r={test} />
    </form>)
}

function PackagesPanel() {
  const t = useT()
  const [v, setV] = useState<PackagesView | null>(null)
  const [list, setList] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState<string[]>([])
  const reload = useCallback(() => { customLlmApi.packages().then(setV).catch(e => setErr(errMsg(e))) }, [])
  useEffect(() => { reload() }, [reload])
  const run = async (fn: () => Promise<PackagesView>) => { setErr(''); setBusy(true); try { setV(await fn()) } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) } }
  const lines = list.split('\n'); const bad = lines.filter(badRequirement)
  return (
    <div className="set-form" data-testid="cllm-packages">
      <h3><Icon name="box-open" /> {t('cllm.pk.title')}</h3>
      <p className="set-hint">{t('cllm.pk.intro')}</p>
      <Field label={t('cllm.pk.list')} hint={t('cllm.pk.listHint')}>
        <textarea rows={3} className="mono" value={list} onChange={e => setList(e.target.value)} placeholder="boto3" data-testid="cllm-pk-list" /></Field>
      {bad.length > 0 && <ErrorLine msg={t('cllm.pk.bad', { line: bad[0] })} />}
      <div className="set-row">
        <Button icon="download" disabled={busy || !list.trim() || bad.length > 0} onClick={() => run(() => customLlmApi.install(lines))}>{t('cllm.pk.install')}</Button>
        <label className="btn"><Icon name="upload" /> {t('cllm.pk.upload')}
          <input type="file" accept=".whl" hidden onChange={e => { const f = e.target.files?.[0]; if (f) run(() => customLlmApi.upload(f)); e.target.value = '' }} data-testid="cllm-pk-file" /></label>
      </div>
      {v && v.uploads.length > 0 && (
        <table className="set-table"><thead><tr><th /><th>{t('cllm.pk.file')}</th><th>SHA-256</th><th /></tr></thead><tbody>
          {v.uploads.map(u => <tr key={u.name}>
            <td><input type="checkbox" aria-label={u.name} checked={pick.includes(u.name)} onChange={e => setPick(p => e.target.checked ? [...p, u.name] : p.filter(x => x !== u.name))} /></td>
            <td className="mono">{u.name}</td><td className="mono" title={u.sha256}>{u.sha256}</td>
            <td className="acts"><Button size="sm" variant="danger" icon="trash" onClick={() => run(() => customLlmApi.removeUpload(u.name))} aria-label={t('common.delete') + ' ' + u.name}>{t('common.delete')}</Button></td></tr>)}
        </tbody></table>)}
      {v && v.uploads.length > 0 && <div><Button icon="box" disabled={busy || !pick.length} onClick={() => run(() => customLlmApi.installUploads(pick))}>{t('cllm.pk.installUploads')}</Button></div>}
      <h4>{t('cllm.pk.installed')}</h4>
      {!v ? <p className="muted">{t('common.loading')}</p> : v.installed.length === 0 ? <p className="muted">{t('cllm.pk.none')}</p> : (
        <ul className="cllm-frozen mono" data-testid="cllm-pk-installed">{v.installed.map(p => <li key={p.name}>{p.name}=={p.version}</li>)}</ul>)}
      {v?.last && <details><summary>{t('cllm.pk.last', { at: v.last.at.slice(0, 16).replace('T', ' '), by: v.last.by, ok: v.last.ok ? t('settings.test.ok') : t('settings.test.ko') })}</summary>{!!v.last.files?.length && <ul className="cllm-files" data-testid="cllm-pk-files">{v.last.files.map(f => <li key={f.file || f.name} className="mono">{f.name} {f.version} · {f.sha256 ? (f.hash_from_index ? t('cllm.pk.hashIndex', { sha: f.sha256.slice(0, 16) }) : t('cllm.pk.hashLocal', { sha: f.sha256.slice(0, 16) })) : t('cllm.pk.hashNone')}</li>)}</ul>}<pre className="mono cllm-out">{v.last.output}</pre></details>}
      {v && v.installed.length > 0 && <div><Button size="sm" variant="danger" icon="eraser" disabled={busy} onClick={() => run(() => customLlmApi.reset())}>{t('cllm.pk.reset')}</Button></div>}
      {busy && <p className="muted" role="status"><Icon name="spinner" /> {t('cllm.pk.busy')}</p>}
      <ErrorLine msg={err} />
    </div>)
}

/** Section « Fournisseurs par code (projet) » de l'onglet LLM des Paramètres. */
export function CustomLlmSection() {
  const t = useT()
  const [on, setOn] = useState<boolean | null>(null)
  const [blocked, setBlocked] = useState('')
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [pid, setPid] = useState('')
  const [rows, setRows] = useState<CustomProvider[]>([])
  const [templates, setTemplates] = useState<Record<string, Template>>({})
  const [form, setForm] = useState<'new' | string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { customLlmApi.featureInfo().then(f => { setOn(f.enabled); setBlocked(f.blocked) }) }, [])
  useEffect(() => {
    if (!on) return
    api.listProjects().then(ps => { setProjects(ps); setPid(p => p || ps[0]?.id || '') }).catch(e => setErr(errMsg(e)))
    customLlmApi.templates().then(r => setTemplates(r.templates)).catch(() => {})
  }, [on])
  const reload = useCallback(async () => { if (!pid) return; try { setRows((await customLlmApi.list(pid)).providers); setErr('') } catch (e) { setErr(errMsg(e)) } }, [pid])
  useEffect(() => { setForm(null); reload() }, [reload])
  const editing = useMemo(() => form && form !== 'new' ? rows.find(r => r.id === form) : undefined, [form, rows])
  if (!on && blocked === 'noauth') return (
    <Card title={<><Icon name="code" /> {t('cllm.title')}</>}><p className="set-hint" data-testid="cllm-blocked"><Icon name="shield-halved" /> {t('cllm.blockedNoauth')}</p></Card>)
  if (!on) return null
  return (
    <Card title={<><Icon name="code" /> {t('cllm.title')}</>} actions={pid ? <Button icon="plus" onClick={() => setForm('new')} data-testid="cllm-add">{t('cllm.add')}</Button> : undefined}>
      <div data-testid="cllm-section">
        <p className="set-hint">{t('cllm.intro')}</p>
        <Field label={t('cllm.project')}>
          <Select aria-label={t('cllm.project')} value={pid} onChange={e => setPid(e.target.value)} data-testid="cllm-project"
            options={projects.map(p => ({ value: p.id, label: p.name }))} /></Field>
        <ErrorLine msg={err} />
        {!pid ? <EmptyState pose="reflechit" title={t('cllm.noProject')} /> : rows.length === 0 ? <p className="muted">{t('cllm.none')}</p> : (
          <table className="set-table" data-testid="cllm-table">
            <thead><tr><th>{t('settings.llm.name')}</th><th>{t('settings.llm.model')}</th><th>{t('cllm.state')}</th><th>{t('cllm.scope')}</th><th>{t('cllm.usage')}</th><th /></tr></thead>
            <tbody>{rows.map(p => (
              <Fragment key={p.id}>
                <tr>
                  <td data-l={t('settings.llm.name')}><b>{p.name}</b> <span className="mono muted" title={p.sha256}>{shortSha(p.sha256)}</span></td>
                  <td className="mono" data-l={t('settings.llm.model')}>{p.model || '—'}</td>
                  <td data-l={t('cllm.state')}><span className={'set-chip ' + STATUS_CHIP[statusOf(p)]}>{t('cllm.status.' + statusOf(p))}</span></td>
                  <td data-l={t('cllm.scope')}>{p.shared ? t('cllm.scope.shared') : t('cllm.scope.admins')}</td>
                  <td data-l={t('cllm.usage')}>{p.usage ? t('cllm.usageCell', { n: p.usage.calls, i: p.usage.input_tokens, o: p.usage.output_tokens }) : '—'}</td>
                  <td className="acts">
                    <Button size="sm" icon="pen" onClick={() => setForm(p.id)} aria-label={t('common.edit') + ' ' + p.name}>{t('common.edit')}</Button>{' '}
                    <Button size="sm" variant="danger" icon="trash" onClick={() => setConfirm(p.id)} aria-label={t('common.delete') + ' ' + p.name}>{t('common.delete')}</Button>
                  </td>
                </tr>
                {confirm === p.id && <tr><td colSpan={6}>
                  <div className="set-confirm" role="alertdialog" aria-label={t('cllm.confirmDelete', { name: p.name })}>
                    <span className="grow">{t('cllm.confirmDelete', { name: p.name })}</span>
                    <Button variant="danger" icon="trash" onClick={async () => { try { await customLlmApi.remove(pid, p.id); setConfirm(null); await reload() } catch (e) { setErr(errMsg(e)) } }}>{t('common.delete')}</Button>
                    <Button onClick={() => setConfirm(null)}>{t('common.cancel')}</Button>
                  </div></td></tr>}
              </Fragment>))}
            </tbody>
          </table>)}
        {pid && form && (form === 'new' || editing) && <ProviderForm key={pid + form} pid={pid} initial={editing} templates={templates} onCancel={() => setForm(null)} onDone={reload} />}
        <PackagesPanel />
      </div>
    </Card>)
}
