/** The weekly desk: competitor notes, campaign deadlines and the Friday update. Pure functions. */

export interface Finding { headline: string; text: string; move: string; sample: boolean }
/** Kept so work saved by an earlier version still opens. */
export interface Test { id: string; name: string; target: number; aN: number; aK: number; bN: number; bK: number; aRev: number; bRev: number; decision: '' | 'Adopt' | 'Adjust' | 'Stop' }
export type Kind = 'Competitor' | 'Sales' | 'Customer'
export interface Note { id: string; date: string; kind: Kind; text: string; source: string }
export interface Campaign { id: string; name: string; launch: string; audience: string; message: string; offer: string; done: string[] }
export interface Filed { week: string; headline: string; text: string }
export interface Desk { week: string; sample: boolean; finding: Finding | null; tests: Test[]; notes: Note[]; campaigns: Campaign[]; report: string | null; sent: boolean; filed: Filed[] }

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
export const localIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const utc = (s: string) => new Date(`${s}T00:00:00Z`)
export const plus = (s: string, n: number) => new Date(utc(s).getTime() + n * 864e5).toISOString().slice(0, 10)
export const mondayOf = (s: string) => plus(s, -((utc(s).getUTCDay() + 6) % 7))
export const nice = (s: string) => utc(s).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })

/* ---------- Clues ---------- */

export const THEMES: { id: string; re: RegExp; ask: string }[] = [
  { id: 'Price', re: /price|pric(ey|ing)|cost|expensive|afford|discount|% ?off|\bsale\b|\bdeal|coupon|\bpay\b|payment|paying|installment|budget|\$\d/i, ask: 'Is it the price, or paying it all at once?' },
  { id: 'Time', re: /schedul|time|busy|work(ing)?\b|hours|flexib|weekend|evening|behind|deadline/i, ask: 'Do our pages show what a real busy week looks like?' },
  { id: 'Trust', re: /trust|proof|review|result|guarantee|score|instructor|believe|legit/i, ask: 'What evidence can we show earlier?' },
  { id: 'Choosing', re: /compar|which|confus|choose|differen|options?|format|package/i, ask: 'Can someone tell in a minute which course suits them?' },
  { id: 'Something broken', re: /bug|broken|error|crash|load|glitch|login|checkout|button/i, ask: 'Can we reproduce it today?' },
]
export const themesOf = (s: string) => THEMES.filter((t) => t.re.test(s)).map((t) => t.id)
/* ---------- Campaign deadlines ---------- */

export const STEPS = [
  { id: 'brief', name: 'Brief approved', team: 'Product marketing', at: -21 },
  { id: 'copy', name: 'Draft copy ready', team: 'Creative and Content', at: -16 },
  { id: 'jira', name: 'Jira ticket filed', team: 'eCommerce', at: -14 },
  { id: 'design', name: 'Assets reviewed against the brief', team: 'Creative', at: -9 },
  { id: 'email', name: 'Emails built and tested', team: 'CRM', at: -6 },
  { id: 'ads', name: 'Ads loaded', team: 'Paid media', at: -5 },
  { id: 'sales', name: 'Sales told what’s coming', team: 'Sales', at: -4 },
  { id: 'approve', name: 'Final approval', team: 'Director', at: -3 },
  { id: 'launch', name: 'Launch', team: 'Everyone', at: 0 },
  { id: 'read', name: 'Results shared', team: 'Product marketing', at: 14 },
]
export interface Due { campaign: Campaign; id: string; name: string; team: string; due: string; state: 'done' | 'late' | 'week' | 'later' }
export function deadlines(c: Campaign, today: string): Due[] {
  const end = plus(mondayOf(today), 6)
  return STEPS.map((s) => {
    let due = plus(c.launch, s.at)
    const day = utc(due).getUTCDay()
    if (s.id !== 'launch' && (day === 0 || day === 6)) due = plus(due, day === 0 ? -2 : -1)
    return { campaign: c, id: s.id, name: s.name, team: s.team, due, state: c.done.includes(s.id) ? 'done' : due < today ? 'late' : due <= end ? 'week' : 'later' }
  })
}
export const clashes = (cs: Campaign[]) => cs.flatMap((a, i) => cs.slice(i + 1).filter((b) => Math.abs(utc(a.launch).getTime() - utc(b.launch).getTime()) <= 3 * 864e5).map((b) => `${a.name} and ${b.name} launch within three days of each other. Check they aren’t emailing the same people.`))

export function campaignBrief(c: Campaign, today: string): string {
  const gap = (v: string, what: string) => v.trim() || `[add ${what}]`
  const when = Object.fromEntries(deadlines(c, today).map((d) => [d.id, nice(d.due)]))
  return `${c.name}: campaign brief\nLaunch: ${nice(c.launch)}\n\nAudience: ${gap(c.audience, 'the audience')}\nMain message: ${gap(c.message, 'one message')}\nOffer: ${gap(c.offer, 'the offer, or "none"')}\n\nCreative and Content: say the main message once, clearly. Draft copy due ${when.copy}, assets due ${when.design}.\nCRM: write to this audience only, and leave out people already enrolled. Built and tested by ${when.email}.\neCommerce: the page must match the email and ad. Ticket filed by ${when.jira}.\nPaid media: one message, two or three visual variations. Loaded by ${when.ads}.\nSales: know the offer, end date and likely objections by ${when.sales}.\n\nFinal approval: ${when.approve}\nResults shared: ${when.read}`
}

