import { ChevronDown } from 'lucide-react'
import { formatCurrency } from '@/utils/format'
import type { Category } from '@/types'

interface SpendingGroupCardProps {
  name: string
  total: number
  type: 'expense' | 'income'
  categories: { category: Category; amount: number }[]
  onSelectCategory: (category: Category) => void
}

export default function SpendingGroupCard({ name, total, type, categories, onSelectCategory }: SpendingGroupCardProps) {
  const headerColors = type === 'income'
    ? 'bg-emerald-950 text-emerald-100 hover:bg-emerald-900 focus-visible:outline-emerald-400'
    : 'bg-amber-950 text-amber-100 hover:bg-amber-900 focus-visible:outline-amber-400'

  return (
    <details open className="group budget-group-card overflow-hidden rounded-xl border border-slate-800">
      <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 pr-3 pl-3 text-xs transition-colors select-none focus-visible:outline-2 focus-visible:-outline-offset-2 sm:px-4 sm:text-sm [&::-webkit-details-marker]:hidden ${headerColors}`}>
        <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <span aria-hidden="true" className="h-5 w-1 shrink-0 rounded-full bg-current" />
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 -rotate-90 transition-transform duration-200 group-open:rotate-0" />
          <span className="min-w-0 break-words leading-tight font-extrabold tracking-wide uppercase">{name}</span>
        </span>
        <span className="shrink-0 font-bold tabular-nums">
          {formatCurrency(total)}
        </span>
      </summary>
      <ul className="divide-y divide-slate-800/50 border-t border-slate-800">
        {categories.map(({ category, amount }) => (
          <li key={category.id}>
            <button
              type="button"
              onClick={() => onSelectCategory(category)}
              className="flex w-full items-center justify-between gap-4 py-2.5 pr-3 pl-3 text-left text-xs text-slate-200 hover:bg-slate-800/30 hover:text-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-400 sm:px-4 sm:text-sm"
            >
              <span className="min-w-0 break-words leading-tight font-medium">{category.name}</span>
              <span className={`shrink-0 tabular-nums ${amount === 0 ? 'text-slate-500' : 'font-semibold'}`}>
                {formatCurrency(amount)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
