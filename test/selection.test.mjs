import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readSelection, writeSelection, clearSelection, selectionFilePath } from '../lib/selection.js'
import { netfixDir, backupFilePath } from '../lib/paths.js'

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'netfix-selection-'))
}

test('selectionFilePath and backupFilePath live under $DSH_HOME/opendesign-netfix', () => {
  const env = { DSH_HOME: '/home/u/.dsh' }
  assert.equal(netfixDir(env), path.join('/home/u/.dsh', 'opendesign-netfix'))
  assert.equal(selectionFilePath(env), path.join('/home/u/.dsh', 'opendesign-netfix', 'selection.json'))
  assert.equal(backupFilePath(env), path.join('/home/u/.dsh', 'opendesign-netfix', 'hosts-original.backup'))
})

test('reading a missing selection file means no user choice and no warning', () => {
  const file = path.join(tmpdir(), 'missing', 'selection.json')
  assert.deepEqual(readSelection(file), { selectedIp: null, updatedAt: null, warning: null })
})

test('writeSelection persists the IP and timestamp atomically, leaving no temp file behind', () => {
  const dir = tmpdir()
  const file = path.join(dir, 'nested', 'selection.json')
  const now = 1798170000000
  const saved = writeSelection('104.21.45.58', file, now)
  assert.equal(saved.selectedIp, '104.21.45.58')
  assert.equal(saved.updatedAt, new Date(now).toISOString())
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(raw, { selectedIp: '104.21.45.58', updatedAt: new Date(now).toISOString() })
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['selection.json'])
  assert.deepEqual(readSelection(file), { selectedIp: '104.21.45.58', updatedAt: new Date(now).toISOString(), warning: null })
})

test('clearSelection writes a null choice and readSelection reports no selection', () => {
  const file = path.join(tmpdir(), 'selection.json')
  writeSelection('172.67.210.105', file)
  const cleared = clearSelection(file, 1234)
  assert.deepEqual(cleared, { selectedIp: null, updatedAt: new Date(1234).toISOString() })
  assert.deepEqual(readSelection(file), { selectedIp: null, updatedAt: new Date(1234).toISOString(), warning: null })
})

test('writeSelection rejects an invalid IP or non-string value', () => {
  const file = path.join(tmpdir(), 'selection.json')
  for (const bad of ['not-an-ip', '999.1.1.1', '', 123, undefined]) {
    assert.throws(() => writeSelection(bad, file), TypeError, String(bad))
  }
  assert.equal(fs.existsSync(file), false)
})

test('corrupt or invalid selection files are ignored with a warning', () => {
  const dir = tmpdir()
  const corrupt = path.join(dir, 'corrupt.json')
  fs.writeFileSync(corrupt, '{ not json', 'utf8')
  const r1 = readSelection(corrupt)
  assert.equal(r1.selectedIp, null)
  assert.match(r1.warning, /cannot read selection file/)

  const invalid = path.join(dir, 'invalid.json')
  fs.writeFileSync(invalid, JSON.stringify({ selectedIp: '999.999.1.1' }), 'utf8')
  const r2 = readSelection(invalid)
  assert.equal(r2.selectedIp, null)
  assert.match(r2.warning, /invalid IPv4/)

  const arrayFile = path.join(dir, 'array.json')
  fs.writeFileSync(arrayFile, '["104.21.45.58"]', 'utf8')
  const r3 = readSelection(arrayFile)
  assert.equal(r3.selectedIp, null)
  assert.match(r3.warning, /not a JSON object/)
})
