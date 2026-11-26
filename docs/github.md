# Publicar o código no GitHub

Destino: [bmsistemass/bmAir](https://github.com/bmsistemass/bmAir). URL SSH para envio: `git@github.com:bmsistemass/bmAir.git`.

O repositório inclui [licença MIT](../LICENSE), [instruções de instalação](installation.md), [orientações para contribuir](../CONTRIBUTING.md) e `.gitignore` para os arquivos locais. Publicar os fontes não exige publicar o servidor BM Air na internet.

## Preparar os arquivos

Mantenha no repositório os fontes, testes, documentação, ativos próprios, `package.json`, `package-lock.json` e `.env.example`. O campo `private: true` em `package.json` evita publicação acidental no registro npm; ele não impede um repositório público no GitHub.

O `.gitignore` exclui `data/`, `.env` e suas variantes locais, logs, dependências instaladas, builds, SDK, downloads e `artifacts/`. Esses arquivos são recriados localmente ou guardam estado pessoal. Pacotes antigos em `artifacts/` não devem substituir os fontes atuais.

As referências históricas ao caminho da instalação foram generalizadas para `/caminho/para/X-Plane 12`. Antes do primeiro envio, confira os arquivos preparados com `git diff --cached --stat` e `git diff --cached`. Se já havia arquivos locais rastreados em um repositório existente, o `.gitignore` não os remove do índice nem do histórico.

## Primeiro envio

Confira se `bmsistemass/bmAir` está configurado como **Public** no GitHub. Caso ainda precise criá-lo, use esse nome e não gere README, licença ou `.gitignore`, pois esses arquivos já estão no projeto. Na pasta do BM Air, se ela ainda não for um repositório Git, inicialize:

```bash
git init
git branch -M main
```

Prepare e confira os arquivos antes de criar o commit:

```bash
git add .
git diff --cached --stat
git diff --cached
git commit -m "Prepara BM Air como código aberto"
```

Se já existe um remoto `origin`, configure o endereço SSH e confira o resultado:

```bash
git remote set-url origin git@github.com:bmsistemass/bmAir.git
git remote -v
```

Se ainda não existe `origin`, use `git remote add origin git@github.com:bmsistemass/bmAir.git` no lugar de `set-url`.

Com uma chave SSH autorizada para essa conta/repositório, envie a branch `main`:

```bash
git push -u origin main
```

Se o remoto já contém commits, integre esse histórico antes de enviar; não use envio forçado para o primeiro envio. Depois da publicação, confira se o README, o guia de instalação e a licença aparecem na página pública. Quem quiser apenas instalar pode clonar por HTTPS, conforme o [guia de instalação](installation.md).
