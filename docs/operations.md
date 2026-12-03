# Operação completa: conexões, frota, avaliação, demanda e conquistas

As etapas 4–8 estão implementadas no menu **Operação**, que tem as áreas **Conexões**, **Aluguel de aeronaves**, **Frota**, **Demanda** e **Conquistas**. A avaliação aparece no resumo do último voo e no histórico. Os recursos usam os bancos separados de Carreira e Demo.

## Contratos com várias etapas

As ofertas de conexões saem do aeroporto atual e incluem dois ou três trechos de até 450 km cada. Exigem base definida, localização confirmada, nível 2 e reputação 45. O transporte varia entre passageiros e carga, dentro da capacidade do perfil.

1. Em **Operação → Conexões**, aceite uma sequência.
2. Em **Meu voo**, prepare a carga e valide a origem manualmente, ou embarque os passageiros e comece o táxi para validar a saída automaticamente. Depois, decole e cumpra as condições normais de chegada.
3. Após a chegada validada, desembarque se houver passageiros. A tarifa da etapa é paga pelo fluxo normal.
4. Em **Conexões**, use **Preparar próxima etapa**. O novo manifesto deve ser embarcado novamente na parada.
5. Ao concluir a última etapa, receba um bônus de **15% da soma das receitas das etapas**. Em contratos por hora, usa as receitas efetivas conforme as horas observadas; enquanto houver etapas por voar, o bônus exibido é uma estimativa. O extrato identifica o bônus da sequência separadamente.

Tarifas, demanda, regras de peso, combustível planejado, aeronave e taxa de aluguel ficam fixados para toda a sequência no aceite. Há apenas uma etapa ativa por vez; os próximos trechos ficam reservados no contrato, sem aparecer como ofertas independentes. O estado persiste após reiniciar. Uma etapa já iniciada usa a retomada normal; entre etapas, é necessário desembarcar antes de continuar.

Cancelar o voo ativo encerra a sequência e lança seus custos observados. Encerrar uma sequência entre etapas conserva pagamentos anteriores e perde o bônus final. O bônus, as recompensas da última etapa e os respectivos custos são gravados em uma única transação, sem pagamento duplicado.

A programação prevista e os registros reais aparecem por etapa. O embarque pode acontecer antes da saída prevista. Espera aeroportuária observada amplia os limites das etapas seguintes; atrasos não justificados seguem a [tolerância e as perdas por atraso](schedules.md).

A aeronave não pode ser trocada ou devolvida durante a sequência; o perfil físico também fica reservado. Manutenção é permitida entre trechos, após desembarcar. Não é possível aceitar contratos avulsos ou reposicionar até concluir ou encerrar a sequência.

## Receita com e sem passageiros

Em **Configurações → Receita com passageiros**, defina a passagem por pessoa e a bagagem por kg. Os voos que transportam passageiros recebem somente essas duas parcelas, ajustadas pelos fatores de categoria e demanda exibidos na oferta. Não somam parcela fixa, distância, tarifa de carga ou hora de voo à receita do cliente. A bagagem total é a quantidade de passageiros vezes o peso de bagagem por pessoa do perfil; preço e peso são configurações diferentes.

Em **Receita sem passageiros**, escolha **Contrato de carga** ou **Hora de voo**. No primeiro, permanecem parcela fixa, distância e peso de carga. No segundo, recebe somente a tarifa horária contratada vezes as horas de voo observadas, com os fatores de categoria e demanda fixados no aceite. A opção horária nunca é aplicada quando há passageiros e não se soma à tarifa de carga. Reposicionamento continua sendo deslocamento da própria operação, sem receita.

A oferta por hora mostra uma estimativa com velocidade de planejamento de 180 ou 280 km/h, conforme o perfil. Ao iniciar, a receita estimada acompanha o tempo registrado; no fechamento, a receita base, o bônus de encomenda expressa e sua eventual multa são calculados sobre o valor efetivo. O cancelamento não gera receita. Sequências conservam a modalidade e a tarifa de cada etapa; o bônus final de 15% usa as receitas efetivas das etapas concluídas.

**Custo operacional por hora**, aluguel e complemento do mínimo diário permanecem despesas da aeronave em qualquer modalidade. Eles não são uma cobrança adicional de hora ao passageiro. **Meu voo → Receita do voo** e **Custos do voo** apresentam os lados separados.

As configurações novas são acrescentadas sem refazer contratos aceitos ou histórico. Na atualização de uma configuração antiga, a tarifa de bagagem começa com o valor por kg de carga já configurado, podendo ser alterada independentemente. A modalidade sem passageiros começa como contrato de carga, preservando a escolha anterior; a tarifa opcional por hora começa em R$ 650. Novos bancos usam bagagem de R$ 2/kg. Todos esses valores são regras fictícias do jogo.

