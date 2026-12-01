// src/components/organisms/ReportSettingsModal.tsx — Modal unificado de configurações dos relatórios (Regime Contábil e Filtro de Categorias)
import { useState, useMemo, useEffect } from 'react'
import {
  Settings,
  CalendarDays,
  Receipt,
  Check,
  Eye,
  EyeOff,
  Search,
  RotateCcw,
  Filter,
  AlertCircle,
} from 'lucide-react'
import Modal from '@/components/atoms/Modal'
import { useFinancialData } from '@/context/FinancialDataContext'
import { isInitialSetupCategory } from '@/utils/format'
import type { AccountingRegime } from '@/utils/accountingRegime'

export type ReportSettingsTab = 'regime' | 'categories'

interface ReportSettingsModalProps {
  isOpen: boolean
  initialTab?: ReportSettingsTab
  regime: AccountingRegime
  onRegimeChange: (regime: AccountingRegime) => void
  hiddenCategoryIds: Set<string>
  onToggleCategory: (categoryId: string) => void
  onHideMultiple: (categoryIds: string[]) => void
  onShowMultiple: (categoryIds: string[]) => void
  onResetAll: () => void
  onClose: () => void
}

export default function ReportSettingsModal({
  isOpen,
  initialTab = 'regime',
  regime,
  onRegimeChange,
  hiddenCategoryIds,
  onToggleCategory,
  onHideMultiple,
  onShowMultiple,
  onResetAll,
  onClose,
}: ReportSettingsModalProps) {
  const { categories = [], categoryGroups = [] } = useFinancialData()
  const [section, setSection] = useState<ReportSettingsTab>(initialTab)
  const [search, setSearch] = useState('')
  const [categoryTab, setCategoryTab] = useState<'all' | 'expense' | 'income'>('all')

  useEffect(() => {
    if (isOpen) {
      setSection(initialTab)
    }
  }, [isOpen, initialTab])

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
      name: 'Sem Categoria (Despesas)',
      groupName: 'Diversos',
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
      name: 'Sem Categoria (Receitas)',
      groupName: 'Diversos',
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
        groupName: grp?.name || 'Geral',
        type: isIncome ? 'income' : 'expense',
        isHiddenInReports: hiddenCategoryIds.has(cat.id),
      })
    }

    return list
  }, [categories, categoryGroups, expenseGroups, incomeGroups, hiddenCategoryIds])

  const filteredList = useMemo(() => {
    return structuredList.filter(item => {
      if (categoryTab === 'expense' && item.type !== 'expense') return false
      if (categoryTab === 'income' && item.type !== 'income') return false

      if (!search.trim()) return true
      const q = search.toLowerCase()
      return item.name.toLowerCase().includes(q) || item.groupName.toLowerCase().includes(q)
    })
  }, [structuredList, categoryTab, search])

  const hiddenCount = useMemo(() => {
    return structuredList.filter(item => item.isHiddenInReports).length
  }, [structuredList])

  if (!isOpen) return null

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={
        <div className="flex items-center gap-2">
          <Settings className="w-5 h-5 text-indigo-400" />
          <span className="font-bold text-slate-100 text-base sm:text-lg">
            Configurações dos Relatórios
          </span>
        </div>
      }
      description="Defina o regime de apuração e escolha quais categorias entram nos gráficos e totais."
    >
      <div className="flex flex-col h-full space-y-4 p-4 sm:p-5">
        {/* Abas Principais */}
        <div className="grid grid-cols-2 bg-slate-950/80 p-1 rounded-xl border border-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setSection('regime')}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
              section === 'regime'
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            {regime === 'accrual' ? (
              <CalendarDays className="w-3.5 h-3.5 flex-shrink-0" />
            ) : (
              <Receipt className="w-3.5 h-3.5 flex-shrink-0" />
            )}
            <span>Regime Contábil</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                section === 'regime'
                  ? 'bg-white/15 text-white'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {regime === 'accrual' ? 'Competência' : 'Caixa'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('categories')}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
              section === 'categories'
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Filter className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Categorias</span>
            {hiddenCount > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-extrabold leading-none ${
                  section === 'categories'
                    ? 'bg-rose-500 text-white'
                    : 'bg-rose-950/80 text-rose-300 border border-rose-800/60'
                }`}
              >
                {hiddenCount} {hiddenCount === 1 ? 'oculta' : 'ocultas'}
              </span>
            )}
          </button>
        </div>

        {/* ── Aba 1: Regime Contábil ─────────────────────────────────────────── */}
        {section === 'regime' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Competência */}
              <button
                type="button"
                onClick={() => onRegimeChange('accrual')}
                className={`text-left p-4 rounded-xl border transition-all space-y-2.5 ${
                  regime === 'accrual'
                    ? 'bg-indigo-950/35 border-indigo-500/70 ring-1 ring-indigo-500/30'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`p-2 rounded-lg border ${
                        regime === 'accrual'
                          ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-100">Competência</p>
                      <p className="text-[11px] text-slate-400">Data da compra</p>
                    </div>
                  </div>
                  {regime === 'accrual' && (
                    <span className="p-1 rounded-full bg-indigo-500 text-white">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  Lança o <strong className="text-slate-100">valor integral</strong> de compras
                  parceladas no mês em que a compra foi feita.
                </p>

                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800/80 text-[11px] text-slate-400 space-y-1">
                  <p>
                    <strong className="text-slate-300">Exemplo:</strong> R$ 1.200 em 4x em janeiro
                    entra como R$ 1.200 em janeiro.
                  </p>
                  <p>
                    <strong className="text-indigo-300">Melhor para:</strong> avaliar consumo real e
                    taxa de poupança do mês.
                  </p>
                </div>
              </button>

              {/* Caixa */}
              <button
                type="button"
                onClick={() => onRegimeChange('cash')}
                className={`text-left p-4 rounded-xl border transition-all space-y-2.5 ${
                  regime === 'cash'
                    ? 'bg-indigo-950/35 border-indigo-500/70 ring-1 ring-indigo-500/30'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`p-2 rounded-lg border ${
                        regime === 'cash'
                          ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Receipt className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-100">Caixa</p>
                      <p className="text-[11px] text-slate-400">Vencimento da fatura</p>
                    </div>
                  </div>
                  {regime === 'cash' && (
                    <span className="p-1 rounded-full bg-indigo-500 text-white">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  Lança <strong className="text-slate-100">cada parcela</strong> no mês de
                  vencimento da respectiva fatura.
                </p>

                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800/80 text-[11px] text-slate-400 space-y-1">
                  <p>
                    <strong className="text-slate-300">Exemplo:</strong> R$ 1.200 em 4x entra como
                    R$ 300/mês durante 4 meses.
                  </p>
                  <p>
                    <strong className="text-indigo-300">Melhor para:</strong> acompanhar fluxo de
                    caixa real e bater com o Orçamento.
                  </p>
                </div>
              </button>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
              <AlertCircle className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
              <p>
                A diferença entre os regimes afeta apenas <strong className="text-slate-200">compras parceladas</strong>.
                Despesas à vista e receitas são contabilizadas de forma idêntica nos dois modos.
              </p>
            </div>
          </div>
        )}

        {/* ── Aba 2: Filtro de Categorias ────────────────────────────────────── */}
        {section === 'categories' && (
          <div className="flex flex-col space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
              <AlertCircle className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
              <p>
                Categorias marcadas como <strong className="text-rose-300">Ocultas</strong> não serão
                somadas nos totais de receitas/despesas, nos gráficos de barras temporais ou nas pizzas.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center bg-slate-950/80 p-0.5 rounded-xl border border-slate-800 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setCategoryTab('all')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      categoryTab === 'all'
                        ? 'bg-slate-800 text-slate-100 shadow-sm'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    Todas ({structuredList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryTab('expense')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      categoryTab === 'expense'
                        ? 'bg-rose-950/80 text-rose-300 border border-rose-900/50 shadow-sm'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    Despesas
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryTab('income')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      categoryTab === 'income'
                        ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-900/50 shadow-sm'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    Receitas
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onShowMultiple(filteredList.map(i => i.id))}
                    className="btn-secondary py-1.5 px-2.5 text-[11px] font-semibold flex items-center gap-1"
                    title="Exibir todas as categorias filtradas"
                  >
                    <Eye className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Exibir Todas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onHideMultiple(filteredList.map(i => i.id))}
                    className="btn-secondary py-1.5 px-2.5 text-[11px] font-semibold flex items-center gap-1"
                    title="Ocultar todas as categorias filtradas"
                  >
                    <EyeOff className="w-3.5 h-3.5 text-rose-400" />
                    <span>Ocultar Todas</span>
                  </button>

                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      onClick={onResetAll}
                      className="btn-secondary py-1.5 px-2.5 text-[11px] font-semibold text-slate-400 hover:text-slate-200 flex items-center gap-1"
                      title="Restaurar visibilidade padrão de todas as categorias"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar categoria ou grupo..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full bg-slate-950/50 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto max-h-80 sm:max-h-96 divide-y divide-slate-800/40 pr-1 space-y-1">
              {filteredList.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs">
                  <p>Nenhuma categoria encontrada para o filtro atual.</p>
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
                          {isHidden ? 'Oculta' : 'Visível'}
                        </span>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
