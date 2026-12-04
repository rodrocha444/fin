// src/hooks/useNetWorthHistory.ts — Histórico de Patrimônio Líquido Multi-Conta com TanStack Query v5
import { useMemo } from 'react'
import {
  useAccountsQuery,
  useTransactionsQuery,
  useInstallmentGroupsQuery,
  useDebtAccountsQuery,
  useDebtItemsQuery,
} from '@/hooks/queries'
import { format, addDays, addWeeks, addMonths, subDays, subWeeks, subMonths } from 'date-fns'
import { useAccountingStartDate } from '@/utils/accountingPeriod'
import { getAppLanguage, useLocalePreferences } from '@/utils/localePreferences'
import { getDateFnsLocale } from '@/utils/format'
import { getDebtItemStateAtDate } from '@/utils/debts'
import type { Account, Transaction, InstallmentGroup, DebtAccount, DebtItem } from '@/types'

export type Granularity = 'daily' | 'weekly' | 'monthly'

export interface NetWorthPoint {
  date: Date
  dateLabel: string
  netWorth: number
  assets: number
  liabilities: number
  isFuture: boolean
  // Breakdown por Macro (Dentro vs Fora do Orçamento)
  onBudgetTotal: number
  offBudgetTotal: number
  // Breakdown por Tipo de Conta
  checkingTotal: number
  creditCardTotal: number
  offBudgetAccountsTotal: number
  debtReceivableTotal: number
  debtPayableTotal: number
  // Saldos individuais de cada conta (ID -> Saldo)
  accounts: Record<string, number>
}

export interface MonthlyNetWorthVariation {
  variation: number
  variationPct: number
  startNetWorth: number
  endNetWorth: number
  onBudgetVariation: number
  onBudgetVariationPct: number
  startOnBudget: number
  endOnBudget: number
  offBudgetVariation: number
  offBudgetVariationPct: number
  startOffBudget: number
  endOffBudget: number
  isCurrentMonth: boolean
  isFutureMonth: boolean
}

export interface MonthlyNetWorthSnapshot {
  monthKey: string
  label: string
  isFuture: boolean
  prevPoint: NetWorthPoint
  endPoint: NetWorthPoint
}

interface NetWorthComputationData {
  accounts: Account[]
  transactions: Transaction[]
  installmentGroups: InstallmentGroup[]
  debtAccounts: DebtAccount[]
  debtItems: DebtItem[]
}

function round2(v: number): number {
  const r = Math.round(v * 100) / 100
  return Math.abs(r) < 0.005 ? 0 : r
}

/** Constrói mapa de data da compra (startDate) por grupo de parcelamento */
export function buildInstallmentStartMap(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[] = []
): Map<string, Date> {
  const installmentStartMap = new Map<string, Date>()
  for (const g of installmentGroups) {
    if (g.id && g.startDate) {
      installmentStartMap.set(g.id, new Date(g.startDate))
    }
  }
  const knownGroupIds = new Set(installmentStartMap.keys())
  for (const tx of transactions) {
    if (tx.installmentGroupId && !knownGroupIds.has(tx.installmentGroupId)) {
      const txDate = new Date(tx.date)
      const existing = installmentStartMap.get(tx.installmentGroupId)
      if (!existing || txDate < existing) {
        installmentStartMap.set(tx.installmentGroupId, txDate)
      }
    }
  }
  return installmentStartMap
}

/** Retorna a data contábil efetiva da transação (cartões parcelados usam a data da compra) */
export function getEffectiveTransactionDate(
  tx: Transaction,
  accountType: Account['type'] | undefined,
  installmentStartMap: Map<string, Date>
): Date {
  const rawDate = new Date(tx.date)
  if (accountType === 'credit_card' && tx.installmentGroupId) {
    return installmentStartMap.get(tx.installmentGroupId) ?? rawDate
  }
  return rawDate
}

