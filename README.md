# BM Air

Aplicativo pessoal de missões e carreira para X-Plane 12 no Linux Mint. Interface em português, React e TypeScript; backend Node.js; persistência SQLite nativa do Node. O backend serve o cliente e consulta o simulador. Nenhum plugin nativo é necessário para missões e embarque. Há um protótipo opcional de passageiros 3D, desativado por padrão e ainda sem prova visual no simulador.

Implementa contratos, início na origem, decolagem, acompanhamento, chegada e estacionamento, crédito único, despesa operacional, extrato, cancelamento e retomada após reinício. A malha regional conecta sete aeroportos do Ceará e mantém até 12 contratos disponíveis, com reposição automática após conclusão ou cancelamento. Valores e capacidade de transporte são configuráveis.

Código aberto sob a [licença MIT](LICENSE). Os modelos e a paleta próprios do plugin usam [CC0-1.0](plugin/assets/LICENSE.txt). O X-Plane e seus recursos não são distribuídos com o projeto.

Há também um [plugin experimental de caminhada em primeira pessoa](walkaround/README.md) para X-Plane 12 no Linux: menu **Plugins → BM Air - Caminhada**, WASD para andar e retorno ao cockpit. Prepare o pacote com `npm run prepare:walkaround` e instale com o simulador fechado. Ainda exige validação visual no jogo.

O [plugin de missões BMAirMissions](missions-plugin/README.md) abre uma central compacta e a interface completa dentro do X-Plane 12.4.4+, usando o navegador integrado do SDK. Mantém a mesma carreira do tablet e do navegador; o servidor BM Air continua necessário. Compile com `npm run prepare:missions` e use **Plugins → BM Air - Missoes** após instalar. O painel compacto também pode ser acessado em `/cockpit`.

