// src/services/api/backup.ts — Exportação, Importação e Reset de Banco Local-First (IndexedDB) + Sync Cloud (Pro)
import { getClient, fetchAllRows, type PublicTableName } from './client'
import { format } from 'date-fns'
import {
  accountToRow,
  categoryGroupToRow,
  categoryToRow,
  budgetMonthToRow,
  transactionToRow,
  installmentGroupToRow,
  debtAccountToRow,
  debtItemToRow,
  payeeToRow,
} from './types'
import { createId } from '@/utils/id'
import { saveOrShareJsonFile } from '@/utils/platform'
import { clearLocalDatabase, DOMAIN_TABLES } from '@/services/localDb'
import { clearUserSessionData } from '@/utils/sessionCleanup'
import { notifyDataChanged } from './events'

export interface DatabaseBackup {
  meta: {
    appName: string
    dbVersion: number
    exportedAt: string
    totalTables: number
    totalRecords: number
  }
  data: Record<string, any[]>
}

const TABLES: readonly PublicTableName[] = [
  'accounts',
  'category_groups',
  'categories',
  'budget_months',
  'transactions',
  'installment_groups',
  'debt_accounts',
  'debt_items',
  'debt_item_changes',
  'payees',
]

function normalizeRecordForTable(tableName: string, r: any): any {
  const id = r.id ? String(r.id) : createId()

  switch (tableName) {
    case 'accounts':
      return accountToRow({
        id,
        name: r.name,
        type: r.type,
        initialBalance: Number(r.initialBalance ?? r.initial_balance ?? 0),
        creditLimit: (r.creditLimit ?? r.credit_limit) != null ? Number(r.creditLimit ?? r.credit_limit) : undefined,
        statementClosingDay: r.statementClosingDay ?? r.statement_closing_day ?? undefined,
        paymentDueDay: r.paymentDueDay ?? r.payment_due_day ?? undefined,
        color: r.color || '#6366f1',
        icon: r.icon || 'bank',
        isActive: Boolean(r.isActive ?? r.is_active ?? true),
        createdAt: r.createdAt || r.created_at,
      })

    case 'category_groups':
      return categoryGroupToRow({
        id,
        name: r.name,
        type: r.type || null,
        sortOrder: Number(r.sortOrder ?? r.sort_order ?? 0),
        isHidden: Boolean(r.isHidden ?? r.is_hidden ?? false),
        isSystem: Boolean(r.isSystem ?? r.is_system ?? false),
      })

    case 'categories':
      return categoryToRow({
        id,
        groupId: r.groupId || r.group_id,
        name: r.name,
        sortOrder: Number(r.sortOrder ?? r.sort_order ?? 0),
        isHidden: Boolean(r.isHidden ?? r.is_hidden ?? false),
      })

    case 'budget_months':
      return budgetMonthToRow({
        id,
        month: r.month,
        categoryId: r.categoryId || r.category_id,
        budgetType: r.budgetType || r.budget_type || (id?.startsWith('accrual:') ? 'accrual' : 'cash'),
        budgeted: Number(r.budgeted ?? 0),
        activity: Number(r.activity ?? 0),
        available: Number(r.available ?? 0),
      })

    case 'transactions':
      return transactionToRow({
        id,
        accountId: r.accountId || r.account_id,
        date: r.date,
        amount: Number(r.amount ?? 0),
        payee: r.payee || '',
        categoryId: r.categoryId || r.category_id || undefined,
        notes: r.notes || undefined,
        cleared: Boolean(r.cleared),
        type: r.type || 'expense',
        transferAccountId: r.transferAccountId || r.transfer_account_id || undefined,
        transferTransactionId: r.transferTransactionId || r.transfer_transaction_id || undefined,
        installmentGroupId: r.installmentGroupId || r.installment_group_id || undefined,
        installmentNumber: r.installmentNumber ?? r.installment_number ?? undefined,
        installmentTotal: r.installmentTotal ?? r.installment_total ?? undefined,
        splitGroupId: r.splitGroupId || r.split_group_id || undefined,
        createdAt: r.createdAt || r.created_at,
      })

    case 'installment_groups':
      return installmentGroupToRow({
        id,
        description: r.description,
        totalAmount: Number(r.totalAmount ?? r.total_amount ?? 0),
        installmentCount: Number(r.installmentCount ?? r.installment_count ?? 1),
        installmentAmount: Number(r.installmentAmount ?? r.installment_amount ?? 0),
        startDate: r.startDate || r.start_date,
        accountId: r.accountId || r.account_id,
        categoryId: r.categoryId || r.category_id || undefined,
        createdAt: r.createdAt || r.created_at,
      })

    case 'debt_accounts':
      return debtAccountToRow({
        id,
        name: r.name,
        phone: r.phone || undefined,
        notes: r.notes || undefined,
        color: r.color || '#6366f1',
        isActive: Boolean(r.isActive ?? r.is_active ?? true),
        createdAt: r.createdAt || r.created_at,
      })

    case 'debt_items':
      return debtItemToRow({
        id,
        debtAccountId: r.debtAccountId || r.debt_account_id,
        description: r.description,
        type: r.type || 'receivable',
        amount: Number(r.amount ?? 0),
        dueDate: r.dueDate || r.due_date,
        settledDate: r.settledDate || r.settled_date,
        status: r.status || 'pending',
        notes: r.notes || undefined,
        installmentGroupId: r.installmentGroupId || r.installment_group_id || undefined,
        installmentNumber: r.installmentNumber ?? r.installment_number ?? undefined,
        installmentTotal: r.installmentTotal ?? r.installment_total ?? undefined,
        totalAmount: (r.totalAmount ?? r.total_amount) != null ? Number(r.totalAmount ?? r.total_amount) : undefined,
        createdAt: r.createdAt || r.created_at,
      })

    case 'debt_item_changes': {
      const now = new Date().toISOString()
      return {
        id,
        debt_item_id: r.debtItemId || r.debt_item_id,
        previous_amount: Number(r.previousAmount ?? r.previous_amount ?? 0),
        new_amount: Number(r.newAmount ?? r.new_amount ?? 0),
        changed_at: r.changedAt || r.changed_at || now,
        notes: r.notes || null,
        created_at: r.createdAt || r.created_at || now,
        updated_at: now,
      }
    }

    case 'payees':
      return payeeToRow({
        id,
        name: r.name,
        defaultCategoryId: r.defaultCategoryId || r.default_category_id || undefined,
      })

    default:
      return r
  }
}

