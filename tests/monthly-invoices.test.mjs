import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, watch: null },
})
after(() => server.close())

const { computeMonthlyInvoicesSeries, getCardInvoiceTransactionsForMonth } =
  await server.ssrLoadModule('/src/utils/invoices.ts')

const accounts = [
  { id: 'bank', name: 'Conta', type: 'checking', initialBalance: 1000, color: '#10b981', icon: 'wallet', isActive: true },
  { id: 'card-a', name: 'Cartão A', type: 'credit_card', initialBalance: 0, statementClosingDay: 20, color: '#a855f7', icon: 'credit-card', isActive: true },
  { id: 'card-b', name: 'Cartão B', type: 'credit_card', initialBalance: 0, statementClosingDay: 10, color: '#06b6d4', icon: 'credit-card', isActive: true },
  { id: 'card-off', name: 'Inativo', type: 'credit_card', initialBalance: 0, statementClosingDay: 15, color: '#64748b', icon: 'credit-card', isActive: false },
]

const tx = (overrides) => ({
  id: overrides.id ?? Math.random().toString(36).slice(2),
  accountId: 'card-a',
  date: new Date(2026, 9, 15, 12),
  amount: 100,
  payee: 'Loja',
  cleared: true,
  type: 'expense',
  createdAt: new Date(2026, 9, 15, 12),
  ...overrides,
})

test('respeita fechamento da fatura, ignora pagamentos e abate estornos', () => {
  const transactions = [
    // Cartão A (fecha dia 20): dia 20 entra em 2026-10, dia 21 entra em 2026-11
    tx({ id: 'a1', accountId: 'card-a', date: new Date(2026, 9, 20, 12), amount: 200 }),
    tx({ id: 'a2', accountId: 'card-a', date: new Date(2026, 9, 21, 12), amount: 150 }),
    // Estorno em 2026-10
    tx({ id: 'a-ref', accountId: 'card-a', date: new Date(2026, 9, 18, 12), type: 'income', amount: 40 }),
    // Pagamento da fatura (transferência para o cartão) não reduz o montante da fatura
    tx({ id: 'pay', accountId: 'bank', transferAccountId: 'card-a', date: new Date(2026, 9, 25, 12), type: 'transfer', amount: 160 }),
    // Cartão B (fecha dia 10): dia 12/10 entra em 2026-11
    tx({ id: 'b1', accountId: 'card-b', date: new Date(2026, 9, 12, 12), amount: 300 }),
    // Cartão inativo ignorado
    tx({ id: 'off1', accountId: 'card-off', date: new Date(2026, 9, 10, 12), amount: 999 }),
  ]

  const series = computeMonthlyInvoicesSeries(accounts, transactions, ['2026-10', '2026-11'])
  assert.equal(series.length, 2)

  // 2026-10: Cartão A = 200 - 40 = 160
  assert.equal(series[0].month, '2026-10')
  assert.equal(series[0].total, 160)
  assert.equal(series[0].count, 2)
  assert.equal(series[0].segments.length, 1)
  assert.equal(series[0].segments[0].accountId, 'card-a')

  // 2026-11: Cartão B = 300, Cartão A = 150 -> total 450, segmentos ordenados por valor desc
  assert.equal(series[1].month, '2026-11')
  assert.equal(series[1].total, 450)
  assert.deepEqual(series[1].segments.map(s => s.accountId), ['card-b', 'card-a'])
  assert.ok(Math.abs(series[1].changePercent - ((450 - 160) / 160) * 100) < 0.01)

  // Filtro por cartão único
  const onlyCardA = computeMonthlyInvoicesSeries(accounts, transactions, ['2026-10', '2026-11'], 'card-a')
  assert.deepEqual(onlyCardA.map(p => p.total), [160, 150])

  // Transações da fatura de 2026-11
  const novAll = getCardInvoiceTransactionsForMonth(accounts, transactions, '2026-11')
  assert.deepEqual(novAll.map(t => t.id).sort(), ['a2', 'b1'])
  const novCardA = getCardInvoiceTransactionsForMonth(accounts, transactions, '2026-11', 'card-a')
  assert.deepEqual(novCardA.map(t => t.id), ['a2'])
})