Repositório: [bmsistemass/bmAir](https://github.com/bmsistemass/bmAir). Relate problemas em [Issues](https://github.com/bmsistemass/bmAir/issues).

- [Guia de instalação](docs/installation.md): download, requisitos, configuração, primeiro uso, atualização e solução de problemas.
- [Níveis, base e categorias de missão](docs/career.md).
- [Horários, tolerância de 30 minutos e perdas por atraso](docs/schedules.md).
- [Operação completa: conexões, frota, avaliações, demanda e conquistas](docs/operations.md).
- [Plano das oito melhorias](docs/roadmap.md).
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

## Evolução da carreira

A aba **Carreira** reúne XP, cinco níveis de piloto, reputação e categorias liberadas. Missões antigas também contam para a progressão, sem refazer pagamentos. Defina uma base para ativar a continuidade da localização da aeronave: após cada chegada, aceite ofertas naquele aeroporto ou faça um voo de reposicionamento, sem receita e com custo operacional.

Após um voo livre, o aeroporto da carreira e da aeronave selecionada também acompanha o simulador: permaneça 15 segundos parado, abaixo de dois nós, em um aeroporto da malha, conectado e sem pausa/replay. A sincronização exige base definida, nenhuma missão ou sequência ativa e passageiros desembarcados; também funciona ao reconectar já estacionado. Voos livres somam horas e desgaste, sem gerar pagamentos ou XP; em aeronaves alugadas, também geram aluguel por horas e abatem o mínimo diário. Veja as [condições completas](docs/career.md#localização-após-voo-livre).

Além de táxi aéreo e carga leve, há abastecimento regional, travessias panorâmicas curtas, encomendas expressas com bônus por prazo de voo observado e transporte executivo. Categorias avançadas exigem nível e reputação. Contratos aceitos mantêm as condições fixadas no aceite; uma encomenda expressa atrasada conserva a tarifa base e perde o bônus.

As [regras completas e a migração](docs/career.md) descrevem o funcionamento. As oito etapas do [plano de melhorias](docs/roadmap.md) estão implementadas. No menu **Operação**, aceite contratos com dois ou três trechos e bônus de 15%, compre aeronaves ou use a aba **Aluguel de aeronaves** para buscar e comparar todos os modelos encontrados na pasta Aircraft do X-Plane, incluindo o Beechcraft Bonanza A36 e sua variante Turbo Normalized, com taxa inicial, tarifa por hora própria de cada modelo e mínimo de 3 h por dia reservado no calendário do jogo, inclusive parada. As horas voadas abatem o mínimo; só o complemento restante é rateado entre os voos do dia. A tarifa contratada fica salva no exemplar. Acompanhe manutenção por horas observadas, consulte a demanda de seis horas e veja suas conquistas. Em **Meu voo → Custos do voo**, acompanhe as horas observadas e os custos separados de operação, aluguel por horas, complemento do mínimo diário rateado e multas, já incluídos na despesa total e no lucro. O histórico conserva o detalhamento do extrato mesmo após devolver o aluguel. O histórico mostra avaliações de pouso e conforto quando há telemetria suficiente. Consulte [as regras e os limites](docs/operations.md).

O manifesto e a geração de contratos aceitam **até 6 passageiros**, com um assento separado para o piloto e validação de peso e combustível. Em Configurações, 7 assentos totais permitem esse limite; o Bonanza A36 começa com 6 assentos totais (até 5 passageiros, sujeitos ao peso). Após selecionar uma aeronave ou ajustar seu perfil, use **Renovar ofertas** no quadro de contratos para gerar missões com a capacidade atual. O 3D suporta até três passageiros no C172 analógico e até cinco no Bonanza A36/A36 TN inspecionados, sem ocupar o assento do piloto.

Em **Operação → Frota**, venda aeronaves próprias por 80% do preço de catálogo ou escolha **Vender atual e comprar** para usar a venda no pagamento da nova. A troca mostra os valores antes da confirmação e seleciona a nova aeronave automaticamente; funciona também com uma única aeronave na frota. Compra e venda são gravadas juntas, com reversão integral em caso de falha. As mesmas opções estão disponíveis na aba **Frota** do painel compacto do cockpit.

## Programação e atrasos

Os contratos mostram saída e chegada previstas na **hora local do X-Plane**. Meu voo e Histórico comparam esses horários com os registros de saída e chegada do jogo. O embarque pode ocorrer antecipadamente. Os horários são fixados no aceite e os contratos novos têm **30 minutos de tolerância no jogo**, além da espera aeroportuária registrada e observada no solo. Conecte o simulador e aguarde a leitura do relógio antes de aceitar novos contratos.

Atrasos que ultrapassam essa margem geram multa de 5% da tarifa base e perda de 10 XP acumulados por bloco iniciado de cinco minutos, até 50% e 100 XP. A missão penalizada não concede XP de conclusão. As perdas são transacionais e únicas; contratos antigos não recebem penalidades retroativas. Consulte [o guia de horários e espera aeroportuária](docs/schedules.md), incluindo os limites ajustados por aeroporto e as regras de sequências.

## Missões e novas conexões

A malha inclui Fortaleza (SBFZ), Iguatu (SNIG), Juazeiro do Norte (SBJU), Aracati (SBAC), Cruz/Jericoacoara (SBJE), Crateús (SNWS) e Camocim (SNWC). O gerador combina origens e destinos diferentes em trechos de 35 a 450 km, alternando passageiros e carga leve. Prioriza a distribuição entre origens e conexões menos usadas, com variação de distâncias e quantidades. A quantidade de passageiros e carga de cada nova oferta respeita os assentos, o combustível planejado e os limites de peso configurados no momento da geração. A demanda do destino influencia novas conexões e tarifas; valores e condições ficam fixados ao aceitar.

O backend mantém até **12 contratos disponíveis**, gerando novas missões automaticamente após aceite, expiração, conclusão ou cancelamento. Novos contratos recebem novos IDs; voos já aceitos conservam seus registros, pagamentos e despesas. A reposição ocorre separadamente em Carreira e Demo, sem alterar saldo, horas observadas ou uma missão ativa. Se o perfil não comportar nenhum passageiro nem 1 kg de carga, ajuste os pesos em Configurações para permitir a geração. Ofertas já existentes continuam sujeitas à validação de capacidade no aceite.

### Expiração e renovação automática

Cada oferta avulsa tem um prazo de aceite persistido e uma programação fixa desde a publicação. Ela expira ao atingir esse prazo ou a saída prevista, o que ocorrer primeiro. Atualizar a página ou reiniciar o BM Air não estende a validade. Os cartões mostram **Aceitar até** e os minutos restantes.

| Categoria | Prazo máximo para aceitar |
| --- | --- |
| Encomenda expressa | 45 minutos |
| Transporte executivo | 60 minutos |
| Táxi aéreo | 90 minutos |
| Carga leve / voo panorâmico | 120 minutos |
| Abastecimento regional | 180 minutos |

Os prazos da carreira seguem a **hora do X-Plane**; Demo usa seu relógio virtual. Com o backend aberto, uma verificação a cada cinco segundos renova o quadro mesmo sem navegador conectado. O aceite também verifica o vencimento, impedindo usar uma oferta antiga na tela. Sem relógio válido, com desconexão ou durante replay, a renovação da carreira aguarda. A pausa não consome validade enquanto o relógio do jogo fica parado. Ao reconectar, o quadro é reconciliado com a hora atual do simulador, sem gerar lotes intermediários das horas perdidas.

Em **Contratos → Renovar ofertas**, é possível substituir imediatamente todas as ofertas ainda disponíveis. As encerradas ficam no resumo **Ofertas encerradas**, com o motivo, fora do histórico dos seus voos. Expirar ou substituir uma oferta não gera multa, custo ou perda de XP. Uma missão já aceita, uma sequência reservada ou passageiros embarcados não são expirados por essa renovação; continuam sujeitos às condições contratadas. A expiração e a geração do lote são gravadas juntas: se a geração falhar, as ofertas anteriores são preservadas e o backend tenta novamente.

Na tela **Contratos**, filtre por origem e por transporte. O mapa do painel mostra os sete aeroportos e o trecho selecionado. A existência desses aeroportos no cenário instalado precisa ser conferida no X-Plane; os novos pontos usam coordenadas oficiais e não foram verificados visualmente no simulador. Fontes em [aeroportos](docs/sources.md#aeroportos).

Para aplicar em uma carreira antiga, pare o BM Air, execute `npm run build`, inicie com `npm start` e recarregue a página. Os novos contratos são acrescentados automaticamente, inclusive se as seis missões originais já terminaram. Preserve a pasta de dados; não é necessário recriar o banco.

Também é possível acrescentar ofertas ao banco existente sem reinicializar uma missão ativa. Após compilar, execute:

```bash
npm run missions:refresh
# Para o banco de demonstração:
npm run missions:refresh -- demo
```

O comando segue `BM_DATA_DIR`, cria uma cópia SQLite consistente em `data/backups/` (ou `BM_DATA_DIR/backups/`), migra a progressão e as categorias de ofertas antigas e insere os contratos necessários para completar 12 disponíveis. Contratos aceitos e voos históricos mantêm seus registros. A reposição contínua após cada voo exige que o servidor esteja executando a versão atualizada.


## Conexão e primeiro voo real

1. Inicie o X-Plane e carregue o **Cessna 172 SP** em um aeroporto de origem disponível.
2. No BM Air, selecione **Carreira**. Em Configurações, use inicialmente `127.0.0.1`, porta `8086`.
3. Verifique a política de tráfego nas configurações de rede do simulador. Tráfego desativado pode produzir HTTP 403. Se iniciou o X-Plane com `--web_server_port=...`, use a mesma porta no BM Air. Não é necessário expor a API do simulador ao tablet.
4. Use **Reconectar**. A tela de diagnóstico apresenta versão reportada, API, IDs descobertos e dados indisponíveis.
5. Aceite um contrato. Em missão de passageiros, use o manifesto e clique em **Embarcar**, parado no solo da origem e com telemetria válida. Configure no simulador o piloto, os passageiros/carga e o combustível mostrados no pré-voo. O aplicativo apenas lê o X-Plane.
6. Após o embarque, comece o táxi no solo a até 2 km da origem. Ao atingir 2 nós, o BM Air registra a saída automaticamente, sem exigir outro clique. Em missões de carga ou reposicionamento, use **Validar origem e iniciar**; o início manual também continua disponível para passageiros.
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

Meu voo apresenta o manifesto com pessoas, bagagem, massa e assentos. O embarque exige missão aceita, origem, solo, velocidade inferior a dois nós, ausência de pausa/replay e dados válidos. Novas missões de passageiros exigem embarque antes de iniciar. O embarque habilita a saída automática, registrada ao observar movimento a partir de 2 nós no solo da origem; missões legadas já iniciadas mantêm seu progresso. O piloto tem assento reservado. O manifesto suporta até três passageiros no perfil do C172 e até cinco no Baron, conforme peso e combustível planejados; o 3D continua limitado aos três assentos do C172. Missões de carga não geram personagens.

Após concluir e estacionar no destino, clique em **Desembarcar**. Pouso intermediário não desembarca automaticamente. Cancelamento parado no solo remove a ocupação; em voo ou sem dados confiáveis a remoção fica pendente até uma parada confirmada. Embarque e desembarque não criam receita ou despesa adicional. Peso, combustível e balanceamento continuam sendo preparados manualmente.

As migrações acrescentam tabelas sem apagar os bancos. Reinicie o backend após atualizar (`Ctrl+C`, `npm run build`, `npm start`) e recarregue a página. Não remova o banco para instalar esta etapa.

**3D ainda experimental:** modelo próprio OBJ8/CC0 e plugin C++ opcional, com associação documentada ao interior da variante analógica exata do C172 SP. Em 25/11 foi compilado com sucesso usando os cabeçalhos oficiais do SDK, gerando `plugin/build/BMAirPassengers-linux-x86_64.tar.gz`. Ainda falta instalar manualmente e realizar a prova visual no X-Plane. O recurso permanece **desativado por padrão**. Manifesto e missões funcionam normalmente sem ele. O pacote em `artifacts/BMAirPassengers-source-experimental.tar.gz` contém apenas fontes; o pacote nativo fica em `plugin/build/`.

Em Meu voo, ativar o 3D passa a aguardar o plugin; o envio de estado não é uma confirmação. “Confirmado pelo plugin” exige ACK da revisão, missão, aeronave e assentos esperados, e ainda requer conferência visual no simulador. O limite inicial é um ocupante. Os limites de três ou cinco (Bonanza) devem ser usados após verificar a prova de um passageiro. Variante desconhecida mantém o manifesto e informa incompatibilidade. Demo nunca controla o plugin real.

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

**Hora de saída** é registrada automaticamente no primeiro movimento observado a partir de 2 nós no solo da origem, após o embarque, ou ao usar o início manual. Embarcar parado habilita o acompanhamento, mas ainda não registra saída ou chegada. A identificação usa o raio configurado do aeroporto (padrão de 2 km), sem distinguir geometricamente a pista da taxiway. Aeronave, peso e relógio do simulador são validados; eventuais impedimentos aparecem em **Meu voo**. **Hora de chegada** é registrada automaticamente na amostra que confirma os 15 segundos de estacionamento no destino e conclui a missão. Em novos contratos da carreira, saída, chegada, programação e atrasos usam a **hora local do X-Plane**, lida de `sim/time/local_time_sec` e `sim/time/local_date_days`. A interface mostra dia/mês e segundos, com indicação **X-Plane**, sem converter para o fuso do computador ou tablet. Como esses dados não fornecem ano, o aplicativo não exibe um ano inventado. Na demonstração, os horários usam o relógio virtual da reprodução. Ficam salvos após reinício e a retomada preserva a saída original. Cancelamentos não registram chegada. Histórico e contratos já aceitos conservam seus horários e regras anteriores, identificados como registros anteriores; missões antigas sem horários mostram **Não registrado**.

O relógio real do backend continua verificando a idade da telemetria e os períodos observados de voo, decolagem e estacionamento. Pausar o simulador não faz a programação avançar pela hora do computador. Sem leitura válida da hora do jogo, o aplicativo aguarda para programar novos contratos e registrar saída ou chegada dos voos que usam esse relógio.

A atualização cria automaticamente a tabela do contador geral. Em bancos anteriores, preserva uma única vez o tempo de missões que o painel já exibia. O intervalo em que o backend ficou parado não é somado após reinício.

Depois de atualizar os arquivos, reinicie o processo do BM Air (`Ctrl+C` no terminal e `npm start`) e recarregue a página. Isso aplica a nova contagem sem precisar reiniciar o simulador.

## Demonstração e testes reproduzíveis

Selecione **Demo** no menu. Aceite um contrato, clique em **Preparar telemetria na origem**, e registre o embarque se houver passageiros. No Laboratório de voo, escolha um cenário e clique em **Reproduzir voo**: o táxi sintético inicia automaticamente as missões com embarque confirmado. Para carga, use **Validar origem e iniciar** antes da reprodução. A reprodução é acelerada, com um segundo virtual por amostra; o mesmo motor de validação processa todas as amostras. O botão de pausa suspende a reprodução. Para experimentar outro cenário, cancele e aceite outro contrato.

A demonstração usa `data/demo.sqlite`; a carreira usa `data/career.sqlite`. Não há endpoint para injetar telemetria ou executar cenários na carreira. Trocar o ambiente na interface não cancela uma missão nem interrompe a outra carreira. Para recriar **apenas a demonstração**, pare o servidor e remova `data/demo.sqlite`, `data/demo.sqlite-wal` e `data/demo.sqlite-shm`, se existirem. Carreira e demonstração têm reposição independente de contratos; os seis contratos originais são preservados nas instalações existentes.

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
| Parcela fixa de carga | R$ 180,00 |
| Distância no contrato de carga | R$ 2,50/km |
| Passagem por passageiro | R$ 90,00/pessoa |
| Bagagem | R$ 2,00/kg |
| Hora sem passageiros (opcional) | R$ 650,00/h |
| Transporte de carga | R$ 2,00/kg |
| Operação por tempo em voo observado | R$ 220,00/h |

Em **Configurações**, a receita e as despesas ficam separadas:

- **Com passageiros:** somente `passageiros × passagem + kg de bagagem × tarifa de bagagem`. Não acrescenta parcela fixa, distância, carga ou cobrança por hora ao cliente. A bagagem total usa o peso por passageiro definido no perfil.
- **Sem passageiros:** escolha **Contrato de carga** (`fixa + distância × valor/km + carga × valor/kg`) ou **Hora de voo** (`horas observadas × tarifa horária`). As modalidades não se somam. Reposicionamentos continuam sem receita.
- **Despesas da aeronave:** operação por tempo observado, aluguel contratado, complemento do mínimo diário e multas continuam sendo descontados separadamente. Lucro = receita − despesas.

Categoria e demanda ajustam a composição da receita; os cartões mostram esses fatores. No modo por hora, a oferta mostra uma estimativa pela distância e velocidade de planejamento de 180 km/h (perfil com até quatro assentos) ou 280 km/h (mais assentos). A receita final usa somente os segundos de voo observados. Pausas e intervalos sem telemetria não recebem crédito de tempo. Valores finais são arredondados para centavos inteiros. A distância usa Haversine entre as referências dos aeroportos, não o trajeto voado.

As regras, as tarifas e o transporte ficam congelados no aceite. No modo por hora, o valor final acompanha o tempo efetivamente observado, usando a tarifa contratada; nos demais modos, o pagamento mantém a composição do aceite. Alterações posteriores valem para contratos futuros. Contratos antigos sem a nova composição mantêm seus valores originais. O saldo inicial só pode ser alterado antes do primeiro contrato. O cancelamento não gera receita, mas lança a despesa do tempo já observado.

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

Sem multiplayer ou financiamento. Compra, venda, aluguel e manutenção fictícia estão disponíveis em Operação. Passageiros 3D suportam o C172 analógico e o Bonanza A36/A36 TN e são um protótipo opcional; o encaixe do Bonanza ainda precisa de conferência no simulador e não constituem requisito para usar a carreira.
