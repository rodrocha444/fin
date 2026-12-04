---
name: fin-release-push
description: Executar release somente mediante ordem textual explícita de push.
---

# Release

Confira branch e escopo com `git status`. Execute em ordem:

1. `npm run lint`
2. `npm run build`
3. Incremente `APP_VERSION` e atualize `BUILD_DATE` (`DD/MM/AAAA`) em `src/version.ts`.
4. Faça o commit da versão e confira os commits a enviar.
5. `git push`

Em caso de falha, pare e examine o erro. Ao repetir o push, reutilize o commit de versão.
