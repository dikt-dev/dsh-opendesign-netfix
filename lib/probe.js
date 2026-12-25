/**
 * Network probing for dsh-opendesign-netfix: resolve the gateway's A records,
 * measure each candidate edge IP with a real HTTPS request pinned to that IP,
 * and pick the best healthy one. Only Node built-ins are used.
 */
import dns from 'node:dns/promises'
import https from 'node:https'
import net from 'node:net'
import { discoverDnsCandidates, DEFAULT_DNS_SERVERS, DEFAULT_DOH_ENDPOINTS, DEFAULT_DNS_TIMEOUT_MS } from './dns-discovery.js'

export const DEFAULT_HOST = 'amr-link.open-design.ai'
export const DEFAULT_PORT = 443
export const DEFAULT_PROBE_PATH = '/v1/models'

/**
 * Historical Cloudflare edge addresses observed for this gateway. They are only
 * used when DNS yields fewer than two addresses for the host, so a local
 * resolver that returns a single (or no) A record does not hide other usable
 * edges from the node chooser. Every candidate is still probed before use.
 */
export const KNOWN_FALLBACK_CANDIDATES = Object.freeze(['104.21.45.58', '172.67.210.105'])

export function isValidIPv4(value) {
  return typeof value === 'string' && net.isIPv4(value)
}

/** Hard cap on the number of candidates probed in one pass. */
export const MAX_CANDIDATES = 16

/** True only for globally routable IPv4 addresses (used for manually added candidates). */
export function isPublicIPv4(value) {
  if (!isValidIPv4(value)) return false
  const [a, b, c] = value.split('.').map(Number)
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false
  if (a === 198 && (b === 18 || b === 19)) return false
  if (a === 198 && b === 51 && c === 100) return false
  if (a === 203 && b === 0 && c === 113) return false
  return true
}

/**
 * Merge candidate sources in priority order: preferred IP, manually added IPs,
 * resolved DNS/lookup records; known historical edges are appended only when
 * fewer than two distinct DNS-type records were resolved. Capped at maxCandidates.
 */
export function mergeCandidates({ preferredIp = '', manualIps = [], dnsRecords = [], lookupRecords = [], knownFallback = KNOWN_FALLBACK_CANDIDATES, maxCandidates = MAX_CANDIDATES } = {}) {
  const candidates = []
  const add = (ip) => {
    if (!isValidIPv4(ip) || candidates.includes(ip) || candidates.length >= maxCandidates) return false
    candidates.push(ip)
    return true
  }
  if (preferredIp) add(preferredIp)
  for (const ip of Array.isArray(manualIps) ? manualIps : []) add(ip)
  const resolved = []
  for (const ip of [...(Array.isArray(dnsRecords) ? dnsRecords : []), ...(Array.isArray(lookupRecords) ? lookupRecords : [])]) {
    if (isValidIPv4(ip) && !resolved.includes(ip)) resolved.push(ip)
    add(ip)
  }
  let usedKnownFallback = false
  if (resolved.length < 2) {
    for (const ip of knownFallback || []) {
      if (!candidates.includes(ip) && add(ip)) usedKnownFallback = true
    }
  }
  return { candidates, usedKnownFallback }
}

/**
 * Collect candidate IPv4 addresses from multiple independent sources:
 *  - preferredIp and manualIps,
 *  - the system resolver (dns.resolve4),
 *  - public UDP DNS resolvers and DoH JSON endpoints (dns-discovery.js),
 *  - OS dns.lookup as a fallback when fewer than two addresses were resolved,
 *  - known historical edges when DNS-type sources still yield fewer than two.
 * Every source is failure-isolated and reported in sources[].
 */
