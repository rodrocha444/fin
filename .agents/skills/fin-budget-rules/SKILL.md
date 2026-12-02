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

## Cartão de Crédito
- Compras abatem o envelope da categoria.
- Pagamento de fatura = transferência `checking ➔ credit_card`, **sem categoria**.

## Referências no código
- CRUD/operações Supabase: `src/services/api/` (`transactions.ts`, `budget.ts`, `accounts.ts`, `categories.ts`, `debts.ts`)
- Cálculos puros (orçamento e pendências): `src/services/api/budget.ts` (`calculate*`) e `src/services/api/issues.ts` (`computePendingIssues`)
- Ciclos de cartão: `src/utils/invoices.ts`
- Período e regime (Caixa vs Competência): `src/utils/accountingPeriod.ts`, `src/utils/accountingRegime.ts`
- Mutations em `services/api/` devem disparar `notifyDataChanged(...)`.
- Ao depurar saldos/transações reais ou conferir schema/RLS, usar o MCP `supabase` (read-only) — ver skill `fin-supabase-mcp`.
