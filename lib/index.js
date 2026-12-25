/**
 * dsh-opendesign-netfix — a DeepSeek Harness (DSH) Host plugin for Windows and Linux.
 *
 * Probes the Cloudflare edge addresses behind amr-link.open-design.ai, keeps
 * the domain pinned to the best healthy one through a managed hosts block, and
 * serves a settings page API so the user can inspect nodes and choose one.
 * The probe/pin/selection logic lives in ./service.js.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isValidIPv4, probeGateway } from './probe.js'
import { createNetfixService } from './service.js'
import { registerRoutes } from './routes.js'

export { HOST, PORT, PROBE_PATH, formatProbeSummary, probeGateway } from './probe.js'
export { backupFilePath, selectionFilePath, readHostsFile, ensureHostsBackup } from './paths.js'

export const name = 'opendesign-netfix'

const DEFAULTS = Object.freeze({
  preferredIp: '',
  refreshMinutes: 30,
  probeTimeoutMs: 5000,
  dryRun: false,
  restoreOnDisable: true,
})

function configError(message) {
  return new TypeError('[opendesign-netfix] ' + message)
}

/**
 * Resolve the platform-specific hosts location. Returns null for platforms
 * this plugin does not support (only win32 and linux are supported).
 */
export function resolvePlatform(platform = process.platform, env = process.env) {
  if (platform === 'win32') {
    const root = env.SystemRoot || env.windir || 'C:\\Windows'
    return Object.freeze({
      kind: 'windows',
      label: 'Windows',
      hostsPath: path.win32.join(root, 'System32', 'drivers', 'etc', 'hosts'),
    })
  }
  if (platform === 'linux') {
    return Object.freeze({ kind: 'linux', label: 'Linux', hostsPath: '/etc/hosts' })
  }
  return null
}

/** Absolute path of the CLI helper shipped beside this module. */
export function cliPath() {
  return fileURLToPath(new URL('./cli.js', import.meta.url))
}

/** Validate and default the row config. Exported for unit tests. */
export function normalizeConfig(input) {
  const source = input === undefined || input === null ? {} : input
  if (typeof source !== 'object' || Array.isArray(source)) throw configError('config must be an object')
  const cfg = { ...DEFAULTS }

  if (source.preferredIp !== undefined && source.preferredIp !== null) {
    if (typeof source.preferredIp !== 'string') throw configError('preferredIp must be a string')
    const ip = source.preferredIp.trim()
    if (ip && !isValidIPv4(ip)) throw configError('preferredIp "' + source.preferredIp + '" is not a valid IPv4 address')
    cfg.preferredIp = ip
  }
  if (source.refreshMinutes !== undefined) {
    if (typeof source.refreshMinutes !== 'number' || !Number.isFinite(source.refreshMinutes) || source.refreshMinutes < 0) {
      throw configError('refreshMinutes must be a finite number >= 0')
    }
    cfg.refreshMinutes = source.refreshMinutes
  }
  if (source.probeTimeoutMs !== undefined) {
    if (typeof source.probeTimeoutMs !== 'number' || !Number.isFinite(source.probeTimeoutMs) || source.probeTimeoutMs < 1000 || source.probeTimeoutMs > 30000) {
      throw configError('probeTimeoutMs must be a number between 1000 and 30000')
    }
    cfg.probeTimeoutMs = source.probeTimeoutMs
  }
  if (source.dryRun !== undefined) {
    if (typeof source.dryRun !== 'boolean') throw configError('dryRun must be a boolean')
    cfg.dryRun = source.dryRun
  }
  if (source.restoreOnDisable !== undefined) {
    if (typeof source.restoreOnDisable !== 'boolean') throw configError('restoreOnDisable must be a boolean')
    cfg.restoreOnDisable = source.restoreOnDisable
  }
  return cfg
}

export function apply(ctx, config = {}, overrides = {}) {
  const cfg = normalizeConfig(config)
  const logger = ctx && ctx.logger
  const info = (message) => { try { logger && logger.info && logger.info('[opendesign-netfix] ' + message) } catch {} }
  const warn = (message) => { try { logger && logger.warn && logger.warn('[opendesign-netfix] ' + message) } catch {} }

  const platform = Object.prototype.hasOwnProperty.call(overrides, 'platform') ? overrides.platform : resolvePlatform()
  if (!platform) {
    warn('this plugin supports Windows and Linux only; hosts mapping is disabled on ' + process.platform)
    ctx.effect(() => () => {})
    return
  }
  const service = createNetfixService({
    cfg,
    platform,
    env: overrides.env || process.env,
    probeFn: typeof overrides.probeGateway === 'function' ? overrides.probeGateway : probeGateway,
    ...(typeof overrides.probeIpFn === 'function' ? { probeIpFn: overrides.probeIpFn } : {}),
    ...(typeof overrides.writeHosts === 'function' ? { writeHosts: overrides.writeHosts } : {}),
    logger: { info, warn },
  })
  registerRoutes(ctx, service, { warn })
  ctx.effect(() => {
    service.start()
    return () => service.dispose()
  })
}
