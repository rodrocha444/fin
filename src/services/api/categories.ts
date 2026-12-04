// src/services/api/categories.ts — Operações de categorias via API (Worker/D1)
import { getClient } from './client'
import {
  rowToCategoryGroup,
  categoryGroupToRow,
  categoryGroupToUpdateRow,
  rowToCategory,
  categoryToRow,
  categoryToUpdateRow,
} from './types'
import { createId } from '@/utils/id'
import { notifyDataChanged } from './events'
import i18n from '@/i18n'
import type { CategoryGroup, Category } from '@/types'

export async function getCategoryGroups(): Promise<CategoryGroup[]> {
  const client = getClient()
  const { data, error } = await client
    .from('category_groups')
    .select('*')
    .order('sort_order', { ascending: true })

  if (error) throw new Error(`Erro ao buscar grupos: ${error.message}`)
  return (data || []).map(rowToCategoryGroup)
}

export async function getCategories(): Promise<Category[]> {
  const client = getClient()
  const { data, error } = await client
    .from('categories')
    .select('*')
    .order('sort_order', { ascending: true })

  if (error) throw new Error(`Erro ao buscar categorias: ${error.message}`)
  return (data || []).map(rowToCategory)
}

export async function getCategoryById(id: string): Promise<Category | undefined> {
  const client = getClient()
  const { data, error } = await client
    .from('categories')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(`Erro ao buscar categoria: ${error.message}`)
  return data ? rowToCategory(data) : undefined
}

export async function createGroup(
  nameOrData: string | { name: string; type?: 'expense' | 'income'; sortOrder?: number; isHidden?: boolean; isSystem?: boolean },
  typeParam: 'expense' | 'income' = 'expense'
): Promise<string> {
  const client = getClient()
  const { data: groups } = await client.from('category_groups').select('sort_order').order('sort_order', { ascending: false }).limit(1)
  const maxSort = groups && groups.length > 0 ? Number(groups[0].sort_order || 0) : 0

  const name = typeof nameOrData === 'string' ? nameOrData : nameOrData.name
  const type = typeof nameOrData === 'string' ? typeParam : (nameOrData.type ?? typeParam)
  const sortOrder = typeof nameOrData === 'object' && nameOrData.sortOrder !== undefined ? nameOrData.sortOrder : maxSort + 1
  const isHidden = typeof nameOrData === 'object' && nameOrData.isHidden !== undefined ? nameOrData.isHidden : false
  const isSystem = typeof nameOrData === 'object' && nameOrData.isSystem !== undefined ? nameOrData.isSystem : false

  const id = createId()
  const row = categoryGroupToRow({
    id,
    name,
    type,
    sortOrder,
    isHidden,
    isSystem,
  })

  const { error } = await client.from('category_groups').insert(row)
  if (error) throw new Error(`Erro ao criar grupo: ${error.message}`)
  notifyDataChanged('category_groups', 'insert', id)
  return id
}

export async function updateGroup(id: string, changes: Partial<CategoryGroup>): Promise<void> {
  const client = getClient()
  const row = categoryGroupToUpdateRow(changes)

  const { error } = await client.from('category_groups').update(row).eq('id', id)
  if (error) throw new Error(`Erro ao atualizar grupo: ${error.message}`)
  notifyDataChanged('category_groups', 'update', id)
}

export async function deleteGroup(id: string): Promise<void> {
  const client = getClient()
  // Busca categorias filhas
  const { data: cats } = await client.from('categories').select('id').eq('group_id', id)
  const catIds = (cats || []).map(c => c.id)

  if (catIds.length > 0) {
    // Desvincula transações e orçamentos
    await client.from('transactions').update({ category_id: null }).in('category_id', catIds)
    await client.from('budget_months').delete().in('category_id', catIds)
    await client.from('categories').delete().eq('group_id', id)
  }

  const { error } = await client.from('category_groups').delete().eq('id', id)
  if (error) throw new Error(`Erro ao excluir grupo: ${error.message}`)
  notifyDataChanged('category_groups', 'delete', id)
  notifyDataChanged('categories', 'delete')
}

