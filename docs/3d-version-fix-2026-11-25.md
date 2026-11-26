# Recusa incorreta de versão na inicialização — 25/11/2026

Após remover a dependência libcrypto e atualizar o plugin, o Log.txt passou a registrar:

```text
[BM Air] iniciando; XPlane=12441 SDK=440
[BM Air] ERRO: requer XPlane 12.4.4 e SDK runtime 4.4
Failed: .../BMAirPassengers.xpl. (The plugin refused to start by returning 0 from XPluginStart.)
```

O plugin comparava `xp < 124400`. Esse limite usava uma escala diferente da versão retornada pelo SDK. O [XPLMGetVersions](https://developer.x-plane.com/sdk/XPLMGetVersions/) retorna a revisão da aplicação, não o identificador de build impresso no cabeçalho do Log.txt. Nesta instalação, os valores observados são `12441` na API e `124419` no build. O mock anterior também usava incorretamente `124419`, além de não chamar XPluginStart no teste.

## Correção

- Limite mínimo passa a `12440` e o mínimo de SDK continua `440`.
- O teste chama o XPluginStart real com versão `12441` e SDK `440`, verifica rejeição de versões inferiores, aceita a fronteira mínima e versão posterior, e rejeita SDK `430`.
- O build oficial executa os mocks, incluindo a regressão de inicialização, antes de empacotar.
- O diagnóstico identifica a linha `Failed:` do BM Air e mostra o motivo `[BM Air] ERRO:`. A última tentativa de carregamento prevalece quando o log contém falha e sucesso. A recusa agora retorna `load_error` e código de saída 2.

Validação concluída: 51 testes do aplicativo passaram; `npm run prepare:3d` compilou com o SDK oficial local e passou protocolo, SHA-256 e mocks de inicialização/renderização. O teste Python de instalação/atualização passou em pastas temporárias. `readelf` confirma que o módulo continua sem libcrypto. O comando real de diagnóstico retornou código 2 com a recusa registrada; veja a [evidência em JSON](3d-version-check-2026-11-25.json).

SHA-256 do novo módulo: `bafc9c6e0cf779f72ddfaeb63add4702487f82dbfcc0b19ef2873be4eb59678b`.

## Atualizar

Feche completamente o X-Plane. Na raiz do projeto, execute:

```bash
bash plugin/scripts/install.sh "/caminho/para/X-Plane 12" "plugin/build/BMAirPassengers" --update
```

O instalador guarda a versão anterior em `Output/BMAirPassengers-backups/`. A instalação real está fora das pastas permitidas para escrita pelo agente, portanto o comando precisa ser executado no terminal do usuário.

Reabra o simulador com o C172 SP analógico, reinicie o BM Air e execute `npm run check:3d`. O log anterior continua mostrando a falha até iniciar uma nova sessão. O carregamento e a posição visual dos passageiros ainda precisam ser conferidos no simulador.
