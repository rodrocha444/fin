// worker/index.ts — Entrada do Worker: Better Auth + API de dados (D1) + sync Pro + backups (R2) + assets SPA
import { Hono } from 'hono'
import { createAuth, isLocalDevRequest, isTailscaleOrLanOrigin } from './auth'
import { runBootstrap, runQuery, type QuerySpec } from './db'
import { runSyncPull, runSyncPush, type SyncPushItem } from './sync'
import { getUserPlan, type UserPlanInfo } from './plan'
import { BackupCooldownError, backupAllUsers, listBackups, markUserDataChanged, saveBackup } from './backups'
import type { Env } from './env'

type Vars = {
  userId: string
  userEmail: string
  userName: string
  plan: UserPlanInfo
}
const app = new Hono<{ Bindings: Env; Variables: Vars }>()

const MAX_SYNC_BODY_BYTES = 2 * 1024 * 1024 // 2 MB
const NATIVE_ORIGINS = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost', 'http://localhost:5444'])

function isAllowedCorsOrigin(reqOrigin: string | undefined, env: Env, reqUrl: string): boolean {
  if (!reqOrigin) return false
  if (NATIVE_ORIGINS.has(reqOrigin)) return true
  if (reqOrigin === new URL(reqUrl).origin) return true
  if (isLocalDevRequest(reqUrl) && isTailscaleOrLanOrigin(reqOrigin)) return true
  const trusted = (env.TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return trusted.includes(reqOrigin)
}

// CORS seguro para WebViews nativas (Capacitor Android/iOS) + headers anti-cache em /api/*
app.use('/api/*', async (c, next) => {
  const reqOrigin = c.req.header('origin')
  const allowOrigin = isAllowedCorsOrigin(reqOrigin, c.env, c.req.url) ? reqOrigin! : null

  if (allowOrigin) {
    c.header('Access-Control-Allow-Origin', allowOrigin)
    c.header('Access-Control-Allow-Credentials', 'true')
    c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-App-Language')
    c.header('Access-Control-Expose-Headers', 'set-auth-token')
    c.header('Vary', 'Origin')
  }

  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204)
  }

  await next()
  if (!c.res.headers.has('Cache-Control')) {
    c.res.headers.set('Cache-Control', 'no-store')
  }
  c.res.headers.set('X-Content-Type-Options', 'nosniff')
  if (allowOrigin && !c.res.headers.has('Access-Control-Allow-Origin')) {
    c.res.headers.set('Access-Control-Allow-Origin', allowOrigin)
    c.res.headers.set('Access-Control-Allow-Credentials', 'true')
    c.res.headers.set('Vary', 'Origin')
  }
})

app.all('/api/auth/*', (c) => createAuth(c.env, c.req.raw).handler(c.req.raw))

// ── Middlewares de autenticação e plano ─────────────────────
async function requireUser(c: any, next: () => Promise<void>) {
  const session = await createAuth(c.env, c.req.raw).api.getSession({ headers: c.req.raw.headers })
  if (!session?.user) return c.json({ data: null, error: { message: 'Não autenticado', code: 'UNAUTHENTICATED' } }, 401)
  c.set('userId', session.user.id)
  c.set('userEmail', session.user.email ?? '')
  c.set('userName', session.user.name ?? '')
  await next()
}

async function requirePro(c: any, next: () => Promise<void>) {
  const plan = await getUserPlan(c.env.DB, c.get('userId'))
  c.set('plan', plan)
  if (!plan.isPro) {
    return c.json(
      { data: null, error: { message: 'Recurso exclusivo do plano Pro.', code: 'PRO_REQUIRED' } },
      403
    )
  }
  await next()
}

function runInBackground(c: { executionCtx?: ExecutionContext }, task: Promise<unknown>): void {
  try {
    c.executionCtx?.waitUntil(task)
  } catch {
    void task
  }
}

function isValidUserBackupKey(key: string, userId: string): boolean {
  if (!key.startsWith(`backups/${userId}/`)) return false
  if (key.includes('..')) return false
  const filename = key.slice(`backups/${userId}/`.length)
  return /^[A-Za-z0-9._-]+\.json$/.test(filename)
}

// ── Rotas protegidas ────────────────────────────────────────
app.use('/api/me', requireUser)
// Todas as rotas de persistência em nuvem exigem Plano Pro (evita bypass por rotas legadas)
app.use('/api/db', requireUser, requirePro)
app.use('/api/bootstrap', requireUser, requirePro)
app.use('/api/sync/*', requireUser, requirePro)
app.use('/api/backups/*', requireUser, requirePro)
app.use('/api/backups', requireUser, requirePro)

