import fs from 'node:fs'
import path from 'node:path'
import { customCandidatesFilePath } from './paths.js'
import { isValidIPv4, isPublicIPv4 } from './probe.js'

export const MAX_CUSTOM_CANDIDATES = 10

function codedError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

/**
 * Read manually added candidate IPs. Missing file means none; corrupt files or
 * invalid entries are ignored (with a warning for unreadable/corrupt files).
 */
export function readCustomCandidates(file = customCandidatesFilePath()) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    const data = JSON.parse(raw)
    const items = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : null)
    if (!items) return { items: [], warning: 'custom candidates file is not a JSON object with an items array' }
    const valid = []
    for (const entry of items) {
      const ip = typeof entry === 'string' ? entry : (entry && typeof entry.ip === 'string' ? entry.ip.trim() : null)
      if (!ip || !isValidIPv4(ip)) continue
      if (valid.some((item) => item.ip === ip)) continue
      valid.push({ ip, addedAt: entry && typeof entry.addedAt === 'string' ? entry.addedAt : null })
    }
    return { items: valid.slice(0, MAX_CUSTOM_CANDIDATES), warning: null }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { items: [], warning: null }
    const code = error && error.code ? error.code : 'ERROR'
    return { items: [], warning: 'cannot read custom candidates file (' + code + ')' }
  }
}

/** Atomically write the custom candidates list. */
export function writeCustomCandidates(items, file = customCandidatesFilePath()) {
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = path.join(dir, '.custom-candidates.' + process.pid + '.' + Date.now() + '.tmp')
  const payload = JSON.stringify({ items: items.map((item) => ({ ip: item.ip, addedAt: item.addedAt || null })) }, null, 2) + '\n'
  try {
    fs.writeFileSync(tmp, payload, 'utf8')
    fs.renameSync(tmp, file)
  } catch (error) {
    try { fs.rmSync(tmp, { force: true }) } catch {}
    throw error
  }
}

function validateManualIp(ip) {
  if (typeof ip !== 'string' || !isValidIPv4(ip)) throw codedError('INVALID_IP', '节点地址必须是合法的 IPv4 地址')
  if (!isPublicIPv4(ip)) throw codedError('NON_PUBLIC_IP', '只能添加公网 IPv4 地址（私网、回环或保留地址不可添加）')
}

/** Append a manual candidate; throws coded errors INVALID_IP / NON_PUBLIC_IP / ALREADY_EXISTS / TOO_MANY. */
export function addCustomCandidate(ip, file = customCandidatesFilePath(), now = Date.now()) {
  validateManualIp(ip)
  const current = readCustomCandidates(file)
  if (current.warning) { /* corrupt list is treated as empty; overwrite it on add */ }
  if (current.items.some((item) => item.ip === ip)) throw codedError('ALREADY_EXISTS', '节点 ' + ip + ' 已在自定义候选中')
  if (current.items.length >= MAX_CUSTOM_CANDIDATES) throw codedError('TOO_MANY', '自定义候选最多 ' + MAX_CUSTOM_CANDIDATES + ' 个，请先移除不用的节点')
  const item = { ip, addedAt: new Date(now).toISOString() }
  const items = [...current.items, item]
  writeCustomCandidates(items, file)
  return { item, items }
}

/** Remove a manual candidate; throws NOT_FOUND / INVALID_IP when it cannot be removed. */
export function removeCustomCandidate(ip, file = customCandidatesFilePath()) {
  if (typeof ip !== 'string' || !isValidIPv4(ip)) throw codedError('INVALID_IP', '节点地址必须是合法的 IPv4 地址')
  const current = readCustomCandidates(file)
  const index = current.items.findIndex((item) => item.ip === ip)
  if (index === -1) throw codedError('NOT_FOUND', '节点 ' + ip + ' 不在自定义候选中')
  const items = current.items.filter((_, i) => i !== index)
  writeCustomCandidates(items, file)
  return { removed: ip, items }
}
