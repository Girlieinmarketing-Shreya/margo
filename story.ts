import { change, measure, sampleSize, type Case, type Factor } from './engine'

export const usd = (n: number) => (n < -0.5 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-US')
export const num = (n: number) => Math.round(n).toLocaleString('en-US')
export const pct = (n: number, d = 0) => `${(Math.abs(n) * 100).toFixed(d)}%`
export const show = (f: Factor, v: number) => (f === 'traffic' ? num(v) : f === 'value' ? usd(v) : pct(v, 1))

export const where = (c: Case) => (c.place ? (c.place.dim === 'device' ? `on ${c.place.name.toLowerCase()}` : `from ${c.place.name.toLowerCase()}`) : 'across the board')
export const productName = (c: Case) => (c.product === 'All products' || c.product === 'All' ? 'Total' : c.product)

const NOUN: Record<Factor, string> = { traffic: 'visitors', interest: 'the checkout start rate', checkout: 'the checkout finish rate', value: 'revenue per enrollment' }
export function finding(c: Case) {
  const a = measure(c.at.was, c.culprit), b = measure(c.at.now, c.culprit)
  return `${NOUN[c.culprit][0].toUpperCase() + NOUN[c.culprit].slice(1)} ${where(c)} went from ${show(c.culprit, a)} to ${show(c.culprit, b)}.`
}
export const CERTAINTY: Record<Case['certainty'], { title: string; line: string }> = {
  strong: { title: 'Solid evidence', line: 'This is well outside normal wobble. It tells you what moved, not why, so confirm the cause next.' },
  maybe: { title: 'Worth checking', line: 'Bigger than most weekly wobble, but not certain. Look into it before spending on it.' },
  noise: { title: 'Could be chance', line: 'A move this size can happen on its own. Watch one more week before acting.' },
  unknown: { title: 'Too little history', line: 'There aren’t enough past weeks to say what’s normal. Treat this as a lead.' },
}
export const CHECKS: Record<Factor, string[]> = {
  traffic: ['Did tracking or consent settings change?', 'Did budgets, bids or campaigns pause?', 'Is this normal for this point before the exam date?'],
  interest: ['Did the audience change, or did the page?', 'Do ads and pages promise the same thing?', 'Did a price or package change go live?'],
  checkout: ['Can you complete a test purchase yourself?', 'Was there a release or payment outage?', 'Are declined payments up?'],
  value: ['Did a promo code spread further than planned?', 'Did the package mix shift?', 'Are refunds being taken out of revenue?'],
}

export type TestMetric = 'interest' | 'checkout' | null
export interface Move { id: string; title: string; why: string; metric: TestMetric; owner: string; trap?: string; days?: number; copy: string; control: string }

export function moves(c: Case): Move[] {
  const w = where(c), ex = c.product === 'All products' || c.product === 'All' ? 'test prep' : `${c.product} prep`
  const need = pct(1 / 0.85 - 1, 0)
  const off = (metric: TestMetric): Move => ({ id: 'discount', title: 'Launch 15% off', why: 'Quick to launch, but it cuts revenue on every order.', metric, owner: 'Product marketing', copy: `15% off ${ex}. This week only.`, control: 'Full price', trap: `Enrollments need to rise ${need} just to bring in the same revenue, and more than that to protect profit. If the problem isn’t price, you pay for it and keep it.` })
  if (c.up) return [
    { id: 'confirm', title: 'Confirm it’s real', why: 'Rule out tracking changes, duplicates and one-off demand.', metric: null, days: 2, owner: 'Analytics', copy: 'No customer copy needed yet.', control: 'Not a split test' },
    { id: 'extend', title: 'Try it where it didn’t happen', why: 'If the cause is something you did, it should work again elsewhere.', metric: c.culprit === 'checkout' ? 'checkout' : 'interest', owner: 'Product marketing', copy: `The message or page that worked ${w}, adapted for one new audience.`, control: 'The current experience for that audience' },
    { id: 'holdout', title: 'Hold some back', why: 'Keep a small group on the old version to learn how much the change really adds.', metric: c.culprit === 'checkout' ? 'checkout' : 'interest', owner: 'eCommerce', copy: 'No new copy needed.', control: 'A group on the previous version' },
  ]
  switch (c.culprit) {
    case 'checkout': return [
      { id: 'walk', title: 'Go through checkout yourself', why: `Buy it yourself ${w}, then watch where real sessions quit.`, metric: null, days: 2, owner: 'eCommerce', copy: 'No customer copy needed yet.', control: 'Not a split test' },
      { id: 'short', title: 'Shorten checkout', why: 'Fewer fields and one clear button, where people are quitting.', metric: 'checkout', owner: 'eCommerce', copy: 'Almost there. Two quick steps and you can start studying.', control: 'The current checkout' },
      { id: 'pay', title: 'Show payment options sooner', why: 'The total might be the surprise. Show the options before the last step.', metric: 'checkout', owner: 'eCommerce', copy: 'See every way to pay before you decide.', control: 'Payment options shown at the last step' },
      off('checkout')]
    case 'interest': return [
      { id: 'match', title: 'Compare the promise with the page', why: `Read the ads and emails, then the page people land on ${w}.`, metric: null, days: 2, owner: 'Product marketing', copy: 'No customer copy needed yet.', control: 'Not a split test' },
      { id: 'hero', title: 'Lead with the top objection', why: 'Ask Sales what students push back on, and answer it first.', metric: 'interest', owner: 'Creative', copy: `${ex[0].toUpperCase() + ex.slice(1)} that fits your week. Even the bad ones.`, control: 'The current headline' },
      { id: 'finder', title: 'Help them choose', why: 'A few questions, one recommendation and the reason for it.', metric: 'interest', owner: 'eCommerce', copy: 'Not sure which course fits? Answer five questions.', control: 'The current list of courses' },
      off('interest')]
    case 'traffic': {
      const rpv = c.at.was.visitors ? c.at.was.revenue / c.at.was.visitors : 0
      return [
        { id: 'audit', title: 'Check tracking and budgets', why: `Tracking, budgets, bids and rankings ${w}.`, metric: null, days: 1, owner: 'Paid media', copy: 'No customer copy needed yet.', control: 'Not a split test' },
        { id: 'shift', title: 'Move budget, not add it', why: 'Shift a small amount to the channel bringing the best revenue per visitor.', metric: null, days: 14, owner: 'Paid media', copy: 'Use the current best-performing message.', control: 'Regions or weeks where the budget stays put' },
        { id: 'email', title: 'Email people who already know you', why: 'People who already know you are the cheapest traffic you have.', metric: 'interest', owner: 'CRM', copy: `Still planning your ${ex}? Here’s a study plan to start with.`, control: 'A holdout that gets no email' },
        { id: 'buy', title: 'Buy the traffic back', why: 'Raise spend to replace the missing visitors.', metric: null, days: 7, owner: 'Paid media', copy: 'Use the current ads.', control: 'Regions where spend stays put', trap: `A visitor ${w} brought in about $${rpv.toFixed(2)} in revenue. Pay more than that per visitor and you lose money before any other costs.` },
      ]
    }
    case 'value': return [
      { id: 'codes', title: 'Audit the active codes', why: 'List every active code and count the orders using more than one.', metric: null, days: 1, owner: 'eCommerce', copy: 'No customer copy needed yet.', control: 'Not a split test' },
      { id: 'package', title: 'Recommend one package', why: 'Point to the package that suits most students, and say who it’s for.', metric: 'checkout', owner: 'Creative', copy: 'Best if you want a full study plan and live help.', control: 'All packages shown equally' },
      { id: 'bundle', title: 'Offer something useful extra', why: 'Add tutoring or practice tests as a clear, optional extra.', metric: 'checkout', owner: 'Product marketing', copy: 'Add extra practice tests to your plan.', control: 'No optional extra' },
      off('checkout')]
  }
}

export function sizeTest(c: Case, m: Move, lift: number) {
  if (!m.metric) return null
  const rate = measure(c.at.was, m.metric), perWeek = m.metric === 'interest' ? c.at.was.visitors : c.at.was.checkouts
  if (rate <= 0 || rate >= 1 || perWeek <= 0) return null
  const n = sampleSize(rate, lift)
  return { rate, perGroup: n, weeks: Math.max(2, Math.ceil((2 * n) / perWeek)) }
}

/* ---------- Hand-off ---------- */

export interface Task { name: string; team: string; due: string; notes: string }
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10)
export const METRIC: Record<'interest' | 'checkout', string> = { interest: 'visitors who start checkout', checkout: 'checkouts that finish' }

