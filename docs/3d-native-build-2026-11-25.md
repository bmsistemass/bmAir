# Plugin nativo compilado — 25/11/2026

O diagnóstico anterior continua correto quanto à instalação: falta `Resources/plugins/BMAirPassengers/lin_x64/BMAirPassengers.xpl` no X-Plane. Nesta execução, o SDK já estava disponível localmente e foi possível preparar o pacote nativo. Nenhum arquivo foi instalado no simulador.

## Resultados reais

- `npm run prepare:3d`: sucesso, usando g++ diretamente porque CMake não está disponível. Teste nativo de protocolo aprovado; cinco funções de entrada do plugin exportadas.
- SDK em `plugin/vendor/xpsdk`, repositório `https://github.com/X-Plane/xpsdk.git`, commit `ed88aed734106466436ba9efd9a87332fbd9808e`, sem alterações locais detectadas.
- `file plugin/build/BMAirPassengers/lin_x64/BMAirPassengers.xpl`: módulo ELF 64 bits, Linux x86_64.
- `ldd plugin/build/BMAirPassengers/lin_x64/BMAirPassengers.xpl`: dependências de sistema encontradas, incluindo `libcrypto.so.3` e `libstdc++.so.6`. As funções XPLM são fornecidas pelo simulador ao carregar o plugin.
- `bash plugin/scripts/test-renderer-mocks.sh`: passou; teste com SDK simulado, sem comprovação visual.
- `npm run check:3d`: `plugin_missing`, como esperado antes da instalação manual.

Pacote: `plugin/build/BMAirPassengers-linux-x86_64.tar.gz`. A pasta `plugin/build/BMAirPassengers/` já está pronta para cópia, com binário, OBJ8 próprio, textura, perfil e licenças. Não é necessário baixar outro modelo para testar o carregamento.

## Instalar no computador inspecionado

Feche o X-Plane. No terminal, na raiz do projeto BM Air, execute:

```bash
bash plugin/scripts/install.sh "/caminho/para/X-Plane 12" "plugin/build/BMAirPassengers" --install
```

O instalador recusa sobrescrever uma pasta existente. Não use `sudo`. Não altera a aeronave, peso, combustível, firewall ou bancos de carreira.

Reabra o simulador com o **C172 SP analógico**, reinicie o BM Air e execute:

```bash
npm run check:3d
```

Confira o BM Air Passengers no Plugin Admin e as mensagens `[BM Air]` em `Log.txt`. Em uma missão de passageiros com embarque registrado, habilite o 3D e selecione inicialmente **um** passageiro. Verifique o assento dianteiro direito pela câmera interna. A confirmação do plugin informa criação e posicionamento, mas a posição e visibilidade precisam ser conferidas no simulador.

Para uma prova sem missão, use o arquivo `proof.mode` e o roteiro no [README do plugin](../plugin/README.md), antes de iniciar um voo. Remova esse arquivo, com o simulador fechado, para voltar ao modo de integração com as missões.

Se o diagnóstico encontrar os arquivos, mas o plugin não carregar ou não confirmar, consulte as mensagens `[BM Air]` e erros de carregamento no `Log.txt`. O pacote requer X-Plane 12.4.4 ou superior e a variante exata do ACF descrita no perfil. A posição dos assentos ainda precisa de validação visual real.
