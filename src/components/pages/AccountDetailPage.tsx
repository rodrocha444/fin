// src/pages/AccountDetailPage.tsx — Página dedicada ao histórico e detalhes da conta
import { useState, useEffect, type CSSProperties } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  Plus,
  Trash2,
  CreditCard,
  Landmark,
  Pencil,
  ArrowDownLeft,
  TrendingUp,
} from 'lucide-react'
import { format } from 'date-fns'
import { useAccount, useAccounts, useAccountBalance, useCardInvoiceOverview } from '@/hooks/useAccounts'
import {
  useAccountTransactions,
  useCreditCardPurchases,
  type CreditCardPurchase,
} from '@/hooks/useTransactions'
import { useCategoriesWithGroups } from '@/hooks/useBudget'
import { useDeleteAccount } from '@/hooks/useDeleteAccount'
import {
  formatCurrency,
  formatMonthLabel,
  formatDayGroupLabel,
  currentMonth,
  accountTypeLabel,
  compareTransactionsByDate,
} from '@/utils/format'
import TransactionForm from '@/components/organisms/TransactionForm'
import AccountForm from '@/components/organisms/AccountForm'
import CreditCardInvoicesCard from '@/components/organisms/CreditCardInvoicesCard'
import SearchBar from '@/components/atoms/SearchBar'
import MonthNavigator from '@/components/atoms/MonthNavigator'
import TransactionItem from '@/components/molecules/TransactionItem'
import type { Transaction } from '@/types'

function accountIcon(type: string) {
  if (type === 'credit_card') return <CreditCard className="w-5 h-5" />
  if (type === 'off_budget') return <TrendingUp className="w-5 h-5" />
  return <Landmark className="w-5 h-5" />
}

