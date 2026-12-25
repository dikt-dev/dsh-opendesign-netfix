import fs from 'node:fs'
import path from 'node:path'
import { selectionFilePath } from './paths.js'
import { isValidIPv4 } from './probe.js'

export { selectionFilePath }

/**
 * Read the user's saved node choice. A missing file means "no user choice";
 * a corrupt or invalid file is ignored with a warning instead of failing.
 */
export function readSelection(file = selectionFilePath()) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    const data = JSON.parse(raw)
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return { selectedIp: null, updatedAt: null, warning: 'selection file is not a JSON object' }
    }
    if (data.selectedIp === null || data.selectedIp === undefined || data.selectedIp === '') {
      return { selectedIp: null, updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null, warning: null }
    }
    if (typeof data.selectedIp !== 'string' || !isValidIPv4(data.selectedIp.trim())) {
      return { selectedIp: null, updatedAt: null, warning: 'selection file contains an invalid IPv4 address' }
    }
    return {
      selectedIp: data.selectedIp.trim(),
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      warning: null,
    }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { selectedIp: null, updatedAt: null, warning: null }
    const code = error && error.code ? error.code : 'ERROR'
    return { selectedIp: null, updatedAt: null, warning: 'cannot read selection file (' + code + ')' }
  }
}

/**
 * Atomically persist the chosen node (or null to clear). Writes a temporary
 * file in the same directory and renames it over the target.
 */
export function writeSelection(selectedIp, file = selectionFilePath(), now = Date.now()) {
  if (selectedIp !== null && (typeof selectedIp !== 'string' || !isValidIPv4(selectedIp))) {
    throw new TypeError('selectedIp must be a valid IPv4 address or null')
  }
  const value = selectedIp === null ? null : selectedIp
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = path.join(dir, '.selection.' + process.pid + '.' + now + '.tmp')
  const payload = JSON.stringify({ selectedIp: value, updatedAt: new Date(now).toISOString() }, null, 2) + '\n'
  try {
    fs.writeFileSync(tmp, payload, 'utf8')
    fs.renameSync(tmp, file)
  } catch (error) {
    try { fs.rmSync(tmp, { force: true }) } catch {}
    throw error
  }
  return { selectedIp: value, updatedAt: new Date(now).toISOString() }
}

export function clearSelection(file = selectionFilePath(), now = Date.now()) {
  return writeSelection(null, file, now)
}
