import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandlers, API_PREFIX } from '../lib/routes.js'

function req(path, body, method = 'POST') {
  return new Request('http://localhost' + API_PREFIX + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function fakeService(addResult, removeResult) {
  const calls = []
  const service = {
    status: () => ({ version: '1.3.0', selectedIp: null, manualIps: [] }),
    refresh: async () => {},
    select: async () => ({ ok: true, status: { version: '1.3.0' } }),
    addCandidate: async (ip) => { calls.push(['add', ip]); return typeof addResult === 'function' ? addResult(ip) : addResult },
    removeCandidate: async (ip) => { calls.push(['remove', ip]); return typeof removeResult === 'function' ? removeResult(ip) : removeResult },
  }
  return { service, calls }
}

test('POST candidates trims the IP, returns probe latency, and passes service errors with their status codes', async () => {
  const ok = fakeService({ ok: true, probe: { ip: '9.9.9.9', ok: true, status: 401, ms: 42 }, status: { version: '1.3.0', manualIps: ['9.9.9.9'] } })
  const res = await createHandlers(ok.service).addCandidate(req('/candidates', { ip: ' 9.9.9.9 ' }))
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.deepEqual(body.probe, { ip: '9.9.9.9', ok: true, status: 401, ms: 42 })
  assert.deepEqual(body.status.manualIps, ['9.9.9.9'])
  assert.deepEqual(ok.calls, [['add', '9.9.9.9']])

  const cases = [
    [{ ok: false, code: 'INVALID_IP', httpStatus: 400, message: 'bad ip' }, 400, 'INVALID_IP'],
    [{ ok: false, code: 'NON_PUBLIC_IP', httpStatus: 400, message: 'private' }, 400, 'NON_PUBLIC_IP'],
    [{ ok: false, code: 'ALREADY_EXISTS', httpStatus: 409, message: 'dup' }, 409, 'ALREADY_EXISTS'],
    [{ ok: false, code: 'TOO_MANY', httpStatus: 409, message: 'full' }, 409, 'TOO_MANY'],
    [{ ok: false, code: 'UNHEALTHY', httpStatus: 409, message: 'timeout', probe: { ip: '9.9.9.9', ok: false, error: 'TIMEOUT' } }, 409, 'UNHEALTHY'],
  ]
  for (const [result, status, code] of cases) {
    const fake = fakeService(result)
    const r = await createHandlers(fake.service).addCandidate(req('/candidates', { ip: '9.9.9.9' }))
    assert.equal(r.status, status, code)
    const b = await r.json()
    assert.equal(b.error, code)
    if (code === 'UNHEALTHY') assert.equal(b.probe.error, 'TIMEOUT')
  }
})

test('POST candidates validates the JSON body before calling the service', async () => {
  const fake = fakeService({ ok: true, status: {} })
  const handlers = createHandlers(fake.service)
  for (const [request, code] of [
    [req('/candidates', '{ nope'), 'BAD_JSON'],
    [req('/candidates', {}), 'INVALID_IP'],
    [req('/candidates', { ip: 123 }), 'INVALID_IP'],
    [req('/candidates', []), 'INVALID_IP'],
  ]) {
    const res = await handlers.addCandidate(request)
    assert.equal(res.status, 400)
    assert.equal((await res.json()).error, code)
  }
  assert.equal(fake.calls.length, 0)
})

test('POST candidates maps thrown persistence errors to 500 SAVE_FAILED without leaking a stack', async () => {
  const fake = fakeService(() => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }) })
  const warnings = []
  const res = await createHandlers(fake.service, { warn: (m) => warnings.push(m) }).addCandidate(req('/candidates', { ip: '9.9.9.9' }))
  assert.equal(res.status, 500)
  const body = await res.json()
  assert.equal(body.error, 'SAVE_FAILED')
  assert.match(body.message, /ENOSPC/)
  assert.equal(warnings.length, 1)
  assert.equal(JSON.stringify(body).includes('at '), false)
})

test('POST candidates/remove removes a manual candidate and reports NOT_FOUND / errors', async () => {
  const ok = fakeService(null, { ok: true, clearedSelection: true, status: { version: '1.3.0', manualIps: [] } })
  const res = await createHandlers(ok.service).removeCandidate(req('/candidates/remove', { ip: '9.9.9.9' }))
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.clearedSelection, true)
  assert.deepEqual(ok.calls, [['remove', '9.9.9.9']])

  const notFound = fakeService(null, { ok: false, code: 'NOT_FOUND', httpStatus: 404, message: 'not found' })
  const r1 = await createHandlers(notFound.service).removeCandidate(req('/candidates/remove', { ip: '9.9.9.9' }))
  assert.equal(r1.status, 404)
  assert.equal((await r1.json()).error, 'NOT_FOUND')

  const badJson = await createHandlers(ok.service).removeCandidate(req('/candidates/remove', '{ x'))
  assert.equal(badJson.status, 400)
  assert.equal((await badJson.json()).error, 'BAD_JSON')
  const missing = await createHandlers(ok.service).removeCandidate(req('/candidates/remove', {}))
  assert.equal(missing.status, 400)
  assert.equal((await missing.json()).error, 'INVALID_IP')

  const failing = fakeService(null, () => { throw new Error('boom') })
  const warnings = []
  const r2 = await createHandlers(failing.service, { warn: (m) => warnings.push(m) }).removeCandidate(req('/candidates/remove', { ip: '9.9.9.9' }))
  assert.equal(r2.status, 500)
  assert.equal((await r2.json()).error, 'REMOVE_FAILED')
  assert.equal(warnings.length, 1)
})
