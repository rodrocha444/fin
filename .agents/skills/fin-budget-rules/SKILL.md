---
name: fin-budget-rules
description: Alterar ou exibir transações, categorias, transferências, saldos, faturas e orçamento.
---

# Orçamento

`checking` e `credit_card` estão no orçamento. `off_budget` está fora. Classifique transferências pelo sentido:

- Dentro → fora exige categoria de despesa e debita a atividade.
- Fora → dentro exige categoria de renda e aumenta o disponível.
- Entre contas do mesmo grupo, omita a categoria. Isso inclui pagar fatura de `checking` para `credit_card`.

A compra consome o envelope da categoria. Use `getInvoiceDueMonth` em `src/utils/invoices.ts` para o vencimento de cada compra ou parcela. Com fechamento em 20/12, o dia 20 entra em dezembro e o dia 21 em janeiro.

Na UI, reutilize os cálculos de `src/services/api/budget.ts` e os resumos de `invoices.ts`. Para regime e período, veja `src/utils/accountingRegime.ts` e `accountingPeriod.ts`. Para pendências, procure `computePendingIssues`.
