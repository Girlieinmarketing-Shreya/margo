/** Everything here is plain arithmetic. No AI and no network. */

export interface Row { week: string; product: string; channel: string; device: string; visitors: number; checkouts: number; enrollments: number; revenue: number }
export type Factor = 'traffic' | 'interest' | 'checkout' | 'value'
export const FACTORS: Factor[] = ['traffic', 'interest', 'checkout', 'value']
export interface Totals { visitors: number; checkouts: number; enrollments: number; revenue: number }

const zero = (): Totals => ({ visitors: 0, checkouts: 0, enrollments: 0, revenue: 0 })
export function total(rows: Row[], weeks = 1): Totals {
  const t = zero()
  for (const r of rows) { t.visitors += r.visitors; t.checkouts += r.checkouts; t.enrollments += r.enrollments; t.revenue += r.revenue }
  for (const k of Object.keys(t) as (keyof Totals)[]) t[k] /= weeks
  return t
}
const div = (a: number, b: number) => (b > 0 ? a / b : 0)
export const measure = (t: Totals, f: Factor) => f === 'traffic' ? t.visitors : f === 'interest' ? div(t.checkouts, t.visitors) : f === 'checkout' ? div(t.enrollments, t.checkouts) : div(t.revenue, t.enrollments)
export const change = (now: number, was: number) => (was ? now / was - 1 : 0)

/**
 * Splits a revenue change between the four steps so the parts add up exactly
 * (log-mean Divisia decomposition: revenue = visitors x start rate x finish rate x order value).
 */
export function split(was: Totals, now: Totals): Record<Factor, number> {
  const out = { traffic: 0, interest: 0, checkout: 0, value: 0 }
  const d = now.revenue - was.revenue
  if (Math.abs(d) < 1e-9) {
    if (was.revenue <= 0) return out
  } else if (was.revenue <= 0 || now.revenue <= 0) {
    // A step that hit zero (or came back from it) takes the whole change.
    const dead = was.revenue <= 0 ? was : now
    out[FACTORS.find((f) => measure(dead, f) <= 0) ?? 'traffic'] = d
    return out
  }
  const L = Math.abs(d) < 1e-9 ? now.revenue : d / Math.log(now.revenue / was.revenue)
  for (const f of FACTORS) out[f] = L * Math.log(measure(now, f) / measure(was, f))
  return out
}

export interface Place { dim: 'device' | 'channel'; name: string; share: number }
export type Certainty = 'strong' | 'maybe' | 'noise' | 'unknown'
export interface Case {
  product: string; week: string; compared: number
  was: Totals; now: Totals; delta: number; pct: number; up: boolean
  parts: Record<Factor, number>; culprit: Factor; place: Place | null
  /** Totals for the place where the culprit struck. */
  at: { was: Totals; now: Totals }
  /** Revenue moved by the culprit at that place, per week. */
  worth: number
  certainty: Certainty; z: number | null; quiet: boolean
  series: Record<Factor, number[]>; weeks: string[]
  /** The loudest percentage move that explains little of the change. */
  hunch: { factor: Factor; name: string; pct: number; share: number } | null
}

export const uniq = (a: string[]) => [...new Set(a)]
const sd = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) }

function certaintyOf(f: Factor, prior: Row[], cur: Row[], priorWeeks: string[]): { c: Certainty; z: number | null } {
  let z: number | null = null
  if (f === 'interest' || f === 'checkout') {
    const a = total(prior), b = total(cur)
    const [k0, n0, k1, n1] = f === 'interest' ? [a.checkouts, a.visitors, b.checkouts, b.visitors] : [a.enrollments, a.checkouts, b.enrollments, b.checkouts]
    if (n0 > 0 && n1 > 0) { const p = (k0 + k1) / (n0 + n1); const se = Math.sqrt(p * (1 - p) * (1 / n0 + 1 / n1)); if (se > 0) z = (k1 / n1 - k0 / n0) / se }
  } else if (priorWeeks.length >= 4) {
    const h = priorWeeks.map((w) => measure(total(prior.filter((r) => r.week === w)), f))
    const s = sd(h) * Math.sqrt(1 + 1 / h.length)
    if (s > 0) z = (measure(total(cur), f) - h.reduce((x, y) => x + y, 0) / h.length) / s
  }
  // Several places are searched before one is named, so the bar for "strong" is set high.
  return { z, c: z === null ? 'unknown' : Math.abs(z) >= 3 ? 'strong' : Math.abs(z) >= 2 ? 'maybe' : 'noise' }
}

