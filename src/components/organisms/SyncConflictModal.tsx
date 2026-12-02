// src/components/organisms/SyncConflictModal.tsx — Decisão explícita quando há dados locais ao entrar em uma conta em nuvem
import { useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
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

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

function buildSummaryParts(summary: LocalDataSummary): string[] {
  const parts: string[] = []
  if (summary.accounts > 0) parts.push(pluralize(summary.accounts, 'conta', 'contas'))
  if (summary.transactions > 0) parts.push(pluralize(summary.transactions, 'lançamento', 'lançamentos'))
  if (summary.categories > 0) parts.push(pluralize(summary.categories, 'categoria', 'categorias'))
  if (summary.budgetMonths > 0) parts.push(pluralize(summary.budgetMonths, 'orçamento mensal', 'orçamentos mensais'))
  if (summary.scheduledTransactions > 0) {
    parts.push(pluralize(summary.scheduledTransactions, 'agendamento', 'agendamentos'))
  }
  const debts = summary.debtAccounts + summary.debtItems
  if (debts > 0) parts.push(pluralize(debts, 'registro de dívida', 'registros de dívidas'))
  if (parts.length === 0) {
    parts.push(pluralize(summary.total, 'registro local', 'registros locais'))
  }
  return parts
}

export default function SyncConflictModal() {
  const { user, signOut } = useAuth()
  const confirm = useConfirm()
  const queryClient = useQueryClient()
  const syncState = useSyncExternalStore(subscribeSyncState, getSyncState, getSyncState)

  const [busyAction, setBusyAction] = useState<SyncConflictStrategy | 'cancel' | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const pending = syncState.pendingResolution
  if (!pending || !user || pending.userId !== user.id) return null

  const summaryParts = buildSummaryParts(pending.summary)
  const summaryText = summaryParts.join(', ')
  const accountLabel = user.email || 'sua conta em nuvem'
  const isDifferentAccount = Boolean(pending.prevUserId && pending.prevUserId !== user.id)
  const isBusy = busyAction !== null

  const handleChooseStrategy = async (strategy: SyncConflictStrategy) => {
    if (isBusy) return
    setErrorMsg(null)

    const confirmed =
      strategy === 'merge'
        ? await confirm({
            title: 'Confirmar mesclagem de dados',
            message: (
              <div className="space-y-2">
                <p>
                  Tem certeza que deseja <strong className="text-amber-300">mesclar</strong> os dados locais
                  deste dispositivo com a conta <strong className="text-slate-100">{accountLabel}</strong>?
                </p>
                <p className="text-xs text-slate-400">
                  Os registros locais ({summaryText}) serão enviados para a nuvem e combinados com os dados já
                  existentes na conta. Isso pode gerar itens duplicados e não pode ser desfeito automaticamente.
                </p>
              </div>
            ),
            confirmText: 'Sim, mesclar dados',
            cancelText: 'Voltar',
            variant: 'warning',
            countdownSeconds: 3,
          })
        : await confirm({
            title: 'Confirmar exclusão dos dados locais',
            message: (
              <div className="space-y-2">
                <p>
                  Tem certeza que deseja <strong className="text-rose-300">apagar permanentemente</strong> os
                  dados locais deste dispositivo e manter apenas os dados da conta{' '}
                  <strong className="text-slate-100">{accountLabel}</strong>?
                </p>
                <p className="text-xs text-slate-400">
                  Os registros locais ({summaryText}) serão removidos definitivamente e substituídos pelos dados
                  da nuvem. Esta ação não pode ser desfeita.
                </p>
              </div>
            ),
            confirmText: 'Sim, apagar locais e usar nuvem',
            cancelText: 'Voltar',
            variant: 'danger',
            countdownSeconds: 3,
          })

    if (!confirmed) return

    setBusyAction(strategy)
    try {
      const res = await resolveSyncConflict(strategy)
      if (!res.ok) {
        const latestError = getSyncState().lastError
        setErrorMsg(
          latestError ||
            'Não foi possível concluir a sincronização. Verifique sua conexão com a internet e tente novamente.'
        )
        return
      }
      await queryClient.refetchQueries({ queryKey: QUERY_KEYS.bootstrap })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro inesperado ao sincronizar os dados.')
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
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível cancelar o login. Tente novamente.')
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
          <span className="font-semibold text-slate-100 text-base">Dados locais encontrados</span>
        </div>
      }
    >
      <div className="p-5 space-y-4">
        <p className="text-sm text-slate-300 leading-relaxed">
          {isDifferentAccount ? (
            <>
              Existem dados locais de outra sessão salvos neste dispositivo. Antes de sincronizar com{' '}
              <strong className="text-slate-100">{accountLabel}</strong>, escolha como deseja prosseguir:
            </>
          ) : (
            <>
              Existem dados salvos localmente neste dispositivo. Antes de sincronizar com{' '}
              <strong className="text-slate-100">{accountLabel}</strong>, escolha como deseja prosseguir:
            </>
          )}
        </p>

        {/* Resumo dos dados locais */}
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Dados encontrados neste dispositivo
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
                Mesclar dados locais com a nuvem
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Combina os dados deste dispositivo com os dados já existentes na conta em nuvem.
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
                Manter apenas os dados da nuvem
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Apaga permanentemente os dados locais deste dispositivo e baixa apenas os dados da nuvem.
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
                Cancelar login
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Sai da conta sem sincronizar e mantém seus dados locais intactos.
              </p>
            </div>
          </button>
        </div>

        <p className="text-[11px] text-slate-500 text-center">
          Você precisará confirmar novamente antes que qualquer alteração seja aplicada.
        </p>
      </div>
    </Modal>
  )
}
