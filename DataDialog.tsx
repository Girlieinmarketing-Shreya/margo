import { useEffect, useRef, useState } from 'react'
import { FIELDS, guessMapping, readTable, REQUIRED, sampleRows, toCsv, toRows, type Field, type Mapping, type Row } from './engine'
import { download } from './ui'

export function DataDialog({ history, onClose, onLoad }: { history: number; onClose: () => void; onLoad: (rows: Row[], name: string, notes: string[]) => void }) {
  const dlg = useRef<HTMLDialogElement>(null)
  const [table, setTable] = useState<string[][] | null>(null)
  const [map, setMap] = useState<Mapping>({})
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [over, setOver] = useState(false)
  const [saved, setSaved] = useState('')
  useEffect(() => { const d = dlg.current!; if (!d.open) d.showModal(); return () => d.close() }, [])

  const take = (text: string, from: string) => {
    const t = readTable(text)
    if (t.length < 2 || t[0].length < 5) { setTable(null); setErr('That doesn’t look like a table with at least five columns. Copy the header row too, or export as CSV.'); return }
    const m = guessMapping(t[0]), r = toRows(t, m, history)
    setName(from); setErr(r.error ?? ''); setTable(t); setMap(m)
  }
  const file = async (f?: File) => {
    if (!f) return
    if (/\.(xlsx?|numbers)$/i.test(f.name)) { setTable(null); setErr('Excel files can’t be read directly. Copy the cells and paste them here, or save as CSV.'); return }
    if (f.size > 20e6) { setErr('That file is over 20 MB. Export weekly totals instead.'); return }
    take(await f.text(), f.name)
  }
  const result = table && toRows(table, map, history)
  return (
    <dialog ref={dlg} aria-labelledby="dd-h" onCancel={(e) => { e.preventDefault(); onClose() }} className="m-auto bg-paper text-navy max-h-[92dvh] w-[min(760px,94vw)] overflow-y-auto rounded-3xl p-6 sm:p-9">
      <div className="flex items-start justify-between gap-4"><h2 id="dd-h" className="text-[clamp(1.6rem,3vw,2.1rem)]">Load your numbers</h2><button type="button" className="textlink" onClick={onClose}>Close</button></div>
      <p className="mt-3">The file is read inside this browser tab. It isn’t uploaded. Your weekly totals are remembered in this browser so Margo can compare later weeks.{history > 0 && ' You only need to add the newest week.'}</p>
      <label onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void file(e.dataTransfer.files[0]) }}
        className={`mt-5 grid cursor-pointer place-items-center rounded-2xl border-3 border-dashed p-7 text-center transition-colors focus-within:border-coral ${over ? 'border-blue bg-mint' : 'border-navy hover:bg-white'}`}>
        <span className="font-display text-xl font-bold">Drop a CSV here, or choose a file</span>
        <input type="file" id="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => { void file(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      <label htmlFor="paste" className="mt-5 block font-semibold">Or paste cells straight from Excel or Google Sheets</label>
      <textarea id="paste" rows={3} spellCheck={false} placeholder="Include the header row" className="mt-1 w-full rounded-xl border-2 border-navy bg-white p-3 text-base" onChange={(e) => { if (e.target.value.trim()) take(e.target.value, 'Pasted data') }} />
      {err && !table && <p role="alert" className="mt-3 rounded-xl bg-coral px-4 py-3 font-semibold">{err}</p>}
      {table && result && (
        <div className="mt-6">
          <h3>Match your columns</h3>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {FIELDS.map((f: Field) => <label key={f} className="block"><span className="text-[15px] font-semibold capitalize">{f}{REQUIRED.includes(f) ? '' : <span className="soft font-normal normal-case"> (optional)</span>}</span>
              <select value={map[f] ?? ''} onChange={(e) => setMap({ ...map, [f]: e.target.value === '' ? undefined : Number(e.target.value) })} className="mt-1 h-11 w-full rounded-lg border-2 border-navy bg-white px-2"><option value="">None</option>{table[0].map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select></label>)}
          </div>
          {result.error ? <p role="alert" className="mt-4 rounded-xl bg-coral px-4 py-3 font-semibold">{result.error}</p> : (
            <div className="mt-5 flex flex-wrap items-center gap-4"><button type="button" className="btn btn-main" onClick={() => onLoad(result.rows, name, result.notes)}>Use these numbers</button><span>{result.rows.length.toLocaleString('en-US')} rows, {((n) => `${n} ${n === 1 ? 'week' : 'weeks'}`)(new Set(result.rows.map((r) => r.week)).size)}</span></div>
          )}
          {result.notes.map((n) => <p key={n} className="soft mt-2 text-[15px]">{n}</p>)}
        </div>
      )}
      <p className="mt-6 border-t-2 rule pt-4 text-[15px]">Checkouts means people who started checkout. One row per week, product, channel and device works best. <button type="button" className="textlink min-h-0!" onClick={async () => setSaved({ saved: 'Template downloaded.', copied: 'Template copied. Paste it into a sheet.', failed: 'That didn’t save.' }[await download('margo-template.csv', toCsv([[...FIELDS], ...sampleRows().map((r) => FIELDS.map((f) => r[f]))]))])}>Get the sample as a template</button> <span role="status">{saved}</span></p>
    </dialog>
  )
}
