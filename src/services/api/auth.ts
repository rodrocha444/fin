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
