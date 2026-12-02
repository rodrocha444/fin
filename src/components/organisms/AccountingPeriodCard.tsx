import { useState, useEffect, useMemo } from 'react'
import {
  CalendarRange,
  CalendarCheck,
  CheckCircle2,
  Info,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { useFinancialData } from '@/context/FinancialDataContext'
import { useAccountingPeriod } from '@/utils/accountingPeriod'
import { formatDate } from '@/utils/format'

type PeriodMode = 'all' | 'custom'

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

function toLocalYmd(date: Date | string): string {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    return date.substring(0, 10)
  }
  const d = typeof date === 'string' ? new Date(date) : date
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** Formata YYYY-MM-DD para dd/MM/yyyy sem sofrer deslocamento de fuso UTC */
function formatYmdBR(ymd: string): string {
  const parts = ymd.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd
  return formatDate(new Date(parts[0], parts[1] - 1, parts[2]))
}

function getCurrentMonthStart(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`
}

export default function AccountingPeriodCard() {
  const { transactions, refetch } = useFinancialData()
  const { startDate, setStartDate } = useAccountingPeriod()

  const defaultMonthStart = useMemo(() => getCurrentMonthStart(), [])

  const [mode, setMode] = useState<PeriodMode>(startDate ? 'custom' : 'all')
  const [inputDate, setInputDate] = useState<string>(startDate || defaultMonthStart)
  const [feedback, setFeedback] = useState<{
    message: string
    previousDate: string | null
  } | null>(null)

  useEffect(() => {
    setMode(startDate ? 'custom' : 'all')
    if (startDate) {
      setInputDate(startDate)
    }
  }, [startDate])

  // Data efetiva que será salva se o usuário clicar em Salvar
  const targetDate: string | null = mode === 'custom' ? (inputDate.trim() || null) : null
  const hasChanges = targetDate !== (startDate || null)

  // Preview em tempo real do impacto nas transações existentes
  const impact = useMemo(() => {
    const total = transactions.length
    if (mode === 'all' || !inputDate) {
      return { total, excluded: 0, included: total }
    }
    let excluded = 0
    for (const tx of transactions) {
      if (toLocalYmd(tx.date) < inputDate) {
        excluded++
      }
    }
    return {
      total,
      excluded,
      included: total - excluded,
    }
  }, [transactions, mode, inputDate])

  const isMidMonth = mode === 'custom' && Boolean(inputDate) && !inputDate.endsWith('-01')

  const handleSelectMode = (nextMode: PeriodMode) => {
    setMode(nextMode)
    setFeedback(null)
    if (nextMode === 'custom' && !inputDate) {
      setInputDate(defaultMonthStart)
    }
  }

  const handleApply = () => {
    if (!hasChanges) return
    const previousDate = startDate || null
    setStartDate(targetDate)
    void refetch()

    setFeedback({
      previousDate,
      message: targetDate
        ? `Data de início definida para ${formatYmdBR(targetDate)}.`
        : 'Todo o histórico financeiro foi reativado.',
    })
  }

  const handleUndo = () => {
    if (!feedback) return
    const restore = feedback.previousDate
    setStartDate(restore)
    setMode(restore ? 'custom' : 'all')
    if (restore) setInputDate(restore)
    setFeedback(null)
    void refetch()
  }

  const handleCancelDraft = () => {
    setMode(startDate ? 'custom' : 'all')
    setInputDate(startDate || defaultMonthStart)
  }

  return (
    <div className="card settings-card p-5 space-y-4 border border-slate-800">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-950 text-indigo-400 border border-indigo-800/60">
            <CalendarRange className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-200">Início dos Relatórios</h2>
            <p className="text-xs text-slate-500">
              Define a partir de quando relatórios e gráficos consideram o seu histórico
            </p>
          </div>
        </div>

        <div>
          {startDate ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-950 text-indigo-300 border border-indigo-700/60">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
              Desde {formatYmdBR(startDate)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
              Todo o histórico
            </span>
          )}
        </div>
      </div>

      {/* Feedback inline com Desfazer */}
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-950 border border-emerald-800/60 text-emerald-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-emerald-100 font-semibold text-[11px] flex-shrink-0 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Desfazer</span>
          </button>
        </div>
      )}

      {/* Seletor de Modo */}
      <div
        role="radiogroup"
        aria-label="Modo de período de controle"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'all'}
          onClick={() => handleSelectMode('all')}
          className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
            mode === 'all'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Todo o histórico
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'custom'}
          onClick={() => handleSelectMode('custom')}
          className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
            mode === 'custom'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          A partir de uma data
        </button>
      </div>

      {/* Seletor de data (apenas no modo personalizado) */}
      {mode === 'custom' && (
        <div className="space-y-1.5">
          <label htmlFor="accounting-start-date" className="label text-[11px]">
            Data de início
          </label>
          <input
            id="accounting-start-date"
            type="date"
            value={inputDate}
            onChange={(e) => {
              setInputDate(e.target.value)
              setFeedback(null)
            }}
            className="input-base text-xs font-mono"
            style={{ colorScheme: 'dark' }}
          />
          {isMidMonth && (
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-0.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
              <span>
                Dica: escolher o <strong className="text-slate-300">dia 1º do mês</strong> mantém os relatórios e gráficos alinhados por mês cheio.
              </span>
            </p>
          )}
        </div>
      )}

      {/* Preview ao vivo do impacto */}
      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1.5">
        <div className="flex items-start gap-2">
          <Info className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            {mode === 'custom' && inputDate ? (
              impact.total === 0 ? (
                <span>
                  Nenhuma transação registrada ainda. Apenas lançamentos a partir de{' '}
                  <strong className="text-slate-100">{formatYmdBR(inputDate)}</strong> aparecerão nos relatórios.
                </span>
              ) : impact.excluded === 0 ? (
                <span>
                  Todas as suas <strong className="text-slate-100">{impact.total} transações</strong> são a partir de{' '}
                  <strong className="text-slate-100">{formatYmdBR(inputDate)}</strong> — nenhuma ficará de fora dos relatórios.
                </span>
              ) : (
                <span>
                  Com <strong className="text-slate-100">{formatYmdBR(inputDate)}</strong>,{' '}
                  <strong className="text-slate-100">
                    {impact.excluded} {impact.excluded === 1 ? 'transação anterior' : 'transações anteriores'}
                  </strong>{' '}
                  {impact.excluded === 1 ? 'ficará' : 'ficarão'} fora dos relatórios e gráficos (
                  <strong className="text-slate-100">{impact.included}</strong>{' '}
                  {impact.included === 1 ? 'incluída' : 'incluídas'}).
                </span>
              )
            ) : startDate ? (
              <span>
                Ao salvar, todas as <strong className="text-slate-100">{impact.total} transações</strong> do seu histórico voltarão a aparecer nos relatórios e gráficos.
              </span>
            ) : (
              <span>
                Todo o seu histórico ({impact.total}{' '}
                {impact.total === 1 ? 'transação' : 'transações'}) está ativo nos relatórios e gráficos.
              </span>
            )}
          </div>
        </div>

        <div className="pl-6 text-[11px] text-slate-500 space-y-0.5">
          <p>
            <strong className="text-slate-400">O que muda:</strong> relatórios, evolução mensal, fluxo por conta e histórico de patrimônio passam a considerar esse recorte.
          </p>
          <p>
            <strong className="text-slate-400">O que não muda:</strong> saldos das contas, faturas, orçamento e Disponível a Orçar continuam sempre com o histórico completo.
          </p>
        </div>
      </div>

      {/* Ações (aparecem/ativam quando há alteração pendente) */}
      {hasChanges && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleCancelDraft}
            className="btn-ghost py-2 px-3 text-xs text-slate-400 hover:text-slate-200 border border-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={mode === 'custom' && !inputDate}
            className="btn-primary py-2 px-4 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>{mode === 'all' ? 'Usar todo o histórico' : 'Aplicar data'}</span>
          </button>
        </div>
      )}
    </div>
  )
}
