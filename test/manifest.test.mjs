import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

test('manifest is a DSH bundle compatible with DSH 0.3.0-rc.4 and later 0.3.x', () => {
  assert.equal(pkg.name, 'dsh-opendesign-netfix')
  assert.equal(pkg.version, '1.1.1')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(fs.existsSync(path.join(ROOT, pkg.dsh.bundle.patch)), true)
})

test('manifest exports point at shipped runtime resources', () => {
  for (const [key, target] of Object.entries(pkg.exports)) {
    if (key.includes('*')) continue
    assert.equal(fs.existsSync(path.join(ROOT, target)), true, key + ' -> ' + target)
  }
  assert.equal(pkg.main, './lib/index.js')
  assert.equal(fs.existsSync(path.join(ROOT, 'lib', 'cli.js')), true)
  assert.equal(fs.existsSync(path.join(ROOT, 'lib', 'hosts.js')), true)
  assert.equal(fs.existsSync(path.join(ROOT, 'lib', 'probe.js')), true)
})

test('locale metadata is valid JSON with title, description and an existing detail document', () => {
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', locale + '.json'), 'utf8')).meta
    assert.equal(typeof meta.title, 'string')
    assert.ok(meta.title.length > 0)
    assert.equal(typeof meta.description, 'string')
    assert.equal(fs.existsSync(path.join(ROOT, meta.detail)), true, locale + ' detail doc')
  }
})
