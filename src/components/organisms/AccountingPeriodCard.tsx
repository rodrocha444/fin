import { useState, useEffect, useMemo } from 'react'
import { useTranslation, Trans } from 'react-i18next'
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
import { formatYmd } from '@/utils/format'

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

function getCurrentMonthStart(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`
}

export default function AccountingPeriodCard() {
  const { t } = useTranslation()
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
        ? t('settings.reportPeriod.feedbackSet', { date: formatYmd(targetDate) })
        : t('settings.reportPeriod.feedbackAll'),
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
            <h2 className="text-sm font-semibold text-slate-200">{t('settings.reportPeriod.title')}</h2>
            <p className="text-xs text-slate-500">
              {t('settings.reportPeriod.subtitle')}
            </p>
          </div>
        </div>

        <div>
          {startDate ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-950 text-indigo-300 border border-indigo-700/60">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
              {t('settings.reportPeriod.sinceBadge', { date: formatYmd(startDate) })}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
              {t('settings.reportPeriod.allHistoryBadge')}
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
            <span>{t('common.actions.undo')}</span>
          </button>
        </div>
      )}

      {/* Seletor de Modo */}
      <div
        role="radiogroup"
        aria-label={t('settings.reportPeriod.modeAria')}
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
          {t('settings.reportPeriod.modeAll')}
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
          {t('settings.reportPeriod.modeCustom')}
        </button>
      </div>

      {/* Seletor de data (apenas no modo personalizado) */}
      {mode === 'custom' && (
        <div className="space-y-1.5">
          <label htmlFor="accounting-start-date" className="label text-[11px]">
            {t('settings.reportPeriod.startDateLabel')}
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
                <Trans
                  i18nKey="settings.reportPeriod.midMonthTip"
                  components={{ 1: <strong className="text-slate-300" /> }}
                />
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
                  <Trans
                    i18nKey="settings.reportPeriod.noTxYet"
                    values={{ date: formatYmd(inputDate) }}
                    components={{ 1: <strong className="text-slate-100" /> }}
                  />
                </span>
              ) : impact.excluded === 0 ? (
                <span>
                  <Trans
                    i18nKey="settings.reportPeriod.allIncluded"
                    values={{ count: impact.total, date: formatYmd(inputDate) }}
                    components={{
                      1: <strong className="text-slate-100" />,
                      3: <strong className="text-slate-100" />,
                    }}
                  />
                </span>
              ) : (
                <span>
                  <Trans
                    i18nKey="settings.reportPeriod.partialImpact"
                    count={impact.excluded}
                    values={{ date: formatYmd(inputDate), included: impact.included }}
                    components={{
                      1: <strong className="text-slate-100" />,
                      3: <strong className="text-slate-100" />,
                      5: <strong className="text-slate-100" />,
                    }}
                  />
                </span>
              )
            ) : startDate ? (
              <span>
                <Trans
                  i18nKey="settings.reportPeriod.restoreAllNotice"
                  values={{ count: impact.total }}
                  components={{ 1: <strong className="text-slate-100" /> }}
                />
              </span>
            ) : (
              <span>
                {t('settings.reportPeriod.allActiveNotice', { count: impact.total })}
              </span>
            )}
          </div>
        </div>

        <div className="pl-6 text-[11px] text-slate-500 space-y-0.5">
          <p>
            <strong className="text-slate-400">{t('settings.reportPeriod.whatChangesLabel')}</strong>{' '}
            {t('settings.reportPeriod.whatChangesDesc')}
          </p>
          <p>
            <strong className="text-slate-400">{t('settings.reportPeriod.whatStaysLabel')}</strong>{' '}
            {t('settings.reportPeriod.whatStaysDesc')}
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
            {t('common.actions.cancel')}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={mode === 'custom' && !inputDate}
            className="btn-primary py-2 px-4 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>{mode === 'all' ? t('settings.reportPeriod.applyAll') : t('settings.reportPeriod.applyDate')}</span>
          </button>
        </div>
      )}
    </div>
  )
}
