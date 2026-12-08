import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// The local data service opens browser broadcast channels when available.
globalThis.BroadcastChannel = undefined
const server = await createServer({
  configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, watch: null },
})
after(() => server.close())
const { calculateBudgetRows, calculateBudgetSummary, toMonthKey } =
  await server.ssrLoadModule('/src/services/api/budget.ts')
const { computeOverspentIssue } = await server.ssrLoadModule('/src/services/api/issues.ts')

const today = new Date()
const date = (offset, day) => new Date(today.getFullYear(), today.getMonth() + offset, day, 12)
const month = toMonthKey(date(0, 1))
const next = toMonthKey(date(1, 1))
const accounts = [
  { id: 'bank', name: 'Bank', type: 'checking', initialBalance: 300 },
  { id: 'card', name: 'Card', type: 'credit_card', statementClosingDay: 20 },
]
const groups = [{ id: 'expenses', type: 'expense' }]
const categories = [{ id: 'clothes', name: 'Clothes', groupId: 'expenses' }]
const limit = { month, categoryId: 'clothes', budgeted: 100 }
const parts = (day) => [0, 1].map(offset => ({
  date: date(offset, day), type: 'expense', amount: 50, accountId: 'card',
  categoryId: 'clothes', installmentGroupId: 'purchase',
}))
const summary = (period, txs, limits = [limit]) =>
  calculateBudgetSummary(period, accounts, groups, categories, limits, txs)
const row = (period, txs, limits = [limit]) =>
  calculateBudgetRows(period, groups, categories, limits, txs, accounts)[0].categories[0]

test('the purchase uses the whole limit and paying the bill keeps free cash stable', () => {
  const purchase = parts(20)
  assert.equal(summary(month, []).toBeBudgeted, 200)
  assert.equal(row(month, purchase).available, 0)
  assert.equal(row(next, purchase).activity, 0)
  assert.equal(summary(month, purchase).toBeBudgeted, 250)
  const paid = [...purchase, {
    type: 'transfer', accountId: 'bank', transferAccountId: 'card', date: date(0, 22), amount: 50,
  }]
  assert.equal(summary(month, paid).currentInvoicesDue, 0)
  assert.equal(summary(month, paid).toBeBudgeted, 250)
  assert.equal(row(month, paid).activity, 100)
})

test('installments after closing use the limit immediately and affect cash from the next bill', () => {
  const purchase = parts(21)
  assert.equal(row(month, purchase).available, 0)
  assert.equal(summary(month, purchase).currentInvoicesDue, 0)
  assert.equal(summary(month, purchase).toBeBudgeted, 300)
  assert.equal(summary(next, purchase).currentInvoicesDue, 50)
})

test('both explicit and inherited limits add to installments from earlier purchases', () => {
  const purchase = parts(10)
  const explicit = summary(next, purchase, [limit, { ...limit, month: next }])
  assert.equal(explicit.positiveAvailable, 100)
  assert.equal(explicit.isolatedToBeBudgeted, -150)
  assert.equal(explicit.projectedToBeBudgeted, 100)
  const inherited = summary(next, purchase)
  assert.equal(inherited.inheritedProjection.reservedExpenses, 100)
  assert.equal(inherited.projectedToBeBudgeted, 100)
})

test('a purchase over the limit creates an issue in its purchase month', () => {
  const purchase = parts(10)
  const limits = [{ ...limit, budgeted: 80 }]
  assert.equal(row(month, purchase, limits).available, -20)
  assert.equal(computeOverspentIssue(purchase, categories, groups, limits, accounts, month).items[0].amount, 20)
  assert.equal(computeOverspentIssue(purchase, categories, groups, limits, accounts, next), null)
})

test('split purchases use each category share, including installments beyond the selected month', () => {
  const purchase = parts(21).flatMap(tx => [
    { ...tx, amount: 30.01 }, { ...tx, categoryId: 'other', amount: 19.99 },
  ])
  assert.equal(row(month, purchase).activity, 60.02)
  assert.equal(summary(month, purchase).positiveAvailable, 39.98)
  assert.equal(summary(month, purchase).toBeBudgeted, 260.02)
})

test('stored purchase date assigns a remaining installment to its original month', ({ mock }) => {
  mock.timers.enable({ apis: ['Date'], now: date(0, 10) })
  const txs = [parts(10)[1]]
  const purchaseGroups = [{ id: 'purchase', startDate: date(0, 10) }]
  const rows = calculateBudgetRows(month, groups, categories, [limit], txs, accounts, 'cash', purchaseGroups)
  const cash = calculateBudgetSummary(month, accounts, groups, categories, [limit], txs, 'cash', purchaseGroups)
  assert.equal(rows[0].categories[0].activity, 50)
  assert.equal(cash.positiveAvailable, 50)
  assert.equal(cash.currentInvoicesDue, 0)
  assert.equal(cash.realized.expenses, 50)
})

