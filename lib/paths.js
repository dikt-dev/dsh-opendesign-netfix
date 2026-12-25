import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const NETFIX_DIR_NAME = 'opendesign-netfix'
export const BACKUP_FILE_NAME = 'hosts-original.backup'
export const SELECTION_FILE_NAME = 'selection.json'
export const CUSTOM_CANDIDATES_FILE_NAME = 'custom-candidates.json'

/** Directory holding this plugin's own state: $DSH_HOME/opendesign-netfix (or ~/.dsh/...). */
export function netfixDir(env = process.env) {
  const home = env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, NETFIX_DIR_NAME)
}

/** Backup location for the original hosts file, kept inside the DSH home. */
export function backupFilePath(env = process.env) {
  return path.join(netfixDir(env), BACKUP_FILE_NAME)
}

/** Where the page saves the user's selected node. */
export function selectionFilePath(env = process.env) {
  return path.join(netfixDir(env), SELECTION_FILE_NAME)
}

/** Where the page stores manually added candidate nodes. */
export function customCandidatesFilePath(env = process.env) {
  return path.join(netfixDir(env), CUSTOM_CANDIDATES_FILE_NAME)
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