/** Retorna o saldo assinado de um item de cobrança/dívida em uma data específica */
export function getDebtItemSignedBalanceAtDate(
  item: DebtItem,
  targetDate: Date,
  options?: { today?: Date; projectFutureSettlements?: boolean }
): number {
  const itemCreatedAt = new Date(item.createdAt)
  if (itemCreatedAt > targetDate) return 0

  if (item.status === 'settled' || item.status === 'cancelled') {
    if (!item.settledDate) return 0
    if (new Date(item.settledDate) <= targetDate) return 0
  }

  if (
    options?.projectFutureSettlements &&
    options.today &&
    targetDate > options.today &&
    item.status === 'pending' &&
    item.dueDate
  ) {
    const dueDate = new Date(item.dueDate)
    if (dueDate > options.today && dueDate <= targetDate) return 0
  }

  const { amount, type } = getDebtItemStateAtDate(item, targetDate)
  if (amount <= 0) return 0
  return type === 'receivable' ? amount : -amount
}

function computeNetWorthPoints(
  targetDates: Date[],
  granularity: Granularity,
  data: NetWorthComputationData,
  today: Date,
  options?: { projectFutureDebtSettlements?: boolean }
): NetWorthPoint[] {
  const activeAccounts = data.accounts.filter(a => a.isActive !== false)
  const activeDebtAccounts = data.debtAccounts.filter(d => d.isActive !== false)

  if (activeAccounts.length === 0 && activeDebtAccounts.length === 0) return []

  const installmentStartMap = buildInstallmentStartMap(data.transactions, data.installmentGroups)
  const accountTypeMap = new Map(activeAccounts.map(a => [a.id!, a.type]))

  // Eventos pré-agrupados por conta (com data efetiva e delta assinado)
  const accountEventsMap = new Map<string, { effectiveTime: number; delta: number }[]>()
  for (const acc of activeAccounts) {
    if (acc.id) accountEventsMap.set(acc.id, [])
  }

  for (const tx of data.transactions) {
    const amount = Number(tx.amount || 0)
    const rawDate = new Date(tx.date)

    // 1. Impacto na conta de origem
    const srcType = accountTypeMap.get(tx.accountId)
    if (srcType) {
      const effectiveDate = getEffectiveTransactionDate(tx, srcType, installmentStartMap)

      let delta = 0
      if (srcType === 'credit_card') {
        if (tx.type === 'expense' || tx.type === 'transfer') delta = -amount
        else if (tx.type === 'income') delta = amount
      } else {
        if (tx.type === 'income') delta = amount
        else if (tx.type === 'expense' || tx.type === 'transfer') delta = -amount
      }

      if (delta !== 0) {
        accountEventsMap.get(tx.accountId)!.push({
          effectiveTime: effectiveDate.getTime(),
          delta,
        })
      }
    }

    // 2. Impacto na conta destino (transferência de entrada)
    if (tx.type === 'transfer' && tx.transferAccountId && accountTypeMap.has(tx.transferAccountId)) {
      accountEventsMap.get(tx.transferAccountId)!.push({
        effectiveTime: rawDate.getTime(),
        delta: amount,
      })
    }
  }

  // Data efetiva de início de cada conta: menor data entre createdAt e sua primeira movimentação
  // Assim, contas criadas depois não projetam saldo inicial retroativamente para dias antes de existirem,
  // mas contas com lançamentos retroativos mantêm o saldo inicial desde o primeiro lançamento.
  const accountStartTimeMap = new Map<string, number>()
  for (const acc of activeAccounts) {
    if (!acc.id) continue
    const created = new Date(acc.createdAt)
    created.setHours(0, 0, 0, 0)
    let startTime = created.getTime()

    const events = accountEventsMap.get(acc.id) || []
    for (const ev of events) {
      const evDay = new Date(ev.effectiveTime)
      evDay.setHours(0, 0, 0, 0)
      if (evDay.getTime() < startTime) {
        startTime = evDay.getTime()
      }
    }
    accountStartTimeMap.set(acc.id, startTime)
  }

  // Pré-agrupa itens de cobrança por conta de cobrança
  const debtItemsByAccount = new Map<string, typeof data.debtItems>()
  for (const item of data.debtItems) {
    const list = debtItemsByAccount.get(item.debtAccountId)
    if (list) list.push(item)
    else debtItemsByAccount.set(item.debtAccountId, [item])
  }

  const projectFutureSettlements = options?.projectFutureDebtSettlements ?? true
  const points: NetWorthPoint[] = []

  for (const pDate of targetDates) {
    const pTime = pDate.getTime()
    const isFuture = pDate > today

    let totalNetWorth = 0
    let totalAssets = 0
    let totalLiabilities = 0

    let onBudgetTotal = 0
    let offBudgetTotal = 0

    let checkingTotal = 0
    let creditCardTotal = 0
    let offBudgetAccountsTotal = 0
    let debtReceivableTotal = 0
    let debtPayableTotal = 0

    const accountBalances: Record<string, number> = {}

    // 1. Contas Bancárias, Cartões e Dívidas/Investimentos Off-Budget
    for (const acc of activeAccounts) {
      if (!acc.id) continue
      const accStartTime = accountStartTimeMap.get(acc.id) ?? 0

      let bal = 0
      if (pTime >= accStartTime) {
        bal = Number(acc.initialBalance || 0)
        // Se for cartão de crédito e tiver saldo inicial positivo, é saldo devedor inicial
        if (acc.type === 'credit_card' && bal > 0) {
          bal = -bal
        }

        const events = accountEventsMap.get(acc.id) || []
        for (const ev of events) {
          if (ev.effectiveTime <= pTime) {
            bal += ev.delta
          }
        }
      }

      const roundedBal = round2(bal)
      accountBalances[acc.id] = roundedBal
      totalNetWorth += roundedBal

      if (roundedBal >= 0) totalAssets += roundedBal
      else totalLiabilities += Math.abs(roundedBal)

      if (acc.type === 'checking') {
        checkingTotal += roundedBal
        onBudgetTotal += roundedBal
      } else if (acc.type === 'credit_card') {
        creditCardTotal += roundedBal
        onBudgetTotal += roundedBal
      } else if (acc.type === 'off_budget') {
        offBudgetAccountsTotal += roundedBal
        offBudgetTotal += roundedBal
      }
    }

    // 2. Contas de Cobrança / Dívidas (Receivables & Payables)
    for (const dAcc of activeDebtAccounts) {
      if (!dAcc.id) continue
      const items = debtItemsByAccount.get(dAcc.id) || []
      let dBal = 0

      for (const item of items) {
        const signed = getDebtItemSignedBalanceAtDate(item, pDate, {
          today,
          projectFutureSettlements,
        })
        if (signed > 0) {
          dBal += signed
          debtReceivableTotal += signed
          totalAssets += signed
          totalNetWorth += signed
          offBudgetTotal += signed
        } else if (signed < 0) {
          const absVal = Math.abs(signed)
          dBal += signed
          debtPayableTotal += absVal
          totalLiabilities += absVal
          totalNetWorth += signed
          offBudgetTotal += signed
        }
      }

      const roundedDBal = round2(dBal)
      accountBalances[dAcc.id] = roundedDBal
    }

    const lang = getAppLanguage()
    const dfLocale = getDateFnsLocale()
    const shortDayPattern = lang === 'en' ? 'MM/dd' : 'dd/MM'

    let dateLabel = ''
    if (granularity === 'daily') {
      dateLabel = format(pDate, shortDayPattern)
    } else if (granularity === 'weekly') {
      dateLabel = format(pDate, shortDayPattern)
    } else {
      dateLabel = format(pDate, 'MMM/yy', { locale: dfLocale })
    }

    points.push({
      date: pDate,
      dateLabel,
      netWorth: round2(totalNetWorth),
      assets: round2(totalAssets),
      liabilities: round2(totalLiabilities),
      isFuture,
      onBudgetTotal: round2(onBudgetTotal),
      offBudgetTotal: round2(offBudgetTotal),
      checkingTotal: round2(checkingTotal),
      creditCardTotal: round2(creditCardTotal),
      offBudgetAccountsTotal: round2(offBudgetAccountsTotal),
      debtReceivableTotal: round2(debtReceivableTotal),
      debtPayableTotal: round2(debtPayableTotal),
      accounts: accountBalances,
    })
  }

  return points
}

