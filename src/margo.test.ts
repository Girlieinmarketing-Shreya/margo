import { expect, it } from 'vitest'
import { blank, friday, plus, sampleDesk } from './desk'
import { sampleRows } from './engine'
import { SAMPLE_LINKS, sampleLeads } from './winback'
import { weekly, answer, briefing, context, deskForUpdate, findDate, issues, mergeRows, result, start, started, type State } from './margo'

const day = '2026-12-29', at = new Date(2026, 11, 29)
const S = (): State => ({ desk: sampleDesk(day), rows: sampleRows(at), source: null, actions: [], hidden: [], skipped: 0, leads: [], leadsReal: false, links: SAMPLE_LINKS, times: {} })
it('ranks the costliest problem first and every problem has evidence and solutions', () => {
  const l = issues(S(), day)
  expect(l.slice(0, 2).map((i) => i.title)).toEqual(['MCAT: fewer visitors from paid search', 'LSAT: checkout is losing people on mobile'])
  expect(new Set(l.map((i) => i.area))).toEqual(new Set(['Revenue']))
  for (const i of l) { expect(i.solutions.length).toBeGreaterThan(1); expect(i.evidence.length).toBeGreaterThan(0); expect(JSON.stringify([i.title, i.stake, i.problem, i.evidence, i.solutions.map((x) => [x.title, x.time])])).not.toMatch(/undefined|NaN|Infinity/) }
})
it('starting a solution tracks it once and moves the problem down', () => {
  let s = S(); const i = issues(s, day)[0]
  s = start(start(s, i, i.solutions[0], day), i, i.solutions[0], day)
  expect(s.actions.length).toBe(1); expect(started(s, i)).toBe(true); expect(issues(s, day)[0].key).not.toBe(i.key)
  expect(result(s.actions[0], s.rows)).toBeNull()
})
it('follows up when the next week arrives', () => {
  let s = S(); const i = issues(s, day)[1]
  s = start(s, i, i.solutions[1], day)
  const rows = sampleRows(at, 1)
  expect(rows.slice(0, s.rows.length)).toEqual(s.rows)
  s = { ...s, rows }
  expect(result(s.actions[0], rows)).toMatchObject({ better: true, same: false })
  expect(friday(deskForUpdate(s), day)).toMatch(/FOLLOW-UP[\s\S]*Shorten checkout/)
  expect(issues(s, plus(day, 7)).find((x) => x.area === 'Revenue')!.title).toMatch(/MCAT/)
})
it('late steps can be done, and clashes moved', () => {
  let s = S(); s.desk.campaigns.push({ ...s.desk.campaigns[0], id: 'z', name: 'Rush', launch: plus(day, 5), done: [] })
  const l = issues(s, day).filter((x) => x.area === 'Campaigns'); expect(l.length).toBeGreaterThan(2)
  s = start(s, l[0], l[0].solutions[1], day); expect(issues(s, day).some((x) => x.key === l[0].key)).toBe(false)
})
it('the ask bar logs, schedules and answers', () => {
  const s = S()
  expect(answer('Why did students stop?', { ...s, leads: sampleLeads(day) }, day).text).toMatch(/how to pay: 2/); expect(answer('Sales needs help', s, day).state).toBeUndefined()
  const c = answer('MCAT flash offer launches Mar 3', s, day); expect(c.state!.desk.campaigns.at(-1)).toMatchObject({ name: 'MCAT flash offer', launch: '2027-03-03' })
  expect(answer('How is LSAT doing?', s, day).text).toMatch(/fell 18%/)
  expect(answer('What should I do first?', s, day).text).toMatch(/1\. MCAT/)
  expect(answer('Did my actions work?', s, day).text).toMatch(/haven’t started/)
  expect(answer('Why is checkout failing?', s, day).ai).toBe(true)
  const ask = (q: string) => answer(q, { ...s, leads: sampleLeads(day) }, day)
  expect(ask('Why is checkout failing?').text).toMatch(/^LSAT[\s\S]*not why/); expect(ask('Why did MCAT fall?').text).toMatch(/^MCAT/)
  expect(ask('Give me subject lines for LSAT students who left at checkout')).toMatchObject({ ai: true, text: expect.stringMatching(/^Subject lines for .*checkout[\s\S]*LSAT/) })
  expect(ask('Write an email to someone worried about price').text).toMatch(/Subject: Paying for/)
  expect(ask('Compare LSAT and MCAT').text).toMatch(/LSAT: revenue fell[\s\S]*MCAT: revenue fell/); expect(ask('Write a headline for the LSAT page').text).toMatch(/Three LSAT headlines/)
  expect(ask('Which channel is best?').text).toMatch(/best enrollment rate/); expect(ask('Tell me a joke').text).toMatch(/^I don’t have a set answer/)
  expect(findDate('on 2/30', day)).toBeNull()
})
it('empty and stale states ask for numbers', () => {
  const e: State = { ...S(), desk: blank(day), rows: [] }
  expect(briefing(e, issues(e, day))).toBe('Margo needs your numbers.'); expect(context(e, day)).not.toMatch(/undefined|NaN/); expect(friday(deskForUpdate(e), day)).not.toMatch(/undefined|NaN/)
  expect(issues(S(), plus(day, 7)).slice(0, 2).map((i) => i.area)).toEqual(['Setup', 'Setup'])
})
it('merges matching weeks and refuses mismatched files', () => {
  const a = sampleRows(at), b = sampleRows(at, 1).slice(-32)
  expect(mergeRows(a, b)).toMatchObject({ merged: true }); expect(mergeRows(a, b).rows.length).toBe(a.length + 16)
  expect(mergeRows(a, a.map((r) => ({ ...r, channel: 'x' }))).merged).toBe(false)
})
it('brings win-back into the problems, answers and update without sharing names', () => {
  const s = { ...S(), leads: sampleLeads(day) }
  expect(issues(s, day).find((i) => i.area === 'Win-back')!.title).toMatch(/^10 student emails/)
  expect(answer('Who left last week?', s, day).text).toMatch(/13 students left/); expect(weekly(s, day)).toMatch(/WIN-BACK\n- 13 students/)
  for (const l of s.leads) { expect(context(s, day)).not.toContain(l.name); expect(context(s, day)).not.toContain(l.email) }
})
