/** Win-back: who left, where, what to write, and what happened next. Pure functions. */
import { GAPS, REASONS, series, type Ctx } from './emails'
import { readTable, toCsv } from './engine'
import { nice, plus, themesOf, uid } from './desk'

export const STEPS = ['Course page', 'Free account', 'Checkout', 'Payment', 'Enrolled'] as const
const PLACE: readonly string[] = STEPS
export interface Event { date: string; what: string }
export interface Lead {
  id: string; name: string; email: string; product: string; step: number; left: string; exam: string; consent: boolean; note: string
  events: Event[]; draft: { subject: string; body: string } | null; plan: ({ subject: string; body: string } | null)[]; approved: boolean; skipped: boolean
  /** Emails sent in the current step's set, and win-back emails ever sent. */
  sends: number; mailed: number; sentAt: string
  /** Set when the person corrects Margo's guess about why the student stopped. */
  why?: string
  outcome: '' | 'Opened' | 'Came back' | 'Enrolled' | 'Unsubscribed'
}
export interface Links { course: string; pay: string; sender: string }
export const SAMPLE_LINKS: Links = { course: 'https://example.com/courses', pay: 'https://example.com/ways-to-pay', sender: 'The study team' }
export const NO_LINKS: Links = { course: '', pay: '', sender: '' }

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
export type Status = { kind: 'ready' | 'approved' | 'sent' | 'held' | 'enrolled'; why: string }
export const dueOn = (l: Lead) => plus(l.sends ? l.sentAt : l.left, GAPS[l.step][Math.min(l.sends, 2)])
const NTH = ['First email', 'Follow-up', 'Last email'], WELCOME = ['Welcome email', 'Routine email', 'Check-in email']
export function status(l: Lead, today: string): Status {
  if (l.outcome === 'Unsubscribed') return { kind: 'held', why: 'Unsubscribed' }
  if (l.step === 4) {
    if (!l.consent || l.skipped || (l.exam && l.exam < today)) return { kind: 'enrolled', why: 'Enrolled' }
    if (l.sends >= 3) return { kind: 'enrolled', why: 'Enrolled, welcome set finished' }
    if (dueOn(l) > today) return { kind: 'enrolled', why: `Enrolled, next email ${nice(dueOn(l))}` }
    return l.approved ? { kind: 'approved', why: 'Approved' } : { kind: 'ready', why: WELCOME[l.sends] }
  }
  if (!l.consent) return { kind: 'held', why: 'No permission to email' }
  if (l.exam && l.exam < today) return { kind: 'held', why: 'Exam date has passed' }
  if (l.skipped) return { kind: 'held', why: 'You skipped this one' }
  if (l.sends) {
    if (l.outcome === 'Came back') return { kind: 'sent', why: 'Came back' }
    if (l.sends >= 3) return { kind: 'sent', why: `${l.outcome || 'No reply'}. All three emails sent` }
    if (dueOn(l) > today) return { kind: 'sent', why: `${l.outcome || 'Sent'}, follow-up ${nice(dueOn(l))}` }
  } else if (dueOn(l) > today) return { kind: 'held', why: 'Left today, so wait a day' }
  return l.approved ? { kind: 'approved', why: 'Approved' } : { kind: 'ready', why: NTH[l.sends] }
}
const near = (l: Lead) => (l.step === 4 ? -1 : l.step)
export const queue = (ls: Lead[], today: string) => ls.filter((l) => status(l, today).kind === 'ready').sort((a, b) => near(b) - near(a) || b.left.localeCompare(a.left))

