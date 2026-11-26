# Validação da primeira versão

Executada em 24/11/2026, no workspace do projeto, com Node.js v24.21.0 e npm 11.19.0.

## Resultados observados

| Comando / ação | Resultado real |
| --- | --- |
| Inspeção do workspace e busca de instruções | Pasta sem código ou instruções de repositório aplicáveis; projeto inicializado com package.json e lockfile |
| Leitura do Log.txt, DataRefs.txt, C172 ACF e apt.dat | Instalação 12.4.4-r2 identificada; nomes/unidades e três aeroportos confirmados em arquivos locais |
| Consulta à documentação oficial e ao AISWEB | Protocolo e coordenadas documentados em `sources.md` |
| `npm install --no-audit --no-fund` | Tentativa inicial interrompida por indisponibilidade de DNS/rede no sandbox |
| Instalação offline com cache local copiado para `/tmp/bm-air-npm-cache` | Nove pacotes instalados com sucesso, sem escrever no cache original |
| `npm ci --offline --cache /tmp/bm-air-npm-cache --no-audit --no-fund` | Reinstalação a partir do lockfile concluída: nove pacotes |
| `npm run build` | TypeScript compilado; cliente gerado com sete módulos, aproximadamente 593 KiB |
| `npm test` | **28 testes passaram, zero falhas**, incluindo build; última execução em aproximadamente 6,4 s, após corrigir o contador do painel |
| `node --check dist/app.js` | Sintaxe do bundle aprovada |
| `npm run check:xplane` | Falha explícita: `Integração real NÃO validada: fetch failed`; código de saída do diagnóstico 1 |
| `curl --max-time 3 -i http://127.0.0.1:8086/api/capabilities` | Conexão não estabelecida, curl código 7 |
| `npm start` | Impedido de abrir porta: `listen EPERM: operation not permitted 0.0.0.0:3000`; processo encerrado |
| Tentativa de navegador Chrome headless | Impedida pelo sandbox: `setsockopt: Operation not permitted`; nenhum teste visual ou screenshot produzido |

As dependências foram escolhidas entre versões disponíveis no cache local e fixadas no lockfile. Em uma máquina com rede normal, use `npm ci`. O cache temporário é apenas uma adaptação deste ambiente, não um requisito do produto.

Evidência de inspeção reproduzível:

```bash
python3 scripts/inspect-installation.py '/caminho/X-Plane 12'
```

A execução contra a instalação encontrada produziu [inspection.json](inspection.json). O script apenas lê arquivos.

## Reproduções determinísticas

Executado `npm run demo:replay -- CENÁRIO` para todos os seis cenários. Cada execução começa com contrato CE-002, Iguatu → Juazeiro do Norte, e saldo virtual de R$ 5.000,00 em SQLite em memória.

| Cenário | Situação final | Tempo em voo observado | Receita | Saldo final |
| --- | --- | ---: | ---: | ---: |
| `normal` | Concluída | 1765 s | R$ 512,64 | R$ 5.404,78 |
| `wrong-destination` | Em andamento | 3530 s | R$ 0,00 | R$ 5.000,00 |
| `pause` | Concluída após retomar | 1764 s | R$ 512,64 | R$ 5.404,84 |
| `disconnect` | Concluída após reconectar | 1764 s | R$ 512,64 | R$ 5.404,84 |
| `stale` | Concluída após dados válidos | 1764 s | R$ 512,64 | R$ 5.404,84 |
| `jump` | Em andamento, revisão obrigatória | 1766 s | R$ 0,00 | R$ 5.000,00 |

No voo normal, despesa operacional de R$ 107,86 e lucro de R$ 404,78. Os vinte segundos virtuais de interrupção não entram no tempo cobrado; um intervalo limítrofe também é descartado conservadoramente. No destino incorreto, a aeronave regressa por trajeto contínuo à origem. No salto, foi detectado deslocamento incompatível de aproximadamente 470,7 km em um segundo.

## Cobertura automatizada

- Ciclo completo com receita, despesa e pagamento único; novas amostras e tentativa repetida de liquidação não geram crédito adicional.
- Origem incorreta, tentativa de iniciar em voo e ausência de pausa conhecida bloqueiam o início.
- Oscilações rápidas entre solo e ar não confirmam decolagem.
- Destino incorreto e pouso fora do destino não concluem missão.
- Pausa, desconexão e telemetria antiga descartam intervalos de voo e interrompem o estacionamento contínuo. Dez segundos anteriores à interrupção não podem ser somados a cinco segundos posteriores.
- Velocidade exatamente igual a dois nós não é aceita.
- Saltos geram revisão persistente, inclusive após reinício/reposicionamento, e bloqueiam receita.
- Banco em disco preserva missão e tempo de voo; reinício exige retomada e novos quinze segundos de estacionamento.
- Falha forçada no lançamento de despesa reverte a transação inteira, sem deixar crédito ou conclusão parcial.
- Regras econômicas ficam congeladas no aceite; saldo inicial não é alterado após iniciar uma carreira.
- Uma missão ativa por banco; assentos e massa são verificados separadamente.
- Amostras repetidas e dados essenciais ausentes não avançam a decolagem.
- Handler HTTP real atende contratos, ações, configurações, extrato, eventos e arquivos do cliente, sem abrir sockets.
- Comando HTTP da reprodução demonstrativa percorre o fluxo e paga uma vez no banco de demonstração. Carreira permanece com saldo e contratos iniciais.
- Configuração inválida e mutação de outra origem são rejeitadas; não existe ação de pagamento ou reprodução na carreira.
- Adaptador descobre API e IDs novamente, lê somente por GET, trata nomes ausentes e não supõe v1 após 403. Essas respostas são mocks, não o simulador.

