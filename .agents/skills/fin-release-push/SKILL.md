---
name: fin-release-push
description: Procedimento de release/push do projeto fin. Use SOMENTE quando o usuário ordenar explicitamente push (ex.: "faça push", "dê git push", "suba as alterações").
---

# Release & Push

`git push` é **estritamente proibido** sem ordem textual explícita do usuário.

Quando ordenado, executar em sequência (parar se algum passo falhar):
1. `npm run lint`
2. `npm run build`
3. Incrementar `APP_VERSION` e atualizar `BUILD_DATE` em `src/version.ts`
4. Commitar a versão
5. `git push`

Fora desse fluxo: commits locais são livres, mas **nunca** rodar `npm run lint`/`npm run build` durante o desenvolvimento rotineiro (o Vite já valida em runtime).
