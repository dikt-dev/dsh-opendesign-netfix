import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolvePlatform, backupFilePath, apply } from '../lib/index.js'

const CLI = fileURLToPath(new URL('../lib/cli.js', import.meta.url))
const HOST = 'amr-link.open-design.ai'

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'netfix-platform-'))
}

function runCli(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 20000,
  })
}

test('resolvePlatform maps win32 to the Windows hosts path', () => {
  const p = resolvePlatform('win32', { SystemRoot: 'D:\\WinRoot' })
  assert.equal(p.kind, 'windows')
  assert.equal(p.label, 'Windows')
  assert.equal(p.hostsPath, 'D:\\WinRoot\\System32\\drivers\\etc\\hosts')
  assert.equal(resolvePlatform('win32', { windir: 'E:\\WIN' }).hostsPath, 'E:\\WIN\\System32\\drivers\\etc\\hosts')
  assert.equal(resolvePlatform('win32', {}).hostsPath, 'C:\\Windows\\System32\\drivers\\etc\\hosts')
})

test('resolvePlatform maps linux to /etc/hosts', () => {
  const p = resolvePlatform('linux', {})
  assert.equal(p.kind, 'linux')
  assert.equal(p.label, 'Linux')
  assert.equal(p.hostsPath, '/etc/hosts')
})

test('resolvePlatform returns null for unsupported platforms', () => {
  for (const platform of ['darwin', 'freebsd', 'aix', 'sunos']) {
    assert.equal(resolvePlatform(platform, {}), null, platform)
  }
})

test('backupFilePath stays under DSH_HOME (or ~/.dsh) and is platform-neutral', () => {
  assert.equal(backupFilePath({ DSH_HOME: path.join('C:', 'dsh') }), path.join('C:', 'dsh', 'opendesign-netfix', 'hosts-original.backup'))
  assert.equal(backupFilePath({ DSH_HOME: '/home/u/.dsh' }), path.join('/home/u/.dsh', 'opendesign-netfix', 'hosts-original.backup'))
})

test('CLI apply/status/remove round-trips a Linux-style hosts file with LF and a comment', () => {
  const tmp = tmpdir()
  const hosts = path.join(tmp, 'hosts')
  const original = '# /etc/hosts test\n127.0.0.1\tlocalhost\n::1\tlocalhost ip6-localhost\n'
  fs.writeFileSync(hosts, original, 'utf8')
  const env = { DSH_HOME: path.join(tmp, 'dshhome') }

  const applied = runCli(['apply', '--hosts-file', hosts, '--ip', '104.21.45.58'], env)
  assert.equal(applied.status, 0, applied.stderr)
  const pinned = fs.readFileSync(hosts, 'utf8')
  assert.equal(pinned.includes('\r'), false, 'LF preserved')
  assert.equal(pinned.startsWith(original), true, 'original lines preserved verbatim')
  assert.equal(pinned.split('# >>> dsh-opendesign-netfix >>>').length - 1, 1)
  assert.equal(pinned.includes('104.21.45.58 ' + HOST), true)
  const backup = path.join(tmp, 'dshhome', 'opendesign-netfix', 'hosts-original.backup')
  assert.equal(fs.readFileSync(backup, 'utf8'), original)

  const status = runCli(['status', '--hosts-file', hosts], env)
  assert.equal(status.status, 0, status.stderr)
  assert.match(status.stdout, /managed pin: 104\.21\.45\.58 amr-link\.open-design\.ai/)

  const removed = runCli(['remove', '--hosts-file', hosts], env)
  assert.equal(removed.status, 0, removed.stderr)
  assert.equal(fs.readFileSync(hosts, 'utf8'), original)

  const again = runCli(['remove', '--hosts-file', hosts], env)
  assert.equal(again.status, 0, again.stderr)
  assert.match(again.stdout, /no managed block/)
  assert.equal(fs.readFileSync(hosts, 'utf8'), original)
})

test('CLI apply replaces an unmanaged same-host line but keeps other entries, and backs up the original', () => {
  const tmp = tmpdir()
  const hosts = path.join(tmp, 'hosts')
  const original = '# linux\n10.0.0.5 other.example\n172.67.210.105 ' + HOST + '\n'
  fs.writeFileSync(hosts, original, 'utf8')
  const env = { DSH_HOME: path.join(tmp, 'dshhome') }
  const applied = runCli(['apply', '--hosts-file', hosts, '--ip', '104.21.45.58'], env)
  assert.equal(applied.status, 0, applied.stderr)
  const next = fs.readFileSync(hosts, 'utf8')
  assert.equal(next.includes('172.67.210.105 ' + HOST), false)
  assert.equal(next.includes('10.0.0.5 other.example'), true)
  assert.equal(next.includes('# linux'), true)
  assert.match(applied.stdout, /replacing unmanaged hosts line/)
  assert.equal(fs.readFileSync(path.join(tmp, 'dshhome', 'opendesign-netfix', 'hosts-original.backup'), 'utf8'), original)
})

