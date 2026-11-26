# Correção da retomada após restaurar voo — 25/11/2026

O alerta `Salto de posição: 86.3 km em 39177.1 s` foi um falso positivo. A implementação anterior mostrava o intervalo completo na mensagem, mas limitava a comparação de deslocamento a 30 segundos. Com o limite padrão de 100 m/s e margem de 150 m, isso permitia apenas 3,15 km mesmo após quase onze horas sem observação.

## Alterações

- `server/engine.ts`: usa o intervalo completo na comparação de posições. A retomada preserva o tempo em voo observado, reinicia os contadores contínuos e exige telemetria atual. Nenhum tempo da interrupção é acrescentado. Novos alertas guardam os pontos e valores usados na decisão.
- `server/resume-review.ts` e `server/store.ts`: consultam todos os eventos da missão para reconhecer exclusivamente o falso alerta da regra antiga. Consideram a precisão arredondada da mensagem. Alertas novos com evidência estruturada, saltos realmente incompatíveis e revisões sem histórico suficiente não são liberados por essa correção.
- `shared/model.ts`, `server/app.ts` e `client/main.tsx`: informam quando essa recuperação é possível e oferecem o comando existente **Revalidar e retomar**. A correção fica registrada no histórico da missão.
- `tests/resume-review.test.ts` e `tests/http.test.ts`: cobrem reinício, reconexão longa, pausa, desconexão, retomada pela API, preservação de tempo, estacionamento atual, proteção contra salto verdadeiro, ausência de decolagem, isolamento de carreira e liquidação única.

Não há alteração de esquema nem exclusão de bancos. O pagamento continua na transação existente, com os índices e verificações contra duplicação.

## Evidência da carreira e ensaio

A carreira real foi aberta apenas para leitura. A CE-001, de SBFZ para SNIG, tinha decolagem confirmada, aproximadamente 1h08min35s de voo observado, chegada registrada no destino e nenhum lançamento de receita ou despesa da missão. O histórico identificou o falso alerta antigo.

Foi criada uma cópia consistente do SQLite com a API de backup. Nessa cópia, com telemetria controlada baseada na última posição salva, a retomada removeu o falso alerta, preservou 4.115,234 segundos de voo e exigiu novamente o estacionamento. A missão concluiu com receita de R$ 1.015,17 e despesa de R$ 251,49, cada uma lançada uma única vez. Uma nova tentativa de liquidação foi rejeitada. A cópia temporária foi removida; o [resultado do ensaio](resume-recovery-preview-2026-11-25.json) foi preservado.

Esse ensaio é simulado. Não comprova a posição atual do avião nem representa crédito lançado na carreira real. O backend que já estava aberto precisa ser reiniciado para carregar a correção; a carreira será recuperada pelo fluxo normal, evitando alterações concorrentes no banco.

## Conferência pelo usuário

1. Encerre somente o processo do BM Air com `Ctrl+C`. Na pasta do projeto, execute `npm run build` e `npm start`.
2. Atualize o navegador e selecione Carreira. Mantenha o X-Plane conectado e sem pausa.
3. Para a CE-001 já chegada, permaneça no solo de SNIG, dentro de 2 km e abaixo de dois nós.
4. Em Meu voo, clique em **Revalidar e retomar**. O alerta antigo deve ser substituído pelo registro da correção.
5. Aguarde pelo menos 15 segundos válidos após a primeira nova amostra. Confira conclusão e receita/despesa únicas no histórico. Depois use **Desembarcar**.

Não cancele a missão para aplicar esta correção. Uma revisão causada por outro salto pode continuar bloqueando o pagamento.

## Comandos e limites

Validação: `npm test` (compilação TypeScript e cliente; 49 testes aprovados, nenhum reprovado), verificação de sintaxe com `node --check dist/app.js` e ensaio SQLite descrito acima. Não houve escrita no banco real, alteração de arquivos do X-Plane nem intervenção no firewall.

A verificação continua baseada em amostras. Após uma interrupção longa, a plausibilidade entre duas posições não comprova a trajetória percorrida. Só o tempo efetivamente observado é contabilizado; os segundos offline são descartados.
