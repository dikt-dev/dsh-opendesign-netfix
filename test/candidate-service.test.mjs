import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createNetfixService } from '../lib/service.js'
import { HOST, chooseBest } from '../lib/probe.js'
import { readSelection } from '../lib/selection.js'
import { readCustomCandidates, addCustomCandidate, MAX_CUSTOM_CANDIDATES } from '../lib/custom-candidates.js'
import { customCandidatesFilePath, selectionFilePath } from '../lib/paths.js'

const A = '104.21.45.58'
const B = '172.67.210.105'
const C = '9.9.9.9'

function setup(overrides = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'netfix-cand-svc-'))
  const hostsPath = path.join(tmp, 'hosts')
  const original = '# test hosts\n127.0.0.1 localhost\n'
  fs.writeFileSync(hostsPath, original, 'utf8')
  const env = { DSH_HOME: path.join(tmp, 'dshhome') }
  const platform = { kind: 'linux', label: 'Linux', hostsPath }
  const state = {
    live: { ok: true, status: 401, ms: 42, ip: C },
    probeCalls: [],
    liveCalls: [],
  }
  const baseResults = [
    { ip: A, ok: true, ms: 200, status: 401 },
    { ip: B, ok: true, ms: 100, status: 401 },
  ]
  const probeFn = async ({ preferredIp, manualIps = [], dnsServers, dohEndpoints, dnsTimeoutMs }) => {
    state.probeCalls.push({ preferredIp, manualIps: [...manualIps], dnsServers, dohEndpoints, dnsTimeoutMs })
    const results = baseResults.map((r) => ({ ...r }))
    for (const ip of manualIps) {
      if (!results.some((r) => r.ip === ip)) results.push({ ip, ok: true, ms: 300, status: 401 })
    }
    const candidates = []
    if (preferredIp) candidates.push(preferredIp)
    for (const ip of manualIps) if (!candidates.includes(ip)) candidates.push(ip)
    for (const r of results) if (!candidates.includes(r.ip)) candidates.push(r.ip)
    const best = chooseBest(results, preferredIp)
    const candidateSources = {}
    for (const ip of candidates) {
      const labels = []
      if (ip === preferredIp) labels.push('preferred')
      if (manualIps.includes(ip)) labels.push('manual')
      if (ip === A || ip === B) labels.push('dns:223.5.5.5')
      candidateSources[ip] = labels
    }
    return {
      host: HOST,
      dnsError: null,
      lookupError: null,
      dnsRecords: [A, B],
      lookupRecords: [],
      usedKnownFallback: false,
      sources: [
        { kind: 'dns', name: '223.5.5.5', ok: true, ips: [A, B], ms: 5, error: null },
        { kind: 'doh', name: 'dns.google', ok: false, ips: [], ms: 2000, error: 'TIMEOUT' },
      ],
      candidateSources,
      candidates,
      results,
      best,
      summary: 'stub probe',
    }
  }
  const probeIpFn = async ({ ip }) => {
    state.liveCalls.push(ip)
    return { ip, ...state.live }
  }
  const logs = []
  const cfg = {
    preferredIp: '',
    refreshMinutes: 0,
    probeTimeoutMs: 5000,
    dryRun: false,
    restoreOnDisable: false,
    dnsServers: ['223.5.5.5'],
    dohEndpoints: ['https://dns.google/resolve'],
    dnsTimeoutMs: 2500,
    ...(overrides.cfg || {}),
  }
  const service = createNetfixService({
    cfg,
    platform,
    env,
    probeFn,
    probeIpFn,
    ...(overrides.writeHosts ? { writeHosts: overrides.writeHosts } : {}),
    logger: { info: (m) => logs.push('INFO ' + m), warn: (m) => logs.push('WARN ' + m) },
  })
  return { tmp, hostsPath, original, env, platform, state, service, logs, customFile: customCandidatesFilePath(env), selectionFile: selectionFilePath(env) }
}

