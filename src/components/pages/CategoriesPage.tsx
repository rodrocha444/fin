// src/components/pages/CategoriesPage.tsx — Página dedicada ao gerenciamento de grupos e categorias
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation, Trans } from 'react-i18next'
import {
  ArrowLeft,
  Plus,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  FolderInput,
  Loader2,
} from 'lucide-react'
import { useFinancialData } from '@/context/FinancialDataContext'
import {
  createGroup,
  updateGroup,
  deleteGroup,
  toggleGroupVisibility,
  createCategory,
  updateCategory,
  moveCategoryToGroup,
  deleteCategory,
  toggleCategoryVisibility,
} from '@/services/api/categories'
import { useConfirm, useAlert } from '@/context/ConfirmContext'
import Modal from '@/components/atoms/Modal'
import Select from '@/components/atoms/Select'
import type { Category } from '@/types'

export default function CategoriesPage() {
  const { t } = useTranslation()
  const { search } = useLocation()
  const { categoryGroups: groups, categories, transactions } = useFinancialData()
  const confirm = useConfirm()
  const showAlert = useAlert()

  const [groupTypeTab, setGroupTypeTab] = useState<'expense' | 'income'>('expense')
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [editCatName, setEditCatName] = useState('')
  const [editCatGroupId, setEditCatGroupId] = useState('')
  const [isSavingCategory, setIsSavingCategory] = useState(false)
  const [movingCategory, setMovingCategory] = useState<Category | null>(null)
  const [movingTargetGroupId, setMovingTargetGroupId] = useState<string | null>(null)
  const isMovingCategory = movingTargetGroupId !== null
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null)
  const [deleteTxAction, setDeleteTxAction] = useState<'transfer' | 'uncategorize'>('transfer')
  const [transferTargetCategoryId, setTransferTargetCategoryId] = useState('')
  const [isDeletingCategory, setIsDeletingCategory] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [newCatName, setNewCatName] = useState('')
  const [newCatGroupId, setNewCatGroupId] = useState<string | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())

  const toggleGroup = (id: string) =>
    setExpandedGroups(s => {
      const next = new Set(s)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })

  const handleAddGroup = async () => {
    if (!newGroupName.trim()) return
    try {
      const count = groups?.length ?? 0
      await createGroup({
        name: newGroupName.trim(),
        type: groupTypeTab,
        sortOrder: count,
        isHidden: false,
        isSystem: false,
      })
      setNewGroupName('')
    } catch (e: any) {
      await showAlert({
        title: t('budget.categoriesPage.errCreateGroupTitle'),
        message: e.message || t('budget.categoriesPage.errCreateGroupFallback'),
        variant: 'danger',
      })
    }
  }

  const handleAddCategory = async (groupId: string) => {
    if (!newCatName.trim()) return
    try {
      const count = categories?.filter(c => c.groupId === groupId).length ?? 0
      await createCategory({ groupId, name: newCatName.trim(), sortOrder: count, isHidden: false })
      setNewCatName('')
      setNewCatGroupId(null)
    } catch (e: any) {
      await showAlert({
        title: t('budget.categoriesPage.errCreateCatTitle'),
        message: e.message || t('budget.categoriesPage.errCreateCatFallback'),
        variant: 'danger',
      })
    }
  }

  const handleDeleteGroup = async (id: string) => {
    try {
      const ok = await confirm({
        title: t('budget.categoriesPage.confirmDeleteGroupTitle'),
        message: t('budget.categoriesPage.confirmDeleteGroupMsg'),
        confirmText: t('budget.categoriesPage.confirmDeleteGroupBtn'),
        variant: 'danger',
      })
      if (!ok) return
      await deleteGroup(id)
    } catch (e: any) {
      await showAlert({
        title: t('budget.categoriesPage.errDeleteGroupTitle'),
        message: e.message || t('budget.categoriesPage.errDeleteGroupFallback'),
        variant: 'danger',
      })
    }
  }

  const getTransferTargetGroups = (cat: Category) => {
    const sourceGroup = groups?.find(g => g.id === cat.groupId)
    const isIncome = sourceGroup?.type === 'income'
    const sameTypeGroups = (groups ?? []).filter(g =>
      isIncome ? g.type === 'income' : g.type !== 'income'
    )
    return sameTypeGroups
      .map(group => ({
        group,
        categories: (categories ?? []).filter(c => c.groupId === group.id && c.id !== cat.id),
      }))
      .filter(entry => entry.categories.length > 0)
  }

  const handleDeleteCategory = async (cat: Category) => {
    if (!cat.id) return
    const linkedTxCount = transactions.filter(t => t.categoryId === cat.id).length

    if (linkedTxCount === 0) {
      try {
        const ok = await confirm({
          title: t('budget.categoriesPage.confirmDeleteCatTitle'),
          message: t('budget.categoriesPage.confirmDeleteCatMsg', { name: cat.name }),
          confirmText: t('budget.categoriesPage.deleteCategoryConfirmBtn'),
          variant: 'danger',
        })
        if (!ok) return
        await deleteCategory(cat.id)
      } catch (e: any) {
        await showAlert({
          title: t('budget.categoriesPage.errDeleteCatTitle'),
          message: e.message || t('budget.categoriesPage.errDeleteCatFallback'),
          variant: 'danger',
        })
      }
      return
    }

    const targetGroups = getTransferTargetGroups(cat)
    setDeleteTxAction(targetGroups.length > 0 ? 'transfer' : 'uncategorize')
    setTransferTargetCategoryId('')
    setDeletingCategory(cat)
  }

  const handleConfirmDeleteCategory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!deletingCategory?.id) return
    if (deleteTxAction === 'transfer' && !transferTargetCategoryId) return

    try {
      setIsDeletingCategory(true)
      await deleteCategory(
        deletingCategory.id,
        deleteTxAction === 'transfer' ? transferTargetCategoryId : null
      )
      setDeletingCategory(null)
      setTransferTargetCategoryId('')
    } catch (err: any) {
      await showAlert({
        title: t('budget.categoriesPage.errDeleteCatTitle'),
        message: err.message || t('budget.categoriesPage.errDeleteCatFallback'),
        variant: 'danger',
      })
    } finally {
      setIsDeletingCategory(false)
    }
  }

  const openEditCategoryModal = (cat: Category) => {
    setEditingCategory(cat)
    setEditCatName(cat.name)
    setEditCatGroupId(cat.groupId)
  }

  const handleSaveEditCategory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingCategory?.id) return
    const trimmedName = editCatName.trim()
    if (!trimmedName) return

    const sourceGroup = groups?.find(g => g.id === editingCategory.groupId)
    const isExpenseCat = sourceGroup?.type !== 'income'
    const nameChanged = trimmedName !== editingCategory.name
    const groupChanged = isExpenseCat && editCatGroupId && editCatGroupId !== editingCategory.groupId

    if (!nameChanged && !groupChanged) {
      setEditingCategory(null)
      return
    }

    try {
      setIsSavingCategory(true)
      if (nameChanged) {
        await updateCategory(editingCategory.id, { name: trimmedName })
      }
      if (groupChanged) {
        await moveCategoryToGroup(editingCategory.id, editCatGroupId)
        setExpandedGroups(s => new Set([...s, editCatGroupId]))
      }
      setEditingCategory(null)
    } catch (err: any) {
      await showAlert({
        title: t('budget.categoriesPage.errUpdateCatTitle'),
        message: err.message || t('budget.categoriesPage.errUpdateCatFallback'),
        variant: 'danger',
      })
    } finally {
      setIsSavingCategory(false)
    }
  }

  const handleMoveCategory = async (targetGroupId: string) => {
    if (!movingCategory?.id || targetGroupId === movingCategory.groupId || isMovingCategory) return
    try {
      setMovingTargetGroupId(targetGroupId)
      await moveCategoryToGroup(movingCategory.id, targetGroupId)
      setExpandedGroups(s => new Set([...s, targetGroupId]))
      setMovingCategory(null)
    } catch (err: any) {
      await showAlert({
        title: t('budget.categoriesPage.errMoveCatTitle'),
        message: err.message || t('budget.categoriesPage.errMoveCatFallback'),
        variant: 'danger',
      })
    } finally {
      setMovingTargetGroupId(null)
    }
  }

  const expenseGroups = groups?.filter(g => g.type !== 'income') ?? []
  const filteredGroups = groups?.filter(g =>
    groupTypeTab === 'income' ? g.type === 'income' : g.type !== 'income'
  )
  const deletingCategoryTxCount = deletingCategory?.id
    ? transactions.filter(t => t.categoryId === deletingCategory.id).length
    : 0
  const deletingCategoryTargetGroups = deletingCategory
    ? getTransferTargetGroups(deletingCategory)
    : []

  return (
    <div className="fade-in">
      {/* Header */}
      <div className="px-3 sm:px-6 py-3 border-b border-slate-800 bg-slate-900 sticky top-0 z-10 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Link
            to={{ pathname: '/budget', search }}
            className="btn-ghost inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-slate-100 py-1.5 px-2.5 -ml-2.5 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('budget.categoriesPage.backToBudget')}</span>
          </Link>
        </div>
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">{t('budget.categoriesPage.title')}</h1>
          <p className="text-xs text-slate-500">
            {t('budget.categoriesPage.subtitle')}
          </p>
        </div>
      </div>

      <div className="p-3 sm:p-6 space-y-4 max-w-2xl">
        {/* Seletor de Tipo (Despesas vs Receitas) */}
        <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setGroupTypeTab('expense')}
            className={`flex-1 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all ${
              groupTypeTab === 'expense'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t('budget.categoriesPage.tabExpenses')}
          </button>
          <button
            type="button"
            onClick={() => setGroupTypeTab('income')}
            className={`flex-1 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all ${
              groupTypeTab === 'income'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t('budget.categoriesPage.tabIncome')}
          </button>
        </div>

        {/* Adicionar grupo */}
        <div className="card settings-card space-y-3">
          <h2 className="text-sm font-semibold text-slate-300">
            {groupTypeTab === 'income' ? t('budget.categoriesPage.newGroupIncome') : t('budget.categoriesPage.newGroupExpense')}
          </h2>
          <div className="flex gap-2">
            <input
              className="input-base flex-1"
              placeholder={groupTypeTab === 'income' ? t('budget.categoriesPage.newGroupIncomePlaceholder') : t('budget.categoriesPage.newGroupExpensePlaceholder')}
              value={newGroupName}
              onChange={e => setNewGroupName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddGroup()}
            />
            <button
              type="button"
              onClick={handleAddGroup}
              className="btn-primary flex items-center gap-1.5 flex-shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">{t('common.actions.create')}</span>
            </button>
          </div>
        </div>

        {/* Grupos */}
        <div className="space-y-2">
          {filteredGroups?.map(group => {
            const cats = categories?.filter(c => c.groupId === group.id) ?? []
            const isExpanded = expandedGroups.has(group.id!)

            return (
              <div key={group.id} className="card settings-card space-y-0 !p-0 overflow-hidden">
                {/* Cabeçalho do grupo */}
                <div className="flex items-center gap-2 p-3 sm:p-4">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id!)}
                    className="flex-shrink-0 p-1 rounded text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {isExpanded
                      ? <ChevronDown className="w-4 h-4" />
                      : <ChevronRight className="w-4 h-4" />}
                  </button>

                  {editingGroupId === group.id ? (
                    <input
                      autoFocus
                      className="input-base flex-1 h-8 text-sm py-1"
                      defaultValue={group.name}
                      onBlur={async e => {
                        const val = e.target.value.trim()
                        if (val && group.id && val !== group.name) {
                          try {
                            await updateGroup(group.id, { name: val })
                          } catch (err: any) {
                            await showAlert({
                              title: t('budget.categoriesPage.errRenameGroupTitle'),
                              message: err.message || t('budget.categoriesPage.errRenameGroupFallback'),
                              variant: 'danger',
                            })
                          }
                        }
                        setEditingGroupId(null)
                      }}
                      onKeyDown={async e => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                        if (e.key === 'Escape') setEditingGroupId(null)
                      }}
                    />
                  ) : (
                    <span className="flex-1 text-sm font-semibold text-slate-200 truncate">
                      {group.name}
                      {group.isSystem && (
                        <span className="ml-2 badge bg-slate-700 text-slate-500 text-[10px]">{t('budget.categoriesPage.systemBadge')}</span>
                      )}
                    </span>
                  )}

                  <span className="text-xs text-slate-600 flex-shrink-0">{cats.length}</span>

                  {/* Ações — sempre visíveis no mobile */}
                  <div className="flex gap-0.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleGroupVisibility(group.id!)}
                      className="p-2 rounded-lg text-slate-600 hover:text-slate-300 active:bg-slate-700 transition-colors"
                      title={group.isHidden ? t('budget.categoriesPage.showGroup') : t('budget.categoriesPage.hideGroup')}
                      aria-label={group.isHidden ? t('budget.categoriesPage.showGroup') : t('budget.categoriesPage.hideGroup')}
                    >
                      {group.isHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    {!group.isSystem && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingGroupId(group.id!)}
                          className="p-2 rounded-lg text-slate-600 hover:text-slate-300 active:bg-slate-700 transition-colors"
                          title={t('budget.categoriesPage.renameGroup')}
                          aria-label={t('budget.categoriesPage.renameGroup')}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(group.id!)}
                          className="p-2 rounded-lg text-slate-600 hover:text-rose-400 active:bg-rose-900/20 transition-colors"
                          title={t('budget.categoriesPage.deleteGroup')}
                          aria-label={t('budget.categoriesPage.deleteGroup')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Categorias */}
                {isExpanded && (
                  <div className="border-t border-slate-800/50">
                    {cats.map((cat, idx) => (
                      <div
                        key={cat.id}
                        className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 ${idx < cats.length - 1 ? 'border-b border-slate-800/30' : ''}`}
                      >
                        <div className="w-1 flex-shrink-0" />

                        <span className={`flex-1 text-sm truncate ${cat.isHidden ? 'text-slate-600 line-through' : 'text-slate-300'}`}>
                          {cat.name}
                        </span>

                        <div className="flex gap-0.5 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleCategoryVisibility(cat.id!)}
                            className="p-2 rounded-lg text-slate-600 hover:text-slate-300 active:bg-slate-700 transition-colors"
                            title={cat.isHidden ? t('budget.categoriesPage.showCategory') : t('budget.categoriesPage.hideCategory')}
                            aria-label={cat.isHidden ? t('budget.categoriesPage.showCategory') : t('budget.categoriesPage.hideCategory')}
                          >
                            {cat.isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          {groupTypeTab === 'expense' && expenseGroups.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setMovingCategory(cat)}
                              className="p-2 rounded-lg text-slate-600 hover:text-indigo-400 active:bg-indigo-900/20 transition-colors"
                              title={t('budget.categoriesPage.moveCategory')}
                              aria-label={t('budget.categoriesPage.moveCategory')}
                            >
                              <FolderInput className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditCategoryModal(cat)}
                            className="p-2 rounded-lg text-slate-600 hover:text-slate-300 active:bg-slate-700 transition-colors"
                            title={t('budget.categoriesPage.editCategory')}
                            aria-label={t('budget.categoriesPage.editCategory')}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat)}
                            className="p-2 rounded-lg text-slate-600 hover:text-rose-400 active:bg-rose-900/20 transition-colors"
                            title={t('budget.categoriesPage.deleteCategory')}
                            aria-label={t('budget.categoriesPage.deleteCategory')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    {/* Adicionar categoria */}
                    <div className="px-3 sm:px-4 py-2">
                      {newCatGroupId === group.id ? (
                        <div className="flex gap-2">
                          <input
                            autoFocus
                            className="input-base flex-1 h-8 text-sm py-1"
                            placeholder={t('budget.categoriesPage.newCategoryPlaceholder')}
                            value={newCatName}
                            onChange={e => setNewCatName(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleAddCategory(group.id!)
                              if (e.key === 'Escape') { setNewCatGroupId(null); setNewCatName('') }
                            }}
                          />
                          <button type="button" onClick={() => handleAddCategory(group.id!)} className="btn-primary text-xs px-3 py-1">{t('common.actions.save')}</button>
                          <button type="button" onClick={() => { setNewCatGroupId(null); setNewCatName('') }} className="btn-ghost text-xs">✕</button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setNewCatGroupId(group.id!)
                            setNewCatName('')
                            setExpandedGroups(s => new Set([...s, group.id!]))
                          }}
                          className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-indigo-400 active:text-indigo-300 transition-colors py-1 w-full"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t('budget.categoriesPage.addCategory')}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Modal de edição de categoria (nome e grupo de despesas) */}
      <Modal
        isOpen={!!editingCategory}
        onClose={() => !isSavingCategory && setEditingCategory(null)}
        title={t('budget.categoriesPage.editModalTitle')}
        description={editingCategory?.name}
        size="sm"
      >
        <form onSubmit={handleSaveEditCategory} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="edit-category-name" className="block text-xs font-medium text-slate-400">
              {t('budget.categoriesPage.categoryNameLabel')}
            </label>
            <input
              id="edit-category-name"
              data-autofocus
              className="input-base w-full"
              value={editCatName}
              onChange={e => setEditCatName(e.target.value)}
              placeholder={t('budget.categoriesPage.newCategoryPlaceholder')}
              disabled={isSavingCategory}
              required
            />
          </div>

          {editingCategory &&
            groups?.find(g => g.id === editingCategory.groupId)?.type !== 'income' &&
            expenseGroups.length > 1 && (
              <div className="space-y-1.5">
                <label htmlFor="edit-category-group" className="block text-xs font-medium text-slate-400">
                  {t('budget.categoriesPage.expenseGroupLabel')}
                </label>
                <Select
                  id="edit-category-group"
                  value={editCatGroupId}
                  onChange={setEditCatGroupId}
                  disabled={isSavingCategory}
                  options={expenseGroups.map(g => ({ value: g.id ?? '', label: g.name }))}
                />
              </div>
            )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingCategory(null)}
              disabled={isSavingCategory}
              className="btn-secondary text-xs px-3.5 py-2"
            >
              {t('common.actions.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSavingCategory || !editCatName.trim()}
              className="btn-primary text-xs px-4 py-2"
            >
              {isSavingCategory ? t('common.actions.saving') : t('common.actions.save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal rápido para mover categoria de despesa entre grupos de despesas */}
      <Modal
        isOpen={!!movingCategory}
        onClose={() => !isMovingCategory && setMovingCategory(null)}
        closeOnOverlayClick={!isMovingCategory}
        closeOnEsc={!isMovingCategory}
        title={t('budget.categoriesPage.moveModalTitle')}
        description={movingCategory ? t('budget.categoriesPage.moveModalDesc', { name: movingCategory.name }) : undefined}
        icon={<FolderInput className="w-5 h-5 text-indigo-400" />}
        size="sm"
      >
        <div className="p-4 space-y-1.5">
          {expenseGroups.map(g => {
            const isCurrent = g.id === movingCategory?.groupId
            const isMovingToThis = movingTargetGroupId === g.id
            return (
              <button
                key={g.id}
                type="button"
                disabled={isCurrent || isMovingCategory}
                onClick={() => g.id && handleMoveCategory(g.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left text-sm transition-colors ${
                  isMovingToThis
                    ? 'bg-indigo-950/40 border-indigo-500/60 text-indigo-200 cursor-wait'
                    : isCurrent
                      ? 'bg-slate-950/60 border-slate-800 text-slate-500 cursor-default'
                      : isMovingCategory
                        ? 'bg-slate-950 border-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
                        : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-indigo-500/60 hover:bg-indigo-950/30 active:bg-indigo-950/50'
                }`}
              >
                <span className="truncate font-medium">{g.name}</span>
                {isMovingToThis ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 flex-shrink-0">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('budget.categoriesPage.moving')}
                  </span>
                ) : isCurrent ? (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 flex-shrink-0">
                    {t('budget.categoriesPage.currentBadge')}
                  </span>
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-500 flex-shrink-0" />
                )}
              </button>
            )
          })}
        </div>
      </Modal>

      {/* Modal de exclusão de categoria com transferência de transações */}
      <Modal
        isOpen={!!deletingCategory}
        onClose={() => !isDeletingCategory && setDeletingCategory(null)}
        title={t('budget.categoriesPage.deleteModalTitle')}
        description={deletingCategory?.name}
        icon={<Trash2 className="w-5 h-5 text-rose-400" />}
        size="sm"
      >
        <form onSubmit={handleConfirmDeleteCategory} className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-start gap-2.5 text-xs text-amber-300/90">
            <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <Trans
                i18nKey="budget.categoriesPage.linkedTxNotice"
                count={deletingCategoryTxCount}
                components={{ 1: <strong className="text-amber-200" /> }}
              />
            </p>
          </div>

          <div className="space-y-2">
            {deletingCategoryTargetGroups.length > 0 && (
              <div
                className={`rounded-xl border p-3.5 transition-colors space-y-3 ${
                  deleteTxAction === 'transfer'
                    ? 'bg-indigo-950/20 border-indigo-500/60'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="delete-category-tx-action"
                    value="transfer"
                    checked={deleteTxAction === 'transfer'}
                    onChange={() => setDeleteTxAction('transfer')}
                    disabled={isDeletingCategory}
                    className="mt-0.5 accent-indigo-500"
                  />
                  <div className="space-y-0.5">
                    <span className="block text-sm font-medium text-slate-200">
                      {t('budget.categoriesPage.transferOptionTitle')}
                    </span>
                    <span className="block text-xs text-slate-400">
                      {t('budget.categoriesPage.transferOptionDesc')}
                    </span>
                  </div>
                </label>

                {deleteTxAction === 'transfer' && (
                  <div className="pl-6">
                    <Select
                      id="delete-category-target"
                      data-autofocus
                      value={transferTargetCategoryId}
                      onChange={setTransferTargetCategoryId}
                      disabled={isDeletingCategory}
                      required
                      placeholder={t('budget.categoriesPage.transferSelectPlaceholder')}
                      groups={deletingCategoryTargetGroups.map(({ group, categories: groupCats }) => ({
                        label: group.name,
                        options: groupCats.map(c => ({
                          value: c.id ?? '',
                          label: `${c.name}${c.isHidden ? t('budget.categoriesPage.hiddenSuffix') : ''}`,
                        })),
                      }))}
                    />
                  </div>
                )}
              </div>
            )}

            <label
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                deleteTxAction === 'uncategorize'
                  ? 'bg-rose-950/20 border-rose-500/50'
                  : 'bg-slate-950 border-slate-800 hover:border-slate-700'
              }`}
            >
              <input
                type="radio"
                name="delete-category-tx-action"
                value="uncategorize"
                checked={deleteTxAction === 'uncategorize'}
                onChange={() => setDeleteTxAction('uncategorize')}
                disabled={isDeletingCategory}
                className="mt-0.5 accent-rose-500"
              />
              <div className="space-y-0.5">
                <span className="block text-sm font-medium text-slate-200">
                  {t('budget.categoriesPage.uncategorizeOptionTitle')}
                </span>
                <span className="block text-xs text-slate-400">
                  {t('budget.categoriesPage.uncategorizeOptionDesc')}
                </span>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDeletingCategory(null)}
              disabled={isDeletingCategory}
              className="btn-secondary text-xs px-3.5 py-2"
            >
              {t('common.actions.cancel')}
            </button>
            <button
              type="submit"
              disabled={
                isDeletingCategory ||
                (deleteTxAction === 'transfer' && !transferTargetCategoryId)
              }
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isDeletingCategory
                ? t('budget.categoriesPage.deleting')
                : deleteTxAction === 'transfer'
                  ? t('budget.categoriesPage.transferAndDelete')
                  : t('budget.categoriesPage.deleteCategoryConfirmBtn')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