export function useNetWorthHistory(
  startDate: Date,
  endDate: Date,
  granularity: Granularity
): NetWorthPoint[] | undefined {
  const { data: accounts = [], isLoading: l1 } = useAccountsQuery()
  const { data: transactions = [], isLoading: l2 } = useTransactionsQuery()
  const { data: installmentGroups = [], isLoading: l5 } = useInstallmentGroupsQuery()
  const { data: debtAccounts = [], isLoading: l3 } = useDebtAccountsQuery()
  const { data: debtItems = [], isLoading: l4 } = useDebtItemsQuery()
  const accountingStartStr = useAccountingStartDate()
  const { language } = useLocalePreferences()
  const isLoading = l1 || l2 || l3 || l4 || l5

  return useMemo(() => {
    if (isLoading && accounts.length === 0) return undefined

    const today = new Date()
    today.setHours(23, 59, 59, 999)

    let effectiveStart = new Date(startDate)
    if (accountingStartStr) {
      const [y, m, d] = accountingStartStr.split('-').map(Number)
      const accStartDate = new Date(y, m - 1, d)
      if (accStartDate > effectiveStart) {
        effectiveStart = accStartDate
      }
    }
    effectiveStart.setHours(23, 59, 59, 999)

    const limit = new Date(endDate)
    limit.setHours(23, 59, 59, 999)

    if (effectiveStart > limit) {
      effectiveStart = new Date(limit)
    }

    // ── Geração de Datas Ancoradas em "Hoje" ───────────────────────────
    // Garante que a data atual ("Hoje") seja um ponto exato no gráfico e que,
    // quando a projeção futura estiver desativada (limit <= today), o último ponto
    // corresponda a Hoje com 100% de paridade contábil com a página de Contas.
    const dateSet = new Set<string>()
    const targetDates: Date[] = []

    const addDate = (d: Date) => {
      const clone = new Date(d)
      clone.setHours(23, 59, 59, 999)
      const key = format(clone, 'yyyy-MM-dd')
      if (!dateSet.has(key)) {
        dateSet.add(key)
        targetDates.push(clone)
      }
    }

    if (limit <= today) {
      // Período puramente passado/presente: ancoramos em limit (que normalmente é today) e retrocedemos
      addDate(limit)
      let curr = new Date(limit)
      let safety = 0
      while (safety++ < 2000) {
        if (granularity === 'daily') curr = subDays(curr, 1)
        else if (granularity === 'weekly') curr = subWeeks(curr, 1)
        else curr = subMonths(curr, 1)

        if (curr < effectiveStart) break
        addDate(curr)
      }
      addDate(effectiveStart)
    } else if (effectiveStart >= today) {
      // Período puramente futuro (ex: presets de projeção)
      addDate(effectiveStart)
      let curr = new Date(effectiveStart)
      let safety = 0
      while (safety++ < 2000) {
        if (granularity === 'daily') curr = addDays(curr, 1)
        else if (granularity === 'weekly') curr = addWeeks(curr, 1)
        else curr = addMonths(curr, 1)

        if (curr > limit) break
        addDate(curr)
      }
      addDate(limit)
    } else {
      // Período híbrido (passado + futuro): Hoje é a âncora central
      addDate(today)

      let currPast = new Date(today)
      let safetyPast = 0
      while (safetyPast++ < 2000) {
        if (granularity === 'daily') currPast = subDays(currPast, 1)
        else if (granularity === 'weekly') currPast = subWeeks(currPast, 1)
        else currPast = subMonths(currPast, 1)

        if (currPast < effectiveStart) break
        addDate(currPast)
      }
      addDate(effectiveStart)

      let currFuture = new Date(today)
      let safetyFuture = 0
      while (safetyFuture++ < 2000) {
        if (granularity === 'daily') currFuture = addDays(currFuture, 1)
        else if (granularity === 'weekly') currFuture = addWeeks(currFuture, 1)
        else currFuture = addMonths(currFuture, 1)

        if (currFuture > limit) break
        addDate(currFuture)
      }
      addDate(limit)
    }

    targetDates.sort((a, b) => a.getTime() - b.getTime())

    const points = computeNetWorthPoints(
      targetDates,
      granularity,
      { accounts, transactions, installmentGroups, debtAccounts, debtItems },
      today
    )

    // Se gerou apenas 1 ponto (ex: início contábil é hoje), cria um ponto inicial complementar para desenhar a curva
    if (points.length === 1) {
      const p = points[0]
      const prevDate = new Date(p.date.getTime() - 24 * 60 * 60 * 1000)
      points.unshift({
        ...p,
        date: prevDate,
        dateLabel: format(prevDate, language === 'en' ? 'MM/dd' : 'dd/MM'),
      })
    }

    return points
  }, [accounts, transactions, installmentGroups, debtAccounts, debtItems, startDate, endDate, granularity, accountingStartStr, isLoading, language])
}