/* ---------- The Friday update ---------- */

const weekNotes = (d: Desk) => d.notes.filter((n) => mondayOf(n.date) === d.week)
export const allDue = (d: Desk, today: string) => d.campaigns.flatMap((c) => deadlines(c, today)).sort((a, b) => a.due.localeCompare(b.due))

export function friday(d: Desk, today: string): string {
  const due = allDue(d, today), late = due.filter((x) => x.state === 'late')
  const nextEnd = plus(d.week, 13), next = due.filter((x) => x.state !== 'done' && x.due > plus(d.week, 6) && x.due <= nextEnd)
  const b = (a: string[], none: string) => (a.length ? a.map((x) => `- ${x}`).join('\n') : `- ${none}`)
  return [
    `Marketing update, week of ${nice(d.week)}${d.sample || d.finding?.sample ? ' (includes sample data)' : ''}`,
    `THE NUMBERS\n${d.finding ? d.finding.text : '- Not loaded yet.'}`,
    `COMPETITORS\n${b(weekNotes(d).filter((n) => n.kind === 'Competitor').map((n) => `${n.text.replace(/\s*\n+\s*/g, ' / ')} (${n.source || 'no link'}, seen ${nice(n.date)})`), 'Nothing new saved this week.')}`,
    `CAMPAIGNS\n${b([...late.map((x) => `LATE: ${x.campaign.name}, ${x.name.toLowerCase()} (${x.team}, was due ${nice(x.due)})`), ...due.filter((x) => x.state === 'week').map((x) => `This week: ${x.campaign.name}, ${x.name.toLowerCase()} (${x.team}, ${nice(x.due)})`), ...clashes(d.campaigns)], 'On track, nothing due.')}`,
    `NEXT STEPS\n${b([...(d.finding ? [d.finding.move] : []), ...next.map((x) => `${x.campaign.name}: ${x.name.toLowerCase()} by ${nice(x.due)}`)], 'Nothing scheduled yet.')}`,
  ].join('\n\n').replace(/\bjira\b/g, 'Jira')
}
export function fileWeek(d: Desk, today: string): Desk {
  const text = d.report ?? friday(d, d.week === mondayOf(today) ? today : plus(d.week, 6))
  const now = mondayOf(today), week = d.week < now ? now : plus(d.week, 7)
  return { ...d, week, finding: null, report: null, sent: false, campaigns: d.campaigns.filter((c) => c.done.length < STEPS.length), filed: [{ week: d.week, headline: d.finding?.headline ?? 'Numbers not reviewed', text }, ...d.filed].slice(0, 60) }
}
export const quarter = (d: Desk) => `Last ${Math.min(13, d.filed.length)} ${d.filed.length === 1 ? 'week' : 'weeks'}, newest first\n\n` + d.filed.slice(0, 13).map((f) => `- Week of ${nice(f.week)}: ${f.headline}`).join('\n')

/* ---------- Starting points ---------- */

export const blank = (today: string): Desk => ({ week: mondayOf(today), sample: false, finding: null, tests: [], notes: [], campaigns: [], report: null, sent: false, filed: [] })
export function sampleDesk(today: string): Desk {
  const w = mondayOf(today)
  return { ...blank(today), sample: true,
    campaigns: [
      { id: 'c1', name: 'LSAT spring push', launch: plus(w, 17), audience: 'People planning a spring LSAT who visited but didn’t enroll', message: 'LSAT prep that fits your week. Even the bad ones.', offer: 'None', done: ['brief'] },
      { id: 'c2', name: 'MCAT summer planning', launch: plus(w, 45), audience: '', message: '', offer: '', done: [] }],
  }
}

/** Accepts a saved desk only if it has the right shape. */
export function parseDesk(s: string | null): Desk | null {
  try {
    const d = JSON.parse(s ?? '') as Desk
    const date = (x: unknown) => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(utc(x).getTime())
    const str = (o: object, ks: string[]) => ks.every((k) => typeof (o as Record<string, unknown>)[k] === 'string')
    const ok = date(d.week) && [d.tests, d.notes, d.campaigns, d.filed].every(Array.isArray)
      && d.tests.every((t) => str(t, ['id', 'name', 'decision']) && [t.target, t.aN, t.aK, t.bN, t.bK, t.aRev, t.bRev].every(Number.isFinite))
      && d.notes.every((n) => str(n, ['id', 'kind', 'text', 'source']) && date(n.date))
      && d.campaigns.every((c) => str(c, ['id', 'name', 'audience', 'message', 'offer']) && date(c.launch) && Array.isArray(c.done))
      && d.filed.every((f) => date(f.week) && str(f, ['headline', 'text'])) && (!d.finding || str(d.finding, ['headline', 'text', 'move'])) && (d.report === null || typeof d.report === 'string')
    return ok ? d : null
  } catch { return null }
}
