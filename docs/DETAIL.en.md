# OpenDesign gateway netfix (dsh-opendesign-netfix)

> **DeepSeek Harness (DSH) plugin** — Host-only, for Windows and Linux.

A DeepSeek Harness (DSH) Host plugin that keeps `amr-link.open-design.ai` on a healthy Cloudflare edge IP by managing a block in the system hosts file (Windows or Linux).

## Install from GitHub
In DSH open **Plugins → Add plugin** and enter either address below, then click Install:
- HTTPS (preferred): `https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH (fallback when HTTPS stalls): `git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- Pin a release: `https://github.com/dikt-dev/dsh-opendesign-netfix#v1.1.1`
- Compatible with DeepSeek Harness `0.3.0-rc.4` and later 0.3.x releases (`engines.dsh: ^0.3.0-rc.4`).

The install-source mirror selector only applies to npm package names; a GitHub address is fetched directly from GitHub. Retry on network errors, or use the SSH address (the `git+ssh://` prefix is required; pnpm rejects the scp-style `git@github.com:...` form) after adding the computer's SSH public key to GitHub. The shorthand `github:dikt-dev/dsh-opendesign-netfix` also works. You can also download this repository and select the local plugin directory in the same dialog.

## What it does
- On startup and every `refreshMinutes`, resolves the domain's A records (plus optional `preferredIp`).
- Probes each candidate concurrently with `HTTPS GET /v1/models` pinned to that IP (SNI and certificate checks stay on; no API key is sent). Any HTTP status such as 401 proves the edge is reachable.
- Prefers `preferredIp` when healthy, otherwise picks the fastest healthy candidate. When none respond it keeps the current mapping and logs a warning.
- Only when the choice changes, rewrites its managed block in the platform hosts file (`C:\Windows\System32\drivers\etc\hosts` on Windows, `/etc/hosts` on Linux):

  ```text
  # >>> dsh-opendesign-netfix >>>
  104.21.45.58 amr-link.open-design.ai
  # <<< dsh-opendesign-netfix <<<
  ```

  On Windows it then runs `ipconfig /flushdns`; Linux needs no flush (Node/glibc read `/etc/hosts` directly through nsswitch `files`). The original hosts file is backed up once to `$DSH_HOME/opendesign-netfix/hosts-original.backup` (or `~/.dsh/opendesign-netfix/hosts-original.backup`).
- On disable/uninstall (`restoreOnDisable: true`) removes its block (and flushes DNS on Windows).

## Platforms and permissions
- **Windows and Linux** are supported. Other platforms (including macOS) are left untouched and only get a warning.
- **Windows**: writing the hosts file requires DSH to run elevated. Without permission the plugin logs an actionable warning (run as administrator or add the suggested line manually) and keeps retrying on later refreshes.
- **Linux**: writing `/etc/hosts` requires root or equivalent write access.
  - If DSH can write `/etc/hosts`, the plugin behaves as on Windows: probe, pin, re-probe periodically, clean up on dispose.
  - If DSH runs as a normal user, the plugin logs the absolute path of a bundled helper: `sudo node "<plugin>/lib/cli.js" apply`. The helper also supports `remove`, `status`, `probe`, plus `--preferred <ip>`, `--timeout <ms>`, `--dry-run` and `--ip <ipv4>`. It never escalates privileges by itself.
  - Manual alternative: `echo '<ip> amr-link.open-design.ai' | sudo tee -a /etc/hosts`, or delete the three marked lines. Verify with `getent hosts amr-link.open-design.ai`. Inside WSL the file edited is the WSL distribution's `/etc/hosts`, which may be regenerated on restart — run `apply` again.
- Existing unmanaged mappings for the same hostname are replaced and logged; other entries are untouched.
- If the plugin is removed while DSH is not running, delete the three marked lines manually (and run `ipconfig /flushdns` on Windows).

## Configuration
| Key | Default | Description |
| --- | --- | --- |
| `preferredIp` | `""` | Optional IPv4 to prefer; falls back to another healthy candidate when unreachable. |
| `refreshMinutes` | `30` | Periodic re-probe interval in minutes; `0` probes only at startup. |
| `probeTimeoutMs` | `5000` | Per-IP probe timeout, 1000–30000 ms. |
| `dryRun` | `false` | Probe and log only; never modify hosts or clean up. |
| `restoreOnDisable` | `true` | Remove the managed block when the plugin is disposed. |
