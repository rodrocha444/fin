// src/context/AuthContext.tsx — Contexto de Autenticação (Better Auth) + Plano (Free/Pro)
import React, { createContext, useCallback, useContext, useEffect, useState, useTransition } from 'react'
import type { AuthUser as User, AuthSession as Session } from '@/services/authClient'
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
  consumeRecoveryTokenFromUrl,
} from '@/services/api/auth'
import { clearUserSessionData } from '@/utils/sessionCleanup'
import { clearLocalDatabase } from '@/services/localDb'
import { clearPendingSyncResolution } from '@/services/sync'
import { setActiveAuthUserId } from '@/services/db'
import { apiFetch, isCloudApiConfigured } from '@/utils/platform'

export type PlanTier = 'free' | 'pro'

interface PlanCache {
  userId: string
  plan: PlanTier
  status: string
  currentPeriodEnd: string | null
}

const PLAN_CACHE_KEY = 'fin_plan_cache_v1'

function readCachedPlan(userId: string): PlanCache | null {
  try {
    const raw = localStorage.getItem(PLAN_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PlanCache
    return parsed?.userId === userId ? parsed : null
  } catch {
    return null
  }
}

function writeCachedPlan(entry: PlanCache | null) {
  try {
    if (!entry) localStorage.removeItem(PLAN_CACHE_KEY)
    else localStorage.setItem(PLAN_CACHE_KEY, JSON.stringify(entry))
  } catch {
    // silencioso
  }
}

interface AuthContextValue {
  user: User | null
  session: Session | null
  plan: PlanTier
  subscriptionStatus: string
  currentPeriodEnd: string | null
  isPro: boolean
  isLoading: boolean
  isPlanLoading: boolean
  isConfigured: boolean
  isPasswordRecovery: boolean
  didSignOut: boolean
  authError: string | null
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<{ needsEmailConfirmation: boolean }>
  resendConfirmation: (email: string) => Promise<void>
  signOut: (options?: { clearLocalData?: boolean }) => Promise<void>
  resetPassword: (email: string) => Promise<void>
  updateUserPassword: (password: string) => Promise<void>
  refreshPlan: () => Promise<void>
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
  const [plan, setPlan] = useState<PlanTier>('free')
  const [subscriptionStatus, setSubscriptionStatus] = useState<string>('inactive')
  const [currentPeriodEnd, setCurrentPeriodEnd] = useState<string | null>(null)
  const [resolvedPlanUserId, setResolvedPlanUserId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const [didSignOut, setDidSignOut] = useState(false)
  const [authError, setAuthError] = useState<string | null>(() => extractAuthErrorFromUrl())
  const queryClient = useQueryClient()
  const [, startTransition] = useTransition()

  const isConfigured = true
  const isPro = Boolean(user) && plan === 'pro'
  const hasCachedPlan = Boolean(user?.id && readCachedPlan(user.id))
  const isPlanLoading = Boolean(
    user?.id && isCloudApiConfigured() && resolvedPlanUserId !== user.id && !hasCachedPlan
  )

  const fetchPlanForUser = useCallback(async (userId: string) => {
    const cached = readCachedPlan(userId)
    if (cached) {
      setPlan(cached.plan)
      setSubscriptionStatus(cached.status)
      setCurrentPeriodEnd(cached.currentPeriodEnd)
      setResolvedPlanUserId(userId)
    }

    if (!isCloudApiConfigured()) {
      setResolvedPlanUserId(userId)
      return
    }

    try {
      const res = await apiFetch('/api/me')
      if (!res.ok) return
      const json = (await res.json()) as {
        plan?: PlanTier
        status?: string
        isPro?: boolean
        currentPeriodEnd?: string | null
      }
      const nextPlan: PlanTier = json.isPro ? 'pro' : 'free'
      const nextStatus = json.status ?? 'inactive'
      const nextEnd = json.currentPeriodEnd ?? null
      setPlan(nextPlan)
      setSubscriptionStatus(nextStatus)
      setCurrentPeriodEnd(nextEnd)
      writeCachedPlan({ userId, plan: nextPlan, status: nextStatus, currentPeriodEnd: nextEnd })
    } catch {
      // Offline: mantém o último plano conhecido em cache
    } finally {
      setResolvedPlanUserId(userId)
    }
  }, [])

  const refreshPlan = useCallback(async () => {
    if (!user?.id) {
      setPlan('free')
      setSubscriptionStatus('inactive')
      setCurrentPeriodEnd(null)
      return
    }
    await fetchPlanForUser(user.id)
  }, [user?.id, fetchPlanForUser])

  useEffect(() => {
    if (!isLoading) {
      setActiveAuthUserId(user?.id ?? null)
    }
  }, [user?.id, isLoading])

  useEffect(() => {
    if (!user?.id) {
      setPlan('free')
      setSubscriptionStatus('inactive')
      setCurrentPeriodEnd(null)
      setResolvedPlanUserId(null)
      return
    }
    void fetchPlanForUser(user.id)
  }, [user?.id, fetchPlanForUser])

  useEffect(() => {
    let mounted = true

    if (consumeRecoveryTokenFromUrl()) setIsPasswordRecovery(true)

    // Registra o listener ANTES de getSession() para garantir captura de PASSWORD_RECOVERY
    const { unsubscribe } = onAuthStateChange((event, currentSession) => {
      if (!mounted) return

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true)
      } else if (event === 'SIGNED_OUT') {
        writeCachedPlan(null)
        setPlan('free')
        setSubscriptionStatus('inactive')
        setCurrentPeriodEnd(null)
      } else if (event === 'SIGNED_IN') {
        setDidSignOut(false)
        queryClient.invalidateQueries()
      }

      startTransition(() => {
        setSession(currentSession)
        setUser(currentSession?.user ?? null)
        setIsLoading(false)
      })
    })

    // Busca a sessão persistida inicial (offline-safe: falha de rede não bloqueia o app local)
    getSession()
      .then((initialSession) => {
        if (!mounted) return
        setSession(initialSession)
        setUser(initialSession?.user ?? null)
      })
      .catch(() => {
        // Offline ou Worker indisponível: segue em modo local Free
      })
      .finally(() => {
        if (mounted) setIsLoading(false)
      })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [queryClient])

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

  const signOut = async (options?: { clearLocalData?: boolean }) => {
    setDidSignOut(true)
    try {
      await apiSignOut().catch(() => {})
      clearPendingSyncResolution()
      writeCachedPlan(null)
      setPlan('free')
      setSubscriptionStatus('inactive')
      setCurrentPeriodEnd(null)
      if (options?.clearLocalData) {
        await clearLocalDatabase()
        clearUserSessionData()
        queryClient.clear()
      }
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
        plan,
        subscriptionStatus,
        currentPeriodEnd,
        isPro,
        isLoading,
        isPlanLoading,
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
        refreshPlan,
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
