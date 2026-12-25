# OpenDesign gateway netfix (dsh-opendesign-netfix)

> **DeepSeek Harness (DSH) plugin** — Host + Web settings page, for Windows and Linux.

A DeepSeek Harness (DSH) plugin that probes available Cloudflare edge nodes for `amr-link.open-design.ai`, shows each node’s health and latency on a settings page, lets you pick a preferred node, and pins the domain through the system hosts file.

## Install from GitHub
In DSH open **Plugins → Add plugin** and enter either address below, then click Install:
- HTTPS (preferred): `https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH (fallback when HTTPS stalls): `git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- Pin a release: `https://github.com/dikt-dev/dsh-opendesign-netfix#v1.3.0`
- Compatible with DeepSeek Harness `0.3.0-rc.4` and later 0.3.x releases (`engines.dsh: ^0.3.0-rc.4`).

Reload the DSH page after installing or updating so the new Client module loads. You can also download this repository or the Release tarball and pick it in the Add plugin dialog.

## Node selection page (Settings → OpenDesign network)
- Entry: DSH **Settings → OpenDesign network**.
- Shows: currently pinned hosts IP, selection mode (user preferred / config preferred / automatic fastest), last probe time and auto re-probe interval.
- Candidates are merged in order: preferred IP (page choice or config `preferredIp`), manually added candidates, then multi-source DNS results — the system resolver (`dns.resolve4`), public UDP resolvers (default `223.5.5.5`, `119.29.29.29`, `8.8.8.8`, `1.1.1.1`) and DoH JSON endpoints (default `dns.alidns.com`, `doh.pub`, `cloudflare-dns.com`, `dns.google`). All sources run concurrently with their own timeout (`dnsTimeoutMs`, default 2500 ms) and failures never block the others. If fewer than two distinct DNS addresses remain, the OS resolver (`dns.lookup`) is tried; only if still fewer than two are found are the two known historical Cloudflare edges (`104.21.45.58`, `172.67.210.105`) appended. Candidates are capped at 16. Each row shows the IP, healthy/unavailable badge, probe latency, HTTP status, failure reason, source labels and badges for Fastest / Preferred / Pinned / Manual; manual rows also have a Remove button. Every candidate — including historical and manual ones — must pass the pinned-IP HTTPS probe before it can be chosen.
- Actions: **Probe again** runs a new concurrent probe (3 second cooldown); **Refresh status** only re-reads state and the current hosts pin; clicking a healthy node’s radio saves it as preferred and tries to write hosts immediately; **Clear my choice** appears only when a user selection is saved. Unavailable nodes are disabled and cannot be selected.
- **Manual add**: the “Add a node manually” form below the list takes a public IPv4 address and a **Test and add** button. The Host first runs a live pinned HTTPS probe; only a reachable address is persisted to `custom-candidates.json` (at most 10 entries) and the candidates are re-probed. Invalid, private/loopback/reserved, duplicate, over-limit or unreachable addresses return explicit errors and are not saved. The button is disabled with a “Testing…” spinner while the request runs. Removing a manual row deletes it; if it was the preferred node the choice is cleared and the best remaining node is selected again.
- **Source diagnostics**: a collapsible “Candidate discovery diagnostics” panel below the list shows each source (system DNS, OS lookup, UDP DNS server, DoH host) with success/failure, latency, returned IPs or error code, plus an ok/total summary. CLI `probe` and `scripts/live-probe.mjs` print the same details.
- Fallback: a healthy preferred node is always used, even if it is not the fastest. If it is unavailable, the fastest healthy node is used temporarily, the page shows a fallback notice, the saved choice is kept, and the pin switches back automatically when the preferred node recovers. If all nodes are unavailable or there are no candidates, the existing hosts mapping is kept and the page explains why.
- Permission notice: when this DSH process cannot write hosts (`writable=false` or the latest write failed), a banner at the top shows the plugin directory, `cli.js` path, hosts path, selection file path, and copyable `apply` / `remove` commands (`sudo` on Linux; on Windows it asks for an elevated terminal). If hosts already contains the effective pin (for example written by the sudo helper), the banner notes that the pinned IP is already active. Even with write permission, the collapsed “Plugin directory and command line” section at the bottom lists the same paths and commands.
- The page only talks to the Host through same-origin routes `/api/opendesign-netfix/status|probe|select|candidates|candidates/remove`. It never reads or writes files directly, never accesses the external network itself, and never executes commands.
- Saved choice: `$DSH_HOME/opendesign-netfix/selection.json`; manual candidates: `$DSH_HOME/opendesign-netfix/custom-candidates.json` (fallback `~/.dsh/opendesign-netfix/`; on Windows `%DSH_HOME%\opendesign-netfix\`). Precedence: **page choice > config `preferredIp` > automatic fastest**. A missing or corrupt file is ignored with a warning and auto mode keeps working.

## What it does
- On startup, every `refreshMinutes`, and whenever the page triggers **Probe again**, resolves the domain’s A records plus the preferred IP from the saved choice or config.
- Probes each candidate concurrently with `HTTPS GET /v1/models` pinned to that IP (SNI and certificate checks stay on; no API key is sent). Any HTTP status such as 401 proves the edge is reachable.
- Uses the preferred node when healthy, otherwise the fastest healthy candidate; when none respond it keeps the existing mapping and logs a warning.
- Only when the result changes, rewrites its managed block in the platform hosts file (`C:\Windows\System32\drivers\etc\hosts` on Windows, `/etc/hosts` on Linux):

  ```text
  # >>> dsh-opendesign-netfix >>>
  104.21.45.58 amr-link.open-design.ai
  # <<< dsh-opendesign-netfix <<<
  ```

  On Windows it then runs `ipconfig /flushdns`; Linux needs no flush. The original hosts file is backed up once to `$DSH_HOME/opendesign-netfix/hosts-original.backup` (or `~/.dsh/opendesign-netfix/hosts-original.backup`).
- On disable/uninstall (`restoreOnDisable: true`) removes its block (and flushes DNS on Windows).

## Platforms and permissions
- **Windows and Linux** are supported. Other platforms (including macOS) are left untouched and only get a warning.
- **Windows**: writing the hosts file requires DSH to run elevated. Without permission the plugin still serves the page with the permission banner and copyable commands, and logs an actionable warning.
- **Linux**: writing `/etc/hosts` requires root or equivalent write access.
  - If DSH can write `/etc/hosts`, the plugin behaves as on Windows: probe, pin, re-probe periodically, clean up on dispose.
  - If DSH runs as a normal user, the plugin logs the bundled helper command `sudo node '<plugin>/lib/cli.js' apply --selection-file '<selection file>'`, and the settings page shows the complete copyable command. The helper also supports `remove`, `status`, `probe`, plus `--preferred <ip>`, `--timeout <ms>`, `--dry-run`, `--ip <ipv4>` and `--selection-file <path>`. It never escalates privileges by itself.
  - Manual alternative: `echo '<ip> amr-link.open-design.ai' | sudo tee -a /etc/hosts`, or delete the three marked lines. Verify with `getent hosts amr-link.open-design.ai`. Inside WSL the file edited is the WSL distribution's `/etc/hosts`, which may be regenerated on restart — run `apply` again.
- Existing unmanaged mappings for the same hostname are replaced and logged; other entries are untouched.
- If the plugin is removed while DSH is not running, delete the three marked lines manually (and run `ipconfig /flushdns` on Windows).

## Configuration
| Key | Default | Description |
| --- | --- | --- |
| `preferredIp` | `""` | Optional IPv4 from config; used when the page has no saved user choice, with fallback to the fastest healthy node. |
| `refreshMinutes` | `30` | Periodic re-probe interval in minutes; `0` probes only at startup. |
| `probeTimeoutMs` | `5000` | Per-IP probe timeout, 1000–30000 ms. |
| `dnsServers` | `["223.5.5.5", "119.29.29.29", "8.8.8.8", "1.1.1.1"]` | Public UDP DNS resolvers (valid IP strings; `[]` disables). |
| `dohEndpoints` | AliDNS / DNSPod / Cloudflare / Google URLs | DoH JSON endpoints (array of `https://` URLs; `[]` disables). |
| `dnsTimeoutMs` | `2500` | Timeout for each DNS/DoH source, 500–10000 ms (sources run concurrently). |
| `dryRun` | `false` | Probe and log only; never modify hosts or clean up. |
| `restoreOnDisable` | `true` | Remove the managed block when the plugin is disposed. |

## Troubleshooting
- Check that the hosts backup exists (path above) to confirm a successful write.
- After the managed block is present, Linux `getent hosts amr-link.open-design.ai` (or Windows `nslookup amr-link.open-design.ai`) should return only the pinned IP.
- Run the helper with `status --selection-file '<selection file>'` to inspect the pin and saved choice, or `probe` for raw probe output; the settings page shows the same information.
- If the page reports that plugin status cannot be loaded: confirm DSH is `0.3.x`, the plugin is enabled, and the page was refreshed. When Host routes are unavailable, core hosts pinning still works and the log records a degradation warning.
- Unreachable DoH/UDP sources are expected on some networks: “Candidate discovery diagnostics” marks the failure while the other sources and the system resolver keep working. Adjust or clear `dnsServers` / `dohEndpoints` in the config if needed.
- For temporary diagnosis set `dryRun` to `true`, or set `preferredIp` in config (effective when no page choice is saved).
