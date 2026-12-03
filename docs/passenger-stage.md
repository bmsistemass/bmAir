# Etapa de passageiros: implementação e resultado real

Entrega incremental em 24/11/2026. **Embarque implementado e testado. Prova 3D no simulador pendente.** O plugin é opcional, experimental e desativado por padrão. O pacote entregue contém fontes e modelos, sem `.xpl` compilado com o SDK oficial.

## Inspeção e decisão

Foram lidos README, documentação existente, cliente, testes e módulos de app, X-Plane, motor, SQLite e tipos compartilhados. Não foi encontrado AGENTS.md aplicável no projeto/ancestrais.

A instalação foi encontrada em:

```text
/caminho/para/X-Plane 12
```

`Log.txt` identifica **12.4.4-r2-e8642cec**, build 124419. O log da sessão registra carga da aeronave do usuário, índice 0, em `Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf`. A leitura de aeronave carregada pelo novo adaptador usa o recurso documentado `XPLMGetNthAircraftModel(0, ...)`; o backend também consulta o nome de dataref comprovado no arquivo local, `sim/aircraft/view/acf_relative_path` (byte[] no catálogo, `data` na Web API).

Inspeção do C172:

- Variante analógica exata e SHA-256 registrados em `plugin/profiles/c172-sp-1244.json`.
- Objetos locais de assentos dianteiros e traseiros foram examinados por limites geométricos; coordenadas do perfil são estimativas iniciais, ainda sem calibração visual.
- Há um objeto `objects/pilot/pilot.obj`, ocultado na câmera interna por `sim/graphics/view/view_is_external`; não foram encontrados personagens de passageiros com controle independente e documentado para reutilizar. O piloto original não foi modificado nem redistribuído.
- A biblioteca instalada `Resources/plugins/XPLM_64.so` exporta `XPLMCreateInstanceEx`, `XPLMInstanceSetCoordinateSpace`, `XPLMInstanceSetPosition` e `XPLMLoadObjectAsync`, entre outras. Isso comprova a existência dos símbolos no runtime, não uma execução bem-sucedida do plugin.

Foi escolhida somente a abordagem **B: plugin Linux com objeto próprio**, usando a associação nativa `xplm_CoordSpace_AircraftInterior` do SDK 4.4. Não foram desenvolvidos controle do piloto original ou cópia modificada da aeronave. A Web API permanece somente de leitura e não é apresentada como API de inserção de geometria.

Referências oficiais consultadas:

