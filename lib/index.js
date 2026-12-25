/**
 * dsh-opendesign-netfix — a DeepSeek Harness (DSH) Host plugin for Windows and Linux.
 *
 * Probes the Cloudflare edge addresses behind amr-link.open-design.ai and keeps
 * the domain pinned to the healthiest one through a managed block in the system
 * hosts file. When the choice changes the block is rewritten (and the DNS cache
 * is flushed on Windows); disabling the plugin removes its block again.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { upsertPin, removePin } from './hosts.js'
import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_PROBE_PATH,
  isValidIPv4,
  resolveCandidates,
  probeIp,
  chooseBest,
} from './probe.js'

export const name = 'opendesign-netfix'

export const HOST = DEFAULT_HOST
export const PORT = DEFAULT_PORT
export const PROBE_PATH = DEFAULT_PROBE_PATH
const BACKUP_DIR_NAME = 'opendesign-netfix'
const BACKUP_FILE = 'hosts-original.backup'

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

/** Backup location for the original hosts file, kept inside the DSH home. */
export function backupFilePath(env = process.env) {
  const home = env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, BACKUP_DIR_NAME, BACKUP_FILE)
}

/** Read a hosts file; a missing file is reported as empty content. */
export function readHostsFile(hostsPath) {
  try {
    return { exists: true, content: fs.readFileSync(hostsPath, 'utf8') }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { exists: false, content: '' }
    throw error
  }
}