/** Calcula a variação do patrimônio líquido dentro de um mês específico ('YYYY-MM') */
export function useMonthlyNetWorthVariation(month: string): MonthlyNetWorthVariation | undefined {
  const { data: accounts = [], isLoading: l1 } = useAccountsQuery()
  const { data: transactions = [], isLoading: l2 } = useTransactionsQuery()
  const { data: installmentGroups = [], isLoading: l5 } = useInstallmentGroupsQuery()
  const { data: debtAccounts = [], isLoading: l3 } = useDebtAccountsQuery()
  const { data: debtItems = [], isLoading: l4 } = useDebtItemsQuery()
  const isLoading = l1 || l2 || l3 || l4 || l5

  return useMemo(() => {
    if (isLoading && accounts.length === 0) return undefined

    const [year, mon] = month.split('-').map(Number)
    if (!year || !mon) return undefined

    const today = new Date()
    today.setHours(23, 59, 59, 999)

    const monthStart = new Date(year, mon - 1, 1, 0, 0, 0, 0)
    const prevMonthEnd = new Date(year, mon - 1, 0, 23, 59, 59, 999)
    const monthEnd = new Date(year, mon, 0, 23, 59, 59, 999)

    const isCurrentMonth = monthStart <= today && today <= monthEnd
    const isFutureMonth = monthStart > today

    const points = computeNetWorthPoints(
      [prevMonthEnd, monthEnd],
      'daily',
      { accounts, transactions, installmentGroups, debtAccounts, debtItems },
      today,
      { projectFutureDebtSettlements: false }
    )

    if (points.length < 2) {
      return {
        variation: 0,
        variationPct: 0,
        startNetWorth: 0,
        endNetWorth: 0,
        onBudgetVariation: 0,
        onBudgetVariationPct: 0,
        startOnBudget: 0,
        endOnBudget: 0,
        offBudgetVariation: 0,
        offBudgetVariationPct: 0,
        startOffBudget: 0,
        endOffBudget: 0,
        isCurrentMonth,
        isFutureMonth,
      }
    }

    const startNetWorth = points[0].netWorth
    const endNetWorth = points[1].netWorth
    const variation = round2(endNetWorth - startNetWorth)
    const variationPct = startNetWorth !== 0 ? (variation / Math.abs(startNetWorth)) * 100 : 0

    const startOnBudget = points[0].onBudgetTotal
    const endOnBudget = points[1].onBudgetTotal
    const onBudgetVariation = round2(endOnBudget - startOnBudget)
    const onBudgetVariationPct =
      startOnBudget !== 0 ? (onBudgetVariation / Math.abs(startOnBudget)) * 100 : 0

    const startOffBudget = points[0].offBudgetTotal
    const endOffBudget = points[1].offBudgetTotal
    const offBudgetVariation = round2(endOffBudget - startOffBudget)
    const offBudgetVariationPct =
      startOffBudget !== 0 ? (offBudgetVariation / Math.abs(startOffBudget)) * 100 : 0

    return {
      variation,
      variationPct,
      startNetWorth,
      endNetWorth,
      onBudgetVariation,
      onBudgetVariationPct,
      startOnBudget,
      endOnBudget,
      offBudgetVariation,
      offBudgetVariationPct,
      startOffBudget,
      endOffBudget,
      isCurrentMonth,
      isFutureMonth,
    }
  }, [accounts, transactions, installmentGroups, debtAccounts, debtItems, month, isLoading])
}

