/**
 * dsh-opendesign-netfix service core.
 *
 * Shared by the Cordis plugin (lib/index.js), the HTTP routes (lib/routes.js)
 * and unit tests. It owns the probe snapshot, the user's saved choice, hosts
 * pinning and the last write outcome. It never calls sudo itself.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { HOST, PORT, PROBE_PATH, probeGateway, probeIp, formatProbeSummary, isValidIPv4, isPublicIPv4 } from './probe.js'
import { upsertPin, removePin, findManagedPin } from './hosts.js'
import { readSelection, writeSelection } from './selection.js'
import { readCustomCandidates, addCustomCandidate, removeCustomCandidate, MAX_CUSTOM_CANDIDATES } from './custom-candidates.js'
import { backupFilePath, selectionFilePath, customCandidatesFilePath, readHostsFile, ensureHostsBackup } from './paths.js'

const PACKAGE_JSON_URL = new URL('../package.json', import.meta.url)
export const PLUGIN_DIR = path.dirname(fileURLToPath(PACKAGE_JSON_URL))
export const CLI_PATH = path.join(PLUGIN_DIR, 'lib', 'cli.js')

function readVersion() {
  try {
    return JSON.parse(fs.readFileSync(PACKAGE_JSON_URL, 'utf8')).version
  } catch {
    return 'unknown'
  }
}

function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'"
}

function winQuote(value) {
  return '"' + String(value) + '"'
}

/** Copyable commands for the page. On Linux the selection file is passed explicitly so sudo sees it. */
export function buildCliCommands(platform, hostsPath, selectionFile = selectionFilePath()) {
  if (platform.kind === 'windows') {
    return {
      apply: 'node ' + winQuote(CLI_PATH) + ' apply',
      remove: 'node ' + winQuote(CLI_PATH) + ' remove',
      status: 'node ' + winQuote(CLI_PATH) + ' status',
    }
  }
  const cli = shellQuote(CLI_PATH)
  const sf = ' --selection-file ' + shellQuote(selectionFile)
  return {
    apply: 'sudo node ' + cli + ' apply' + sf,
    remove: 'sudo node ' + cli + ' remove',
    status: 'node ' + cli + ' status' + sf,
  }
}

function buildPermissionHint(platform, hostsPath, ip, action, commands) {
  if (platform.kind === 'linux') {
    const parts = [
      'Run DSH with root privileges (so it can write ' + hostsPath + '),',
      'or run the bundled helper as root: ' + (action === 'restore' ? commands.remove : commands.apply),
    ]
    if (action !== 'restore') {
      parts.push('or add this line to ' + hostsPath + ' manually: echo "' + ip + ' ' + HOST + '" | sudo tee -a ' + hostsPath)
    }
    return parts.join(' ')
  }
  return 'Run DSH as administrator, or add this line to the hosts file manually: ' + ip + ' ' + HOST
}

function errorCode(error) {
  return error && error.code ? error.code : 'ERROR'
}

function errorMessage(error) {
  return (error && (error.message || error.code)) || String(error)
}

