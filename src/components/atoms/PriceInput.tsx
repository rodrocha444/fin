// src/components/atoms/PriceInput.tsx — Input de valor monetário formatado para BRL com Calculadora integrada
import { useState, useEffect, forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Calculator } from 'lucide-react'
import { formatCurrency } from '@/utils/format'
import { useLocalePreferences } from '@/utils/localePreferences'
import CalculatorModal from '@/components/atoms/CalculatorModal'

interface PriceInputProps {
  value?: number
  onChange?: (value: number) => void
  onBlur?: () => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  placeholder?: string
  className?: string
  autoFocus?: boolean
  disabled?: boolean
  allowNegative?: boolean
  showCalculator?: boolean
}

/**
 * Converte valor numérico (ex: 12.34 ou -12.34) para string de centavos ("1234")
 */
function formatValueToCentsStr(val?: number): string {
  if (val === undefined || val === null || isNaN(val) || val === 0) return ''
  return Math.round(Math.abs(val) * 100).toString()
}

/**
 * Converte string de centavos (ex: "1234") para número em reais (12.34)
 */
function parseCentsStrToValue(centsStr: string): number {
  if (!centsStr) return 0
  const num = parseInt(centsStr, 10)
  return isNaN(num) ? 0 : num / 100
}

const PriceInput = forwardRef<HTMLInputElement, PriceInputProps>(function PriceInput(
  {
    value,
    onChange,
    onBlur,
    onKeyDown,
    placeholder,
    className = 'input-base text-right font-mono text-base font-semibold',
    autoFocus = false,
    disabled = false,
    allowNegative = false,
    showCalculator = true,
  },
  ref
) {
  const { t } = useTranslation()
  useLocalePreferences()
  const resolvedPlaceholder = placeholder ?? formatCurrency(0)
  const [centsStr, setCentsStr] = useState<string>(() => formatValueToCentsStr(value))
  const [isNegative, setIsNegative] = useState<boolean>(() => (value ?? 0) < 0)
  const [isCalcOpen, setIsCalcOpen] = useState<boolean>(false)

  // Sincronizar se o valor externo mudar
  useEffect(() => {
    const externalCents = formatValueToCentsStr(value)
    setCentsStr(prev => {
      const currentCents = prev.replace(/^0+/, '')
      const newCents = externalCents.replace(/^0+/, '')
      return currentCents !== newCents ? externalCents : prev
    })
    if (value !== undefined && value !== 0) {
      setIsNegative(value < 0)
    }
  }, [value])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return

    if (allowNegative && (e.key === '-' || e.key === '_')) {
      e.preventDefault()
      setIsNegative(true)
      const absVal = parseCentsStrToValue(centsStr)
      onChange?.(-absVal)
      return
    }

    if (allowNegative && (e.key === '+' || e.key === '=')) {
      e.preventDefault()
      setIsNegative(false)
      const absVal = parseCentsStrToValue(centsStr)
      onChange?.(absVal)
      return
    }

    if (e.key === 'Backspace') {
      e.preventDefault()
      const nextStr = centsStr.slice(0, -1)
      setCentsStr(nextStr)
      const absVal = parseCentsStrToValue(nextStr)
      onChange?.(isNegative ? -absVal : absVal)
      onKeyDown?.(e)
      return
    }

    if (e.key >= '0' && e.key <= '9') {
      e.preventDefault()
      if (centsStr.length >= 10) return
      const nextStr = centsStr + e.key
      setCentsStr(nextStr)
      const absVal = parseCentsStrToValue(nextStr)
      onChange?.(isNegative ? -absVal : absVal)
      onKeyDown?.(e)
      return
    }

    if (['Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      onKeyDown?.(e)
      return
    }

    if (e.ctrlKey || e.metaKey) {
      onKeyDown?.(e)
      return
    }

    e.preventDefault()
    onKeyDown?.(e)
  }

  const setSign = (negative: boolean) => {
    if (disabled) return
    setIsNegative(negative)
    const absVal = parseCentsStrToValue(centsStr)
    onChange?.(negative ? -absVal : absVal)
  }

  const absNum = parseCentsStrToValue(centsStr)
  const displayStr = centsStr === '' ? '' : (isNegative ? '-' : '') + formatCurrency(absNum)

  if (allowNegative) {
    return (
      <>
        <div className="relative flex items-center gap-2">
          <div className="flex bg-slate-950/80 p-0.5 rounded-xl border border-slate-800 flex-shrink-0">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setSign(false)}
              className={`w-9 h-9 rounded-lg text-base font-bold flex items-center justify-center transition-all ${
                !isNegative
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'active:scale-95'}`}
              title={t('common.priceInput.positiveTitle')}
            >
              +
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setSign(true)}
              className={`w-9 h-9 rounded-lg text-base font-bold flex items-center justify-center transition-all ${
                isNegative
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'active:scale-95'}`}
              title={t('common.priceInput.negativeTitle')}
            >
              −
            </button>
          </div>

          <div className="relative flex-1">
            {showCalculator && (
              <button
                type="button"
                tabIndex={-1}
                disabled={disabled}
                onClick={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setIsCalcOpen(true)
                }}
                title={t('common.priceInput.openCalculator')}
                aria-label={t('common.priceInput.openCalculator')}
                className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-slate-800/80 active:scale-95 transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer flex items-center justify-center group"
              >
                <Calculator className="w-4 h-4 text-slate-400 group-hover:text-indigo-400 transition-colors" />
              </button>
            )}
            <input
              ref={ref}
              type="text"
              inputMode="numeric"
              value={displayStr}
              placeholder={resolvedPlaceholder}
              onKeyDown={handleKeyDown}
              onBlur={onBlur}
              onChange={() => {}}
              autoFocus={autoFocus}
              disabled={disabled}
              className={`${className} ${showCalculator ? '!pl-11' : ''} ${isNegative && centsStr !== '' ? 'text-rose-400 font-semibold' : ''}`}
              autoComplete="off"
            />
          </div>
        </div>

        {isCalcOpen && (
          <CalculatorModal
            isOpen={isCalcOpen}
            onClose={() => setIsCalcOpen(false)}
            initialValue={absNum * (isNegative ? -1 : 1)}
            allowNegative={true}
            onApply={result => {
              setIsNegative(result < 0)
              const abs = Math.abs(result)
              setCentsStr(formatValueToCentsStr(abs))
              onChange?.(result)
              setIsCalcOpen(false)
            }}
          />
        )}
      </>
    )
  }

  return (
    <>
      <div className="relative w-full flex items-center">
        {showCalculator && (
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onClick={e => {
              e.preventDefault()
              e.stopPropagation()
              setIsCalcOpen(true)
            }}
            title="Abrir calculadora"
            aria-label="Abrir calculadora"
            className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-slate-800/80 active:scale-95 transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer flex items-center justify-center group"
          >
            <Calculator className="w-4 h-4 text-slate-400 group-hover:text-indigo-400 transition-colors" />
          </button>
        )}
        <input
          ref={ref}
          type="text"
          inputMode="numeric"
          value={displayStr}
          placeholder={resolvedPlaceholder}
          onKeyDown={handleKeyDown}
          onBlur={onBlur}
          onChange={() => {}}
          autoFocus={autoFocus}
          disabled={disabled}
          className={`${className} ${showCalculator ? '!pl-11' : ''}`}
          autoComplete="off"
        />
      </div>

      {isCalcOpen && (
        <CalculatorModal
          isOpen={isCalcOpen}
          onClose={() => setIsCalcOpen(false)}
          initialValue={absNum}
          allowNegative={false}
          onApply={result => {
            const positiveVal = Math.max(0, result)
            setCentsStr(formatValueToCentsStr(positiveVal))
            onChange?.(positiveVal)
            setIsCalcOpen(false)
          }}
        />
      )}
    </>
  )
})

export default PriceInput
