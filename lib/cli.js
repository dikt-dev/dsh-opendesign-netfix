#!/usr/bin/env node
/**
 * Privileged helper CLI for dsh-opendesign-netfix.
 *
 * Use it when DSH itself does not run with enough permission to write the
 * system hosts file (the usual case on Linux, where /etc/hosts needs root):
 *
 *   sudo node "<plugin>/lib/cli.js" apply
 *   sudo node "<plugin>/lib/cli.js" remove
 *   node "<plugin>/lib/cli.js" status
 *   node "<plugin>/lib/cli.js" probe
 *
 * It never escalates privileges by itself and never stores credentials.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { upsertPin, removePin, findManagedPin } from './hosts.js'
import { isValidIPv4 } from './probe.js'
import { readSelection } from './selection.js'
import { readCustomCandidates, MAX_CUSTOM_CANDIDATES } from './custom-candidates.js'
import { customCandidatesFilePath } from './paths.js'
import {
  HOST,
  resolvePlatform,
  probeGateway,
  readHostsFile,
  ensureHostsBackup,
  cliPath,
  selectionFilePath,
} from './index.js'

const HELP = [
  'Usage: node cli.js <command> [options]',
  '',
  'Commands:',
  '  apply     Probe the gateway and pin the healthiest healthy IP in the hosts file',
  '  remove    Remove the managed hosts block written by this plugin',
  '  status    Show the hosts file path and the current managed mapping (read-only)',
  '  probe     Probe all candidate IPs and print the choice (read-only, no hosts changes)',
  '',
  'Options:',
  '  --hosts-file <path>   Override the target hosts file (default: platform hosts file)',
  '  --preferred <ipv4>    Prefer this IPv4 address when it is healthy',
  '  --selection-file <p>  Path to the saved selection.json (default: $DSH_HOME/opendesign-netfix/selection.json)',
  '  --timeout <ms>        Per-candidate probe timeout, 1000-30000 (default: 5000)',
  '  --ip <ipv4>           With apply: skip probing and pin this address directly',
  '  --dry-run             With apply: probe and print the plan without writing',
  '  -h, --help            Show this help',
  '',
].join('\n')

function fail(message, code = 2) {
  process.stderr.write('[opendesign-netfix cli] ' + message + '\n')
  return code
}

export function parseArgs(argv) {
  const opts = { command: null, hostsFile: null, preferredIp: '', timeoutMs: 5000, ip: null, selectionFile: null, dryRun: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') { opts.help = true; continue }
    if (arg === '--dry-run') { opts.dryRun = true; continue }
    if (arg === '--hosts-file' || arg === '--preferred' || arg === '--timeout' || arg === '--ip' || arg === '--selection-file') {
      const value = argv[++i]
      if (value === undefined) throw new Error('missing value for ' + arg)
      if (arg === '--hosts-file') opts.hostsFile = value
      else if (arg === '--preferred') opts.preferredIp = value
      else if (arg === '--timeout') opts.timeoutMs = Number(value)
      else if (arg === '--ip') opts.ip = value
      else if (arg === '--selection-file') opts.selectionFile = value
      continue
    }
    if (arg.startsWith('-')) throw new Error('unknown option ' + arg)
    if (opts.command === null) { opts.command = arg; continue }
    throw new Error('unexpected argument ' + arg)
  }
  return opts
}

function flushWindows() {
  try {
    execFileSync('ipconfig', ['/flushdns'], { timeout: 4000, stdio: 'ignore', windowsHide: true })
  } catch (error) {
    process.stderr.write('[opendesign-netfix cli] warning: ipconfig /flushdns failed: ' + ((error && error.code) || error) + '\n')
  }
}

export async function runCli(argv) {
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    return fail(error.message)
  }
  if (opts.help || opts.command === null) {
    process.stdout.write(HELP)
    return opts.help ? 0 : 2
  }
  if (!['apply', 'remove', 'status', 'probe'].includes(opts.command)) {
    return fail('unknown command "' + opts.command + '". Run with --help for usage.', 2)
  }
  if (opts.preferredIp && !isValidIPv4(opts.preferredIp)) return fail('--preferred must be a valid IPv4 address', 2)
  if (opts.ip !== null && !isValidIPv4(opts.ip)) return fail('--ip must be a valid IPv4 address', 2)
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 1000 || opts.timeoutMs > 30000) return fail('--timeout must be a number between 1000 and 30000', 2)
  if (opts.ip !== null && opts.command !== 'apply') return fail('--ip is only valid with apply', 2)

  const platform = resolvePlatform()
  const hostsPath = opts.hostsFile ? path.resolve(opts.hostsFile) : platform ? platform.hostsPath : null
  const selectionFile = opts.selectionFile ? path.resolve(opts.selectionFile) : selectionFilePath()
  if (opts.command === 'probe') {
    const selection = readSelection(selectionFile)
    if (selection.warning) process.stderr.write('[opendesign-netfix cli] warning: ' + selection.warning + '\n')
    const preferredIp = opts.preferredIp || selection.selectedIp || ''
    const custom = readCustomCandidates(customCandidatesFilePath())
    if (custom.warning) process.stderr.write('[opendesign-netfix cli] warning: ' + custom.warning + '\n')
    const manualIps = custom.items.map((item) => item.ip)
    if (manualIps.length) process.stdout.write('custom candidates: ' + manualIps.join(', ') + '\n')
    const probe = await probeGateway({ preferredIp, timeoutMs: opts.timeoutMs, manualIps })
    process.stdout.write('host: ' + probe.host + (probe.dnsError ? ' (dns error: ' + probe.dnsError + ')' : '') + '\n')
    if (Array.isArray(probe.sources) && probe.sources.length) {
      process.stdout.write('discovery sources:\n')
      for (const source of probe.sources) {
        const detail = source.ok ? 'ok ' + (source.ips || []).join(', ') : 'failed ' + (source.error || 'ERROR')
        process.stdout.write('  [' + source.kind + '] ' + source.name + ': ' + detail + ' (' + source.ms + 'ms)\n')
      }
    }
    process.stdout.write('candidates: ' + (probe.candidates.join(', ') || '(none)') + '\n')
    for (const r of probe.results) {
      const labels = probe.candidateSources && Array.isArray(probe.candidateSources[r.ip]) ? ' [' + probe.candidateSources[r.ip].join(', ') + ']' : ''
      process.stdout.write('  ' + r.ip + labels + ': ' + (r.ok ? 'ok status=' + r.status + ' ms=' + r.ms : 'unreachable ' + (r.error || '')) + '\n')
    }
    process.stdout.write('chosen: ' + (probe.best ? probe.best.ip + ' (' + probe.best.ms + 'ms)' : 'none') + '\n')
    return probe.best ? 0 : 1
  }
  if (!hostsPath) {
    return fail(platform ? 'cannot resolve the hosts path' : 'unsupported platform ' + process.platform + ' (only Windows and Linux are supported); use --hosts-file only for debugging', 2)
  }
  if (!platform && !opts.hostsFile) return fail('unsupported platform ' + process.platform, 2)
  // A custom --hosts-file is a debugging/testing target: never flush the real DNS cache for it.
  const kind = !opts.hostsFile && platform ? platform.kind : 'generic'

  try {
    if (opts.command === 'status') {
      const live = readHostsFile(hostsPath)
      const pin = live.exists ? findManagedPin(live.content) : null
      process.stdout.write('platform: ' + (platform ? platform.label : 'unknown') + '\n')
      process.stdout.write('hosts file: ' + hostsPath + ' (' + (live.exists ? 'exists' : 'missing') + ')\n')
      process.stdout.write(pin ? 'managed pin: ' + pin.ip + ' ' + pin.host + '\n' : 'managed pin: none\n')
      const selection = readSelection(selectionFile)
      process.stdout.write('saved selection: ' + (selection.selectedIp || 'none') + ' (' + selectionFile + ')\n')
      if (selection.warning) process.stderr.write('[opendesign-netfix cli] warning: ' + selection.warning + '\n')
      const customFile = customCandidatesFilePath()
      const custom = readCustomCandidates(customFile)
      process.stdout.write('custom candidates (max ' + MAX_CUSTOM_CANDIDATES + '): ' + (custom.items.map((item) => item.ip).join(', ') || 'none') + ' (' + customFile + ')\n')
      if (custom.warning) process.stderr.write('[opendesign-netfix cli] warning: ' + custom.warning + '\n')
      return 0
    }
    if (opts.command === 'remove') {
      const live = readHostsFile(hostsPath)
      if (!live.exists) {
        process.stdout.write('hosts file not found: ' + hostsPath + '\n')
        return 0
      }
      const result = removePin(live.content)
      if (!result.changed) {
        process.stdout.write('no managed block to remove from ' + hostsPath + '\n')
        return 0
      }
      fs.writeFileSync(hostsPath, result.content, 'utf8')
      if (kind === 'windows') flushWindows()
      process.stdout.write('removed the managed hosts block from ' + hostsPath + '\n')
      return 0
    }

    // apply
    let ip = opts.ip
    let summary = 'manual --ip'
    if (ip === null) {
      const selection = readSelection(selectionFile)
      if (selection.warning) process.stderr.write('[opendesign-netfix cli] warning: ' + selection.warning + '\n')
      const preferredIp = opts.preferredIp || selection.selectedIp || ''
      if (!opts.preferredIp && selection.selectedIp) process.stdout.write('using saved selection: ' + selection.selectedIp + '\n')
      const custom = readCustomCandidates(customCandidatesFilePath())
      if (custom.warning) process.stderr.write('[opendesign-netfix cli] warning: ' + custom.warning + '\n')
      const probe = await probeGateway({ preferredIp, timeoutMs: opts.timeoutMs, manualIps: custom.items.map((item) => item.ip) })
      process.stdout.write('probe: ' + (probe.summary || '(no candidates)') + (probe.dnsError ? ' [dns error: ' + probe.dnsError + ']' : '') + '\n')
      if (!probe.best) {
        process.stderr.write('[opendesign-netfix cli] no healthy candidate for ' + HOST + '; hosts file unchanged\n')
        return 1
      }
      ip = probe.best.ip
      summary = probe.best.ms + 'ms'
    }
    const live = readHostsFile(hostsPath)
    const updated = upsertPin(live.content, ip, HOST)
    if (updated.replacedLines.length > 0) {
      process.stdout.write('replacing unmanaged hosts line(s): ' + updated.replacedLines.map((line) => JSON.stringify(line.trim())).join(', ') + '\n')
    }
    if (opts.dryRun) {
      process.stdout.write('dry run: would pin ' + HOST + ' -> ' + ip + ' in ' + hostsPath + '\n')
      return 0
    }
    if (!updated.changed) {
      process.stdout.write(HOST + ' already pinned to ' + ip + ' in ' + hostsPath + '\n')
      return 0
    }
    if (live.exists) {
      try {
        const saved = ensureHostsBackup(hostsPath)
        if (saved.saved) process.stdout.write('backup saved to ' + saved.backup + '\n')
      } catch (error) {
        process.stderr.write('[opendesign-netfix cli] warning: could not save hosts backup: ' + ((error && error.code) || error) + '\n')
      }
    }
    fs.writeFileSync(hostsPath, updated.content, 'utf8')
    if (kind === 'windows') flushWindows()
    process.stdout.write('pinned ' + HOST + ' -> ' + ip + ' in ' + hostsPath + ' (' + summary + ')\n')
    return 0
  } catch (error) {
    const code = error && error.code ? error.code : ''
    if (code === 'EACCES' || code === 'EPERM') {
      process.stderr.write('[opendesign-netfix cli] permission denied writing ' + hostsPath + ' (' + code + ').\n')
      if (kind === 'linux') {
        process.stderr.write('Run this command with root privileges, for example: sudo node "' + cliPath() + '" ' + opts.command + (opts.dryRun ? ' --dry-run' : '') + '\n')
        process.stderr.write('Or add the line manually: echo "' + '<best healthy IP>' + ' ' + HOST + '" | sudo tee -a ' + hostsPath + '\n')
      } else {
        process.stderr.write('Run this command from an elevated (administrator) terminal.\n')
      }
      return 1
    }
    process.stderr.write('[opendesign-netfix cli] ' + ((error && error.stack) || error) + '\n')
    return 1
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(fs.realpathSync(process.argv[1])).href : ''
if (invokedPath === import.meta.url) {
  runCli(process.argv.slice(2)).then((code) => { process.exitCode = code }).catch((error) => {
    process.stderr.write('[opendesign-netfix cli] ' + ((error && error.stack) || error) + '\n')
    process.exitCode = 1
  })
}
