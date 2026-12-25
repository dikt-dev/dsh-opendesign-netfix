import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
  parseDohJson,
  queryUdp,
  queryDoh,
  discoverDnsCandidates,
  DEFAULT_DNS_SERVERS,
  DEFAULT_DOH_ENDPOINTS,
} from '../lib/dns-discovery.js'
import { resolveCandidates, mergeCandidates, KNOWN_FALLBACK_CANDIDATES, MAX_CANDIDATES, isPublicIPv4 } from '../lib/probe.js'

const A = '104.21.45.58'
const B = '172.67.210.105'

test('default resolver lists cover both domestic and overseas providers', () => {
  assert.deepEqual(Array.from(DEFAULT_DNS_SERVERS), ['223.5.5.5', '119.29.29.29', '8.8.8.8', '1.1.1.1'])
  assert.equal(DEFAULT_DOH_ENDPOINTS.length, 4)
  assert.ok(DEFAULT_DOH_ENDPOINTS.every((url) => url.startsWith('https://')))
  assert.ok(DEFAULT_DOH_ENDPOINTS.some((url) => url.includes('alidns')))
  assert.ok(DEFAULT_DOH_ENDPOINTS.some((url) => url.includes('cloudflare')))
})

test('parseDohJson accepts only type-A answers with valid IPv4 data', () => {
  const ok = parseDohJson('example.test', JSON.stringify({
    Status: 0,
    Answer: [
      { name: 'example.test', type: 5, data: 'alias.example.test' },
      { name: 'example.test', type: 1, data: A },
      { name: 'example.test', type: 28, data: '2606:4700::1' },
      { name: 'example.test', type: 1, data: '999.1.1.1' },
      { name: 'example.test', type: 1, data: A },
      { name: 'example.test', type: 1, data: B },
    ],
  }))
  assert.deepEqual(ok, { ips: [A, B], error: null })
  assert.deepEqual(parseDohJson('example.test', '{ bad'), { ips: [], error: 'BAD_JSON' })
  assert.deepEqual(parseDohJson('example.test', 'null'), { ips: [], error: 'BAD_JSON' })
  assert.deepEqual(parseDohJson('example.test', JSON.stringify({ Status: 3, Answer: [] })), { ips: [], error: 'DNS_STATUS_3' })
})

test('queryUdp reports success and failure as structured source results', async () => {
  const calls = []
  class FakeResolver {
    constructor(options) { this.options = options }
    setServers(servers) { calls.push(servers) }
    resolve4(host) {
      if (host === 'fail.test') return Promise.reject(Object.assign(new Error('not found'), { code: 'ENOTFOUND' }))
      return Promise.resolve([A, B, 'not-an-ip'])
    }
    cancel() {}
  }
  const ok = await queryUdp('223.5.5.5', 'ok.test', 1000, { Resolver: FakeResolver })
  assert.equal(ok.kind, 'dns')
  assert.equal(ok.name, '223.5.5.5')
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.ips, [A, B])
  assert.equal(ok.error, null)
  assert.deepEqual(calls, [['223.5.5.5']])

  const bad = await queryUdp('8.8.8.8', 'fail.test', 1000, { Resolver: FakeResolver })
  assert.equal(bad.ok, false)
  assert.deepEqual(bad.ips, [])
  assert.equal(bad.error, 'ENOTFOUND')
})

test('queryUdp enforces its own timeout', async () => {
  class HangingResolver {
    setServers() {}
    resolve4() { return new Promise(() => {}) }
    cancel() {}
  }
  const started = Date.now()
  const res = await queryUdp('1.1.1.1', 'hang.test', 40, { Resolver: HangingResolver })
  assert.equal(res.ok, false)
  assert.equal(res.error, 'TIMEOUT')
  assert.equal(Date.now() - started < 300, true)
})

function fakeHttps(handler) {
  return {
    request(url, options, callback) {
      const req = new EventEmitter()
      req.destroyed = false
      req.destroy = () => { req.destroyed = true }
      req.end = () => { handler(url, options, callback, req) }
      return req
    },
  }
}

function respondJson(status, body) {
  return (url, options, callback) => {
    const res = new EventEmitter()
    res.statusCode = status
    res.destroy = () => {}
    callback(res)
    setImmediate(() => {
      res.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
      res.emit('end')
    })
  }
}

