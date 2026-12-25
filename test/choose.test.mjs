import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseBest, isValidIPv4, resolveCandidates } from '../lib/probe.js'
import { normalizeConfig } from '../lib/index.js'

test('chooseBest prefers a healthy preferredIp even when slower', () => {
  const results = [
    { ip: '104.21.45.58', ok: true, ms: 400, status: 401 },
    { ip: '172.67.210.105', ok: true, ms: 100, status: 401 },
  ]
  assert.equal(chooseBest(results, '104.21.45.58').ip, '104.21.45.58')
  assert.equal(chooseBest(results, '172.67.210.105').ip, '172.67.210.105')
})

test('chooseBest falls back to the fastest healthy candidate when preferredIp is unhealthy or unset', () => {
  const results = [
    { ip: '104.21.45.58', ok: true, ms: 420, status: 401 },
    { ip: '172.67.210.105', ok: false, ms: 5000, error: 'TIMEOUT' },
    { ip: '203.0.113.10', ok: true, ms: 120, status: 403 },
  ]
  assert.equal(chooseBest(results, '172.67.210.105').ip, '203.0.113.10')
  assert.equal(chooseBest(results, '').ip, '203.0.113.10')
  assert.equal(chooseBest(results, undefined).ip, '203.0.113.10')
})

test('chooseBest breaks ties deterministically and returns null when nothing is healthy', () => {
  const tie = [
    { ip: '203.0.113.20', ok: true, ms: 100, status: 401 },
    { ip: '203.0.113.10', ok: true, ms: 100, status: 401 },
  ]
  assert.equal(chooseBest(tie).ip, '203.0.113.10')
  assert.equal(chooseBest([]), null)
  assert.equal(chooseBest([{ ip: '1.2.3.4', ok: false, ms: 1, error: 'ECONNRESET' }]), null)
  assert.equal(chooseBest(null), null)
})

test('isValidIPv4 accepts only dotted-quad IPv4 strings', () => {
  assert.equal(isValidIPv4('104.21.45.58'), true)
  assert.equal(isValidIPv4('999.1.1.1'), false)
  assert.equal(isValidIPv4('not-an-ip'), false)
  assert.equal(isValidIPv4(''), false)
  assert.equal(isValidIPv4(123), false)
})

test('normalizeConfig applies documented defaults', () => {
  assert.deepEqual(normalizeConfig(), {
    preferredIp: '',
    refreshMinutes: 30,
    probeTimeoutMs: 5000,
    dryRun: false,
    restoreOnDisable: true,
  })
  assert.deepEqual(normalizeConfig(null), normalizeConfig())
  assert.deepEqual(normalizeConfig({}), normalizeConfig())
})

test('normalizeConfig accepts valid overrides', () => {
  assert.deepEqual(normalizeConfig({
    preferredIp: ' 104.21.45.58 ',
    refreshMinutes: 0,
    probeTimeoutMs: 1000,
    dryRun: true,
    restoreOnDisable: false,
  }), {
    preferredIp: '104.21.45.58',
    refreshMinutes: 0,
    probeTimeoutMs: 1000,
    dryRun: true,
    restoreOnDisable: false,
  })
})

test('normalizeConfig rejects invalid values with a clear error', () => {
  const bad = [
    { preferredIp: 'not-an-ip' },
    { preferredIp: 123 },
    { refreshMinutes: -1 },
    { refreshMinutes: Number.POSITIVE_INFINITY },
    { refreshMinutes: '30' },
    { probeTimeoutMs: 999 },
    { probeTimeoutMs: 30001 },
    { probeTimeoutMs: NaN },
    { dryRun: 'yes' },
    { restoreOnDisable: 1 },
  ]
  for (const input of bad) {
    assert.throws(() => normalizeConfig(input), (error) => error instanceof TypeError && error.message.includes('[opendesign-netfix]'), JSON.stringify(input))
  }
  assert.throws(() => normalizeConfig([]), TypeError)
})

test('resolveCandidates merges preferredIp with DNS A records when available', async () => {
  const { candidates, dnsError } = await resolveCandidates('localhost', '127.0.0.1')
  assert.equal(Array.isArray(candidates), true)
  assert.equal(candidates.includes('127.0.0.1'), true)
  assert.equal(new Set(candidates).size, candidates.length)
  if (dnsError) assert.equal(typeof dnsError, 'string')
})
