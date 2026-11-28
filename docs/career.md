# Carreira: níveis, operação e categorias

Este guia descreve as etapas **1, 2 e 3** do [plano de oito melhorias](roadmap.md). A aba **Carreira** reúne progressão, escolha da base, localização da aeronave, reposicionamento e categorias liberadas. As etapas **4–8** estão disponíveis no menu **Operação**, conforme [operations.md](operations.md). Carreira e Demo têm estados independentes.

## Níveis e reputação

| Nível | Patente | XP acumulado necessário |
| --- | --- | ---: |
| 1 | Piloto iniciante | 0 |
| 2 | Piloto regional | 100 |
| 3 | Piloto experiente | 300 |
| 4 | Comandante | 650 |
| 5 | Comandante sênior | 1.200 |

Cada missão concluída rende o XP base da categoria mais 5 XP a cada 50 km inteiros. O prazo de uma encomenda expressa altera o resultado conforme a tabela abaixo. Aceitar, embarcar ou iniciar não rende XP. Cancelamentos dentro do prazo não removem XP adquirido. Nos contratos novos, um atraso além da programação, da tolerância de 30 minutos e da espera aeroportuária gera perda de XP acumulado e multa, inclusive no cancelamento, conforme [schedules.md](schedules.md).

A reputação começa em 50 e fica entre 0 e 100:

- Conclusão normal: +2 pontos; transporte executivo: +3.
- Cancelamento antes da decolagem confirmada: −3; depois da decolagem: −8.
- Encomenda expressa antiga acima do limite de voo observado: −3 e metade do XP, arredondada para baixo, quando não houver atraso penalizável de programação.
- Atraso de programação além da tolerância e da espera registrada: multa, perda de XP acumulado e −3 de reputação na conclusão. No cancelamento, a penalidade de reputação continua sendo a de cancelamento.
- Reposicionamento: não altera XP nem reputação, inclusive quando cancelado.

Recompensas, pagamento, custos e reposição de ofertas são gravados na mesma transação. A chave única por missão impede recompensa duplicada. Uma missão em revisão continua bloqueada pelas regras normais de conclusão.

## Categorias

| Categoria | Nível / reputação | Tarifa | XP base | Condições |
| --- | --- | --- | ---: | --- |
| Táxi aéreo | 1 / 0 | 1× | 50 | Passageiros dentro da capacidade do perfil. |
| Carga leve | 1 / 0 | 1× | 45 | Carga dentro dos limites de peso. |
| Abastecimento regional | 1 / 0 | 1,10× | 55 | Entrega em Iguatu, Crateús ou Camocim. |
| Voo panorâmico | 2 / 45 | 1,15× | 65 | Travessia com passageiros em trechos de até 180 km. |
| Encomenda expressa | 2 / 55 | 1× + 25% de bônus | 70 | Bônus condicionado à programação, à tolerância e à espera aeroportuária registrada. |
| Transporte executivo | 3 / 65 | 1,55× | 100 | Um passageiro em transporte reservado. |

Tarifas e condições são fictícias, para o jogo. A base de cálculo continua sendo a economia configurada no aplicativo. As novas ofertas usam categorias compatíveis com nível, reputação, rota e transporte; no aceite, o backend verifica novamente o desbloqueio. Ofertas bloqueadas explicam o requisito no cartão.

As encomendas expressas novas usam a saída e a chegada programadas, com 30 minutos de tolerância e abatimento da espera aeroportuária observada. Dentro dessa margem, o bônus é preservado. Ultrapassá-la remove o bônus e aplica a multa e a perda de XP acumulado, conforme [schedules.md](schedules.md). Contratos aceitos antes dessa atualização mantêm o limite anterior de voo observado e sua regra de bônus/metade de XP, sem multa retroativa. Valores e condições ficam fixados no aceite.

