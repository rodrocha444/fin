---
name: fin-budget-rules
description: Alterar ou exibir transações, categorias, transferências, saldos, faturas e orçamento.
---

# Orçamento

`checking` e `credit_card` estão no orçamento. `off_budget` está fora. Classifique transferências pelo sentido:

- Dentro → fora exige categoria de despesa e debita a atividade.
- Fora → dentro exige categoria de renda e aumenta o disponível.
- Entre contas do mesmo grupo, omita a categoria. Isso inclui pagar fatura de `checking` para `credit_card`.

## Limite mensal por categoria

O valor orçado de uma categoria de despesa é seu limite de compras no mês. A compra parcelada consome o valor integral no mês da compra. Em rateios, cada categoria consome apenas sua parte. Use `calculateMonthlyPurchases` em `src/services/api/budget.ts` para calcular o consumo. A lista, o detalhe da categoria e as pendências de excesso devem refletir esse mesmo valor.

O limite restante é o valor orçado menos o consumo. Resultado negativo indica quanto a categoria ultrapassou o limite.

## Disponível a Orçar e faturas

Em caixa, parta do saldo em conta corrente e desconte a soma dos limites positivos restantes e o saldo das faturas a pagar no mês. No modo **Com a receber**, some também as receitas pendentes previstas. Para cada parcela do cartão, use `getInvoiceDueMonth` em `src/utils/invoices.ts`. Com fechamento em 20/12, o dia 20 entra em dezembro e o dia 21 em janeiro.

Por exemplo, com R$ 300 em conta e limite de R$ 100 em Roupas, há R$ 200 livres para orçar. Uma compra de R$ 100 em 2× de R$ 50, com vencimentos em dezembro e janeiro, esgota o limite de dezembro e deixa R$ 250 livres naquele mês. Pagar a fatura de dezembro reduz a conta e a dívida em R$ 50, mantendo os R$ 250 livres.

Na projeção de janeiro, some a parcela de R$ 50 ao limite ainda disponível para novas compras. Se esse limite for R$ 100, o caixa precisa comportar R$ 150. A mesma regra vale quando a projeção acumulada herda os limites do último orçamento. Os cenários de regressão estão em `tests/budget-limits.test.mjs`.

Na UI, reutilize os cálculos de `src/services/api/budget.ts` e os resumos de `invoices.ts`. Para regime e período, veja `src/utils/accountingRegime.ts` e `accountingPeriod.ts`. Para pendências, procure `computePendingIssues`.
