# BM Air

Aplicativo pessoal de missões e carreira para X-Plane 12 no Linux Mint. Interface em português, React e TypeScript; backend Node.js; persistência SQLite nativa do Node. O backend serve o cliente e consulta o simulador. Nenhum plugin nativo é necessário para missões e embarque. Há um protótipo opcional de passageiros 3D, desativado por padrão e ainda sem prova visual no simulador.

Implementa contratos, início na origem, decolagem, acompanhamento, chegada e estacionamento, crédito único, despesa operacional, extrato, cancelamento e retomada após reinício. A malha inicial tem seis contratos entre SBFZ, SNIG e SBJU. Valores e capacidade de transporte são configuráveis.

Código aberto sob a [licença MIT](LICENSE). Os modelos e a paleta próprios do plugin usam [CC0-1.0](plugin/assets/LICENSE.txt). O X-Plane e seus recursos não são distribuídos com o projeto.

Repositório: [bmsistemass/bmAir](https://github.com/bmsistemass/bmAir). Relate problemas em [Issues](https://github.com/bmsistemass/bmAir/issues).

- [Guia de instalação](docs/installation.md): download, requisitos, configuração, primeiro uso, atualização e solução de problemas.
- [Como contribuir](CONTRIBUTING.md).
- [Preparação para publicar no GitHub](docs/github.md).

## Instalação e execução

Requisito: **Node.js 24 ou superior**, com npm. Não requer instalar um servidor SQLite ou compilador C++.

Baixe o código em **Code → Download ZIP** no [GitHub](https://github.com/bmsistemass/bmAir) e extraia, ou clone o repositório com Git:

```bash
git clone https://github.com/bmsistemass/bmAir.git
cd bmAir
```

Abra um terminal na pasta que contém `package.json`. O [guia completo](docs/installation.md) detalha esses passos. A instalação principal foi desenvolvida para Linux Mint; o plugin 3D opcional exige Linux x86_64.

Na pasta do projeto:

```bash
npm ci
npm run build
npm start
```

Abra **http://localhost:3000** no computador. O servidor usa `0.0.0.0:3000` para permitir acesso na rede local.

O cliente é compilado com TypeScript e um pequeno empacotador CommonJS para as dependências React fixadas no lockfile. Não depende de CDN, fontes externas ou internet durante o uso. `npm run dev` compila e inicia o servidor com reinício ao alterar sua saída JavaScript; após editar TypeScript ou CSS, rode `npm run build` novamente.

Configuração opcional do processo:

```bash
cp .env.example .env
```

Edite `.env` para mudar `HOST`, `PORT` ou `BM_DATA_DIR`. Host e porta **do X-Plane**, regras econômicas e perfil da aeronave são alterados pela tela **Configurações**, separadamente para carreira e demonstração. A conexão tenta novamente a cada três segundos após falhas.

### Acesso pelo tablet

1. Execute o BM Air no PC em que o X-Plane está instalado.
2. Conecte PC e tablet à mesma rede local.
3. Veja o IP local do PC nas configurações de rede do Mint ou com `hostname -I`.
4. No tablet, abra `http://IP-DO-PC:3000`, por exemplo `http://192.168.1.20:3000` se esse for o IP do seu PC.

O endereço `localhost` no tablet aponta para o próprio tablet. Todas as requisições do navegador usam a origem do BM Air; só o backend acessa o simulador. O aplicativo não altera o firewall. Se a rede bloquear acesso, confira manualmente as permissões da rede e da porta escolhida. Uso previsto em rede local confiável, sem autenticação e sem publicação na internet.

## Conexão e primeiro voo real

1. Inicie o X-Plane e carregue o **Cessna 172 SP** em um aeroporto de origem disponível.
2. No BM Air, selecione **Carreira**. Em Configurações, use inicialmente `127.0.0.1`, porta `8086`.
3. Verifique a política de tráfego nas configurações de rede do simulador. Tráfego desativado pode produzir HTTP 403. Se iniciou o X-Plane com `--web_server_port=...`, use a mesma porta no BM Air. Não é necessário expor a API do simulador ao tablet.
4. Use **Reconectar**. A tela de diagnóstico apresenta versão reportada, API, IDs descobertos e dados indisponíveis.
5. Aceite um contrato. Em missão de passageiros, use o manifesto e clique em **Embarcar**, parado no solo da origem e com telemetria válida. Configure no simulador o piloto, os passageiros/carga e o combustível mostrados no pré-voo. O aplicativo apenas lê o X-Plane.
6. No solo, a até 2 km da origem, clique em **Validar origem e iniciar**.
7. Decole e voe ao destino. A decolagem exige três segundos consecutivos observados em voo, e a chegada exige pelo menos dez segundos de voo registrado.
8. No destino, permaneça no solo a menos de dois nós por 15 segundos consecutivos válidos. O pagamento é automático. Em missão de passageiros, use **Desembarcar** para liberar a ocupação antes de aceitar outro contrato. Consulte o Histórico para receita, despesa e lucro.

O raio padrão de 2 km é configurável. O tempo de operação cobrado é o tempo em voo observado, em segundos de relógio do backend, sem pausa e sem intervalos perdidos. Não é o cronômetro interno do X-Plane e não recebe multiplicador de aceleração do simulador.

Após reiniciar o backend, selecione a mesma carreira. A missão permanece ativa; clique em **Revalidar e retomar** após obter telemetria atual. O estacionamento e a confirmação de decolagem incompleta recomeçam do zero. Se ainda não havia decolagem confirmada, é obrigatório retomar no solo da origem. Um reposicionamento suspeito mantém a missão em revisão.

Se uma versão anterior registrou um falso salto após fechar e restaurar o simulador, o BM Air verifica o histórico para reconhecer especificamente o erro do limite de 30 segundos. Quando recuperável, a tela oferece **Revalidar e retomar**, preservando o tempo de voo já observado. Reinicie somente o BM Air com esta atualização (`npm run build` e `npm start`), atualize a página e revalide com o simulador conectado e sem pausa. Se já chegou, permaneça parado no solo do destino, dentro do raio e abaixo de dois nós, por mais 15 segundos de telemetria válida. A conclusão usa a transação normal de pagamento único. Não é necessário cancelar nem refazer a missão. Veja o [relatório da correção e do ensaio em cópia da carreira](docs/resume-review-fix.md).

### Descoberta e leitura

A integração segue a [documentação oficial da Web API](https://developer.x-plane.com/article/x-plane-web-api/). Consulta capacidades e escolhe uma versão conhecida que o servidor realmente anuncia. Somente se o recurso de capacidades responder 404/405, tenta comprovar a API v1 pela consulta de datarefs. Não presume a versão pela versão do executável. Descobre IDs por nome em cada conexão e nunca os grava como configuração permanente.

A leitura usa GET REST, a cada aproximadamente 500 ms, com timeout de 1,2 s por requisição. Não envia comandos, PATCH, peso ou combustível. Valores ausentes ou inválidos viram `null`, nunca zero. Latitude, longitude, velocidade, estado no solo e pausa são essenciais; sem eles o voo não progride. Combustível e replay são lidos quando disponíveis. A idade máxima padrão da amostra é 2,5 s. O último instante de leitura permanece visível durante uma desconexão.

Diagnóstico reproduzível, com o simulador carregado:

```bash
npm run check:xplane -- 127.0.0.1 8086
```

Exibe capacidades, IDs e uma amostra, ou termina com código 1 se não puder validar. O script não escreve no simulador.

## Embarque e passageiros 3D opcionais

Meu voo apresenta o manifesto com pessoas, bagagem, massa e assentos. O embarque exige missão aceita, origem, solo, velocidade inferior a dois nós, ausência de pausa/replay e dados válidos. Novas missões de passageiros exigem embarque antes de iniciar; missões legadas já iniciadas mantêm seu progresso. O piloto ocupa o dianteiro esquerdo e até três passageiros usam os demais assentos. Missões de carga não geram personagens.

Após concluir e estacionar no destino, clique em **Desembarcar**. Pouso intermediário não desembarca automaticamente. Cancelamento parado no solo remove a ocupação; em voo ou sem dados confiáveis a remoção fica pendente até uma parada confirmada. Embarque e desembarque não criam receita ou despesa adicional. Peso, combustível e balanceamento continuam sendo preparados manualmente.

As migrações acrescentam tabelas sem apagar os bancos. Reinicie o backend após atualizar (`Ctrl+C`, `npm run build`, `npm start`) e recarregue a página. Não remova o banco para instalar esta etapa.

**3D ainda experimental:** modelo próprio OBJ8/CC0 e plugin C++ opcional, com associação documentada ao interior da variante analógica exata do C172 SP. Em 25/11 foi compilado com sucesso usando os cabeçalhos oficiais do SDK, gerando `plugin/build/BMAirPassengers-linux-x86_64.tar.gz`. Ainda falta instalar manualmente e realizar a prova visual no X-Plane. O recurso permanece **desativado por padrão**. Manifesto e missões funcionam normalmente sem ele. O pacote em `artifacts/BMAirPassengers-source-experimental.tar.gz` contém apenas fontes; o pacote nativo fica em `plugin/build/`.

Em Meu voo, ativar o 3D passa a aguardar o plugin; o envio de estado não é uma confirmação. “Confirmado pelo plugin” exige ACK da revisão, missão, aeronave e assentos esperados, e ainda requer conferência visual no simulador. O limite inicial é um ocupante. O limite de três deve ser usado após verificar a prova. Variante desconhecida mantém o manifesto e informa incompatibilidade. Demo nunca controla o plugin real.

O canal opcional usa somente UDP loopback `127.0.0.1:39072`; o tablet continua acessando apenas o backend HTTP. Nenhum instalador ou regra de firewall foi executado. Compilação, instalação e remoção manuais, prova inicial e limitações estão no [README do protótipo](plugin/README.md). Arquivos, resultados e pendências estão no [relatório desta etapa](docs/passenger-stage.md).

### Diagnóstico quando os personagens não aparecem

Execute `npm run check:3d`. O embarque e a preferência 3D no aplicativo não instalam o módulo nativo. Após a instalação foram corrigidas a dependência `libcrypto.so.3` e uma comparação incorreta da versão do X-Plane na inicialização. O diagnóstico mostra tanto erros de bibliotecas quanto recusas em XPluginStart. Veja o [comando de atualização com backup](docs/3d-version-fix-2026-11-25.md).

Após a confirmação de que o boneco apareceu, o visual passou a preferir o personagem detalhado que já acompanha o C172, carregado diretamente da instalação. O modelo simples continua como fallback. Veja os [detalhes e a atualização da aparência](docs/3d-native-character-2026-11-25.md).

O encaixe do personagem original foi confirmado pelo usuário. A revisão seguinte oferece [três aparências estáveis por missão](docs/3d-passenger-variations-2026-11-25.md), usando outros personagens instalados para variar roupa, cabelo, rosto e acessórios entre os passageiros.

`npm run prepare:3d` busca as fontes do SDK oficial e compila o plugin sem depender obrigatoriamente do CMake. A instalação continua sendo explícita e manual, com o simulador fechado. A revisão também adiciona importador de GLB sentado/CC0 para OBJ8; a tentativa de download externo foi bloqueada pelo DNS deste ambiente. Veja [o diagnóstico e os comandos completos](docs/3d-diagnosis-2026-11-25.md). Nenhuma prova visual real foi declarada.

O SDK passou a estar disponível e a compilação nativa foi concluída. Para instalar o pacote gerado no caminho real encontrado, veja [os comandos e resultados da compilação](docs/3d-native-build-2026-11-25.md).

## Tempo de voo no painel e na missão

O painel mostra **Tempo de voo observado**, acumulado automaticamente enquanto o backend recebe amostras válidas da aeronave em voo, com ou sem missão aceita/iniciada. Se você abrir o BM Air depois da decolagem, a contagem começa nas primeiras amostras recebidas. O total fica salvo no banco de cada ambiente, separadamente. Pausa, replay conhecido, desconexão, telemetria atrasada e dados essenciais ausentes interrompem a contagem; períodos anteriores à conexão ou durante uma interrupção não são estimados.

Na tela **Meu voo**, **Tempo de voo da missão** depende de validar o início no solo da origem. Aceitar o contrato não inicia esse cronômetro. A tela explica essa condição quando a missão ainda não começou. Esse tempo é usado nas regras de chegada e no custo operacional. O contador geral do painel não inicia missões nem gera pagamentos ou despesas.

**Hora de saída** é registrada ao usar **Validar origem e iniciar**, com telemetria válida no solo da origem. **Hora de chegada** é registrada automaticamente na amostra que confirma os 15 segundos de estacionamento no destino e conclui a missão. Os horários aparecem em **Meu voo** (inclusive no resumo da última missão) e no **Histórico**, com data e segundos no fuso local do navegador. Na carreira, usam o relógio de observação do backend; na demonstração, usam o relógio virtual da reprodução. Ficam salvos após reinício e a retomada preserva a saída original. Cancelamentos não registram chegada; missões antigas sem esses dados mostram **Não registrado**, sem estimar horários passados.

A atualização cria automaticamente a tabela do contador geral. Em bancos anteriores, preserva uma única vez o tempo de missões que o painel já exibia. O intervalo em que o backend ficou parado não é somado após reinício.

Depois de atualizar os arquivos, reinicie o processo do BM Air (`Ctrl+C` no terminal e `npm start`) e recarregue a página. Isso aplica a nova contagem sem precisar reiniciar o simulador.

## Demonstração e testes reproduzíveis

Selecione **Demo** no menu. Aceite um contrato, clique em **Preparar telemetria na origem**, depois **Validar origem e iniciar**. No Laboratório de voo, escolha um cenário e clique em **Reproduzir voo**. A reprodução é acelerada, com um segundo virtual por amostra; o mesmo motor de validação processa todas as amostras. O botão de pausa suspende a reprodução. Para experimentar outro cenário, cancele e aceite outro contrato.

A demonstração usa `data/demo.sqlite`; a carreira usa `data/career.sqlite`. Não há endpoint para injetar telemetria ou executar cenários na carreira. Trocar o ambiente na interface não cancela uma missão nem interrompe a outra carreira. Para recriar **apenas a demonstração**, pare o servidor e remova `data/demo.sqlite`, `data/demo.sqlite-wal` e `data/demo.sqlite-shm`, se existirem. A malha contém seis contratos consumíveis nesta versão.

Testes automatizados e cenários independentes da interface:

```bash
npm test
npm run demo:replay -- normal
npm run demo:replay -- wrong-destination
npm run demo:replay -- pause
npm run demo:replay -- disconnect
npm run demo:replay -- stale
npm run demo:replay -- jump
```

A CLI usa SQLite em memória, sem tocar em nenhum dos dois bancos do aplicativo. Os testes verificam o handler HTTP sem abrir sockets, o ciclo de missão, origem e destino incorretos, ruído no estado no solo, velocidade limite, pausa, perda de conexão, telemetria atrasada, reinício com banco em disco, tentativa de crédito duplicado, rollback e isolamento entre bancos. A reprodução HTTP acelerada também é testada com relógio controlado. Mocks de API comprovam o contrato do adaptador, **não a integração com o X-Plane real**.

## Perfil e economia

O perfil separa assentos de peso: são quatro assentos totais, com um reservado ao piloto; passageiros têm massa e bagagem próprias. Carga, combustível e piloto entram no peso máximo planejado. O aceite bloqueia transporte que exceda assentos, limite de carga ou peso máximo. Se o combustível estiver disponível, o início também verifica o peso com o combustível observado.

O perfil inicial deriva dos pesos do C172 SP instalado, convertidos de libras para kg; os demais limites são escolhas configuráveis de planejamento do jogo. Veja [fontes e evidências](docs/sources.md). O jogador deve conferir balanceamento, distribuição e demais limites manualmente; o BM Air não certifica peso e balanceamento nem certifica automaticamente o peso/variante. O recurso 3D verifica separadamente a identidade exata da aeronave suportada.

Regras fictícias iniciais:

| Regra | Valor |
| --- | ---: |
| Saldo inicial | R$ 5.000,00 |
| Parcela fixa por contrato | R$ 180,00 |
| Distância em linha geodésica | R$ 2,50/km |
| Transporte de passageiro | R$ 90,00/pessoa |
| Transporte de carga | R$ 2,00/kg |
| Operação por tempo em voo observado | R$ 220,00/h |

Receita = fixa + distância × valor/km + passageiros × valor/pessoa + carga × valor/kg. Despesa = segundos observados em voo / 3600 × custo/hora. Lucro = receita − despesa. Valores são arredondados uma vez para centavos inteiros. A distância usa Haversine entre as referências dos aeroportos, não o trajeto voado.

As regras, o pagamento e o transporte ficam congelados no aceite. Alterações posteriores valem para contratos futuros. O saldo inicial só pode ser alterado antes do primeiro contrato. O cancelamento não gera receita, mas lança a despesa do tempo já observado.

Conclusão, receita e custo são gravados na mesma transação `BEGIN IMMEDIATE`. Um índice limita a carreira a uma missão ativa; outro impede lançamentos repetidos da mesma espécie para a mesma missão. Uma missão terminal não pode ser liquidada novamente. Uma falha no lançamento reverte a conclusão e os créditos. SQLite usa WAL e mantém também o registro de eventos da missão.

Para backup, pare o backend e copie a pasta `data/`. Não apague o banco da carreira para corrigir uma conexão.

## Limitações da validação

- É uma validação de jogo por amostras, sem mecanismo antifraude. Não reconhece pista, portão, freio de estacionamento, motor desligado, colisão ou modelo de aeronave. O estacionamento significa apenas estar no solo, no raio e abaixo do limite de velocidade.
- As leituras REST são próximas no tempo, mas não formam uma fotografia atômica do simulador. Movimentos/pausas muito curtos entre consultas podem não ser observados.
- Pausa, replay conhecido, dados essenciais ausentes, dados atrasados e falha de conexão quebram os contadores contínuos. Intervalos sem observação não recebem tempo retroativo. Pousar em outro aeroporto não conclui a missão; é possível seguir ao destino.
- A detecção de salto compara deslocamento com `limite de velocidade × intervalo real entre posições + 150 m`, inclusive na retomada. O padrão de 100 m/s é um limite conservador de jogo, não uma especificação do C172. Intervalos sem telemetria não recebem tempo retroativo. Após uma ausência longa, essa comparação não comprova o trajeto nem distingue restauração de voo e reposicionamento plausível.
- Saltos incompatíveis geram revisão persistente e bloqueiam pagamento automático. O histórico permite recuperar especificamente falsos alertas antigos causados pelo limite indevido de 30 s, mediante retomada explícita com telemetria válida. Alertas sem evidência suficiente permanecem bloqueados; não há aprovação manual genérica de crédito.
- Combustível indisponível não bloqueia o voo; nesse caso só há validação do peso planejado. Não há cálculo automático de autonomia ou balanceamento. Não é uma ferramenta de navegação ou de operação de aeronaves reais.

## Estrutura e estado da entrega

| Arquivos | Responsabilidade |
| --- | --- |
| `server/app.ts`, `index.ts` | API HTTP, dois ambientes e serviço local |
| `server/xplane.ts` | Descoberta e leitura do X-Plane |
| `server/engine.ts`, `store.ts`, `flight-clock.ts` | Validação, tempo geral observado, persistência e transações |
| `server/airports.ts`, `config.ts`, `demo.ts` | Dados de origem, configuração e cenários |
| `shared/model.ts` | Tipos, regras iniciais e cálculo de distância |
| `client/` | Interface responsiva em português, sem recursos externos |
| `tests/` | Testes de missão, HTTP e adaptador |
| `scripts/` | Build, diagnóstico, reprodução e inspeção local |
| `docs/` | Fontes, evidências e relatório de validação |

Consulte [o relatório de validação](docs/validation.md) para comandos executados, resultados reais e roteiro pendente. A instalação foi localizada e seus arquivos foram lidos. Uma execução do diagnóstico enviada pelo usuário confirmou descoberta e leitura real pela API v3 do X-Plane 12.4.4. Este sandbox bloqueou as consultas de rede, a abertura da porta HTTP e a execução do navegador. Continuam pendentes o monitoramento contínuo pelo backend, a validação visual, o acesso pelo tablet e o voo real completo. Nenhum arquivo do X-Plane ou regra de firewall foi alterado.

Sem multiplayer, compra de aeronaves ou financiamento. Passageiros 3D são um protótipo opcional com validação real pendente; não constituem requisito para usar a carreira.