/** Margo's guess from the clue, unless the person has corrected it. */
export const themeOf = (l: Lead) => l.why ?? ['Something broken', 'Price', 'Time', 'Choosing', 'Trust'].find((t) => themesOf(l.note).includes(t)) ?? ''
/** A new reason means new emails, so edits to unsent ones are cleared. */
export const setWhy = (l: Lead, why: string): Lead => ({ ...l, why, plan: l.plan.map((x, i) => (i < l.sends ? x : null)) })
export function whyThey(ls: Lead[]) {
  const left = ls.filter((l) => l.step < 4)
  return REASONS.map((theme) => { const mine = left.filter((l) => themeOf(l) === theme); return { theme, n: mine.length, clues: mine.filter((l) => l.note).map((l) => l.note) } }).filter((x) => x.n).sort((a, b) => Number(!a.theme) - Number(!b.theme) || b.n - a.n)
}
export const context = (l: Lead, k: Links, today: string): Ctx => ({ first: l.name.trim().split(/\s+/)[0] || 'there', product: l.product || 'test', step: l.step, theme: l.step === 4 ? '' : themeOf(l), weeks: l.exam ? Math.floor(days(today, l.exam) / 7) : 0, course: k.course || '[add your course link]', pay: k.pay || '[add your payment link]', sender: k.sender || '[add your sender name]' })
export function reason(l: Lead, today: string): string {
  const f = l.name.trim().split(/\s+/)[0], ago = days(l.left, today)
  if (l.step === 4) return `${f} enrolled${ago > 0 ? ` ${ago} ${ago === 1 ? 'day' : 'days'} ago` : ''}, so this set helps them get started.`
  return `${f} left at ${STEPS[l.step].toLowerCase()} ${ago} ${ago === 1 ? 'day' : 'days'} ago.${l.sends ? ` ${f} hasn’t come back since the last email on ${nice(l.sentAt)}.` : ''}`
}
/** One email of the student's set: what the person edited, or Margo's version. */
export function mail(l: Lead, k: Links, today: string, i = Math.min(l.sends, 2)) { const m = series(context(l, k, today))[i], e = l.plan[i]; return { ...m, subject: e?.subject ?? m.subjects[0].text, text: e?.body ?? m.body, edited: !!e } }
export const edit = (l: Lead, i: number, m: { subject: string; body: string } | null): Lead => ({ ...l, plan: [0, 1, 2].map((n) => (n === i ? m : l.plan[n] ?? null)) })
export const blocked = (m: { subject: string; body: string }) => (!m.subject.trim() || !m.body.trim() ? 'Add a subject and a message.' : /\[add [^\]]*\]/.test(m.subject + m.body) ? 'Fill in the parts in [brackets] first.' : '')

export const approve = (l: Lead, m: { subject: string; body: string }, today: string): Lead => ({ ...l, draft: { subject: m.subject, body: m.body }, approved: true, events: [...l.events, { date: today, what: 'You approved the email' }] })
export function sendAll(ls: Lead[], today: string, how: string): Lead[] {
  return ls.map((l) => (status(l, today).kind !== 'approved' ? l : { ...l, approved: false, draft: null, sends: l.sends + 1, mailed: l.mailed + (l.step < 4 ? 1 : 0), sentAt: today, outcome: l.step === 4 ? l.outcome : '', events: [...l.events, { date: today, what: `${how}: “${l.draft!.subject}”` }] }))
}
export function mark(l: Lead, outcome: Lead['outcome'], today: string): Lead {
  const what = { '': '', Opened: 'Opened the email', 'Came back': 'Came back to the site', Enrolled: `Enrolled in ${l.product || 'a course'}`, Unsubscribed: 'Unsubscribed' }[outcome]
  const won = outcome === 'Enrolled'
  return { ...l, outcome, approved: false, draft: null, ...(won ? { step: 4, left: today, sends: 0, plan: [], skipped: false } : {}), events: [...l.events, { date: today, what }] }
}
/** Made-up replies, for the sample only. */
export function sampleReplies(ls: Lead[], today: string): Lead[] {
  let n = 0
  return ls.map((l) => {
    if (status(l, today).kind !== 'sent' || l.outcome) return l
    const o = (['Came back', 'Enrolled', '', 'Opened', 'Unsubscribed'] as const)[n++ % 5]
    return o ? mark(o === 'Opened' ? l : mark(l, 'Opened', plus(today, 1)), o, plus(today, o === 'Opened' ? 1 : 2)) : l
  })
}
export function tally(ls: Lead[], today: string) {
  const mailed = ls.filter((l) => l.mailed), back = mailed.filter((l) => l.outcome === 'Came back' || l.step === 4)
  const k = (x: Status['kind']) => ls.filter((l) => status(l, today).kind === x).length
  return { left: ls.filter((l) => l.step < 4).length, ready: k('ready'), approved: k('approved'), held: k('held'), sent: mailed.length, back: back.length, enrolled: mailed.filter((l) => l.step === 4).length, at: STEPS.map((_, i) => ls.filter((l) => l.step === i).length) }
}
export const crmCsv = (ls: Lead[], today: string) => toCsv([['Name', 'Email', 'Product', 'Subject', 'Body'], ...ls.filter((l) => status(l, today).kind === 'approved').map((l) => [l.name, l.email, l.product, l.draft!.subject, l.draft!.body])])

