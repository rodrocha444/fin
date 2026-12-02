---
name: fin-budget-rules
description: Regras de negócio do orçamento base zero (contas on/off-budget, transferências, cartão de crédito). Use ao mexer em transações, transferências, categorias, orçamento, faturas ou saldos em `services/api/` e `utils/accountingRegime.ts`.
---

# Regras de Negócio (Orçamento Base Zero)

## Contas
- **On-Budget (`checking`, `credit_card`):** compõem o saldo operacional do orçamento.
- **Off-Budget (`off_budget`):** investimentos/patrimônio externo, fora do orçamento.

## Transferências
| Origem ➔ Destino | Categoria | Efeito |
|---|---|---|
| On ➔ Off | **Obrigatória (despesa)** | Saída do orçamento, debita atividade |
| Off ➔ On | **Obrigatória (renda)** | Entrada no orçamento, soma ao disponível a orçar |
| On ➔ On / Off ➔ Off | **Nenhuma** | Movimentação interna |

## Cartão de Crédito & Disponível a Orçar (Regime de Caixa)
- **Objetivo do Disponível a Orçar:** indicar quanto vai **realmente sobrar na conta corrente no último dia do mês**, considerando apenas compromissos de pagamento **daquele mês** (envelopes positivos + faturas que vencem no mês).
- Compras abatem o envelope da categoria. Compras/parcelas com data **após `statementClosingDay`** pertencem à fatura do **mês seguinte**, não sendo compromisso de pagamento do mês atual.
- Pagamento de fatura = transferência `checking ➔ credit_card`, **sem categoria**.
- **Início dos Relatórios (`accountingStartDate`):** restringe apenas relatórios/gráficos; **nunca** filtra saldos de contas, faturas (`invoices.ts`) ou orçamento (`budget.ts`).

## Referências no código
- CRUD/operações de API: `src/services/api/` (`transactions.ts`, `budget.ts`, `accounts.ts`, `categories.ts`, `debts.ts`)
- Cálculos puros (orçamento e pendências): `src/services/api/budget.ts` (`calculate*`) e `src/services/api/issues.ts` (`computePendingIssues`)
- Ciclos de cartão: `src/utils/invoices.ts`
- Período e regime (Caixa vs Competência): `src/utils/accountingPeriod.ts`, `src/utils/accountingRegime.ts`
- Mutations em `services/api/` devem disparar `notifyDataChanged(...)`.