export function investigate(all: Row[], product: string, compare: number): Case | null {
  const rows = product === 'All products' ? all : all.filter((r) => r.product === product)
  const weeks = uniq(rows.map((r) => r.week)).sort()
  if (weeks.length < 2) return null
  const week = weeks[weeks.length - 1]
  const past = weeks.slice(0, -1)
  const base = past.slice(-compare)
  const cur = rows.filter((r) => r.week === week), old = rows.filter((r) => base.includes(r.week))
  const was = total(old, base.length), now = total(cur)
  const delta = now.revenue - was.revenue, up = delta > 0

  const segs = uniq([...cur, ...old].map((r) => `${r.product}\u0000${r.channel}\u0000${r.device}`)).map((k) => {
    const [p, channel, device] = k.split('\u0000')
    const hit = (r: Row) => r.product === p && r.channel === channel && r.device === device
    const w = total(old.filter(hit), base.length), n = total(cur.filter(hit))
    return { p, channel, device, was: w, now: n, parts: split(w, n) }
  })
  const parts = { traffic: 0, interest: 0, checkout: 0, value: 0 }
  for (const s of segs) for (const f of FACTORS) parts[f] += s.parts[f]
  const dir = up ? 1 : -1
  const culprit = [...FACTORS].sort((a, b) => dir * (parts[b] - parts[a]))[0]

  // Name a single device or channel only when it holds most of the culprit's effect and more than its usual share of revenue.
  let place: Place | null = null, best = 0
  for (const dim of ['device', 'channel'] as const) {
    const names = uniq(segs.map((s) => s[dim]))
    if (names.length < 2) continue
    for (const name of names) {
      const mine = segs.filter((s) => s[dim] === name)
      const share = parts[culprit] ? mine.reduce((x, s) => x + s.parts[culprit], 0) / parts[culprit] : 0
      const usual = div(mine.reduce((x, s) => x + s.was.revenue, 0), was.revenue)
      const score = Math.min(share, 1) - usual
      if (share >= 0.6 && score > 0.15 && score > best) { best = score; place = { dim, name, share: Math.min(1, share) } }
    }
  }
  const pl = place as Place | null
  const here = (r: Row) => !pl || r[pl.dim] === pl.name
  const at = { was: total(old.filter(here), base.length), now: total(cur.filter(here)) }
  const worth = segs.filter((s) => !pl || s[pl.dim] === pl.name).reduce((x, s) => x + s.parts[culprit], 0)
  const span = culprit === 'traffic' || culprit === 'value' ? past.slice(-8) : base
  const { c, z } = certaintyOf(culprit, rows.filter((r) => span.includes(r.week) && here(r)), cur.filter(here), span)

  let hunch: Case['hunch'] = null
  for (const s of segs) for (const f of FACTORS) {
    const a = measure(s.was, f), m = change(measure(s.now, f), a), share = delta ? s.parts[f] / delta : 0
    if (!a || f === culprit || Math.abs(m) < 0.1 || Math.sign(m) !== dir || Math.abs(share) > 0.25) continue
    if (!hunch || Math.abs(m) > Math.abs(hunch.pct)) hunch = { factor: f, name: [s.channel, s.device].filter((x) => x !== 'All').join(', ').toLowerCase() || 'overall', pct: m, share }
  }
  const pct = change(now.revenue, was.revenue)
  const series = Object.fromEntries(FACTORS.map((f) => [f, weeks.map((w) => measure(total(rows.filter((r) => r.week === w)), f))])) as Case['series']
  return { product, week, compared: base.length, was, now, delta, pct, up, parts, culprit, place, at, worth, certainty: c, z, quiet: Math.abs(pct) < 0.03, series, weeks, hunch }
}

