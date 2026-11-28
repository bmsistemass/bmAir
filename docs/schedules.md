# Horários, tolerância e atrasos

Os cartões de contrato mostram **saída prevista** e **chegada prevista**, com data. Em **Meu voo** e no **Histórico**, esses horários aparecem junto da saída e chegada reais. As ofertas de sequências mostram a primeira saída e a chegada final; após aceitar, cada etapa mostra sua própria programação.

## Programação e embarque antecipado

O aplicativo oferece uma saída futura em janelas de 15 minutos com pequenos intervalos entre ofertas. Nas ofertas avulsas, a janela considera também a validade da categoria, de 45 a 180 minutos, dando tempo para o jogador escolher um contrato. O tempo planejado usa 180 km/h no perfil de até quatro assentos ou 280 km/h no perfil maior, mais 15 minutos de margem operacional. São regras de planejamento do jogo.

Nas ofertas avulsas, a programação e o prazo de aceite ficam fixos desde a publicação. A oferta expira no prazo ou na saída prevista, o que ocorrer primeiro, e é substituída automaticamente por outra. Recarregar a página ou reiniciar o backend não adia esse limite. Os valores econômicos e regras são confirmados no aceite. As ofertas de sequências acompanham próximas janelas enquanto não aceitas; o aceite reserva a programação de todos os trechos, com 15 minutos de intervalo entre chegada e próxima saída. O novo período de demanda, uma alteração de configuração ou reiniciar o backend não refaz os horários de contratos aceitos. Consulte as [regras de expiração e renovação](../README.md#expiração-e-renovação-automática).

O embarque pode ocorrer **antes da saída prevista**, desde que a missão esteja aceita, a aeronave esteja parada no solo da origem e a telemetria seja válida, como nas regras existentes. Não é necessário esperar o horário para embarcar ou validar a origem. Antecipação não gera multa.

A **saída real** é o instante de **Validar origem e iniciar**. A **chegada real** é a amostra que confirma os 15 segundos válidos de estacionamento no destino. Não são horários estimados a partir da distância, nem a saída é o instante de aceitar ou embarcar. Missões canceladas não registram chegada.

Em novos contratos da carreira, os horários usam a **hora local ajustável do X-Plane**, lida de `sim/time/local_time_sec` e `sim/time/local_date_days`. Programação, saída, chegada e multas seguem o mesmo relógio do jogo, inclusive nas conexões com várias etapas. A interface mostra hora com segundos e dia/mês, identificados como **X-Plane**, independentemente do fuso do navegador. Os datarefs não fornecem ano: um ano de referência é usado somente na representação interna, sem ser mostrado ao jogador. A passagem por meia-noite e pela virada do ano conserva a ordem dos horários do voo.

É necessário conectar o simulador e obter uma leitura atual do relógio antes de aceitar um novo contrato, sequência ou reposicionamento. Sem essa leitura, as ofertas não mostram horários do computador como substitutos. Se a leitura faltar durante um voo, a chegada aguarda novos dados do relógio; a telemetria de voo e as horas observadas continuam funcionando. Durante desconexão, a estimativa de atraso fica na última hora conhecida do jogo. Ao reconectar, usa a hora atual lida do simulador, sem estimar o intervalo ausente. Alterar manualmente a hora ou data no X-Plane também altera a comparação com os limites já contratados; a programação não é refeita.

Pausar o jogo não gera atraso pela passagem de tempo real. A idade das amostras, os 15 segundos de estacionamento, a decolagem e os custos por tempo observado continuam usando os intervalos reais entre leituras válidas. Em Demo, os horários seguem o relógio virtual da reprodução. Contratos já aceitos e históricos mantêm o relógio anterior, identificado na tela, pois a hora passada do jogo não foi gravada e não pode ser recuperada com segurança.

## Tolerância de 30 minutos

A tolerância escolhida para os contratos novos é de **30 minutos**, além da espera aeroportuária registrada. Concluir exatamente no limite não gera perda. A saída e a chegada são verificadas separadamente; para calcular a multa, usa-se apenas o maior atraso além dos limites, sem somar a mesma demora duas vezes.

O limite ajustado de saída considera a programação, os 30 minutos, as esperas herdadas de etapas anteriores e a espera na origem registrada **antes da saída real**. Esperas posteriores não apagam um atraso de saída já ocorrido.

O limite ajustado de chegada considera a programação, os 30 minutos e a espera aeroportuária observada na origem e no destino, incluindo créditos herdados das etapas anteriores.

Exemplo: chegada prevista às 11h, chegada real às 11h40 e 15 minutos registrados de espera aeroportuária resultam em 25 minutos de atraso não justificado, dentro da tolerância. Sem essa espera, restariam dez minutos além da tolerância, sujeitos às perdas abaixo.

## Perda de dinheiro e XP

Cada bloco **iniciado de cinco minutos** além da tolerância ajustada gera:

- Multa de **5% da tarifa base contratada**, limitada a **50%**.
- Perda de **10 XP acumulados**, limitada a **100 XP** e ao XP disponível.
- Ausência de XP de conclusão para essa missão. A pontuação pode reduzir o nível do piloto, mas não fica negativa.

A multa usa a tarifa base fixada no aceite, sem o bônus de encomenda expressa. É um lançamento negativo separado no extrato, identificado como **Multa por atraso além da tolerância**. A despesa e o lucro da missão incluem essa multa. O painel mostra a estimativa durante a missão e o valor definitivo depois da liquidação.

Os valores são lançados **uma única vez**, junto do pagamento, custo operacional, aluguel e resultado da carreira. Cancelar um contrato novo depois do limite não elimina a multa ou a perda de XP; nesse caso não há receita de conclusão e as penalidades normais de cancelamento também continuam válidas. Cancelar dentro do prazo mantém o comportamento anterior.

Nas encomendas expressas novas, o bônus de 25% segue a mesma programação, tolerância de 30 minutos e espera aeroportuária. Dentro dessa margem, preserva-se o bônus mesmo que o voo observado dure mais. Ao ultrapassar o limite ajustado, o bônus é removido, além da multa e da retirada de XP acumulado. Encomendas já aceitas antes desta atualização conservam o limite de voo observado anteriormente contratado, com a regra anterior de bônus e XP; não recebem a multa nova retroativamente.

Reposicionamentos não têm programação contratual com multas ou perda de XP. Contratos e etapas aceitos antes desta atualização conservam suas regras anteriores; não recebem horários previstos inventados ou penalidades retroativas.

## Espera causada pelo aeroporto

Em **Meu voo → Horários e pontualidade**:

1. Selecione o motivo: liberação da torre/pista, pátio/posição ou serviço de solo.
2. Use **Registrar espera do aeroporto**, parado no solo da origem, ou no destino após a decolagem confirmada.
3. Mantenha a conexão com telemetria válida. A velocidade precisa ser inferior a dois nós, sem pausa ou replay e dentro do raio do aeroporto.
4. Use **Encerrar espera aeroportuária** quando estiver liberado. Ao movimentar a aeronave ou sair da área permitida, a espera termina automaticamente.

O motivo é informado pelo jogador; o tempo é conferido pelas amostras recebidas. Nos novos voos da carreira, o crédito usa os segundos avançados no relógio do jogo entre leituras consecutivas válidas, acompanhando também a aceleração do simulador. Não há crédito de minutos digitados pelo navegador, registros retroativos, amostras duplicadas, tempo em voo, espera longe do aeroporto ou intervalos perdidos. Se a conexão cair ou o backend reiniciar, os segundos já registrados são preservados e o intervalo sem observação não é somado. Demo e contratos antigos mantêm sua base de tempo anterior.

A espera pode começar antes do embarque e continuar enquanto aguarda liberação na origem. No destino, uma espera ativa suspende a validação de estacionamento para evitar concluir a missão antes de conseguir a posição. Após encerrá-la, cumpra os 15 segundos normais para registrar a chegada real.

Nas sequências, a espera de uma etapa também amplia os limites das próximas etapas. A programação original continua visível; o crédito herdado é mostrado no limite ajustado, sem ser contado novamente a cada parada. Cada etapa conserva seus horários reais e suas perdas individuais. O bônus de sequência continua vinculado à conclusão de todos os trechos; multas e bônus são lançamentos distintos.

## Atualizar

Reinicie somente o BM Air atualizado e recarregue a página:

```bash
npm run build
npm start
```

Não apague o banco. Os campos novos são gravados ao aceitar contratos, registrar espera e liquidar missões. O histórico e os contratos já aceitos permanecem sob as regras anteriores. Ofertas ainda disponíveis passam a mostrar a próxima programação ao consultar o backend atualizado.
