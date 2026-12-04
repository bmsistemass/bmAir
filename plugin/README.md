# BM Air Passengers — protótipo Linux opcional

**Ajuste de 03/12/2026:** a primeira imagem do Bonanza no simulador mostrou passageiros afundados nos bancos e pouca separação entre a fileira dianteira e a central. Os perfis A36 e A36 TN agora elevam os cinco passageiros em 18 cm e recuam a fileira central em 22 cm. Após o usuário relatar as costas afastadas do encosto e a perna sobre o manete de mistura, somente o passageiro dianteiro direito foi recuado em 10 cm em relação ao primeiro ajuste, preservando sua altura e os demais assentos. A orientação dos bancos foi preservada. O novo encaixe ainda precisa de conferência no simulador após atualizar o plugin com o X-Plane fechado.

**Atualização de 02/12/2026:** suporte adicionado ao Bonanza A36 e A36 Turbo Normalized instalado em `Aircraft/Mods/Bonanza V35/`, com até cinco passageiros 3D. A fileira central usa rotação de 180 graus. Posições e CG vêm dos ACF e da geometria de `objects/Seats.obj`, com os dados registrados em `profiles/bonanza-a36.json` e `profiles/bonanza-a36-tn.json`. O piloto permanece livre. As posições do Bonanza ainda exigem conferência visual dentro do X-Plane.

Para usar, atualize o plugin com o simulador fechado, reinicie o BM Air, selecione a variante correspondente na frota, carregue-a no X-Plane e registre o embarque. Em **Meu voo**, ative 3D e selecione o limite de 1, 3 ou 5 passageiros. O C172 conserva o limite máximo de três. O manifesto determina quantas pessoas aparecem; selecionar cinco não cria passageiros fora da missão.

**Estado atualizado em 25/11/2026:** o usuário confirmou o encaixe do personagem do C172. Esta revisão adiciona três aparências de personagens já instalados no simulador, com escolha estável por missão e modelos distintos entre os assentos. Os modelos novos ainda precisam de conferência na cabine. O módulo está em `plugin/build/BMAirPassengers/lin_x64/BMAirPassengers.xpl` e o pacote completo em `plugin/build/BMAirPassengers-linux-x86_64.tar.gz`. Veja as [variações e o comando de atualização](../docs/3d-passenger-variations-2026-11-25.md). Não instale os doubles de teste como SDK. O recurso fica desativado por padrão no BM Air; embarque e manifesto funcionam sem ele.

A abordagem é um plugin com associação nativa ao interior do avião. Não altera o ACF e não usa a Web API para inserir geometria. O SDK 4.4 documenta `XPLMCreateInstanceEx` com `xplm_CoordSpace_AircraftInterior`; a biblioteca do X-Plane instalado exporta essa função. O SDK exige X-Plane 12.4.4 ou superior.

