// src/components/organisms/AdvancedFinancialChart.tsx — Gráfico Financeiro Avançado com Otimização Mobile de Alta Precisão
import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import {
  subMonths,
  subDays,
  addMonths,
  startOfYear,
  format,
} from 'date-fns'
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Layers,
  BarChart2,
  LineChart,
  Filter,
} from 'lucide-react'
import {
  useNetWorthHistory,
  useMonthlyNetWorthSnapshots,
  type Granularity,
  type NetWorthPoint,
} from '@/hooks/useNetWorthHistory'
import { useAccountsQuery, useDebtAccountsQuery } from '@/hooks/queries'
import { useAccountingStartDate } from '@/utils/accountingPeriod'
import { formatCurrency, formatDate } from '@/utils/format'
import Select, { type SelectGroup } from '@/components/atoms/Select'

type RangePreset =
  | '1m'
  | '3m'
  | '6m'
  | '1y'
  | 'proj_3m'
  | 'proj_6m'
  | 'ytd'
  | 'all'
  | 'custom'

type ViewMode = 'area' | 'assets_liabilities' | 'monthly_variation'

export type ChartScopeType =
  | 'all'
  | 'macro_on_budget'
  | 'macro_off_budget'
  | 'type_checking'
  | 'type_credit_card'
  | 'type_off_budget'
  | 'type_debt_receivable'
  | 'type_debt_payable'
  | 'account'

/** Formata valores do Eixo Y de forma compacta para não espremer telas mobile */
function formatCompactValue(val: number): string {
  if (Math.abs(val) >= 1_000_000) {
    return `R$ ${(val / 1_000_000).toFixed(1).replace('.', ',')}M`
  }
  if (Math.abs(val) >= 10_000) {
    return `R$ ${(val / 1_000).toFixed(0)}k`
  }
  if (Math.abs(val) >= 1_000) {
    return `R$ ${(val / 1_000).toFixed(1).replace('.0', '').replace('.', ',')}k`
  }
  return `R$ ${Math.round(val)}`
}