## Validação local pendente

1. Em um terminal normal do Mint, fora deste sandbox, executar `npm ci`, `npm run build` e `npm start`; abrir `http://localhost:3000` e verificar ausência de erros no console do navegador.
2. Percorrer Painel, Contratos, Meu voo, Histórico e Configurações, incluindo mensagens de erro e cancelamento. Conferir leitura e toque em tablet; testar rolagem de tabelas e teclado dos campos numéricos.
3. Carregar um voo no X-Plane instalado; executar `npm run check:xplane -- 127.0.0.1 8086`. Registrar versões anunciadas, IDs e valores reais. A existência do Log.txt não substitui esta etapa.
4. Validar no simulador posição, solo/ar, pausa, velocidade em nós e combustível em kg, inclusive com alterações manuais de combustível. Conferir raio dos pátios usados e perfil de massa do C172 carregado.
5. Em **Carreira**, executar um voo real completo origem → destino, estacionar por quinze segundos válidos e verificar receita/despesa e único crédito no extrato.
6. Repetir com pausa e perda de API; verificar suspensão e reconexão. Reiniciar apenas o BM Air durante uma missão, revalidar e retomar. Confirmar que pouso intermediário não paga.
7. Pelo tablet na mesma LAN, usar `http://IP-DO-PC:3000`. O tablet não deve precisar acessar a porta do X-Plane.

O servidor não ficou em execução porque a abertura da porta foi negada. **Os testes simulados e sem socket não comprovam integração real, renderização visual ou acesso pela LAN.** Nenhum arquivo do X-Plane nem configuração de firewall foi alterado.

## Atualização: leitura real enviada pelo usuário

Em 24/11/2026, às **19:29:21 UTC (16:29:21 em Fortaleza)**, o usuário executou `npm run check:xplane -- 127.0.0.1 8086` diretamente no terminal do Mint e enviou a saída nesta conversa. Essa execução externa ao sandbox confirmou uma leitura real:

- X-Plane reportou versão **12.4.4**, com APIs **v1, v2 e v3**; o diagnóstico usou **v3**.
- Os sete datarefs foram encontrados com IDs da sessão; `unavailable` estava vazio.
- Latitude **-6.055530512203163**, longitude **-39.24123925414697**.
- Velocidade no solo **37.08362 m/s (72,1 nós)**.
- `onGround: false`, `paused: false`, `replay: false`: amostra em voo, sem pausa nem replay.
- Combustível total **89.21424 kg**.

O relatório original mostrava `connected: false` e `lastUpdate: null` apesar de a leitura ter ocorrido. Foi identificado um erro no diagnóstico: ele consultava diretamente `discover()` e `poll()`, mas imprimia os indicadores do monitor contínuo, que só são atualizados por `start()`. O diagnóstico foi corrigido para apresentar o estado da leitura pontual, com `connected: true` e `lastUpdate` igual ao instante da amostra após sucesso. Uma falha de consulta continua sendo propagada, sem declarar sucesso.

Foram adicionados dois testes de regressão para o relatório pontual e sua falha de leitura. Os mocks desses testes validam a correção do diagnóstico; a evidência real é a saída fornecida pelo usuário.

Esta evidência confirma descoberta e leitura real **naquele instante**. Continuam pendentes o monitoramento contínuo pelo backend, o ciclo completo de missão real, a interface no navegador e o acesso pelo tablet. Não foi executada nenhuma ação de escrita no simulador nem tentado iniciar uma missão durante o voo já em andamento.


## Correção: tempo do painel durante voo sem missão iniciada

A inspeção somente leitura do banco da carreira encontrou CE-001 com `status: accepted`, `runtime.started: false` e `airSeconds: 0`. O painel calculava o total exclusivamente pela soma dos cronômetros das missões. Assim, uma conexão real durante um voo não iniciado como missão continuava mostrando zero.

Foi acrescentado um contador geral persistente em `flight_time`, alimentado pelo mesmo fluxo de telemetria do backend, independentemente do estado da missão. O painel mostra **Tempo de voo observado** e o motivo de suspensão. A tela de missão identifica seu próprio tempo e explica a exigência de início no solo da origem. Não houve alteração manual da missão ativa, do saldo ou do arquivo do simulador.

A migração mantém o total antigo uma única vez. O contador descarta intervalos sem observação, usa os bancos separados da carreira e da demonstração e não afeta receitas/despesas. Não há recuperação retroativa do tempo em voo que não foi observado.

`npm test` recompilou o aplicativo e aprovou **28 testes, zero falhas**. As sete novas verificações cobrem conexão já no ar sem missão; contrato aceito sem iniciar; pausa/replay/solo/desconexão/atrasos/dados ausentes; amostras repetidas e lacunas; persistência após reinício; migração com preservação do extrato; e o fluxo completo do adaptador até a resposta HTTP do painel, com pausa e reconexão. A reprodução demonstrativa também comprova que o tempo geral não é lançado na carreira real.

O teste de fluxo do backend usa respostas de API controladas. A correção ainda precisa ser aplicada ao processo em execução pelo usuário: reiniciar somente o BM Air e recarregar a página. As restrições deste sandbox continuam impedindo consultar o backend real ou renderizar a interface aqui.


## Etapa seguinte: embarque

Implementação e validação incremental registradas em [passenger-stage.md](passenger-stage.md). O build do aplicativo e **38 testes** passaram. O protocolo C++ e o adaptador com doubles explícitos também passaram. A compilação do plugin com SDK oficial e a prova visual no X-Plane permanecem pendentes por SDK/CMake ausentes e falta de acesso de execução/visualização. O recurso 3D fica desativado por padrão; manifesto e fluxo de embarque são utilizáveis sem ele.