/** Calcula snapshots de início/fim de cada mês no intervalo para variação mensal por escopo */
export function useMonthlyNetWorthSnapshots(
  startDate: Date,
  endDate: Date
): MonthlyNetWorthSnapshot[] | undefined {
  const { data: accounts = [], isLoading: l1 } = useAccountsQuery()
  const { data: transactions = [], isLoading: l2 } = useTransactionsQuery()
  const { data: installmentGroups = [], isLoading: l5 } = useInstallmentGroupsQuery()
  const { data: debtAccounts = [], isLoading: l3 } = useDebtAccountsQuery()
  const { data: debtItems = [], isLoading: l4 } = useDebtItemsQuery()
  const accountingStartStr = useAccountingStartDate()
  const { language } = useLocalePreferences()
  const isLoading = l1 || l2 || l3 || l4 || l5

  return useMemo(() => {
    if (isLoading && accounts.length === 0) return undefined
    const dfLocale = getDateFnsLocale()

    const today = new Date()
    today.setHours(23, 59, 59, 999)

    let effectiveStart = new Date(startDate)
    if (accountingStartStr) {
      const [y, m, d] = accountingStartStr.split('-').map(Number)
      const accStartDate = new Date(y, m - 1, d)
      if (accStartDate > effectiveStart) {
        effectiveStart = accStartDate
      }
    }
    effectiveStart.setHours(0, 0, 0, 0)

    const limit = new Date(endDate)
    limit.setHours(23, 59, 59, 999)

    if (effectiveStart > limit) {
      effectiveStart = new Date(limit.getFullYear(), limit.getMonth(), 1, 0, 0, 0, 0)
    }

    const months: Array<{
      monthKey: string
      label: string
      isFuture: boolean
      prevKey: string
      endKey: string
      prevDate: Date
      endDate: Date
    }> = []

    const targetDateMap = new Map<string, Date>()
    let curYear = effectiveStart.getFullYear()
    let curMonth0 = effectiveStart.getMonth()
    const endYear = limit.getFullYear()
    const endMonth0 = limit.getMonth()

    let safety = 0
    while (
      safety++ < 240 &&
      (curYear < endYear || (curYear === endYear && curMonth0 <= endMonth0))
    ) {
      const monthStart = new Date(curYear, curMonth0, 1, 0, 0, 0, 0)
      const prevDate = new Date(curYear, curMonth0, 0, 23, 59, 59, 999)
      const mEndDate = new Date(curYear, curMonth0 + 1, 0, 23, 59, 59, 999)

      const prevKey = format(prevDate, 'yyyy-MM-dd')
      const endKey = format(mEndDate, 'yyyy-MM-dd')
      if (!targetDateMap.has(prevKey)) targetDateMap.set(prevKey, prevDate)
      if (!targetDateMap.has(endKey)) targetDateMap.set(endKey, mEndDate)

      months.push({
        monthKey: format(monthStart, 'yyyy-MM'),
        label: format(monthStart, 'MMM/yy', { locale: dfLocale }),
        isFuture: monthStart > today,
        prevKey,
        endKey,
        prevDate,
        endDate: mEndDate,
      })

      curMonth0 += 1
      if (curMonth0 > 11) {
        curMonth0 = 0
        curYear += 1
      }
    }

    if (months.length === 0) return []

    const sortedDates = Array.from(targetDateMap.values()).sort((a, b) => a.getTime() - b.getTime())
    const points = computeNetWorthPoints(
      sortedDates,
      'monthly',
      { accounts, transactions, installmentGroups, debtAccounts, debtItems },
      today,
      { projectFutureDebtSettlements: false }
    )

    if (points.length === 0) return []

    const pointByKey = new Map<string, NetWorthPoint>()
    for (const pt of points) {
      pointByKey.set(format(pt.date, 'yyyy-MM-dd'), pt)
    }

    const snapshots: MonthlyNetWorthSnapshot[] = []
    for (const m of months) {
      const prevPoint = pointByKey.get(m.prevKey)
      const endPoint = pointByKey.get(m.endKey)
      if (prevPoint && endPoint) {
        snapshots.push({
          monthKey: m.monthKey,
          label: m.label,
          isFuture: m.isFuture,
          prevPoint,
          endPoint,
        })
      }
    }

    return snapshots
  }, [accounts, transactions, installmentGroups, debtAccounts, debtItems, startDate, endDate, accountingStartStr, isLoading, language])
}
