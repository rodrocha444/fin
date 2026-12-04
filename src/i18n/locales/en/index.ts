// src/i18n/locales/en/index.ts — English translation aggregator
import type { DeepStringify } from '@/i18n/schema'
import type { TranslationResources } from '../pt-BR'
import { common } from './common'
import { auth } from './auth'
import { settings } from './settings'
import { budget } from './budget'
import { accounts } from './accounts'
import { transactions } from './transactions'
import { debts } from './debts'
import { reports } from './reports'
import { sync } from './sync'

const en: DeepStringify<TranslationResources> = {
  common,
  auth,
  settings,
  budget,
  accounts,
  transactions,
  debts,
  reports,
  sync,
}

export default en
