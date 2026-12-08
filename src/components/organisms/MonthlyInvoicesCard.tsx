// src/components/organisms/MonthlyInvoicesCard.tsx — Gráfico discreto mensal do montante de faturas de cartão de crédito
import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CreditCard,
  Layers,
  Info,
  X,
  CalendarClock,
} from 'lucide-react'
import {
  format,
  subMonths,
  startOfYear,
  parseISO,
  addMonths,
} from 'date-fns'
import { useFinancialData } from '@/context/FinancialDataContext'
import { formatCurrency } from '@/utils/format'
import { getIntlLocale } from '@/utils/localePreferences'
import { useAccountingStartDate } from '@/utils/accountingPeriod'
import {
  computeMonthlyInvoicesSeries,
  getInvoiceDueMonth,
} from '@/utils/invoices'
import BarChart, { type BarChartItem, type BarChartSegment } from '@/components/atoms/BarChart'
import Select, { type SelectOption } from '@/components/atoms/Select'

type TimeRangePreset = '6m' | '12m' | 'ytd' | 'all'

interface MonthlyInvoicesCardProps {
  currentActiveMonth?: string
  onSelectMonthBar: (month: string, accountId?: string) => void
}

export default function MonthlyInvoicesCard({
  currentActiveMonth,
  onSelectMonthBar,
}: MonthlyInvoicesCardProps) {
  const { t, i18n } = useTranslation()
  const [rangePreset, setRangePreset] = useState<TimeRangePreset>('6m')
  const [selectedCardId, setSelectedCardId] = useState<string>('')
  const [isStackedView, setIsStackedView] = useState<boolean>(true)
  const [includeFuture, setIncludeFuture] = useState<boolean>(false)

  const { accounts = [], transactions = [] } = useFinancialData()
  const accStart = useAccountingStartDate()

  const creditCards = useMemo(() => {
    return accounts.filter(a => a.type === 'credit_card' && a.isActive !== false && a.id)
  }, [accounts])

  const effectiveCardId = useMemo(() => {
    if (!selectedCardId) return ''
    return creditCards.some(c => c.id === selectedCardId) ? selectedCardId : ''
  }, [selectedCardId, creditCards])

  const selectedCard = useMemo(() => {
    if (!effectiveCardId) return null
    return creditCards.find(c => c.id === effectiveCardId) ?? null
  }, [effectiveCardId, creditCards])

  const cardSelectOptions = useMemo<SelectOption[]>(() => {
    return creditCards.map(c => ({
      value: c.id!,
      label: c.name,
    }))
  }, [creditCards])

  // Detecta o mês mais distante de faturas futuras já lançadas (ex.: parcelas)
  const latestFutureDueMonth = useMemo(() => {
    if (creditCards.length === 0) return null
    const todayMonth = format(new Date(), 'yyyy-MM')
    const cardMap = new Map(
      creditCards
        .filter(c => !effectiveCardId || c.id === effectiveCardId)
        .map(c => [c.id!, c])
    )
    let maxFuture: string | null = null

    for (const tx of transactions) {
      if (!tx.accountId) continue
      const card = cardMap.get(tx.accountId)
      if (!card) continue
      if (tx.type !== 'expense' && tx.type !== 'income' && !(tx.type === 'transfer' && tx.transferAccountId !== tx.accountId)) {
        continue
      }
      const dueMonth = getInvoiceDueMonth(tx.date, card.statementClosingDay)
      if (dueMonth > todayMonth && (!maxFuture || dueMonth > maxFuture)) {
        maxFuture = dueMonth
      }
    }

    return maxFuture
  }, [creditCards, effectiveCardId, transactions])

  const todayMonthKey = format(new Date(), 'yyyy-MM')

  // Gera a lista discreta de meses para o período selecionado
  const monthsList = useMemo(() => {
    const today = new Date()
    const referenceDate = parseISO(`${format(today, 'yyyy-MM')}-01`)

    let start: Date
    let end: Date = referenceDate

    if (includeFuture && latestFutureDueMonth) {
      const futureEnd = parseISO(`${latestFutureDueMonth}-01`)
      const maxFutureEnd = addMonths(referenceDate, 12)
      end = futureEnd > maxFutureEnd ? maxFutureEnd : futureEnd
    }

    if (rangePreset === '6m') {
      start = subMonths(referenceDate, 5)
    } else if (rangePreset === '12m') {
      start = subMonths(referenceDate, 11)
    } else if (rangePreset === 'ytd') {
      start = startOfYear(referenceDate)
    } else {
      let earliestMonth: string | null = accStart ? accStart.substring(0, 7) : null

      if (!earliestMonth && creditCards.length > 0) {
        const cardMap = new Map(creditCards.map(c => [c.id!, c]))
        for (const tx of transactions) {
          if (!tx.accountId) continue
          const card = cardMap.get(tx.accountId)
          if (!card) continue
          const dueMonth = getInvoiceDueMonth(tx.date, card.statementClosingDay)
          if (!earliestMonth || dueMonth < earliestMonth) {
            earliestMonth = dueMonth
          }
        }
      }

      if (earliestMonth) {
        start = parseISO(`${earliestMonth}-01`)
      } else {
        start = subMonths(referenceDate, 11)
      }

      const maxPast = subMonths(referenceDate, 35)
      if (start < maxPast) {
        start = maxPast
      }
      if (start > referenceDate) {
        start = referenceDate
      }
    }

    const list: string[] = []
    let curr = start
    while (curr <= end || format(curr, 'yyyy-MM') === format(end, 'yyyy-MM')) {
      const mKey = format(curr, 'yyyy-MM')
      if (!list.includes(mKey)) {
        list.push(mKey)
      }
      curr = addMonths(curr, 1)
      if (list.length >= 48) break
    }

    return list
  }, [rangePreset, transactions, creditCards, accStart, includeFuture, latestFutureDueMonth])

  const series = useMemo(() => {
    return computeMonthlyInvoicesSeries(
      accounts,
      transactions,
      monthsList,
      effectiveCardId || undefined
    )
  }, [accounts, transactions, monthsList, effectiveCardId])

  const stats = useMemo(() => {
    if (series.length === 0) {
      return { total: 0, average: 0 }
    }
    const total = series.reduce((sum, pt) => sum + pt.total, 0)
    return {
      total,
      average: total / series.length,
    }
  }, [series])

  const hasAnyAmount = useMemo(() => {
    return series.some(pt => pt.total > 0)
  }, [series])

  const canStackByCard = creditCards.length > 1 && !effectiveCardId

  const barChartItems: BarChartItem[] = useMemo(() => {
    const intlLocale = getIntlLocale()

    return series.map(pt => {
      const [yearStr, monthStr] = pt.month.split('-')
      const date = new Date(Number(yearStr), Number(monthStr) - 1, 1)
      const rawLabel = date.toLocaleDateString(intlLocale, { month: 'short' }).replace('.', '')
      const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1)
      const rawFullLabel = date.toLocaleDateString(intlLocale, { month: 'long', year: 'numeric' })
      const baseFullLabel = rawFullLabel.charAt(0).toUpperCase() + rawFullLabel.slice(1)
      const isFuture = pt.month > todayMonthKey
      const fullLabel = selectedCard
        ? `${selectedCard.name} · ${baseFullLabel}${isFuture ? ` (${t('reports.invoices.futureSuffix')})` : ''}`
        : `${baseFullLabel}${isFuture ? ` (${t('reports.invoices.futureSuffix')})` : ''}`

      const isSelected = Boolean(currentActiveMonth && pt.month === currentActiveMonth)

      let badge: string | undefined
      let badgeVariant: 'success' | 'danger' | 'neutral' | 'info' = 'neutral'
      if (pt.changePercent !== undefined) {
        const val = pt.changePercent
        if (val < -0.1) {
          badge = `↓ ${Math.abs(val).toFixed(0)}%`
          badgeVariant = 'success'
        } else if (val > 0.1) {
          badge = `↑ ${val.toFixed(0)}%`
          badgeVariant = 'danger'
        } else {
          badge = '= 0%'
          badgeVariant = 'neutral'
        }
      }

      const segments: BarChartSegment[] | undefined =
        canStackByCard && isStackedView && pt.segments.length > 0
          ? pt.segments.map(seg => ({
              id: seg.accountId,
              label: seg.accountName,
              value: seg.amount,
              color: seg.color,
              count: seg.count,
            }))
          : undefined

      const singleCardColor =
        selectedCard?.color ||
        (creditCards.length === 1 ? creditCards[0].color : undefined)
      const singleColor = singleCardColor || (isFuture ? '#8b5cf6' : '#a855f7')

      return {
        id: pt.month,
        label,
        sublabel: yearStr.slice(2),
        fullLabel,
        value: pt.total,
        color: singleColor,
        badge,
        badgeVariant,
        count: pt.count,
        isActive: isSelected,
        segments,
      }
    })
  }, [series, selectedCard, creditCards, currentActiveMonth, canStackByCard, isStackedView, todayMonthKey, t, i18n.language])

  return (
    <div className="card report-card p-4 sm:p-5 border border-slate-800 space-y-3">
      {/* ── Cabeçalho do Card ────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2.5 min-w-0 pb-3 border-b border-slate-800/80">
        <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20 flex-shrink-0">
          <CreditCard className="w-4 h-4" />
        </div>
        <h2 className="text-sm sm:text-base font-bold text-slate-100 leading-tight min-w-0 truncate">
          {selectedCard
            ? t('reports.invoices.titleCard', { name: selectedCard.name })
            : t('reports.invoices.titleDefault')}
        </h2>
      </div>

      {creditCards.length === 0 ? (
        <div className="rounded-2xl bg-slate-950 border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
          {t('reports.invoices.emptyNoCards')}
        </div>
      ) : (
        <>
          {/* ── Filtros e KPIs do Período ────────────────────────────────────── */}
          <div className="flex flex-col gap-2 w-full">
            {/* Seletor de Período (6M, 12M, YTD, Tudo) */}
            <div className="grid grid-cols-4 gap-1 w-full bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setRangePreset('6m')}
                className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                  rangePreset === '6m'
                    ? 'bg-slate-800 text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                6M
              </button>
              <button
                type="button"
                onClick={() => setRangePreset('12m')}
                className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                  rangePreset === '12m'
                    ? 'bg-slate-800 text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                12M
              </button>
              <button
                type="button"
                onClick={() => setRangePreset('ytd')}
                className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                  rangePreset === 'ytd'
                    ? 'bg-slate-800 text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                YTD
              </button>
              <button
                type="button"
                onClick={() => setRangePreset('all')}
                title={t('reports.invoices.rangeAllTitle')}
                className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                  rangePreset === 'all'
                    ? 'bg-slate-800 text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {t('reports.invoices.rangeAll')}
              </button>
            </div>

            {/* Seletor de Cartão + Toggle Empilhado + Toggle Futuras */}
            {(creditCards.length > 1 || latestFutureDueMonth) && (
              <div className="flex items-stretch gap-2 w-full">
                {creditCards.length > 1 && (
                  <div className="flex-1 min-w-0 flex items-center gap-1 bg-slate-950 pl-2.5 pr-1.5 py-0.5 rounded-xl border border-slate-800 text-xs">
                    <CreditCard className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                    <Select
                      value={effectiveCardId}
                      onChange={setSelectedCardId}
                      size="sm"
                      variant="ghost"
                      align="left"
                      dropdownMinWidth={200}
                      className="flex-1 min-w-0"
                      triggerClassName="px-1 py-1.5 font-semibold text-xs text-slate-200"
                      emptyOptionLabel={t('reports.invoices.allCardsOption')}
                      options={cardSelectOptions}
                    />
                    {effectiveCardId && (
                      <button
                        type="button"
                        onClick={() => setSelectedCardId('')}
                        className="text-slate-400 hover:text-rose-400 p-1 transition-colors"
                        title={t('reports.invoices.clearCardTitle')}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {canStackByCard && (
                  <button
                    type="button"
                    onClick={() => setIsStackedView(prev => !prev)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all flex-shrink-0 ${
                      isStackedView
                        ? 'bg-purple-950 text-purple-300 border-purple-800 shadow-sm'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                    title={
                      isStackedView
                        ? t('reports.invoices.stackedTitle')
                        : t('reports.invoices.singleBarTitle')
                    }
                  >
                    <Layers className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="hidden sm:inline">
                      {isStackedView
                        ? t('reports.invoices.stackedLabel')
                        : t('reports.invoices.singleBarLabel')}
                    </span>
                  </button>
                )}

                {latestFutureDueMonth && (
                  <button
                    type="button"
                    onClick={() => setIncludeFuture(prev => !prev)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all ${
                      creditCards.length <= 1 ? 'w-full' : 'flex-shrink-0'
                    } ${
                      includeFuture
                        ? 'bg-indigo-950 text-indigo-300 border-indigo-800 shadow-sm'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                    title={t('reports.invoices.includeFutureTitle')}
                  >
                    <CalendarClock className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>{t('reports.invoices.includeFutureLabel')}</span>
                  </button>
                )}
              </div>
            )}

            {/* KPIs Rápidos do Período */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 space-y-1">
                <span className="text-[10px] text-slate-500 font-medium block truncate">
                  {selectedCard
                    ? t('reports.invoices.avgCard', { name: selectedCard.name })
                    : t('reports.invoices.avgMonthly')}
                </span>
                <p className="text-sm font-bold text-slate-200 tabular-nums">
                  {formatCurrency(stats.average)}
                </p>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 space-y-1">
                <span className="text-[10px] text-slate-500 font-medium block truncate">
                  {selectedCard
                    ? t('reports.invoices.totalCard', { name: selectedCard.name })
                    : t('reports.invoices.totalPeriod')}
                </span>
                <p className="text-sm font-bold text-purple-400 tabular-nums">
                  {formatCurrency(stats.total)}
                </p>
              </div>
            </div>
          </div>

          {/* ── Gráfico de Barras Discreto por Mês ────────────────────────────── */}
          <div className="pt-2">
            <BarChart
              items={hasAnyAmount ? barChartItems : []}
              height={320}
              orientation="vertical"
              type="expense"
              isStacked={canStackByCard && isStackedView}
              showAverageLine={true}
              emptyMessage={t('reports.invoices.emptyPeriod')}
              onBarClick={item => {
                onSelectMonthBar(item.id, effectiveCardId || undefined)
              }}
              onSegmentClick={(item, seg) => {
                onSelectMonthBar(item.id, seg.id)
              }}
            />
          </div>

          {/* ── Rodapé Informativo ────────────────────────────────────────────── */}
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-2 border-t border-slate-800/60">
            <Info className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
            <span>{t('reports.invoices.footnote')}</span>
          </div>
        </>
      )}
    </div>
  )
}