export async function createCategory(
  groupIdOrData: string | { groupId: string; name: string; sortOrder?: number; isHidden?: boolean },
  nameParam?: string
): Promise<string> {
  const client = getClient()
  const groupId = typeof groupIdOrData === 'string' ? groupIdOrData : groupIdOrData.groupId
  const name = typeof groupIdOrData === 'string' ? (nameParam || '') : groupIdOrData.name

  const { data: cats } = await client.from('categories').select('sort_order').eq('group_id', groupId).order('sort_order', { ascending: false }).limit(1)
  const maxSort = cats && cats.length > 0 ? Number(cats[0].sort_order || 0) : 0
  const sortOrder = typeof groupIdOrData === 'object' && groupIdOrData.sortOrder !== undefined ? groupIdOrData.sortOrder : maxSort + 1
  const isHidden = typeof groupIdOrData === 'object' && groupIdOrData.isHidden !== undefined ? groupIdOrData.isHidden : false

  const id = createId()
  const row = categoryToRow({
    id,
    groupId,
    name,
    sortOrder,
    isHidden,
  })

  const { error } = await client.from('categories').insert(row)
  if (error) throw new Error(`Erro ao criar categoria: ${error.message}`)
  notifyDataChanged('categories', 'insert', id)
  return id
}

export async function updateCategory(id: string, changes: Partial<Category>): Promise<void> {
  const client = getClient()
  const row = categoryToUpdateRow(changes)

  const { error } = await client.from('categories').update(row).eq('id', id)
  if (error) throw new Error(`Erro ao atualizar categoria: ${error.message}`)
  notifyDataChanged('categories', 'update', id)
}

export async function moveCategoryToGroup(categoryId: string, targetGroupId: string): Promise<void> {
  const client = getClient()

  const { data: category, error: catError } = await client
    .from('categories')
    .select('id, group_id')
    .eq('id', categoryId)
    .maybeSingle()

  if (catError) throw new Error(`Erro ao buscar categoria: ${catError.message}`)
  if (!category) throw new Error('Categoria não encontrada.')
  if (category.group_id === targetGroupId) return

  const { data: groups, error: groupError } = await client
    .from('category_groups')
    .select('id, type')
    .in('id', [category.group_id, targetGroupId])

  if (groupError) throw new Error(`Erro ao validar grupos: ${groupError.message}`)

  const sourceGroup = groups?.find(g => g.id === category.group_id)
  const targetGroup = groups?.find(g => g.id === targetGroupId)

  if (!sourceGroup || !targetGroup) {
    throw new Error('Grupo de origem ou destino não encontrado.')
  }
  if (sourceGroup.type === 'income' || targetGroup.type === 'income') {
    throw new Error('Apenas categorias de despesa podem ser movidas entre grupos de despesas.')
  }

  const { data: targetCats } = await client
    .from('categories')
    .select('sort_order')
    .eq('group_id', targetGroupId)
    .order('sort_order', { ascending: false })
    .limit(1)

  const maxSort = targetCats && targetCats.length > 0 ? Number(targetCats[0].sort_order || 0) : -1
  const row = categoryToUpdateRow({
    groupId: targetGroupId,
    sortOrder: maxSort + 1,
  })

  const { error } = await client.from('categories').update(row).eq('id', categoryId)
  if (error) throw new Error(`Erro ao mover categoria: ${error.message}`)
  notifyDataChanged('categories', 'update', categoryId)
}