export default function AdvancedFinancialChart() {
  const [preset, setPreset] = useState<RangePreset>('6m')
  const [granularity, setGranularity] = useState<Granularity>('weekly')
  const [viewMode, setViewMode] = useState<ViewMode>('area')
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null)

  // Escopo de visualização (Geral, Macros, Tipos ou Conta Específica)
  const [scopeType, setScopeType] = useState<ChartScopeType>('all')
  const [selectedAccountId, setSelectedAccountId] = useState<string>('')
  const effectiveViewMode: ViewMode =
    viewMode === 'assets_liabilities' && scopeType !== 'all' ? 'area' : viewMode

  const containerRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(800, Math.max(300, window.innerWidth - 48)) : 800
  )
  const today = useMemo(() => new Date(), [])

  // Mede largura real do container para manter escala 1:1 (px CSS = unidade SVG) e fontes legíveis no mobile
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const updateWidth = () => {
      const w = el.clientWidth
      if (w > 0) setContainerWidth(Math.round(w))
    }

    updateWidth()

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateWidth())
      ro.observe(el)
      return () => ro.disconnect()
    }
    window.addEventListener('resize', updateWidth)
    return () => window.removeEventListener('resize', updateWidth)
  }, [])

  // Dados de contas para seletores de escopo
  const { data: accounts = [] } = useAccountsQuery()
  const { data: debtAccounts = [] } = useDebtAccountsQuery()

  const activeAccounts = useMemo(() => accounts.filter(a => a.isActive !== false), [accounts])
  const activeDebtAccounts = useMemo(() => debtAccounts.filter(d => d.isActive !== false), [debtAccounts])

  // Presets de datas
  const [customStart, setCustomStart] = useState(() => format(subMonths(today, 6), 'yyyy-MM-dd'))
  const [customEnd, setCustomEnd] = useState(() => format(addMonths(today, 6), 'yyyy-MM-dd'))
  const [showCustomPicker, setShowCustomPicker] = useState(false)
  const accStart = useAccountingStartDate()

  const { startDate, endDate } = useMemo(() => {
    // Projeções puramente futuras
    if (preset === 'proj_3m') return { startDate: today, endDate: addMonths(today, 3) }
    if (preset === 'proj_6m') return { startDate: today, endDate: addMonths(today, 6) }

    // Presets históricos
    if (preset === '1m') return { startDate: subDays(today, 30), endDate: today }
    if (preset === '3m') return { startDate: subMonths(today, 3), endDate: today }
    if (preset === '6m') return { startDate: subMonths(today, 6), endDate: today }
    if (preset === '1y') return { startDate: subMonths(today, 12), endDate: today }
    if (preset === 'ytd') return { startDate: startOfYear(today), endDate: today }
    if (preset === 'all') {
      const start = accStart ? new Date(accStart) : subMonths(today, 36)
      return { startDate: start, endDate: today }
    }
    return {
      startDate: new Date(customStart + 'T00:00:00'),
      endDate: new Date(customEnd + 'T23:59:59'),
    }
  }, [preset, customStart, customEnd, today, accStart])

  // Dados de histórico patrimonial multi-conta
  const rawPoints = useNetWorthHistory(startDate, endDate, granularity)
  const points = useMemo(() => rawPoints ?? [], [rawPoints])
  const monthlySnapshots = useMonthlyNetWorthSnapshots(startDate, endDate)

  // Informações da conta selecionada (caso scopeType === 'account')
  const selectedAccount = useMemo(() => {
    if (scopeType !== 'account' || !selectedAccountId) return null
    const regular = activeAccounts.find(a => a.id === selectedAccountId)
    if (regular) return { id: regular.id!, name: regular.name, color: regular.color || '#6366f1', type: regular.type }
    const debt = activeDebtAccounts.find(d => d.id === selectedAccountId)
    if (debt) return { id: debt.id!, name: debt.name, color: debt.color || '#10b981', type: 'debt' }
    return null
  }, [scopeType, selectedAccountId, activeAccounts, activeDebtAccounts])

  // Configurações de exibição e cores do escopo atual
  const scopeConfig = useMemo(() => {
    if (scopeType === 'account' && selectedAccount) {
      return {
        label: selectedAccount.name,
        badge: selectedAccount.type === 'credit_card' ? 'Cartão' : selectedAccount.type === 'checking' ? 'Corrente' : selectedAccount.type === 'debt' ? 'Cobrança' : 'Conta',
        color: selectedAccount.color,
      }
    }
    if (scopeType === 'macro_on_budget') {
      return { label: 'Dentro do Orçamento', badge: 'Macro', color: '#6366f1' }
    }
    if (scopeType === 'macro_off_budget') {
      return { label: 'Fora do Orçamento', badge: 'Macro', color: '#06b6d4' }
    }
    if (scopeType === 'type_checking') {
      return { label: 'Contas Correntes', badge: 'Tipo', color: '#3b82f6' }
    }
    if (scopeType === 'type_credit_card') {
      return { label: 'Faturas de Cartão', badge: 'Tipo', color: '#f43f5e' }
    }
    if (scopeType === 'type_off_budget') {
      return { label: 'Dívidas e Investimentos', badge: 'Tipo', color: '#14b8a6' }
    }
    if (scopeType === 'type_debt_receivable') {
      return { label: 'Contas a Receber', badge: 'Tipo', color: '#10b981' }
    }
    if (scopeType === 'type_debt_payable') {
      return { label: 'Contas a Pagar', badge: 'Tipo', color: '#f59e0b' }
    }
    return { label: 'Patrimônio Líquido', badge: 'Geral', color: '#818cf8' }
  }, [scopeType, selectedAccount])

  // Função para extrair o valor contábil de cada ponto conforme o escopo selecionado
  const getPointValue = useCallback((p: NetWorthPoint): number => {
    if (scopeType === 'macro_on_budget') return p.onBudgetTotal
    if (scopeType === 'macro_off_budget') return p.offBudgetTotal
    if (scopeType === 'type_checking') return p.checkingTotal
    if (scopeType === 'type_credit_card') return p.creditCardTotal
    if (scopeType === 'type_off_budget') return p.offBudgetAccountsTotal
    if (scopeType === 'type_debt_receivable') return p.debtReceivableTotal
    if (scopeType === 'type_debt_payable') return -p.debtPayableTotal
    if (scopeType === 'account' && selectedAccountId) {
      return p.accounts[selectedAccountId] ?? 0
    }
    return p.netWorth
  }, [scopeType, selectedAccountId])

  // Variação patrimonial mensal filtrada pelo escopo ativo
  const monthlyVariationData = useMemo(() => {
    if (!monthlySnapshots) return []

    return monthlySnapshots.map(snap => {
      const startVal = getPointValue(snap.prevPoint)
      const endVal = getPointValue(snap.endPoint)
      const rawDiff = Math.round((endVal - startVal) * 100) / 100
      const diff = Math.abs(rawDiff) < 0.005 ? 0 : rawDiff
      const pct = startVal !== 0 ? (diff / Math.abs(startVal)) * 100 : 0

      return {
        monthKey: snap.monthKey,
        label: snap.label,
        isFuture: snap.isFuture,
        startVal,
        endVal,
        diff,
        pct,
      }
    })
  }, [monthlySnapshots, getPointValue])

  // Estatísticas principais no escopo ativo
  const stats = useMemo(() => {
    if (points.length === 0) {
      return {
        current: 0,
        start: 0,
        diff: 0,
        pct: 0,
        min: 0,
        max: 0,
        avg: 0,
      }
    }
    const start = getPointValue(points[0])
    const isProjectionOnly = points.length > 1 && !points[0].isFuture && points[1].isFuture
    const todayOrPast = [...points].reverse().find(p => !p.isFuture)
    const currentPoint = isProjectionOnly
      ? points[points.length - 1]
      : (todayOrPast ?? points[points.length - 1])
    const current = getPointValue(currentPoint)
    const diff = current - start
    const pct = start !== 0 ? (diff / Math.abs(start)) * 100 : 0
    const values = points.map(p => getPointValue(p))
    const min = Math.min(...values)
    const max = Math.max(...values)
    const avg = values.reduce((s, v) => s + v, 0) / values.length

    return { current, start, diff, pct, min, max, avg }
  }, [points, getPointValue])

  // Ponto ativo sob inspeção (em projeções puras usa o fim da projeção; nos demais, Hoje ou último histórico)
  const activePoint: NetWorthPoint | null = useMemo(() => {
    if (activePointIndex !== null && points[activePointIndex]) {
      return points[activePointIndex]
    }
    if (points.length === 0) return null
    const isProjectionOnly = points.length > 1 && !points[0].isFuture && points[1].isFuture
    if (isProjectionOnly) return points[points.length - 1]
    const todayOrPast = [...points].reverse().find(p => !p.isFuture)
    return todayOrPast ?? points[points.length - 1]
  }, [activePointIndex, points])

  const activePointVal = activePoint ? getPointValue(activePoint) : stats.current

  // ── Geometria e Escalas SVG Adaptativas (1 unidade SVG = 1px CSS) ───────────
  const isCompact = containerWidth < 520
  const svgWidth = Math.max(280, containerWidth)
  const svgHeight = isCompact ? 235 : 310
  const padTop = isCompact ? 24 : 30
  const padBottom = isCompact ? 28 : 34
  const padLeft = isCompact ? 62 : 68
  const padRight = isCompact ? 12 : 16
  const axisFontSize = isCompact ? 11 : 11.5

  const chartW = svgWidth - padLeft - padRight
  const chartH = svgHeight - padTop - padBottom

  const chartScale = useMemo(() => {
    if (points.length < 2) {
      return {
        minVal: 0,
        maxVal: 0,
        range: 1,
        pointCoords: [],
        assetCoords: [],
        liabilityCoords: [],
        pathD: '',
        areaD: '',
        assetsPathD: '',
        assetsAreaD: '',
        liabilitiesPathD: '',
        liabilitiesAreaD: '',
        yTicks: [],
        zeroY: 0,
        todayIndex: -1,
      }
    }

    const currentScopeValues = points.map(p => getPointValue(p))
    const assetValues = points.map(p => p.assets)
    const liabilityValues = points.map(p => p.liabilities)

    let minVal: number
    let maxVal: number

    if (effectiveViewMode === 'assets_liabilities') {
      // Ambos Ativos e Dívidas são exibidos como magnitudes positivas a partir de 0
      // para comparação visual direta (verde acima do vermelho = patrimônio positivo)
      minVal = 0
      maxVal = Math.max(...assetValues, ...liabilityValues, 0)
      if (maxVal === 0) {
        maxVal = 1000
      } else {
        maxVal += maxVal * 0.1
      }
    } else {
      minVal = Math.min(...currentScopeValues)
      maxVal = Math.max(...currentScopeValues)

      if (minVal === maxVal) {
        minVal -= 1000
        maxVal += 1000
      }

      // Margem de respiro de 8% no topo e base
      const rawRange = maxVal - minVal
      minVal -= rawRange * 0.08
      maxVal += rawRange * 0.08
    }

    const range = maxVal - minVal

    const getY = (val: number) => padTop + chartH - ((val - minVal) / range) * chartH
    const getX = (index: number) => padLeft + (index / (points.length - 1)) * chartW

    const pointCoords = points.map((p, i) => ({
      x: getX(i),
      y: getY(getPointValue(p)),
      value: getPointValue(p),
      point: p,
      index: i,
    }))

    const assetCoords = points.map((p, i) => ({
      x: getX(i),
      y: getY(p.assets),
    }))

    const liabilityCoords = points.map((p, i) => ({
      x: getX(i),
      y: getY(p.liabilities),
    }))

    // Índice exato do ponto de Hoje quando há transição passado → futuro
    const firstFutureIndex = points.findIndex(p => p.isFuture)
    const todayIndex = firstFutureIndex > 0 ? firstFutureIndex - 1 : -1

    // Path de Área do Patrimônio Líquido / Escopo
    const pathD = pointCoords.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`, '')
    const zeroY = getY(0)
    const clampedZeroY = Math.max(padTop, Math.min(padTop + chartH, zeroY))
    const firstX = pointCoords[0].x
    const lastX = pointCoords[pointCoords.length - 1].x
    const areaD = `${pathD} L ${lastX} ${clampedZeroY} L ${firstX} ${clampedZeroY} Z`

    // Paths para modo Ativos vs Passivos
    const assetsPathD = assetCoords.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`, '')
    const assetsAreaD = `${assetsPathD} L ${lastX} ${clampedZeroY} L ${firstX} ${clampedZeroY} Z`

    const liabilitiesPathD = liabilityCoords.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`, '')
    const liabilitiesAreaD = `${liabilitiesPathD} L ${lastX} ${clampedZeroY} L ${firstX} ${clampedZeroY} Z`

    // Ticks do eixo Y (4 linhas)
    const yTicks = [0, 0.33, 0.66, 1].map(ratio => {
      const val = minVal + ratio * range
      const y = getY(val)
      return { val, y }
    })

    return {
      minVal,
      maxVal,
      range,
      pointCoords,
      assetCoords,
      liabilityCoords,
      pathD,
      areaD,
      assetsPathD,
      assetsAreaD,
      liabilitiesPathD,
      liabilitiesAreaD,
      yTicks,
      zeroY,
      todayIndex,
    }
  }, [points, chartW, chartH, padTop, padLeft, effectiveViewMode, getPointValue])

  // Ticks do Eixo X distribuídos com espaçamento mínimo em px para evitar sobreposição
  const xTicks = useMemo(() => {
    const coords = chartScale.pointCoords
    if (coords.length === 0) return []
    if (coords.length === 1) return [coords[0]]

    const minGap = isCompact ? 64 : 80
    const selected: typeof coords = []
    const last = coords[coords.length - 1]

    for (let i = 0; i < coords.length - 1; i++) {
      const pt = coords[i]
      const prev = selected[selected.length - 1]
      if ((!prev || pt.x - prev.x >= minGap) && last.x - pt.x >= minGap * 0.85) {
        selected.push(pt)
      }
    }
    selected.push(last)
    return selected
  }, [chartScale.pointCoords, isCompact])

  // Manipulador de movimento do mouse e toque para o Crosshair HUD
  const handleInspectCoord = useCallback((clientX: number, target: SVGSVGElement) => {
    if (chartScale.pointCoords.length === 0) return
    const rect = target.getBoundingClientRect()
    const coordX = ((clientX - rect.left) / rect.width) * svgWidth

    let closestIdx = 0
    let minDiff = Infinity

    chartScale.pointCoords.forEach((pt, i) => {
      const diff = Math.abs(pt.x - coordX)
      if (diff < minDiff) {
        minDiff = diff
        closestIdx = i
      }
    })

    setActivePointIndex(closestIdx)
  }, [chartScale.pointCoords, svgWidth])

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    handleInspectCoord(e.clientX, e.currentTarget)
  }

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length > 0) {
      handleInspectCoord(e.touches[0].clientX, e.currentTarget)
    }
  }

  const handleMouseLeave = () => {
    setActivePointIndex(null)
  }

  const isPositive = stats.diff >= 0

  return (
    <div className="card !p-3 sm:!p-6 bg-slate-900 border border-slate-800 space-y-3 sm:space-y-4 overflow-hidden">
      
      {/* ── 1. Cabeçalho do Card e Ticker Superior (Responsivo Mobile-First) ─── */}
      <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="p-2 rounded-xl border flex-shrink-0"
            style={{
              backgroundColor: `${scopeConfig.color}1a`,
              borderColor: `${scopeConfig.color}33`,
              color: scopeConfig.color,
            }}
          >
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-semibold text-slate-100 truncate">
                {scopeConfig.label}
              </h3>
              <span
                className="px-1.5 py-0.2 text-[10px] font-bold rounded-md border flex-shrink-0"
                style={{
                  backgroundColor: `${scopeConfig.color}20`,
                  borderColor: `${scopeConfig.color}40`,
                  color: scopeConfig.color,
                }}
              >
                {scopeConfig.badge}
              </span>
            </div>
            {activePoint && (
              <p className="text-[11px] text-slate-500 truncate">
                {formatDate(activePoint.date)}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-100 tabular-nums tracking-tight">
            {formatCurrency(activePointVal)}
          </h2>

          <div
            className={`flex items-center gap-1 text-[11px] sm:text-xs font-bold px-2 py-0.5 rounded-lg border tabular-nums ${
              isPositive
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                : 'bg-rose-500/10 text-rose-400 border-rose-500/25'
            }`}
          >
            {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            <span>
              {isPositive ? '+' : ''}
              {formatCurrency(stats.diff)} ({isPositive ? '+' : ''}{stats.pct.toFixed(1)}%)
            </span>
          </div>
        </div>
      </div>

      {/* Métricas Rápidas */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-950/60 p-2 rounded-xl border border-slate-800/80">
        <div className="px-1.5 py-0.5">
          <p className="text-[9px] sm:text-[10px] uppercase font-semibold text-slate-500">Máxima</p>
          <p className="text-xs font-bold text-emerald-400 tabular-nums truncate">{formatCurrency(stats.max)}</p>
        </div>
        <div className="px-1.5 py-0.5">
          <p className="text-[9px] sm:text-[10px] uppercase font-semibold text-slate-500">Mínima</p>
          <p className="text-xs font-bold text-rose-400 tabular-nums truncate">{formatCurrency(stats.min)}</p>
        </div>
        <div className="px-1.5 py-0.5">
          <p className="text-[9px] sm:text-[10px] uppercase font-semibold text-slate-500">Média Geral</p>
          <p className="text-xs font-bold text-slate-300 tabular-nums truncate">{formatCurrency(stats.avg)}</p>
        </div>
      </div>

      {/* ── 2. Seletor de Escopo / Conta e Segmentos ────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 p-1.5 sm:p-2 bg-slate-950/60 rounded-xl border border-slate-800/80">
        
        {/* Pílulas de Escopo com Scroll Suave no Mobile */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 select-none scrollbar-none">
          <button
            type="button"
            onClick={() => {
              setScopeType('all')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'all'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🌐 Geral
          </button>

          <button
            type="button"
            onClick={() => {
              setScopeType('macro_on_budget')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'macro_on_budget'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🏦 No Orçamento
          </button>

          <button
            type="button"
            onClick={() => {
              setScopeType('macro_off_budget')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'macro_off_budget'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            💼 Fora Orçamento
          </button>

          <button
            type="button"
            onClick={() => {
              setScopeType('type_checking')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'type_checking'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            💰 Corrente
          </button>

          <button
            type="button"
            onClick={() => {
              setScopeType('type_credit_card')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'type_credit_card'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            💳 Cartões
          </button>

          <button
            type="button"
            onClick={() => {
              setScopeType('type_off_budget')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'type_off_budget'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📈 Invest./Dívidas
          </button>

          <button
            type="button"
            onClick={() => {
              setScopeType('type_debt_receivable')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'type_debt_receivable'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📥 A Receber
          </button>

          <button
            type="button"
            onClick={() => {
              setScopeType('type_debt_payable')
              setSelectedAccountId('')
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
              scopeType === 'type_debt_payable'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📤 A Pagar
          </button>
        </div>

        {/* Dropdown de Conta Individual */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <Filter className="w-3.5 h-3.5 text-slate-500 hidden sm:inline" />
          <Select
            value={scopeType === 'account' ? selectedAccountId : ''}
            onChange={val => {
              if (!val) {
                setScopeType('all')
                setSelectedAccountId('')
              } else {
                setScopeType('account')
                setSelectedAccountId(val)
              }
            }}
            size="sm"
            variant="default"
            align="right"
            dropdownMinWidth={240}
            className="w-full sm:w-52"
            triggerClassName="font-medium"
            emptyOptionLabel="🎯 Filtrar por conta..."
            groups={[
              {
                label: 'Contas Bancárias & Cartões',
                options: activeAccounts.map(acc => ({
                  value: acc.id,
                  label: `${acc.type === 'credit_card' ? '💳' : acc.type === 'checking' ? '🏦' : '💼'} ${acc.name}`,
                })),
              },
              ...(activeDebtAccounts.length > 0
                ? [
                    {
                      label: 'Cobranças & Dívidas',
                      options: activeDebtAccounts.map(d => ({
                        value: d.id,
                        label: `📄 ${d.name}`,
                      })),
                    },
                  ]
                : []),
            ] as SelectGroup[]}
          />
        </div>

      </div>

      {/* ── 3. Toolbar Compacta: Modos, Timeframes e Overlays ───────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-0.5">
        
        {/* Modos de Visão */}
        <div className="flex items-center gap-1 bg-slate-950/60 p-0.5 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('area')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
              effectiveViewMode === 'area'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Evolução Contínua"
          >
            <LineChart className="w-3.5 h-3.5" />
            <span>Curva</span>
          </button>

          {scopeType === 'all' && (
            <button
              type="button"
              onClick={() => setViewMode('assets_liabilities')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                effectiveViewMode === 'assets_liabilities'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Ativos vs Dívidas"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Ativos/Dívidas</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setViewMode('monthly_variation')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
              effectiveViewMode === 'monthly_variation'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Variação Mensal de Patrimônio"
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>Variação</span>
          </button>
        </div>

        {/* Timeframes e Indicadores */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 select-none scrollbar-none">
          {/* Presets de Período */}
          <div className="flex items-center gap-0.5 bg-slate-950/80 p-0.5 rounded-xl border border-slate-800">
            {([
              { id: '1m', label: '1M' },
              { id: '3m', label: '3M' },
              { id: '6m', label: '6M' },
              { id: '1y', label: '1A' },
              { id: 'proj_3m', label: '+3M' },
              { id: 'proj_6m', label: '+6M' },
              { id: 'ytd', label: 'YTD' },
              { id: 'all', label: 'Tudo' },
              { id: 'custom', label: 'Data' },
            ] as const).map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPreset(p.id)
                  if (p.id === 'custom') setShowCustomPicker(true)
                  else setShowCustomPicker(false)
                }}
                className={`px-2 py-0.5 rounded-lg text-[10px] sm:text-[11px] font-bold uppercase transition-all whitespace-nowrap ${
                  preset === p.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : p.id.startsWith('proj_')
                    ? 'text-indigo-400/80 hover:text-indigo-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Granularidade */}
          {effectiveViewMode !== 'monthly_variation' && (
            <Select
              value={granularity}
              onChange={val => setGranularity(val as Granularity)}
              size="xs"
              variant="subtle"
              searchable={false}
              align="right"
              dropdownMinWidth={120}
              aria-label="Granularidade do gráfico"
              triggerClassName="font-medium text-slate-300"
              options={[
                { value: 'daily', label: 'Diário', triggerLabel: 'D' },
                { value: 'weekly', label: 'Semanal', triggerLabel: 'S' },
                { value: 'monthly', label: 'Mensal', triggerLabel: 'M' },
              ]}
            />
          )}
        </div>
      </div>

      {/* Seletor de Datas Personalizadas quando preset 'custom' está ativo */}
      {preset === 'custom' && showCustomPicker && (
        <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between gap-2 flex-wrap animate-in fade-in duration-150 text-xs">
          <div className="flex items-center gap-1.5">
            <label className="text-slate-400 font-medium">De:</label>
            <input
              type="date"
              value={customStart}
              onChange={e => setCustomStart(e.target.value)}
              className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-slate-200 font-mono text-[11px]"
              style={{ colorScheme: 'dark' }}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-slate-400 font-medium">Até:</label>
            <input
              type="date"
              value={customEnd}
              onChange={e => setCustomEnd(e.target.value)}
              className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-slate-200 font-mono text-[11px]"
              style={{ colorScheme: 'dark' }}
            />
          </div>
        </div>
      )}

      {/* ── 4. Canvas SVG com Touch Tracking Otimizado e Crosshair HUD ─────── */}
      <div ref={containerRef} className="relative w-full overflow-hidden select-none">
        
        {effectiveViewMode === 'monthly_variation' ? (
          /* Modo Variação Mensal de Patrimônio */
          <div className="space-y-3 pt-2">
            {monthlySnapshots === undefined ? (
              <div className="py-16 flex flex-col items-center justify-center text-slate-500 text-xs">
                <Activity className="w-8 h-8 text-slate-700 mb-2 animate-pulse" />
                <p>Carregando variação mensal...</p>
              </div>
            ) : monthlyVariationData.length === 0 ? (
              <div className="py-16 flex flex-col items-center justify-center text-slate-500 text-xs">
                <BarChart2 className="w-8 h-8 text-slate-700 mb-2" />
                <p>Nenhuma movimentação registrada no período</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1">
                  <span>← Redução</span>
                  <span>Aumento →</span>
                </div>

                {(() => {
                  const maxAbsDiff = monthlyVariationData.reduce(
                    (m, d) => Math.max(m, Math.abs(d.diff)),
                    0
                  )
                  return monthlyVariationData.map(item => {
                    const barPct = maxAbsDiff > 0 ? Math.min(100, (Math.abs(item.diff) / maxAbsDiff) * 100) : 0
                    const isItemPositive = item.diff >= 0

                    return (
                      <div key={item.monthKey} className="p-2.5 bg-slate-950/40 rounded-xl border border-slate-800/80 space-y-1.5">
                        <div className="flex items-center justify-between flex-wrap gap-x-2.5 gap-y-1 text-[11px] sm:text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-200 capitalize">{item.label}</span>
                            {item.isFuture && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                PROJEÇÃO
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 tabular-nums">
                            <span
                              className={`font-extrabold ${
                                item.diff > 0
                                  ? 'text-emerald-400'
                                  : item.diff < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {item.diff > 0 ? '+' : ''}
                              {formatCurrency(item.diff)}
                            </span>
                            {item.startVal !== 0 && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${
                                  isItemPositive
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                }`}
                              >
                                {item.pct > 0 ? '+' : ''}
                                {item.pct.toFixed(1)}%
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 items-center gap-0">
                          <div className="w-full bg-slate-800/40 rounded-l-full h-2 overflow-hidden flex justify-end border-r border-slate-600/80">
                            {!isItemPositive && (
                              <div
                                className="bg-rose-500 h-full rounded-l-full transition-all duration-500"
                                style={{ width: `${barPct}%` }}
                              />
                            )}
                          </div>
                          <div className="w-full bg-slate-800/40 rounded-r-full h-2 overflow-hidden flex justify-start">
                            {isItemPositive && item.diff > 0 && (
                              <div
                                className="bg-emerald-500 h-full rounded-r-full transition-all duration-500"
                                style={{ width: `${barPct}%` }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })
                })()}
              </div>
            )}
          </div>
        ) : (
          /* Modo Área / Linha SVG com Suporte Touch Total */
          <div className="relative">
            {rawPoints === undefined ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-500 text-xs">
                <Activity className="w-8 h-8 text-slate-700 mb-2 animate-pulse" />
                <p>Carregando dados...</p>
              </div>
            ) : points.length < 2 ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-500 text-xs">
                <Activity className="w-8 h-8 text-slate-700 mb-2" />
                <p>Nenhuma movimentação registrada para o período selecionado</p>
              </div>
            ) : (
              <div className="relative">
                
                {/* HUD de Ponto Ativo (Ancorado no Topo de Forma Limpa) */}
                {activePoint && (
                  <div className="flex items-center gap-2 bg-slate-950/95 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700/80 text-[11px] sm:text-xs shadow-xl animate-in fade-in duration-100 flex-wrap justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-200">{formatDate(activePoint.date)}</span>
                      {activePoint.isFuture && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-500/25 text-indigo-300 border border-indigo-500/40">
                          PROJEÇÃO
                        </span>
                      )}
                    </div>
                    {effectiveViewMode === 'assets_liabilities' ? (
                      <div className="flex items-center gap-3 flex-wrap tabular-nums">
                        <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" />
                          <span className="text-slate-400 font-normal">Ativos:</span>
                          {formatCurrency(activePoint.assets)}
                        </span>
                        <span className="flex items-center gap-1.5 text-rose-400 font-semibold">
                          <span className="w-2 h-2 rounded-full bg-rose-400 flex-shrink-0" />
                          <span className="text-slate-400 font-normal">Dívidas:</span>
                          {formatCurrency(activePoint.liabilities)}
                        </span>
                        <span className="flex items-center gap-1 font-extrabold" style={{ color: scopeConfig.color }}>
                          <span className="text-slate-400 font-normal">Líquido:</span>
                          {formatCurrency(activePoint.netWorth)}
                        </span>
                      </div>
                    ) : (
                      <span className="font-extrabold tabular-nums" style={{ color: scopeConfig.color }}>
                        {formatCurrency(activePointVal)}
                      </span>
                    )}
                  </div>
                )}

                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="w-full h-auto overflow-visible cursor-crosshair touch-none select-none"
                  onMouseMove={handleMouseMove}
                  onMouseLeave={handleMouseLeave}
                  onTouchStart={handleTouchMove}
                  onTouchMove={handleTouchMove}
                  onTouchEnd={handleMouseLeave}
                >
                  <defs>
                    {/* Gradiente Dinâmico baseado no Escopo / Conta */}
                    <linearGradient id="scopeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={scopeConfig.color} stopOpacity="0.45" />
                      <stop offset="60%" stopColor={scopeConfig.color} stopOpacity="0.1" />
                      <stop offset="100%" stopColor={scopeConfig.color} stopOpacity="0.0" />
                    </linearGradient>

                    {/* Gradiente de Ativos */}
                    <linearGradient id="assetsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                    </linearGradient>

                    {/* Gradiente de Passivos */}
                    <linearGradient id="liabilitiesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* Grid Lines Horizontais e Eixo Y com Formatação Compacta */}
                  {chartScale.yTicks.map((tick, idx) => (
                    <g key={idx}>
                      <line
                        x1={padLeft}
                        y1={tick.y}
                        x2={svgWidth - padRight}
                        y2={tick.y}
                        stroke="var(--chart-grid-line)"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={padLeft - 6}
                        y={tick.y + 4}
                        fill="#94a3b8"
                        fontSize={axisFontSize}
                        fontWeight="600"
                        textAnchor="end"
                        className="font-mono"
                      >
                        {formatCompactValue(tick.val)}
                      </text>
                    </g>
                  ))}

                  {/* Linha Zero (se estiver dentro do range) */}
                  {chartScale.zeroY >= padTop && chartScale.zeroY <= padTop + chartH && (
                    <line
                      x1={padLeft}
                      y1={chartScale.zeroY}
                      x2={svgWidth - padRight}
                      y2={chartScale.zeroY}
                      stroke="#475569"
                      strokeWidth="1.5"
                    />
                  )}

                  {/* Divisória "HOJE / INÍCIO DA PROJEÇÃO" se houver pontos futuros */}
                  {chartScale.todayIndex > 0 && chartScale.todayIndex < chartScale.pointCoords.length && (
                    <g>
                      <line
                        x1={chartScale.pointCoords[chartScale.todayIndex].x}
                        y1={padTop}
                        x2={chartScale.pointCoords[chartScale.todayIndex].x}
                        y2={padTop + chartH}
                        stroke="#6366f1"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                        opacity="0.65"
                      />
                      <rect
                        x={Math.min(
                          Math.max(chartScale.pointCoords[chartScale.todayIndex].x - 19, padLeft),
                          svgWidth - padRight - 38
                        )}
                        y={padTop - 16}
                        width="38"
                        height="14"
                        rx="3"
                        fill="#4f46e5"
                        opacity="0.95"
                      />
                      <text
                        x={Math.min(
                          Math.max(chartScale.pointCoords[chartScale.todayIndex].x, padLeft + 19),
                          svgWidth - padRight - 19
                        )}
                        y={padTop - 5.5}
                        fill="#ffffff"
                        fontSize="9.5"
                        fontWeight="bold"
                        textAnchor="middle"
                      >
                        HOJE
                      </text>
                    </g>
                  )}

                  {/* Renderização do Modo de Visualização */}
                  {effectiveViewMode === 'area' ? (
                    <>
                      {/* Área Preenchida com Gradiente */}
                      <path d={chartScale.areaD} fill="url(#scopeGrad)" />

                      {/* Curva Principal Dinâmica */}
                      <path
                        d={chartScale.pathD}
                        fill="none"
                        stroke={scopeConfig.color}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{
                          filter: `drop-shadow(0 4px 12px ${scopeConfig.color}66)`,
                        }}
                      />
                    </>
                  ) : (
                    <>
                      {/* Ativos (Verde) */}
                      <path d={chartScale.assetsAreaD} fill="url(#assetsGrad)" />
                      <path
                        d={chartScale.assetsPathD}
                        fill="none"
                        stroke="#34d399"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />

                      {/* Dívidas / Passivos (Vermelho) */}
                      <path d={chartScale.liabilitiesAreaD} fill="url(#liabilitiesGrad)" />
                      <path
                        d={chartScale.liabilitiesPathD}
                        fill="none"
                        stroke="#fb7185"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  )}

                  {/* Eixo X com Labels de Datas Adaptativos */}
                  {xTicks.map((pt, i) => (
                    <text
                      key={pt.index}
                      x={pt.x}
                      y={svgHeight - 8}
                      fill={pt.point.isFuture ? '#818cf8' : '#94a3b8'}
                      fontSize={axisFontSize}
                      fontWeight={pt.point.isFuture ? 'bold' : '600'}
                      textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
                      className="font-mono"
                    >
                      {pt.point.dateLabel}
                    </text>
                  ))}

                  {/* Crosshair (Mira) Interativo para Mouse e Touch */}
                  {activePointIndex !== null && chartScale.pointCoords[activePointIndex] && (
                    <g className="transition-all duration-75">
                      {/* Linha Vertical da Mira */}
                      <line
                        x1={chartScale.pointCoords[activePointIndex].x}
                        y1={padTop}
                        x2={chartScale.pointCoords[activePointIndex].x}
                        y2={padTop + chartH}
                        stroke="#a5b4fc"
                        strokeWidth="1.25"
                        strokeDasharray="3 3"
                        opacity="0.8"
                      />

                      {effectiveViewMode === 'assets_liabilities' ? (
                        <>
                          {/* Ponto de Ativos (Verde) */}
                          {chartScale.assetCoords[activePointIndex] && (
                            <circle
                              cx={chartScale.assetCoords[activePointIndex].x}
                              cy={chartScale.assetCoords[activePointIndex].y}
                              r="5"
                              fill="#10b981"
                              stroke="#ffffff"
                              strokeWidth="2"
                            />
                          )}
                          {/* Ponto de Dívidas (Vermelho) */}
                          {chartScale.liabilityCoords[activePointIndex] && (
                            <circle
                              cx={chartScale.liabilityCoords[activePointIndex].x}
                              cy={chartScale.liabilityCoords[activePointIndex].y}
                              r="5"
                              fill="#f43f5e"
                              stroke="#ffffff"
                              strokeWidth="2"
                            />
                          )}
                        </>
                      ) : (
                        <>
                          {/* Linha Horizontal da Mira */}
                          <line
                            x1={padLeft}
                            y1={chartScale.pointCoords[activePointIndex].y}
                            x2={svgWidth - padRight}
                            y2={chartScale.pointCoords[activePointIndex].y}
                            stroke="#a5b4fc"
                            strokeWidth="1"
                            strokeDasharray="3 3"
                            opacity="0.5"
                          />

                          {/* Ponto de Destaque Pulsante com Cor do Escopo */}
                          <circle
                            cx={chartScale.pointCoords[activePointIndex].x}
                            cy={chartScale.pointCoords[activePointIndex].y}
                            r="6"
                            fill={scopeConfig.color}
                            stroke="#ffffff"
                            strokeWidth="2.5"
                            className="animate-pulse"
                            style={{
                              filter: `drop-shadow(0 0 8px ${scopeConfig.color})`,
                            }}
                          />
                        </>
                      )}
                    </g>
                  )}
                </svg>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
