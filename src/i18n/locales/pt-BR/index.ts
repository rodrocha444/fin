// src/i18n/locales/pt-BR/index.ts — Agregador de traduções PT-BR
import { common } from './common'
import { auth } from './auth'
import { settings } from './settings'
import { budget } from './budget'
import { accounts } from './accounts'
import { transactions } from './transactions'
import { debts } from './debts'
import { reports } from './reports'
import { sync } from './sync'

const ptBR = {
  common,
  auth,
  settings,
  budget,
  accounts,
  transactions,
  debts,
  reports,
  sync,
} as const

export type TranslationResources = typeof ptBR
export default ptBR