test('refresh passes manual candidates and DNS options to probing; status exposes sources and manual flags', async () => {
  const t = setup()
  fs.mkdirSync(path.dirname(t.customFile), { recursive: true })
  addCustomCandidate(C, t.customFile)
  await t.service.refresh('test')
  const call = t.state.probeCalls[0]
  assert.deepEqual(call.manualIps, [C])
  assert.deepEqual(call.dnsServers, ['223.5.5.5'])
  assert.deepEqual(call.dohEndpoints, ['https://dns.google/resolve'])
  assert.equal(call.dnsTimeoutMs, 2500)

  const st = t.service.status()
  assert.deepEqual(st.manualIps, [C])
  assert.equal(st.maxCustomCandidates, MAX_CUSTOM_CANDIDATES)
  assert.equal(st.customCandidatesFile, t.customFile)
  assert.equal(st.lastProbe.sources.length, 2)
  assert.equal(st.lastProbe.sources.some((s) => s.name === 'dns.google' && s.ok === false && s.error === 'TIMEOUT'), true)
  const manual = st.lastProbe.candidates.find((c) => c.ip === C)
  assert.equal(manual.manual, true)
  assert.equal(manual.removable, true)
  assert.equal(manual.sources.includes('manual'), true)
  const dnsA = st.lastProbe.candidates.find((c) => c.ip === A)
  assert.equal(dnsA.manual, false)
  assert.equal(dnsA.sources.includes('dns:223.5.5.5'), true)
})

test('addCandidate live-tests a public IPv4, persists it, refreshes candidates and reports latency', async () => {
  const t = setup()
  const res = await t.service.addCandidate(C)
  assert.equal(res.ok, true)
  assert.deepEqual(res.probe, { ip: C, ok: true, status: 401, ms: 42 })
  assert.deepEqual(readCustomCandidates(t.customFile).items.map((i) => i.ip), [C])
  assert.deepEqual(t.state.liveCalls, [C])
  assert.equal(t.state.probeCalls.length, 1)
  assert.equal(t.state.probeCalls[0].manualIps.includes(C), true)
  const st = t.service.status()
  assert.deepEqual(st.manualIps, [C])
  const row = st.lastProbe.candidates.find((c) => c.ip === C)
  assert.equal(row.ok, true)
  assert.equal(row.manual, true)
  assert.equal(row.sources.includes('manual'), true)
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(B + ' ' + HOST))
})

test('addCandidate rejects invalid and non-public addresses before any network probe', async () => {
  const t = setup()
  for (const [ip, code] of [['not-an-ip', 'INVALID_IP'], ['', 'INVALID_IP'], [123, 'INVALID_IP'], ['192.168.1.6', 'NON_PUBLIC_IP'], ['127.0.0.1', 'NON_PUBLIC_IP'], ['100.64.1.1', 'NON_PUBLIC_IP'], ['203.0.113.9', 'NON_PUBLIC_IP']]) {
    const res = await t.service.addCandidate(ip)
    assert.equal(res.ok, false, String(ip))
    assert.equal(res.code, code, String(ip))
    assert.equal(res.httpStatus, 400, String(ip))
  }
  assert.equal(t.state.liveCalls.length, 0)
  assert.equal(fs.existsSync(t.customFile), false)
})

test('addCandidate rejects an unreachable IP as UNHEALTHY without saving it', async () => {
  const t = setup()
  t.state.live = { ok: false, error: 'TIMEOUT', ms: 5000, ip: C }
  const res = await t.service.addCandidate(C)
  assert.equal(res.ok, false)
  assert.equal(res.code, 'UNHEALTHY')
  assert.equal(res.httpStatus, 409)
  assert.equal(res.probe.error, 'TIMEOUT')
  assert.equal(fs.existsSync(t.customFile), false)
  const st = t.service.status()
  assert.deepEqual(st.manualIps, [])
})

