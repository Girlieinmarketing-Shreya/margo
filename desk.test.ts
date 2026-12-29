import { expect, it } from 'vitest'
import { blank, campaignBrief, deadlines, fileWeek, friday, mondayOf, parseDesk, quarter, sampleDesk, themesOf } from './desk'

it('works back from launch and keeps prep off weekends', () => {
  const c = { id: 'c', name: 'C', launch: '2027-01-25', audience: '', message: '', offer: '', done: ['brief'] }
  const d = deadlines(c, '2027-01-12')
  expect(d.map((x) => x.state).slice(0, 4)).toEqual(['done', 'late', 'late', 'week'])
  expect(d.filter((x) => x.id !== 'launch').every((x) => ![0, 6].includes(new Date(x.due).getUTCDay()))).toBe(true)
  expect(campaignBrief(c, '2027-01-12')).toContain('[add the audience]')
})
it('finds themes', () => { expect(themesOf('couldn’t pay it all, too expensive')).toEqual(['Price']); expect(themesOf('hello')).toEqual([]) })
it('adds only this week’s competitor notes to the update', () => {
  const s = sampleDesk('2026-12-29'), n = (date: string, kind: 'Competitor' | 'Sales', text: string) => ({ id: text, date, kind, text, source: 'https://a.example' })
  const t = friday({ ...s, notes: [n('2026-12-29', 'Competitor', 'New\nplan'), n('2026-12-01', 'Competitor', 'Older'), n('2026-12-29', 'Sales', 'Rep heard this')] }, '2026-12-29')
  expect(t).toContain('- New / plan (https://a.example, seen Dec 29)'); expect(t).not.toMatch(/Older|Rep heard/)
})
it('files the week and carries unfinished work over', () => {
  const s = sampleDesk('2026-12-29')
  const n = fileWeek(s, '2026-12-29')
  expect([n.week, n.campaigns.length, n.filed.length]).toEqual(['2027-01-04', 2, 1])
  expect(quarter(n)).toMatch(/Week of Dec 28/)
  expect(fileWeek({ ...s, week: '2026-11-30' }, '2026-12-29').week).toBe('2026-12-28')
})
it('empty desks work and bad saves are refused', () => {
  const b = blank('2026-12-29')
  expect(friday(b, '2026-12-29')).not.toMatch(/undefined|NaN/)
  expect(parseDesk(JSON.stringify(sampleDesk('2026-12-29')))).not.toBeNull()
  for (const x of [null, '{', '{}', JSON.stringify({ ...b, week: 'x' }), JSON.stringify({ ...b, notes: [{}] })]) expect(parseDesk(x)).toBeNull()
  expect(mondayOf('2027-01-03')).toBe('2026-12-28')
})
