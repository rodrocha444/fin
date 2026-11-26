// src/pages/AccountDetailPage.tsx — Página dedicada ao histórico e detalhes da conta
import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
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
import { useAccount, useAccounts, useAccountBalance } from '@/hooks/useAccounts'
import {
  useAccountTransactions,
  useCreditCardPurchases,
  type CreditCardPurchase,
} from '@/hooks/useTransactions'
import { useCategoriesWithGroups } from '@/hooks/useBudget'
import { deleteTransaction, deleteInstallmentGroup, deleteSplitTransaction } from '@/services/api/transactions'
import { deleteAccount } from '@/services/api/accounts'
import { formatCurrency, formatMonthLabel, currentMonth, accountTypeLabel, compareTransactionsByDate } from '@/utils/format'
import TransactionForm from '@/components/organisms/TransactionForm'
import AccountForm from '@/components/organisms/AccountForm'
import { useConfirm, useAlert } from '@/context/ConfirmContext'
import SearchBar from '@/components/atoms/SearchBar'
import MonthNavigator from '@/components/atoms/MonthNavigator'
import CreditCardPurchaseItem from '@/components/molecules/CreditCardPurchaseItem'
import TransactionItem from '@/components/molecules/TransactionItem'
import type { Transaction } from '@/types'

function accountIcon(type: string) {
  if (type === 'credit_card') return <CreditCard className="w-5 h-5" />
  if (type === 'off_budget') return <TrendingUp className="w-5 h-5" />
  return <Landmark className="w-5 h-5" />
}