/* ---------- Lists in ---------- */

const COLS = { name: /name|student/i, email: /e-?mail/i, product: /product|course|exam$/i, step: /step|stage|status|page/i, left: /left|last|date|abandon/i, exam: /exam.*(date|day)|test.*date/i, consent: /consent|opt|permission|subscrib/i, note: /note|reason|comment|signal/i }
const day = (s = '') => { const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), u = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); const v = m ? [m[1], m[2], m[3]] : u ? [u[3], u[1], u[2]] : null; if (!v) return ''; const d = `${v[0]}-${v[1].padStart(2, '0')}-${v[2].padStart(2, '0')}`, t = new Date(`${d}T00:00:00Z`); return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== d ? '' : d }
const stepOf = (s: string) => (/enrol|purchas|paid|customer/i.test(s) ? 4 : /pay/i.test(s) ? 3 : /check|cart/i.test(s) ? 2 : /free|trial|sign|account/i.test(s) ? 1 : /course|page|visit|view|land/i.test(s) ? 0 : -1)
export function readLeads(text: string, old: Lead[], _today: string): { leads: Lead[]; added: number; moved: number; error?: string; notes: string[] } {
  const t = readTable(text), bad = (error: string) => ({ leads: old, added: 0, moved: 0, error, notes: [] })
  if (t.length < 2) return bad('Include the header row and at least one student.')
  const at: Record<string, number> = {}, used = new Set<number>()
  for (const f of ['email', 'exam', 'name', 'step', 'left', 'consent', 'note', 'product'] as const) { const i = t[0].findIndex((h, j) => !used.has(j) && COLS[f].test(h)); if (i >= 0) { at[f] = i; used.add(i) } }
  const miss = (['name', 'step', 'left'] as const).filter((f) => at[f] === undefined)
  if (miss.length) return bad(`Missing: ${miss.map((m) => ({ name: 'name', step: 'last step', left: 'date left' })[m]).join(', ')}.`)
  const leads = [...old], notes: string[] = []
  let added = 0, moved = 0, skipped = 0
  for (const r of t.slice(1)) {
    const g = (f: string) => (at[f] === undefined ? '' : r[at[f]!] ?? '').trim(), step = stepOf(g('step')), left = day(g('left')), email = g('email')
    if (step < 0 || !left || !g('name')) { skipped++; continue }
    const i = leads.findIndex((l) => (email ? l.email.toLowerCase() === email.toLowerCase() : !l.email && l.name === g('name') && l.product === g('product')))
    const consent = /^(y|yes|true|1|opted.?in|subscribed)$/i.test(g('consent'))
    if (i >= 0) {
      const l = leads[i]; let n: Lead = { ...l, consent, exam: day(g('exam')) || l.exam, note: g('note') || l.note }
      if (step > l.step) { moved++; n = step === 4 ? mark(n, 'Enrolled', left) : { ...n, step, left, approved: false, draft: null, plan: [], sends: 0, outcome: l.sends ? 'Came back' : n.outcome, events: [...n.events, { date: left, what: `Reached ${PLACE[step].toLowerCase()}` }] } }
      leads[i] = n
    } else { added++; leads.push({ id: uid(), name: g('name'), email, product: g('product'), step, left, exam: day(g('exam')), consent, note: g('note'), events: [{ date: left, what: step === 4 ? 'Enrolled' : `Left at ${PLACE[step].toLowerCase()}` }], draft: null, plan: [], approved: false, skipped: false, sends: 0, mailed: 0, sentAt: '', outcome: '' }) }
  }
  if (skipped) notes.push(`${skipped} ${skipped === 1 ? 'row was' : 'rows were'} skipped because the name, step or date couldn’t be read.`)
  if (at.consent === undefined) notes.push('There’s no permission column, so nobody can be emailed yet.')
  return added || moved || leads.length > 0 ? { leads, added, moved, notes } : { ...bad('No rows could be read.'), notes }
}
export const LEAD_TEMPLATE = toCsv([['Name', 'Email', 'Product', 'Last step', 'Date left', 'Exam date', 'Permission to email', 'Note'], ['Sample Student', 'student@example.com', 'LSAT', 'Payment', '2027-01-04', '2027-04-10', 'Yes', 'Asked about paying monthly']])

