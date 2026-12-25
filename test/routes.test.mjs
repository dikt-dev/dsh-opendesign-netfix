import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandlers, registerRoutes, API_PREFIX, PROBE_COOLDOWN_MS } from '../lib/routes.js'

function jsonRequest(url, method, body) {
  const init = { method, headers: { 'content-type': 'application/json' } }
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body)
  return new Request(url.startsWith('/') ? 'http://localhost' + url : url, init)
}

function fakeService(overrides = {}) {
  const calls = []
  let current = { version: '1.2.0', selectedIp: null, lastProbe: null, ...overrides.initial }
  const service = {
    status: () => current,
    refresh: async (reason) => { calls.push(['refresh', reason]) },
    select: async (ip) => {
      calls.push(['select', ip])
      if (overrides.selectResult) return overrides.selectResult(ip)
      current = { ...current, selectedIp: ip }
      return { ok: true, saved: true, applied: true, status: current }
    },
    setUiAvailable: (value) => { calls.push(['uiAvailable', value]) },
  }
  return { service, calls, get current() { return current } }
}

test('handler contracts: GET status returns the service snapshot with no-store JSON headers', async () => {
  const { service } = fakeService({ initial: { version: '1.2.0', platform: 'linux' } })
  const handlers = createHandlers(service)
  const res = await handlers.status()
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await res.json(), { version: '1.2.0', platform: 'linux', selectedIp: null, lastProbe: null })
})

test('POST probe triggers a manual refresh and is rate limited for 3 seconds', async () => {
  let now = 1000
  const { service, calls } = fakeService()
  const handlers = createHandlers(service, { now: () => now })
  const first = await handlers.probe()
  assert.equal(first.status, 200)
  assert.equal((await first.json()).ok, true)
  assert.deepEqual(calls.filter((c) => c[0] === 'refresh'), [['refresh', 'manual']])

  now += PROBE_COOLDOWN_MS - 1
  const limited = await handlers.probe()
  assert.equal(limited.status, 429)
  assert.equal((await limited.json()).error, 'RATE_LIMITED')
  assert.equal(calls.filter((c) => c[0] === 'refresh').length, 1)

  now += PROBE_COOLDOWN_MS
  const later = await handlers.probe()
  assert.equal(later.status, 200)
  assert.equal(calls.filter((c) => c[0] === 'refresh').length, 2)
})

test('POST select passes trimmed IPv4 values and null to the service', async () => {
  const { service, calls } = fakeService()
  const handlers = createHandlers(service)
  const ok = await handlers.select(jsonRequest('/x', 'POST', { ip: ' 104.21.45.58 ' }))
  assert.equal(ok.status, 200)
  const body = await ok.json()
  assert.equal(body.ok, true)
  assert.equal(body.saved, true)
  assert.equal(body.applied, true)
  assert.deepEqual(calls.filter((c) => c[0] === 'select'), [['select', '104.21.45.58']])

  const cleared = await handlers.select(jsonRequest('/x', 'POST', { ip: null }))
  assert.equal(cleared.status, 200)
  assert.deepEqual(calls.filter((c) => c[0] === 'select'), [['select', '104.21.45.58'], ['select', null]])
})

test('POST select reports applied:false with the saved choice when hosts write failed', async () => {
  const { service } = fakeService({ selectResult: () => ({ ok: true, saved: true, applied: false, message: '已保存', status: { version: '1.2.0', selectedIp: '104.21.45.58' } }) })
  const res = await createHandlers(service).select(jsonRequest('/x', 'POST', { ip: '104.21.45.58' }))
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.applied, false)
  assert.equal(body.status.selectedIp, '104.21.45.58')
})

test('POST select returns 409 for an unhealthy node and 500 when saving throws', async () => {
  const unhealthy = fakeService({ selectResult: () => ({ ok: false, code: 'UNHEALTHY', httpStatus: 409, message: '节点不可用', status: { version: '1.2.0' } }) })
  const res = await createHandlers(unhealthy.service).select(jsonRequest('/x', 'POST', { ip: '104.21.45.58' }))
  assert.equal(res.status, 409)
  const body = await res.json()
  assert.equal(body.error, 'UNHEALTHY')
  assert.equal(body.status.version, '1.2.0')

  const warnings = []
  const failing = fakeService({ selectResult: () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }) } })
  const res2 = await createHandlers(failing.service, { warn: (m) => warnings.push(m) }).select(jsonRequest('/x', 'POST', { ip: '104.21.45.58' }))
  assert.equal(res2.status, 500)
  const body2 = await res2.json()
  assert.equal(body2.error, 'SAVE_FAILED')
  assert.match(body2.message, /disk full/)
  assert.equal(warnings.length, 1)
})

