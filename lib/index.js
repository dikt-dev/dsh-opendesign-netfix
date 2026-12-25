/**
 * dsh-opendesign-netfix — a DeepSeek Harness Host plugin for Windows.
 *
 * Probes the Cloudflare edge addresses behind amr-link.open-design.ai and keeps
 * the domain pinned to the healthiest one through a managed block in the system
 * hosts file. When the choice changes the block is rewritten and the DNS cache
 * is flushed; disabling the plugin removes its block again.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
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

const HOST = DEFAULT_HOST
const PORT = DEFAULT_PORT
const PROBE_PATH = DEFAULT_PROBE_PATH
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

function hostsFilePath() {
  const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows'
  return path.join(root, 'System32', 'drivers', 'etc', 'hosts')
}

function backupFilePath() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, BACKUP_DIR_NAME, BACKUP_FILE)
}

export function apply(ctx, config = {}) {
  const cfg = normalizeConfig(config)
  const logger = ctx && ctx.logger
  const info = (message) => { try { logger && logger.info && logger.info('[opendesign-netfix] ' + message) } catch {} }
  const warn = (message) => { try { logger && logger.warn && logger.warn('[opendesign-netfix] ' + message) } catch {} }

  const hostsPath = hostsFilePath()
  let cancelled = false
  let running = false
  let currentIp = null
  let timer = null

  const readHosts = () => {
    try {
      return { exists: true, content: fs.readFileSync(hostsPath, 'utf8') }
    } catch (error) {
      if (error && error.code === 'ENOENT') return { exists: false, content: '' }
      throw error
    }
  }

  const ensureBackup = () => {
    try {
      const backup = backupFilePath()
      if (fs.existsSync(backup)) return
      fs.mkdirSync(path.dirname(backup), { recursive: true })
      fs.copyFileSync(hostsPath, backup)
      info('backup of the original hosts file saved to ' + backup)
    } catch (error) {
      warn('could not save the hosts backup: ' + ((error && (error.code || error.message)) || error))
    }
  }

  const flushDns = () => {
    if (process.platform !== 'win32') return
    try {
      execFileSync('ipconfig', ['/flushdns'], { timeout: 4000, stdio: 'ignore', windowsHide: true })
    } catch (error) {
      warn('ipconfig /flushdns failed: ' + ((error && (error.code || error.message)) || error))
    }
  }

  const restoreHosts = (reason) => {
    try {
      const { exists, content } = readHosts()
      if (!exists) return
      const result = removePin(content)
      if (!result.changed) {
        info(reason + ': no managed hosts block to remove')
        return
      }
      fs.writeFileSync(hostsPath, result.content, 'utf8')
      flushDns()
      currentIp = null
      info(reason + ': removed the managed hosts block and flushed DNS')
    } catch (error) {
      warn(reason + ': failed to remove the managed hosts block: ' + ((error && (error.code || error.message)) || error))
    }
  }

  async function refresh(reason) {
    if (cancelled || running) return
    running = true
    let suggestedIp = null
    let summary = ''
    try {
      const resolved = await resolveCandidates(HOST, cfg.preferredIp)
      if (cancelled) return
      const candidates = resolved.candidates
      if (candidates.length === 0) {
        warn(reason + ': no IPv4 candidates for ' + HOST + (resolved.dnsError ? ' (DNS: ' + resolved.dnsError + ')' : ''))
        return
      }
      const results = await Promise.all(candidates.map((ip) => probeIp({
        host: HOST,
        ip,
        port: PORT,
        path: PROBE_PATH,
        timeoutMs: cfg.probeTimeoutMs,
      })))
      if (cancelled) return
      summary = results.map((r) => r.ip + '=' + (r.ok ? 'ok ' + r.ms + 'ms (HTTP ' + r.status + ')' : 'unreachable ' + (r.error || ''))).join(', ')
      const best = chooseBest(results, cfg.preferredIp)
      if (!best) {
        warn(reason + ': no healthy candidate for ' + HOST + ' [' + summary + ']; keeping the existing mapping')
        return
      }
      suggestedIp = best.ip
      const live = readHosts()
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
      if (live.exists) ensureBackup()
      fs.writeFileSync(hostsPath, updated.content, 'utf8')
      flushDns()
      currentIp = best.ip
      info(reason + ': pinned ' + HOST + ' -> ' + best.ip + ' in ' + hostsPath + ' [' + summary + ']')
    } catch (error) {
      const code = error && error.code ? error.code : ''
      if (code === 'EACCES' || code === 'EPERM') {
        warn(reason + ': cannot write ' + hostsPath + ' (' + code + '). Run DSH as administrator, or add this line to the hosts file manually: '
          + (suggestedIp || '<best healthy IP>') + ' ' + HOST + (summary ? ' [probe: ' + summary + ']' : ''))
      } else {
        warn(reason + ': refresh failed: ' + ((error && error.stack) || error))
      }
    } finally {
      running = false
    }
  }

  ctx.effect(() => {
    if (process.platform !== 'win32') {
      warn('this plugin supports Windows only; hosts mapping is disabled on ' + process.platform)
      return () => {}
    }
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