test('queryDoh accepts JSON A answers and reports HTTP/JSON errors', async () => {
  const okTransport = fakeHttps(respondJson(200, { Status: 0, Answer: [{ type: 1, data: A }, { type: 1, data: B }] }))
  const ok = await queryDoh('https://dns.alidns.com/resolve', 'example.test', 1000, { https: okTransport })
  assert.equal(ok.kind, 'doh')
  assert.equal(ok.name, 'dns.alidns.com')
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.ips, [A, B])

  const httpErr = await queryDoh('https://dns.google/resolve', 'example.test', 1000, { https: fakeHttps(respondJson(503, {})) })
  assert.equal(httpErr.ok, false)
  assert.equal(httpErr.error, 'HTTP_503')

  const badJson = await queryDoh('https://dns.google/resolve', 'example.test', 1000, { https: fakeHttps(respondJson(200, '{ nope')) })
  assert.equal(badJson.ok, false)
  assert.equal(badJson.error, 'BAD_JSON')
})

test('queryDoh enforces timeout when the endpoint never responds', async () => {
  const res = await queryDoh('https://slow.example/dns-query', 'example.test', 40, { https: fakeHttps(() => {}) })
  assert.equal(res.ok, false)
  assert.equal(res.error, 'TIMEOUT')
})

test('discoverDnsCandidates aggregates all resolvers and keeps failures as diagnostics', async () => {
  class FakeResolver {
    constructor(options) { this.options = options }
    setServers(servers) { this.servers = servers }
    resolve4() {
      if (this.servers[0] === '1.1.1.1') return Promise.reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }))
      return Promise.resolve(this.servers[0] === '223.5.5.5' ? [A, B] : [B])
    }
    cancel() {}
  }
  const transport = fakeHttps((url, options, callback) => {
    if (url.host === 'cloudflare-dns.com') {
      const req = { destroy() {} }
      // simulate connection error on next tick via callback req? handled below
      setImmediate(() => callback.emit && callback.emit('error', Object.assign(new Error('reset'), { code: 'ECONNRESET' })))
      return
    }
    respondJson(200, { Status: 0, Answer: [{ type: 1, data: url.host === 'dns.alidns.com' ? A : B }] })(url, options, callback)
  })
  // The fakeHttps above only supports 'end' handlers; use a dedicated one for failures.
  const transport2 = {
    request(url, options, callback) {
      const req = new EventEmitter()
      req.destroy = () => {}
      req.end = () => {
        if (url.host === 'cloudflare-dns.com') {
          setImmediate(() => req.emit('error', Object.assign(new Error('reset'), { code: 'ECONNRESET' })))
          return
        }
        respondJson(200, { Status: 0, Answer: [{ type: 1, data: url.host === 'dns.alidns.com' ? A : B }] })(url, options, callback)
      }
      return req
    },
  }
  const result = await discoverDnsCandidates('example.test', {
    dnsServers: ['223.5.5.5', '8.8.8.8', '1.1.1.1'],
    dohEndpoints: ['https://dns.alidns.com/resolve', 'https://doh.pub/dns-query', 'https://cloudflare-dns.com/dns-query'],
    timeoutMs: 500,
    deps: { Resolver: FakeResolver, https: transport2 },
  })
  assert.deepEqual(result.ips, [A, B])
  assert.equal(result.sources.length, 6)
  const failedDns = result.sources.find((s) => s.kind === 'dns' && s.name === '1.1.1.1')
  assert.equal(failedDns.ok, false)
  assert.equal(failedDns.error, 'ETIMEOUT')
  const failedDoh = result.sources.find((s) => s.kind === 'doh' && s.name === 'cloudflare-dns.com')
  assert.equal(failedDoh.ok, false)
  assert.equal(failedDoh.error, 'ECONNRESET')
  assert.equal(result.sources.filter((s) => s.ok).length, 4)
})

