import { useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  CreditCard,
  Landmark,
  HandCoins,
  Pencil,
  Trash2,
  Phone,
  TrendingUp,
} from 'lucide-react'
import { useAccounts, useAllBalances, useAllCardsInvoiceOverviews } from '@/hooks/useAccounts'
import { useDeleteAccount } from '@/hooks/useDeleteAccount'
import { useDebtAccounts, useDebtsSummary } from '@/hooks/useDebts'
import { deleteDebtAccount } from '@/services/api/debts'
import { formatCurrency } from '@/utils/format'
import { useConfirm, useAlert } from '@/context/ConfirmContext'
import AccountForm from '@/components/organisms/AccountForm'
import type { Account, DebtAccount } from '@/types'

function accountIcon(type: string) {
  if (type === 'credit_card') return <CreditCard className="w-5 h-5" />
  if (type === 'off_budget') return <TrendingUp className="w-5 h-5" />
  return <Landmark className="w-5 h-5" />
}

export default function AccountsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const accounts = useAccounts()
  const balances = useAllBalances()
  const cardInvoiceOverviews = useAllCardsInvoiceOverviews()
  const debtAccounts = useDebtAccounts() ?? []
  const debtSummary = useDebtsSummary()

  const [showForm, setShowForm] = useState(false)
  const [editingAccount, setEditingAccount] = useState<Account | undefined>()
  const [editingDebtAccount, setEditingDebtAccount] = useState<DebtAccount | undefined>()
  const [formCategory, setFormCategory] = useState<'on_budget' | 'off_budget'>('on_budget')

  const confirm = useConfirm()
  const showAlert = useAlert()
  const deleteAccountFlow = useDeleteAccount()

  const handleDeleteOnBudget = async (acc: Account) => {
    await deleteAccountFlow(acc)
  }

  const handleDeleteOffBudget = async (debtAcc: DebtAccount) => {
    if (!debtAcc.id) return
    const ok = await confirm({
      title: t('accounts.page.deleteDebtTitle'),
      message: t('accounts.page.deleteDebtMsg', { name: debtAcc.name }),
      confirmText: t('common.actions.delete'),
      variant: 'danger',
    })
    if (!ok) return
    try {
      await deleteDebtAccount(debtAcc.id)
    } catch (err: any) {
      await showAlert({
        title: t('accounts.page.deleteDebtErrorTitle'),
        message: err.message || t('accounts.page.deleteDebtErrorFallback'),
        variant: 'danger',
      })
    }
  }

  const handleOpenNew = (category: 'on_budget' | 'off_budget' = 'on_budget') => {
    setEditingAccount(undefined)
    setEditingDebtAccount(undefined)
    setFormCategory(category)
    setShowForm(true)
  }

  const handleEditAccount = (acc: Account) => {
    setEditingAccount(acc)
    setEditingDebtAccount(undefined)
    setFormCategory(acc.type === 'off_budget' ? 'off_budget' : 'on_budget')
    setShowForm(true)
  }

  const handleEditOffBudget = (debtAcc: DebtAccount) => {
    setEditingAccount(undefined)
    setEditingDebtAccount(debtAcc)
    setFormCategory('off_budget')
    setShowForm(true)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditingAccount(undefined)
    setEditingDebtAccount(undefined)
  }

  // ── Cálculos de Saldos e Patrimônio ─────────────────────────
  const checkingAccounts = accounts?.filter(a => a.type === 'checking') ?? []
  const creditCardAccounts = accounts?.filter(a => a.type === 'credit_card') ?? []
  const onBudgetAccounts = [...checkingAccounts, ...creditCardAccounts]
  const offBudgetBankAccounts = accounts?.filter(a => a.type === 'off_budget') ?? []

  const rawOnBudgetBalance = onBudgetAccounts.reduce((s, a) => s + (balances?.get(a.id!) ?? 0), 0)
  const onBudgetBalance = Math.abs(rawOnBudgetBalance) < 0.005 ? 0 : Math.round(rawOnBudgetBalance * 100) / 100

  const rawOffBudgetBankBalance = offBudgetBankAccounts.reduce((s, a) => s + (balances?.get(a.id!) ?? 0), 0)
  const offBudgetBankBalance = Math.abs(rawOffBudgetBankBalance) < 0.005 ? 0 : Math.round(rawOffBudgetBankBalance * 100) / 100

  const offBudgetReceivable = debtSummary?.totalReceivable ?? 0
  const offBudgetPayable = debtSummary?.totalPayable ?? 0
  const offBudgetDebtNet = debtSummary?.netBalance ?? (offBudgetReceivable - offBudgetPayable)

  const rawTotalOffBudget = offBudgetBankBalance + offBudgetDebtNet
  const totalOffBudget = Math.abs(rawTotalOffBudget) < 0.005 ? 0 : Math.round(rawTotalOffBudget * 100) / 100

  const rawTotalNetWorth = onBudgetBalance + totalOffBudget
  const totalNetWorth = Math.abs(rawTotalNetWorth) < 0.005 ? 0 : Math.round(rawTotalNetWorth * 100) / 100

  return (
    <div className="fade-in bg-slate-950 min-h-full">
      {/* ── Header Compacto e Simplificado ───────────────────────── */}
      <div className="px-3 sm:px-6 py-2.5 border-b border-slate-800 bg-slate-900 sticky top-0 z-10">
        <div className="flex items-center justify-between gap-2.5">
          {/* Métricas Compactas em Chips / Linha */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap min-w-0 flex-1">
            {/* Patrimônio Geral */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-950/40 border border-indigo-500/25">
              <span className="text-[10px] sm:text-xs font-semibold text-indigo-300 uppercase tracking-wider">
                {t('accounts.page.netWorth')}
              </span>
              <span
                className={`text-xs sm:text-sm font-bold tabular-nums ${
                  totalNetWorth > 0.005
                    ? 'text-emerald-400'
                    : totalNetWorth < -0.005
                    ? 'text-rose-400'
                    : 'text-slate-100'
                }`}
              >
                {formatCurrency(totalNetWorth)}
              </span>
            </div>

            {/* No Orçamento */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60">
              <span className="text-[10px] sm:text-xs font-medium text-slate-400">
                {t('accounts.page.onBudgetMetric')}
              </span>
              <span
                className={`text-xs sm:text-sm font-bold tabular-nums ${
                  onBudgetBalance < -0.005 ? 'text-rose-400' : 'text-slate-200'
                }`}
              >
                {formatCurrency(onBudgetBalance)}
              </span>
            </div>

            {/* Fora do Orçamento */}
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60">
              <span className="text-[10px] sm:text-xs font-medium text-slate-400">
                {t('accounts.page.offBudgetMetric')}
              </span>
              <span
                className={`text-xs sm:text-sm font-bold tabular-nums ${
                  totalOffBudget > 0.005
                    ? 'text-emerald-400'
                    : totalOffBudget < -0.005
                    ? 'text-rose-400'
                    : 'text-slate-200'
                }`}
              >
                {totalOffBudget > 0.005 ? '+' : ''}
                {formatCurrency(totalOffBudget)}
              </span>
            </div>
          </div>

          {/* Ações (Botão Nova Conta) */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => handleOpenNew('on_budget')}
              className="btn-primary flex items-center justify-center py-1.5 px-3 sm:px-3.5 text-xs font-semibold shadow-sm transition-all rounded-lg"
              title={t('accounts.page.newAccountTitle')}
            >
              <span>{t('accounts.page.newAccountBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Conteúdo ─────────────────────────────────────────────── */}
      <div className="p-3 sm:p-6 space-y-6">
        <div className="max-w-4xl mx-auto space-y-6">
        {/* ════════════════════════════════════════════════════════════════
            1. SEÇÃO: DENTRO DO ORÇAMENTO (No Orçamento)
        ════════════════════════════════════════════════════════════════ */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2 border-b border-slate-800/80">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm sm:text-base font-bold text-slate-100 uppercase tracking-wide">
                  {t('accounts.page.onBudgetTitle')}
                </h2>
              </div>
              <p className="text-[11px] text-slate-400">{t('accounts.page.onBudgetSubtitle')}</p>
            </div>
            <div className="text-left sm:text-right">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block">{t('accounts.page.onBudgetBalance')}</span>
              <span className={`text-sm sm:text-base font-bold tabular-nums ${onBudgetBalance >= 0 ? 'text-slate-100' : 'text-rose-400'}`}>
                {formatCurrency(onBudgetBalance)}
              </span>
            </div>
          </div>

          {!accounts ? (
            <p className="text-slate-600 text-sm">{t('accounts.page.loadingAccounts')}</p>
          ) : onBudgetAccounts.length === 0 ? (
            <div className="card flex flex-col items-center justify-center py-10 px-4 text-center gap-3 bg-slate-900 border-dashed border-slate-800">
              <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Landmark className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-200">{t('accounts.page.emptyOnBudgetTitle')}</h4>
                <p className="text-slate-400 text-xs max-w-sm">
                  {t('accounts.page.emptyOnBudgetDesc')}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  onClick={() => handleOpenNew('on_budget')}
                  className="btn-primary text-xs py-2 px-4 font-semibold"
                >
                  {t('accounts.page.addAccountBtn')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Contas Correntes */}
              {checkingAccounts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {t('accounts.page.checkingHeading')}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {checkingAccounts.map(acc => {
                      const balance = balances?.get(acc.id!) ?? 0
                      const isNeg = balance < -0.005
                      return (
                        <div
                          key={acc.id}
                          onClick={() => navigate(`/accounts/${acc.id}`)}
                          className="card account-card cursor-pointer hover:border-slate-600 transition-colors select-none p-3.5"
                          style={{
                            borderColor: `color-mix(in srgb, ${acc.color} 30%, var(--account-card-bg))`,
                            '--account-accent': acc.color,
                          } as CSSProperties}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${acc.color} 18%, var(--account-card-bg))`,
                                color: acc.color,
                              }}
                            >
                              {accountIcon(acc.type)}
                            </div>

                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-slate-100 text-sm truncate">{acc.name}</p>
                              <p className="text-[10px] text-slate-500">{t('common.accountTypes.checking')}</p>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              <div className="text-right">
                                <p className={`text-sm sm:text-base font-bold tabular-nums ${isNeg ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {formatCurrency(balance)}
                                </p>
                              </div>
                              <div className="flex gap-0.5" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => handleEditAccount(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-700/50 transition-colors"
                                  title={t('accounts.page.editAccountTitle')}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteOnBudget(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-900/20 transition-colors"
                                  title={t('accounts.page.deleteAccountTitle')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Cartões de Crédito */}
              {creditCardAccounts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {t('accounts.page.cardsHeading')}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {creditCardAccounts.map(acc => {
                      const balance = balances?.get(acc.id!) ?? 0
                      const isNeg = balance < -0.005
                      const invOverview = acc.id ? cardInvoiceOverviews?.get(acc.id) : undefined
                      const currentDue = invOverview?.current.remainingDue ?? 0
                      return (
                        <div
                          key={acc.id}
                          onClick={() => navigate(`/accounts/${acc.id}`)}
                          className="card account-card cursor-pointer hover:border-slate-600 transition-colors select-none p-3.5"
                          style={{
                            borderColor: `color-mix(in srgb, ${acc.color} 30%, var(--account-card-bg))`,
                            '--account-accent': acc.color,
                          } as CSSProperties}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${acc.color} 18%, var(--account-card-bg))`,
                                color: acc.color,
                              }}
                            >
                              {accountIcon(acc.type)}
                            </div>

                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-slate-100 text-sm truncate">{acc.name}</p>
                              {acc.creditLimit ? (
                                <p className="text-[10px] text-slate-400 truncate">
                                  {t('accounts.page.limitLabel', { amount: formatCurrency(acc.creditLimit) })}
                                </p>
                              ) : (
                                <p className="text-[10px] text-slate-500">{t('common.accountTypes.credit_card')}</p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              <div className="text-right">
                                <p className={`text-sm sm:text-base font-bold tabular-nums ${isNeg ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {formatCurrency(balance)}
                                </p>
                                {acc.creditLimit && (
                                  <p className="text-[10px] text-slate-500 hidden sm:block">
                                    {t('accounts.page.availableShort', { amount: formatCurrency(acc.creditLimit + balance) })}
                                  </p>
                                )}
                              </div>
                              <div className="flex gap-0.5" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => handleEditAccount(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-700/50 transition-colors"
                                  title={t('accounts.page.editCardTitle')}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteOnBudget(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-900/20 transition-colors"
                                  title={t('accounts.page.deleteCardTitle')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>

                          {invOverview && (
                            <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                              <span className="text-slate-500">{t('accounts.page.currentInvoice')}</span>
                              <span
                                className={`font-semibold ${
                                  currentDue > 0.005 ? 'text-rose-400' : 'text-emerald-400'
                                }`}
                              >
                                {formatCurrency(currentDue)}
                              </span>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ════════════════════════════════════════════════════════════════
            2. SEÇÃO: FORA DO ORÇAMENTO (Contas Fora do Orçamento e Cobranças)
        ════════════════════════════════════════════════════════════════ */}
        <div className="space-y-4 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2 border-b border-slate-800/80">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <HandCoins className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-bold text-slate-100 uppercase tracking-wide">
                  {t('accounts.page.offBudgetTitle')}
                </h2>
              </div>
              <p className="text-[11px] text-slate-400">{t('accounts.page.offBudgetSubtitle')}</p>
            </div>
            <div className="text-left sm:text-right">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block">{t('accounts.page.offBudgetBalance')}</span>
              <span className={`text-sm sm:text-base font-bold tabular-nums ${
                totalOffBudget > 0 ? 'text-emerald-400' : totalOffBudget < 0 ? 'text-rose-400' : 'text-slate-100'
              }`}>
                {totalOffBudget > 0 ? '+' : ''}{formatCurrency(totalOffBudget)}
              </span>
            </div>
          </div>

          {offBudgetBankAccounts.length === 0 && debtAccounts.length === 0 ? (
            <div className="card flex flex-col items-center justify-center py-8 gap-3 bg-slate-900 border-dashed border-slate-800">
              <HandCoins className="w-8 h-8 text-slate-700" />
              <p className="text-slate-500 text-xs">{t('accounts.page.emptyOffBudgetText')}</p>
              <button
                onClick={() => handleOpenNew('off_budget')}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                {t('accounts.page.addOffBudgetBtn')}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Contas Bancárias / Dívidas e Investimentos Fora do Orçamento */}
              {offBudgetBankAccounts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {t('accounts.page.investmentsHeading')}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {offBudgetBankAccounts.map(acc => {
                      const balance = balances?.get(acc.id!) ?? 0
                      const isNeg = balance < -0.005
                      return (
                        <div
                          key={acc.id}
                          onClick={() => navigate(`/accounts/${acc.id}`)}
                          className="card account-card cursor-pointer hover:border-slate-600 transition-colors select-none p-3.5"
                          style={{
                            borderColor: `color-mix(in srgb, ${acc.color} 30%, var(--account-card-bg))`,
                            '--account-accent': acc.color,
                          } as CSSProperties}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${acc.color} 18%, var(--account-card-bg))`,
                                color: acc.color,
                              }}
                            >
                              {accountIcon(acc.type)}
                            </div>

                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-slate-100 text-sm truncate">{acc.name}</p>
                              <p className="text-[10px] text-slate-500">{t('common.accountTypes.off_budget')}</p>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              <div className="text-right">
                                <p className={`text-sm sm:text-base font-bold tabular-nums ${isNeg ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {formatCurrency(balance)}
                                </p>
                              </div>
                              <div className="flex gap-0.5" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => handleEditAccount(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-700/50 transition-colors"
                                  title={t('accounts.page.editAccountTitle')}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteOnBudget(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-900/20 transition-colors"
                                  title={t('accounts.page.deleteAccountTitle')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Contas a Receber / Pagar com Terceiros */}
              {debtAccounts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {t('accounts.page.debtsHeading')}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {debtAccounts.map(acc => {
                      const balance = acc.balance
                      const isPos = balance > 0.005
                      const isNeg = balance < -0.005
                      return (
                        <div
                          key={acc.id}
                          onClick={() => navigate(`/debts/${acc.id}`)}
                          className="card account-card cursor-pointer hover:border-slate-600 transition-colors select-none p-3.5"
                          style={{
                            borderColor: `color-mix(in srgb, ${acc.color || '#6366f1'} 30%, var(--account-card-bg))`,
                            '--account-accent': acc.color || '#6366f1',
                          } as CSSProperties}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 font-bold text-sm"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${acc.color || '#6366f1'} 18%, var(--account-card-bg))`,
                                color: acc.color || '#6366f1',
                              }}
                            >
                              {acc.name.charAt(0).toUpperCase()}
                            </div>

                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-slate-100 text-sm truncate">{acc.name}</p>
                              {acc.phone ? (
                                <p className="text-[10px] text-slate-400 truncate flex items-center gap-1">
                                  <Phone className="w-2.5 h-2.5 text-slate-500" />
                                  {acc.phone}
                                </p>
                              ) : acc.notes ? (
                                <p className="text-[10px] text-slate-500 truncate">{acc.notes}</p>
                              ) : (
                                <p className="text-[10px] text-slate-500">{t('accounts.page.thirdPartyFallback')}</p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              <div className="text-right">
                                <p className={`text-sm sm:text-base font-bold tabular-nums ${
                                  isPos ? 'text-emerald-400' : isNeg ? 'text-rose-400' : 'text-slate-400'
                                }`}>
                                  {isPos ? '+' : ''}{formatCurrency(balance)}
                                </p>
                                <span className="text-[10px] text-slate-500 block">
                                  {isPos ? t('accounts.page.statusReceivable') : isNeg ? t('accounts.page.statusPayable') : t('accounts.page.statusSettled')}
                                </span>
                              </div>
                              <div className="flex gap-0.5" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => handleEditOffBudget(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-700/50 transition-colors"
                                  title={t('accounts.page.editContactTitle')}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteOffBudget(acc)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-900/20 transition-colors"
                                  title={t('accounts.page.deleteContactTitle')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Modal de formulário de conta unificado */}
      {showForm && (
        <AccountForm
          account={editingAccount}
          debtAccount={editingDebtAccount}
          initialCategory={formCategory}
          onClose={closeForm}
        />
      )}
    </div>
  )
}
