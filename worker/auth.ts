// worker/auth.ts — Better Auth (D1) com compatibilidade para hashes bcrypt legados
import { betterAuth } from 'better-auth'
import { bearer } from 'better-auth/plugins'
import { hashPassword, verifyPassword } from 'better-auth/crypto'
import bcrypt from 'bcryptjs'
import type { Env } from './env'

async function sendEmail(env: Env, to: string, subject: string, text: string): Promise<void> {
  if (!env.RESEND_API_KEY) {
    console.log(`[email:sem provedor] para=${to} assunto="${subject}"\n${text}`)
    return
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.RESEND_FROM || 'Fin <onboarding@resend.dev>', to, subject, text }),
  })
  if (!res.ok) console.error('Falha ao enviar e-mail (Resend):', res.status, await res.text())
}

export function isLocalDevRequest(reqUrl: string): boolean {
  try {
    const { hostname } = new URL(reqUrl)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  } catch {
    return false
  }
}

/** Verifica se a origem pertence à rede Tailscale (100.64.0.0/10 ou *.ts.net) ou LAN/localhost */
export function isTailscaleOrLanOrigin(originUrl: string): boolean {
  try {
    const { protocol, hostname } = new URL(originUrl)
    if (protocol !== 'http:' && protocol !== 'https:') return false
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true
    if (hostname.endsWith('.ts.net')) return true

    // IPv4: Tailscale CGNAT (100.64.0.0/10) ou LAN privada (192.168.0.0/16, 10.0.0.0/8)
    const parts = hostname.split('.').map(Number)
    if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      const [a, b] = parts
      if (a === 100 && b >= 64 && b <= 127) return true
      if (a === 192 && b === 168) return true
      if (a === 10) return true
    }
    return false
  } catch {
    return false
  }
}

export function createAuth(env: Env, request?: Request) {
  const origin = request ? new URL(request.url).origin : undefined
  const reqOrigin = request?.headers.get('origin') || undefined
  const trusted = (env.TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  // Em Worker local (wrangler dev), permite acesso via Tailscale (100.64.0.0/10, *.ts.net) e LAN
  const devTailscaleOrigins =
    request && reqOrigin && isLocalDevRequest(request.url) && isTailscaleOrLanOrigin(reqOrigin)
      ? [reqOrigin]
      : []

  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL || origin,
    basePath: '/api/auth',
    plugins: [bearer({ requireSignature: true })],
    trustedOrigins: [
      ...(origin ? [origin] : []),
      ...devTailscaleOrigins,
      'http://localhost:5444',
      'https://localhost',
      'http://localhost',
      'capacitor://localhost',
      ...trusted,
    ],
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      password: {
        hash: (password) => hashPassword(password),
        // Aceita hashes bcrypt ($2a/$2b) legados e scrypt (padrão Better Auth)
        verify: async ({ hash, password }) =>
          hash.startsWith('$2') ? bcrypt.compare(password, hash) : verifyPassword({ hash, password }),
      },
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(env, user.email, 'Redefinição de senha — Fin', `Para redefinir sua senha, acesse:\n${url}`)
      },
    },
    user: { fields: {} },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5,
        strategy: 'compact',
      },
    },
    advanced: { database: { generateId: () => crypto.randomUUID() } },
  })
}

export type Auth = ReturnType<typeof createAuth>
