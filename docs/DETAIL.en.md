# OpenDesign gateway netfix (dsh-opendesign-netfix)

A Host-only DeepSeek Harness plugin for Windows that keeps `amr-link.open-design.ai` on a healthy Cloudflare edge IP.

## Install from GitHub
In DSH open **Plugins → Add plugin** and enter either address below, then click Install:
- HTTPS (preferred): `https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH (fallback when HTTPS stalls): `git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- Pin a release (example): `https://github.com/dikt-dev/dsh-opendesign-netfix#v1.0.0`

The install-source mirror selector only applies to npm package names; a GitHub address is fetched directly from GitHub. Retry on network errors, or use the SSH address (the `git+ssh://` prefix is required; pnpm rejects the scp-style `git@github.com:...` form) after adding the computer's SSH public key to GitHub. The shorthand `github:dikt-dev/dsh-opendesign-netfix` also works. You can also download this repository and select the local plugin directory in the same dialog.

## What it does
- On startup and every `refreshMinutes`, resolves the domain's A records (plus optional `preferredIp`).
- Probes each candidate concurrently with `HTTPS GET /v1/models` pinned to that IP (SNI and certificate checks stay on; no API key is sent). Any HTTP status such as 401 proves the edge is reachable.
- Prefers `preferredIp` when healthy, otherwise picks the fastest healthy candidate. When none respond it keeps the current mapping and logs a warning.
- Only when the choice changes, rewrites its managed block in `C:\Windows\System32\drivers\etc\hosts`:

  ```text
  # >>> dsh-opendesign-netfix >>>
  104.21.45.58 amr-link.open-design.ai
  # <<< dsh-opendesign-netfix <<<
  ```

  then runs `ipconfig /flushdns`. The original hosts file is backed up once to `%DSH_HOME%\opendesign-netfix\hosts-original.backup`.
- On disable/uninstall (`restoreOnDisable: true`) removes its block and flushes DNS.

## Requirements and limits
- Windows only. Writing the system hosts file requires DSH to run elevated. Without permission the plugin logs an actionable warning (run as administrator or add the suggested line manually) and keeps retrying on later refreshes.
- Existing unmanaged mappings for the same hostname are replaced and logged; other entries are untouched.
- If the plugin is removed while DSH is not running, delete the three marked lines manually and run `ipconfig /flushdns`.

## Configuration
| Key | Default | Description |
| --- | --- | --- |
| `preferredIp` | `""` | Optional IPv4 to prefer; falls back to another healthy candidate when unreachable. |
| `refreshMinutes` | `30` | Periodic re-probe interval in minutes; `0` probes only at startup. |
| `probeTimeoutMs` | `5000` | Per-IP probe timeout, 1000–30000 ms. |
| `dryRun` | `false` | Probe and log only; never modify hosts or clean up. |
| `restoreOnDisable` | `true` | Remove the managed block when the plugin is disposed. |
