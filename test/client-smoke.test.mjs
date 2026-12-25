import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function loadClientPlugin() {
  const source = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  let definition = null
  const sandbox = {
    console,
    window: { __ModuleLoader__: { load(def) { definition = def } } },
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(definition, 'client calls window.__ModuleLoader__.load')
  assert.equal(definition.id, 'dsh-opendesign-netfix')
  const ReactStub = {
    createElement: (...args) => args,
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
    useRef: (initial) => ({ current: initial }),
    useCallback: (fn) => fn,
  }
  return definition.factory((id) => {
    assert.equal(id, 'react', 'only React is required from the module table')
    return ReactStub
  })
}

test('client plugin registers an OpenDesign settings section and locale dictionary', () => {
  const plugin = loadClientPlugin()
  assert.deepEqual(Array.from(plugin.inject), ['slots'])
  assert.equal(typeof plugin.apply, 'function')

  const registrations = []
  const effects = []
  let localeRegistered = null
  const ctx = {
    inject(names, cb) {
      // Locale service optionally absent or present; here simulate present with register().
      assert.deepEqual(Array.from(names), ['locale'])
      cb({ locale: { register: (ns, dicts) => { localeRegistered = { ns, dicts }; return () => {} } } })
    },
    effect(fn, label) {
      effects.push(label)
      const disposer = fn()
      return typeof disposer === 'function' ? disposer : () => {}
    },
    slots: {
      inject(name, cb) {
        assert.equal(name, 'settings.section')
        return cb()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  plugin.apply(ctx)
  assert.equal(registrations.length, 1)
  const { options, component } = registrations[0]
  assert.equal(options.name, 'settings.section')
  assert.equal(options.id, 'opendesign-netfix')
  assert.equal(typeof options.order, 'number')
  assert.equal(typeof options.label, 'function')
  assert.equal(typeof options.label(), 'string')
  assert.ok(options.label().length > 0)
  assert.equal(typeof component, 'function')
  assert.equal(localeRegistered.ns, 'opendesign-netfix')
  assert.equal(typeof localeRegistered.dicts.zh.title, 'string')
  assert.equal(typeof localeRegistered.dicts.en.title, 'string')
  assert.equal(effects.length, 2)
})

test('client plugin still registers the settings section when the optional locale service is missing or broken', () => {
  const plugin = loadClientPlugin()
  const registrations = []
  const ctx = {
    inject(names, cb) { cb({}) },
    effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
    slots: {
      inject(name, cb) { return cb() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  }
  // one broken registration attempt must not prevent the slot registration
  const ctxBroken = {
    ...ctx,
    inject(names, cb) { cb({ locale: { register() { throw new Error('already registered') } } }) },
  }
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => warnings.push(args.join(' '))
  try { plugin.apply(ctxBroken) } finally { console.warn = originalWarn }
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].options.id, 'opendesign-netfix')
  assert.equal(warnings.some((w) => w.includes('locale dictionary could not be registered')), true)

  registrations.length = 0
  plugin.apply(ctx)
  assert.equal(registrations.length, 1)
})
