// worker/index.ts — Entrada do Worker: Better Auth + API de dados (D1) + backups (R2) + assets SPA
import { Hono } from 'hono'
import { createAuth } from './auth'
import { runBootstrap, runQuery, type QuerySpec } from './db'
import { backupAllUsers, listBackups, saveBackup } from './backups'
import type { Env } from './env'

type Vars = { userId: string }
const app = new Hono<{ Bindings: Env; Variables: Vars }>()

app.all('/api/auth/*', (c) => createAuth(c.env, c.req.raw).handler(c.req.raw))

// ── Rotas protegidas ────────────────────────────────────────
app.use('/api/db', async (c, next) => requireUser(c, next))
app.use('/api/bootstrap', async (c, next) => requireUser(c, next))
app.use('/api/backups/*', async (c, next) => requireUser(c, next))
app.use('/api/backups', async (c, next) => requireUser(c, next))

async function requireUser(c: any, next: () => Promise<void>) {
  const session = await createAuth(c.env, c.req.raw).api.getSession({ headers: c.req.raw.headers })
  if (!session?.user) return c.json({ data: null, error: { message: 'Não autenticado', code: 'UNAUTHENTICATED' } }, 401)
  c.set('userId', session.user.id)
  await next()
}

app.get('/api/bootstrap', async (c) => {
  return c.json(await runBootstrap(c.env.DB, c.get('userId')))
})

app.post('/api/db', async (c) => {
  const spec = (await c.req.json()) as QuerySpec
  return c.json(await runQuery(c.env.DB, spec, c.get('userId')))
})

app.get('/api/backups', async (c) => c.json(await listBackups(c.env, c.get('userId'))))

app.post('/api/backups', async (c) => {
  const key = await saveBackup(c.env, c.get('userId'), 'manual')
  return c.json({ key })
})

app.get('/api/backups/download', async (c) => {
  const key = c.req.query('key') ?? ''
  if (!key.startsWith(`backups/${c.get('userId')}/`)) return c.json({ error: 'Não encontrado' }, 404)
  const obj = await c.env.BACKUPS.get(key)
  if (!obj) return c.json({ error: 'Não encontrado' }, 404)
  return new Response(obj.body, { headers: { 'Content-Type': 'application/json' } })
})

app.delete('/api/backups', async (c) => {
  const key = c.req.query('key') ?? ''
  if (!key.startsWith(`backups/${c.get('userId')}/`)) return c.json({ error: 'Não encontrado' }, 404)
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
