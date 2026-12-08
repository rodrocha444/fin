// src/components/organisms/PendingIssuesCard.tsx — Card/Banner de Inconsistências e Pendências
import { useState, type CSSProperties } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react'
import { usePendingIssues } from '@/hooks/usePendingIssues'
import { useFinancialData } from '@/context/FinancialDataContext'
import PendingIssueRow from '@/components/molecules/PendingIssueRow'
import type { PendingIssue } from '@/types'
import type { AccountingRegime } from '@/utils/accountingRegime'

interface PendingIssuesCardProps {
  month?: string
  regime?: AccountingRegime
  className?: string
}

export default function PendingIssuesCard({
  month,
  regime = 'cash',
  className = 'px-2.5 sm:px-6 pt-3 pb-1',
}: PendingIssuesCardProps = {}) {
  const { t } = useTranslation()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const issues = usePendingIssues(month, regime) ?? []
  const { transactions: allTransactions } = useFinancialData()
  const [isExpanded, setIsExpanded] = useState(false)
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null)

  if (issues.length === 0) return null

  const totalCount = issues.reduce((acc, curr) => acc + curr.count, 0)
  const activeIssue = selectedIssueId
    ? issues.find(i => i.id === selectedIssueId) ?? issues[0]
    : issues[0]

  const hasError = issues.some(i => i.severity === 'error')
  const cardAccent = hasError ? '#f43f5e' : '#f59e0b'

  const handleItemClick = (issue: PendingIssue, itemId: string) => {
    if (issue.ruleId === 'uncategorized_transactions') {
      const tx = allTransactions?.find(t => t.id === itemId)
      if (tx?.accountId) {
        navigate(`/accounts/${tx.accountId}`, {
          state: { editTransactionId: tx.id },
        })
      }
    } else if (issue.ruleId === 'overspent_categories') {
      if (pathname === '/budget') {
        navigate({ pathname, search }, { replace: true })
      } else {
        navigate(month ? `/budget?month=${encodeURIComponent(month)}` : '/budget')
      }
    }
  }

  return (
    <div className={className}>
      <div
        className={`pending-issues-card rounded-xl border overflow-hidden transition-colors shadow-sm ${
          hasError ? 'border-rose-500/35' : 'border-amber-500/35'
        }`}
        style={{ '--issue-accent': cardAccent } as CSSProperties}
      >
        {/* Header colapsável */}
        <button
          type="button"
          onClick={() => setIsExpanded(e => !e)}
          aria-expanded={isExpanded}
          className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left select-none transition-colors hover:bg-slate-800/40 active:bg-slate-800/60 cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${
                hasError
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`text-xs sm:text-sm font-semibold truncate ${
                    hasError ? 'text-rose-200' : 'text-amber-200'
                  }`}
                >
                  {t('budget.issues.bannerTitle', { count: totalCount })}
                </span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border flex-shrink-0 ${
                    hasError
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {t('budget.issues.attentionBadge')}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5 hidden sm:block">
                {issues.map(i => i.title).join(' • ')}
              </p>
            </div>
          </div>

          <span
            className={`p-1 rounded-lg flex-shrink-0 transition-colors ${
              hasError ? 'text-rose-400' : 'text-amber-400'
            }`}
            aria-hidden="true"
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {/* Painel expandido */}
        {isExpanded && (
          <div className="border-t border-slate-800 p-3.5 space-y-3 bg-[#0e0e11]">
            {/* Tabs por tipo de pendência */}
            {issues.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {issues.map(issue => {
                  const isActive = activeIssue.id === issue.id
                  const isErrorTab = issue.severity === 'error'
                  const activeClasses = isErrorTab
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-200'

                  return (
                    <button
                      key={issue.id}
                      type="button"
                      onClick={() => setSelectedIssueId(issue.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                        isActive
                          ? activeClasses
                          : 'bg-[#141417] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {issue.title}
                    </button>
                  )
                })}
              </div>
            )}

            {/* Conteúdo da pendência selecionada */}
            <div className="space-y-2.5">
              <p className="text-xs text-slate-400">{activeIssue.description}</p>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {activeIssue.items?.map(item => (
                  <PendingIssueRow
                    key={item.id}
                    issue={activeIssue}
                    item={item}
                    onItemClick={handleItemClick}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
