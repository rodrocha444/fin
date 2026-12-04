// src/components/organisms/BudgetCardInvoiceModal.tsx — Modal de detalhes e pagamento rápido de fatura a partir do Orçamento
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation, Trans } from 'react-i18next'
import {
  CreditCard,
  Receipt,
  ArrowDownLeft,
  ExternalLink,
  Info,
} from 'lucide-react'
import { format } from 'date-fns'
import { useFinancialData } from '@/context/FinancialDataContext'
import {
  formatCurrency,
  formatMonthLabel,
  compareTransactionsByDate,
} from '@/utils/format'
import { getAppLanguage } from '@/utils/localePreferences'
import { getInvoiceDueMonth } from '@/utils/invoices'
import Modal from '@/components/atoms/Modal'
import TransactionForm from '@/components/organisms/TransactionForm'
import type { CardInvoiceSummary, Transaction } from '@/types'

interface BudgetCardInvoiceModalProps {
  month: string
  isFuture: boolean
  invoice: CardInvoiceSummary
  onClose: () => void
}

function toMonthKeyLocal(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date)
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  return `${y}-${m < 10 ? '0' : ''}${m}`
}

export default function BudgetCardInvoiceModal({
  month,
  isFuture,
  invoice,
  onClose,
}: BudgetCardInvoiceModalProps) {
  const { t } = useTranslation()
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [showPayForm, setShowPayForm] = useState(false)

  const { transactions = [], categories = [] } = useFinancialData()
  const categoryMap = useMemo(
    () => new Map(categories.map(c => [c.id!, c])),
    [categories]
  )

  const invoiceTxs = useMemo(() => {
    const accId = invoice.accountId
    const closingDay = invoice.statementClosingDay

    return transactions
      .filter(tx => {
        const isSource = tx.accountId === accId
        const isIncomingPayment = tx.type === 'transfer' && tx.transferAccountId === accId
        if (!isSource && !isIncomingPayment) return false

        if (isIncomingPayment) {
          return toMonthKeyLocal(tx.date) === month
        }
        return getInvoiceDueMonth(tx.date, closingDay) === month
      })
      .sort(compareTransactionsByDate)
  }, [transactions, invoice.accountId, invoice.statementClosingDay, month])

  const unpaidPrior = Math.max(
    0,
    Math.round((invoice.previousBalance - invoice.monthPayments) * 100) / 100
  )

  return (
    <>
      <Modal
        isOpen={true}
        onClose={onClose}
        size="lg"
        title={
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-100 text-base">
              {t('budget.invoiceModal.title', { name: invoice.accountName })}
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-700/50">
              {formatMonthLabel(month)}
            </span>
          </div>
        }
        description={
          [
            invoice.statementClosingDay
              ? t('budget.invoiceModal.closesDay', { day: invoice.statementClosingDay })
              : null,
            invoice.paymentDueDay
              ? t('budget.invoiceModal.dueDay', { day: invoice.paymentDueDay })
              : null,
          ]
            .filter(Boolean)
            .join(' · ') || t('budget.invoiceModal.defaultDesc')
        }
        icon={
          <div
            className="w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0"
            style={{
              backgroundColor: '#141417',
              borderColor: invoice.accountColor || '#f59e0b',
              color: invoice.accountColor || '#f59e0b',
            }}
          >
            <CreditCard className="w-4 h-4" />
          </div>
        }
        headerRight={
          !isFuture && invoice.remainingDue > 0.005 ? (
            <button
              type="button"
              onClick={() => setShowPayForm(true)}
              className="btn-primary py-1.5 px-3 text-xs font-semibold flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 mr-1"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>{t('budget.invoiceModal.payButton')}</span>
            </button>
          ) : undefined
        }
      >
        <div>
          {/* Resumo superior + explicação */}
          <div className="px-4 py-3 sm:px-5 border-b border-slate-800/70 space-y-2.5">
            <div className="grid grid-cols-3 gap-2 sm:gap-3 p-3 bg-[#0e0e11] rounded-xl border border-slate-800">
              <div>
                <p className="text-[10px] text-slate-500 font-medium">{t('budget.invoiceModal.chargesInCycle')}</p>
                <p className="text-xs sm:text-base font-bold text-slate-200 tabular-nums">
                  {formatCurrency(invoice.monthCharges)}
                </p>
                {unpaidPrior > 0.005 && (
                  <p className="text-[10px] text-amber-400 tabular-nums mt-0.5">
                    {t('budget.invoiceModal.priorUnpaid', { amount: formatCurrency(unpaidPrior) })}
                  </p>
                )}
              </div>

              <div>
                <p className="text-[10px] text-slate-500 font-medium">{t('budget.invoiceModal.paidInMonth')}</p>
                <p className="text-xs sm:text-base font-bold text-emerald-400 tabular-nums">
                  {formatCurrency(invoice.monthPayments)}
                </p>
              </div>

              <div>
                <p className="text-[10px] text-slate-500 font-medium">{t('budget.invoiceModal.reservedToPay')}</p>
                <p
                  className={`text-xs sm:text-base font-bold tabular-nums ${
                    invoice.remainingDue > 0.005 ? 'text-amber-300' : 'text-emerald-400'
                  }`}
                >
                  {formatCurrency(invoice.remainingDue)}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#0e0e11] border border-amber-500/25 text-[11px] text-slate-300 leading-relaxed">
              <Info className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <span>
                <Trans
                  i18nKey="budget.invoiceModal.explanation"
                  components={{ 1: <strong /> }}
                />
              </span>
            </div>

            <div className="flex items-center justify-end">
              <Link
                to={`/accounts/${invoice.accountId}`}
                onClick={onClose}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                <span>{t('budget.invoiceModal.openCardAccount')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Lista de transações que compõem a fatura */}
          <div className="divide-y divide-slate-800/60">
            {invoiceTxs.length === 0 ? (
              <div className="py-12 px-4 text-center text-slate-500 text-xs">
                <Receipt className="w-8 h-8 text-slate-700 mx-auto mb-2" />
                <p className="font-medium text-slate-400">
                  {t('budget.invoiceModal.emptyTitle')}
                </p>
                {unpaidPrior > 0.005 && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {t('budget.invoiceModal.emptyPriorNote', { amount: formatCurrency(unpaidPrior) })}
                  </p>
                )}
              </div>
            ) : (
              invoiceTxs.map(tx => {
                const isIncomingPayment =
                  tx.type === 'transfer' && tx.transferAccountId === invoice.accountId
                const isCredit = isIncomingPayment || tx.type === 'income'
                const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name : undefined

                return (
                  <button
                    key={tx.id ?? `${new Date(tx.date).getTime()}-${tx.payee}-${tx.amount}`}
                    type="button"
                    onClick={() => setEditingTx(tx)}
                    className="w-full px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] text-slate-500 tabular-nums flex-shrink-0">
                          {format(new Date(tx.date), getAppLanguage() === 'en' ? 'MM/dd' : 'dd/MM')}
                        </span>
                        <span className="text-xs sm:text-sm font-medium text-slate-200 truncate">
                          {tx.payee}
                        </span>
                      </div>
                      <span className="text-[10px] sm:text-[11px] text-slate-500 block mt-0.5 truncate">
                        {isIncomingPayment
                          ? t('budget.invoiceModal.invoicePaymentLabel')
                          : catName || t('budget.invoiceModal.uncategorizedLabel')}
                      </span>
                    </div>

                    <span
                      className={`text-xs sm:text-sm font-semibold tabular-nums flex-shrink-0 ${
                        isCredit ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatCurrency(tx.amount)}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      </Modal>

      {editingTx && (
        <TransactionForm
          transaction={editingTx}
          onClose={() => setEditingTx(null)}
        />
      )}

      {showPayForm && (
        <TransactionForm
          defaultMode="transfer"
          defaultTransferAccountId={invoice.accountId}
          defaultAmount={invoice.remainingDue > 0.005 ? invoice.remainingDue : undefined}
          defaultPayee={t('budget.invoiceModal.defaultPaymentPayee', { name: invoice.accountName })}
          onClose={() => setShowPayForm(false)}
        />
      )}
    </>
  )
}