export async function exportDatabase(): Promise<DatabaseBackup> {
  const client = getClient()
  const data: Record<string, any[]> = {}
  let totalRecords = 0

  for (const tableName of TABLES) {
    try {
      const rows = await fetchAllRows(tableName, { client })
      data[tableName] = rows
      totalRecords += rows.length
    } catch {
      // Ignora tabela indisponível para manter compatibilidade na exportação
    }
  }

  return {
    meta: {
      appName: 'Fin',
      dbVersion: 2,
      exportedAt: new Date().toISOString(),
      totalTables: TABLES.length,
      totalRecords,
    },
    data,
  }
}

export async function downloadDatabaseBackup(): Promise<void> {
  const backup = await exportDatabase()
  const jsonStr = JSON.stringify(backup, null, 2)
  const timestamp = format(new Date(), 'yyyy-MM-dd_HH-mm')
  const filename = `fin_backup_${timestamp}.json`
  await saveOrShareJsonFile(filename, jsonStr)
}

export async function importDatabase(
  backup: DatabaseBackup
): Promise<{ importedTables: string[]; totalRecords: number }> {
  if (!backup || !backup.data || typeof backup.data !== 'object') {
    throw new Error('Arquivo de backup inválido ou corrompido.')
  }

  // 1. Pré-validar e normalizar todos os registros em memória antes de qualquer deleção
  const preparedBatches: Array<{ tableName: string; rows: any[] }> = []
  let expectedRecords = 0

  for (const tableName of TABLES) {
    const camelMap: Record<string, string> = {
      category_groups: 'categoryGroups',
      budget_months: 'budgetMonths',
      installment_groups: 'installmentGroups',
      debt_accounts: 'debtAccounts',
      debt_items: 'debtItems',
      debt_item_changes: 'debtItemChanges',
    }
    const camelKey = camelMap[tableName]
    const records = backup.data[tableName] || (camelKey ? backup.data[camelKey] : undefined)

    if (records !== undefined) {
      if (!Array.isArray(records)) {
        throw new Error(`Estrutura de dados inválida para a tabela "${tableName}": esperado array de registros.`)
      }

      if (records.length > 0) {
        try {
          const rowsToInsert = records.map(r => normalizeRecordForTable(tableName, r))
          preparedBatches.push({ tableName, rows: rowsToInsert })
          expectedRecords += rowsToInsert.length
        } catch (normErr: any) {
          throw new Error(`Falha de validação prévia nos dados da tabela "${tableName}": ${normErr?.message || normErr}`)
        }
      }
    }
  }

  if (preparedBatches.length === 0 || expectedRecords === 0) {
    throw new Error('Nenhum dado válido reconhecido foi encontrado no arquivo de backup. Nenhuma alteração foi realizada.')
  }

  const client = getClient()
  const importedTables: string[] = []
  let totalRecords = 0

  // 2. Limpar tabelas existentes em ordem reversa (somente após validação completa)
  const reversedTables = [...DOMAIN_TABLES].reverse()
  for (const tableName of reversedTables) {
    const { error: delError } = await client.from(tableName).delete().neq('id', '___force_delete_all___')
    if (delError) {
      throw new Error(`Erro ao limpar tabela "${tableName}" para importação: ${delError.message}`)
    }
  }

  // 3. Inserir lotes validados com normalização garantida
  for (const batch of preparedBatches) {
    for (let i = 0; i < batch.rows.length; i += 100) {
      const chunk = batch.rows.slice(i, i + 100)
      const { error } = await client.from(batch.tableName).upsert(chunk, { onConflict: 'id' })
      if (error) {
        console.warn(`Erro ao importar lote em ${batch.tableName}:`, error.message)
        throw new Error(`Erro ao importar lote em ${batch.tableName}: ${error.message}`)
      }
    }

    totalRecords += batch.rows.length
    importedTables.push(batch.tableName)
  }

  notifyDataChanged('all', 'upsert')
  return { importedTables, totalRecords }
}

export async function clearEntireDatabase(options?: { syncToCloud?: boolean }): Promise<void> {
  if (options?.syncToCloud) {
    const client = getClient()
    const reversedTables = [...DOMAIN_TABLES].reverse()
    for (const tableName of reversedTables) {
      const { error } = await client.from(tableName).delete().neq('id', '___force_delete_all___')
      if (error) {
        throw new Error(`Erro ao limpar tabela "${tableName}": ${error.message}`)
      }
    }
  } else {
    // Sem conta Pro sincronizada: hard clear do IndexedDB (_sync_queue e _sync_meta inclusos),
    // evitando tombstones residuais que poderiam apagar a nuvem em um login futuro.
    await clearLocalDatabase()
  }

  clearUserSessionData({ preserveSyncHydration: Boolean(options?.syncToCloud) })
  notifyDataChanged('all', 'delete')
}