O voo panorâmico é uma travessia entre aeroportos próximos. Rotas circulares e pontos turísticos intermediários não estão disponíveis. A avaliação de conforto passou a usar telemetria opcional, conforme [operations.md](operations.md#avaliação-do-voo).

## Base e localização da aeronave

Na aba **Carreira**, escolha um aeroporto e use **Definir base operacional**. A base fica fixa nesta etapa. A definição exige não ter missão ativa nem passageiros aguardando desembarque.

Em uma carreira nova, a aeronave começa na base escolhida. Em uma carreira existente, a localização considera a última chegada concluída, independentemente do aeroporto escolhido como sede. Se o último voo relevante foi cancelado após iniciar, a localização precisa ser confirmada. A escolha não move o avião no X-Plane.

Depois de definir a base:

- Só é possível aceitar um contrato com origem na localização registrada.
- Uma chegada validada muda a localização para o destino.
- Um voo livre também atualiza a localização ao permanecer 15 segundos parado no novo aeroporto, conforme as condições abaixo.
- Cancelar antes do início conserva a posição; cancelar após iniciar exige uma nova confirmação manual ou automática no solo.
- Não é possível redefinir a base ou usar a confirmação de localização para transportar uma aeronave cuja posição já é conhecida.

Para preservar a compatibilidade, antes de escolher a base os contratos mantêm o funcionamento anterior. Níveis e reputação funcionam desde a atualização. A definição da base ativa a continuidade geográfica da operação.

## Reposicionamento

Escolha outro destino na aba **Carreira** e use **Preparar reposicionamento**. O aplicativo cria um voo `RP-...`, sem passageiros, carga ou receita. Voe a partir da posição registrada, valide origem, decole e cumpra as condições normais de chegada. O custo usa o tempo observado e a regra de operação fixada no aceite. Não há crédito de receita, XP ou reputação; as horas observadas continuam sendo registradas normalmente.

Cada trecho tem no máximo 450 km. Para destinos mais distantes, faça uma parada intermediária. Um reposicionamento não transporta automaticamente o avião e não escreve peso, combustível ou posição no simulador.

Se a posição estiver desconhecida, pare em um aeroporto da malha, com conexão válida, sem pausa/replay e abaixo de dois nós, e use **Confirmar localização pelo simulador**. A posição precisa estar dentro do raio configurado. Missões ativas e passageiros pendentes impedem essa confirmação. Em Demo, a ação usa apenas telemetria sintética.

## Localização após voo livre

Sem missão ou sequência ativa e sem passageiros aguardando desembarque, o BM Air acompanha o aeroporto atual pelo simulador. Após **15 segundos contínuos no solo, abaixo de dois nós**, dentro do raio configurado de um aeroporto da malha, a localização da carreira e do exemplar selecionado na frota é atualizada em conjunto. As outras aeronaves permanecem onde estavam. A base operacional continua fixa.

É necessário ter base definida, conexão e telemetria válidas, sem pausa ou replay. Movimento, saída do raio, pausa, desconexão ou lacuna de dados reiniciam a espera. Uma identificação de modelo diferente da aeronave selecionada impede a atualização; exemplares comprados ou alugados exigem identificação disponível, como no início de uma missão.

A sincronização também funciona ao conectar já estacionado ou depois de reiniciar o backend, sem precisar observar a decolagem anterior. Ela confirma a posição atual; não comprova o trajeto percorrido. Assim, o aeroporto de um voo livre já realizado pode ser reconhecido após atualizar e reiniciar o BM Air. Não é preciso criar um reposicionamento retroativo ou editar o banco.

O voo livre continua somando horas e desgaste pelos dados observados, sem criar missão, receita, custo de missão, XP, reputação ou visita para conquistas. Em Demo, somente a telemetria sintética é considerada.

## Atualizar uma carreira existente

Pare o BM Air, mantenha a pasta de dados e execute:

```bash
npm run build
npm start
```

Recarregue o navegador. O backend cria tabelas novas e calcula XP/reputação a partir das missões finalizadas, uma única vez. Contratos aceitos e voos históricos mantêm seus dados e valores; ofertas ainda disponíveis podem receber categorias compatíveis com o progresso. Saldo, extrato, horas de voo e manifestos são preservados. A retomada de uma missão ativa continua usando as regras existentes.

Para preparar os dados sem reinicializar uma missão ativa, após compilar também é possível executar `npm run missions:refresh`. O comando cria um backup consistente na subpasta `backups/`, migra a progressão e as categorias das ofertas e repõe contratos. Ele não escolhe uma base pelo jogador. É necessário reiniciar o backend atualizado para usar os novos comandos e as regras de carreira durante os próximos voos.
