import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readCustomCandidates, writeCustomCandidates, addCustomCandidate, removeCustomCandidate, MAX_CUSTOM_CANDIDATES } from '../lib/custom-candidates.js'

function tmpfile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'netfix-custom-')), 'state', 'custom-candidates.json')
}

test('missing, corrupt or malformed custom candidate files are handled gracefully', () => {
  const file = tmpfile()
  assert.deepEqual(readCustomCandidates(file), { items: [], warning: null })
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, '{ bad', 'utf8')
  const corrupt = readCustomCandidates(file)
  assert.deepEqual(corrupt.items, [])
  assert.match(corrupt.warning, /cannot read custom candidates file/)
  fs.writeFileSync(file, JSON.stringify({ items: 'nope' }), 'utf8')
  assert.match(readCustomCandidates(file).warning, /not a JSON object with an items array/)
  fs.writeFileSync(file, JSON.stringify({ items: [{ ip: 'not-ip' }, { ip: '8.8.8.8', addedAt: 'x' }, { ip: '8.8.8.8' }, { ip: '192.168.1.1' }, '1.1.1.1'] }), 'utf8')
  const mixed = readCustomCandidates(file)
  assert.deepEqual(mixed.items.map((i) => i.ip), ['8.8.8.8', '192.168.1.1', '1.1.1.1'])
  assert.equal(mixed.warning, null)
})

test('addCustomCandidate persists public IPv4 entries and rejects invalid, non-public and duplicate entries', () => {
  const file = tmpfile()
  const first = addCustomCandidate('9.9.9.9', file, 123456)
  assert.deepEqual(first.item, { ip: '9.9.9.9', addedAt: new Date(123456).toISOString() })
  assert.deepEqual(readCustomCandidates(file).items, [first.item])
  assert.throws(() => addCustomCandidate('9.9.9.9', file), (e) => e.code === 'ALREADY_EXISTS')
  assert.throws(() => addCustomCandidate('10.0.0.1', file), (e) => e.code === 'NON_PUBLIC_IP')
  assert.throws(() => addCustomCandidate('127.0.0.1', file), (e) => e.code === 'NON_PUBLIC_IP')
  assert.throws(() => addCustomCandidate('not-an-ip', file), (e) => e.code === 'INVALID_IP')
  assert.throws(() => addCustomCandidate(123, file), (e) => e.code === 'INVALID_IP')
  assert.deepEqual(readCustomCandidates(file).items.map((i) => i.ip), ['9.9.9.9'])
})

test('custom candidates are capped at MAX_CUSTOM_CANDIDATES and can be removed', () => {
  const file = tmpfile()
  for (let i = 1; i <= MAX_CUSTOM_CANDIDATES; i++) addCustomCandidate('8.8.8.' + i, file)
  assert.equal(readCustomCandidates(file).items.length, MAX_CUSTOM_CANDIDATES)
  assert.throws(() => addCustomCandidate('8.8.8.200', file), (e) => e.code === 'TOO_MANY')
  const removed = removeCustomCandidate('8.8.8.3', file)
  assert.equal(removed.removed, '8.8.8.3')
  assert.equal(removed.items.length, MAX_CUSTOM_CANDIDATES - 1)
  assert.equal(readCustomCandidates(file).items.some((i) => i.ip === '8.8.8.3'), false)
  assert.throws(() => removeCustomCandidate('8.8.8.3', file), (e) => e.code === 'NOT_FOUND')
  assert.throws(() => removeCustomCandidate('bogus', file), (e) => e.code === 'INVALID_IP')
})

test('custom candidates writes are atomic and leave no temporary files', () => {
  const file = tmpfile()
  addCustomCandidate('9.9.9.9', file)
  addCustomCandidate('1.0.0.1', file)
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['custom-candidates.json'])
  writeCustomCandidates([{ ip: '8.8.8.8', addedAt: null }], file)
  assert.deepEqual(readCustomCandidates(file).items, [{ ip: '8.8.8.8', addedAt: null }])
})
