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

export function createAuth(env: Env, request?: Request) {
  const origin = request ? new URL(request.url).origin : undefined
  const trusted = (env.TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL || origin,
    basePath: '/api/auth',
    plugins: [bearer({ requireSignature: true })],
    trustedOrigins: [
      ...(origin ? [origin] : []),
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
