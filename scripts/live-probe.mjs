import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_PROBE_PATH,
  resolveCandidates,
  probeIp,
  chooseBest,
} from '../lib/probe.js'

const host = DEFAULT_HOST
const timeoutMs = Number(process.argv[2]) || 8000
const { candidates, dnsError } = await resolveCandidates(host)
console.log('host=' + host + ' dnsError=' + (dnsError || 'none'))
console.log('candidates=' + candidates.join(', '))
const results = await Promise.all(candidates.map((ip) => probeIp({
  host,
  ip,
  port: DEFAULT_PORT,
  path: DEFAULT_PROBE_PATH,
  timeoutMs,
})))
for (const r of results) {
  console.log(r.ip + ': ' + (r.ok ? 'OK' : 'FAIL') + ' status=' + (r.status ?? '-') + ' ms=' + r.ms + (r.error ? ' error=' + r.error : ''))
}
const best = chooseBest(results)
console.log('chosen: ' + (best ? best.ip + ' (' + best.ms + 'ms)' : 'none'))
if (!best) process.exitCode = 1
