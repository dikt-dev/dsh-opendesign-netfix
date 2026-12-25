import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

test('manifest is a DSH bundle with a client plugin, compatible with DSH 0.3.0-rc.4 and later 0.3.x', () => {
  assert.equal(pkg.name, 'dsh-opendesign-netfix')
  assert.equal(pkg.version, '1.3.0')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(fs.existsSync(path.join(ROOT, pkg.dsh.bundle.patch)), true)
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings'))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-locale'))
})

test('manifest exports point at shipped runtime resources and include the client entry', () => {
  for (const [key, target] of Object.entries(pkg.exports)) {
    if (key.includes('*')) continue
    assert.equal(fs.existsSync(path.join(ROOT, target)), true, key + ' -> ' + target)
  }
  assert.equal(pkg.main, './lib/index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.ok(pkg.files.includes('client.js'))
  for (const file of ['lib/cli.js', 'lib/hosts.js', 'lib/probe.js', 'lib/service.js', 'lib/routes.js', 'lib/selection.js', 'lib/paths.js', 'lib/dns-discovery.js', 'lib/custom-candidates.js']) {
    assert.equal(fs.existsSync(path.join(ROOT, file)), true, file)
  }
})

test('client.js uses the DSH module-loader format and registers a settings section', () => {
  const source = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  assert.match(source, /window\.__ModuleLoader__\.load\(\{/)
  assert.match(source, /id:\s*'dsh-opendesign-netfix'/)
  assert.match(source, /ctx\.slots\.inject\('settings\.section'/)
  assert.match(source, /\/api\/opendesign-netfix\/status/)
  assert.match(source, /\/api\/opendesign-netfix\/candidates/)
  assert.match(source, /manualTitle:/)
  assert.match(source, /sourcesTitle:/)
  assert.equal(source.includes("require('@deepseek-ai/"), false, 'no Harness Client package imports')
})

test('locale metadata is valid JSON with title, description and an existing detail document', () => {
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', locale + '.json'), 'utf8')).meta
    assert.equal(typeof meta.title, 'string')
    assert.ok(meta.title.length > 0)
    assert.equal(typeof meta.description, 'string')
    assert.ok(meta.description.includes('DSH'))
    assert.equal(fs.existsSync(path.join(ROOT, meta.detail)), true, locale + ' detail doc')
  }
})
