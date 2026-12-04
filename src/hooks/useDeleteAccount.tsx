import { useCallback } from 'react'
import { useTranslation, Trans } from 'react-i18next'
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
  const { t } = useTranslation()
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
          title: t('accounts.deleteFlow.checkErrorTitle'),
          message: err?.message || t('accounts.deleteFlow.checkErrorFallback'),
          variant: 'danger',
        })
        return false
      }

      if (txCount === 0) {
        const ok = await confirm({
          title: t('accounts.deleteFlow.simpleTitle'),
          message: t('accounts.deleteFlow.simpleMessage', { name: account.name }),
          confirmText: t('accounts.deleteFlow.simpleConfirm'),
          cancelText: t('common.actions.cancel'),
          variant: 'danger',
        })
        if (!ok) return false
      } else {
        const txLabel = t('accounts.deleteFlow.linkedCount', { count: txCount })

        // Etapa 1: verificação maior alertando sobre as transações vinculadas
        const proceedWithTransactions = await confirm({
          title: t('accounts.deleteFlow.linkedTitle'),
          message: (
            <div className="space-y-2.5">
              <p>
                <Trans
                  i18nKey="accounts.deleteFlow.linkedP1"
                  values={{ name: account.name, txLabel }}
                  components={{
                    1: <strong className="text-slate-100" />,
                    3: <strong className="text-amber-300" />,
                  }}
                />
              </p>
              <p className="text-slate-300">
                <Trans
                  i18nKey="accounts.deleteFlow.linkedP2"
                  components={{ 1: <strong className="text-rose-300" /> }}
                />
              </p>
              <p className="text-xs text-slate-400">
                {t('accounts.deleteFlow.linkedP3')}
              </p>
            </div>
          ),
          confirmText: t('accounts.deleteFlow.linkedConfirm'),
          cancelText: t('common.actions.cancel'),
          variant: 'warning',
          countdownSeconds: 5,
        })
        if (!proceedWithTransactions) return false

        const txCountLabel = t('accounts.deleteFlow.finalTxCount', { count: txCount })

        // Etapa 2: verificação final irreversível exigindo digitar o nome da conta
        const finalConfirm = await confirm({
          title: t('accounts.deleteFlow.finalTitle'),
          message: (
            <div className="space-y-2.5">
              <p>
                <Trans
                  i18nKey="accounts.deleteFlow.finalP1"
                  values={{ name: account.name, txCountLabel }}
                  components={{
                    1: <strong className="text-slate-100" />,
                    3: <strong className="text-rose-300" />,
                  }}
                />
              </p>
              <p className="text-xs text-rose-300/90 font-medium">
                {t('accounts.deleteFlow.finalP2')}
              </p>
            </div>
          ),
          confirmText: t('accounts.deleteFlow.finalConfirm'),
          cancelText: t('accounts.deleteFlow.keepAccount'),
          variant: 'danger',
          requireTextMatch: account.name,
          requireTextLabel: t('accounts.deleteFlow.typeNameLabel'),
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
          title: t('accounts.deleteFlow.deleteErrorTitle'),
          message: err?.message || t('accounts.deleteFlow.deleteErrorFallback'),
          variant: 'danger',
        })
        return false
      }
    },
    [confirm, showAlert, t]
  )
}