## Compra, venda, aluguel e manutenção

O C172 inicial passa a integrar a frota como aeronave própria, sem custo de aquisição retroativo. Seu perfil configurado e o total de horas observado são preservados; o contador de manutenção começa em zero na migração.

| Modelo | Nível | Compra | Taxa inicial de aluguel | Aluguel por hora | Intervalo de revisão |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cessna 172 SP | 1 | R$ 45.000 | R$ 600 | R$ 65/h | 20 h |
| Cessna 172 SP G1000 | 1 | R$ 55.000 | R$ 700 | R$ 80/h | 20 h |
| Van’s RV-10 | 2 | R$ 80.000 | R$ 900 | R$ 110/h | 20 h |
| Cirrus SR22 | 2 | R$ 120.000 | R$ 1.200 | R$ 150/h | 20 h |
| Beechcraft Bonanza A36 | 2 | R$ 140.000 | R$ 1.400 | R$ 180/h | 20 h |
| Beechcraft Baron B58 | 3 | R$ 180.000 | R$ 1.800 | R$ 220/h | 15 h |
| Lancair Evolution | 4 | R$ 280.000 | R$ 2.500 | R$ 320/h | 15 h |

Em **Operação → Aluguel de aeronaves**, busque por nome ou arquivo ACF e compare os modelos disponíveis, alugue e depois abra **Frota → Usar aeronave**. Cada cartão separa a taxa inicial, o aluguel por hora, o mínimo diário e o custo operacional do perfil. O C172 usa aluguel de R$ 65/h e mínimo de 3 h por dia reservado: R$ 195 de aluguel mesmo parado. Um primeiro dia com apenas uma missão de uma hora custa R$ 600 de contratação + R$ 195 de aluguel mínimo + R$ 220 de operação = R$ 1.015, sem manutenção ou multas. Os botões indicam impedimentos de nível, saldo, localização ou contrato ativo.

