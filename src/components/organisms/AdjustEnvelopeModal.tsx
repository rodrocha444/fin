// src/components/organisms/AdjustEnvelopeModal.tsx — Modal direto para definir quanto deve ficar disponível na categoria
import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Wallet, Loader2 } from 'lucide-react'
import Modal from '@/components/atoms/Modal'
import PriceInput from '@/components/atoms/PriceInput'
import { formatCurrency, formatMonthLabel } from '@/utils/format'
import { setBudget } from '@/services/api/budget'
import type { Category } from '@/types'
import type { AccountingRegime } from '@/utils/accountingRegime'

export interface AdjustEnvelopeModalProps {
  isOpen: boolean
  onClose: () => void
  category: Category
  month: string
  currentBudgeted?: number
  currentActivity: number
  currentAvailable: number
  availableToBudget?: number
  budgetRegime?: AccountingRegime
  isIncome?: boolean
  onSave?: (newBudgeted: number) => Promise<void>
}

export default function AdjustEnvelopeModal({
  isOpen,
  onClose,
  category,
  month,
  currentBudgeted = 0,
  currentActivity,
  currentAvailable,
  availableToBudget,
  budgetRegime = 'cash',
  isIncome = false,
  onSave,
}: AdjustEnvelopeModalProps) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'available' | 'budgeted'>('available')

  // Inicializa com o valor disponível atual (se positivo) ou 0
  const [targetAvailable, setTargetAvailable] = useState<number>(() =>
    Math.max(0, Math.round(currentAvailable * 100) / 100)
  )

  // Inicializa com o valor orçado atual
  const [targetBudgeted, setTargetBudgeted] = useState<number>(() =>
    Math.max(0, Math.round(currentBudgeted * 100) / 100)
  )

  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Orçado final calculado para persistência
  const safeTargetAvailable = Math.max(0, targetAvailable || 0)
  const safeTargetBudgeted = Math.max(0, targetBudgeted || 0)

  const calculatedBudgeted =
    mode === 'available'
      ? Math.max(0, Math.round((currentActivity + safeTargetAvailable) * 100) / 100)
      : safeTargetBudgeted

  const rawResultingAvailable = Math.round((calculatedBudgeted - currentActivity) * 100) / 100
  const resultingAvailable = isIncome
    ? Math.max(0, rawResultingAvailable)
    : mode === 'available'
    ? safeTargetAvailable
    : rawResultingAvailable

  const displayCurrentAvailable = isIncome
    ? Math.max(0, Math.round(currentAvailable * 100) / 100)
    : currentAvailable

  const handleSave = async () => {
    if (isSaving || !category.id) return
    try {
      setIsSaving(true)
      setErrorMessage(null)
      if (onSave) {
        await onSave(calculatedBudgeted)
      } else {
        await setBudget(month, category.id, calculatedBudgeted, true, budgetRegime)
      }
      onClose()
    } catch (err: any) {
      console.error('Erro ao ajustar envelope:', err)
      setErrorMessage(err?.message || t('budget.adjustModal.saveError'))
    } finally {
      setIsSaving(false)
    }
  }

  const modalTitle = isIncome ? t('budget.adjustModal.titleIncome') : t('budget.adjustModal.titleExpense')

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      description={`${category.name} • ${formatMonthLabel(month)}`}
      icon={<Wallet className="w-5 h-5 text-indigo-400" />}
      size="sm"
      footer={
        <div className="flex items-center justify-end w-full gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="btn-secondary py-2 px-3 sm:px-4 text-xs"
          >
            {t('common.actions.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="btn-primary py-2 px-4 text-xs font-semibold flex items-center gap-1.5 min-w-[100px] justify-center"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{t('common.actions.saving')}</span>
              </>
            ) : (
              <span>{t('common.actions.confirm')}</span>
            )}
          </button>
        </div>
      }
    >
      <div className="p-5 space-y-4">
        {errorMessage && (
          <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300">
            {errorMessage}
          </div>
        )}

        {/* Alternador de Modo: Disponível/A Receber vs Total Orçado/Previsto */}
        <div className="flex p-0.5 bg-slate-900 border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => setMode('available')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              mode === 'available'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {isIncome ? t('budget.adjustModal.tabToReceive') : t('budget.adjustModal.tabAvailable')}
          </button>
          <button
            type="button"
            onClick={() => setMode('budgeted')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              mode === 'budgeted'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {isIncome ? t('budget.adjustModal.tabExpected') : t('budget.adjustModal.tabBudgeted')}
          </button>
        </div>

        {/* Resumo da situação atual */}
        <div className="grid grid-cols-2 gap-2 p-2.5 bg-slate-950/60 rounded-xl border border-slate-800/80 text-xs">
          <div>
            <span className="text-[10px] text-slate-500 block uppercase font-medium">
              {isIncome ? t('budget.adjustModal.receivedLabel') : t('budget.adjustModal.spentLabel')}
            </span>
            <span className="font-semibold text-slate-200 tabular-nums">
              {formatCurrency(currentActivity)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-500 block uppercase font-medium">
              {isIncome ? t('budget.adjustModal.currentToReceiveLabel') : t('budget.adjustModal.currentAvailableLabel')}
            </span>
            <span
              className={`font-semibold tabular-nums ${
                displayCurrentAvailable < -0.005
                  ? 'text-rose-400 font-bold'
                  : displayCurrentAvailable > 0.005
                  ? 'text-emerald-400'
                  : 'text-slate-300'
              }`}
            >
              {displayCurrentAvailable < -0.005
                ? `-${formatCurrency(Math.abs(displayCurrentAvailable))}`
                : formatCurrency(displayCurrentAvailable)}
            </span>
          </div>
        </div>

        {/* Disponível para orçar no mês */}
        {availableToBudget !== undefined && !isIncome && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-indigo-950/30 border border-indigo-800/40 text-xs">
            <span className="text-slate-300">
              {t('budget.adjustModal.toBudgetLabel')}
            </span>
            <span
              className={`font-bold tabular-nums ${
                availableToBudget > 0.005
                  ? 'text-emerald-400'
                  : availableToBudget < -0.005
                  ? 'text-rose-400'
                  : 'text-slate-400'
              }`}
            >
              {formatCurrency(availableToBudget)}
            </span>
          </div>
        )}

        {/* Input principal conforme o modo selecionado */}
        <div>
          <label className="text-xs font-medium text-slate-200 mb-1.5 block">
            {isIncome
              ? mode === 'available'
                ? t('budget.adjustModal.promptToReceive')
                : t('budget.adjustModal.promptExpected')
              : mode === 'available'
              ? t('budget.adjustModal.promptAvailable')
              : t('budget.adjustModal.promptBudgeted')}
          </label>
          {mode === 'budgeted' ? (
            <PriceInput
              autoFocus
              value={safeTargetBudgeted}
              onChange={v => setTargetBudgeted(Math.max(0, v))}
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter') handleSave()
              }}
              allowNegative={false}
              className="input-base text-right text-xl font-bold py-2.5 bg-slate-900/90 border-slate-700 focus:border-indigo-500 tabular-nums"
            />
          ) : (
            <PriceInput
              autoFocus
              value={safeTargetAvailable}
              onChange={v => setTargetAvailable(Math.max(0, v))}
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter') handleSave()
              }}
              allowNegative={false}
              className="input-base text-right text-xl font-bold py-2.5 bg-slate-900/90 border-slate-700 focus:border-indigo-500 tabular-nums"
            />
          )}
        </div>

        {/* Informação do resultado */}
        <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/80 text-[11px] text-slate-400 space-y-1">
          <div className="flex items-center justify-between">
            <span>{isIncome ? t('budget.adjustModal.resultExpected') : t('budget.adjustModal.resultBudgeted')}</span>
            <strong className="text-slate-200 tabular-nums font-semibold">
              {formatCurrency(calculatedBudgeted)}
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span>{isIncome ? t('budget.adjustModal.resultToReceive') : t('budget.adjustModal.resultAvailable')}</span>
            <strong
              className={`tabular-nums font-semibold ${
                resultingAvailable < -0.005
                  ? 'text-rose-400'
                  : resultingAvailable > 0.005
                  ? 'text-emerald-400'
                  : 'text-slate-300'
              }`}
            >
              {resultingAvailable < -0.005
                ? `-${formatCurrency(Math.abs(resultingAvailable))}`
                : formatCurrency(resultingAvailable)}
            </strong>
          </div>
        </div>
      </div>
    </Modal>
  )
}
