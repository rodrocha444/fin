import { ChevronDown, ChevronRight } from 'lucide-react'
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
    <details open className="group rounded-2xl border border-slate-800 bg-slate-900">
      <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-sm transition-colors group-open:rounded-b-none focus-visible:outline-2 focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden ${headerColors}`}>
        <span className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="h-5 w-1 shrink-0 rounded-full bg-current" />
          <span className="min-w-0 break-words font-extrabold">{name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 font-bold tabular-nums">
          {formatCurrency(total)}
          <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <ul className="divide-y divide-slate-800 overflow-hidden rounded-b-2xl border-t border-slate-800">
        {categories.map(({ category, amount }) => (
          <li key={category.id}>
            <button
              type="button"
              onClick={() => onSelectCategory(category)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-slate-300 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-400"
            >
              <span className="min-w-0 break-words">{category.name}</span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                <span className={amount === 0 ? 'text-slate-400' : 'font-medium text-slate-100'}>
                  {formatCurrency(amount)}
                </span>
                <ChevronRight aria-hidden="true" className="h-4 w-4 text-slate-500" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