Ao iniciar, o backend percorre **Aircraft/** da instalação indicada por `BM_XPLANE_ROOT`. No Linux, também descobre a instalação pelo registro `~/.x-plane/x-plane_install_12.txt`. Reinicie o BM Air após instalar outra aeronave. O catálogo inclui os arquivos ACF de addons e variantes, com o caminho exibido para distinguir nomes iguais. As duas variantes locais do Bonanza são `MP_A36.acf` e `MP_A36_TN.acf`.

Os pesos vazio, máximo e de combustível são importados do ACF em libras e convertidos para kg. Os demais valores são presets de planejamento e economia do jogo; confira os assentos e combustível em **Configurações** após selecionar o exemplar. Layouts desconhecidos começam somente com o piloto. O Bonanza A36 começa com seis assentos totais, portanto até cinco passageiros, sujeitos ao peso. Perfis importados, exemplares e identificação das missões ficam persistidos, mesmo quando a instalação não está acessível no próximo início.

A tarifa por hora fica salva no exemplar ao contratar o aluguel. Alterações futuras no catálogo não mudam essa tarifa; cada missão também mantém a tarifa fixada no aceite. Aluguéis de versões anteriores recebem os termos atuais na primeira atualização, sem nova taxa ou cobrança retroativa. A frota exibe a tarifa contratada, inclusive quando a aeronave está em uso.

Todos os preços são regras fictícias de jogo. A taxa de aluguel não é reembolsável. O adicional por hora é lançado ao concluir ou cancelar uma missão, inclusive reposicionamento, usando apenas o tempo de voo observado dessa missão. Voos livres aumentam as horas e o desgaste e, nas aeronaves alugadas, suas horas também são cobradas e abatem o mínimo diário, sem criar uma missão ou receita fictícia.

Em **Meu voo → Custos do voo**, o BM Air mostra o modelo e se ele é próprio ou alugado, as horas observadas da missão, a tarifa de operação, a tarifa contratada de aluguel, as multas, a despesa total e o resultado líquido. Durante o voo, os valores são estimativas atualizadas; após concluir ou cancelar, o detalhamento usa os lançamentos efetivamente registrados no extrato. O **Histórico** também apresenta a aeronave, as horas em formato decimal e os componentes da despesa. A taxa inicial de contratação fica no extrato de frota e não volta a ser cobrada por voo.

O cálculo de cada voo é **operação por hora × horas observadas + aluguel por hora × horas observadas + complemento mínimo diário rateado + multas**. Cada parcela é arredondada em centavos antes da soma, tanto na estimativa quanto no fechamento. Por exemplo, em um dia com apenas um voo de 1,5 h no C172 alugado, são R$ 330 de operação + R$ 97,50 de aluguel por horas + R$ 97,50 para completar o mínimo = **R$ 525 de custo do voo**, sem multa. Para aeronave própria, a parcela de aluguel é zero. A cobrança também vale em cancelamentos e reposicionamentos, sem contar novamente as horas que já entraram no total da aeronave.

### Reserva prolongada: mínimo de horas por dia

A frota alugada fica reservada exclusivamente até a devolução. O BM Air usa **3 horas mínimas por dia local do jogo**, inspiradas em contratos reais de locação prolongada, sem representar um padrão universal. O aluguel é do tipo **dry**, sem combustível: operação e aluguel são parcelas distintas. Fontes e diferenças entre operadores estão em [sources.md](sources.md#modelo-de-cobrança-do-aluguel).

**Aluguel do dia = máximo(horas observadas no dia, 3 h) × tarifa horária contratada.** Não soma uma diária fixa às mesmas horas. Para o C172: sem voar, R$ 195; voando 1 h, R$ 195; voando 4 h, R$ 260. O mínimo também se aplica às aeronaves alugadas que não estão selecionadas na frota. A taxa inicial continua sendo uma regra fictícia de contratação do jogo, cobrada uma vez; não é a diária mínima.

O mínimo é debitado ao observar a data no simulador, mesmo com a aeronave parada. Ao fechar os voos, as horas cobradas abatem o mínimo. Somente o complemento que faltar é dividido igualmente entre as missões realizadas pela mesma aeronave naquele dia. O histórico e as etapas das conexões são atualizados com esse rateio, sem pagar receita, XP ou bônus novamente. Centavos restantes são distribuídos em ordem dos contratos. Exemplo: dois voos de 1 h no C172 têm R$ 65 de aluguel por horas + R$ 32,50 de complemento para cada voo, somando R$ 195 no dia. Com mais horas, o complemento pode chegar a zero. Dias sem voos ficam como despesa da frota no extrato.

Os lançamentos positivos de **horas abatidas** e **compensação do rateio** apenas evitam duplicar o débito mínimo já lançado. O saldo considera uma única cobrança do maior valor entre mínimo e horas. Em **Operação → Frota** e **Aluguel de aeronaves**, o quadro **Aluguel por dia do jogo** apresenta horas, voos, complemento e total. As horas de voos livres também consomem o mínimo e podem reduzir o complemento atribuído aos contratos daquele dia.

A data usa o relógio local do X-Plane, não o calendário ou fuso do computador; Demo usa o relógio virtual, em banco separado. A observação precisa ser válida, sem pausa, replay ou dados antigos. Sem relógio válido, a cobrança aguarda; datas nunca observadas durante uma interrupção não são inventadas nem cobradas retroativamente. Saltar para uma data ainda não observada cria a cobrança daquele dia; retornar a uma data já cobrada não duplica o débito. Voos que cruzam meia-noite distribuem seus segundos observados entre os dias. O ano é alinhado internamente para a virada dezembro/janeiro, pois o X-Plane não fornece ano.

Devolver a aeronave encerra cobranças de novas datas. Reiniciar o BM Air não duplica o mínimo. Aluguéis existentes e missões em andamento passam à regra para observações futuras; missões já concluídas e lançamentos antigos são preservados. O jogo continua usando tempo de voo observado, não um horímetro Hobbs real; valores, taxa inicial e o rateio são escolhas da simulação.

O detalhamento permanece disponível após devolver a aeronave ou reiniciar o BM Air. Voos antigos sem lançamentos discriminados mantêm o total salvo e informam a indisponibilidade do detalhamento, sem recalcular ou debitar valores retroativos.

Para comprar ou alugar, defina a base e confirme a localização. A aeronave é entregue no aeroporto atual e deve ser selecionada na frota. A troca exige que ela esteja no mesmo aeroporto da operação; uma aeronave que ficou em outra cidade continua lá. A seleção carrega o perfil próprio daquele exemplar, conservando as configurações econômicas e de conexão. O perfil inicial do C172 continua personalizável.

Após um voo livre, a localização do exemplar selecionado e da carreira é sincronizada depois de 15 segundos parado no aeroporto observado, sem mover os demais exemplares. É necessário estar sem missão, sequência ou passageiros pendentes e cumprir as [condições de telemetria e estacionamento](career.md#localização-após-voo-livre).

Carregue manualmente o modelo correspondente no X-Plane. Novas aeronaves compradas/alugadas exigem identificação do arquivo ACF ao iniciar o voo: `Cessna_172SP.acf`, `Cessna_172SP_G1000.acf`, `RV-10.acf`, `Cirrus SR22.acf`, `Baron_58.acf` ou `N844X.acf`. O exemplar inicial mantém a compatibilidade das carreiras anteriores. O aplicativo não instala, move ou carrega aeronaves no simulador e não redistribui seus recursos.

O Baron usa um perfil inicial de seis assentos totais, 1.828 kg vazio, 2.495 kg de peso máximo e 200 kg de combustível planejado. A capacidade efetiva depende dos pesos configurados; cinco passageiros podem exigir menos combustível planejado. Confira o avião e o balanceamento manualmente. A fonte e os limites do perfil estão em [sources.md](sources.md#frota-e-avaliação-do-voo).

O manifesto e as ofertas de contratos, incluindo conexões, aceitam até seis passageiros. O perfil permite de um a sete assentos totais, reservando um ao piloto; o peso de pessoas, bagagem e combustível também limita a capacidade. Os assentos além dos três do C172 são identificadores lógicos no jogo. Após mudar o perfil ou a aeronave, use **Renovar ofertas** para gerar contratos com a capacidade atual. O plugin 3D usa perfis separados: três assentos no C172 analógico e cinco no Bonanza A36/A36 TN. No Bonanza, a fileira central fica voltada para trás; piloto dianteiro esquerdo reservado. O limite visual pode ser 1, 3 ou 5 (este último no Bonanza). As coordenadas foram estimadas pela geometria local de `Seats.obj` e precisam de conferência na cabine. Os demais modelos mantêm somente o manifesto.

A manutenção custa:

- C172: R$ 500 + R$ 120 por hora desde a última revisão.
- C172 G1000: R$ 550 + R$ 120 por hora desde a última revisão.
- RV-10: R$ 650 + R$ 120 por hora desde a última revisão.
- SR22: R$ 800 + R$ 120 por hora desde a última revisão.
- Baron: R$ 1.000 + R$ 120 por hora desde a última revisão.
- Lancair: R$ 1.300 + R$ 120 por hora desde a última revisão.

As horas são acumuladas pelo mesmo fluxo de telemetria válida, sem pausa, replay ou intervalos perdidos. A liquidação da missão não conta novamente as horas já registradas pelo contador geral. A revisão zera apenas o intervalo de serviço e conserva as horas totais. Atingir o intervalo impede aceitar o próximo voo ou etapa, mas não interrompe uma missão já aceita. Não altera falhas ou manutenção real do X-Plane.

Gerencie a frota sem missão ativa ou passageiros pendentes. Com o simulador conectado, a aeronave precisa estar parada no solo. Sem conexão, o gerenciamento usa a localização persistida do jogo. Para devolver um aluguel, selecione outra aeronave e mantenha o exemplar alugado no aeroporto atual. A venda de aeronaves próprias, incluindo o C172 inicial, é feita em **Operação → Frota**, com crédito de **80% do preço de catálogo**. O valor é uma regra fictícia do jogo, sem depreciação por horas. Aeronaves alugadas devem ser devolvidas e não geram receita de venda. A aeronave vendida deve estar no aeroporto atual confirmado, com base definida, sem missão, sequência ou passageiros pendentes.

Para substituir a aeronave atual, escolha **Vender atual e comprar** no modelo desejado do mercado. A confirmação mostra preço de compra, valor de venda, diferença e saldo final. O saldo disponível somado à venda precisa cobrir o preço da nova aeronave, e o nível do piloto precisa liberar o modelo. A nova aeronave fica selecionada automaticamente, com seu perfil e contadores novos. As configurações econômicas e o tempo total de voo da carreira são preservados. Carregue o modelo manualmente no X-Plane após a troca.

A frota mantém sempre uma aeronave selecionada. A venda avulsa da atual seleciona outra aeronave no mesmo aeroporto (própria ou alugada); quando não existe outra, use **Vender atual e comprar** para substituir a única aeronave em uma operação. A compra avulsa continua acrescentando o exemplar à frota, sem trocar automaticamente a seleção.

Compra e venda aparecem separadamente no extrato como `aircraft_purchase` e `aircraft_sale`. O histórico de voos e os pagamentos anteriores são preservados mesmo após vender o exemplar. Repetir a venda ou reenviar uma troca já concluída não gera novo crédito.

Saldo, aquisição, venda, seleção, manutenção e atualização da frota são transacionais. Na troca, crédito da venda, débito da compra, seleção e remoção são gravados juntos; falhas não deixam cobranças parciais nem vendem a aeronave atual. Uma devolução repetida não cobra novamente; solicitar revisão sem horas de serviço também não gera novo débito.

## Avaliação do voo

O adaptador descobre dois datarefs opcionais, somente para leitura:

| Campo | Dataref | Unidade |
| --- | --- | --- |
| Velocidade vertical | `sim/flightmodel/position/local_vy` | m/s, positivo para cima |
| Carga normal | `sim/flightmodel/forces/g_nrml` | múltiplos de g |

Se esses dados estiverem ausentes ou sua leitura falhar, a missão continua usando a telemetria essencial existente. Dados inválidos, pausa, replay, amostras duplicadas e intervalos perdidos não criam observações de conforto ou de toque.

A nota de pouso usa a descida da última amostra contínua antes de passar de voo para solo, perto do destino. É uma aproximação por amostragem, não uma medição exata do impacto. Em vários toques observados, usa a maior descida. A nota começa em 100 e perde 20 pontos por m/s acima de 0,5 m/s, com mínimo zero.

O conforto mede a proporção do voo observado em que a carga normal ficou fora de 0,7–1,3 g. A nota é `100 − percentual de tempo fora dessa faixa`, exigindo cobertura válida de pelo menos 50% do voo observado. A nota geral é 60% pouso e 40% conforto, somente quando ambos foram medidos. Dados ausentes ou parciais aparecem explicitamente, sem nota perfeita presumida. Voos históricos não recebem avaliações estimadas.

As notas são regras do jogo, não critérios certificados de operação. Não alteram pagamentos ou reputação nesta versão. A conquista de conforto exige notas gerais completas. Em Demo, use **Pouso forte e voo desconfortável** para comparar com o cenário normal.

## Demanda variável

A demanda muda em períodos de seis horas UTC, exibidos no fuso local do navegador. Cada aeroporto tem índices distintos para passageiros e carga, variando entre **0,85× e 1,45×**. São ciclos fictícios e determinísticos, sem serviço externo ou informação comercial real.

O índice do destino multiplica a tarifa da categoria e influencia as conexões novas, preservando a diversidade de origens e distâncias. As ofertas ainda disponíveis mostram os valores do período corrente. O backend fixa a tarifa e o período ao aceitar; mudar o período não altera voos ativos nem as etapas reservadas de uma sequência. Reposicionamentos continuam sem receita.

## Objetivos e conquistas

| Conquista | Objetivo |
| --- | --- |
| Primeira entrega | Concluir um contrato. |
| Piloto da região | Concluir dez contratos. |
| Ceará completo | Visitar os sete aeroportos em voos concluídos. |
| Cinco horas no ar | Acumular cinco horas observadas, incluindo voos livres. |
| Operação lucrativa | Acumular R$ 10.000 de lucro nos voos. |
| Cinco em sequência | Concluir cinco contratos seguidos sem cancelamento. |
| Conexões completas | Concluir um contrato com várias etapas. |
| Passageiros satisfeitos | Concluir três contratos com nota geral completa de pelo menos 85. |
| Frota em expansão | Possuir duas aeronaves. |

O histórico e as horas anteriores contam. Visitas incluem origem e destino de contratos ou reposicionamentos concluídos; um voo livre não registra visitas. Reposicionamentos não contam para a quantidade de contratos nem alteram a sequência de contratos bem-sucedidos.

O lucro dos voos soma os lançamentos vinculados às missões, incluindo bônus, operação e aluguel por hora. Compra, manutenção, taxa inicial de aluguel e saldo de abertura não entram nessa meta. A conquista de frota exige aeronaves próprias, não alugadas.

As conquistas são gravadas com identificador único e permanecem liberadas se a sequência ou o lucro cair depois. Não rendem pagamentos ou XP adicionais, preservando a economia já registrada.

## Atualizar e preservar dados

Após atualizar o código:

```bash
npm ci
npm run build
npm start
```

Reinicie somente o BM Air e recarregue a página. As tabelas de frota, uso, sequências e conquistas são acrescentadas ao banco. Contratos antigos mantêm valores e regras aceitos; nenhuma aeronave é comprada/alugada automaticamente e não há cobranças de manutenção retroativas.

Para preparar os dados sem reinicializar uma missão, após compilar execute `npm run missions:refresh`. O comando cria backup consistente em `BM_DATA_DIR/backups/`, migra a estrutura e as conquistas e repõe ofertas. O processo atualizado ainda precisa ser iniciado para executar os novos recursos. Preserve toda a pasta de dados, incluindo os arquivos auxiliares do SQLite.