export function tasks(c: Case, m: Move, lift: number, start: string): Task[] {
  const s = sizeTest(c, m, lift)
  if (!m.metric) return [
    { name: `${m.title}: ${productName(c)} ${where(c)}`, team: m.owner, due: addDays(start, Math.min(m.days ?? 2, 4)), notes: `${m.why} ${CHECKS[c.culprit].join(' ')}` },
    { name: 'Confirm tracking is correct', team: 'Analytics', due: addDays(start, 1), notes: 'Compare web analytics with actual orders.' },
    { name: 'Ask Sales what students said this week', team: 'Sales', due: addDays(start, 2), notes: 'Five real quotes are plenty.' },
    { name: 'Recommend a next step to the director', team: 'Product marketing', due: addDays(start, Math.max(3, m.days ?? 2)), notes: 'What we found, how sure we are, and what we propose.' },
  ]
  return [
    { name: 'Agree the success measure and stop rules', team: 'Product marketing', due: addDays(start, 1), notes: `Primary: ${METRIC[m.metric]}. Smallest lift worth acting on: ${pct(lift)}.` },
    { name: 'Confirm tracking is correct', team: 'Analytics', due: addDays(start, 2), notes: 'Test events on the affected device and channel.' },
    { name: `Create assets: ${m.title}`, team: 'Creative', due: addDays(start, 7), notes: `Draft copy: “${m.copy}”` },
    { name: `Build variant: ${m.title}`, team: 'eCommerce', due: addDays(start, 10), notes: `Control: ${m.control}. 50/50 split.` },
    { name: 'Align email and ads with the test message', team: 'CRM and paid media', due: addDays(start, 10), notes: 'Keep both groups’ traffic balanced. No overlapping promotion.' },
    { name: 'Launch', team: 'Product marketing', due: addDays(start, 14), notes: s ? `Planned length: ${s.weeks} weeks.` : 'Length to be confirmed.' },
    ...(s ? [{ name: 'Read out the result', team: 'Product marketing', due: addDays(start, 14 + s.weeks * 7), notes: 'Adopt, adjust or stop. Share it either way.' }] : []),
  ]
}

