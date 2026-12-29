import { useEffect, useState } from 'react'

export const scrollToId = (id: string, smooth = true) => {
  const el = document.getElementById(id)
  if (!el) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: smooth && !calm ? 'smooth' : 'instant' })
  el.focus({ preventScroll: true })
}

/* ---------- Copy and download ---------- */

type Downloads = { save: (f: { filename: string; data: string }) => Promise<unknown> }
type Host = { use?: (n: string) => Promise<unknown> }
const host = (globalThis as { claude?: Host }).claude
let hosted: Downloads | null = null
if (host?.use) host.use('downloads').then((d) => { hosted = d as Downloads | null }, () => {})

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch {
    const t = document.createElement('textarea')
    t.value = text
    t.style.cssText = 'position:fixed;opacity:0'
    // Inside an open dialog, focus can only land within it.
    const parent = document.querySelector('dialog[open]') ?? document.body
    parent.append(t); t.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { /* reported below */ }
    t.remove()
    return ok
  }
}

export async function download(filename: string, data: string): Promise<'saved' | 'copied' | 'failed'> {
  if (hosted) { try { await hosted.save({ filename, data }); return 'saved' } catch { return 'failed' } }
  // A sandboxed frame silently ignores downloads, so copy instead of pretending.
  if (host || window.self !== window.top) return (await copyText(data)) ? 'copied' : 'failed'
  const url = URL.createObjectURL(new Blob([data], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'saved'
}


export function CopyButton({ text, label, className = 'btn btn-line' }: { text: () => string; label: string; className?: string }) {
  const [note, setNote] = useState('')
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 2200); return () => clearTimeout(t) }, [note])
  return <button type="button" className={className} onClick={async () => setNote((await copyText(text())) ? 'Copied' : 'Copy was blocked')}><span aria-live="polite">{note || label}</span></button>
}

/* ---------- Live AI: from Claude when it hosts the page, otherwise from api/ask.js ---------- */

type Source = { url: string; title: string }
type Answer = { text: string; sources?: Source[] }
type Options = { onText?: (e: { text: string }) => void; signal?: AbortSignal; webSearch?: boolean; cache?: boolean }
type Ask = (input: string, o: Options) => Promise<Answer>
export interface Live { ask: Ask; web: boolean }

const get = async (url: string): Promise<unknown> => { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? r.json() : null }

/** Where to send questions. The GitHub Pages copy can't answer by itself, so it reads an address from margo-config.json. */
async function endpoint(): Promise<string | null> {
  if (!/^https?:$/.test(location.protocol)) return null
  if (import.meta.env.MODE !== 'single') return './api/ask'
  const set = ((await get('./margo-config.json')) as { answers?: unknown } | null)?.answers
  return typeof set === 'string' && /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)\b/.test(set.trim()) ? new URL('/api/ask', set.trim()).href : null
}

export const askServer = (url: string): Ask => async (input, { onText, signal, webSearch }) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input, webSearch: !!webSearch }), signal })
  if (!r.ok || !r.body) throw new Error('No answer')
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = '', text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) throw new Error('The answer was cut off')
    const lines = (rest + value).split('\n')
    rest = lines.pop()!
    for (const l of lines) {
      const x = JSON.parse(l) as { t?: string; done?: Answer; error?: string }
      if (x.error) throw new Error(x.error)
      if (x.done) return x.done
      if (x.t) onText?.({ text: (text += x.t) })
    }
  }
}

export function useLive(): Live | null {
  const [live, set] = useState<Live | null>(null)
  useEffect(() => { void (async () => {
    try {
      if (host) {
        const ask = (await host.use?.('sample')) as (Ask & { limits: () => Promise<{ webSearch?: boolean }> }) | null | undefined
        if (!ask) return
        let web = false
        try { web = !!(await ask.limits()).webSearch } catch { /* no search */ }
        return set({ ask, web })
      }
      const url = await endpoint(), up = url && ((await get(url)) as { ready?: boolean; webSearch?: boolean } | null)
      if (url && up && up.ready) set({ ask: askServer(url), web: !!up.webSearch })
    } catch { /* stays on built-in answers */ }
  })() }, [])
  return live
}
