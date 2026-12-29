import { expect, it } from 'vitest'
import { FACTORS, guessMapping, investigate, readTable, sampleRows, sampleSize, split, toCsv, toRows, FIELDS, type Row } from './engine'
import { briefs, factCheck, facts, jira, moves, prompt, summary, tasks } from './story'

const rows = sampleRows(new Date(2026, 11, 29))
const lsat = investigate(rows, 'LSAT', 4)!, mcat = investigate(rows, 'MCAT', 4)!

it('finds both planted culprits, the place and strong evidence', () => {
  expect([lsat.culprit, lsat.place?.name, lsat.certainty, lsat.up]).toEqual(['checkout', 'Mobile', 'strong', false])
  expect([mcat.culprit, mcat.place?.name, mcat.certainty]).toEqual(['traffic', 'Paid search', 'strong'])
})
it('parts add up to the whole change', () => {
  for (const c of [lsat, mcat, investigate(rows, 'All products', 1)!]) expect(FACTORS.reduce((s, f) => s + c.parts[f], 0)).toBeCloseTo(c.delta, 4)
})
it('zero steps take the whole change', () => {
  const a = { visitors: 100, checkouts: 10, enrollments: 2, revenue: 1000 }
  expect(split(a, { visitors: 100, checkouts: 10, enrollments: 0, revenue: 0 }).checkout).toBe(-1000)
  expect(split(a, { visitors: 0, checkouts: 0, enrollments: 0, revenue: 0 }).traffic).toBe(-1000)
})
it('the hunch is loud but explains little', () => { expect(lsat.hunch).not.toBeNull(); expect(Math.abs(lsat.hunch!.share)).toBeLessThan(0.25) })
it('a steady week is quiet and not called strong', () => {
  const flat: Row[] = ['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26', '2026-02-02', '2026-02-09'].map((week, i) => ({ week, product: 'All', channel: 'All', device: 'All', visitors: 1000 + (i % 2) * 8, checkouts: 100, enrollments: 25, revenue: 15000 }))
  const c = investigate(flat, 'All products', 4)!
  expect(c.quiet).toBe(true); expect(c.certainty).not.toBe('strong')
})
it('round-trips its own CSV', () => {
  const t = readTable(toCsv([[...FIELDS], ...rows.map((r) => FIELDS.map((f) => r[f]))]))
  const out = toRows(t, guessMapping(t[0]))
  expect(out.error).toBeUndefined(); expect(out.rows).toEqual(rows)
})
it('reads messy exports: tabs, synonyms, currency, US dates, daily rows, partial week', () => {
  const lines = ['Date\tSessions\tBegin checkout\tCheckout rate\tPurchases\tTotal revenue']
  for (let d = 5; d <= 27; d++) lines.push(`1/${d}/2026\t1,000\t100\t10%\t20\t"$12,000.50"`)
  lines.push('Total\tx\t\t\t\t')
  const t = readTable(lines.join('\r\n')), out = toRows(t, guessMapping(t[0]))
  expect(out.error).toBeUndefined()
  expect([...new Set(out.rows.map((r) => r.week))]).toEqual(['2026-01-05', '2026-01-12', '2026-01-19'])
  expect(out.rows[0].revenue).toBe(12000.5); expect(out.notes.join()).toMatch(/1 row was skipped.*left out/)
})
it('accepts one new week when there is history', () => {
  const t = [['week', 'visitors', 'checkouts', 'enrollments', 'revenue'], ['2026-01-05', '100', '10', '2', '900']]
  expect(toRows(t, guessMapping(t[0])).error).toMatch(/two full weeks/); expect(toRows(t, guessMapping(t[0]), 6).error).toBeUndefined()
})
it('explains missing and swapped columns', () => {
  expect(toRows([['week', 'visitors'], ['2026-01-05', '3']], { week: 0, visitors: 1 }).error).toMatch(/checkouts/)
  expect(toRows([['a'], ['2026-01-05', '3', '9', '1', '5']], { week: 0, visitors: 1, checkouts: 2, enrollments: 3, revenue: 4 }).error).toMatch(/backwards/)
})
it('sample size matches the textbook value', () => expect(Math.abs(sampleSize(0.02, 0.2) - 21106)).toBeLessThan(20))
it('writes clean hand-offs for every move', () => {
  const flipped = rows.map((r) => (r.week === lsat.week ? { ...r, enrollments: r.enrollments * 2, checkouts: r.checkouts * 1.2, revenue: r.revenue * 2 } : r))
  for (const c of [lsat, mcat, investigate(flipped, 'LSAT', 4)!, { ...lsat, culprit: 'value' as const }, { ...lsat, culprit: 'interest' as const }]) for (const m of moves(c)) {
    const s = [summary(c, m, 0.2), jira(c, m, 0.2), prompt(c, m, 0.2), JSON.stringify([tasks(c, m, 0.2, '2027-01-04'), briefs(c, m)])].join()
    expect(s).not.toMatch(/undefined|NaN|Infinity|null/)
  }
})
it('fact-check passes our own summary and catches planted mistakes', () => {
  for (const c of [lsat, mcat]) for (const m of moves(c).filter((x) => x.metric)) expect(factCheck(summary(c, m, 0.2).replace(/previous 4-week/, ''), facts(c, m, 0.2)).filter((p) => p.status === 'bad').map((p) => p.text)).toEqual([])
  const bad = factCheck('Revenue fell 18% and 68% is the average', facts(lsat, moves(lsat)[1], 0.2)).filter((p) => p.status === 'bad').map((p) => p.text)
  expect(bad).toEqual(['68%'])
})