/** Copy the hosts file to the backup location once; never overwrites an existing backup. */
export function ensureHostsBackup(hostsPath, env = process.env) {
  const backup = backupFilePath(env)
  if (fs.existsSync(backup)) return { saved: false, backup }
  fs.mkdirSync(path.dirname(backup), { recursive: true })
  fs.copyFileSync(hostsPath, backup)
  return { saved: true, backup }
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

export function formatProbeSummary(results) {
  return (results || []).map((r) => r.ip + '=' + (r.ok ? 'ok ' + r.ms + 'ms (HTTP ' + r.status + ')' : 'unreachable ' + (r.error || ''))).join(', ')
}

/** Resolve candidates, probe each of them concurrently, and pick the best healthy one. */
export async function probeGateway({ preferredIp = '', timeoutMs = 5000 } = {}) {
  const resolved = await resolveCandidates(HOST, preferredIp)
  const results = await Promise.all(resolved.candidates.map((ip) => probeIp({
    host: HOST,
    ip,
    port: PORT,
    path: PROBE_PATH,
    timeoutMs,
  })))
  return {
    host: HOST,
    dnsError: resolved.dnsError,
    candidates: resolved.candidates,
    results,
    best: chooseBest(results, preferredIp),
    summary: formatProbeSummary(results),
  }
}

function flushDns(kind, warn) {
  if (kind !== 'windows') return
  try {
    execFileSync('ipconfig', ['/flushdns'], { timeout: 4000, stdio: 'ignore', windowsHide: true })
  } catch (error) {
    warn('ipconfig /flushdns failed: ' + ((error && (error.code || error.message)) || error))
  }
}

function permissionHint(platform, hostsPath, ip, action) {
  if (platform.kind === 'linux') {
    const cli = cliPath()
    const hints = [
      'Run DSH with root privileges (so it can write ' + hostsPath + '),',
      'or run the bundled helper as root: sudo node "' + cli + '" ' + (action === 'restore' ? 'remove' : 'apply'),
    ]
    if (action !== 'restore') {
      hints.push('or add this line to ' + hostsPath + ' manually: echo "' + ip + ' ' + HOST + '" | sudo tee -a ' + hostsPath)
    }
    return hints.join(' ')
  }
  return 'Run DSH as administrator, or add this line to the hosts file manually: ' + ip + ' ' + HOST
}

export function apply(ctx, config = {}, overrides = {}) {
  const cfg = normalizeConfig(config)
  const logger = ctx && ctx.logger
  const info = (message) => { try { logger && logger.info && logger.info('[opendesign-netfix] ' + message) } catch {} }
  const warn = (message) => { try { logger && logger.warn && logger.warn('[opendesign-netfix] ' + message) } catch {} }

  const platform = Object.prototype.hasOwnProperty.call(overrides, 'platform') ? overrides.platform : resolvePlatform()
  const probeFn = typeof overrides.probeGateway === 'function' ? overrides.probeGateway : probeGateway
  if (!platform) {
    warn('this plugin supports Windows and Linux only; hosts mapping is disabled on ' + process.platform)
    ctx.effect(() => () => {})
    return
  }
  const hostsPath = platform.hostsPath
  const flushNote = platform.kind === 'windows' ? ' and flushed DNS' : ''
  let cancelled = false
  let running = false
  let currentIp = null
  let timer = null

  const restoreHosts = (reason) => {
    try {
      const live = readHostsFile(hostsPath)
      if (!live.exists) return
      const result = removePin(live.content)
      if (!result.changed) {
        info(reason + ': no managed hosts block to remove')
        return
      }
      fs.writeFileSync(hostsPath, result.content, 'utf8')
      flushDns(platform.kind, warn)
      currentIp = null
      info(reason + ': removed the managed hosts block' + flushNote)
    } catch (error) {
      const code = error && error.code ? error.code : ''
      if (code === 'EACCES' || code === 'EPERM') {
        warn(reason + ': cannot write ' + hostsPath + ' (' + code + '). ' + permissionHint(platform, hostsPath, '<best healthy IP>', 'restore'))
      } else {
        warn(reason + ': failed to remove the managed hosts block: ' + ((error && (error.code || error.message)) || error))
      }
    }
  }

  async function refresh(reason) {
    if (cancelled || running) return
    running = true
    let suggestedIp = null
    try {
      const probe = await probeFn({ preferredIp: cfg.preferredIp, timeoutMs: cfg.probeTimeoutMs })
      if (cancelled) return
      if (probe.candidates.length === 0) {
        warn(reason + ': no IPv4 candidates for ' + HOST + (probe.dnsError ? ' (DNS: ' + probe.dnsError + ')' : ''))
        return
      }
      const summary = probe.summary
      const best = probe.best
      if (!best) {
        warn(reason + ': no healthy candidate for ' + HOST + ' [' + summary + ']; keeping the existing mapping')
        return
      }
      suggestedIp = best.ip
      const live = readHostsFile(hostsPath)
      const updated = upsertPin(live.content, best.ip, HOST)
      if (updated.replacedLines.length > 0) {
        info(reason + ': replacing unmanaged hosts line(s) for ' + HOST + ': ' + updated.replacedLines.map((line) => JSON.stringify(line.trim())).join(', '))
      }
      if (cfg.dryRun) {
        info(reason + ': dryRun; would pin ' + HOST + ' -> ' + best.ip + ' [' + summary + ']')
        return
      }
      if (!updated.changed) {
        currentIp = best.ip
        info(reason + ': ' + HOST + ' already pinned to ' + best.ip + ' [' + summary + ']')
        return
      }
      if (live.exists) {
        try {
          const saved = ensureHostsBackup(hostsPath)
          if (saved.saved) info('backup of the original hosts file saved to ' + saved.backup)
        } catch (error) {
          warn('could not save the hosts backup: ' + ((error && (error.code || error.message)) || error))
        }
      }
      fs.writeFileSync(hostsPath, updated.content, 'utf8')
      flushDns(platform.kind, warn)
      currentIp = best.ip
      info(reason + ': pinned ' + HOST + ' -> ' + best.ip + ' in ' + hostsPath + ' [' + summary + ']')
    } catch (error) {
      const code = error && error.code ? error.code : ''
      if (code === 'EACCES' || code === 'EPERM') {
        const ip = suggestedIp || '<best healthy IP>'
        warn(reason + ': cannot write ' + hostsPath + ' (' + code + '). ' + permissionHint(platform, hostsPath, ip, 'apply'))
      } else {
        warn(reason + ': refresh failed: ' + ((error && error.stack) || error))
      }
    } finally {
      running = false
    }
  }

  ctx.effect(() => {
    const intervalMs = cfg.refreshMinutes * 60 * 1000
    if (intervalMs > 0) {
      timer = setInterval(() => { void refresh('periodic') }, intervalMs)
      if (typeof timer.unref === 'function') timer.unref()
    }
    void refresh('startup')
    return () => {
      cancelled = true
      if (timer) { clearInterval(timer); timer = null }
      if (cfg.restoreOnDisable && !cfg.dryRun) restoreHosts('dispose')
    }
  })
}
