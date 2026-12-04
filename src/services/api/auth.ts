// src/services/api/auth.ts — Serviços de Autenticação (Better Auth no Cloudflare Worker)
import { authClient, type AuthUser, type AuthSession } from '@/services/authClient'
import { getApiBaseUrl, isCloudApiConfigured, setMobileAuthToken } from '@/utils/platform'
import i18n from '@/i18n'

export type AuthChangeEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'PASSWORD_RECOVERY' | 'INITIAL_SESSION'
type Listener = (event: AuthChangeEvent, session: AuthSession | null) => void

const listeners = new Set<Listener>()
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fin_auth') : null

function toSession(data: { user: any; session?: any } | null | undefined): AuthSession | null {
  if (!data?.user) return null
  const u = data.user
  return {
    user: { id: u.id, email: u.email, name: u.name, emailVerified: Boolean(u.emailVerified), image: u.image ?? null },
    expiresAt: data.session?.expiresAt ? new Date(data.session.expiresAt).toISOString() : '',
  }
}

function emit(event: AuthChangeEvent, session: AuthSession | null, broadcast = true) {
  listeners.forEach((l) => l(event, session))
  if (broadcast) channel?.postMessage({ event })
}

// Sincroniza login/logout entre abas
channel?.addEventListener('message', async (e) => {
  const event = e.data?.event as AuthChangeEvent | undefined
  if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return
  emit(event, event === 'SIGNED_IN' ? await getSession() : null, false)
})

function getAuthRedirectUrl(): string {
  const base = getApiBaseUrl() || window.location.origin
  return `${base}/?reset=1`
}

/** Token de recuperação de senha vindo do link de e-mail (?reset=1&token=...) */
let recoveryToken: string | null = null

export function consumeRecoveryTokenFromUrl(): boolean {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  const token = params.get('token')
  if (params.get('reset') !== '1' || !token) return false
  recoveryToken = token
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
  return true
}

export async function signIn(email: string, password: string): Promise<{ user: AuthUser | null; session: AuthSession | null }> {
  const { data, error } = await authClient.signIn.email({ email: email.trim(), password })
  if (error) throw error
  const session = (await getSession()) ?? toSession({ user: data?.user })
  emit('SIGNED_IN', session)
  return { user: session?.user ?? null, session }
}

export async function signUp(
  email: string,
  password: string
): Promise<{ user: AuthUser | null; session: AuthSession | null; needsEmailConfirmation: boolean }> {
  const trimmed = email.trim()
  const { error } = await authClient.signUp.email({ email: trimmed, password, name: trimmed.split('@')[0] })
  if (error) throw error
  const session = await getSession()
  if (session) emit('SIGNED_IN', session)
  return { user: session?.user ?? null, session, needsEmailConfirmation: false }
}

/** Confirmação de e-mail não é exigida; mantido por compatibilidade com a UI */
export async function resendSignUpConfirmation(_email: string): Promise<void> {}

export async function signOut(): Promise<void> {
  try {
    if (isCloudApiConfigured()) {
      await authClient.signOut()
    }
  } finally {
    setMobileAuthToken(null)
  }
  emit('SIGNED_OUT', null)
}

export async function resetPasswordForEmail(email: string): Promise<void> {
  const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: getAuthRedirectUrl() })
  if (error) throw error
}

export async function updatePassword(password: string): Promise<void> {
  if (!recoveryToken) throw new Error('Auth session missing')
  const { error } = await authClient.resetPassword({ newPassword: password, token: recoveryToken })
  if (error) throw error
  recoveryToken = null
}

export async function getSession(): Promise<AuthSession | null> {
  if (!isCloudApiConfigured()) return null
  const { data } = await authClient.getSession()
  return toSession(data as any)
}

export async function getUser(): Promise<AuthUser | null> {
  return (await getSession())?.user ?? null
}

export function onAuthStateChange(callback: Listener) {
  listeners.add(callback)
  return { unsubscribe: () => listeners.delete(callback) }
}

export function notifyPasswordRecovery() {
  emit('PASSWORD_RECOVERY', null, false)
}

/** Traduz mensagens de erro comuns do Better Auth para o idioma ativo */
export function parseAuthErrorMessage(
  err: unknown,
  fallback?: string
): string {
  const resolvedFallback = fallback ?? i18n.t('auth.errors.defaultFallback')
  console.error('Erro na autenticação:', err)
  if (!err || typeof err !== 'object') return i18n.t('auth.errors.unexpected')

  const { message = '', code = '' } = err as { message?: string; code?: string }
  const lower = message.toLowerCase()

  if (code === 'same_password' || lower.includes('new password should be different from the old password')) {
    return i18n.t('auth.errors.samePassword')
  }
  if (message.includes('Invalid login credentials') || code === 'INVALID_EMAIL_OR_PASSWORD' || lower.includes('invalid email or password')) {
    return i18n.t('auth.errors.invalidCredentials')
  }
  if (message.includes('Email not confirmed')) {
    return i18n.t('auth.errors.emailNotConfirmed')
  }
  if (message.includes('User already registered') || code === 'USER_ALREADY_EXISTS' || lower.includes('user already exists')) {
    return i18n.t('auth.errors.userExists')
  }
  if (message.includes('Password should be at least') || lower.includes('password too short') || code === 'PASSWORD_TOO_SHORT') {
    return i18n.t('auth.errors.passwordTooShort')
  }
  if (message.includes('Signups not allowed') || message.includes('Signup is disabled')) {
    return i18n.t('auth.errors.signupDisabled')
  }
  if (message.includes('Unable to validate email address')) {
    return i18n.t('auth.errors.invalidEmail')
  }
  if (lower.includes('auth session missing') || code === 'INVALID_TOKEN' || lower.includes('invalid token')) {
    return i18n.t('auth.errors.invalidToken')
  }
  if (lower.includes('invalid origin') || code === 'INVALID_ORIGIN') {
    return i18n.t('auth.errors.invalidOrigin')
  }
  if (lower.includes('rate limit')) return i18n.t('auth.errors.rateLimit')
  if (
    lower.includes('load failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return i18n.t('auth.errors.networkError')
  }

  return message || resolvedFallback
}
