import { useEffect, useRef, useState } from 'react'
import { campaignBrief, deadlines, nice, plus, STEPS, uid, type Campaign, type Note } from './desk'
import { CopyButton, type Live } from './ui'

export function Campaigns({ list, set, today }: { list: Campaign[]; set: (c: Campaign[]) => void; today: string }) {
  const [name, setName] = useState(''), [date, setDate] = useState(plus(today, 28))
  const edit = (id: string, p: Partial<Campaign>) => set(list.map((c) => (c.id === id ? { ...c, ...p } : c)))
  return <>
    <ul className="border-t rule">{[...list].sort((a, b) => a.launch.localeCompare(b.launch)).map((c) => { const due = deadlines(c, today), next = due.find((d) => d.state !== 'done'); return (
      <li key={c.id} className="border-b rule"><details open={list.length === 1}><summary className="cursor-pointer py-4"><b className="text-[1.05rem]">{c.name}</b> <span className="soft">launches {nice(c.launch)}, {c.done.length} of {STEPS.length} done.</span> {next && <span className={next.state === 'late' ? 'font-semibold text-bad' : ''}>Next: {next.name}, {nice(next.due)}</span>}</summary>
        <div className="grid gap-x-10 gap-y-5 pb-6 @4xl:grid-cols-2">
          <ul>{due.map((d) => <li key={d.id}><label className="flex min-h-[44px] cursor-pointer items-center gap-3"><input type="checkbox" className="size-5 accent-blue" checked={d.state === 'done'} onChange={() => edit(c.id, { done: d.state === 'done' ? c.done.filter((x) => x !== d.id) : [...c.done, d.id] })} /><span className={`flex-1 ${d.state === 'done' ? 'soft line-through' : ''}`}>{d.name} <span className="soft">{d.team}</span></span><span className={d.state === 'late' ? 'font-semibold text-bad' : d.state === 'week' ? 'font-semibold' : 'soft'}>{nice(d.due)}{d.state === 'late' ? ', late' : ''}</span></label></li>)}</ul>
          <div className="grid content-start gap-3"><label><span className="soft text-sm">Launch</span><input type="date" className="field" value={c.launch} onChange={(e) => e.target.value && edit(c.id, { launch: e.target.value })} /></label>{(['audience', 'message', 'offer'] as const).map((k) => <label key={k}><span className="soft text-sm capitalize">{k}</span><input type="text" className="field" value={c[k]} onChange={(e) => edit(c.id, { [k]: e.target.value })} /></label>)}
            <div className="flex flex-wrap items-center gap-4"><CopyButton label="Copy the brief for every team" text={() => campaignBrief(c, today)} /><button type="button" className="textlink" onClick={() => set(list.filter((x) => x.id !== c.id))}>Remove</button></div></div>
        </div></details></li>) })}</ul>
    <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (!name.trim() || !date) return; set([...list, { id: uid(), name: name.trim(), launch: date, audience: '', message: '', offer: '', done: [] }]); setName('') }}>
      <label className="flex-1 basis-64"><span className="font-semibold">New campaign</span><input type="text" className="field" value={name} onChange={(e) => setName(e.target.value)} /></label><label className="w-44"><span className="font-semibold">Launch date</span><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></label><button className="btn btn-main" type="submit">Plan it</button></form>
  </>
}

const LOOK: [string, string][] = [['Prices and offers', 'current course prices, discounts and payment plans'], ['What’s new', 'new courses, features or announcements from the last three months'], ['How they sell it', 'the main promise and headline on their course pages']]
/** Without live search, the same form opens ready-made web searches. Well-known names in each exam, not a ranking. */
const RIVALS: Record<string, string[]> = { LSAT: ['7Sage', 'LSAT Demon', 'Kaplan', 'The Princeton Review'], MCAT: ['UWorld', 'Kaplan', 'The Princeton Review', 'Jack Westin'] }
const WORDS = ['course price discount', 'new course announcement', 'prep course']
const searches = (exam: string, look: number, who: string) => (who.trim() ? who.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6) : RIVALS[exam]).map((name) => ({ name, url: `https://www.google.com/search?q=${encodeURIComponent(`${name} ${exam} ${WORDS[look]}`)}` }))

