// src/components/molecules/PendingIssueRow.tsx — Linha individual de pendência (transação sem categoria ou categoria estourada)
import { ChevronRight } from 'lucide-react'
import { formatCurrency } from '@/utils/format'
import type { PendingIssue, PendingIssueItem } from '@/types'

interface PendingIssueRowProps {
  issue: PendingIssue
  item: PendingIssueItem
  onItemClick: (issue: PendingIssue, itemId: string) => void
}

export default function PendingIssueRow({
  issue,
  item,
  onItemClick,
}: PendingIssueRowProps) {
  const isUncategorized = issue.ruleId === 'uncategorized_transactions'
  const isOverspent = issue.ruleId === 'overspent_categories'
  const isError = issue.severity === 'error'

  const amountClass = isOverspent
    ? 'text-rose-400'
    : item.type === 'income'
      ? 'text-emerald-400'
      : 'text-slate-200'

  const hoverBorderClass = isError
    ? 'hover:border-rose-500/40'
    : 'hover:border-amber-500/40'

  const titleHoverClass = isError
    ? 'group-hover:text-rose-200'
    : 'group-hover:text-amber-200'

  return (
    <button
      type="button"
      onClick={() => onItemClick(issue, item.id)}
      className={`pending-issue-item w-full text-left flex items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-800 ${hoverBorderClass} transition-colors text-xs cursor-pointer group`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className={`font-semibold text-slate-200 ${titleHoverClass} transition-colors truncate`}>
            {item.title}
          </span>
          {item.amount !== undefined && (
            <span className={`font-semibold tabular-nums flex-shrink-0 ${amountClass}`}>
              {isOverspent ? `-${formatCurrency(item.amount)}` : formatCurrency(item.amount)}
            </span>
          )}
        </div>
        {item.subtitle && (
          <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
            {item.subtitle}
          </p>
        )}
      </div>

      {isUncategorized && (
        <ChevronRight
          className="w-4 h-4 text-slate-500 group-hover:text-amber-300 transition-colors flex-shrink-0"
          aria-hidden="true"
        />
      )}
    </button>
  )
}
