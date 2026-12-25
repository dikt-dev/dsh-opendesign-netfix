import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { writeSelection } from '../lib/selection.js'

const CLI = fileURLToPath(new URL('../lib/cli.js', import.meta.url))

function runCli(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 20000 })
}

test('CLI help documents --selection-file', () => {
  const res = runCli(['--help'])
  assert.equal(res.status, 0)
  assert.match(res.stdout, /--selection-file/)
})

test('CLI status prints the saved selection from --selection-file and warns on a corrupt file', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'netfix-cli-selection-'))
  const hosts = path.join(tmp, 'hosts')
  const selectionFile = path.join(tmp, 'state', 'selection.json')
  fs.writeFileSync(hosts, '127.0.0.1 localhost\n', 'utf8')
  writeSelection('104.21.45.58', selectionFile)

  const ok = runCli(['status', '--hosts-file', hosts, '--selection-file', selectionFile])
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /managed pin: none/)
  assert.match(ok.stdout, /saved selection: 104\.21\.45\.58/)
  assert.equal(ok.stdout.includes(selectionFile), true)

  writeSelection(null, selectionFile)
  const cleared = runCli(['status', '--hosts-file', hosts, '--selection-file', selectionFile])
  assert.equal(cleared.status, 0)
  assert.match(cleared.stdout, /saved selection: none/)

  fs.writeFileSync(selectionFile, '{ broken', 'utf8')
  const bad = runCli(['status', '--hosts-file', hosts, '--selection-file', selectionFile])
  assert.equal(bad.status, 0)
  assert.match(bad.stdout, /saved selection: none/)
  assert.match(bad.stderr, /warning: cannot read selection file/)
})
