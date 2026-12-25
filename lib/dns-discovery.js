/**
 * Multi-source DNS discovery for the OpenDesign gateway.
 *
 * Queries several public DNS resolvers over UDP and several DNS-over-HTTPS
 * JSON endpoints, each with its own timeout, and aggregates every A record.
 * Source failures are reported in the result and never reject the aggregate.
 * No third-party dependencies; dns/https modules are injectable for tests.
 */
import dns from 'node:dns/promises'
import https from 'node:https'
import net from 'node:net'

export const DEFAULT_DNS_SERVERS = Object.freeze(['223.5.5.5', '119.29.29.29', '8.8.8.8', '1.1.1.1'])
export const DEFAULT_DOH_ENDPOINTS = Object.freeze([
  'https://dns.alidns.com/resolve',
  'https://doh.pub/dns-query',
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/resolve',
])
export const DEFAULT_DNS_TIMEOUT_MS = 2500
const MAX_DOH_RESPONSE_BYTES = 64 * 1024

function codeOf(error) {
  if (!error) return 'ERROR'
  if (error.code) return String(error.code)
  if (error.name === 'AbortError' || error.name === 'TimeoutError') return 'TIMEOUT'
  return error.message ? String(error.message) : String(error)
}

function validIps(records) {
  const out = []
  for (const ip of Array.isArray(records) ? records : []) {
    if (typeof ip === 'string' && net.isIPv4(ip) && !out.includes(ip)) out.push(ip)
  }
  return out
}

/** Parse a DNS-over-HTTPS JSON answer; only type-A answers with valid IPv4 data are accepted. */
export function parseDohJson(host, text) {
  let data
  try {
    data = typeof text === 'string' ? JSON.parse(text) : text
  } catch {
    return { ips: [], error: 'BAD_JSON' }
  }
  if (!data || typeof data !== 'object') return { ips: [], error: 'BAD_JSON' }
  const answers = Array.isArray(data.Answer) ? data.Answer : []
  const ips = []
  for (const answer of answers) {
    if (!answer || answer.type !== 1) continue
    const ip = typeof answer.data === 'string' ? answer.data : ''
    if (net.isIPv4(ip) && !ips.includes(ip)) ips.push(ip)
  }
  if (ips.length === 0 && typeof data.Status === 'number' && data.Status !== 0) {
    return { ips: [], error: 'DNS_STATUS_' + data.Status }
  }
  return { ips, error: null }
}

/** Query one DNS server over UDP for A records. Always resolves to a structured source result. */
export function queryUdp(server, host, timeoutMs = DEFAULT_DNS_TIMEOUT_MS, deps = {}) {
  const ResolverCtor = deps.Resolver || dns.Resolver
  const started = Date.now()
  return new Promise((resolve) => {
    let settled = false
    let timer = null
    let resolver = null
    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      try { if (resolver && typeof resolver.cancel === 'function') resolver.cancel() } catch {}
      resolve({ kind: 'dns', name: server, ms: Date.now() - started, ...result })
    }
    timer = setTimeout(() => finish({ ok: false, ips: [], error: 'TIMEOUT' }), timeoutMs)
    if (timer && typeof timer.unref === 'function') timer.unref()
    try {
      resolver = new ResolverCtor({ timeout: timeoutMs, tries: 1 })
      resolver.setServers([server])
      Promise.resolve(resolver.resolve4(host)).then((records) => {
        const ips = validIps(records)
        finish(ips.length > 0 ? { ok: true, ips, error: null } : { ok: false, ips: [], error: 'NO_A_RECORD' })
      }).catch((error) => finish({ ok: false, ips: [], error: codeOf(error) }))
    } catch (error) {
      finish({ ok: false, ips: [], error: codeOf(error) })
    }
  })
}

/** Query one DNS-over-HTTPS JSON endpoint for A records. Always resolves to a structured source result. */
export function queryDoh(endpoint, host, timeoutMs = DEFAULT_DNS_TIMEOUT_MS, deps = {}) {
  const transport = deps.https || https
  const started = Date.now()
  return new Promise((resolve) => {
    let settled = false
    let timer = null
    let req = null
    let name = endpoint
    try { name = new URL(endpoint).host } catch {}
    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve({ kind: 'doh', name, ms: Date.now() - started, ...result })
    }
    try {
      const url = new URL(endpoint)
      url.searchParams.set('name', host)
      url.searchParams.set('type', 'A')
      req = transport.request(url, {
        method: 'GET',
        headers: { accept: 'application/dns-json', 'user-agent': 'dsh-opendesign-netfix' },
        timeout: timeoutMs,
      }, (res) => {
        const status = res.statusCode || 0
        const chunks = []
        let size = 0
        res.on('data', (chunk) => {
          size += chunk.length
          if (size > MAX_DOH_RESPONSE_BYTES) {
            finish({ ok: false, ips: [], error: 'RESPONSE_TOO_LARGE' })
            try { res.destroy() } catch {}
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          if (settled) return
          if (status < 200 || status >= 300) {
            finish({ ok: false, ips: [], error: 'HTTP_' + status })
            return
          }
          const parsed = parseDohJson(host, Buffer.concat(chunks).toString('utf8'))
          if (parsed.error) finish({ ok: false, ips: [], error: parsed.error })
          else if (parsed.ips.length === 0) finish({ ok: false, ips: [], error: 'NO_A_RECORD' })
          else finish({ ok: true, ips: parsed.ips, error: null })
        })
        res.on('error', (error) => finish({ ok: false, ips: [], error: codeOf(error) }))
      })
    } catch (error) {
      finish({ ok: false, ips: [], error: codeOf(error) })
      return
    }
    timer = setTimeout(() => {
      finish({ ok: false, ips: [], error: 'TIMEOUT' })
      try { if (req) req.destroy() } catch {}
    }, timeoutMs)
    if (timer && typeof timer.unref === 'function') timer.unref()
    req.on('timeout', () => {
      finish({ ok: false, ips: [], error: 'TIMEOUT' })
      try { req.destroy() } catch {}
    })
    req.on('error', (error) => finish({ ok: false, ips: [], error: codeOf(error) }))
    req.end()
  })
}

/**
 * Query every configured UDP resolver and DoH endpoint concurrently and merge
 * all returned A records. Always resolves; failed sources stay in sources[].
 */
export async function discoverDnsCandidates(host, {
  dnsServers = DEFAULT_DNS_SERVERS,
  dohEndpoints = DEFAULT_DOH_ENDPOINTS,
  timeoutMs = DEFAULT_DNS_TIMEOUT_MS,
  deps = {},
} = {}) {
  const tasks = []
  for (const server of Array.isArray(dnsServers) ? dnsServers : []) {
    tasks.push(queryUdp(server, host, timeoutMs, deps))
  }
  for (const endpoint of Array.isArray(dohEndpoints) ? dohEndpoints : []) {
    tasks.push(queryDoh(endpoint, host, timeoutMs, deps))
  }
  const sources = await Promise.all(tasks)
  const ips = []
  for (const source of sources) {
    if (!source.ok) continue
    for (const ip of source.ips || []) {
      if (net.isIPv4(ip) && !ips.includes(ip)) ips.push(ip)
    }
  }
  return { ips, sources }
}
