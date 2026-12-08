// src/components/atoms/MonthNavigator.tsx — Navegador de meses (< Mês >)
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react'
import { currentMonth, formatMonthLabel, shiftMonth } from '@/utils/format'
import Badge from '@/components/atoms/Badge'

interface MonthNavigatorProps {
  month: string // 'YYYY-MM'
  onChangeMonth: (month: string) => void
  minMonth?: string | null
  maxMonth?: string | null
  nextDisabledTitle?: string
  subtitle?: ReactNode
  showStatusBadge?: boolean
  size?: 'default' | 'lg'
}

export default function MonthNavigator({
  month,
  onChangeMonth,
  minMonth,
  maxMonth,
  nextDisabledTitle,
  subtitle,
  showStatusBadge = false,
  size = 'default',
}: MonthNavigatorProps) {
  const { t } = useTranslation()
  const isPrevDisabled = Boolean(minMonth && month <= minMonth)
  const isNextDisabled = Boolean(maxMonth && month >= maxMonth)
  const todayMonth = currentMonth()
  const isPastMonth = month < todayMonth
  const isCurrentMonth = month === todayMonth
  const isFutureMonth = month > todayMonth
  const isLarge = size === 'lg'

  const buttonClasses = (disabled: boolean) =>
    `${isLarge ? 'flex h-full w-8 items-center justify-center rounded-[10px]' : 'p-1.5 rounded-md'} border transition-all ${
      disabled
        ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed opacity-45'
        : 'cursor-pointer bg-slate-800 hover:bg-slate-700 active:bg-slate-600 active:scale-95 border-slate-700 hover:border-slate-500 text-slate-200 hover:text-white shadow-sm'
    }`

  const iconClass = 'w-4 h-4'

  const statusBadge = showStatusBadge ? (
    isPastMonth ? (
      <Badge variant="success" className="gap-0.5 !px-1.5 !py-0.5 !text-[9px] leading-none mt-0.5">
        <CheckCircle2 className="w-2.5 h-2.5 flex-shrink-0" />
        {t('common.status.past')}
      </Badge>
    ) : isCurrentMonth ? (
      <Badge variant="info" className="!px-1.5 !py-0.5 !text-[9px] leading-none mt-0.5">
        {t('common.status.current')}
      </Badge>
    ) : isFutureMonth ? (
      <Badge variant="warning" className="!px-1.5 !py-0.5 !text-[9px] leading-none mt-0.5">
        {t('common.status.future')}
      </Badge>
    ) : null
  ) : null

  return (
    <div
      className={`flex items-center flex-shrink-0 bg-slate-950 border border-slate-800 ${
        isLarge ? 'h-10 gap-1 rounded-xl p-0.5' : 'gap-1 rounded-lg p-1'
      }`}
    >
      <button
        type="button"
        onClick={() => !isPrevDisabled && onChangeMonth(shiftMonth(month, -1))}
        disabled={isPrevDisabled}
        className={buttonClasses(isPrevDisabled)}
        title={isPrevDisabled ? t('common.dates.periodStartReached') : t('common.dates.prevMonth')}
        aria-label={t('common.dates.prevMonth')}
      >
        <ChevronLeft className={iconClass} />
      </button>
      <div
        className={`flex flex-col items-center justify-center select-none ${
          isLarge ? 'px-2.5 min-w-[116px]' : 'px-2 min-w-[76px] sm:min-w-[96px]'
        }`}
      >
        <span
          className={`text-center capitalize ${
            isLarge
              ? 'text-[13px] font-semibold leading-none text-slate-100'
              : 'text-xs sm:text-sm font-medium leading-tight text-slate-200'
          }`}
        >
          {formatMonthLabel(month)}
        </span>
        {subtitle ?? statusBadge}
      </div>
      <button
        type="button"
        onClick={() => !isNextDisabled && onChangeMonth(shiftMonth(month, 1))}
        disabled={isNextDisabled}
        className={buttonClasses(isNextDisabled)}
        title={isNextDisabled ? (nextDisabledTitle || t('common.dates.periodLimitReached')) : t('common.dates.nextMonth')}
        aria-label={t('common.dates.nextMonth')}
      >
        <ChevronRight className={iconClass} />
      </button>
    </div>
  )
}