test('resolveCandidates merges multi-source results, labels every candidate and skips fallback when two DNS records exist', async () => {
  const discovery = async () => ({
    ips: [A, B],
    sources: [
      { kind: 'dns', name: '223.5.5.5', ok: true, ips: [A, B], ms: 12, error: null },
      { kind: 'doh', name: 'dns.alidns.com', ok: true, ips: [B], ms: 30, error: null },
      { kind: 'doh', name: 'dns.google', ok: false, ips: [], ms: 2500, error: 'TIMEOUT' },
    ],
  })
  const resolved = await resolveCandidates('example.test', '9.9.9.9', {
    manualIps: ['1.0.0.1'],
    discovery,
    resolve4Fn: async () => [A],
    lookupFn: async () => { throw new Error('lookup should not be called when two DNS IPs are present') },
  })
  assert.deepEqual(resolved.candidates, ['9.9.9.9', '1.0.0.1', A, B])
  assert.equal(resolved.usedKnownFallback, false)
  assert.equal(resolved.sources.length, 4)
  assert.deepEqual(resolved.candidateSources['9.9.9.9'], ['preferred'])
  assert.deepEqual(resolved.candidateSources['1.0.0.1'], ['manual'])
  assert.equal(resolved.candidateSources[A].includes('system'), true)
  assert.equal(resolved.candidateSources[A].includes('dns:223.5.5.5'), true)
  assert.equal(resolved.candidateSources[B].includes('doh:dns.alidns.com'), true)
  assert.equal(resolved.sources.some((s) => s.name === 'dns.google' && s.ok === false), true)
})

test('resolveCandidates falls back to OS lookup and known edges when DNS yields fewer than two, even with manual IPs', async () => {
  const discovery = async () => ({ ips: [A], sources: [{ kind: 'dns', name: '223.5.5.5', ok: true, ips: [A], ms: 5, error: null }] })
  const resolved = await resolveCandidates('example.test', '', {
    manualIps: ['1.0.0.1'],
    discovery,
    resolve4Fn: async () => [A],
    lookupFn: async () => [{ address: B, family: 4 }, { address: '::1', family: 6 }, { address: B, family: 4 }],
  })
  assert.deepEqual(resolved.candidates, ['1.0.0.1', A, B])
  assert.equal(resolved.usedKnownFallback, false)
  assert.equal(resolved.sources.some((s) => s.kind === 'lookup' && s.ok === true), true)
  assert.deepEqual(resolved.candidateSources[B].includes('lookup'), true)

  const single = await resolveCandidates('example.test', '', {
    manualIps: ['1.0.0.1'],
    discovery: async () => ({ ips: [A], sources: [{ kind: 'dns', name: '223.5.5.5', ok: true, ips: [A], ms: 5, error: null }] }),
    resolve4Fn: async () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }) },
    lookupFn: async () => { throw Object.assign(new Error('dns fail'), { code: 'EAI_AGAIN' }) },
  })
  assert.equal(single.usedKnownFallback, true)
  assert.equal(single.candidates.includes(A), true)
  assert.equal(single.candidates.includes(B), true)
  assert.equal(single.candidates.includes('1.0.0.1'), true)
  assert.equal(single.dnsError, 'ETIMEOUT')
  assert.equal(single.lookupError, 'EAI_AGAIN')
  assert.equal(single.candidateSources[B].includes('known-fallback'), true)
})

test('mergeCandidates caps at MAX_CANDIDATES with preferred and manual IPs first', () => {
  const many = Array.from({ length: 30 }, (_, i) => '8.8.8.' + (i + 1))
  const merged = mergeCandidates({ preferredIp: '9.9.9.9', manualIps: ['1.0.0.1', '1.1.1.1'], dnsRecords: many })
  assert.equal(merged.candidates.length, MAX_CANDIDATES)
  assert.deepEqual(merged.candidates.slice(0, 3), ['9.9.9.9', '1.0.0.1', '1.1.1.1'])
  assert.equal(new Set(merged.candidates).size, MAX_CANDIDATES)
})

test('isPublicIPv4 accepts public addresses and rejects private, loopback, link-local, CGNAT and reserved ranges', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', A, B, '9.9.9.9', '203.0.114.10']) assert.equal(isPublicIPv4(ip), true, ip)
  for (const ip of ['not-an-ip', '0.0.0.1', '10.0.0.1', '100.64.0.1', '100.127.255.254', '127.0.0.1', '169.254.1.1', '172.16.0.1', '172.31.255.254', '192.0.0.1', '192.0.2.1', '192.168.1.1', '198.18.0.1', '198.19.255.254', '198.51.100.1', '203.0.113.1', '224.0.0.1', '239.255.255.255', '240.0.0.1', '255.255.255.255']) {
    assert.equal(isPublicIPv4(ip), false, ip)
  }
})