/** Per group, two-sided 5% significance, 80% power. */
export function sampleSize(p1: number, lift: number) {
  const p2 = Math.min(0.999, p1 * (1 + lift))
  return Math.ceil(((1.959964 + 0.841621) ** 2 * (p1 * (1 - p1) + p2 * (1 - p2))) / (p2 - p1) ** 2)
}

/* ---------- Spreadsheet in ---------- */

export const FIELDS = ['week', 'product', 'channel', 'device', 'visitors', 'checkouts', 'enrollments', 'revenue'] as const
export type Field = (typeof FIELDS)[number]
export const REQUIRED: Field[] = ['week', 'visitors', 'checkouts', 'enrollments', 'revenue']
export type Mapping = Partial<Record<Field, number>>

const NAMES: Record<Field, RegExp> = {
  week: /week|date|\bday\b|period/i,
  product: /product|course|exam|line of business/i,
  channel: /channel|source|medium/i,
  device: /device|platform/i,
  visitors: /visitor|session|users|visits|traffic/i,
  checkouts: /checkout|begin|cart/i,
  enrollments: /enrol|order|purchase|transaction|conversions\b/i,
  revenue: /revenue|sales|value|amount/i,
}

export function readTable(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '')
  const first = s.slice(0, s.search(/[\r\n]|$/))
  const sep = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const out: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"' && !cell) q = true
    else if (c === sep) { row.push(cell.trim()); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell.trim()); out.push(row); row = []; cell = '' }
    else cell += c
  }
  row.push(cell.trim()); out.push(row)
  return out.filter((r) => r.some(Boolean))
}

export function guessMapping(header: string[]): Mapping {
  const m: Mapping = {}, used = new Set<number>()
  for (const f of FIELDS) {
    const exact = header.findIndex((h, i) => !used.has(i) && h.toLowerCase() === f)
    const i = exact >= 0 ? exact : header.findIndex((h, j) => !used.has(j) && NAMES[f].test(h) && !/rate|%|per /i.test(h))
    if (i >= 0) { m[f] = i; used.add(i) }
  }
  return m
}

const toNum = (s = '') => { const v = s.replace(/[$€£,\s]/g, ''); return v === '' ? NaN : Number(v) }
const iso = (d: Date) => d.toISOString().slice(0, 10)
function toDate(s: string): Date | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), y = 0, mo = 0, d = 0
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]]
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s))) [mo, d, y] = [+m[1], +m[2], +m[3] < 100 ? 2000 + +m[3] : +m[3]]
  else if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) [y, mo, d] = [+m[1], +m[2], +m[3]]
  else return null
  const t = new Date(Date.UTC(y, mo - 1, d))
  return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? t : null
}
const monday = (d: Date) => iso(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5))

