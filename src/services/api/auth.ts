// src/services/api/auth.ts — Serviços de Autenticação Supabase
import { getSupabaseClient } from '@/services/supabase'
import type { User, Session, AuthChangeEvent } from '@supabase/supabase-js'

function getAuthRedirectUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined
  return `${window.location.origin}${window.location.pathname}`
}

export async function signIn(email: string, password: string):Promise<{ user: User | null; session: Session | null }> {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase não configurado.')

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  })

  if (error) {
    throw error
  }

  return { user: data.user, session: data.session }
}

export async function signUp(
  email: string,
  password: string
): Promise<{ user: User | null; session: Session | null; needsEmailConfirmation: boolean }> {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase não configurado.')

  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
    },
  })

  if (error) {
    throw error
  }

  // Quando o e-mail já está cadastrado e a confirmação está ativa, o Supabase
  // retorna user com identities vazio sem lançar erro (proteção contra enumeração).
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('User already registered')
  }

  return {
    user: data.user,
    session: data.session,
    needsEmailConfirmation: Boolean(data.user && !data.session),
  }
}

export async function resendSignUpConfirmation(email: string): Promise<void> {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase não configurado.')

  const { error } = await client.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
    },
  })

  if (error) {
    throw error
  }
}

export async function signOut(): Promise<void> {
  const client = getSupabaseClient()
  if (!client) return

  const { error } = await client.auth.signOut()
  if (error) {
    throw error
  }
}

export async function resetPasswordForEmail(email: string): Promise<void> {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase não configurado.')

  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: getAuthRedirectUrl(),
  })
  if (error) {
    throw error
  }
}

export async function updatePassword(password: string): Promise<void> {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase não configurado.')

  const { error } = await client.auth.updateUser({ password })
  if (error) {
    throw error
  }
}

export async function getSession(): Promise<Session | null> {
  const client = getSupabaseClient()
  if (!client) return null

  const { data } = await client.auth.getSession()
  return data.session
}

export async function getUser(): Promise<User | null> {
  const client = getSupabaseClient()
  if (!client) return null

  const { data } = await client.auth.getUser()
  return data.user
}

export function onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
  const client = getSupabaseClient()
  if (!client) return { unsubscribe: () => {} }

  const { data: { subscription } } = client.auth.onAuthStateChange(callback)
  return { unsubscribe: () => subscription.unsubscribe() }
}

/** Traduz mensagens de erro comuns do Supabase Auth para português */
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
  if (message.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (message.includes('Email not confirmed')) {
    return 'E-mail ainda não confirmado. Verifique sua caixa de entrada ou reenvie o link abaixo.'
  }
  if (message.includes('User already registered')) return 'Este e-mail já está cadastrado.'
  if (message.includes('Password should be at least')) return 'A senha deve ter pelo menos 8 caracteres.'
  if (message.includes('Signups not allowed') || message.includes('Signup is disabled')) {
    return 'O cadastro de novas contas está desabilitado no servidor.'
  }
  if (message.includes('Unable to validate email address')) return 'Informe um endereço de e-mail válido.'
  if (lower.includes('auth session missing')) {
    return 'Sessão de recuperação expirada ou inválida. Solicite um novo link.'
  }
  if (lower.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns instantes.'
  if (
    lower.includes('load failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return 'Falha de conexão com o Supabase (Load failed). Verifique a rede/VPN do dispositivo ou o envio de e-mail (SMTP) no painel do Supabase.'
  }

  return message || fallback
}
