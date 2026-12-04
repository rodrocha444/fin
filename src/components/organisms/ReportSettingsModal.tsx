// src/components/organisms/ReportSettingsModal.tsx — Modal de filtro de categorias dos relatórios
import { useState, useMemo } from 'react'
import { useTranslation, Trans } from 'react-i18next'
import {
  Eye,
  EyeOff,
  Search,
  Filter,
  AlertCircle,
} from 'lucide-react'
import Modal from '@/components/atoms/Modal'
import { useFinancialData } from '@/context/FinancialDataContext'
import { isInitialSetupCategory } from '@/utils/format'

interface ReportSettingsModalProps {
  isOpen: boolean
  hiddenCategoryIds: Set<string>
  onToggleCategory: (categoryId: string) => void
  onHideMultiple: (categoryIds: string[]) => void
  onShowMultiple: (categoryIds: string[]) => void
  onClose: () => void
}

export default function ReportSettingsModal({
  isOpen,
  hiddenCategoryIds,
  onToggleCategory,
  onHideMultiple,
  onShowMultiple,
  onClose,
}: ReportSettingsModalProps) {
  const { t } = useTranslation()
  const { categories = [], categoryGroups = [] } = useFinancialData()
  const [search, setSearch] = useState('')
  const [categoryTab, setCategoryTab] = useState<'all' | 'expense' | 'income'>('all')

  const expenseGroups = useMemo(() => {
    return categoryGroups.filter(g => g.type !== 'income')
  }, [categoryGroups])

  const incomeGroups = useMemo(() => {
    return categoryGroups.filter(g => g.type === 'income')
  }, [categoryGroups])

  const structuredList = useMemo(() => {
    const list: Array<{
      id: string
      name: string
      groupName: string
      type: 'expense' | 'income'
      isHiddenInReports: boolean
    }> = []

    for (const group of expenseGroups) {
      if (isInitialSetupCategory(undefined, group.name)) continue
      const groupCats = categories.filter(
        c => c.groupId === group.id && !isInitialSetupCategory(c.name, group.name)
      )
      for (const cat of groupCats) {
        if (!cat.id) continue
        list.push({
          id: cat.id,
          name: cat.name,
          groupName: group.name,
          type: 'expense',
          isHiddenInReports: hiddenCategoryIds.has(cat.id),
        })
      }
    }

    list.push({
      id: 'uncategorized_expense',
      name: t('reports.page.uncategorizedExpenses'),
      groupName: t('reports.page.miscGroup'),
      type: 'expense',
      isHiddenInReports: hiddenCategoryIds.has('uncategorized_expense'),
    })

    for (const group of incomeGroups) {
      const groupCats = categories.filter(c => c.groupId === group.id)
      for (const cat of groupCats) {
        if (!cat.id) continue
        list.push({
          id: cat.id,
          name: cat.name,
          groupName: group.name,
          type: 'income',
          isHiddenInReports: hiddenCategoryIds.has(cat.id),
        })
      }
    }

    list.push({
      id: 'uncategorized_income',
      name: t('reports.page.uncategorizedIncome'),
      groupName: t('reports.page.miscGroup'),
      type: 'income',
      isHiddenInReports: hiddenCategoryIds.has('uncategorized_income'),
    })

    const groupMap = new Map(categoryGroups.map(g => [g.id!, g]))
    for (const cat of categories) {
      if (!cat.id || list.some(item => item.id === cat.id)) continue
      const grp = groupMap.get(cat.groupId)
      const isIncome = grp?.type === 'income'
      list.push({
        id: cat.id,
        name: cat.name,
        groupName: grp?.name || t('reports.page.generalGroup'),
        type: isIncome ? 'income' : 'expense',
        isHiddenInReports: hiddenCategoryIds.has(cat.id),
      })
    }

    return list
  }, [categories, categoryGroups, expenseGroups, incomeGroups, hiddenCategoryIds, t])

  const filteredList = useMemo(() => {
    return structuredList.filter(item => {
      if (categoryTab === 'expense' && item.type !== 'expense') return false
      if (categoryTab === 'income' && item.type !== 'income') return false

      if (!search.trim()) return true
      const q = search.toLowerCase()
      return item.name.toLowerCase().includes(q) || item.groupName.toLowerCase().includes(q)
    })
  }, [structuredList, categoryTab, search])

  if (!isOpen) return null

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={
        <div className="flex items-center gap-2">
          <Filter className="w-5 h-5 text-indigo-400" />
          <span className="font-bold text-slate-100 text-base sm:text-lg">
            {t('reports.settingsModal.title')}
          </span>
        </div>
      }
      description={t('reports.settingsModal.description')}
    >
      <div className="flex flex-col h-full space-y-4 p-4 sm:p-5">
        <div className="flex flex-col space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
              <AlertCircle className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
              <p>
                <Trans
                  i18nKey="reports.settingsModal.hiddenInfo"
                  components={{ 1: <strong className="text-rose-300" /> }}
                />
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-2">
                <div className="grid grid-cols-3 w-full bg-slate-950/80 p-0.5 rounded-xl border border-slate-800 text-xs font-semibold gap-0.5">
                  <button
                    type="button"
                    onClick={() => setCategoryTab('all')}
                    className={`w-full px-3 py-1.5 rounded-lg transition-colors text-center ${
                      categoryTab === 'all'
                        ? 'bg-slate-800 text-slate-100 shadow-sm'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {t('reports.settingsModal.tabAll', { count: structuredList.length })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryTab('expense')}
                    className={`w-full px-3 py-1.5 rounded-lg transition-colors text-center ${
                      categoryTab === 'expense'
                        ? 'bg-rose-950/80 text-rose-300 border border-rose-900/50 shadow-sm'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {t('reports.settingsModal.tabExpense')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryTab('income')}
                    className={`w-full px-3 py-1.5 rounded-lg transition-colors text-center ${
                      categoryTab === 'income'
                        ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-900/50 shadow-sm'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {t('reports.settingsModal.tabIncome')}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 w-full text-xs">
                  <button
                    type="button"
                    onClick={() => onShowMultiple(filteredList.map(i => i.id))}
                    className="btn-secondary w-full py-1.5 px-2.5 text-[11px] font-semibold flex items-center justify-center gap-1.5"
                    title={t('reports.settingsModal.showAllTitle')}
                  >
                    <Eye className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t('reports.settingsModal.showAllBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onHideMultiple(filteredList.map(i => i.id))}
                    className="btn-secondary w-full py-1.5 px-2.5 text-[11px] font-semibold flex items-center justify-center gap-1.5"
                    title={t('reports.settingsModal.hideAllTitle')}
                  >
                    <EyeOff className="w-3.5 h-3.5 text-rose-400" />
                    <span>{t('reports.settingsModal.hideAllBtn')}</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={t('reports.settingsModal.searchPlaceholder')}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full bg-slate-950/50 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto max-h-80 sm:max-h-96 divide-y divide-slate-800/40 pr-1 space-y-1">
              {filteredList.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs">
                  <p>{t('reports.settingsModal.emptyFilter')}</p>
                </div>
              ) : (
                filteredList.map(item => {
                  const isHidden = item.isHiddenInReports

                  return (
                    <div
                      key={item.id}
                      onClick={() => onToggleCategory(item.id)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer select-none ${
                        isHidden
                          ? 'bg-rose-950/10 hover:bg-rose-950/20 border-rose-900/30 text-slate-400'
                          : 'bg-slate-950/40 hover:bg-slate-800/40 border-slate-800/70 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          tabIndex={-1}
                          className={`p-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                            isHidden
                              ? 'bg-rose-950/80 border-rose-800/60 text-rose-400'
                              : 'bg-emerald-950/80 border-emerald-800/60 text-emerald-400'
                          }`}
                        >
                          {isHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p
                              className={`text-xs font-semibold truncate ${
                                isHidden ? 'line-through text-slate-500' : 'text-slate-100'
                              }`}
                            >
                              {item.name}
                            </p>
                            <span
                              className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-md ${
                                item.type === 'income'
                                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {item.groupName}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex-shrink-0 ml-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            isHidden
                              ? 'bg-rose-950/60 text-rose-400 border-rose-800/50'
                              : 'bg-emerald-950/60 text-emerald-400 border-emerald-800/50'
                          }`}
                        >
                          {isHidden ? t('reports.settingsModal.hiddenBadge') : t('reports.settingsModal.visibleBadge')}
                        </span>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
      </div>
    </Modal>
  )
}