export async function resolveCandidates(host, preferredIp, options = {}) {
  const {
    manualIps = [],
    dnsServers = DEFAULT_DNS_SERVERS,
    dohEndpoints = DEFAULT_DOH_ENDPOINTS,
    dnsTimeoutMs = DEFAULT_DNS_TIMEOUT_MS,
    discovery = discoverDnsCandidates,
    resolve4Fn = (h) => dns.resolve4(h),
    lookupFn = (h) => dns.lookup(h, { all: true }),
  } = options
  const started = Date.now()
  let dnsError = null
  let lookupError = null
  let lookupRecords = []
  let sysRecords = []
  const sources = []

  const systemPromise = (async () => {
    try {
      const records = await resolve4Fn(host)
      sysRecords = (Array.isArray(records) ? records : []).filter(isValidIPv4)
      if (sysRecords.length === 0) dnsError = 'NO_A_RECORD'
      sources.push({ kind: 'system', name: 'system resolver (resolve4)', ok: sysRecords.length > 0, ips: sysRecords.slice(), ms: Date.now() - started, error: sysRecords.length > 0 ? null : 'NO_A_RECORD' })
    } catch (error) {
      dnsError = error && error.code ? error.code : String(error)
      sources.push({ kind: 'system', name: 'system resolver (resolve4)', ok: false, ips: [], ms: Date.now() - started, error: dnsError })
    }
  })()

  const discoveryPromise = (async () => {
    try {
      const result = await discovery(host, { dnsServers, dohEndpoints, timeoutMs: dnsTimeoutMs })
      return result && Array.isArray(result.sources) ? result.sources : []
    } catch (error) {
      return [{ kind: 'dns', name: 'multi-source discovery', ok: false, ips: [], ms: Date.now() - started, error: error && error.code ? error.code : String(error) }]
    }
  })()

  const [, publicSources] = await Promise.all([systemPromise, discoveryPromise])
  sources.push(...publicSources)

  const resolvedDns = []
  const addResolved = (list) => {
    for (const ip of Array.isArray(list) ? list : []) {
      if (isValidIPv4(ip) && !resolvedDns.includes(ip)) resolvedDns.push(ip)
    }
  }
  addResolved(sysRecords)
  for (const source of publicSources) {
    if (source && source.ok) addResolved(source.ips)
  }

  if (resolvedDns.length < 2) {
    try {
      const looked = await lookupFn(host)
      const found = (Array.isArray(looked) ? looked : []).filter((entry) => entry && entry.family === 4 && isValidIPv4(entry.address)).map((entry) => entry.address)
      lookupRecords = found.filter((ip, index) => found.indexOf(ip) === index)
      addResolved(lookupRecords)
      sources.push({ kind: 'lookup', name: 'OS lookup (getaddrinfo)', ok: lookupRecords.length > 0, ips: lookupRecords.slice(), ms: Date.now() - started, error: lookupRecords.length > 0 ? null : 'NO_A_RECORD' })
    } catch (error) {
      lookupError = error && error.code ? error.code : String(error)
      sources.push({ kind: 'lookup', name: 'OS lookup (getaddrinfo)', ok: false, ips: [], ms: Date.now() - started, error: lookupError })
    }
  }

  const dnsRecords = resolvedDns.slice()
  const merged = mergeCandidates({ preferredIp, manualIps, dnsRecords, lookupRecords })

  const sourceMap = {}
  const pushLabel = (ip, label) => {
    if (!isValidIPv4(ip)) return
    if (!sourceMap[ip]) sourceMap[ip] = []
    if (!sourceMap[ip].includes(label)) sourceMap[ip].push(label)
  }
  for (const source of sources) {
    if (!source || !source.ok) continue
    const label = source.kind === 'dns' ? 'dns:' + source.name : source.kind === 'doh' ? 'doh:' + source.name : source.kind
    for (const ip of source.ips || []) pushLabel(ip, label)
  }
  const manualList = Array.isArray(manualIps) ? manualIps : []
  const candidateSources = {}
  for (const ip of merged.candidates) {
    const labels = []
    if (ip === preferredIp) labels.push('preferred')
    if (manualList.includes(ip)) labels.push('manual')
    for (const label of sourceMap[ip] || []) if (!labels.includes(label)) labels.push(label)
    if (labels.length === 0) labels.push('known-fallback')
    candidateSources[ip] = labels
  }

  return {
    candidates: merged.candidates,
    usedKnownFallback: merged.usedKnownFallback,
    dnsError,
    lookupError,
    dnsRecords,
    lookupRecords,
    sources,
    candidateSources,
  }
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
export async function probeGateway({ preferredIp = '', timeoutMs = 5000, manualIps = [], dnsServers = DEFAULT_DNS_SERVERS, dohEndpoints = DEFAULT_DOH_ENDPOINTS, dnsTimeoutMs = DEFAULT_DNS_TIMEOUT_MS, discovery } = {}) {
  const resolved = await resolveCandidates(HOST, preferredIp, { manualIps, dnsServers, dohEndpoints, dnsTimeoutMs, ...(discovery ? { discovery } : {}) })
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
    lookupError: resolved.lookupError,
    dnsRecords: resolved.dnsRecords,
    lookupRecords: resolved.lookupRecords,
    sources: resolved.sources,
    candidateSources: resolved.candidateSources,
    usedKnownFallback: resolved.usedKnownFallback,
    candidates: resolved.candidates,
    results,
    best: chooseBest(results, preferredIp),
    summary: formatProbeSummary(results),
  }
}