- [SDK](https://developer.x-plane.com/SDK/) e [downloads do SDK](https://developer.x-plane.com/sdk/plugin-sdk-downloads/).
- [XPLMInstance](https://developer.x-plane.com/sdk/XPLMInstance/) e [cabeçalho oficial atualizado](https://github.com/X-Plane/xpsdk/blob/master/CHeaders/XPLM/XPLMInstance.h).
- [Repositório oficial](https://github.com/X-Plane/xpsdk).
- [Identificação de aeronave](https://developer.x-plane.com/sdk/XPLMGetNthAircraftModel/), [carga assíncrona](https://developer.x-plane.com/sdk/XPLMLoadObjectAsync/) e [flight loop](https://developer.x-plane.com/sdk/XPLMCreateFlightLoop/).
- [Formato OBJ8](https://developer.x-plane.com/article/obj8-file-format-specification/).

O cabeçalho oficial do SDK descreve a instância no referencial do CG da aeronave, com X para a direita, Y para cima e Z para trás. O adaptador usa essas APIs e converte os deslocamentos específicos dos assentos. O comportamento real e a correção fina de CG/encaixe permanecem por validar.

## Implementação do jogo

- Tabelas adicionais `boarding` e `passenger_visual`, sem apagar ou recriar carreira, financeiro ou tempo geral de voo. Dados existentes de missões/economia não são reescritos para adicionar campos de embarque.
- Manifesto por missão, passageiros identificados, bagagem/massa congeladas no aceite e ocupação lógica de até seis assentos de passageiros, limitada ao perfil e ao peso da aeronave. Piloto reservado separadamente. A visualização 3D suporta três assentos do C172 compatível e cinco do Bonanza A36/A36 TN inspecionado, com encaixe do Bonanza ainda por conferir no simulador.
- Embarque exige missão aceita e ainda não iniciada, conexão, telemetria válida, ausência de pausa/replay, solo, velocidade abaixo de dois nós e proximidade da origem.
- Novas missões de passageiros exigem embarque antes de iniciar. Após o embarque, o motor registra a saída automaticamente ao observar a aeronave se movimentando a partir de 2 nós no solo da origem, dentro do raio configurado do aeroporto. O início manual permanece disponível. Estar parado após o embarque não marca saída; estar no destino não substitui a observação da saída na origem. Não há discriminação geométrica entre pista, pátio e taxiway. Missões antigas já iniciadas recebem manifesto legado sem bloquear seu progresso/retomada. Contratos antigos aceitos mas ainda não iniciados passam pelo embarque.
- Carga não gera manifesto de passageiros nem máscara de instâncias.
- Comandos HTTP incluem identificação da missão para impedir que uma tela antiga altere o manifesto de outra missão. Repetição não cria ocupantes ou lançamentos duplicados.
- Conclusão mantém os passageiros até desembarque explícito, no destino, no solo e parado. Pouso intermediário não permite desembarque. É preciso desembarcar antes de aceitar outra missão.
- Cancelamento marca remoção pendente na mesma transação financeira. Se houver telemetria válida de parada no solo, a remoção é registrada imediatamente; em voo/desconectado, a ocupação permanece até uma parada confirmada. Não existe novo pagamento ou cobrança por embarcar/desembarcar.
- Demo e carreira continuam com bancos separados. Demo não possui acesso ao controle do plugin real; a tentativa é rejeitada.
- Meu voo mostra manifesto, motivos dos botões indisponíveis, recurso 3D opcional e seu estado. O painel de passageiros permanece acessível após conclusão para permitir desembarque.

## Implementação visual e protocolo

O modelo original possui **488 triângulos**, cabeça/rosto, tronco, braços e pernas dobradas, sapatos e paleta própria. Formato OBJ8, licença **CC0-1.0**; código do plugin MIT. A imagem `plugin/assets/passenger-preview.png` foi renderizada da geometria própria com Pillow e inspecionada aqui; **não é captura do X-Plane**.

Protocolo UDP v1 em loopback, com nonce por execução do plugin, identidade persistente da carreira, revisão, missão, perfil, caminho/hash da aeronave, máscara de ocupação e limite visual. Datagramas fora de loopback, versão errada, IDs malformados, máscara inválida e revisão antiga são recusados pelos componentes apropriados. O plugin só aceita respostas da porta local configurada no código (39072).

O backend envia snapshots; a confirmação depende de ACK correspondente ao estado atual. O plugin conserva o último estado durante perda do backend. Recepção de snapshot não basta: o ACK é publicado após criação/posicionamento das instâncias. O texto de confirmação distingue isso de visibilidade observada.

O renderizador usa instâncias associadas ao avião, em flight loop após o modelo de voo. Rede, hash e leitura do marcador da prova ficam em thread de trabalho. Objetos são carregados pela API assíncrona do SDK. Troca de aeronave invalida a carga e limpa instâncias. Há tratamento de callback tardio, incluindo retenção do mapeamento do módulo Linux até o término do processo; esse ciclo ainda exige teste com o runtime real.

A prova isolada é ativada somente pela criação manual de `proof.mode` na pasta do plugin. Começa com um ocupante no dianteiro direito e não altera a carreira. O modo normal usa limite visual padrão de um; o limite de três é opcional e deve ser usado depois de verificar a prova. **Não foi afirmado que os três assentos foram validados visualmente.**

## Comandos executados e resultados

| Comando/inspeção | Resultado observado |
| --- | --- |
| Leitura de Log, ACF, OBJ8, Lua e DataRefs locais | Variante, arquivos, pesos de referência e nomes de controles/datarefs conferidos somente por leitura |
| `nm -D .../XPLM_64.so` | Símbolos de associação/criação de instâncias presentes |
| `python3 scripts/generate-passenger.py` | Modelo original OBJ8 e paleta PNG gerados |
| `python3 scripts/generate-plugin-profile.py` | Perfil C++ e identificadores TypeScript gerados do JSON |
| `python3 scripts/preview-passenger.py` | Prévia externa gerada e inspecionada; não usa simulador |
| `npm test` | Build TypeScript/cliente e **38 testes aprovados**, zero falhas |
| `bash plugin/scripts/test-core.sh` | Parser C++ compilado com g++17, warnings como erros, testes aprovados |
| `bash plugin/scripts/test-renderer-mocks.sh` | Adaptador compilado em executável de teste com doubles explícitos; associação, repetição, três assentos, remoção adiada e limpeza aprovadas em mocks |
| `bash plugin/scripts/build.sh` | Interrompido com código 1 porque `XPLANE_SDK`/SDK oficial não está disponível |
| `command -v cmake` | CMake não encontrado neste ambiente |
| Tentativa de consultar fonte oficial com curl | DNS indisponível no executor; as referências foram lidas pela ferramenta de navegação |
| `bash -n plugin/scripts/*.sh` | Sintaxe dos scripts aprovada; instalador/removedor não executados |
| `node --check dist/app.js` | Sintaxe do bundle aprovada |
| SHA-256 do ACF após o trabalho | Igual ao valor inspecionado inicialmente; original intacto |

Testes novos cobrem bloqueios de embarque, massa/assentos, carga, idempotência, reinício/migração legada, conclusão/desembarque/crédito único, adiamento de cancelamento, compatibilidade da aeronave, revisão/ACK e isolamento demo/carreira. A regressão anterior de tempo geral de voo, conexão, missões e economia também permanece coberta.

**Separação de evidências:** testes Node e C++ de protocolo passaram; o adaptador passou com doubles do SDK. Compilação com SDK oficial, carga no X-Plane, compatibilidade ABI e prova visual real **não foram realizadas**.

## Arquivos alterados/criados

- `server/store.ts`, `engine.ts`, `app.ts`: migrações, exigência de embarque, rotas e ligação da telemetria.
- `server/boarding.ts`: regras e persistência de embarque/desembarque.
- `server/passenger-plugin.ts`: protocolo local, snapshots e confirmação.
- `server/xplane.ts`: leitura opcional/documentada do caminho do ACF, mantendo GET e descoberta por conexão.
- `shared/model.ts`, `passengers.ts`, `aircraft-profile.ts`: tipos, manifesto, assentos e identidade da variante.
- `client/main.tsx`, `style.css`: manifesto, controles, motivos e diagnóstico 3D responsivos.
- `tests/boarding.test.ts`, testes HTTP, X-Plane e ajuste da regressão de tempo: cobertura incremental.
- `plugin/src/`, `profiles/`, `assets/`, `CMakeLists.txt`, `scripts/`, `tests/`, `LICENSE.txt`, `README.md`: código e ativos do protótipo opcional.
- `scripts/generate-passenger.py`, `generate-plugin-profile.py`, `preview-passenger.py`: geração reprodutível.
- README, documentação desta etapa e pacote de fontes em `artifacts/`.

## Pendências e roteiro curto

1. Disponibilizar CMake, ferramentas C++, libssl-dev e o SDK oficial 4.4 em um terminal normal do Mint. Compilar com `XPLANE_SDK=... bash plugin/scripts/build.sh`. Esta compilação é uma pendência concreta, não uma impossibilidade da abordagem.
2. Com X-Plane fechado, instalar manualmente o pacote nativo produzido ou usar o instalador explícito. Não instalar o pacote de fontes como se fosse um `.xpl`.
3. Ativar a prova isolada de um passageiro conforme `plugin/README.md`; conferir assento, escala, orientação, pés, painel e visão externa pelas janelas. Ajustar perfil se necessário e repetir a prova.
4. Voar com curvas, subida/descida e mudanças de coordenadas; confirmar estabilidade. Desativar/descarregar, trocar aeronave e retornar ao C172, confirmando ausência de instâncias antigas e limpeza correta.
5. Só depois ampliar para os assentos traseiros e verificar cada um. Remover o marcador da prova antes de integrar ao jogo.
6. No aplicativo atualizado, aceitar missão de passageiros, preparar manualmente o peso, embarcar parado na origem, iniciar, concluir e desembarcar. Confirmar instâncias pelo ACK e observação real. Testar perda/reinício do backend em voo, pouso intermediário e cancelamento com remoção adiada.

O aplicativo funciona com o 3D desativado enquanto essas verificações estão pendentes. Não foi alterado nenhum arquivo da instalação real, regra de firewall ou peso/combustível do simulador. Não foi demonstrada impossibilidade técnica; faltam ferramentas/SDK locais e acesso para prova visual real.
