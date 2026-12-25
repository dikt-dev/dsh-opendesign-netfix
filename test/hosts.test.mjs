import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BLOCK_BEGIN,
  BLOCK_END,
  parseMapping,
  upsertPin,
  removePin,
  findManagedPin,
} from '../lib/hosts.js'

const HOST = 'amr-link.open-design.ai'
const GOOD = '104.21.45.58'
const OTHER = '172.67.210.105'

test('parseMapping understands hosts entries and ignores comments', () => {
  assert.deepEqual(parseMapping('10.0.0.1 example.com alias'), { ip: '10.0.0.1', host: 'example.com' })
  assert.deepEqual(parseMapping('  104.21.45.58\tamr-link.open-design.ai  '), { ip: '104.21.45.58', host: HOST })
  assert.equal(parseMapping('# 10.0.0.1 example.com'), null)
  assert.equal(parseMapping('   '), null)
  assert.equal(parseMapping('single-token'), null)
})

test('upsertPin creates the managed block in an empty file', () => {
  const result = upsertPin('', GOOD, HOST)
  assert.equal(result.changed, true)
  assert.equal(result.replacedLines.length, 0)
  assert.equal(result.hadManagedBlock, false)
  assert.equal(result.content, [BLOCK_BEGIN, GOOD + ' ' + HOST, BLOCK_END, ''].join('\r\n'))
  assert.deepEqual(findManagedPin(result.content), { ip: GOOD, host: HOST })
})

test('upsertPin preserves UTF-8 BOM, CRLF and unrelated entries; repeated upsert is idempotent', () => {
  const original = '\ufeff# 2026-12-08\r\n10.36.10.32\tfilehub.matrix-mpt.com filehub matrixcloud\r\n'
  const first = upsertPin(original, GOOD, HOST)
  assert.equal(first.content.startsWith('\ufeff# 2026-12-08\r\n10.36.10.32\tfilehub.matrix-mpt.com filehub matrixcloud\r\n'), true)
  assert.equal(first.content.includes('\n') && !first.content.replace(/\r\n/g, '').includes('\n'), true, 'no bare LF')
  assert.equal(first.content.endsWith(BLOCK_END + '\r\n'), true)
  const second = upsertPin(first.content, GOOD, HOST)
  assert.equal(second.changed, false)
  assert.equal(second.content, first.content)
  assert.equal(second.replacedLines.length, 0)
  assert.equal(second.hadManagedBlock, true)
  assert.equal(second.content.split(BLOCK_BEGIN).length - 1, 1, 'exactly one managed block')
})

test('upsertPin keeps LF files free of BOM and CR', () => {
  const result = upsertPin('127.0.0.1 localhost\n', GOOD, HOST)
  assert.equal(result.content.startsWith('127.0.0.1 localhost\n'), true)
  assert.equal(result.content.includes('\ufeff'), false)
  assert.equal(result.content.includes('\r'), false)
  assert.equal(result.content, '127.0.0.1 localhost\n\n' + [BLOCK_BEGIN, GOOD + ' ' + HOST, BLOCK_END, ''].join('\n'))
})

test('upsertPin replaces an unmanaged mapping for the same host and leaves other entries alone', () => {
  const original = '# header\n1.2.3.4 ' + HOST + '\n10.0.0.1 other.example\n\n# 9.9.9.9 ' + HOST + '\n'
  const result = upsertPin(original, GOOD, HOST)
  assert.equal(result.changed, true)
  assert.deepEqual(result.replacedLines, ['1.2.3.4 ' + HOST])
  assert.equal(result.content.includes('1.2.3.4 ' + HOST), false)
  assert.equal(result.content.includes('10.0.0.1 other.example'), true)
  assert.equal(result.content.includes('# 9.9.9.9 ' + HOST), true, 'comments are untouched')
  assert.equal(result.content.includes('# header'), true)
})

test('upsertPin replaces unmanaged mappings with aliases too', () => {
  const original = '1.2.3.4 ' + HOST + ' alias.example\n'
  const result = upsertPin(original, GOOD, HOST)
  assert.deepEqual(result.replacedLines, ['1.2.3.4 ' + HOST + ' alias.example'])
  assert.equal(result.content.includes('1.2.3.4'), false)
})

test('upsertPin moves the single managed block when the IP changes', () => {
  const first = upsertPin('127.0.0.1 localhost\r\n', GOOD, HOST)
  const moved = upsertPin(first.content, OTHER, HOST)
  assert.equal(moved.changed, true)
  assert.equal(moved.replacedLines.length, 0)
  assert.equal(moved.content.split(BLOCK_BEGIN).length - 1, 1)
  assert.equal(moved.content.includes(GOOD + ' ' + HOST), false)
  assert.equal(moved.content.includes(OTHER + ' ' + HOST), true)
  assert.deepEqual(findManagedPin(moved.content), { ip: OTHER, host: HOST })
})

test('removePin removes only the managed block, preserving BOM/CRLF/other lines', () => {
  const original = '\ufeff# 2026-12-08\r\n10.36.10.32\tfilehub.matrix-mpt.com filehub matrixcloud\r\n'
  const added = upsertPin(original, GOOD, HOST)
  const removed = removePin(added.content)
  assert.equal(removed.changed, true)
  assert.equal(removed.content, original)
  assert.equal(removed.removedLines, 3)
  const again = removePin(removed.content)
  assert.equal(again.changed, false)
  assert.equal(again.content, original)
})

test('removePin leaves an empty file empty and handles duplicate blocks', () => {
  assert.equal(removePin('').content, '')
  const dup = BLOCK_BEGIN + '\n1.1.1.1 ' + HOST + '\n' + BLOCK_END + '\n# keep\n' + BLOCK_BEGIN + '\n2.2.2.2 ' + HOST + '\n' + BLOCK_END + '\n'
  const result = removePin(dup)
  assert.equal(result.content, '# keep\n')
  assert.equal(result.removedLines, 6)
})
