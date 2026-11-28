import { useCallback } from 'react'
import { useConfirm, useAlert } from '@/context/ConfirmContext'
import { deleteAccount, getAccountTransactionCount } from '@/services/api/accounts'
import type { Account } from '@/types'

/**
 * Fluxo seguro de exclusão de conta:
 * - Sem transações: confirmação simples.
 * - Com transações:
 *   1) Verificação reforçada informando quantidade de transações e impacto (com tempo de segurança).
 *   2) Caso escolha apagar conta com transações, exige confirmação final digitando o nome da conta.
 */
export function useDeleteAccount() {
  const confirm = useConfirm()
  const showAlert = useAlert()

  return useCallback(
    async (account: Account, options?: { onDeleted?: () => void }): Promise<boolean> => {
      if (!account.id) return false

      let txCount = 0
      try {
        txCount = await getAccountTransactionCount(account.id)
      } catch (err: any) {
        await showAlert({
          title: 'Erro ao Verificar Conta',
          message: err?.message || 'Não foi possível verificar as transações vinculadas à conta.',
          variant: 'danger',
        })
        return false
      }

      if (txCount === 0) {
        const ok = await confirm({
          title: 'Excluir Conta?',
          message: `Deseja realmente excluir a conta "${account.name}"? Esta ação não poderá ser desfeita.`,
          confirmText: 'Excluir Conta',
          cancelText: 'Cancelar',
          variant: 'danger',
        })
        if (!ok) return false
      } else {
        const txLabel = txCount === 1 ? '1 transação vinculada' : `${txCount} transações vinculadas`

        // Etapa 1: verificação maior alertando sobre as transações vinculadas
        const proceedWithTransactions = await confirm({
          title: 'Conta com Transações Vinculadas',
          message: (
            <div className="space-y-2.5">
              <p>
                A conta <strong className="text-slate-100">"{account.name}"</strong> possui{' '}
                <strong className="text-amber-300">{txLabel}</strong>.
              </p>
              <p className="text-slate-300">
                Ao apagar esta conta, <strong className="text-rose-300">todas as transações vinculadas</strong>{' '}
                (incluindo transferências e parcelamentos) serão removidas permanentemente, podendo alterar saldos de
                outras contas e o histórico do seu orçamento.
              </p>
              <p className="text-xs text-slate-400">
                Se optar por apagar a conta com transações, uma última confirmação será exigida.
              </p>
            </div>
          ),
          confirmText: 'Apagar conta com transações',
          cancelText: 'Cancelar',
          variant: 'warning',
          countdownSeconds: 5,
        })
        if (!proceedWithTransactions) return false

        // Etapa 2: verificação final irreversível exigindo digitar o nome da conta
        const finalConfirm = await confirm({
          title: 'Confirmação Final — Exclusão Irreversível',
          message: (
            <div className="space-y-2.5">
              <p>
                Você escolheu apagar permanentemente a conta{' '}
                <strong className="text-slate-100">"{account.name}"</strong> junto com{' '}
                <strong className="text-rose-300">
                  {txCount === 1 ? '1 transação' : `todas as ${txCount} transações`}
                </strong>
                .
              </p>
              <p className="text-xs text-rose-300/90 font-medium">
                Esta operação é definitiva e os dados apagados não poderão ser recuperados.
              </p>
            </div>
          ),
          confirmText: 'Excluir Tudo Permanentemente',
          cancelText: 'Manter Conta',
          variant: 'danger',
          requireTextMatch: account.name,
          requireTextLabel: 'Para confirmar a exclusão definitiva, digite o nome exato da conta:',
          requireTextPlaceholder: account.name,
        })
        if (!finalConfirm) return false
      }

      try {
        await deleteAccount(account.id)
        options?.onDeleted?.()
        return true
      } catch (err: any) {
        await showAlert({
          title: 'Erro ao Excluir Conta',
          message: err?.message || 'Não foi possível excluir a conta.',
          variant: 'danger',
        })
        return false
      }
    },
    [confirm, showAlert]
  )
}
