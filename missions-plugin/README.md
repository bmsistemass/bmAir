# BM Air — Central de missões

Plugin nativo **BMAirMissions** para X-Plane 12.4.4+ no Linux x86_64. Abre uma janela redimensionável dentro do simulador, com um painel compacto da carreira e acesso à interface completa na mesma janela.

## Como usar

1. Na raiz do projeto BM Air, execute `npm run build` após atualizar e `npm start` para ligar o servidor. Os bancos existentes são preservados; não execute outra instância usando os mesmos bancos.
2. Abra o X-Plane e acesse **Plugins → BM Air - Missoes → Abrir central de missoes**.
3. Use as abas **Resumo, Contratos, Meu voo, Carreira, Frota, Conexões, Histórico e Ajustes**. Cada página resume até três cartões. As saídas na localização da carreira aparecem primeiro nos contratos.
4. Em **Meu voo**, registre embarque/desembarque, valide a origem ou retome a missão. Decolagem, chegada, estacionamento e pagamento continuam automáticos pelas regras atuais. A janela pode ser fechada durante o voo; o servidor continua acompanhando.
5. Use **Interface completa** para acessar todos os detalhes, filtros, formulários e gráficos existentes. O link **Voltar ao painel compacto** retorna à central. Não é necessário abrir navegador ou tablet.

Compra, aluguel, devolução, revisão, definição de base, reposicionamento, conexões, espera aeroportuária, passageiros 3D e configurações estão disponíveis no modo compacto. O histórico reúne resultados e extrato. Demanda, categorias e conquistas ficam em Carreira; cobranças diárias ficam em Frota. O laboratório Demo permanece na aplicação web normal; o painel compacto opera apenas a carreira real.

O servidor Node.js continua necessário. O plugin não o inicia nem o encerra, não copia bancos e não implementa uma segunda economia. O mesmo estado e as mesmas validações atendem jogo, navegador e tablet. O plugin apenas abre a interface usando o navegador integrado do SDK; não exige FlyWithLua, libcurl, CEF distribuído separadamente ou conexão com a internet.

## Compilar e instalar

Requisitos de build: g++, Python 3, binutils e SDK oficial 4.4 com `XPLMWindowSetURL` em `CHeaders/XPLM/XPLMDisplay.h`. O SDK existente em `plugin/vendor/xpsdk` é usado por padrão; alternativamente defina `XPLANE_SDK`.

```bash
npm run prepare:missions
```

Saídas: `missions-plugin/build/BMAirMissions/` e `missions-plugin/build/BMAirMissions-linux-x86_64.tar.gz`. Com o simulador fechado:

```bash
bash missions-plugin/scripts/install.sh "/caminho/X-Plane 12" --install
```

O instalador verifica o módulo ELF e a existência das funções de navegador no XPLM instalado. A pasta final é `Resources/plugins/BMAirMissions/`, com `lin_x64/BMAirMissions.xpl` e `ui/offline.html`. Não substitui os plugins de passageiros ou caminhada.

Para atualizar, use `--update`. A instalação anterior fica em `Output/BMAirMissions-backups/` e `backend-port.txt` é preservado. Para remover, feche o X-Plane e remova apenas `Resources/plugins/BMAirMissions/`.

## Conexão e atalhos

Endereço padrão: `http://127.0.0.1:3000/cockpit`. Para outra porta, crie `backend-port.txt` na pasta instalada do plugin, contendo apenas o número da porta do **servidor BM Air**, e reinicie o X-Plane. A porta da API do X-Plane é uma configuração diferente, disponível em Ajustes. Apenas o backend local é usado pelo plugin.

O menu inclui recarregar/reconectar e abrir a interface completa. Em **Configurações → Teclado/Joystick**, procure:

- `bm_air/missions/toggle`: abrir/fechar a janela.
- `bm_air/missions/reload`: recarregar o painel compacto.
- `bm_air/missions/full`: abrir a interface completa no jogo.

Se o servidor estiver desligado, uma página local explica como iniciá-lo e oferece **Tentar conectar novamente**. O painel informa perda de conexão e bloqueia ações com dados antigos. Cancelamentos, compras, aluguéis e alterações de configuração pedem confirmação. Requisições POST não são reenviadas automaticamente após um timeout; confira o estado antes de tentar outra vez.

O painel compacto usa comandos assinados, de uso único e válidos por dois minutos. Mudanças relevantes em outra tela invalidam botões antigos; o servidor sempre aplica as regras existentes. Configurações são alteradas campo a campo, sem substituir silenciosamente outros valores. Reiniciar o servidor invalida botões emitidos antes do reinício.

## Validação e limites

```bash
npm test
npm run test:missions
```

Os testes HTTP cobrem projeção/paginação, ações reais da carreira, sincronização com os endpoints existentes, bloqueio de contexto antigo, edição de configurações, assinatura, expiração e repetição. Os testes nativos usam doubles explícitos contra o SDK oficial: janela, menus, comandos, erro de navegação, reconexão e limpeza. O build valida os cinco exports do SDK. Isso não substitui testar o navegador integrado no simulador.

Validação visual no X-Plane ainda pendente: abrir/fechar/redimensionar; mouse, rolagem e digitação; alternar compacto/completo; registrar embarque e acompanhar um voo; desconectar/reiniciar o backend; verificar convivência com os plugins de caminhada e passageiros. Confira mensagens `[BM Air Missions]` no `Log.txt`. Requer runtime com navegador integrado; a presença das funções foi conferida na instalação local, mas isso não comprova a renderização.

O painel web foi exercitado em Chrome headless com uma carreira temporária: 960×780 e 600×480 sem overflow horizontal, aceite com confirmação, embarque, cancelamento de confirmação, edição decimal preservada durante atualização, troca compacto/completo e queda/recuperação da conexão. O conjunto do aplicativo passou em 186 testes. As imagens dessa verificação são externas ao X-Plane.

Pesos, combustível, portas e troca de modelo continuam manuais no X-Plane. Não há alteração do modelo de voo nem dependência de uma aeronave específica para o painel de missões.

Referências: [SDK oficial](https://developer.x-plane.com/sdk/plugin-sdk-downloads/), [janelas](https://developer.x-plane.com/sdk/XPLMDisplay/). Os contratos do navegador integrado estão nos cabeçalhos oficiais `XPLMDisplay.h` e `XPLMUtilities.h` do SDK 4.4.
