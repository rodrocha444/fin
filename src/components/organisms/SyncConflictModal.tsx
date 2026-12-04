// src/components/organisms/SyncConflictModal.tsx — Decisão explícita quando há dados locais ao entrar em uma conta em nuvem
import { useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useTranslation, Trans } from 'react-i18next'
import { AlertTriangle, CloudDownload, GitMerge, LogOut, AlertCircle, Loader2 } from 'lucide-react'
import Modal from '@/components/atoms/Modal'
import { useAuth } from '@/context/AuthContext'
import { useConfirm } from '@/context/ConfirmContext'
import { QUERY_KEYS } from '@/hooks/queries'
import type { LocalDataSummary } from '@/services/localDb'
import {
  clearPendingSyncResolution,
  getSyncState,
  resolveSyncConflict,
  subscribeSyncState,
  type SyncConflictStrategy,
} from '@/services/sync'

function buildSummaryParts(summary: LocalDataSummary, t: TFunction): string[] {
  const parts: string[] = []
  if (summary.accounts > 0) parts.push(t('sync.conflict.partAccounts', { count: summary.accounts }))
  if (summary.transactions > 0) parts.push(t('sync.conflict.partTransactions', { count: summary.transactions }))
  if (summary.categories > 0) parts.push(t('sync.conflict.partCategories', { count: summary.categories }))
  if (summary.budgetMonths > 0) parts.push(t('sync.conflict.partBudgetMonths', { count: summary.budgetMonths }))
  if (summary.scheduledTransactions > 0) {
    parts.push(t('sync.conflict.partScheduled', { count: summary.scheduledTransactions }))
  }
  const debts = summary.debtAccounts + summary.debtItems
  if (debts > 0) parts.push(t('sync.conflict.partDebts', { count: debts }))
  if (parts.length === 0) {
    parts.push(t('sync.conflict.partLocalRecords', { count: summary.total }))
  }
  return parts
}