Fontes oficiais: [SDK](https://developer.x-plane.com/sdk/), [downloads](https://developer.x-plane.com/sdk/plugin-sdk-downloads/), [repositório do SDK](https://github.com/X-Plane/xpsdk), [cabeçalho com associação à aeronave](https://github.com/X-Plane/xpsdk/blob/master/CHeaders/XPLM/XPLMInstance.h), [instâncias](https://developer.x-plane.com/sdk/XPLMInstance/), [identificação da aeronave](https://developer.x-plane.com/sdk/XPLMGetNthAircraftModel/), [carga assíncrona de objetos](https://developer.x-plane.com/sdk/XPLMLoadObjectAsync/).

## Compatibilidade e modelo

Perfis identificados por caminho e SHA-256:

- `Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf`: três assentos de passageiros.
- `Aircraft/Mods/Bonanza V35/MP_A36.acf`: cinco assentos de passageiros.
- `Aircraft/Mods/Bonanza V35/MP_A36_TN.acf`: cinco assentos de passageiros.

Os hashes e coordenadas estão nos JSON de `profiles/`; a geração mantém os identificadores TypeScript e C++ sincronizados. Uma variante modificada ou fora desses caminhos é recusada.

G1000, hidroavião, SR22, cópias modificadas e outras aeronaves são recusados pelo adaptador visual. O manifesto continua disponível. Identificação pelo SDK usa o índice 0 (aeronave do usuário); o hash é calculado em uma thread de trabalho. A leitura REST adicional do caminho usa o dataref comprovado no catálogo local `sim/aircraft/view/acf_relative_path`, tipo `data`, decodificado de base64.

Por padrão o plugin procura três personagens instalados: jaqueta escura do SF50, roupa verde do Aerolite e jaqueta com emblemas do S-76. Carrega os objetos diretamente, com hash e texturas verificados. Um deslocamento estável por carreira/missão distribui o catálogo entre os assentos; mudanças de revisão e limite visual não alteram a aparência do mesmo passageiro. Cada personagem conserva sua origem; cada aeronave usa suas próprias coordenadas de assentos e CG. O modelo base do C172 é localizado a partir da raiz do simulador mesmo quando o Bonanza está carregado. Os personagens ainda possuem acessórios de aviação e poses originais.

Se uma variante estiver ausente ou alterada, o catálogo inclui o modelo do C172 como fallback. Falha ao carregar um assento tenta o C172 e depois o modelo simples, sem substituir os outros personagens. Modelos importados explicitamente continuam tendo prioridade. Nenhum recurso proprietário é copiado para o projeto ou para o pacote.

`assets/seated-passenger.obj` continua como fallback: **OBJ8 do X-Plane** próprio, com 488 triângulos e paleta simples. Licença CC0-1.0 e origem em `assets/LICENSE.txt`. Um modelo importado em `assets/source.json` tem prioridade sobre o personagem do C172. Criar `simple-model.mode` na pasta do plugin força o modelo do pacote; remova com o simulador fechado para voltar à seleção automática. O código C++ usa licença MIT.

`assets/passenger-preview.png` é uma renderização externa da geometria, **não** uma imagem do simulador. Os perfis JSON guardam as estimativas dos assentos de passageiro, os eixos e o CG de referência. A geração sincroniza os identificadores TypeScript e C++:

```bash
python3 scripts/generate-plugin-profile.py
python3 scripts/generate-passenger.py
```

Os comandos acima são executados na raiz do projeto BM Air. Para gerar a prévia opcional, use `python3 scripts/preview-passenger.py` em um ambiente com Pillow.

## Compilar no Mint

Requisitos: g++, Python 3, binutils, Linux x86_64 e **SDK oficial 4.4** com `CHeaders/XPLM`. CMake 3.16+ é opcional; sem ele, o script usa g++ diretamente. As ferramentas comuns podem ser instaladas pelo gerenciador de pacotes oficial do Mint (`build-essential`, `cmake`, `python3`). Nenhum instalador é executado automaticamente. O hash SHA-256 está incorporado ao módulo e não exige OpenSSL.

Obtenha o SDK na página oficial acima, extraia ou clone o repositório oficial e aponte para a pasta que contém `CHeaders`:

```bash
export XPLANE_SDK=/caminho/para/xpsdk
bash plugin/scripts/build.sh
```

O script usa CMake/CTest quando disponíveis, ou compila diretamente com g++ e executa testes de protocolo e SHA-256. O pacote nativo, **se a compilação terminar com sucesso**, será `plugin/build/BMAirPassengers-linux-x86_64.tar.gz`. O script não copia nada para o simulador. SDK symbols permanecem resolvidos pelo X-Plane em runtime; o módulo depende das bibliotecas padrão, pthread e libdl do sistema.

Nesta entrega foi preparado `artifacts/BMAirPassengers-source-experimental.tar.gz`: pacote de **fontes**, ativos e instruções, sem binário. Ele não é um pacote instalável diretamente no X-Plane. Extraia sua raiz BM Air e execute o build acima após disponibilizar o SDK/ferramentas.

Os scripts de instalação e remoção também são fornecidos, para execução **manual pelo usuário**, com o simulador fechado. Não foram executados contra a instalação real nesta entrega:

```bash
bash plugin/scripts/install.sh "/caminho/X-Plane 12" "plugin/build/BMAirPassengers" --install
bash plugin/scripts/install.sh "/caminho/X-Plane 12" "plugin/build/BMAirPassengers" --update
bash plugin/scripts/remove.sh "/caminho/X-Plane 12" --remove
```

A instalação inicial recusa sobrescrever um destino existente e exige um módulo ELF x86_64. `--update` exige o marcador BM Air, preserva `proof.mode` e `simple-model.mode` e guarda a instalação anterior em `Output/BMAirPassengers-backups/`, fora da busca de plugins. Ambos recusam a operação se detectarem o processo X-Plane. A remoção por script exige o marcador criado pelo instalador; para cópia manual, use a remoção manual descrita abaixo.

## Instalação manual e prova de UM passageiro primeiro

Somente depois de compilar com o SDK oficial:

1. Feche o X-Plane e extraia o pacote nativo gerado. Copie manualmente a pasta `BMAirPassengers` para `X-Plane 12/Resources/plugins/`. A estrutura deve conter `BMAirPassengers/lin_x64/BMAirPassengers.xpl`, `assets/` e `profiles/`.
2. Para a prova isolada, crie manualmente um arquivo vazio **`proof.mode`** dentro de `BMAirPassengers/`. Esse modo não lê missões e não altera a carreira. Ele tem prioridade sobre a comunicação com o backend.
3. Abra a variante analógica exata do C172 SP e pare no solo, sem pausa ou replay. Confira no Plugin Admin se o plugin carregou. Ele recusa versões abaixo de 12.4.4/SDK 4.4 e precisa dos datarefs de solo, velocidade, pausa, replay e deslocamento do CG.
4. A prova pede uma instância no assento dianteiro direito. Use a câmera interna para olhar à direita e inspecione cabeça, quadril, pés e distância até o painel. Pela câmera externa, verifique as janelas quando a cabine permitir.
5. Faça curvas, subida, descida e um trajeto suficiente para mudanças de coordenadas locais. O passageiro deve acompanhar o avião sem deslizar. Esta etapa de observação **ainda não foi realizada** nesta entrega.
6. Se o passageiro flutuar ou atravessar partes da cabine, ajuste as coordenadas no JSON de perfil, gere novamente e recompile. As posições foram estimadas por inspeção geométrica; não estão calibradas visualmente.
7. Depois de conferir a prova, feche o simulador e remova `proof.mode`. Reabra o X-Plane, execute o BM Air atualizado, registre um embarque e ative o 3D experimental em Meu voo. O limite inicial continua sendo **um** personagem.
8. Só depois de verificar o primeiro assento, selecione até três no C172 ou até cinco no Bonanza no limite visual. Confira os assentos traseiros da mesma forma. O assento dianteiro esquerdo nunca é ocupado por este plugin.

O backend não mostra “personagens visíveis” pelo envio de um comando. “Confirmado pelo plugin” exige revisão, carreira, missão, arquivo ACF, hash e máscara de assentos correspondentes; isso confirma chamadas de criação/posicionamento, **não pixels observados**.

## Fluxo normal, comunicação e limpeza

UDP v1 é restrito a `127.0.0.1:39072` no backend. O plugin usa porta local efêmera e aceita respostas somente dessa porta/endereço, com seu nonce. Tablet acessa somente o HTTP normal do BM Air. Demo não envia estados ao plugin.

- A thread de trabalho realiza rede, leitura do marcador e hash do ACF. Nenhuma chamada do SDK ocorre nela.
- A flight loop após o modelo de voo realiza identificação, carga assíncrona do modelo, criação e posicionamento relativo ao avião. O SDK transforma a associação com o avião; não há transformação manual para coordenadas globais.
- Posições do perfil são convertidas do referencial do OBJ para o CG e corrigidas pelos offsets laterais/longitudinais atuais, lidos do simulador. Esses cálculos ainda exigem conferência no avião real.
- Revisões repetidas não recriam instâncias; estados antigos ou com conteúdo diferente na mesma revisão são recusados. O plugin envia ACK somente após as instâncias esperadas existirem e receberem posição.
- Desconexão temporária do backend conserva o último estado e os passageiros durante o voo. O indicador no BM Air expira em três segundos e volta a sincronizar ao receber ACK atual.
- Cancelamento com remoção pendente mantém a ocupação. O backend e o plugin adiam a remoção até a parada no solo. Desativar 3D explicitamente é uma preferência visual, sem mudar a missão.
- Troca de aeronave destrói instâncias e libera o objeto, invalidando cargas antigas. Aeronave incompatível nunca recebe posições de outro perfil. A troca de aeronave também invalida o comando anterior e callbacks pendentes dos cinco assentos.
- O carregamento assíncrono do SDK não pode ser cancelado. No Linux, o módulo é mantido mapeado com `RTLD_NODELETE`, obtido pela thread antes de solicitar carga, para que um callback tardio possa liberar o objeto com segurança após a desativação. Instâncias, flight loop e rede são encerrados; o mapeamento de código fica até fechar o X-Plane. O descarregamento real continua na lista de validação pendente.

## Remover

No BM Air, desative passageiros 3D. Feche o X-Plane e remova **somente** `Resources/plugins/BMAirPassengers/`. Nenhum arquivo original da aeronave precisa ser restaurado. Manifestos, missões, saldo e histórico permanecem nos bancos do BM Air.

## Testes e limites

```bash
bash plugin/scripts/test-core.sh
bash plugin/scripts/test-renderer-mocks.sh
npm test
```

O primeiro compila/executa o parser de protocolo sem SDK. O segundo compila o código do adaptador contra **doubles explícitos** e testa associação, repetição, três assentos, remoção adiada, troca de avião e callback tardio. Ele **não** confirma compatibilidade ABI, SDK oficial ou desenho no X-Plane, e nunca gera um `.xpl`.

O build oficial foi concluído em 25/11, após disponibilização do SDK no diretório `plugin/vendor/xpsdk`. A ausência de CMake foi contornada pelo build direto com g++. As dependências dinâmicas foram encontradas neste Linux. A falta de validação dentro do simulador ainda bloqueia a prova visual; compilação e mocks não demonstram passageiros visíveis. O 3D continua experimental e desligado por padrão. Veja o [registro da compilação e instalação manual](../docs/3d-native-build-2026-11-25.md).


## Diagnóstico e modelo pronto — revisão de 25/11

`npm run check:3d` constatou que o plugin **não estava instalado** na sessão real, apesar de o aplicativo ter 3D habilitado. O módulo é necessário mesmo para modelos prontos. Os comandos agora são:

```bash
npm run check:3d
npm run prepare:3d
```

O segundo busca o SDK oficial por git e compila, sem instalar. Se não houver rede, forneça `XPLANE_SDK` local. Para uma instalação em outro caminho, informe a pasta como argumento de `check:3d` ou use `BM_XPLANE_ROOT`. Depois de compilar, instale manualmente com o simulador fechado. O log nativo passa a ter mensagens `[BM Air]`.

Há importador de personagens estáticos GLB já sentados para OBJ8, com atlas de textura e registro de licença/origem, e suporte a pasta de ativos alternativa pelo build. A tentativa de baixar o modelo CC0 selecionado falhou por DNS; ele não foi integrado como modelo ativo. Comandos, fonte e limitações estão no [relatório de diagnóstico](../docs/3d-diagnosis-2026-11-25.md). O modelo próprio atual não foi substituído.
