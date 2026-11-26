# Falha de carregamento após instalação — 25/11/2026

O usuário instalou os arquivos corretamente. O `Log.txt` do X-Plane 12.4.4-r2 contém, na linha 122:

```text
dlerror:libcrypto.so.3: cannot open shared object file: No such file or directory
```

O binário instalado exige essa biblioteca em `DT_NEEDED`; não há `Loaded:` nem mensagem `[BM Air]`. A falha ocorre antes de executar a inicialização do plugin. `ldd` no terminal encontra a biblioteca, mas isso não comprova que ela está acessível no ambiente usado pelo simulador. Não foi confirmado qual isolamento/lançador causou a diferença.

O diagnóstico anterior filtrava somente linhas com o nome do plugin e ocultava o erro. Agora captura erros do carregador, mostra as dependências por `readelf` e retorna `load_error`/código 2 quando o log registra ausência de uma biblioteca exigida pelo binário instalado. Erros sem associação ficam visíveis sem atribuição automática ao BM Air. O [JSON da instalação inspecionada](3d-load-error-2026-11-25.json) registra a evidência. `.env not found` é um aviso do Node: o diagnóstico já encontrou a pasta do X-Plane sem esse arquivo.

## Correção preparada

- SHA-256 incorporado ao módulo para identificar o ACF, seguindo [FIPS 180-4](https://csrc.nist.gov/pubs/fips/180-4/upd1/final); removidos OpenSSL/libcrypto dos dois caminhos de build e dos mocks.
- Testes com vetores conhecidos, bytes binários nos limites de bloco/padding e o ACF real comparado com Python hashlib. O hash do C172 continua `486d0151a8d340eb721ea98745c7c26d730b5a1979e66ca31ce7a1e893588694`.
- Instalador aceita `--update`, preserva o modo de prova e guarda a pasta anterior em `Output/BMAirPassengers-backups/`. Testado somente com diretórios temporários de simulador fictício.

Verificação concluída: `npm test` passou 50 testes; mocks do renderizador, protocolo nativo, SHA-256, teste Python do instalador e sintaxe dos scripts passaram. `npm run prepare:3d` recompilou com SDK oficial local. `readelf -d` confirma somente `libstdc++.so.6`, `libgcc_s.so.1` e `libc.so.6` em `DT_NEEDED`; `ldd` resolve as dependências no terminal. Isso ainda não testa o carregador dentro do simulador.

SHA-256 do `.xpl` corrigido: `885dc04e4bdad3a7bcb96c33f0b81b8098d92c52181ecdb78ed4c3ca096d8887`.

## Aplicar no terminal

O pacote local precisa substituir o instalado. O ambiente do agente permite escrever apenas no projeto e em `/tmp`; a pasta real do simulador está disponível somente para leitura.

Feche completamente o X-Plane e execute na raiz do projeto:

```bash
bash plugin/scripts/install.sh "/caminho/para/X-Plane 12" "plugin/build/BMAirPassengers" --update
```

Reabra o X-Plane com o C172 SP analógico e reinicie o BM Air. Execute:

```bash
npm run check:3d
```

O novo carregamento deve produzir `loadedInLog: true` e mensagens `[BM Air]`; se houver outra falha, o novo log será necessário para diagnosticá-la. Ative o 3D após registrar o embarque, inicialmente com limite de um passageiro. A criação/posição dos personagens ainda precisa de conferência visual no simulador. A correção do carregamento não comprova pixels renderizados.