test('cash today excludes scheduled income but reserves scheduled outflows', ({ mock }) => {
  mock.timers.enable({ apis: ['Date'], now: date(0, 4) })
  const txs = [
    { date: date(0, 20), type: 'income', accountId: 'bank', amount: 100 },
    { date: date(0, 28), type: 'expense', accountId: 'bank', amount: 50 },
  ]
  const cash = summary(month, txs, [])
  assert.equal(cash.checkingBalance, 300)
  assert.equal(cash.scheduledCheckingIncome, 100)
  assert.equal(cash.scheduledCheckingOutflows, 50)
  assert.equal(cash.toBeBudgeted, 250)
  assert.equal(cash.projectedToBeBudgeted, 350)
  assert.equal(summary(next, txs, []).rolloverFromPreviousMonth, cash.projectedToBeBudgeted)
})

test('realized totals recognize purchases and receipts through today by their original dates', ({ mock }) => {
  mock.timers.enable({ apis: ['Date'], now: date(0, 22) })
  const txs = [
    { date: date(0, 22), type: 'income', accountId: 'bank', amount: 150 },
    { date: date(0, 23), type: 'income', accountId: 'bank', amount: 500 },
    { date: date(0, 22), type: 'expense', accountId: 'bank', amount: 30 },
    { date: date(0, 23), type: 'expense', accountId: 'bank', amount: 70, categoryId: 'clothes' },
    { date: date(0, 20), type: 'expense', accountId: 'card', amount: 40, categoryId: 'clothes' },
    { date: date(0, 21), type: 'expense', accountId: 'card', amount: 80, categoryId: 'clothes' },
    ...parts(21),
    ...parts(23).map(tx => ({ ...tx, installmentGroupId: 'scheduled-purchase' })),
    { ...parts(10)[0], date: date(-1, 10), installmentGroupId: 'previous-purchase' },
    { ...parts(10)[0], installmentGroupId: 'previous-purchase' },
    { date: date(0, 22), type: 'transfer', accountId: 'bank', transferAccountId: 'card', amount: 40 },
    { date: date(0, 22), type: 'transfer', accountId: 'bank', transferAccountId: 'investments', amount: 20, categoryId: 'clothes' },
    { date: date(0, 22), type: 'transfer', accountId: 'investments', transferAccountId: 'bank', amount: 10 },
    { date: date(0, 22), type: 'expense', accountId: 'investments', amount: 100 },
  ]
  const budgetAccounts = [...accounts, { id: 'investments', type: 'off_budget' }]
  const cash = calculateBudgetSummary(month, budgetAccounts, groups, categories, [limit], txs)
  assert.deepEqual(cash.realized, { income: 160, expenses: 270 })
})

test('card credit reduces the future invoice without creating a checking outflow', () => {
  const txs = [
    { date: date(0, 10), type: 'expense', accountId: 'card', amount: 50 },
    { date: date(0, 15), type: 'transfer', accountId: 'bank', transferAccountId: 'card', amount: 80 },
    { date: date(1, 10), type: 'expense', accountId: 'card', amount: 50 },
  ]
  const cash = summary(next, txs, [])
  assert.equal(cash.rolloverFromPreviousMonth, 220)
  assert.equal(cash.currentInvoicesDue, 20)
  assert.equal(cash.scheduledCheckingOutflows, 0)
  assert.equal(cash.projectedToBeBudgeted, 200)
  assert.equal(cash.isolatedToBeBudgeted, -20)
})

test('paying a prior invoice uses the existing reserve in the accumulated projection', () => {
  const txs = [
    { date: date(0, 10), type: 'expense', accountId: 'card', amount: 60 },
    { date: date(1, 15), type: 'transfer', accountId: 'bank', transferAccountId: 'card', amount: 80 },
    { date: date(1, 10), type: 'expense', accountId: 'card', amount: 50 },
  ]
  const cash = summary(next, txs, [])
  assert.equal(cash.rolloverFromPreviousMonth, 240)
  assert.equal(cash.scheduledCheckingOutflows, 80)
  assert.equal(cash.releasedInvoiceReserves, 60)
  assert.equal(cash.currentInvoicesDue, 30)
  assert.equal(cash.projectedToBeBudgeted, 190)
  assert.equal(cash.isolatedToBeBudgeted, -110)
})

test('the isolated and accumulated views use scheduled income and the remaining forecast', () => {
  const incomeGroup = { id: 'income', type: 'income' }
  const salary = { id: 'salary', name: 'Salary', groupId: 'income' }
  const txs = [{ date: date(1, 15), type: 'income', accountId: 'bank', categoryId: salary.id, amount: 150 }]
  for (const [budgeted, expected] of [[100, 150], [200, 200]]) {
    const incomeBudget = { month: next, categoryId: salary.id, budgeted }
    const cash = calculateBudgetSummary(next, accounts, [...groups, incomeGroup], [...categories, salary], [incomeBudget], txs)
    assert.equal(cash.isolatedToBeBudgeted, expected)
    assert.equal(cash.projectedToBeBudgeted, 300 + expected)
  }
})
