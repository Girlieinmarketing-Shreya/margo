// @ts-check
/**
 * Lets the public page ask Claude without ever seeing the API key.
 * The key lives in the host's settings as ANTHROPIC_API_KEY.
 *
 * GET  says whether live answers are switched on.
 * POST {input, webSearch} streams one JSON object per line: {"t": "..."} pieces, then {"done": {text, sources}} or {"error": "..."}.
 *
 * The limits below slow down misuse but are counted per server instance, so they are not a hard cap.
 * The spend limit you set in the Claude Console is the hard cap.
 */
import Anthropic from '@anthropic-ai/sdk'

const MAX_INPUT = 12000
const PER_MINUTE = 8
const PER_DAY = Number(process.env.DAILY_LIMIT) || 200
const EXTRA = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean)

const SYSTEM = `You are the writing and research helper inside Margo, a weekly assistant for a product marketer at a test prep company.
Only help with that work: the marketer's numbers, campaigns, student emails, weekly updates and competitor research. If asked for anything else, say in one sentence that you only help with product marketing here.
Never invent numbers, prices, results or facts about a company. Follow the format the request asks for, in plain text, and reply with the answer only.`

/** @type {Map<string, number[]>} */
const seen = new Map()
let day = '', used = 0

/** @param {string} who */
function tooMany(who) {
  const now = Date.now(), today = new Date(now).toISOString().slice(0, 10)
  if (today !== day) { day = today; used = 0; seen.clear() }
  const recent = (seen.get(who) ?? []).filter((t) => now - t < 60_000)
  if (used >= PER_DAY || recent.length >= PER_MINUTE) return true
  seen.set(who, [...recent, now]); used++
  return false
}

/** The page's own address, or one listed in ALLOWED_ORIGINS. @param {Request} req */
function allowed(req) {
  const origin = req.headers.get('origin')
  if (!origin) return null
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  try { return EXTRA.includes(origin) || new URL(origin).host === host ? origin : null } catch { return null }
}
/** @param {string | null} origin @returns {Record<string, string>} */
const cors = (origin) => ({ 'Cache-Control': 'no-store', Vary: 'Origin', ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } : {}) })

/** @param {Request} req */
export function OPTIONS(req) { return new Response(null, { status: 204, headers: cors(allowed(req)) }) }

/** @param {Request} req */
export function GET(req) { return Response.json({ ready: !!process.env.ANTHROPIC_API_KEY, webSearch: true }, { headers: cors(allowed(req)) }) }

/** @param {Request} req */
export async function POST(req) {
  const origin = allowed(req), headers = cors(origin)
  /** @param {number} status @param {string} error */
  const no = (status, error) => Response.json({ error }, { status, headers })
  if (!origin) return no(403, 'This page is not allowed to ask.')
  if (!process.env.ANTHROPIC_API_KEY) return no(503, 'Live answers are not set up.')
  /** @type {{ input?: unknown, webSearch?: unknown } | null} */
  const body = await req.json().catch(() => null)
  const input = body?.input
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_INPUT) return no(400, 'Send a shorter question.')
  if (tooMany(req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown')) return no(429, 'Too many questions just now. Try again soon.')

  const stop = new AbortController(), encoder = new TextEncoder()
  req.signal?.addEventListener('abort', () => stop.abort())
  return new Response(new ReadableStream({
    async start(out) {
      /** @param {unknown} x */
      const line = (x) => { if (!stop.signal.aborted) out.enqueue(encoder.encode(JSON.stringify(x) + '\n')) }
      try { line({ done: await ask(input, body?.webSearch === true, (t) => line({ t }), stop.signal) }) } catch (e) {
        // Logged for the site owner. Visitors only learn that it didn't work.
        if (!stop.signal.aborted) console.error(e instanceof Anthropic.APIError ? `Claude API error ${e.status}: ${e.message}` : e)
        line({ error: 'Claude did not answer.' })
      }
      if (!stop.signal.aborted) out.close()
    },
    cancel() { stop.abort() },
  }), { headers: { ...headers, 'Content-Type': 'application/x-ndjson; charset=utf-8' } })
}

/** @param {string} input @param {boolean} webSearch @param {(t: string) => void} onText @param {AbortSignal} signal */
async function ask(input, webSearch, onText, signal) {
  const client = new Anthropic()
  /** @type {Anthropic.Beta.BetaMessageParam[]} */
  const messages = [{ role: 'user', content: input }]
  /** @type {Map<string, { url: string, title: string }>} */
  const sources = new Map()
  let text = ''
  for (let turn = 0; turn < 4; turn++) {
    const stream = client.beta.messages.stream({
      model: 'claude-opus-5-6',
      max_tokens: webSearch ? 8000 : 4000, // Replies are short. This also limits what one question can cost.
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages,
      ...(webSearch ? { tools: [{ type: /** @type {const} */ ('web_search_20260318'), name: /** @type {const} */ ('web_search'), max_uses: 4, allowed_callers: [/** @type {const} */ ('direct')] }] } : {}),
    }, { signal })
    stream.on('text', (t) => onText(t))
    const m = await stream.finalMessage()
    for (const b of m.content) if (b.type === 'text') {
      text += b.text
      for (const c of b.citations ?? []) if (c.type === 'web_search_result_location') sources.set(c.url, { url: c.url, title: c.title ?? c.url })
    }
    if (m.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: m.content }); continue }
    // Anything else, such as a refusal or a reply cut short, must not be passed off as an answer.
    if (m.stop_reason !== 'end_turn' || !text.trim()) throw new Error(`Stopped early: ${m.stop_reason}`)
    return { text: text.trim(), sources: [...sources.values()] }
  }
  throw new Error('The search took too many steps.')
}
