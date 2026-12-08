// src/utils/sessionCleanup.ts — Limpeza de dados de sessão e preferências locais

const USER_SESSION_KEYS = [
  'fin_accounting_start_date',
  'fin_accounting_regime',
  'fin_budget_regime',
  'fin_report_hidden_categories',
  'fin_last_tx_date',
  'fin_default_transaction_account',
  'fin_paid_invoices_map',
  'fin_sync_hydrated_user_v1',
  'finplan_accounting_regime',
  'finplan_budget_regime',
  'finplan_report_hidden_categories',
  'finplan_last_tx_date',
  'finplan_paid_invoices_map',
] as const

/**
 * Limpa todos os dados locais e caches vinculados à conta do usuário no navegador.
 */
export function clearUserSessionData(options?: { preserveSyncHydration?: boolean }): void {
  // Remove dados e preferências locais do localStorage
  for (const key of USER_SESSION_KEYS) {
    if (options?.preserveSyncHydration && key === 'fin_sync_hydrated_user_v1') continue
    try {
      localStorage.removeItem(key)
    } catch {
      // Silencioso em caso de bloqueio de storage
    }
  }

  // Notifica event listeners da janela para resetar estados visuais
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('fin_accounting_period_changed', { detail: { date: null } }))
    window.dispatchEvent(new CustomEvent('finplan_accounting_period_changed', { detail: { date: null } }))
    window.dispatchEvent(new CustomEvent('fin_report_hidden_categories_changed', { detail: { ids: [] } }))
  }
}