test('POST select validates the body before calling the service', async () => {
  const { service, calls } = fakeService()
  const handlers = createHandlers(service)
  const cases = [
    [jsonRequest('/x', 'POST', '{ bad json'), 400, 'BAD_JSON'],
    [jsonRequest('/x', 'POST', {}), 400, 'BAD_REQUEST'],
    [jsonRequest('/x', 'POST', []), 400, 'BAD_REQUEST'],
    [jsonRequest('/x', 'POST', { ip: '999.1.1.1' }), 400, 'INVALID_IP'],
    [jsonRequest('/x', 'POST', { ip: 'example.com' }), 400, 'INVALID_IP'],
    [jsonRequest('/x', 'POST', { ip: 123 }), 400, 'INVALID_IP'],
  ]
  for (const [req, status, error] of cases) {
    const res = await handlers.select(req)
    assert.equal(res.status, status, error)
    assert.equal((await res.json()).error, error)
  }
  assert.equal(calls.filter((c) => c[0] === 'select').length, 0)
})

test('registerRoutes mounts five same-origin routes through the optional connection service', async () => {
  const registered = []
  const { service, calls } = fakeService()
  const ctx = {
    inject(names, cb) {
      assert.deepEqual(names, ['connection'])
      cb({
        connection: { fetch: { register: (config) => { registered.push(config); return () => {} } } },
        effect(fn) { return fn() },
      })
    },
  }
  const warnings = []
  registerRoutes(ctx, service, { warn: (m) => warnings.push(m) })
  assert.equal(warnings.length, 0)
  assert.deepEqual(registered.map((r) => [r.path, r.methods]), [
    [API_PREFIX + '/status', ['GET']],
    [API_PREFIX + '/probe', ['POST']],
    [API_PREFIX + '/select', ['POST']],
    [API_PREFIX + '/candidates', ['POST']],
    [API_PREFIX + '/candidates/remove', ['POST']],
  ])
  assert.equal(registered.every((r) => r.requestBody === 'buffered' && typeof r.fetch === 'function'), true)
  assert.deepEqual(calls.filter((c) => c[0] === 'uiAvailable'), [['uiAvailable', true]])
  const statusRes = await registered[0].fetch(new Request('http://localhost' + API_PREFIX + '/status'))
  assert.equal(statusRes.status, 200)
  const selectRes = await registered[2].fetch(jsonRequest('http://localhost' + API_PREFIX + '/select', 'POST', { ip: '104.21.45.58' }))
  assert.equal(selectRes.status, 200)
})

test('registerRoutes degrades gracefully without connection.fetch.register and isolates handler exceptions', async () => {
  const { service } = fakeService()
  const warnings = []
  const ctx = {
    inject(names, cb) { cb({ connection: {}, effect(fn) { return fn() } }) },
  }
  registerRoutes(ctx, service, { warn: (m) => warnings.push(m) })
  assert.equal(warnings.some((m) => m.includes('connection.fetch.register is unavailable')), true)

  const registered = []
  const ctx2 = {
    inject(names, cb) { cb({ connection: { fetch: { register: (config) => { registered.push(config); return () => {} } } }, effect(fn) { return fn() } }) },
  }
  const broken = { status: () => { throw new Error('boom') }, refresh: async () => {}, select: async () => ({}), setUiAvailable: () => {} }
  const warnings2 = []
  registerRoutes(ctx2, broken, { warn: (m) => warnings2.push(m) })
  const res = await registered[0].fetch(new Request('http://localhost' + API_PREFIX + '/status'))
  assert.equal(res.status, 500)
  assert.equal((await res.json()).error, 'INTERNAL')
  assert.equal(warnings2.some((m) => m.includes('status route failed')), true)
})
