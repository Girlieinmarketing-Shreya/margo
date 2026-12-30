import { expect, it } from 'vitest'
import { plus } from './desk'
import { readTable } from './engine'
import { because, REASONS, series } from './emails'
import { approve, blocked, crmCsv, edit, LEAD_TEMPLATE, mail, mark, setWhy, themeOf, NO_LINKS, queue, readLeads, SAMPLE_LINKS, refreshSample, sampleLeads, sampleReplies, sendAll, status, tally, winbackText } from './winback'
const day = '2026-12-29'
const all = () => sampleLeads(day)
it('only queues people it is right to email, nearest to buying first', () => {
  const q = queue(all(), day)
  expect(q[0].name).toBe('Shreya Navlakha'); expect(q.length).toBe(10)
  const why = (n: string) => status(all().find((l) => l.name.startsWith(n))!, day).why
  expect([why('Jin'), why('Grace'), why('Dev')]).toEqual(['No permission to email', 'Left today, so wait a day', 'Exam date has passed'])
})
it('writes a different, complete email for each reason', () => {
  const m = queue(all(), day).map((l) => mail(l, SAMPLE_LINKS, day))
  for (const x of m) { expect(blocked(x)).toBe(''); expect(x.subject + x.body + x.why).not.toMatch(/undefined|NaN|\[add/) }
  expect(new Set(m.map((x) => x.subject)).size).toBe(m.length)
  expect(m[0].subject).toBe('Which LSAT course fits you, Shreya?'); expect(m[1].body).toContain('ways to pay'); expect(m[2].subject).toMatch(/let you down/); expect(m[0].body).not.toMatch(/undefined/)
})
it('will not approve unfinished emails', () => { expect(blocked(mail(all()[0], NO_LINKS, day))).toMatch(/brackets/); expect(blocked({ subject: '', body: 'x' })).toMatch(/subject/) })
it('nothing is sent without approval, follow-ups wait their turn, and three is the limit', () => {
  let ls = all(), d = day
  const go = () => { ls = sendAll(ls.map((l, i) => (i === 0 ? approve(l, mail(l, SAMPLE_LINKS, d), d) : l)), d, 'Sent') }
  expect(sendAll(ls, d, 'Sent')).toEqual(ls)
  go(); expect(tally(ls, d).sent).toBe(1); expect(status(ls[0], d)).toMatchObject({ kind: 'sent', why: 'Sent, follow-up Jan 1' })
  d = plus(d, 3); expect(status(ls[0], d)).toMatchObject({ kind: 'ready', why: 'Follow-up' }); go()
  d = plus(d, 6); expect(status(ls[0], d).kind).toBe('sent'); d = plus(d, 1); expect(status(ls[0], d).why).toBe('Last email'); go()
  expect(status(ls[0], plus(d, 60)).kind).toBe('sent')
})
it('every set is complete, has reasons and never repeats a subject', () => {
  for (let step = 0; step < 5; step++) for (const theme of REASONS) {
    const set = series({ first: 'Ana', product: 'LSAT', step, theme, weeks: 6, course: 'c', pay: 'p', sender: 'x' })
    expect(set.length).toBe(3); const subs = set.flatMap((m) => m.subjects.map((x) => x.text)); expect(new Set(subs).size).toBe(subs.length)
    for (const m of set) { expect(m.why.length).toBe(3); expect(m.subjects.every((x) => x.why && x.text.length < 60)).toBe(true); expect(JSON.stringify(m)).not.toMatch(/undefined|NaN|\d+% /) }
  }
})
it('keeps edits to later emails, and enrolling starts the welcome set', () => {
  let l = edit(all()[0], 1, { subject: 'Mine', body: 'b' })
  expect(mail(l, SAMPLE_LINKS, day, 1).subject).toBe('Mine'); expect(mail(l, SAMPLE_LINKS, day).subject).not.toBe('Mine')
  l = sendAll([approve(l, mail(l, SAMPLE_LINKS, day), day)], day, 'Sent')[0]; l = mark(l, 'Enrolled', day)
  expect(status(l, day)).toMatchObject({ kind: 'ready', why: 'Welcome email' }); expect(mail(l, SAMPLE_LINKS, day).subject).toMatch(/You’re in/)
  l = sendAll([approve(l, mail(l, SAMPLE_LINKS, day), day)], day, 'Sent')[0]
  expect(tally([l], day)).toMatchObject({ sent: 1, enrolled: 1, back: 1, left: 0 }); expect(status(mark(l, 'Unsubscribed', day), day).kind).toBe('held')
})
it('tracks replies through to enrollment', () => {
  const ls = sampleReplies(sendAll(all().map((l) => (status(l, day).kind === 'ready' ? approve(l, mail(l, SAMPLE_LINKS, day), day) : l)), day, 'Sent'), day)
  const t = tally(ls, day); expect(t.sent).toBe(10); expect(t.enrolled).toBe(2); expect(t.back).toBe(4)
  expect(ls.some((l) => l.outcome === 'Unsubscribed' && status(l, plus(day, 60)).kind === 'held')).toBe(true); expect(winbackText(ls, day)).toMatch(/10 emailed, 4 came back, 2 enrolled/)
})
it('exports only approved emails', () => { const ls = all(); ls[1] = approve(ls[1], mail(ls[1], SAMPLE_LINKS, day), day); expect(readTable(crmCsv(ls, day)).length).toBe(2) })
it('reads lists, updates known people and respects missing permission', () => {
  const a = readLeads(LEAD_TEMPLATE, [], day); expect(a).toMatchObject({ added: 1 }); expect(a.leads[0]).toMatchObject({ step: 3, consent: true, exam: '2027-04-10', product: 'LSAT' })
  const b = readLeads('Name,Email,Stage,Last seen\nSample Student,STUDENT@example.com,Enrolled,1/9/2027\nX,,Moon,1/9/2027', a.leads, day)
  expect(b).toMatchObject({ added: 0, moved: 1 }); expect(b.leads[0].outcome).toBe('Enrolled'); expect(b.notes.length).toBe(2)
  expect(readLeads('Name,Email\na,b', [], day).error).toMatch(/last step, date left/)
})
it('explains why each student stopped, and a correction rewrites unsent emails', () => {
  const l = edit(all()[0], 1, { subject: 'Mine', body: 'b' }); expect(themeOf(l)).toBe('Price')
  const n = setWhy(l, 'Time'); expect(mail(n, SAMPLE_LINKS, day).subject).toMatch(/week is already full/); expect(mail(n, SAMPLE_LINKS, day, 1).edited).toBe(false)
  expect(themeOf(setWhy(l, ''))).toBe('')
  for (let step = 0; step < 4; step++) for (const r of REASONS) expect(Object.values(because(r, step)).every((x) => x.length > 5)).toBe(true)
})

it('an older saved sample gains the missing student and keeps its progress', () => {
  const old = all().filter((l) => l.name !== 'Shreya Navlakha').map((l, i) => (i === 0 ? { ...l, sends: 1, mailed: 1, sentAt: day } : l))
  const now = refreshSample(old, day)
  expect(old).toHaveLength(12); expect(now).toHaveLength(13); expect(now[1].name).toBe('Shreya Navlakha'); expect(now[0].sends).toBe(1)
  expect(new Set(now.map((l) => l.id)).size).toBe(13); expect(refreshSample(now, day)).toBe(now); expect(refreshSample([], day)).toEqual([])
})