export default function AccountDetailPage() {
  const { t } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const accountId = id

  const accounts = useAccounts()
  const accountMap = new Map(accounts?.map(a => [a.id!, a]) ?? [])

  const account = useAccount(accountId)
  const balance = useAccountBalance(accountId) ?? 0
  const isCreditCard = account?.type === 'credit_card'
  const invoiceOverview = useCardInvoiceOverview(isCreditCard ? accountId : undefined)

  const transactions = useAccountTransactions(accountId)

  const ccPurchases = useCreditCardPurchases(accountId)
  const { categories } = useCategoriesWithGroups() ?? {}
  const categoryMap = new Map(categories?.map(c => [c.id!, c]) ?? [])

  const [month, setMonth] = useState(currentMonth)
  const [search, setSearch] = useState('')
  const [showTxForm, setShowTxForm] = useState(false)
  const [showAccForm, setShowAccForm] = useState(false)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [showPayCardForm, setShowPayCardForm] = useState(false)

  const deleteAccountFlow = useDeleteAccount()

  const editTransactionId = (location.state as { editTransactionId?: string } | null)?.editTransactionId

  useEffect(() => {
    if (!editTransactionId || !transactions) return
    const targetTx = transactions.find(t => t.id === editTransactionId)
    if (targetTx) {
      setMonth(format(new Date(targetTx.date), 'yyyy-MM'))
      setEditingTx(targetTx)
    }
    navigate(location.pathname, { replace: true, state: null })
  }, [editTransactionId, transactions, navigate, location.pathname])

  if (accountId === undefined || (account === undefined && transactions === undefined)) {
    return (
      <div className="p-6 text-slate-500 text-sm flex items-center justify-center h-48">
        {t('accounts.detail.loading')}
      </div>
    )
  }

  if (!account) {
    return (
      <div className="p-4 sm:p-6 space-y-4 fade-in max-w-5xl mx-auto">
        <Link to="/accounts" className="btn-ghost inline-flex items-center gap-2 text-xs">
          <ArrowLeft className="w-4 h-4" /> {t('accounts.detail.backToAccounts')}
        </Link>
        <div className="card text-center py-12">
          <p className="text-slate-400 text-sm">{t('accounts.detail.notFound')}</p>
        </div>
      </div>
    )
  }

  const isNeg = balance < -0.005

  // Filtragem de lista paginada por mês selecionado
  const filteredTxs = [...(transactions ?? [])]
    .filter(tx => {
      const txMonth = format(new Date(tx.date), 'yyyy-MM')
      if (txMonth !== month) return false
      if (!search) return true
      const q = search.toLowerCase()
      return tx.payee.toLowerCase().includes(q) || (tx.notes ?? '').toLowerCase().includes(q)
    })
    .sort(compareTransactionsByDate)

  const filteredPurchases = [...(ccPurchases ?? [])]
    .filter(p => {
      const pMonth = format(new Date(p.date), 'yyyy-MM')
      if (pMonth !== month) return false
      if (!search) return true
      const q = search.toLowerCase()
      return p.payee.toLowerCase().includes(q) || (p.notes ?? '').toLowerCase().includes(q)
    })
    .sort(compareTransactionsByDate)

  const handleDeleteAccount = async () => {
    await deleteAccountFlow(account, {
      onDeleted: () => navigate('/accounts'),
    })
  }

  const handleEditPurchase = (p: CreditCardPurchase) => {
    if (p.isInstallment && p.groupId) {
      const firstTx = (transactions ?? []).find(t => t.installmentGroupId === p.groupId)
      if (firstTx) {
        setEditingTx(firstTx)
      }
    } else if (p.splitGroupId) {
      // Para splits: busca qualquer membro do grupo para abrir o formulário completo
      const splitTx = (transactions ?? []).find(t => t.splitGroupId === p.splitGroupId)
      if (splitTx) {
        setEditingTx(splitTx)
      }
    } else if (p.transactionId) {
      const tx = (transactions ?? []).find(t => t.id === p.transactionId)
      if (tx) {
        setEditingTx(tx)
      }
    }
  }

  // Lista unificada (compras consolidadas no cartão, transações nas demais contas)
  type AccountListRow = {
    key: string
    tx: Transaction
    installmentGroup?: { totalAmount: number; installmentCount: number; installmentAmount: number }
    isSplit?: boolean
    onEdit: () => void
  }

  const listRows: AccountListRow[] = isCreditCard
    ? filteredPurchases.map(p => ({
        key: p.id,
        tx: {
          id: p.transactionId,
          accountId: p.accountId,
          transferAccountId: p.transferAccountId,
          categoryId: p.categoryId,
          payee: p.payee,
          notes: p.notes,
          amount: p.amount,
          date: p.date,
          createdAt: p.createdAt ?? p.date,
          type: p.type,
          cleared: true,
          installmentGroupId: p.groupId,
          installmentTotal: p.installmentCount,
          splitGroupId: p.splitGroupId,
        },
        installmentGroup:
          p.isInstallment && p.installmentCount
            ? {
                totalAmount: p.amount,
                installmentCount: p.installmentCount,
                installmentAmount: p.installmentAmount ?? p.amount / p.installmentCount,
              }
            : undefined,
        isSplit: p.isSplit,
        onEdit: () => handleEditPurchase(p),
      }))
    : filteredTxs.map(tx => ({
        key: tx.id ?? `${new Date(tx.date).getTime()}-${tx.amount}`,
        tx,
        onEdit: () => setEditingTx(tx),
      }))

  // Saldo acumulado da conta ao final de cada dia (considerando todo o histórico)
  const signedAccountDelta = (
    item: Pick<Transaction, 'accountId' | 'transferAccountId' | 'type' | 'amount'>
  ): number => {
    const amount = Number(item.amount || 0)
    let delta = 0
    if (item.accountId === account.id) {
      if (isCreditCard) {
        if (item.type === 'expense' || item.type === 'transfer') delta -= amount
        else if (item.type === 'income') delta += amount
      } else {
        if (item.type === 'income') delta += amount
        else if (item.type === 'expense' || item.type === 'transfer') delta -= amount
      }
    }
    if (item.transferAccountId === account.id && item.type === 'transfer') {
      delta += amount
    }
    return delta
  }

  const dailyDeltaMap = new Map<string, number>()
  const allEntries = isCreditCard ? (ccPurchases ?? []) : (transactions ?? [])
  for (const item of allEntries) {
    const dk = format(new Date(item.date), 'yyyy-MM-dd')
    dailyDeltaMap.set(dk, (dailyDeltaMap.get(dk) ?? 0) + signedAccountDelta(item))
  }

  let runningBalance = Number(account.initialBalance || 0)
  if (isCreditCard && runningBalance > 0) {
    runningBalance = -runningBalance
  }

  const balanceAfterDayMap = new Map<string, number>()
  for (const dk of Array.from(dailyDeltaMap.keys()).sort()) {
    runningBalance += dailyDeltaMap.get(dk) ?? 0
    const rounded = Math.round(runningBalance * 100) / 100
    balanceAfterDayMap.set(dk, Math.abs(rounded) < 0.005 ? 0 : rounded)
  }

  // Agrupamento das linhas por dia (preservando ordem decrescente) com saldo após o dia
  const groupedByDay: { dayKey: string; label: string; balanceAfterDay: number; rows: AccountListRow[] }[] = []
  for (const row of listRows) {
    const dayKey = format(new Date(row.tx.date), 'yyyy-MM-dd')
    const lastGroup = groupedByDay[groupedByDay.length - 1]
    if (lastGroup && lastGroup.dayKey === dayKey) {
      lastGroup.rows.push(row)
    } else {
      groupedByDay.push({
        dayKey,
        label: formatDayGroupLabel(row.tx.date),
        balanceAfterDay: balanceAfterDayMap.get(dayKey) ?? 0,
        rows: [row],
      })
    }
  }

  return (
    <div className="fade-in">
      {/* Header */}
      <div className="flex items-center justify-between px-3 sm:px-6 py-3 border-b border-slate-800 bg-slate-900">
        <button
          onClick={() => navigate('/accounts')}
          className="btn-ghost inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-slate-100 py-1.5 px-2.5 rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('accounts.detail.backToAccounts')}</span>
        </button>

        <div className="flex items-center gap-2">
          {isCreditCard && (
            <button
              type="button"
              onClick={() => setShowPayCardForm(true)}
              className="btn-primary py-1.5 px-3 text-xs flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 border-emerald-500"
              title={t('accounts.detail.payCardTitle')}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>{t('accounts.detail.payCardBtn')}</span>
            </button>
          )}

          <button
            onClick={() => setShowAccForm(true)}
            className="btn-secondary py-1.5 px-3 text-xs flex items-center gap-1.5"
            title={t('accounts.page.editAccountTitle')}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('common.actions.edit')}</span>
          </button>
          <button
            onClick={handleDeleteAccount}
            className="btn-danger py-1.5 px-3 text-xs flex items-center gap-1.5"
            title={t('accounts.page.deleteAccountTitle')}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('common.actions.delete')}</span>
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-6 space-y-4 sm:space-y-6 max-w-5xl mx-auto">
        {/* Card principal com detalhes da conta */}
        <div
          className="card budget-hero-card p-4 sm:p-6 relative overflow-hidden"
          style={{
            borderColor: `color-mix(in srgb, ${account.color} 35%, var(--account-card-bg))`,
            '--hero-accent': account.color,
          } as CSSProperties}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg"
                style={{
                  backgroundColor: `color-mix(in srgb, ${account.color} 20%, var(--account-card-bg))`,
                  color: account.color,
                }}
              >
                {accountIcon(account.type)}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-bold text-slate-100 text-lg sm:text-xl">{account.name}</h1>
                  <span className="badge bg-slate-800/80 text-slate-300 border border-slate-700/80 text-[10px]">
                    {accountTypeLabel(account.type)}
                  </span>
                </div>
                {account.type === 'credit_card' && (account.creditLimit || account.statementClosingDay || account.paymentDueDay) && (
                  <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {account.creditLimit && (
                      <span>
                        {t('accounts.detail.limitLabel')} <span className="font-semibold text-slate-200">{formatCurrency(account.creditLimit)}</span>
                      </span>
                    )}
                    {account.statementClosingDay && (
                      <span>{t('accounts.detail.closesDay', { day: account.statementClosingDay })}</span>
                    )}
                    {account.paymentDueDay && (
                      <span>{t('accounts.detail.dueDay', { day: account.paymentDueDay })}</span>
                    )}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
              <div className="text-left sm:text-right">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  {isCreditCard ? t('accounts.detail.totalBalance') : t('accounts.detail.currentBalance')}
                </p>
                <p className={`text-xl sm:text-2xl font-bold tabular-nums ${isNeg ? 'text-rose-400' : 'text-slate-100'}`}>
                  {formatCurrency(balance)}
                </p>

                {account.type === 'credit_card' && account.creditLimit && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    {t('accounts.detail.availableLimit')} <span className="font-medium text-emerald-400">{formatCurrency(account.creditLimit + balance)}</span>
                  </p>
                )}
              </div>

              <button
                onClick={() => setShowTxForm(true)}
                className="btn-primary py-2.5 px-4 text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-indigo-600/30"
              >
                <Plus className="w-4 h-4" />
                <span>{t('accounts.detail.newTransactionBtn')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Resumo de Fatura Atual e Faturas Futuras (somente Cartão de Crédito) */}
        {isCreditCard && invoiceOverview && (
          <CreditCardInvoicesCard
            account={account}
            overview={invoiceOverview}
            transactions={transactions ?? []}
            categoryMap={categoryMap}
            onEditTransaction={tx => setEditingTx(tx)}
          />
        )}

        {/* Seção de histórico paginado por mês (Compras para Cartão, Transações para demais contas) */}
        <div className="space-y-3">
          {/* Barra de navegação por mês e busca */}
          <div className="rounded-xl border border-slate-800 report-card p-3 sm:p-4 flex flex-col items-center sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center gap-3">
            <div className="hidden sm:block" aria-hidden="true" />

            <MonthNavigator month={month} onChangeMonth={setMonth} />

            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder={isCreditCard ? t('accounts.detail.searchCardPlaceholder') : t('accounts.detail.searchAccountPlaceholder')}
              className="w-full sm:max-w-xs sm:justify-self-end"
            />
          </div>

          {/* Lista unificada de transações / compras agrupadas por dia em cards */}
          {listRows.length === 0 ? (
            <div className="rounded-xl border border-slate-800 report-card flex flex-col items-center justify-center py-16 gap-3 text-slate-500 text-xs px-4 text-center">
              {isCreditCard ? (
                <CreditCard className="w-10 h-10 text-slate-700" />
              ) : (
                <Landmark className="w-10 h-10 text-slate-700" />
              )}
              <p className="text-sm font-medium text-slate-400">
                {search
                  ? isCreditCard
                    ? t('accounts.detail.emptySearchCard')
                    : t('accounts.detail.emptySearchAccount')
                  : isCreditCard
                    ? t('accounts.detail.emptyMonthCard', { month: formatMonthLabel(month) })
                    : t('accounts.detail.emptyMonthAccount', { month: formatMonthLabel(month) })}
              </p>
              <button
                onClick={() => setShowTxForm(true)}
                className="btn-secondary text-xs mt-1 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                {isCreditCard ? t('accounts.detail.addCardPurchase') : t('accounts.detail.addAccountTx')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedByDay.map(group => (
                <div
                  key={group.dayKey}
                  className="rounded-xl border border-slate-800 budget-group-card overflow-hidden"
                >
                  <div className="px-3 sm:px-4 py-2 bg-slate-800/80 border-b border-slate-800 border-l-2 border-l-indigo-500 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200 tracking-wide truncate">
                      {group.label}
                    </span>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <span className="text-[10px] font-medium text-slate-400">{t('accounts.detail.dayBalanceLabel')}</span>
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          group.balanceAfterDay < -0.005 ? 'text-rose-400' : 'text-slate-200'
                        }`}
                      >
                        {formatCurrency(group.balanceAfterDay)}
                      </span>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-800/50">
                    {group.rows.map(row => (
                      <TransactionItem
                        key={row.key}
                        tx={row.tx}
                        accountName={accountMap.get(row.tx.accountId)?.name ?? account.name}
                        transferAccountName={
                          row.tx.transferAccountId ? accountMap.get(row.tx.transferAccountId)?.name : undefined
                        }
                        currentAccountId={account.id}
                        categoryName={row.tx.categoryId ? categoryMap.get(row.tx.categoryId)?.name : undefined}
                        installmentGroup={row.installmentGroup}
                        isSplit={row.isSplit}
                        timeOnly
                        onEdit={row.onEdit}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Form de nova transação */}
        {showTxForm && (
          <TransactionForm
            defaultAccountId={accountId}
            onClose={() => setShowTxForm(false)}
          />
        )}

        {/* Form de edição de transação */}
        {editingTx && (
          <TransactionForm
            transaction={editingTx}
            onClose={() => setEditingTx(null)}
          />
        )}

        {/* Form de edição de conta */}
        {showAccForm && <AccountForm account={account} onClose={() => setShowAccForm(false)} />}

        {/* Modal de Pagamento do Cartão */}
        {showPayCardForm && (
          <TransactionForm
            defaultMode="transfer"
            defaultTransferAccountId={accountId}
            defaultAmount={
              invoiceOverview && invoiceOverview.current.remainingDue > 0.005
                ? invoiceOverview.current.remainingDue
                : balance < 0
                ? Math.abs(balance)
                : undefined
            }
            defaultPayee={t('accounts.detail.defaultPayCardPayee', { name: account.name })}
            onClose={() => setShowPayCardForm(false)}
          />
        )}
      </div>
    </div>
  )
}
