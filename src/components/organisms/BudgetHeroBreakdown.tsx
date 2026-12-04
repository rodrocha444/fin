// src/components/organisms/BudgetHeroBreakdown.tsx — Demonstrativo expansível ("Raio-X") da composição do valor A Orçar
import { useTranslation, Trans } from 'react-i18next'
import { CreditCard, Info } from 'lucide-react'
import { formatCurrency } from '@/utils/format'
import type { BudgetSummary, CardInvoiceSummary } from '@/types'

interface BudgetHeroBreakdownProps {
  summary: BudgetSummary
  isFuture: boolean
  isProjectedView: boolean
  futureViewMode: 'accumulated' | 'isolated'
  heroValue: number
  heroLabel: string
  onSelectCardInvoice?: (invoice: CardInvoiceSummary) => void
}

const round2 = (v: number) => {
  const r = Math.round(v * 100) / 100
  return Math.abs(r) < 0.005 ? 0 : r
}

function formatSigned(value: number, forceSign: '+' | '-' | 'auto' = 'auto'): string {
  const clean = round2(value)
  if (Math.abs(clean) < 0.005) return formatCurrency(0)
  if (forceSign === '+') return `+${formatCurrency(Math.abs(clean))}`
  if (forceSign === '-') return `-${formatCurrency(Math.abs(clean))}`
  return clean > 0 ? `+${formatCurrency(clean)}` : `-${formatCurrency(Math.abs(clean))}`
}

