import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Minus, Pencil } from 'lucide-react'
import { format } from 'date-fns'
import Modal from '@/components/atoms/Modal'
import PriceInput from '@/components/atoms/PriceInput'
import Select from '@/components/atoms/Select'
import { useAlert } from '@/context/ConfirmContext'
import { useCategoriesWithGroups } from '@/hooks/useBudget'
import { getOrCreatePayee } from '@/services/api/payees'
import { createTransaction } from '@/services/api/transactions'
import type { Account } from '@/types'

interface Props {
  type: 'income' | 'expense'
  accounts: Account[]
  defaultAccountId?: string
  onClose: () => void
}

export default function QuickTransactionModal({ type, accounts, defaultAccountId, onClose }: Props) {
  const { t } = useTranslation()
  const alert = useAlert()
  const [accountId, setAccountId] = useState(defaultAccountId ?? '')
  const [editingAccount, setEditingAccount] = useState(false)
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)
  const account = accounts.find(item => item.id === accountId)
  const categoryData = useCategoriesWithGroups(type)
  const categoryGroups = categoryData?.groups.map(group => ({
    label: group.name,
    options: categoryData.categories.filter(item => item.groupId === group.id && !item.isHidden)
      .map(item => ({ value: item.id!, label: item.name })),
  })).filter(group => group.options.length > 0)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (submitting.current || !account || !date || !(amount > 0)) return
    submitting.current = true
    setSaving(true)
    try {
      const category = account.type === 'off_budget' ? undefined :
        categoryGroups?.flatMap(group => group.options).find(item => item.value === categoryId)
      const payee = description.trim() || category?.label || t(`transactions.modes.${type}`)
      await getOrCreatePayee(payee, category?.value)
      await createTransaction({
        type, accountId, date: new Date(date + 'T12:00:00'), amount, payee, categoryId: category?.value,
      })
      onClose()
    } catch (error) {
      await alert({
        title: t('transactions.form.saveErrorTitle'),
        message: error instanceof Error ? error.message : t('transactions.form.saveErrorFallback'),
        variant: 'danger',
      })
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  const isIncome = type === 'income'
  const DirectionIcon = isIncome ? Plus : Minus
  const badgeColors = isIncome
    ? 'border-emerald-800 bg-emerald-950 text-emerald-200'
    : 'border-rose-800 bg-rose-950 text-rose-200'

  return (
    <Modal
      isOpen
      size="sm"
      onClose={() => { if (!submitting.current) onClose() }}
      title={
        <h2 className={`inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-sm font-semibold ${badgeColors}`}>
          <span className={`grid size-7 place-items-center rounded-full ${isIncome ? 'bg-emerald-800' : 'bg-rose-800'}`}>
            <DirectionIcon size={17} strokeWidth={2.25} aria-hidden="true" />
          </span>
          {t(`common.quickEntry.${type}`)}
        </h2>
      }
    >
      <form onSubmit={save} className="space-y-4 p-4">
        <label className="block">
          <span className="label">{t('transactions.form.amountLabel')}</span>
          <PriceInput value={amount} onChange={setAmount} showCalculator={false} />
        </label>

        <div>
          <span className="label">{t('transactions.form.accountLabel')}</span>
          {editingAccount || !account ? (
            <Select value={account?.id ?? ''} aria-label={t('transactions.form.accountLabel')}
              options={accounts.map(item => ({ value: item.id!, label: item.name }))}
              onChange={id => { setAccountId(id); setEditingAccount(false) }} />
          ) : (
            <div className="flex min-h-11 items-center justify-between gap-3">
              <span className="truncate font-medium">{account.name}</span>
              <button type="button" className="btn-ghost flex min-h-11 items-center gap-2" onClick={() => setEditingAccount(true)}>
                <Pencil size={15} />{t('common.actions.edit')}
              </button>
            </div>
          )}
        </div>

        {account && account.type !== 'off_budget' && (
          <div>
            <label htmlFor="quick-category" className="label">{t('transactions.form.categoryLabel')}</label>
            <Select id="quick-category" value={categoryId} onChange={setCategoryId} groups={categoryGroups}
              emptyOptionLabel={t('transactions.form.uncategorizedOption')} />
          </div>
        )}

        <label className="block">
          <span className="label">{t('transactions.form.descLabel')}</span>
          <input className="input-base" value={description} onChange={e => setDescription(e.target.value)}
            placeholder={t(type === 'income' ? 'transactions.form.placeholderIncome' : 'transactions.form.placeholderExpense')} />
        </label>
        <label className="block">
          <span className="label">{t('transactions.form.dateLabel')}</span>
          <input className="input-base" type="date" required value={date} onChange={e => setDate(e.target.value)} />
        </label>
        <button className="btn-primary min-h-11 w-full" disabled={saving || !account || !date || !(amount > 0)}>
          {t(saving ? 'common.actions.saving' : 'common.actions.save')}
        </button>
      </form>
    </Modal>
  )
}
