// src/components/molecules/TransactionItem.tsx — Item de linha de transação
import { ChevronRight } from 'lucide-react'
import { formatCurrency, formatDate, formatTime } from '@/utils/format'
import Badge from '@/components/atoms/Badge'
import type { Transaction } from '@/types'

interface TransactionItemProps {
  tx: Transaction
  accountName: string
  transferAccountName?: string
  currentAccountId?: string
  categoryName?: string
  installmentGroup?: { totalAmount: number; installmentCount: number; installmentAmount: number }
  isSplit?: boolean
  timeOnly?: boolean
  onEdit?: () => void
}

export default function TransactionItem({
  tx,
  accountName,
  transferAccountName,
  currentAccountId,
  categoryName,
  installmentGroup,
  isSplit,
  timeOnly = false,
  onEdit,
}: TransactionItemProps) {
  const isTransfer = tx.type === 'transfer'
  const isOutgoingTransfer = isTransfer && currentAccountId ? tx.accountId === currentAccountId : false
  const isIncomingTransfer = isTransfer && currentAccountId ? tx.transferAccountId === currentAccountId : false

  let amtColor = 'text-rose-400'
  let prefix = '-'

  if (tx.type === 'income' || isIncomingTransfer) {
    amtColor = 'text-emerald-400'
    prefix = '+'
  } else if (isOutgoingTransfer) {
    amtColor = 'text-rose-400'
    prefix = '-'
  } else if (isTransfer) {
    amtColor = 'text-sky-400'
    prefix = ''
  } else if (tx.type === 'expense') {
    amtColor = 'text-rose-400'
    prefix = '-'
  }

  let transferDetail = 'Transferência'
  if (isTransfer) {
    if (currentAccountId) {
      if (isOutgoingTransfer) {
        transferDetail = `Transferência ➔ ${transferAccountName || 'Destino'}`
      } else if (isIncomingTransfer) {
        transferDetail = `Transferência de ${accountName || 'Origem'}`
      }
    } else if (transferAccountName) {
      transferDetail = `Transferência · ${accountName} ➔ ${transferAccountName}`
    } else {
      transferDetail = `Transferência · ${accountName}`
    }
  }

  const isSingleInstallment = Boolean(tx.installmentGroupId && tx.installmentNumber)
  const isConsolidatedInstallment = Boolean(!isSingleInstallment && installmentGroup && installmentGroup.installmentCount > 1)
  const hasSplit = Boolean(tx.splitGroupId || isSplit)

  const totalAmount =
    installmentGroup?.totalAmount ?? (tx.installmentTotal ? tx.installmentTotal * tx.amount : undefined)

  const timeStr = tx.createdAt ? formatTime(tx.createdAt) : formatTime(tx.date)

  return (
    <div
      role={onEdit ? 'button' : undefined}
      tabIndex={onEdit ? 0 : undefined}
      onClick={onEdit}
      onKeyDown={
        onEdit
          ? e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onEdit()
              }
            }
          : undefined
      }
      className={`group flex items-center gap-3 px-3 sm:px-4 py-3 border-b border-slate-800/30 last:border-b-0 transition-colors ${
        onEdit
          ? 'cursor-pointer hover:bg-slate-800/40 active:bg-slate-800/60 focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-indigo-500/60'
          : ''
      }`}
    >
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm text-slate-200 truncate font-medium leading-tight">{tx.payee}</p>
          {isSingleInstallment && (
            <Badge variant="violet">
              {tx.installmentNumber}/{tx.installmentTotal}x
            </Badge>
          )}
          {isConsolidatedInstallment && installmentGroup && (
            <Badge variant="violet">
              {installmentGroup.installmentCount}x
              {installmentGroup.installmentAmount ? ` de ${formatCurrency(installmentGroup.installmentAmount)}` : ''}
            </Badge>
          )}
        </div>
        {timeOnly ? (
          timeStr && (
            <span className="text-[10px] text-slate-500 tabular-nums leading-tight">{timeStr}</span>
          )
        ) : (
          <span className="text-[10px] text-slate-500 leading-tight">
            {formatDate(tx.date)}
            {timeStr ? ` às ${timeStr}` : ''}
          </span>
        )}
        <div className="flex items-center gap-1.5 flex-wrap leading-tight">
          {isTransfer ? (
            <>
              <span className="text-[10px] text-sky-400/90 font-medium truncate">
                {transferDetail}
              </span>
              {categoryName && (
                <>
                  <span className="text-[10px] text-slate-600">·</span>
                  <span className="text-[10px] text-slate-400 truncate font-medium">
                    {categoryName}
                  </span>
                </>
              )}
            </>
          ) : (
            <>
              <span className="text-[10px] text-slate-500 truncate">
                {categoryName ? (
                  categoryName
                ) : hasSplit ? (
                  <span className="text-indigo-400 font-medium">Transação dividida em categorias</span>
                ) : (
                  <span className="italic">Sem categoria</span>
                )}
              </span>
              {!currentAccountId && (
                <span className="text-[10px] text-slate-600">· {accountName}</span>
              )}
            </>
          )}
          {isSingleInstallment && totalAmount && (
            <>
              <span className="text-[10px] text-slate-600">·</span>
              <span className="text-[10px] text-violet-400 font-medium">
                Total da compra: {formatCurrency(totalAmount)}
              </span>
            </>
          )}
        </div>
        {tx.notes && tx.notes !== tx.payee && <p className="text-[10px] text-slate-600 truncate leading-tight">{tx.notes}</p>}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <div className="text-right">
          <span className={`text-sm font-semibold tabular-nums ${amtColor}`}>
            {prefix}
            {formatCurrency(tx.amount)}
          </span>
          {isSingleInstallment && totalAmount && (
            <p className="text-[10px] text-slate-400 font-medium tabular-nums">Total {formatCurrency(totalAmount)}</p>
          )}
        </div>

        {onEdit && (
          <ChevronRight
            className="w-4 h-4 text-slate-600 group-hover:text-slate-300 group-hover:translate-x-0.5 transition-all flex-shrink-0"
            aria-hidden="true"
          />
        )}
      </div>
    </div>
  )
}