export default function SyncConflictModal() {
  const { t } = useTranslation()
  const { user, signOut } = useAuth()
  const confirm = useConfirm()
  const queryClient = useQueryClient()
  const syncState = useSyncExternalStore(subscribeSyncState, getSyncState, getSyncState)

  const [busyAction, setBusyAction] = useState<SyncConflictStrategy | 'cancel' | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const pending = syncState.pendingResolution
  if (!pending || !user || pending.userId !== user.id) return null

  const summaryParts = buildSummaryParts(pending.summary, t)
  const summaryText = summaryParts.join(', ')
  const accountLabel = user.email || t('sync.conflict.accountFallback')
  const isDifferentAccount = Boolean(pending.prevUserId && pending.prevUserId !== user.id)
  const isBusy = busyAction !== null

  const handleChooseStrategy = async (strategy: SyncConflictStrategy) => {
    if (isBusy) return
    setErrorMsg(null)

    const confirmed =
      strategy === 'merge'
        ? await confirm({
            title: t('sync.conflict.confirmMergeTitle'),
            message: (
              <div className="space-y-2">
                <p>
                  <Trans
                    i18nKey="sync.conflict.confirmMergeLead"
                    values={{ account: accountLabel }}
                    components={{
                      1: <strong className="text-amber-300" />,
                      3: <strong className="text-slate-100" />,
                    }}
                  />
                </p>
                <p className="text-xs text-slate-400">
                  {t('sync.conflict.confirmMergeDetail', { summary: summaryText })}
                </p>
              </div>
            ),
            confirmText: t('sync.conflict.confirmMergeBtn'),
            cancelText: t('common.actions.back'),
            variant: 'warning',
            countdownSeconds: 3,
          })
        : await confirm({
            title: t('sync.conflict.confirmCloudOnlyTitle'),
            message: (
              <div className="space-y-2">
                <p>
                  <Trans
                    i18nKey="sync.conflict.confirmCloudOnlyLead"
                    values={{ account: accountLabel }}
                    components={{
                      1: <strong className="text-rose-300" />,
                      3: <strong className="text-slate-100" />,
                    }}
                  />
                </p>
                <p className="text-xs text-slate-400">
                  {t('sync.conflict.confirmCloudOnlyDetail', { summary: summaryText })}
                </p>
              </div>
            ),
            confirmText: t('sync.conflict.confirmCloudOnlyBtn'),
            cancelText: t('common.actions.back'),
            variant: 'danger',
            countdownSeconds: 3,
          })

    if (!confirmed) return

    setBusyAction(strategy)
    try {
      const res = await resolveSyncConflict(strategy)
      if (!res.ok) {
        const latestError = getSyncState().lastError
        setErrorMsg(latestError || t('sync.conflict.syncErrorFallback'))
        return
      }
      await queryClient.refetchQueries({ queryKey: QUERY_KEYS.bootstrap })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('sync.conflict.syncErrorUnexpected'))
    } finally {
      setBusyAction(null)
    }
  }

  const handleCancelLogin = async () => {
    if (isBusy) return
    setErrorMsg(null)
    setBusyAction('cancel')
    try {
      clearPendingSyncResolution()
      await signOut({ clearLocalData: false })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('sync.conflict.cancelLoginError'))
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => {}}
      size="md"
      hideCloseButton
      closeOnOverlayClick={false}
      closeOnEsc={false}
      title={
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl border bg-amber-500/10 border-amber-500/20 flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
          </div>
          <span className="font-semibold text-slate-100 text-base">{t('sync.conflict.title')}</span>
        </div>
      }
    >
      <div className="p-5 space-y-4">
        <p className="text-sm text-slate-300 leading-relaxed">
          <Trans
            i18nKey={
              isDifferentAccount
                ? 'sync.conflict.introDifferentAccount'
                : 'sync.conflict.introSameAccount'
            }
            values={{ account: accountLabel }}
            components={{ 1: <strong className="text-slate-100" /> }}
          />
        </p>

        {/* Resumo dos dados locais */}
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('sync.conflict.foundHeading')}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {summaryParts.map((part) => (
              <span
                key={part}
                className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-900 border border-slate-800 text-slate-200"
              >
                {part}
              </span>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-800/70 flex items-start gap-2.5 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Opções de decisão */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => handleChooseStrategy('merge')}
            className="w-full text-left p-3.5 rounded-xl bg-amber-950/30 hover:bg-amber-950/50 border border-amber-700/50 hover:border-amber-600/70 transition-all disabled:opacity-50 cursor-pointer flex items-start gap-3"
          >
            <div className="p-2 rounded-lg bg-amber-500/15 text-amber-400 flex-shrink-0 mt-0.5">
              {busyAction === 'merge' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <GitMerge className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-amber-200">
                {t('sync.conflict.mergeOptionTitle')}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {t('sync.conflict.mergeOptionDesc')}
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => handleChooseStrategy('cloud_only')}
            className="w-full text-left p-3.5 rounded-xl bg-rose-950/30 hover:bg-rose-950/50 border border-rose-800/50 hover:border-rose-600/70 transition-all disabled:opacity-50 cursor-pointer flex items-start gap-3"
          >
            <div className="p-2 rounded-lg bg-rose-500/15 text-rose-400 flex-shrink-0 mt-0.5">
              {busyAction === 'cloud_only' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudDownload className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-rose-200">
                {t('sync.conflict.cloudOnlyOptionTitle')}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {t('sync.conflict.cloudOnlyOptionDesc')}
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleCancelLogin}
            className="w-full text-left p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 transition-all disabled:opacity-50 cursor-pointer flex items-start gap-3"
          >
            <div className="p-2 rounded-lg bg-slate-800 text-slate-300 flex-shrink-0 mt-0.5">
              {busyAction === 'cancel' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-200">
                {t('sync.conflict.cancelOptionTitle')}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {t('sync.conflict.cancelOptionDesc')}
              </p>
            </div>
          </button>
        </div>

        <p className="text-[11px] text-slate-500 text-center">
          {t('sync.conflict.footerNotice')}
        </p>
      </div>
    </Modal>
  )
}