export function Competitors({ notes: all, set, today, live }: { notes: Note[]; set: (n: Note[]) => void; today: string; live: Live | null }) {
  const [exam, setExam] = useState('LSAT'), [look, setLook] = useState(0), [who, setWho] = useState('')
  const [text, setText] = useState(''), [link, setLink] = useState('')
  const [links, setLinks] = useState<{ title: string; list: { name: string; url: string }[] } | null>(null)
  const [r, setR] = useState<{ text: string; busy: boolean; ok?: boolean; sources: { url: string; title: string }[] } | null>(null)
  const ctl = useRef<AbortController | null>(null)
  useEffect(() => () => ctl.current?.abort(), [])
  const notes = all.filter((n) => n.kind === 'Competitor').sort((a, b) => b.date.localeCompare(a.date))
  const save = (t: string, source: string) => set([{ id: uid(), date: today, kind: 'Competitor', text: t, source }, ...all])
  const web = (u: string) => /^https?:\/\//.test(u)
  const search = async () => {
    const c = new AbortController(); ctl.current?.abort(); ctl.current = c; setR({ text: 'Searching the web…', busy: true, sources: [] })
    try {
      const a = await live!.ask(`Search the web, then answer for a marketer at a test prep company. Find ${LOOK[look][1]} for ${exam} prep from ${who.trim() || 'the main competitors'}.\nToday is ${today}. Up to 5 short lines, one per company: what you found, and the date on the page if shown. Only include what a source states. Say "not found" rather than guess. No markdown.`, { signal: c.signal, webSearch: true, cache: false, onText: (e) => { if (!c.signal.aborted) setR({ text: e.text, busy: true, sources: [] }) } })
      if (!c.signal.aborted) setR({ text: a.text, busy: false, ok: true, sources: (a.sources ?? []).filter((x) => web(x.url)) })
    } catch { if (!c.signal.aborted) setR({ text: 'The search didn’t finish. Try again in a minute.', busy: false, sources: [] }) }
  }
  return <div className="grid gap-11">
    <section aria-labelledby="cs"><h2 id="cs" className="text-[1.45rem]">Search now</h2>
      <p className="soft mt-0.5">{live?.web ? 'Claude searches the web and lists its sources.' : 'Pick what you need and Margo sets up a web search for each company.'}</p>
        <form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); if (live?.web) void search(); else setLinks({ title: `${LOOK[look][0]}, ${exam}`, list: searches(exam, look, who) }) }}>
          <div role="group" aria-label="What to look for" className="flex flex-wrap gap-2">{LOOK.map(([t], i) => <button key={t} type="button" aria-pressed={look === i} onClick={() => setLook(i)} className={`min-h-[44px] rounded-lg border-[1.5px] px-3.5 font-semibold ${look === i ? 'border-navy bg-navy text-white' : 'border-edge bg-white hover:border-navy'}`}>{t}</button>)}</div>
          <div className="flex flex-wrap items-end gap-3"><label className="w-28"><span className="font-semibold">Exam</span><select className="field" value={exam} onChange={(e) => setExam(e.target.value)}><option>LSAT</option><option>MCAT</option></select></label><label className="flex-1 basis-56"><span className="font-semibold">Companies (optional)</span><input type="text" maxLength={120} className="field" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Leave empty for the main ones" /></label>{r?.busy ? <button type="button" className="btn btn-line" onClick={() => { ctl.current?.abort(); setR(null) }}>Stop</button> : <button className="btn btn-main" type="submit">Search</button>}</div></form>
        {r && <div role="status" className="mt-5 rounded-xl border rule bg-white p-5"><p className="whitespace-pre-line">{r.text}</p>{r.ok && <>{r.sources.length ? <><h3 className="mt-4">Sources</h3><ul className="mt-1 text-[15px]">{r.sources.map((x) => <li key={x.url} className="[overflow-wrap:anywhere]"><a className="text-blue underline underline-offset-4" href={x.url} target="_blank" rel="noopener noreferrer">{x.title || x.url}</a></li>)}</ul><p className="soft mt-2 text-[15px]">Open the source before you quote a price or date.</p></> : <p className="mt-2 font-semibold text-bad">No sources came back, so treat this as unverified.</p>}<button type="button" className="btn btn-line mt-3" onClick={() => { save(r.text.slice(0, 900), r.sources[0]?.url ?? 'AI search, no source'); setR(null) }}>Save it</button></>}</div>}
        {links && !live?.web && <div role="status" className="mt-5 rounded-xl border rule bg-white p-5"><h3>{links.title}</h3><ul className="mt-2 border-t rule">{links.list.map((x) => <li key={x.name} className="flex flex-wrap items-center justify-between gap-x-6 border-b rule py-1"><b className="font-semibold">{x.name}</b><a className="inline-flex min-h-[44px] items-center text-blue underline underline-offset-4" href={x.url} target="_blank" rel="noopener noreferrer">Search the web<span className="sr-only"> for {x.name}</span></a></li>)}</ul><p className="soft mt-3 text-[15px]">Each link opens in a new tab. Save what you find below, with its link, and it goes into the Friday update.</p></div>}</section>
    <section aria-labelledby="cl"><h2 id="cl" className="text-[1.45rem]">What you’ve saved</h2><p className="soft mt-0.5">This week’s notes go into the Friday update.</p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; save(text.trim(), link.trim()); setText(''); setLink('') }}><label className="flex-[2] basis-64"><span className="font-semibold">What did you see?</span><input type="text" className="field" value={text} onChange={(e) => setText(e.target.value)} /></label><label className="flex-1 basis-44"><span className="font-semibold">Link</span><input type="text" className="field" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label><button className="btn btn-line" type="submit">Save note</button></form>
      {notes.length ? <ul className="mt-5 border-t rule">{notes.map((n) => <li key={n.id} className="flex flex-wrap items-start gap-x-6 border-b rule py-3"><div className="flex-1 basis-72"><p className="whitespace-pre-line">{n.text}</p><p className="soft text-[15px] [overflow-wrap:anywhere]">Seen {nice(n.date)}. {web(n.source) ? <a className="underline underline-offset-4" href={n.source} target="_blank" rel="noopener noreferrer">{n.source}</a> : n.source || 'No link saved.'}</p></div><button type="button" className="textlink" onClick={() => set(all.filter((x) => x.id !== n.id))}>Remove<span className="sr-only"> {n.text.slice(0, 40)}</span></button></li>)}</ul> : <p className="mt-5">Nothing saved yet.</p>}</section>
  </div>
}
