# fin

O projeto é exclusivo para dispositivos móveis, inclusive no navegador e como PWA. Planejamento, implementação e testes de interface para desktop ficam fora do escopo.

Localize símbolos com `rg`. Revise edições com `git diff -- <arquivos>`. Em logs extensos, comece pelo erro e amplie o contexto conforme necessário. Omita narração rotineira. Mantenha avisos breves e resuma resultado e verificação ao final.

## Regras globais

- Confirmações e alertas usam exclusivamente `useConfirm()` e `useAlert()`.
- Mutations em `src/services/api/` chamam `notifyDataChanged(...)` após sucesso.
- Em caixa, o Disponível a Orçar estima a sobra em conta corrente no fim do mês, descontando envelopes positivos e faturas a pagar naquele mês. Compras após o fechamento entram na próxima fatura.
- `accountingStartDate` filtra apenas relatórios e gráficos. Saldos, faturas e orçamento usam o histórico completo.
- Commits locais são livres. Reserve `npm run lint` e `npm run build` para release. Push exige ordem textual explícita.

## Checks

- [ ] Traduzir cada mudança de texto da interface para `en` e `es`.

Com o check desmarcado, atualize apenas `pt-BR` via i18n até a tradução em lote, quando as páginas estiverem definidas.

## Leitura sob demanda

Abra apenas o `SKILL.md` pertinente em `.agents/skills/<nome>/`.

- `fin-budget-rules` — transações, categorias, transferências, saldos, faturas e orçamento, inclusive na UI.
- `fin-ui-conventions` — componentes, páginas, modais e hooks.
- `fin-release-push` — push solicitado.

Dados locais usam Dexie (`src/services/localDb.ts`). Sync Pro passa de `src/services/sync.ts` a `worker/sync.ts`. No D1, confira escopo por usuário e tabelas permitidas em `worker/db.ts` e `worker/schema.ts`. `db:migrate` atua no remoto e `db:migrate:local` no local.

Para APIs incertas, consulte a documentação oficial via Context7 (`resolve-library-id`, depois `query-docs`) quando disponível.