test('addCandidate rejects duplicates in custom list or current DNS candidates and enforces the custom cap', async () => {
  const t = setup()
  assert.equal((await t.service.addCandidate(C)).ok, true)
  const liveBefore = t.state.liveCalls.length
  const dup = await t.service.addCandidate(C)
  assert.equal(dup.ok, false)
  assert.equal(dup.code, 'ALREADY_EXISTS')
  assert.equal(dup.httpStatus, 409)
  assert.equal(t.state.liveCalls.length, liveBefore, 'duplicate must not be probed again')

  const dnsDup = await t.service.addCandidate(A)
  assert.equal(dnsDup.ok, false)
  assert.equal(dnsDup.code, 'ALREADY_EXISTS')
  assert.equal(dnsDup.httpStatus, 409)
  assert.equal(t.state.liveCalls.length, liveBefore)

  fs.rmSync(t.customFile, { force: true })
  fs.mkdirSync(path.dirname(t.customFile), { recursive: true })
  for (let i = 1; i <= MAX_CUSTOM_CANDIDATES; i++) addCustomCandidate('8.8.8.' + i, t.customFile)
  const tooMany = await t.service.addCandidate('8.8.8.200')
  assert.equal(tooMany.ok, false)
  assert.equal(tooMany.code, 'TOO_MANY')
  assert.equal(tooMany.httpStatus, 409)
})

test('removeCandidate deletes a custom IP, clears a matching preference, and re-pins the best remaining node', async () => {
  const t = setup()
  assert.equal((await t.service.addCandidate(C)).ok, true)
  const selected = await t.service.select(C)
  assert.equal(selected.ok, true)
  assert.equal(readSelection(t.selectionFile).selectedIp, C)
  let st = t.service.status()
  assert.equal(st.selectedIp, C)
  assert.equal(st.effectiveIp, C)
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(C + ' ' + HOST))

  const removed = await t.service.removeCandidate(C)
  assert.equal(removed.ok, true)
  assert.equal(removed.clearedSelection, true)
  assert.equal(readSelection(t.selectionFile).selectedIp, null)
  assert.deepEqual(readCustomCandidates(t.customFile).items, [])
  st = t.service.status()
  assert.deepEqual(st.manualIps, [])
  assert.equal(st.selectedIp, null)
  assert.equal(st.effectiveIp, B)
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(B + ' ' + HOST))
  assert.equal(st.lastProbe.candidates.some((c) => c.ip === C), false)

  const again = await t.service.removeCandidate(C)
  assert.equal(again.ok, false)
  assert.equal(again.code, 'NOT_FOUND')
  assert.equal(again.httpStatus, 404)
  const bad = await t.service.removeCandidate('bogus')
  assert.equal(bad.ok, false)
  assert.equal(bad.code, 'INVALID_IP')
  assert.equal(bad.httpStatus, 400)
})

test('removeCandidate keeps the preference when another node was preferred', async () => {
  const t = setup()
  await t.service.addCandidate(C)
  await t.service.select(A)
  const removed = await t.service.removeCandidate(C)
  assert.equal(removed.ok, true)
  assert.equal(removed.clearedSelection, false)
  assert.equal(readSelection(t.selectionFile).selectedIp, A)
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(A + ' ' + HOST))
})

test('addCandidate still persists the custom candidate when hosts write fails with EACCES', async () => {
  const t = setup({ writeHosts: () => { throw Object.assign(new Error('permission denied'), { code: 'EACCES' }) } })
  const res = await t.service.addCandidate(C)
  assert.equal(res.ok, true)
  assert.deepEqual(readCustomCandidates(t.customFile).items.map((i) => i.ip), [C])
  const st = t.service.status()
  assert.equal(st.lastWrite.ok, false)
  assert.equal(st.lastWrite.code, 'EACCES')
  assert.equal(st.lastProbe.candidates.find((c) => c.ip === C).manual, true)
  assert.equal(fs.readFileSync(t.hostsPath, 'utf8'), t.original)
})

test('a corrupt custom candidates file is ignored with a warning and normal candidates still work', async () => {
  const t = setup()
  fs.mkdirSync(path.dirname(t.customFile), { recursive: true })
  fs.writeFileSync(t.customFile, 'garbage', 'utf8')
  await t.service.refresh('test')
  const st = t.service.status()
  assert.match(st.customCandidatesWarning, /cannot read custom candidates file/)
  assert.deepEqual(st.manualIps, [])
  assert.equal(t.logs.some((l) => l.includes('custom candidates ignored')), true)
  assert.equal(st.lastProbe.candidates.some((c) => c.ip === A), true)
})