export function summary(c: Case, m: Move, lift: number): string {
  const s = sizeTest(c, m, lift)
  const others = Object.entries(c.parts).filter(([f, v]) => f !== c.culprit && Math.sign(v) !== Math.sign(c.delta) && Math.abs(v) > Math.abs(c.delta) * 0.05)
  return [
    `${productName(c)} revenue ${c.up ? 'rose' : 'fell'} ${pct(c.pct)} last week, from ${usd(c.was.revenue)} to ${usd(c.now.revenue)} (compared with ${c.compared === 1 ? 'the week before' : `the previous ${c.compared}-week average`}). Enrollments went from ${num(c.was.enrollments)} to ${num(c.now.enrollments)}.`,
    `What moved: ${finding(c)} That accounts for ${usd(Math.abs(c.worth))} a week.${others.length ? ` Partly offset by ${others.map(([f]) => ({ traffic: 'traffic', interest: 'checkout starts', checkout: 'checkout completion', value: 'order value' })[f]).join(' and ')}.` : ''}`,
    `How sure: ${CERTAINTY[c.certainty].title.toLowerCase()}. ${CERTAINTY[c.certainty].line}`,
    `Recommendation: ${m.title.toLowerCase()}.${m.trap ? '' : ` ${m.why}`}${s ? ` To detect a ${pct(lift)} lift, the test needs ${num(s.perGroup)} people per group, about ${s.weeks} weeks.` : ` Owner: ${m.owner}. Answer within ${m.days} ${m.days === 1 ? 'day' : 'days'}.`}${m.trap ? ` Risk: ${m.trap}` : ''}`,
  ].join('\n\n')
}

export function jira(c: Case, m: Move, lift: number): string {
  const s = sizeTest(c, m, lift)
  return `Title: ${m.title} (${productName(c)}, ${where(c)})\n\nBackground\n${finding(c)}\n\n${m.metric ? `Request\nBuild a variant and split traffic 50/50.\nControl: ${m.control}\nVariant: ${m.trap ? m.title : m.why}\nDraft copy: ${m.copy}\n\nAcceptance criteria\n- Each visitor keeps seeing the same version\n- Events fire for exposure, checkout start and enrollment\n- Works on mobile and desktop, and by keyboard\n- Page load time is no slower than the control${s ? `\n\nTest\nPrimary measure: ${METRIC[m.metric]}, now ${pct(s.rate, 1)}\nGroup size: ${num(s.perGroup)}` : ''}` : `Request\n${m.why}\n\nPlease check\n${CHECKS[c.culprit].map((x) => `- ${x}`).join('\n')}\n\nDone when\n- The cause is confirmed or ruled out, with a screenshot or example`}`
}

export function briefs(c: Case, m: Move): [string, string][] {
  const who = `${productName(c) === 'Total' ? 'Prospective' : productName(c)} students ${where(c)}`
  const live = !!m.metric
  return [
    ['Creative', live ? `Audience: ${who}. Say one thing: “${m.copy}” Needs a mobile and a desktop version. Review against this brief, not taste.` : 'Nothing to make yet. Hold until the cause is confirmed.'],
    ['CRM', live ? 'Match the test message in any email going to this audience. Hold unrelated promotions, and leave out people who already enrolled.' : 'Share any sends, list changes or delivery issues from last week.'],
    ['eCommerce', live ? `${m.why} Control: ${m.control.toLowerCase()}. See the Jira ticket for the acceptance criteria.` : `List every release from last week. ${CHECKS[c.culprit][0]}`],
    ['Paid media', live ? 'Keep budgets and targeting steady while the test runs, so results aren’t muddied.' : 'Confirm budgets, bids and paused campaigns for last week.'],
    ['Sales', live ? 'Tell students the same thing the page says. Write down the first objection in their own words.' : 'Send five recent objections, in students’ own words.'],
  ]
}

