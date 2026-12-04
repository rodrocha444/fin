import { useSearchParams } from 'react-router-dom'
import { currentMonth, shiftMonth } from '@/utils/format'

export function useBudgetMonthParam() {
  const [searchParams, setSearchParams] = useSearchParams()
  const todayMonth = currentMonth()
  const maxMonth = shiftMonth(todayMonth, 12)
  const selectedMonth = searchParams.get('month')
  const month = selectedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(selectedMonth) && selectedMonth <= maxMonth
    ? selectedMonth
    : todayMonth

  const setMonth = (newMonth: string) => {
    setSearchParams(newMonth === todayMonth ? {} : { month: newMonth }, { replace: true })
  }

  return { month, setMonth, todayMonth, maxMonth }
}
