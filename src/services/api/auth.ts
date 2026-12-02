// src/services/api/auth.ts — Serviços de Autenticação (Better Auth no Cloudflare Worker)
import { authClient, type AuthUser, type AuthSession } from '@/services/authClient'
import { getApiBaseUrl, isCloudApiConfigured, setMobileAuthToken } from '@/utils/platform'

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

/** Traduz mensagens de erro comuns do Better Auth para português */
export function parseAuthErrorMessage(
  err: unknown,
  fallback = 'Falha ao autenticar. Tente novamente.'
): string {
  console.error('Erro na autenticação:', err)
  if (!err || typeof err !== 'object') return 'Ocorreu um erro inesperado.'

  const { message = '', code = '' } = err as { message?: string; code?: string }
  const lower = message.toLowerCase()

  if (code === 'same_password' || lower.includes('new password should be different from the old password')) {
    return 'A nova senha deve ser diferente da senha anterior.'
  }
  if (message.includes('Invalid login credentials') || code === 'INVALID_EMAIL_OR_PASSWORD' || lower.includes('invalid email or password')) return 'E-mail ou senha incorretos.'
  if (message.includes('Email not confirmed')) {
    return 'E-mail ainda não confirmado. Verifique sua caixa de entrada ou reenvie o link abaixo.'
  }
  if (message.includes('User already registered') || code === 'USER_ALREADY_EXISTS' || lower.includes('user already exists')) return 'Este e-mail já está cadastrado.'
  if (message.includes('Password should be at least') || lower.includes('password too short') || code === 'PASSWORD_TOO_SHORT') return 'A senha deve ter pelo menos 8 caracteres.'
  if (message.includes('Signups not allowed') || message.includes('Signup is disabled')) {
    return 'O cadastro de novas contas está desabilitado no servidor.'
  }
  if (message.includes('Unable to validate email address')) return 'Informe um endereço de e-mail válido.'
  if (lower.includes('auth session missing') || code === 'INVALID_TOKEN' || lower.includes('invalid token')) {
    return 'Sessão de recuperação expirada ou inválida. Solicite um novo link.'
  }
  if (lower.includes('invalid origin') || code === 'INVALID_ORIGIN') {
    return 'Origem não autorizada pelo servidor. Verifique o endereço de acesso ou a configuração de origens confiáveis.'
  }
  if (lower.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns instantes.'
  if (
    lower.includes('load failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return 'Falha de conexão com o servidor. Verifique a rede/VPN do dispositivo.'
  }

  return message || fallback
}