/* ---------- AI helper ---------- */

export interface Fact { label: string; value: number; kind: 'pct' | 'usd' | 'num' }
export function facts(c: Case, m: Move, lift: number): Fact[] {
  const s = sizeTest(c, m, lift), out: Fact[] = [
    { label: 'revenue change', value: c.pct * 100, kind: 'pct' }, { label: 'revenue before', value: c.was.revenue, kind: 'usd' }, { label: 'revenue last week', value: c.now.revenue, kind: 'usd' }, { label: 'revenue difference', value: c.delta, kind: 'usd' },
    { label: 'enrollments before', value: c.was.enrollments, kind: 'num' }, { label: 'enrollments last week', value: c.now.enrollments, kind: 'num' }, { label: 'enrollment change', value: change(c.now.enrollments, c.was.enrollments) * 100, kind: 'pct' }, { label: 'enrollment difference', value: c.now.enrollments - c.was.enrollments, kind: 'num' },
    { label: 'weekly value of the main cause', value: c.worth, kind: 'usd' },
  ]
  const a = measure(c.at.was, c.culprit), b = measure(c.at.now, c.culprit), rate = c.culprit === 'interest' || c.culprit === 'checkout'
  const kind = rate ? 'pct' : c.culprit === 'value' ? 'usd' : 'num', k = rate ? 100 : 1
  const n = `${NOUN[c.culprit].replace('the ', '')} ${where(c)}`
  out.push({ label: `${n}, before`, value: a * k, kind }, { label: `${n}, last week`, value: b * k, kind }, { label: `change in ${n}`, value: change(b, a) * 100, kind: 'pct' })
  if (s) out.push({ label: 'lift to detect', value: lift * 100, kind: 'pct' }, { label: 'people per group', value: s.perGroup, kind: 'num' }, { label: 'test length in weeks', value: s.weeks, kind: 'num' })
  if (m.id === 'discount') out.push({ label: 'discount', value: 15, kind: 'pct' }, { label: 'extra enrollments needed', value: (1 / 0.85 - 1) * 100, kind: 'pct' })
  return out
}
const say = (f: Fact) => (f.kind === 'pct' ? `${f.value.toFixed(1)}%` : f.kind === 'usd' ? usd(f.value) : num(f.value))

export const prompt = (c: Case, m: Move, lift: number) => `You are helping a product marketer write a short weekly update for their director.

Use ONLY these checked numbers. If you need a number that isn't here, write [needs data] instead of guessing.
${facts(c, m, lift).map((f) => `- ${f.label}: ${say(f)}`).join('\n')}

Evidence level: ${CERTAINTY[c.certainty].title.toLowerCase()}. The data shows what moved, not why.
Recommendation: ${m.title}. ${m.why}

Write under 120 words, plain English, conclusion first. Then list two other explanations we should rule out.`

export interface Piece { text: string; status: 'plain' | 'ok' | 'bad'; label?: string }
const NUMBER = /\$?\d[\d,]*(?:\.\d+)?\s?(?:%|percent\b|k\b|m\b)?/gi
export function factCheck(text: string, known: Fact[]): Piece[] {
  const out: Piece[] = []
  let at = 0
  for (const m of text.matchAll(NUMBER)) {
    const raw = m[0].trimEnd(), v = parseFloat(raw.replace(/[$,]/g, '')) * (/k$/i.test(raw) ? 1e3 : /m$/i.test(raw) ? 1e6 : 1)
    const kind = /%|percent/i.test(raw) ? 'pct' : raw.startsWith('$') ? 'usd' : 'num'
    if (!Number.isFinite(v)) continue
    const hit = known.find((f) => f.kind === kind && Math.abs(Math.abs(f.value) - v) <= (kind === 'pct' ? 0.55 : Math.max(0.55, Math.abs(f.value) * 0.01)))
    if (m.index > at) out.push({ text: text.slice(at, m.index), status: 'plain' })
    out.push({ text: raw, status: hit ? 'ok' : 'bad', label: hit?.label })
    at = m.index + raw.length
  }
  if (at < text.length) out.push({ text: text.slice(at), status: 'plain' })
  return out
}