export async function deleteCategory(id: string, targetCategoryId?: string | null): Promise<void> {
  const client = getClient()
  const destinationId = targetCategoryId?.trim() || null

  if (destinationId) {
    if (destinationId === id) {
      throw new Error('A categoria de destino deve ser diferente da categoria excluída.')
    }

    const { data: cats, error: catsError } = await client
      .from('categories')
      .select('id, group_id')
      .in('id', [id, destinationId])

    if (catsError) throw new Error(`Erro ao validar categorias: ${catsError.message}`)

    const sourceCat = cats?.find(c => c.id === id)
    const targetCat = cats?.find(c => c.id === destinationId)

    if (!sourceCat) throw new Error('Categoria a ser excluída não encontrada.')
    if (!targetCat) throw new Error('Categoria de destino não encontrada.')

    const { data: groups, error: groupsError } = await client
      .from('category_groups')
      .select('id, type')
      .in('id', [sourceCat.group_id, targetCat.group_id])

    if (groupsError) throw new Error(`Erro ao validar grupos das categorias: ${groupsError.message}`)

    const sourceGroup = groups?.find(g => g.id === sourceCat.group_id)
    const targetGroup = groups?.find(g => g.id === targetCat.group_id)

    if (sourceGroup && targetGroup) {
      const sourceIsIncome = sourceGroup.type === 'income'
      const targetIsIncome = targetGroup.type === 'income'
      if (sourceIsIncome !== targetIsIncome) {
        throw new Error('A categoria de destino deve ser do mesmo tipo (receita ou despesa).')
      }
    }
  }

  const { error: txError } = await client
    .from('transactions')
    .update({ category_id: destinationId })
    .eq('category_id', id)
  if (txError) throw new Error(`Erro ao atualizar transações da categoria: ${txError.message}`)

  const { error: instError } = await client
    .from('installment_groups')
    .update({ category_id: destinationId })
    .eq('category_id', id)
  if (instError) throw new Error(`Erro ao atualizar parcelamentos da categoria: ${instError.message}`)

  const { error: payeeError } = await client
    .from('payees')
    .update({ default_category_id: destinationId })
    .eq('default_category_id', id)
  if (payeeError) throw new Error(`Erro ao atualizar beneficiários da categoria: ${payeeError.message}`)

  const { error: budgetError } = await client
    .from('budget_months')
    .delete()
    .eq('category_id', id)
  if (budgetError) throw new Error(`Erro ao limpar orçamento da categoria: ${budgetError.message}`)

  const { error } = await client.from('categories').delete().eq('id', id)
  if (error) throw new Error(`Erro ao excluir categoria: ${error.message}`)

  notifyDataChanged('categories', 'delete', id)
  notifyDataChanged('transactions', 'update')
  notifyDataChanged('installment_groups', 'update')
  notifyDataChanged('payees', 'update')
  notifyDataChanged('budget_months', 'delete')
}

export async function toggleGroupVisibility(id: string): Promise<void> {
  const client = getClient()
  const { data } = await client.from('category_groups').select('is_hidden').eq('id', id).single()
  if (!data) return
  await client.from('category_groups').update({ is_hidden: !data.is_hidden }).eq('id', id)
  notifyDataChanged('category_groups', 'update', id)
}

export async function toggleCategoryVisibility(id: string): Promise<void> {
  const client = getClient()
  const { data } = await client.from('categories').select('is_hidden').eq('id', id).single()
  if (!data) return
  await client.from('categories').update({ is_hidden: !data.is_hidden }).eq('id', id)
  notifyDataChanged('categories', 'update', id)
}

export async function seedDefaultCategories(): Promise<void> {
  const client = getClient()
  const { data: existing } = await client.from('category_groups').select('id').limit(1)
  if (existing && existing.length > 0) return

  const defaultStructure = [
    {
      name: i18n.t('budget.seed.incomeGroup'),
      type: 'income' as const,
      isSystem: true,
      categories: [i18n.t('budget.seed.salary'), i18n.t('budget.seed.otherIncome')],
    },
    {
      name: i18n.t('budget.seed.essentialsGroup'),
      type: 'expense' as const,
      isSystem: false,
      categories: [
        i18n.t('budget.seed.housing'),
        i18n.t('budget.seed.groceries'),
        i18n.t('budget.seed.transport'),
        i18n.t('budget.seed.health'),
        i18n.t('budget.seed.education'),
      ],
    },
    {
      name: i18n.t('budget.seed.lifestyleGroup'),
      type: 'expense' as const,
      isSystem: false,
      categories: [
        i18n.t('budget.seed.dining'),
        i18n.t('budget.seed.leisure'),
        i18n.t('budget.seed.shopping'),
        i18n.t('budget.seed.subscriptions'),
      ],
    },
    {
      name: i18n.t('budget.seed.goalsGroup'),
      type: 'expense' as const,
      isSystem: false,
      categories: [i18n.t('budget.seed.emergencyFund'), i18n.t('budget.seed.investments')],
    },
  ]

  for (let gIdx = 0; gIdx < defaultStructure.length; gIdx++) {
    const g = defaultStructure[gIdx]
    const groupId = createId()
    await client.from('category_groups').insert(categoryGroupToRow({
      id: groupId,
      name: g.name,
      type: g.type,
      sortOrder: gIdx,
      isHidden: false,
      isSystem: g.isSystem,
    }))

    for (let cIdx = 0; cIdx < g.categories.length; cIdx++) {
      const catName = g.categories[cIdx]
      await client.from('categories').insert(categoryToRow({
        id: createId(),
        groupId,
        name: catName,
        sortOrder: cIdx,
        isHidden: false,
      }))
    }
  }
}