export default function AccountDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const accountId = id

  const accounts = useAccounts()
  const accountMap = new Map(accounts?.map(a => [a.id!, a]) ?? [])

  const account = useAccount(accountId)
  const balance = useAccountBalance(accountId) ?? 0
  const isCreditCard = account?.type === 'credit_card'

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

  const confirm = useConfirm()
  const showAlert = useAlert()

  if (accountId === undefined || (account === undefined && transactions === undefined)) {
    return (
      <div
        className="p-6 text-slate-500 text-sm flex items-center justify-center h-48"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.5rem)' }}
      >
        Carregando conta…
      </div>
    )
  }

  if (!account) {
    return (
      <div
        className="p-4 sm:p-6 space-y-4 fade-in max-w-5xl mx-auto"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}
      >
        <Link to="/accounts" className="btn-ghost inline-flex items-center gap-2 text-xs">
          <ArrowLeft className="w-4 h-4" /> Voltar para Contas
        </Link>
        <div className="card text-center py-12">
          <p className="text-slate-400 text-sm">Conta não encontrada.</p>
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

  const handleDeleteTx = async (tx: Transaction) => {
    if (tx.splitGroupId) {
      const splitCount = (transactions ?? []).filter(t => t.splitGroupId === tx.splitGroupId).length
      const ok = await confirm({
        title: 'Excluir transação dividida?',
        message: `Excluir a transação dividida "${tx.payee}" e todas as suas ${splitCount} partes?`,
        confirmText: 'Excluir todas',
        variant: 'danger',
      })
      if (!ok) return
      await deleteSplitTransaction(tx.splitGroupId)
      return
    }
    if (!tx.id) return
    const ok = await confirm({
      title: tx.installmentGroupId ? 'Excluir parcela?' : 'Excluir transação?',
      message: `Deseja realmente excluir a transação "${tx.payee}"?`,
      confirmText: 'Excluir',
      variant: 'danger',
    })
    if (!ok) return
    await deleteTransaction(tx.id)
  }

  const handleDeletePurchase = async (p: CreditCardPurchase) => {
    if (p.isInstallment && p.groupId) {
      const ok = await confirm({
        title: 'Excluir compra parcelada?',
        message: `Excluir a compra parcelada "${p.payee}" (${p.installmentCount} parcelas)? Todas as parcelas futuras serão removidas.`,
        confirmText: 'Excluir compra',
        variant: 'danger',
      })
      if (!ok) return
      await deleteInstallmentGroup(p.groupId)
    } else if (p.splitGroupId) {
      const ok = await confirm({
        title: 'Excluir transação dividida?',
        message: `Esta transação faz parte de uma divisão de categorias (${p.payee}). Deseja excluir todas as partes deste rateio?`,
        confirmText: 'Excluir todas',
        variant: 'danger',
      })
      if (!ok) return
      await deleteSplitTransaction(p.splitGroupId)
    } else if (p.transactionId) {
      const ok = await confirm({
        title: 'Excluir transação?',
        message: `Deseja excluir a transação "${p.payee}"?`,
        confirmText: 'Excluir',
        variant: 'danger',
      })
      if (!ok) return
      await deleteTransaction(p.transactionId)
    }
  }

  const handleDeleteAccount = async () => {
    if (!account.id) return
    const ok = await confirm({
      title: 'Excluir Conta?',
      message: `Deseja realmente excluir a conta "${account.name}"? Todos os lançamentos vinculados a ela serão afetados.`,
      confirmText: 'Excluir Conta',
      variant: 'danger',
    })
    if (!ok) return
    try {
      await deleteAccount(account.id)
      navigate('/accounts')
    } catch (e: any) {
      await showAlert({
        title: 'Erro ao Excluir Conta',
        message: e.message || 'Não foi possível excluir a conta.',
        variant: 'danger',
      })
    }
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

  return (
    <div className="fade-in">
      {/* Header com suporte à statusbar / safe-area */}
      <div
        className="flex items-center justify-between px-3 sm:px-6 pb-3 border-b border-slate-800 bg-slate-900"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}
      >
        <button
          onClick={() => navigate('/accounts')}
          className="btn-ghost inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-slate-100 py-1.5 px-2.5 rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Contas</span>
        </button>

        <div className="flex items-center gap-2">
          {isCreditCard && (
            <button
              type="button"
              onClick={() => setShowPayCardForm(true)}
              className="btn-primary py-1.5 px-3 text-xs flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 border-emerald-500"
              title="Registrar pagamento do cartão"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Pagar Cartão</span>
            </button>
          )}

          <button
            onClick={() => setShowAccForm(true)}
            className="btn-secondary py-1.5 px-3 text-xs flex items-center gap-1.5"
            title="Editar conta"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Editar</span>
          </button>
          <button
            onClick={handleDeleteAccount}
            className="btn-danger py-1.5 px-3 text-xs flex items-center gap-1.5"
            title="Excluir conta"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Excluir</span>
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-6 space-y-4 sm:space-y-6 max-w-5xl mx-auto">
        {/* Card principal com detalhes da conta */}
        <div
          className="card p-4 sm:p-6 relative overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${account.color}15 0%, transparent 70%)`,
            borderColor: account.color + '40',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg"
                style={{ backgroundColor: account.color + '30', color: account.color }}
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
                {account.type === 'credit_card' && account.creditLimit && (
                  <p className="text-xs text-slate-400 mt-1">
                    Limite: <span className="font-semibold text-slate-200">{formatCurrency(account.creditLimit)}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
              <div className="text-left sm:text-right">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Saldo Atual</p>
                <p className={`text-xl sm:text-2xl font-bold tabular-nums ${isNeg ? 'text-rose-400' : 'text-slate-100'}`}>
                  {formatCurrency(balance)}
                </p>

                {account.type === 'credit_card' && account.creditLimit && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    Disponível: <span className="font-medium text-emerald-400">{formatCurrency(account.creditLimit + balance)}</span>
                  </p>
                )}
              </div>

              <button
                onClick={() => setShowTxForm(true)}
                className="btn-primary py-2.5 px-4 text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-indigo-600/30"
              >
                <Plus className="w-4 h-4" />
                <span>Nova transação</span>
              </button>
            </div>
          </div>
        </div>

        {/* Seção de histórico paginado por mês (Compras para Cartão, Transações para demais contas) */}
        <div className="card p-0 overflow-hidden">
          {/* Barra de navegação por mês e busca */}
          <div className="p-3 sm:p-4 bg-slate-900/60 border-b border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <MonthNavigator month={month} onChangeMonth={setMonth} />
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <span className="font-medium hidden sm:inline">
                  {isCreditCard ? 'Compras:' : 'Lançamentos:'}
                </span>
                <span className="text-slate-300 font-semibold tabular-nums">
                  {isCreditCard ? filteredPurchases.length : filteredTxs.length} {((isCreditCard ? filteredPurchases.length : filteredTxs.length) === 1 ? 'item' : 'itens')}
                </span>
              </div>
            </div>

            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder={isCreditCard ? 'Buscar compra neste mês…' : 'Buscar favorecido ou nota…'}
              className="max-w-md w-full sm:w-auto"
            />
          </div>

          {/* Lista de Compras (Cartão de Crédito) ou Transações (Contas) */}
          <div className="divide-y divide-slate-800/60">
            {isCreditCard ? (
              // Modo Cartão de Crédito: Histórico consolidado de compras do mês
              filteredPurchases.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-500 text-xs px-4 text-center">
                  <CreditCard className="w-10 h-10 text-slate-700" />
                  <p className="text-sm font-medium text-slate-400">
                    {search
                      ? 'Nenhuma compra encontrada para a busca'
                      : `Nenhuma compra registrada em ${formatMonthLabel(month)}`}
                  </p>
                  <button
                    onClick={() => setShowTxForm(true)}
                    className="btn-secondary text-xs mt-1 flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Lançar compra
                  </button>
                </div>
              ) : (
                filteredPurchases.map(p => (
                  <CreditCardPurchaseItem
                    key={p.id}
                    purchase={p}
                    categoryName={p.categoryId ? categoryMap.get(p.categoryId)?.name : undefined}
                    onEdit={() => handleEditPurchase(p)}
                    onDelete={() => handleDeletePurchase(p)}
                  />
                ))
              )
            ) : (
              // Modo Padrão: Transações normais de conta corrente/poupança do mês
              filteredTxs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-500 text-xs px-4 text-center">
                  <Landmark className="w-10 h-10 text-slate-700" />
                  <p className="text-sm font-medium text-slate-400">
                    {search
                      ? 'Nenhuma transação encontrada para a busca'
                      : `Nenhuma transação registrada em ${formatMonthLabel(month)}`}
                  </p>
                  <button
                    onClick={() => setShowTxForm(true)}
                    className="btn-secondary text-xs mt-1 flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Lançar transação
                  </button>
                </div>
              ) : (
                filteredTxs.map(tx => (
                  <TransactionItem
                    key={tx.id}
                    tx={tx}
                    accountName={accountMap.get(tx.accountId)?.name ?? account.name}
                    transferAccountName={tx.transferAccountId ? accountMap.get(tx.transferAccountId)?.name : undefined}
                    currentAccountId={account.id}
                    categoryName={tx.categoryId ? categoryMap.get(tx.categoryId)?.name : undefined}
                    onEdit={() => setEditingTx(tx)}
                    onDelete={() => handleDeleteTx(tx)}
                  />
                ))
              )
            )}
          </div>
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
            defaultAmount={balance < 0 ? Math.abs(balance) : undefined}
            defaultPayee={`Pagamento ${account.name}`}
            onClose={() => setShowPayCardForm(false)}
          />
        )}
      </div>
    </div>
  )
}
