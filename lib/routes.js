/**
 * Same-origin HTTP routes that back the settings page. They are registered on
 * the DSH connection service (ctx.connection.fetch.register), following the
 * pattern used by other DSH UI plugins. Responses never include secrets and
 * never accept arbitrary filesystem paths or commands from the browser.
 */
import { isValidIPv4 } from './probe.js'

export const API_PREFIX = '/api/opendesign-netfix'
export const PROBE_COOLDOWN_MS = 3000

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/**
 * Build the route handlers around a service instance. Exported separately so
 * tests can drive them with plain Request objects and no Cordis runtime.
 */
export function createHandlers(service, { warn = () => {}, now = Date.now } = {}) {
  let lastProbeRequestAt = -Infinity

  return {
    async status() {
      return jsonResponse(service.status())
    },

    async probe() {
      const at = now()
      if (at - lastProbeRequestAt < PROBE_COOLDOWN_MS) {
        return jsonResponse({ error: 'RATE_LIMITED', message: '探测过于频繁，请稍候再试', status: service.status() }, 429)
      }
      lastProbeRequestAt = at
      await service.refresh('manual')
      return jsonResponse({ ok: true, status: service.status() })
    },

    async select(request) {
      let body
      try {
        body = await request.json()
      } catch {
        return jsonResponse({ error: 'BAD_JSON', message: '请求体不是合法 JSON' }, 400)
      }
      if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.prototype.hasOwnProperty.call(body, 'ip')) {
        return jsonResponse({ error: 'BAD_REQUEST', message: '请求体必须包含 ip 字段（IPv4 或 null）' }, 400)
      }
      let ip
      if (body.ip === null) ip = null
      else if (typeof body.ip === 'string' && isValidIPv4(body.ip.trim())) ip = body.ip.trim()
      else return jsonResponse({ error: 'INVALID_IP', message: 'ip 必须是合法的 IPv4 地址或 null' }, 400)

      try {
        const result = await service.select(ip)
        if (!result.ok) {
          return jsonResponse({ error: result.code || 'SELECT_FAILED', message: result.message || '选择失败', status: result.status || service.status() }, result.httpStatus || 409)
        }
        return jsonResponse({
          ok: true,
          saved: true,
          applied: result.applied !== false,
          message: result.message || '',
          status: result.status || service.status(),
        })
      } catch (error) {
        warn('select failed: ' + ((error && error.message) || error))
        const detail = error && error.code ? error.code + (error.message ? ': ' + error.message : '') : ((error && error.message) || '未知错误')
        return jsonResponse({ error: 'SAVE_FAILED', message: '保存选择失败：' + detail, status: service.status() }, 500)
      }
    },

    async addCandidate(request) {
      let body
      try {
        body = await request.json()
      } catch {
        return jsonResponse({ error: 'BAD_JSON', message: '请求体不是合法 JSON' }, 400)
      }
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.ip !== 'string') {
        return jsonResponse({ error: 'INVALID_IP', message: '请求体必须包含字符串 ip 字段（IPv4 地址）' }, 400)
      }
      try {
        const result = await service.addCandidate(body.ip.trim())
        if (!result.ok) {
          return jsonResponse({ error: result.code || 'ADD_FAILED', message: result.message || '添加失败', status: result.status || service.status(), probe: result.probe || null }, result.httpStatus || 409)
        }
        return jsonResponse({ ok: true, status: result.status || service.status(), probe: result.probe || null })
      } catch (error) {
        warn('add candidate failed: ' + ((error && error.message) || error))
        const detail = error && error.code ? error.code + (error.message ? ': ' + error.message : '') : ((error && error.message) || '未知错误')
        return jsonResponse({ error: 'SAVE_FAILED', message: '保存候选失败：' + detail, status: service.status() }, 500)
      }
    },

    async removeCandidate(request) {
      let body
      try {
        body = await request.json()
      } catch {
        return jsonResponse({ error: 'BAD_JSON', message: '请求体不是合法 JSON' }, 400)
      }
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.ip !== 'string') {
        return jsonResponse({ error: 'INVALID_IP', message: '请求体必须包含字符串 ip 字段（IPv4 地址）' }, 400)
      }
      try {
        const result = await service.removeCandidate(body.ip.trim())
        if (!result.ok) {
          return jsonResponse({ error: result.code || 'REMOVE_FAILED', message: result.message || '移除失败', status: result.status || service.status() }, result.httpStatus || 404)
        }
        return jsonResponse({ ok: true, clearedSelection: result.clearedSelection === true, status: result.status || service.status() })
      } catch (error) {
        warn('remove candidate failed: ' + ((error && error.message) || error))
        const detail = error && error.code ? error.code + (error.message ? ': ' + error.message : '') : ((error && error.message) || '未知错误')
        return jsonResponse({ error: 'REMOVE_FAILED', message: '移除候选失败：' + detail, status: service.status() }, 500)
      }
    },
  }
}

/**
 * Register the routes on the optional connection service. Core hosts pinning
 * is independent of this: when the service or its fetch registry is missing
 * the plugin keeps working and the page simply cannot reach its Host API.
 */
export function registerRoutes(ctx, service, { warn = () => {} } = {}) {
  const handlers = createHandlers(service, { warn })
  const routes = [
    { path: API_PREFIX + '/status', methods: ['GET'], fetch: handlers.status, label: 'status route' },
    { path: API_PREFIX + '/probe', methods: ['POST'], fetch: handlers.probe, label: 'probe route' },
    { path: API_PREFIX + '/select', methods: ['POST'], fetch: handlers.select, label: 'select route' },
    { path: API_PREFIX + '/candidates', methods: ['POST'], fetch: handlers.addCandidate, label: 'add candidate route' },
    { path: API_PREFIX + '/candidates/remove', methods: ['POST'], fetch: handlers.removeCandidate, label: 'remove candidate route' },
  ]
  try {
    ctx.inject(['connection'], (cctx) => {
      const conn = cctx.connection
      if (!conn || typeof conn.fetch !== 'object' || typeof conn.fetch.register !== 'function') {
        warn('connection.fetch.register is unavailable; the settings page API is disabled (hosts pinning still works)')
        return
      }
      for (const route of routes) {
        try {
          cctx.effect(() => conn.fetch.register({
            path: route.path,
            methods: route.methods,
            requestBody: 'buffered',
            fetch: async (request) => {
              try {
                return await route.fetch(request)
              } catch (error) {
                warn(route.label + ' failed: ' + ((error && error.message) || error))
                return jsonResponse({ error: 'INTERNAL', message: '插件内部错误，请稍后重试' }, 500)
              }
            },
          }), 'opendesign-netfix: ' + route.label)
        } catch (error) {
          warn(route.label + ' registration failed: ' + ((error && error.message) || error))
        }
      }
      service.setUiAvailable(true)
    })
  } catch (error) {
    warn('cannot register settings page routes: ' + ((error && error.message) || error))
  }
}
