/**
 * Network probing for dsh-opendesign-netfix: resolve the gateway's A records,
 * measure each candidate edge IP with a real HTTPS request pinned to that IP,
 * and pick the best healthy one. Only Node built-ins are used.
 */
import dns from 'node:dns/promises'
import https from 'node:https'
import net from 'node:net'

export const DEFAULT_HOST = 'amr-link.open-design.ai'
export const DEFAULT_PORT = 443
export const DEFAULT_PROBE_PATH = '/v1/models'

export function isValidIPv4(value) {
  return typeof value === 'string' && net.isIPv4(value)
}

/**
 * Collect candidate IPv4 addresses: optional preferred IP plus the domain's A
 * records from DNS (dns.resolve4 queries the DNS servers directly rather than
 * reading a hosts-pinned answer).
 */
export async function resolveCandidates(host, preferredIp) {
  const candidates = []
  const add = (ip) => {
    if (isValidIPv4(ip) && !candidates.includes(ip)) candidates.push(ip)
  }
  if (preferredIp) add(preferredIp)
  let dnsError = null
  try {
    const records = await dns.resolve4(host)
    for (const ip of records) add(ip)
  } catch (error) {
    dnsError = error && error.code ? error.code : String(error)
  }
  return { candidates, dnsError }
}

/**
 * Probe one edge candidate. The TLS connection is made to ip while SNI,
 * certificate verification and the HTTP Host header all stay on host.
 * Any HTTP response (typically 401 without an API key) counts as reachable.
 * Resolves to { ip, ok, status?, ms, error? } and never rejects.
 */
export function probeIp({ host = DEFAULT_HOST, ip, port = DEFAULT_PORT, path = DEFAULT_PROBE_PATH, timeoutMs = 5000 }) {
  return new Promise((resolve) => {
    const started = Date.now()
    let settled = false
    let timer = null
    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve({ ip, ms: Date.now() - started, ...result })
    }
    let req
    const lookup = (hostname, options, callback) => {
      if (options && options.all) callback(null, [{ address: ip, family: 4 }])
      else callback(null, ip, 4)
    }
    try {
      req = https.request({
        hostname: host,
        port,
        path,
        method: 'GET',
        servername: host,
        headers: { connection: 'close', accept: 'application/json' },
        timeout: timeoutMs,
        lookup,
      }, (res) => {
        const status = res.statusCode ?? 0
        res.resume()
        finish(status > 0 ? { ok: true, status } : { ok: false, error: 'EMPTY_STATUS' })
        res.destroy()
      })
    } catch (error) {
      finish({ ok: false, error: error && error.code ? error.code : (error && error.message) || String(error) })
      return
    }
    timer = setTimeout(() => {
      finish({ ok: false, error: 'TIMEOUT' })
      try { req.destroy() } catch {}
    }, timeoutMs)
    if (timer && typeof timer.unref === 'function') timer.unref()
    req.on('timeout', () => {
      finish({ ok: false, error: 'TIMEOUT' })
      try { req.destroy() } catch {}
    })
    req.on('error', (error) => {
      finish({ ok: false, error: error && error.code ? error.code : (error && error.message) || String(error) })
    })
    req.end()
  })
}

/**
 * Pick the preferred IP when it is healthy, otherwise the fastest healthy
 * candidate (ties broken by address for determinism). Returns null when none
 * responded.
 */
export function chooseBest(results, preferredIp) {
  const healthy = (results || []).filter((r) => r && r.ok)
  if (healthy.length === 0) return null
  if (preferredIp) {
    const preferred = healthy.find((r) => r.ip === preferredIp)
    if (preferred) return preferred
  }
  return healthy.slice().sort((a, b) => a.ms - b.ms || String(a.ip).localeCompare(String(b.ip)))[0]
}


/** Canonical gateway host and probe endpoint used by the plugin and CLI. */
export const HOST = DEFAULT_HOST
export const PORT = DEFAULT_PORT
export const PROBE_PATH = DEFAULT_PROBE_PATH

export function formatProbeSummary(results) {
  return (results || []).map((r) => r.ip + '=' + (r.ok ? 'ok ' + r.ms + 'ms (HTTP ' + r.status + ')' : 'unreachable ' + (r.error || ''))).join(', ')
}

/**
 * Resolve candidates (DNS A records + optional preferred IP), probe each of
 * them concurrently, and pick the best healthy one. Used by the plugin
 * service, the CLI and the live-probe script.
 */
export async function probeGateway({ preferredIp = '', timeoutMs = 5000 } = {}) {
  const resolved = await resolveCandidates(HOST, preferredIp)
  const results = await Promise.all(resolved.candidates.map((ip) => probeIp({
    host: HOST,
    ip,
    port: PORT,
    path: PROBE_PATH,
    timeoutMs,
  })))
  return {
    host: HOST,
    dnsError: resolved.dnsError,
    candidates: resolved.candidates,
    results,
    best: chooseBest(results, preferredIp),
    summary: formatProbeSummary(results),
  }
}
