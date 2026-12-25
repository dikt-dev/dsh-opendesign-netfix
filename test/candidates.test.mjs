import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeCandidates, KNOWN_FALLBACK_CANDIDATES, resolveCandidates } from '../lib/probe.js'

const A = '104.21.45.58'
const B = '172.67.210.105'

test('known fallback candidates are the two historical Cloudflare edges', () => {
  assert.deepEqual(Array.from(KNOWN_FALLBACK_CANDIDATES), [A, B])
})

test('mergeCandidates keeps preferred IP first and returns all DNS records without fallback when two were resolved', () => {
  const merged = mergeCandidates({ preferredIp: B, dnsRecords: [A, B], lookupRecords: [] })
  assert.deepEqual(merged.candidates, [B, A])
  assert.equal(merged.usedKnownFallback, false)
})

test('mergeCandidates combines resolve4 and lookup records before deciding on fallback', () => {
  const merged = mergeCandidates({ dnsRecords: [A], lookupRecords: [B] })
  assert.deepEqual(merged.candidates, [A, B])
  assert.equal(merged.usedKnownFallback, false)
})

test('a single A record is completed with the missing known historical candidate', () => {
  const merged = mergeCandidates({ dnsRecords: [A], lookupRecords: [] })
  assert.deepEqual(merged.candidates, [A, B])
  assert.equal(merged.usedKnownFallback, true)
})

test('no DNS records still yields the known historical candidates so the chooser is not empty', () => {
  const merged = mergeCandidates({ dnsRecords: [], lookupRecords: [] })
  assert.deepEqual(merged.candidates, [A, B])
  assert.equal(merged.usedKnownFallback, true)
})

test('preferred IP is not duplicated and invalid addresses are ignored', () => {
  const merged = mergeCandidates({ preferredIp: A, dnsRecords: [A, 'not-an-ip', '999.1.1.1'], lookupRecords: [A] })
  assert.deepEqual(merged.candidates, [A, B])
  assert.equal(merged.usedKnownFallback, true)
})

test('the real resolver path returns both known edges for the gateway on this machine', async () => {
  const resolved = await resolveCandidates('amr-link.open-design.ai')
  assert.equal(resolved.candidates.includes(A), true)
  assert.equal(resolved.candidates.includes(B), true)
  assert.equal(Array.isArray(resolved.dnsRecords), true)
  assert.equal(Array.isArray(resolved.lookupRecords), true)
  assert.equal(typeof resolved.usedKnownFallback, 'boolean')
})