test('CLI apply is idempotent and --dry-run never touches hosts', () => {
  const tmp = tmpdir()
  const hosts = path.join(tmp, 'hosts')
  const original = '127.0.0.1 localhost\n'
  fs.writeFileSync(hosts, original, 'utf8')
  const env = { DSH_HOME: path.join(tmp, 'dshhome') }
  const dry = runCli(['apply', '--hosts-file', hosts, '--ip', '104.21.45.58', '--dry-run'], env)
  assert.equal(dry.status, 0, dry.stderr)
  assert.match(dry.stdout, /dry run: would pin/)
  assert.equal(fs.readFileSync(hosts, 'utf8'), original)
  assert.equal(fs.existsSync(path.join(tmp, 'dshhome')), false)

  assert.equal(runCli(['apply', '--hosts-file', hosts, '--ip', '104.21.45.58'], env).status, 0)
  const first = fs.readFileSync(hosts, 'utf8')
  const second = runCli(['apply', '--hosts-file', hosts, '--ip', '104.21.45.58'], env)
  assert.equal(second.status, 0, second.stderr)
  assert.match(second.stdout, /already pinned/)
  assert.equal(fs.readFileSync(hosts, 'utf8'), first)
})

test('CLI rejects invalid arguments and reports unknown commands', () => {
  const cases = [
    [['apply', '--ip', 'not-an-ip'], /--ip must be a valid IPv4/],
    [['apply', '--timeout', '500'], /--timeout must be a number between 1000 and 30000/],
    [['apply', '--preferred', '999.1.1.1'], /--preferred must be a valid IPv4/],
    [['bogus'], /unknown command/],
    [['apply', '--ip', '203.0.113.9', '--hosts-file'], /missing value for --hosts-file/],
    [['apply', '--nope'], /unknown option/],
    [['probe', '--ip', '203.0.113.9'], /--ip is only valid with apply/],
  ]
  for (const [args, pattern] of cases) {
    const r = runCli(args)
    assert.notEqual(r.status, 0, args.join(' '))
    assert.match(r.stderr, pattern, args.join(' '))
  }
  const help = runCli(['--help'])
  assert.equal(help.status, 0)
  assert.match(help.stdout, /Usage: node cli.js/)
})

test('CLI status and remove are harmless on missing or clean files', () => {
  const tmp = tmpdir()
  const missing = path.join(tmp, 'no-such-hosts')
  const status = runCli(['status', '--hosts-file', missing])
  assert.equal(status.status, 0, status.stderr)
  assert.match(status.stdout, /managed pin: none/)
  const remove = runCli(['remove', '--hosts-file', missing])
  assert.equal(remove.status, 0, remove.stderr)
  assert.match(remove.stdout, /hosts file not found/)
  assert.equal(fs.existsSync(missing), false)
})

test('plugin lifecycle on a simulated Linux platform pins via LF file and removes block on dispose', async () => {
  const tmp = tmpdir()
  const hosts = path.join(tmp, 'hosts')
  const original = '# simulated /etc/hosts\n127.0.0.1 localhost\n'
  fs.writeFileSync(hosts, original, 'utf8')
  const logs = []
  let cleanup = null
  const ctx = {
    logger: { info: (m) => logs.push('INFO ' + m), warn: (m) => logs.push('WARN ' + m) },
    effect(fn) { cleanup = fn() },
    inject() {},
  }
  const fakeLinux = { kind: 'linux', label: 'Linux', hostsPath: hosts }
  const stubProbe = async () => ({
    host: HOST,
    dnsError: null,
    candidates: ['104.21.45.58', '172.67.210.105'],
    results: [
      { ip: '104.21.45.58', ok: true, ms: 420, status: 401 },
      { ip: '172.67.210.105', ok: false, ms: 5000, error: 'TIMEOUT' },
    ],
    best: { ip: '104.21.45.58', ok: true, ms: 420, status: 401 },
    summary: '104.21.45.58=ok 420ms (HTTP 401), 172.67.210.105=unreachable TIMEOUT',
  })
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = path.join(tmp, 'dshhome')
  try {
    apply(ctx, { refreshMinutes: 0, probeTimeoutMs: 5000 }, { platform: fakeLinux, probeGateway: stubProbe })
    for (let i = 0; i < 100 && !logs.some((l) => l.includes('pinned ' + HOST)); i++) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    assert.equal(logs.some((l) => l.includes('pinned ' + HOST + ' -> 104.21.45.58 in ' + hosts)), true, logs.join('\n'))
    const pinned = fs.readFileSync(hosts, 'utf8')
    assert.equal(pinned.startsWith(original), true)
    assert.equal(pinned.includes('# >>> dsh-opendesign-netfix >>>\n104.21.45.58 ' + HOST + '\n# <<< dsh-opendesign-netfix <<<'), true)
    assert.equal(fs.existsSync(path.join(tmp, 'dshhome', 'opendesign-netfix', 'hosts-original.backup')), true)
    cleanup()
    assert.equal(fs.readFileSync(hosts, 'utf8'), original)
    assert.equal(logs.some((l) => l.startsWith('WARN')), false, logs.join('\n'))
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
  }
})

test('plugin skips unsupported platforms without touching any file', () => {
  const logs = []
  let cleanup = null
  const ctx = {
    logger: { info: (m) => logs.push('INFO ' + m), warn: (m) => logs.push('WARN ' + m) },
    effect(fn) { cleanup = fn() },
  }
  apply(ctx, {}, { platform: null })
  assert.equal(typeof cleanup, 'function')
  cleanup()
  assert.equal(logs.some((l) => l.includes('supports Windows and Linux only')), true, logs.join('\n'))
})
