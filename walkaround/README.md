# BM Air — Caminhada (experimental)

Plugin nativo independente para X-Plane 12 no Linux x86_64. Primeira versão para sair ao lado da aeronave, caminhar em primeira pessoa e voltar ao cockpit. Faz parte do BM Air e pode coexistir com BMAirPassengers. Não exige FlyWithLua nem um plugin comercial. Licença MIT, como o restante do código do BM Air.

## Preparar e instalar

Requisitos: g++, Python 3, binutils e o SDK oficial do X-Plane com `CHeaders/XPLM`. O build usa o SDK já existente em `plugin/vendor/xpsdk` ou o caminho definido por `XPLANE_SDK`. Não baixa dependências.

Na raiz do BM Air:

```bash
npm run prepare:walkaround
```

Saída: `walkaround/build/BMAirWalkaround-linux-x86_64.tar.gz` e pasta `walkaround/build/BMAirWalkaround/`. Com o X-Plane fechado, copie essa pasta para `X-Plane 12/Resources/plugins/` ou execute:

```bash
bash walkaround/scripts/install.sh "/caminho/X-Plane 12" --install
```

Estrutura instalada: `Resources/plugins/BMAirWalkaround/lin_x64/BMAirWalkaround.xpl`. O instalador recusa sobrescrever uma instalação existente com `--install`. Para atualizar com o simulador fechado, use `--update` no lugar de `--install`: a instalação anterior fica em `Output/BMAirWalkaround-backups/`, fora da busca de plugins. O atualizador exige o marcador BM Air e restaura a versão anterior se a troca falhar. Para remover, feche o simulador e remova apenas a pasta `BMAirWalkaround`.

## Usar no simulador

1. Carregue um voo e estacione em solo seco, fora de pausa e replay, abaixo de 0,5 m/s.
2. Abra **Plugins → BM Air - Caminhada → Sair da aeronave / voltar**.
3. **WASD** anda; **mouse** olha para os lados e para cima/baixo com **sensibilidade de 150%**. As **setas** também olham. Segure **C** para correr ou **X** para agachar.
4. **Esc**, o menu ou o comando de retorno devolvem a visão ao cockpit. Selecionar outra vista também encerra a caminhada, preservando a vista escolhida.
5. **M** pausa/retoma o olhar com o mouse para usar menus ou reposicionar o ponteiro quando ele alcançar a borda da tela. Ao retomar, o primeiro movimento estabelece uma nova referência sem girar a câmera.

Em **Configurações → Teclado/Joystick**, procure `bm_air/walkaround`. Há comandos de alternar/retornar, quatro direções, quatro movimentos de olhar, correr, agachar e `toggle_mouse` para ativar/desativar o olhar com mouse. Os comandos permitem controles personalizados; WASD, setas e M são os atalhos embutidos enquanto a caminhada está ativa. Durante a caminhada, essas teclas são consumidas após as janelas do simulador; fora dela, passam normalmente.

O mouse inicia ativo em cada saída. A sensibilidade de 150% corresponde a 0,225 grau por boxel do SDK (base de 100%: 0,15 grau); não depende do FPS nem altera a configuração global do mouse. O olhar vertical tem limite de ±80°. Pausa, foco em janela de outro plugin ou saída do ponteiro da área do simulador reiniciam a referência para evitar saltos ao voltar. O ponteiro não é capturado/recentralizado pelo sistema operacional; use M para reposicioná-lo sem mover a visão.

O estado de caminhada também é exposto pelo dataref inteiro somente leitura `bm_air/walkaround/active` (0/1). Esta versão é acionada no próprio X-Plane. A interface web do BM Air ainda não tem botão ou confirmação de caminhada; missões, saldo e embarque seguem suas regras atuais.

## Comportamento e limites

- A câmera inicia quatro metros à esquerda da referência da aeronave; não há perfis de portas. Essa distância pode coincidir com a fuselagem/asa de aeronaves grandes.
- A altura dos olhos acompanha o terreno (1,70 m; agachado, 1,05 m). Água, encostas muito íngremes e desníveis acima de 45 cm são recusados.
- Não há avatar em terceira pessoa, animação de saída, abertura de portas, colisão com prédios/aviões, caminhada em cabine, escadas ou inspeção de componentes. A sonda de terreno não fornece um sistema geral de colisões.
- Se a aeronave começar a andar, entrar em replay, trocar de modelo/cenário ou mudar de posição significativamente, a caminhada termina. Pausar congela os movimentos e limpa teclas retidas.
- O plugin recusa iniciar se outro plugin controlar a câmera. Se perder o controle durante o uso, libera as teclas sem tentar recuperar a câmera. Combinações com X-Camera, TrackIR e outros controladores precisam de teste real.
- Não move a aeronave, não aplica freio e não altera pesos, combustível ou carreira. A câmera é o único elemento deslocado.

## Validação

```bash
npm run test:walkaround
```

Testes C++ verificam movimento, velocidade diagonal, tempo de quadro, terreno, sensibilidade do mouse, limites de olhar, reinício da referência após pausa/perda de foco, tecla M, callback de perda da câmera, deslocamento da aeronave e limpeza ao desativar/recarregar, usando doubles de runtime contra os cabeçalhos oficiais. O build valida os cinco exports do SDK e produz um módulo ELF real. Isso não comprova o resultado visual no X-Plane.

Validação manual pendente: conferir altura/posição inicial no C172; andar em pátio plano e inclinado; tentar água/desnível; conferir mouse a 150%, M e ausência de saltos ao pausar/retomar; alternar vistas; voltar ao cockpit; iniciar táxi; trocar aeronave; desativar/reativar o plugin. Conferir mensagens `[BM Air Walkaround]` no `Log.txt` (versão 0.1.1). Não há teste visual concluído nesta entrega.

Referências oficiais: [câmera](https://developer.x-plane.com/sdk/XPLMCamera/), [terreno](https://developer.x-plane.com/sdk/XPLMProbeTerrainXYZ/), [teclado](https://developer.x-plane.com/sdk/XPLMRegisterKeySniffer/), [SDK](https://developer.x-plane.com/sdk/plugin-sdk-downloads/).
