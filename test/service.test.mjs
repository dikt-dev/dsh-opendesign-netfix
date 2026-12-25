import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createNetfixService, buildCliCommands, PLUGIN_DIR, CLI_PATH } from '../lib/service.js'
import { HOST, chooseBest } from '../lib/probe.js'
import { readSelection, selectionFilePath } from '../lib/selection.js'

const A = '104.21.45.58'
const B = '172.67.210.105'

function setup(overrides = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'netfix-service-'))
  const hostsPath = path.join(tmp, 'hosts')
  const original = '# test hosts\n127.0.0.1 localhost\n'
  fs.writeFileSync(hostsPath, original, 'utf8')
  const env = { DSH_HOME: path.join(tmp, 'dshhome') }
  const platform = { kind: 'linux', label: 'Linux', hostsPath }
  const state = {
    results: [
      { ip: A, ok: true, ms: 200, status: 401 },
      { ip: B, ok: true, ms: 100, status: 401 },
    ],
    live: { ip: A, ok: true, ms: 50, status: 401 },
  }
  const probeFn = async ({ preferredIp }) => {
    const results = state.results.map((r) => ({ ...r }))
    return { host: HOST, dnsError: null, candidates: results.map((r) => r.ip), results, best: chooseBest(results, preferredIp), summary: 'stub probe' }
  }
  const probeIpFn = async ({ ip }) => ({ ...state.live, ip })
  const logs = []
  const cfg = {
    preferredIp: overrides.preferredIp || '',
    refreshMinutes: 0,
    probeTimeoutMs: 5000,
    dryRun: false,
    restoreOnDisable: true,
  }
  const service = createNetfixService({
    cfg,
    platform,
    env,
    probeFn,
    probeIpFn,
    logger: { info: (m) => logs.push('INFO ' + m), warn: (m) => logs.push('WARN ' + m) },
    ...(overrides.writeHosts ? { writeHosts: overrides.writeHosts } : {}),
  })
  return { tmp, hostsPath, original, env, platform, state, service, logs, probeFn, probeIpFn }
}

test('buildCliCommands adds sudo and --selection-file on Linux and plain commands on Windows', () => {
  const sf = '/home/u/.dsh/opendesign-netfix/selection.json'
  const linux = buildCliCommands({ kind: 'linux' }, '/etc/hosts', sf)
  assert.match(linux.apply, /^sudo node '/)
  assert.match(linux.apply, /--selection-file '\/home\/u\/\.dsh\/opendesign-netfix\/selection\.json'$/)
  assert.match(linux.remove, /^sudo node '/)
  assert.match(linux.status, /^node '/)
  const win = buildCliCommands({ kind: 'windows' }, 'C:\\Windows\\hosts', sf)
  assert.match(win.apply, /^node ".+lib\\?\/?cli\.js" apply$/)
  assert.equal(win.apply.includes('sudo'), false)
})

test('auto mode pins the fastest healthy node', async () => {
  const t = setup()
  await t.service.refresh('test')
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(B + ' ' + HOST))
  const st = t.service.status()
  assert.equal(st.selectionSource, 'auto')
  assert.equal(st.selectedIp, null)
  assert.equal(st.effectiveIp, B)
  assert.equal(st.currentPin.ip, B)
  assert.equal(st.currentPin.matchesEffective, true)
  assert.equal(st.lastWrite.ok, true)
  assert.equal(st.lastProbe.candidates.length, 2)
  assert.equal(st.lastProbe.candidates.find((c) => c.ip === B).recommended, true)
  assert.equal(st.pluginDir, PLUGIN_DIR)
  assert.equal(st.cliPath, CLI_PATH)
})

test('selecting a healthy node saves it and keeps it preferred even when slower; clear restores auto', async () => {
  const t = setup()
  const res = await t.service.select(A)
  assert.equal(res.ok, true)
  assert.equal(res.applied, true)
  assert.equal(readSelection(selectionFilePath(t.env)).selectedIp, A)
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(A + ' ' + HOST))
  let st = t.service.status()
  assert.equal(st.selectedIp, A)
  assert.equal(st.selectionSource, 'user')
  assert.equal(st.effectiveIp, A)
  assert.equal(st.currentPin.ip, A)
  assert.equal(st.selectionFallback, false)

  const cleared = await t.service.select(null)
  assert.equal(cleared.ok, true)
  assert.equal(readSelection(selectionFilePath(t.env)).selectedIp, null)
  st = t.service.status()
  assert.equal(st.selectedIp, null)
  assert.equal(st.selectionSource, 'auto')
  assert.equal(st.effectiveIp, B)
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(B + ' ' + HOST))
})

test('unhealthy preferred node falls back to the fastest healthy one but the saved choice is kept and restored', async () => {
  const t = setup()
  await t.service.select(A)
  t.state.results[0] = { ip: A, ok: false, ms: 5000, error: 'TIMEOUT' }
  await t.service.refresh('test')
  let st = t.service.status()
  assert.equal(st.selectedIp, A)
  assert.equal(st.effectiveIp, B)
  assert.equal(st.selectionFallback, true)
  assert.equal(st.selectionSource, 'user')
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(B + ' ' + HOST))
  assert.equal(readSelection(selectionFilePath(t.env)).selectedIp, A)

  t.state.results[0] = { ip: A, ok: true, ms: 300, status: 401 }
  await t.service.refresh('test')
  st = t.service.status()
  assert.equal(st.effectiveIp, A)
  assert.equal(st.selectionFallback, false)
  assert.match(fs.readFileSync(t.hostsPath, 'utf8'), new RegExp(A + ' ' + HOST))
})