export function sampleLeads(today: string): Lead[] {
  const P: [string, string, number, number, number, boolean, string][] = [
    ['Priya Raman', 'LSAT', 3, 2, 74, true, 'Opened payment options twice'], ['Shreya Navlakha', 'LSAT', 3, 1, 74, true, 'Compared two LSAT courses twice'], ['Marcus Bell', 'MCAT', 3, 3, 110, true, 'Error message on the payment button'], ['Elena Ortiz', 'LSAT', 3, 5, 74, true, ''],
    ['Tom Hadley', 'LSAT', 2, 1, 74, true, 'Asked in chat what happens if you fall behind'], ['Aisha Noor', 'MCAT', 2, 4, 130, true, 'Compared two packages for ten minutes'], ['Jin Park', 'LSAT', 2, 6, 74, false, 'Looked for a discount code'], ['Grace Lim', 'MCAT', 2, 0, 110, true, ''],
    ['Owen Clarke', 'LSAT', 1, 7, 74, true, ''], ['Sofia Rossi', 'MCAT', 1, 9, 130, true, 'Works weekends, short on time'], ['Dev Shah', 'LSAT', 1, 12, -3, true, ''],
    ['Hannah Cole', 'LSAT', 0, 3, 74, true, 'Read the page comparing courses'], ['Luis Vega', 'MCAT', 0, 8, 110, true, '']]
  return P.map(([name, product, step, ago, exam, consent, note], i) => {
    const left = plus(today, -ago), events: Event[] = [{ date: plus(left, -2 * step - 1), what: `Found the ${product} course page` }]
    if (step > 0) events.push({ date: plus(left, -2), what: 'Created a free account' })
    if (step > 1) events.push({ date: left, what: 'Started checkout' })
    if (note) events.push({ date: left, what: note })
    events.push({ date: left, what: `Left at ${PLACE[step].toLowerCase()}` })
    return { id: `p${i}`, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, product, step, left, exam: plus(today, exam), consent, note, events, draft: null, plan: [], approved: false, skipped: false, sends: 0, mailed: 0, sentAt: '', outcome: '' }
  })
}
/** Samples saved before Shreya was added keep their progress and gain the missing student. Never call this on a real list. */
export function refreshSample(ls: Lead[], today: string): Lead[] {
  const me = sampleLeads(today)[1]
  return !ls.length || ls.some((l) => l.name === me.name) ? ls : [ls[0], { ...me, id: 'p-shreya' }, ...ls.slice(1)]
}
export const winbackText = (ls: Lead[], today: string) => { const t = tally(ls, today); return ls.length ? `- ${t.left} students left before enrolling. The most common place: ${STEPS[t.at.slice(0, 4).indexOf(Math.max(...t.at.slice(0, 4)))].toLowerCase()}.\n- ${t.sent} emailed, ${t.back} came back, ${t.enrolled} enrolled.${t.ready ? `\n- ${t.ready} drafts are waiting for approval.` : ''}` : '- No list loaded.' }

/* ---------- Where the week goes ---------- */

export interface Chore { id: string; task: string; pain: string; now: string; by: number; margo: number }
export const CHORES: Chore[] = [
  { id: 'problems', task: 'Find what changed and why', pain: 'Exporting reports and comparing products, channels and devices one at a time.', now: 'Paste one export. Margo ranks what moved and suggests a fix.', by: 150, margo: 15 },
  { id: 'winback', task: 'Follow up with students who left', pain: 'Pulling a list, sorting it, then writing one email, and no follow-up, that has to suit everyone.', now: 'Margo sorts by where they left and drafts a three-email set, with reasons. You approve.', by: 180, margo: 25 },
  { id: 'campaigns', task: 'Plan and chase campaigns', pain: 'Working out dates by hand, then writing a separate brief for each team.', now: 'Pick a launch date. The deadlines and briefs are made for you.', by: 120, margo: 30 },
  { id: 'competitors', task: 'Check on competitors', pain: 'Opening each site, then copying prices and offers into notes.', now: 'One search with sources. Save what matters.', by: 60, margo: 10 },
  { id: 'update', task: 'Write the weekly update', pain: 'Gathering everyone’s news on Friday afternoon.', now: 'It’s already written. You edit and send.', by: 90, margo: 15 },
]
export const hours = (m: number) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return [h && `${h} hr`, (r || !h) && `${r} min`].filter(Boolean).join(' ') }
export const when = (d: string) => (/^\d{4}-/.test(d) ? nice(d) : d)