export function toRows(table: string[][], m: Mapping, history = 0): { rows: Row[]; notes: string[]; error?: string } {
  const missing = REQUIRED.filter((f) => m[f] === undefined)
  if (missing.length) return { rows: [], notes: [], error: `Still needed: ${missing.join(', ')}. Match them to your columns below.` }
  const body = table.slice(1), notes: string[] = []
  const get = (r: string[], f: Field) => (m[f] === undefined ? '' : r[m[f]!] ?? '')
  const dates = body.map((r) => toDate(get(r, 'week')))
  const dated = dates.filter(Boolean).length > body.length / 2
  const raw: (Row & { day: string })[] = []
  let skipped = 0
  body.forEach((r, i) => {
    const n = { visitors: toNum(get(r, 'visitors')), checkouts: toNum(get(r, 'checkouts')), enrollments: toNum(get(r, 'enrollments')), revenue: toNum(get(r, 'revenue')) }
    const wk = get(r, 'week')
    if (Object.values(n).some((v) => !Number.isFinite(v) || v < 0) || !wk || (dated && !dates[i])) { skipped++; return }
    raw.push({ ...n, week: dated ? monday(dates[i]!) : wk, day: dated ? iso(dates[i]!) : wk, product: get(r, 'product') || 'All', channel: get(r, 'channel') || 'All', device: get(r, 'device') || 'All' })
  })
  if (skipped) notes.push(`${skipped} ${skipped === 1 ? 'row was' : 'rows were'} skipped because a number or date couldn’t be read.`)
  let weeks = uniq(raw.map((r) => r.week)).sort()
  const days = uniq(raw.map((r) => r.day))
  let rows: Row[] = raw.map(({ day: _day, ...r }) => r)
  if (dated && days.length > weeks.length * 1.5) {
    const last = weeks[weeks.length - 1], n = uniq(raw.filter((r) => r.week === last).map((r) => r.day)).length
    if (n < 7) { rows = rows.filter((r) => r.week !== last); weeks = weeks.slice(0, -1); notes.push(`The latest week has only ${n} ${n === 1 ? 'day' : 'days'} of data, so it was left out.`) }
    notes.push('Daily rows were grouped into weeks starting Monday.')
  }
  const t = total(rows)
  if (t.checkouts > t.visitors || t.enrollments > t.checkouts) return { rows: [], notes, error: 'The funnel runs backwards: check that visitors, checkouts and enrollments are matched to the right columns.' }
  if (!weeks.length || weeks.length + history < 2) return { rows: [], notes, error: 'At least two full weeks are needed to spot a change.' }
  if (weeks.length + history < 5) notes.push('Fewer than five weeks of history, so certainty will be limited.')
  return { rows, notes }
}

/* ---------- Sample ---------- */

/** `extra` adds made-up weeks after the first, so the weekly routine can be tried out. */
export function sampleRows(today = new Date(), extra = 0): Row[] {
  let s = 11
  const jit = (a: number) => { s = (s * 16807) % 2147483647; return 1 + (s / 2147483647 - 0.5) * 2 * a }
  const last = new Date(`${monday(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())))}T00:00:00Z`).getTime() - 7 * 864e5
  const mix = [['Organic search', 0.4, 1], ['Paid search', 0.28, 1.05], ['Paid social', 0.22, 0.6], ['Email', 0.1, 1.6]] as const
  const out: Row[] = []
  for (let w = 9; w >= -extra; w--) for (const [product, base, aov] of [['LSAT', 14000, 620], ['MCAT', 18000, 740]] as const)
    for (const [channel, share, q] of mix) for (const [device, ds, start, fin] of [['Mobile', 0.6, 0.075, 0.25], ['Desktop', 0.4, 0.095, 0.35]] as const) {
      const now = w === 0
      let v = base * share * ds * jit(0.03), a = start * q * jit(0.025), f = fin * jit(0.03)
      if (now && product === 'LSAT') { if (device === 'Mobile') f *= 0.62; if (channel === 'Email' && device === 'Desktop') v *= 0.66; if (channel === 'Paid social') v *= 1.12 }
      if (now && product === 'MCAT') { if (channel === 'Paid search') v *= 0.55; if (channel === 'Email' && device === 'Mobile') f *= 0.8 }
      if (w === -1) { if (product === 'LSAT' && device === 'Mobile') f *= 0.88; if (product === 'MCAT') { if (channel === 'Paid search') v *= 0.92; if (device === 'Desktop') a *= 0.72 } }
      const visitors = Math.round(v), checkouts = Math.round(v * a), enrollments = Math.round(checkouts * f)
      out.push({ week: iso(new Date(last - w * 7 * 864e5)), product, channel, device, visitors, checkouts, enrollments, revenue: Math.round(enrollments * aov * jit(0.015)) })
    }
  return out
}
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map((c) => { const t = String(c); const safe = typeof c === 'string' && /^[=+@-]/.test(t) ? `'${t}` : t; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe }).join(',')).join('\r\n')
