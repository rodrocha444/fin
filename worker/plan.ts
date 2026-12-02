// worker/plan.ts — Verificação de plano (Free vs Pro) no D1

export type PlanTier = 'free' | 'pro'

export interface UserPlanInfo {
  plan: PlanTier
  status: string
  isPro: boolean
  currentPeriodEnd: string | null
}

interface SubscriptionRow {
  plan: string
  status: string
  current_period_end: string | null
}

const ACTIVE_STATUSES = new Set(['active', 'trialing'])

export async function getUserPlan(db: D1Database, userId: string): Promise<UserPlanInfo> {
  try {
    const row = await db
      .prepare('SELECT plan, status, current_period_end FROM subscriptions WHERE user_id = ?')
      .bind(userId)
      .first<SubscriptionRow>()

    if (!row) {
      return { plan: 'free', status: 'inactive', isPro: false, currentPeriodEnd: null }
    }

    const notExpired = !row.current_period_end || row.current_period_end > new Date().toISOString()
    const isPro = row.plan === 'pro' && ACTIVE_STATUSES.has(row.status) && notExpired

    return {
      plan: isPro ? 'pro' : 'free',
      status: row.status,
      isPro,
      currentPeriodEnd: row.current_period_end ?? null,
    }
  } catch (err) {
    // Fallback defensivo caso a migration 0004 ainda não tenha sido aplicada
    console.warn('Falha ao consultar tabela subscriptions:', err)
    return { plan: 'free', status: 'unknown', isPro: false, currentPeriodEnd: null }
  }
}