app.get('/api/me', async (c) => {
  const plan = await getUserPlan(c.env.DB, c.get('userId'))
  return c.json({
    user: {
      id: c.get('userId'),
      email: c.get('userEmail'),
      name: c.get('userName'),
    },
    ...plan,
  })
})

app.post('/api/sync/push', async (c) => {
  const contentLength = Number(c.req.header('content-length') ?? 0)
  if (contentLength > MAX_SYNC_BODY_BYTES) {
    return c.json(
      { serverTime: new Date().toISOString(), applied: 0, error: { message: 'Payload excede 2 MB.', code: 'PAYLOAD_TOO_LARGE' } },
      413
    )
  }
  const rawText = await c.req.text()
  if (rawText.length > MAX_SYNC_BODY_BYTES) {
    return c.json(
      { serverTime: new Date().toISOString(), applied: 0, error: { message: 'Payload excede 2 MB.', code: 'PAYLOAD_TOO_LARGE' } },
      413
    )
  }

  let body: { items?: SyncPushItem[] }
  try {
    body = JSON.parse(rawText) as { items?: SyncPushItem[] }
  } catch {
    return c.json(
      { serverTime: new Date().toISOString(), applied: 0, error: { message: 'JSON inválido.', code: 'BAD_JSON' } },
      400
    )
  }

  const result = await runSyncPush(c.env.DB, c.get('userId'), body.items ?? [])
  if (!result.error && result.applied > 0) {
    runInBackground(c, markUserDataChanged(c.env.DB, c.get('userId'), result.serverTime))
  }
  return c.json(result, result.error?.code === 'BATCH_TOO_LARGE' ? 400 : 200)
})

app.get('/api/sync/pull', async (c) => {
  const since = c.req.query('since')
  const offset = Number(c.req.query('offset') ?? 0)
  return c.json(await runSyncPull(c.env.DB, c.get('userId'), since, offset))
})

app.get('/api/bootstrap', async (c) => {
  return c.json(await runBootstrap(c.env.DB, c.get('userId')))
})

app.post('/api/db', async (c) => {
  const spec = (await c.req.json()) as QuerySpec
  const result = await runQuery(c.env.DB, spec, c.get('userId'))
  if (!result.error && spec.op !== 'select') {
    runInBackground(c, markUserDataChanged(c.env.DB, c.get('userId')))
  }
  return c.json(result)
})

app.get('/api/backups', async (c) => c.json(await listBackups(c.env, c.get('userId'))))

app.post('/api/backups', async (c) => {
  try {
    const key = await saveBackup(c.env, c.get('userId'), 'manual')
    return c.json({ key })
  } catch (err) {
    if (err instanceof BackupCooldownError) {
      return c.json({ error: err.message, code: 'RATE_LIMITED' }, 429)
    }
    throw err
  }
})

app.get('/api/backups/download', async (c) => {
  const key = c.req.query('key') ?? ''
  const userId = c.get('userId')
  if (!isValidUserBackupKey(key, userId)) return c.json({ error: 'Não encontrado' }, 404)
  const obj = await c.env.BACKUPS.get(key)
  if (!obj) return c.json({ error: 'Não encontrado' }, 404)
  const filename = key.split('/').pop() ?? 'fin-backup.json'
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  })
})

app.delete('/api/backups', async (c) => {
  const key = c.req.query('key') ?? ''
  if (!isValidUserBackupKey(key, c.get('userId'))) return c.json({ error: 'Não encontrado' }, 404)
  await c.env.BACKUPS.delete(key)
  return c.json({ ok: true })
})

app.get('/api/health', (c) => c.json({ ok: true }))
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

// Assets ausentes retornam 404 real (nunca index.html com text/html); demais rotas servem a SPA
app.all('*', (c) => {
  const { pathname } = new URL(c.req.url)
  if (pathname.startsWith('/assets/') || /\.(?:js|mjs|css|map|ico|png|svg|webp|woff2?)$/i.test(pathname)) {
    return c.text('Not found', 404)
  }
  const indexUrl = new URL('/index.html', c.req.url)
  return c.env.ASSETS.fetch(new Request(indexUrl, c.req.raw))
})

export default {
  fetch: app.fetch,
  scheduled: (_event: ScheduledController, env: Env, ctx: ExecutionContext) => {
    ctx.waitUntil(backupAllUsers(env))
  },
}