export default function BudgetHeroBreakdown({
  summary,
  isFuture,
  isProjectedView,
  futureViewMode,
  heroValue,
  heroLabel,
  onSelectCardInvoice,
}: BudgetHeroBreakdownProps) {
  const { t } = useTranslation()
  const checkingBalance = round2(summary.checkingBalance ?? 0)
  const pendingIncome = round2(summary.pendingExpectedIncome ?? 0)
  const scheduledIncome = round2(summary.scheduledCheckingIncome ?? 0)
  const scheduledOutflows = round2(summary.scheduledCheckingOutflows ?? 0)
  const positiveAvailable = round2(summary.positiveAvailable ?? 0)
  const invoicesDue = round2(summary.currentInvoicesDue ?? 0)
  const openCards = (summary.cardInvoices ?? []).filter(c => c.remainingDue > 0.005)

  const rollover = round2(summary.rolloverFromPreviousMonth ?? 0)
  const inheritedProjection = futureViewMode === 'accumulated' ? summary.inheritedProjection : undefined
  const futureCombinedIncome = inheritedProjection?.income ?? round2(pendingIncome + (summary.totalIncome ?? 0))
  const futureReservedExpenses = inheritedProjection?.reservedExpenses ?? positiveAvailable
  const releasedInvoiceReserves = isFuture && futureViewMode === 'accumulated'
    ? round2(summary.releasedInvoiceReserves ?? 0)
    : 0

  const totalColor =
    heroValue > 0.005
      ? 'text-emerald-400'
      : heroValue < -0.005
      ? 'text-rose-400'
      : 'text-slate-300'

  return (
    <div className="mt-2.5 pt-2.5 border-t border-slate-800/90 text-[11px] sm:text-xs space-y-1.5 max-h-[42vh] overflow-y-auto pr-0.5 fade-in">
      {!isFuture ? (
        <>
          {/* 1. Saldo em conta corrente */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-300 truncate">{t('budget.breakdown.checkingBalance')}</span>
            <span
              className={`font-semibold tabular-nums flex-shrink-0 ${
                checkingBalance > 0.005
                  ? 'text-emerald-400'
                  : checkingBalance < -0.005
                  ? 'text-rose-400'
                  : 'text-slate-400'
              }`}
            >
              {formatSigned(checkingBalance)}
            </span>
          </div>

          {isProjectedView && scheduledIncome > 0.005 && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">{t('budget.breakdown.scheduledIncome')}</span>
              <span className="font-semibold tabular-nums text-emerald-400 flex-shrink-0">
                {formatSigned(scheduledIncome, '+')}
              </span>
            </div>
          )}

          {/* 2. Receitas a receber (apenas no modo Com a receber) */}
          {isProjectedView && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">{t('budget.breakdown.pendingIncome')}</span>
              <span
                className={`font-semibold tabular-nums flex-shrink-0 ${
                  pendingIncome > 0.005 ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {formatSigned(pendingIncome, '+')}
              </span>
            </div>
          )}

          {/* 3. Reservado nas categorias */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-300 truncate">{t('budget.breakdown.reservedCategories')}</span>
            <span
              className={`font-semibold tabular-nums flex-shrink-0 ${
                positiveAvailable > 0.005 ? 'text-rose-300' : 'text-slate-500'
              }`}
            >
              {formatSigned(positiveAvailable, '-')}
            </span>
          </div>

          {/* 4. Reservado para faturas de cartão do mês */}
          {(invoicesDue > 0.005 || openCards.length > 0) && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-amber-200 font-medium flex items-center gap-1.5 min-w-0">
                  <CreditCard className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <span className="truncate">{t('budget.breakdown.reservedInvoices')}</span>
                </span>
                <span className="font-semibold tabular-nums text-amber-300 flex-shrink-0">
                  {formatSigned(invoicesDue, '-')}
                </span>
              </div>

              {openCards.length > 0 && (
                <div className="pl-4 space-y-0.5 border-l border-amber-500/30 ml-1.5">
                  {openCards.map(card => (
                    <button
                      key={card.accountId}
                      type="button"
                      onClick={() => onSelectCardInvoice?.(card)}
                      className="w-full flex items-center justify-between gap-2 py-0.5 text-[10px] sm:text-[11px] text-slate-400 hover:text-amber-200 transition-colors text-left cursor-pointer"
                      title={t('budget.breakdown.cardTxTooltip', { name: card.accountName })}
                    >
                      <span className="truncate">
                        {card.accountName}
                        {card.paymentDueDay ? ` · ${t('budget.breakdown.invoiceDueDay', { day: card.paymentDueDay })}` : ''}
                      </span>
                      <span className="tabular-nums font-medium text-amber-300/90 flex-shrink-0">
                        {formatCurrency(card.remainingDue)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-start gap-1.5 p-2 rounded-lg bg-[#0e0e11] border border-amber-500/20 text-[10px] sm:text-[11px] text-slate-400 leading-snug">
                <Info className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                <span>
                  <Trans
                    i18nKey="budget.breakdown.cardExplanation"
                    components={{ 1: <strong className="text-slate-200" /> }}
                  />
                </span>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Mês Futuro: Acumulado vs Só este mês */}
          {futureViewMode === 'accumulated' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300 truncate">{t('budget.breakdown.priorProjected')}</span>
                <span
                  className={`font-semibold tabular-nums flex-shrink-0 ${
                    rollover > 0.005
                      ? 'text-emerald-400'
                      : rollover < -0.005
                      ? 'text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  {formatSigned(rollover)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300 truncate">
                  {t(inheritedProjection ? 'budget.breakdown.inheritedIncome' : 'budget.breakdown.expectedIncomeMonth')}
                </span>
                <span
                  className={`font-semibold tabular-nums flex-shrink-0 ${
                    futureCombinedIncome > 0.005 ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {formatSigned(futureCombinedIncome, '+')}
                </span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">{t('budget.breakdown.expectedIncomeMonth')}</span>
              <span
                className={`font-semibold tabular-nums flex-shrink-0 ${
                  futureCombinedIncome > 0.005 ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {formatSigned(futureCombinedIncome, '+')}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-300 truncate">
              {t(inheritedProjection ? 'budget.breakdown.inheritedReserve' : 'budget.breakdown.reservedCategories')}
            </span>
            <span
              className={`font-semibold tabular-nums flex-shrink-0 ${
                futureReservedExpenses > 0.005 ? 'text-rose-300' : 'text-slate-500'
              }`}
            >
              {formatSigned(futureReservedExpenses, '-')}
            </span>
          </div>

          {invoicesDue > 0.005 && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-amber-200 font-medium flex items-center gap-1.5 min-w-0">
                  <CreditCard className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <span className="truncate">{t('budget.breakdown.expectedInvoicesMonth')}</span>
                </span>
                <span className="font-semibold tabular-nums text-amber-300 flex-shrink-0">
                  {formatSigned(invoicesDue, '-')}
                </span>
              </div>

              {openCards.length > 0 && (
                <div className="pl-4 space-y-0.5 border-l border-amber-500/30 ml-1.5">
                  {openCards.map(card => (
                    <button
                      key={card.accountId}
                      type="button"
                      onClick={() => onSelectCardInvoice?.(card)}
                      className="w-full flex items-center justify-between gap-2 py-0.5 text-[10px] sm:text-[11px] text-slate-400 hover:text-amber-200 transition-colors text-left cursor-pointer"
                      title={t('budget.breakdown.cardFutureTxTooltip', { name: card.accountName })}
                    >
                      <span className="truncate">
                        {card.accountName}
                        {card.paymentDueDay ? ` · ${t('budget.breakdown.invoiceDueDay', { day: card.paymentDueDay })}` : ''}
                      </span>
                      <span className="tabular-nums font-medium text-amber-300/90 flex-shrink-0">
                        {formatCurrency(card.remainingDue)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

        </>
      )}

      {scheduledOutflows > 0.005 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-300">{t('budget.breakdown.scheduledOutflows')}</span>
          <span className="font-semibold tabular-nums text-rose-300 flex-shrink-0">
            {formatSigned(scheduledOutflows, '-')}
          </span>
        </div>
      )}

      {releasedInvoiceReserves > 0.005 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-300">{t('budget.breakdown.releasedInvoiceReserves')}</span>
          <span className="font-semibold tabular-nums text-emerald-400 flex-shrink-0">
            {formatSigned(releasedInvoiceReserves, '+')}
          </span>
        </div>
      )}

      {/* Linha final de fechamento */}
      <div className="pt-1.5 border-t border-slate-800/90 flex items-center justify-between gap-2 font-bold">
        <span className="text-slate-200 truncate">= {heroLabel}</span>
        <span className={`tabular-nums flex-shrink-0 ${totalColor}`}>
          {formatCurrency(heroValue)}
        </span>
      </div>
    </div>
  )
}
