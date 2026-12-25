/**
 * Pure helpers for the managed dsh-opendesign-netfix block in a Windows hosts file.
 * Every function is synchronous and side-effect free. The returned text preserves
 * the input's UTF-8 BOM and newline style (CRLF or LF).
 */

export const BLOCK_BEGIN = '# >>> dsh-opendesign-netfix >>>'
export const BLOCK_END = '# <<< dsh-opendesign-netfix <<<'
export const BLOCK_MARKER = 'dsh-opendesign-netfix'

function analyze(content) {
  const hasBom = content.charCodeAt(0) === 0xfeff
  const body = hasBom ? content.slice(1) : content
  const eol = body.includes('\r\n') ? '\r\n' : (body.includes('\n') ? '\n' : '\r\n')
  return { hasBom, body, eol }
}

/** Parse one active hosts mapping line; returns null for blank/comment/other lines. */
export function parseMapping(line) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) return null
  const tokens = trimmed.split(/\s+/)
  if (tokens.length < 2) return null
  return { ip: tokens[0], host: tokens[1] }
}

function stripManagedBlocks(lines) {
  const out = []
  const removedBlocksIps = []
  let removedLines = 0
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== BLOCK_BEGIN) { out.push(lines[i]); continue }
    let end = -1
    for (let j = i + 1; j < lines.length; j++) {
      const t = lines[j].trim()
      if (t === BLOCK_END) { end = j; break }
      if (t === BLOCK_BEGIN) break
    }
    if (end === -1) { out.push(lines[i]); continue }
    removedLines += end - i + 1
    for (let k = i + 1; k < end; k++) {
      const m = parseMapping(lines[k])
      if (m) removedBlocksIps.push(m)
    }
    i = end
  }
  return { out, removedBlocksIps, removedLines, hadManagedBlock: removedLines > 0 }
}

function joinLines(lines, hasBom, eol, trailingEol) {
  const text = lines.join(eol) + (trailingEol && lines.length > 0 ? eol : '')
  return (hasBom ? '\ufeff' : '') + text
}

function trimTrailingBlankLines(lines) {
  const out = lines.slice()
  while (out.length > 0 && out[out.length - 1].trim() === '') out.pop()
  return out
}

/**
 * Insert or move the managed block for (host -> ip). Any previous managed block is
 * removed first, and unmanaged active mappings for the same hostname are replaced
 * and reported in replacedLines. All other lines are kept verbatim.
 */
export function upsertPin(content, ip, host) {
  if (typeof ip !== 'string' || !ip.trim() || /\s/.test(ip)) throw new TypeError('upsertPin: ip must be a non-empty address string')
  if (typeof host !== 'string' || !host.trim() || /\s/.test(host)) throw new TypeError('upsertPin: host must be a non-empty hostname')
  const { hasBom, body, eol } = analyze(content)
  const rawLines = body.split(/\r?\n/)
  const stripped = stripManagedBlocks(rawLines)

  const kept = []
  const replacedLines = []
  for (const line of stripped.out) {
    const mapping = parseMapping(line)
    if (mapping && mapping.host.toLowerCase() === host.toLowerCase()) {
      replacedLines.push(line)
      continue
    }
    kept.push(line)
  }

  const trimmed = trimTrailingBlankLines(kept)
  const lines = [
    ...trimmed,
    ...(trimmed.length > 0 ? [''] : []),
    BLOCK_BEGIN,
    ip + ' ' + host,
    BLOCK_END,
  ]
  const next = joinLines(lines, hasBom, eol, true)
  return {
    content: next,
    changed: next !== content,
    replacedLines,
    removedBlocksIps: stripped.removedBlocksIps,
    hadManagedBlock: stripped.hadManagedBlock,
  }
}

/** Remove every managed block. Other lines are preserved verbatim. */
export function removePin(content) {
  const { hasBom, body, eol } = analyze(content)
  const rawLines = body.split(/\r?\n/)
  const stripped = stripManagedBlocks(rawLines)
  const trimmed = trimTrailingBlankLines(stripped.out)
  const next = joinLines(trimmed, hasBom, eol, trimmed.length > 0)
  return {
    content: next,
    changed: next !== content,
    removedLines: stripped.removedLines,
    removedBlocksIps: stripped.removedBlocksIps,
    hadManagedBlock: stripped.hadManagedBlock,
  }
}

/** Return the mapping inside the first managed block, or null when there is none. */
export function findManagedPin(content) {
  const { body } = analyze(content)
  const stripped = stripManagedBlocks(body.split(/\r?\n/))
  return stripped.removedBlocksIps.length > 0 ? stripped.removedBlocksIps[0] : null
}
