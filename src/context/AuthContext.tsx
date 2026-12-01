// src/context/AuthContext.tsx — Contexto de Autenticação Supabase
import React, { createContext, useContext, useEffect, useState, useTransition } from 'react'
import type { User, Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import {
  signIn as apiSignIn,
  signUp as apiSignUp,
  resendSignUpConfirmation as apiResendSignUpConfirmation,
  signOut as apiSignOut,
  resetPasswordForEmail as apiResetPassword,
  updatePassword as apiUpdatePassword,
  getSession,
  onAuthStateChange,
} from '@/services/api/auth'
import { getSupabaseConfig } from '@/services/supabase'
import { clearUserSessionData } from '@/utils/sessionCleanup'

interface AuthContextValue {
  user: User | null
  session: Session | null
  isLoading: boolean
  isConfigured: boolean
  isPasswordRecovery: boolean
  didSignOut: boolean
  authError: string | null
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<{ needsEmailConfirmation: boolean }>
  resendConfirmation: (email: string) => Promise<void>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  updateUserPassword: (password: string) => Promise<void>
  clearPasswordRecovery: () => void
  clearAuthError: () => void
}

function extractAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
  const hashParams = rawHash && !rawHash.startsWith('/') ? new URLSearchParams(rawHash) : null
  const searchParams = new URLSearchParams(window.location.search)

  const errorCode = hashParams?.get('error_code') || searchParams.get('error_code')
  const errorDescription = hashParams?.get('error_description') || searchParams.get('error_description')
  const error = hashParams?.get('error') || searchParams.get('error')

  if (!error && !errorCode && !errorDescription) return null

  if (errorCode === 'otp_expired' || errorDescription?.toLowerCase().includes('expired')) {
    return 'O link expirou ou já foi utilizado. Solicite um novo link.'
  }
  return errorDescription || 'Link de autenticação inválido. Tente novamente.'
}

const AuthContext = createContext<AuthContextValue | null>(null)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const [didSignOut, setDidSignOut] = useState(false)
  const [authError, setAuthError] = useState<string | null>(() => extractAuthErrorFromUrl())
  const queryClient = useQueryClient()
  const [, startTransition] = useTransition()

  const [isConfigured, setIsConfigured] = useState(() => Boolean(getSupabaseConfig()))

  useEffect(() => {
    const handleConfigChange = () => {
      setIsConfigured(Boolean(getSupabaseConfig()))
    }
    window.addEventListener('fin_supabase_config_changed', handleConfigChange)
    window.addEventListener('finplan_supabase_config_changed', handleConfigChange)
    return () => {
      window.removeEventListener('fin_supabase_config_changed', handleConfigChange)
      window.removeEventListener('finplan_supabase_config_changed', handleConfigChange)
    }
  }, [])

  useEffect(() => {
    let mounted = true

    if (!isConfigured) {
      setIsLoading(false)
      return
    }

    // Registra o listener ANTES de getSession() para garantir captura de PASSWORD_RECOVERY
    const { unsubscribe } = onAuthStateChange((event, currentSession) => {
      if (!mounted) return

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true)
      } else if (event === 'SIGNED_OUT') {
        // Limpa todo o cache em memória de queries e dados locais de sessão
        clearUserSessionData()
        queryClient.clear()
      } else if (event === 'SIGNED_IN') {
        setDidSignOut(false)
        // Invalida e recarrega as queries para o novo usuário
        queryClient.invalidateQueries()
      }

      startTransition(() => {
        setSession(currentSession)
        setUser(currentSession?.user ?? null)
        setIsLoading(false)
      })
    })

    // Busca a sessão persistida inicial (também aguarda detecção de tokens na URL)
    getSession()
      .then((initialSession) => {
        if (!mounted) return
        setSession(initialSession)
        setUser(initialSession?.user ?? null)
      })
      .catch((err) => {
        console.error('Erro ao recuperar sessão inicial:', err)
      })
      .finally(() => {
        if (mounted) setIsLoading(false)
      })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [isConfigured, queryClient])

  const signIn = async (email: string, password: string) => {
    const result = await apiSignIn(email, password)
    setDidSignOut(false)
    setSession(result.session)
    setUser(result.user)
  }

  const signUp = async (email: string, password: string) => {
    const result = await apiSignUp(email, password)
    if (result.session) {
      setDidSignOut(false)
      setSession(result.session)
      setUser(result.session.user ?? null)
    }
    return { needsEmailConfirmation: result.needsEmailConfirmation }
  }

  const resendConfirmation = async (email: string) => {
    await apiResendSignUpConfirmation(email)
  }

  const signOut = async () => {
    setDidSignOut(true)
    try {
      await apiSignOut()
      clearUserSessionData()
      queryClient.clear()
      setUser(null)
      setSession(null)
    } catch (err) {
      setDidSignOut(false)
      throw err
    }
  }

  const resetPassword = async (email: string) => {
    await apiResetPassword(email)
  }

  const updateUserPassword = async (password: string) => {
    await apiUpdatePassword(password)
  }

  const clearPasswordRecovery = () => {
    setIsPasswordRecovery(false)
  }

  const clearAuthError = () => {
    setAuthError(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        isConfigured,
        isPasswordRecovery,
        didSignOut,
        authError,
        signIn,
        signUp,
        resendConfirmation,
        signOut,
        resetPassword,
        updateUserPassword,
        clearPasswordRecovery,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider')
  }
  return ctx
}