test('config preferredIp is used when there is no user selection', async () => {
  const t = setup({ preferredIp: A })
  await t.service.refresh('test')
  const st = t.service.status()
  assert.equal(st.selectionSource, 'config')
  assert.equal(st.selectedIp, null)
  assert.equal(st.preferredIp, A)
  assert.equal(st.effectiveIp, A)
})

test('select rejects an unhealthy node without saving anything', async () => {
  const t = setup()
  t.state.live = { ok: false, ms: 5000, error: 'TIMEOUT' }
  const before = fs.readFileSync(t.hostsPath, 'utf8')
  const res = await t.service.select(A)
  assert.equal(res.ok, false)
  assert.equal(res.code, 'UNHEALTHY')
  assert.equal(res.httpStatus, 409)
  assert.match(res.message, /当前不可用/)
  assert.equal(readSelection(selectionFilePath(t.env)).selectedIp, null)
  assert.equal(fs.readFileSync(t.hostsPath, 'utf8'), before)
  assert.equal(t.service.status().selectedIp, null)
})

test('when all candidates are unreachable the existing mapping is kept and no effective node is chosen', async () => {
  const t = setup()
  await t.service.refresh('test')
  const before = fs.readFileSync(t.hostsPath, 'utf8')
  t.state.results = [
    { ip: A, ok: false, ms: 5000, error: 'TIMEOUT' },
    { ip: B, ok: false, ms: 5000, error: 'ECONNRESET' },
  ]
  await t.service.refresh('test')
  const st = t.service.status()
  assert.equal(st.effectiveIp, null)
  assert.equal(st.lastProbe.candidates.every((c) => c.ok === false), true)
  assert.equal(fs.readFileSync(t.hostsPath, 'utf8'), before)
  assert.equal(t.logs.some((l) => l.includes('no healthy candidate')), true)
})

test('EACCES on hosts keeps probe results and selection, records lastWrite failure, and exposes pluginDir/cliPath/commands', async () => {
  const t = setup({ writeHosts: () => { throw Object.assign(new Error('permission denied'), { code: 'EACCES' }) } })
  await t.service.refresh('startup')
  let st = t.service.status()
  assert.equal(st.lastWrite.ok, false)
  assert.equal(st.lastWrite.code, 'EACCES')
  assert.equal(st.currentPin, null)
  assert.equal(st.lastProbe.candidates.length, 2)
  assert.equal(st.pluginDir, PLUGIN_DIR)
  assert.ok(st.commands.apply.includes(CLI_PATH))
  assert.ok(st.commands.apply.includes('--selection-file'))
  assert.ok(st.commands.apply.includes(st.selectionFile))
  assert.equal(t.logs.some((l) => l.includes('cannot write') && l.includes('sudo node')), true)

  t.state.live = { ip: A, ok: true, ms: 50, status: 401 }
  const res = await t.service.select(A)
  assert.equal(res.ok, true)
  assert.equal(res.applied, false)
  assert.match(res.message, /已保存/)
  st = t.service.status()
  assert.equal(st.selectedIp, A)
  assert.equal(st.effectiveIp, A)
  assert.equal(st.lastWrite.ok, false)
  assert.equal(readSelection(selectionFilePath(t.env)).selectedIp, A)
  assert.equal(fs.readFileSync(t.hostsPath, 'utf8'), t.original)
})

test('a corrupt selection file is ignored with a warning and auto mode keeps working', async () => {
  const t = setup()
  const file = selectionFilePath(t.env)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, 'garbage', 'utf8')
  await t.service.refresh('test')
  const st = t.service.status()
  assert.equal(st.selectedIp, null)
  assert.match(st.selectionWarning, /cannot read selection file/)
  assert.equal(st.effectiveIp, B)
  assert.equal(t.logs.some((l) => l.includes('selection file ignored')), true)
})

test('no candidates is reported without touching hosts', async () => {
  const t = setup()
  const stub = async () => ({ host: HOST, dnsError: 'ENOTFOUND', candidates: [], results: [], best: null, summary: '' })
  const service = createNetfixService({ cfg: { preferredIp: '', refreshMinutes: 0, probeTimeoutMs: 5000, dryRun: false, restoreOnDisable: true }, platform: t.platform, env: t.env, probeFn: stub, logger: { info: () => {}, warn: (m) => t.logs.push('WARN ' + m) } })
  await service.refresh('test')
  const st = service.status()
  assert.equal(st.lastProbe.candidates.length, 0)
  assert.equal(st.lastProbe.dnsError, 'ENOTFOUND')
  assert.equal(st.effectiveIp, null)
  assert.equal(fs.readFileSync(t.hostsPath, 'utf8'), t.original)
  assert.equal(t.logs.some((l) => l.includes('no IPv4 candidates')), true)
})
