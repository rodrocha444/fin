// src/hooks/usePlan.ts — Entitlements e controle de plano (Free local-first vs Pro cloud)
import { useAuth } from '@/context/AuthContext'

export function usePlan() {
  const { user, plan, subscriptionStatus, currentPeriodEnd, isPro, refreshPlan } = useAuth()
  const isAuthenticated = Boolean(user)

  return {
    plan,
    isPro,
    isAuthenticated,
    subscriptionStatus,
    currentPeriodEnd,
    canSyncCloud: isPro,
    canUseCloudBackup: isPro,
    canAccessReports: isPro,
    refreshPlan,
  }
}