export function createNetfixService({
  cfg,
  platform,
  env = process.env,
  probeFn = probeGateway,
  probeIpFn = probeIp,
  writeHosts = (file, content) => fs.writeFileSync(file, content, 'utf8'),
  logger = {},
}) {
  const info = typeof logger.info === 'function' ? logger.info : () => {}
  const warn = typeof logger.warn === 'function' ? logger.warn : () => {}
  const hostsPath = platform.hostsPath
  const selectionFile = selectionFilePath(env)
  const customFile = customCandidatesFilePath(env)
  const commands = buildCliCommands(platform, hostsPath, selectionFile)
  const version = readVersion()
  const flushNote = platform.kind === 'windows' ? ' and flushed DNS' : ''

  let cancelled = false
  let inflight = null
  let timer = null
  let lastProbe = null
  let lastWrite = null
  let uiAvailable = false

  const flushDns = () => {
    if (platform.kind !== 'windows') return
    try {
      execFileSync('ipconfig', ['/flushdns'], { timeout: 4000, stdio: 'ignore', windowsHide: true })
    } catch (error) {
      warn('ipconfig /flushdns failed: ' + errorCode(error))
    }
  }

  const recordWriteFailure = (error) => {
    const code = errorCode(error)
    lastWrite = { ok: false, changed: false, code, message: errorMessage(error), at: Date.now() }
    return code
  }

  /** Write (or skip when identical) the managed block pinning bestIp. Never throws. */
  function applyPin(bestIp, reason, summary) {
    let live
    try {
      live = readHostsFile(hostsPath)
    } catch (error) {
      const code = recordWriteFailure(error)
      warn(reason + ': cannot read ' + hostsPath + ' (' + code + '): ' + errorMessage(error))
      return { ok: false, applied: false, code, message: errorMessage(error) }
    }
    const updated = upsertPin(live.content, bestIp, HOST)
    if (updated.replacedLines.length > 0) {
      info(reason + ': replacing unmanaged hosts line(s) for ' + HOST + ': ' + updated.replacedLines.map((line) => JSON.stringify(line.trim())).join(', '))
    }
    if (cfg.dryRun) {
      info(reason + ': dryRun; would pin ' + HOST + ' -> ' + bestIp + ' [' + summary + ']')
      return { ok: true, applied: false, dryRun: true }
    }
    if (!updated.changed) {
      lastWrite = { ok: true, changed: false, code: null, at: Date.now() }
      info(reason + ': ' + HOST + ' already pinned to ' + bestIp + ' [' + summary + ']')
      return { ok: true, applied: false, already: true }
    }
    if (live.exists) {
      try {
        const saved = ensureHostsBackup(hostsPath, env)
        if (saved.saved) info('backup of the original hosts file saved to ' + saved.backup)
      } catch (error) {
        warn('could not save the hosts backup: ' + errorCode(error))
      }
    }
    try {
      writeHosts(hostsPath, updated.content)
      flushDns()
      lastWrite = { ok: true, changed: true, code: null, at: Date.now() }
      info(reason + ': pinned ' + HOST + ' -> ' + bestIp + ' in ' + hostsPath + ' [' + summary + ']')
      return { ok: true, applied: true }
    } catch (error) {
      const code = recordWriteFailure(error)
      if (code === 'EACCES' || code === 'EPERM') {
        warn(reason + ': cannot write ' + hostsPath + ' (' + code + '). ' + buildPermissionHint(platform, hostsPath, bestIp, 'apply', commands))
      } else {
        warn(reason + ': failed to write ' + hostsPath + ': ' + errorMessage(error))
      }
      return { ok: false, applied: false, code, message: errorMessage(error) }
    }
  }

  function restoreHosts(reason) {
    let live
    try {
      live = readHostsFile(hostsPath)
    } catch (error) {
      warn(reason + ': cannot read ' + hostsPath + ' (' + errorCode(error) + '): ' + errorMessage(error))
      return
    }
    if (!live.exists) return
    const result = removePin(live.content)
    if (!result.changed) {
      info(reason + ': no managed hosts block to remove')
      return
    }
    try {
      writeHosts(hostsPath, result.content)
      flushDns()
      lastWrite = { ok: true, changed: true, code: null, at: Date.now() }
      info(reason + ': removed the managed hosts block' + flushNote)
    } catch (error) {
      const code = recordWriteFailure(error)
      if (code === 'EACCES' || code === 'EPERM') {
        warn(reason + ': cannot write ' + hostsPath + ' (' + code + '). ' + buildPermissionHint(platform, hostsPath, '<best healthy IP>', 'restore', commands))
      } else {
        warn(reason + ': failed to remove the managed hosts block: ' + errorMessage(error))
      }
    }
  }

  /** Probe all candidates, update the cached snapshot, and pin the effective choice. */
  function refresh(reason = 'manual') {
    if (cancelled) return Promise.resolve()
    if (inflight) return inflight
    inflight = (async () => {
      const started = Date.now()
      try {
        const selection = readSelection(selectionFile)
        if (selection.warning) warn('selection file ignored: ' + selection.warning + ' (' + selectionFile + ')')
        const custom = readCustomCandidates(customFile)
        if (custom.warning) warn('custom candidates ignored: ' + custom.warning + ' (' + customFile + ')')
        const preferredIp = selection.selectedIp || cfg.preferredIp || ''
        const manualIps = custom.items.map((item) => item.ip)
        let probe
        try {
          probe = await probeFn({
            preferredIp,
            timeoutMs: cfg.probeTimeoutMs,
            manualIps,
            dnsServers: cfg.dnsServers,
            dohEndpoints: cfg.dohEndpoints,
            dnsTimeoutMs: cfg.dnsTimeoutMs,
          })
        } catch (error) {
          warn(reason + ': probe failed: ' + errorMessage(error))
          return
        }
        if (cancelled) return
        const results = Array.isArray(probe.results) ? probe.results : []
        const candidates = Array.isArray(probe.candidates) ? probe.candidates.slice() : results.map((r) => r.ip)
        const finished = Date.now()
        lastProbe = {
          at: finished,
          durationMs: finished - started,
          host: probe.host || HOST,
          dnsError: probe.dnsError || null,
          lookupError: probe.lookupError || null,
          dnsRecords: Array.isArray(probe.dnsRecords) ? probe.dnsRecords.slice() : [],
          lookupRecords: Array.isArray(probe.lookupRecords) ? probe.lookupRecords.slice() : [],
          usedKnownFallback: !!probe.usedKnownFallback,
          sources: Array.isArray(probe.sources) ? probe.sources : [],
          candidateSources: probe.candidateSources && typeof probe.candidateSources === 'object' ? probe.candidateSources : {},
          candidates,
          results,
          recommendedIp: probe.best && probe.best.ip ? probe.best.ip : null,
          summary: probe.summary || formatProbeSummary(results),
        }
        if (candidates.length === 0) {
          warn(reason + ': no IPv4 candidates for ' + HOST + (lastProbe.dnsError ? ' (DNS: ' + lastProbe.dnsError + ')' : ''))
          return
        }
        if (!probe.best || !probe.best.ip) {
          warn(reason + ': no healthy candidate for ' + HOST + ' [' + lastProbe.summary + ']; keeping the existing mapping')
          return
        }
        applyPin(probe.best.ip, reason, lastProbe.summary)
      } catch (error) {
        warn(reason + ': refresh failed: ' + ((error && error.stack) || error))
      } finally {
        inflight = null
      }
    })()
    return inflight
  }

  /** Build the JSON-safe status snapshot consumed by the settings page. */
  function status() {
    const selection = readSelection(selectionFile)
    const custom = readCustomCandidates(customFile)
    const manualIps = custom.items.map((item) => item.ip)
    const selectedIp = selection.selectedIp
    const configuredPreferredIp = cfg.preferredIp || ''
    const preferredIp = selectedIp || configuredPreferredIp || ''
    const selectionSource = selectedIp ? 'user' : configuredPreferredIp ? 'config' : 'auto'

    let pin = null
    let pinReadError = null
    try {
      const live = readHostsFile(hostsPath)
      pin = live.exists ? findManagedPin(live.content) : null
    } catch (error) {
      pinReadError = { code: errorCode(error), message: errorMessage(error) }
    }
    const effectiveIp = lastProbe ? lastProbe.recommendedIp : null
    const candidates = lastProbe
      ? lastProbe.results.map((r) => ({
          ip: r.ip,
          ok: !!r.ok,
          healthy: !!r.ok,
          status: typeof r.status === 'number' ? r.status : null,
          ms: typeof r.ms === 'number' ? r.ms : null,
          error: r.ok ? null : (r.error || 'ERROR'),
          recommended: r.ip === effectiveIp,
          sources: lastProbe.candidateSources && Array.isArray(lastProbe.candidateSources[r.ip]) ? lastProbe.candidateSources[r.ip].slice() : [],
          manual: manualIps.includes(r.ip),
          removable: manualIps.includes(r.ip),
        }))
      : []

    let writable = false
    try { fs.accessSync(hostsPath, fs.constants.W_OK); writable = true } catch {}

    return {
      version,
      platform: platform.kind,
      platformLabel: platform.label,
      hostsPath,
      pluginDir: PLUGIN_DIR,
      cliPath: CLI_PATH,
      selectionFile,
      writable,
      uiAvailable,
      dryRun: !!cfg.dryRun,
      refreshMinutes: cfg.refreshMinutes,
      probeTimeoutMs: cfg.probeTimeoutMs,
      dnsTimeoutMs: cfg.dnsTimeoutMs,
      customCandidatesFile: customFile,
      manualIps: manualIps.slice(),
      customCandidates: custom.items.map((item) => ({ ...item })),
      customCandidatesWarning: custom.warning || null,
      maxCustomCandidates: MAX_CUSTOM_CANDIDATES,
      lastWrite: lastWrite ? { ...lastWrite } : null,
      selectedIp: selectedIp || null,
      configuredPreferredIp,
      preferredIp,
      selectionSource,
      selectionWarning: selection.warning || null,
      effectiveIp,
      selectionFallback: !!(selectedIp && effectiveIp && effectiveIp !== selectedIp),
      preferredFallback: !!(preferredIp && effectiveIp && effectiveIp !== preferredIp),
      currentPin: pin ? { ip: pin.ip, host: pin.host, matchesEffective: !!(effectiveIp && pin.ip === effectiveIp) } : null,
      pinReadError,
      refreshing: inflight !== null,
      lastProbe: lastProbe
        ? {
            at: lastProbe.at,
            durationMs: lastProbe.durationMs,
            dnsError: lastProbe.dnsError,
            lookupError: lastProbe.lookupError,
            dnsRecords: lastProbe.dnsRecords,
            lookupRecords: lastProbe.lookupRecords,
            usedKnownFallback: lastProbe.usedKnownFallback,
            sources: lastProbe.sources || [],
            summary: lastProbe.summary,
            recommendedIp: lastProbe.recommendedIp,
            candidates,
          }
        : null,
      commands,
    }
  }

  /**
   * Save a user choice and apply it. ip === null clears the choice.
   * Resolves to { ok, status, applied?, code?, message? }; never throws for
   * an unhealthy node, throws only if the selection file cannot be written.
   */
  async function select(ip) {
    if (inflight) { try { await inflight } catch {} }
    if (ip === null) {
      writeSelection(null, selectionFile)
      await refresh('selection-cleared')
      const st = status()
      const restartedWriteFailed = !!(lastWrite && lastWrite.ok === false)
      return {
        ok: true,
        saved: true,
        applied: !restartedWriteFailed,
        status: st,
        message: restartedWriteFailed ? '已清除页面选择，但当前 DSH 进程无权限更新 hosts；请按页面提示执行提权命令。' : '',
      }
    }
    const liveProbe = await probeIpFn({ host: HOST, ip, port: PORT, path: PROBE_PATH, timeoutMs: cfg.probeTimeoutMs })
    if (!liveProbe || !liveProbe.ok) {
      const reason = liveProbe && liveProbe.error ? liveProbe.error : 'UNREACHABLE'
      return {
        ok: false,
        code: 'UNHEALTHY',
        httpStatus: 409,
        message: '节点 ' + ip + ' 当前不可用（' + reason + '），未保存选择',
        status: status(),
      }
    }
    writeSelection(ip, selectionFile)
    await refresh('selection')
    const st = status()
    const writeFailed = !!(lastWrite && lastWrite.ok === false)
    return {
      ok: true,
      saved: true,
      applied: !writeFailed,
      status: st,
      message: writeFailed
        ? '已保存你对 ' + ip + ' 的选择，但当前 DSH 进程没有权限写入 hosts；请按页面提示执行提权命令。'
        : '',
    }
  }

  /** Live-test a manually entered public IPv4 and persist it as a custom candidate. */
  async function addCandidate(ip) {
    const value = typeof ip === 'string' ? ip.trim() : ip
    if (typeof value !== 'string' || !isValidIPv4(value)) {
      return { ok: false, code: 'INVALID_IP', httpStatus: 400, message: '节点地址必须是合法的 IPv4 地址' }
    }
    if (!isPublicIPv4(value)) {
      return { ok: false, code: 'NON_PUBLIC_IP', httpStatus: 400, message: '只能添加公网 IPv4 地址（私网、回环或保留地址不可添加）' }
    }
    if (inflight) { try { await inflight } catch {} }
    const custom = readCustomCandidates(customFile)
    if (custom.items.some((item) => item.ip === value)) {
      return { ok: false, code: 'ALREADY_EXISTS', httpStatus: 409, message: '节点 ' + value + ' 已在自定义候选中' }
    }
    if (custom.items.length >= MAX_CUSTOM_CANDIDATES) {
      return { ok: false, code: 'TOO_MANY', httpStatus: 409, message: '自定义候选最多 ' + MAX_CUSTOM_CANDIDATES + ' 个，请先移除不用的节点' }
    }
    if (lastProbe && Array.isArray(lastProbe.candidates) && lastProbe.candidates.includes(value)) {
      return { ok: false, code: 'ALREADY_EXISTS', httpStatus: 409, message: '节点 ' + value + ' 已在候选列表中，直接选择即可' }
    }
    const probe = await probeIpFn({ host: HOST, ip: value, port: PORT, path: PROBE_PATH, timeoutMs: cfg.probeTimeoutMs })
    if (!probe || !probe.ok) {
      const reason = probe && probe.error ? probe.error : 'UNREACHABLE'
      return {
        ok: false,
        code: 'UNHEALTHY',
        httpStatus: 409,
        message: '节点 ' + value + ' 当前不可用（' + reason + '），未添加',
        probe: { ip: value, ok: false, error: reason, ms: probe && typeof probe.ms === 'number' ? probe.ms : null },
      }
    }
    try {
      addCustomCandidate(value, customFile)
    } catch (error) {
      const code = error && error.code ? error.code : ''
      if (code === 'ALREADY_EXISTS' || code === 'TOO_MANY') return { ok: false, code, httpStatus: 409, message: errorMessage(error) }
      if (code === 'INVALID_IP' || code === 'NON_PUBLIC_IP') return { ok: false, code, httpStatus: 400, message: errorMessage(error) }
      throw error
    }
    await refresh('candidate-added')
    return { ok: true, status: status(), probe: { ip: value, ok: true, status: typeof probe.status === 'number' ? probe.status : null, ms: typeof probe.ms === 'number' ? probe.ms : null } }
  }

  /** Remove a custom candidate; clears the saved preference when it pointed at that IP. */
  async function removeCandidate(ip) {
    const value = typeof ip === 'string' ? ip.trim() : ip
    if (typeof value !== 'string' || !isValidIPv4(value)) {
      return { ok: false, code: 'INVALID_IP', httpStatus: 400, message: '节点地址必须是合法的 IPv4 地址' }
    }
    if (inflight) { try { await inflight } catch {} }
    try {
      removeCustomCandidate(value, customFile)
    } catch (error) {
      const code = error && error.code ? error.code : ''
      if (code === 'NOT_FOUND') return { ok: false, code: 'NOT_FOUND', httpStatus: 404, message: errorMessage(error) }
      if (code === 'INVALID_IP') return { ok: false, code: 'INVALID_IP', httpStatus: 400, message: errorMessage(error) }
      throw error
    }
    const selection = readSelection(selectionFile)
    let clearedSelection = false
    if (selection.selectedIp === value) {
      writeSelection(null, selectionFile)
      clearedSelection = true
    }
    await refresh('candidate-removed')
    return { ok: true, status: status(), clearedSelection }
  }

  function start() {
    const intervalMs = cfg.refreshMinutes * 60 * 1000
    if (intervalMs > 0) {
      timer = setInterval(() => { void refresh('periodic') }, intervalMs)
      if (typeof timer.unref === 'function') timer.unref()
    }
    void refresh('startup')
  }

  function dispose() {
    cancelled = true
    if (timer) { clearInterval(timer); timer = null }
    if (cfg.restoreOnDisable && !cfg.dryRun) restoreHosts('dispose')
  }

  return {
    refresh,
    select,
    addCandidate,
    removeCandidate,
    status,
    start,
    dispose,
    isRefreshing: () => inflight !== null,
    setUiAvailable: (value) => { uiAvailable = !!value },
    hostsPath,
    selectionFile,
    customFile,
    commands,
  }
}
