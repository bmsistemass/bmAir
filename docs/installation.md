# Instalação do BM Air

O BM Air roda no computador e abre no navegador. O mesmo servidor entrega a interface e a API. É possível experimentar a demonstração sem instalar ou abrir o X-Plane.

## Requisitos

| Componente | Necessidade |
| --- | --- |
| Linux Mint | Plataforma usada no desenvolvimento. Outros sistemas não foram validados. |
| Node.js 24 ou superior e npm | Obrigatórios. O backend usa `node:sqlite`, incluído no Node; não instale um servidor SQLite separado. |
| Navegador atualizado | Para acessar a interface no PC ou tablet. |
| Internet | Para baixar o projeto e instalar dependências. A interface funciona sem CDN após a instalação. |
| Git | Apenas para clonar e atualizar pelo terminal. Download ZIP também funciona. |
| X-Plane 12 com Web API disponível | Para a carreira real. A leitura foi confirmada com X-Plane 12.4.4/API v3; a demonstração não exige simulador. |

O aplicativo principal não exige SDK do X-Plane, Python, CMake, compilador C++ ou plugin nativo. Esses componentes pertencem ao recurso 3D opcional descrito adiante.

## 1. Baixar o projeto

Na página de [bmsistemass/bmAir no GitHub](https://github.com/bmsistemass/bmAir), escolha **Code → Download ZIP**, extraia o arquivo e abra um terminal na pasta extraída que contém `package.json`.

Se preferir Git, clone por HTTPS:

```bash
git clone https://github.com/bmsistemass/bmAir.git
cd bmAir
```

Se já tem uma chave SSH configurada no GitHub, pode usar `git clone git@github.com:bmsistemass/bmAir.git` e depois `cd bmAir`. Para baixar um repositório público por HTTPS, não é necessário configurar SSH.

Execute os próximos comandos sempre nessa pasta.

## 2. Conferir o Node e instalar dependências

```bash
node --version
npm --version
```

O primeiro comando deve mostrar `v24` ou superior. Se estiver ausente ou for mais antigo, instale uma versão compatível do Node.js com npm e reabra o terminal antes de continuar. Não use `sudo npm` para instalar as dependências do projeto.

```bash
npm ci
npm run build
```

`npm ci` instala as versões fixadas em `package-lock.json`, incluindo as ferramentas de compilação. Não use `--omit=dev` antes do build. O build gera `build/` e `dist/`; essas pastas não precisam acompanhar o código no GitHub.

## 3. Configurar e iniciar

Sem configuração adicional, o BM Air escuta em `0.0.0.0:3000` e guarda os dados em `./data`. Para personalizar, copie o exemplo uma vez:

```bash
cp .env.example .env
```

Edite `.env` em um editor de texto:

| Variável | Padrão | Uso |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Permite acesso pelo PC e pela rede local. Use `127.0.0.1` para acesso somente no próprio PC. |
| `PORT` | `3000` | Porta HTTP do BM Air. |
| `BM_DATA_DIR` | `./data` | Pasta dos bancos, criada automaticamente. Caminhos relativos partem da pasta em que o servidor foi iniciado. |
| `BM_XPLANE_ROOT` | Não definido | Caminho opcional da instalação para `npm run check:3d`. Não configura a conexão HTTP com o simulador. |

O `.env` é carregado por `npm start` e não deve ser enviado ao GitHub. O endereço e a porta **do X-Plane** são configurados na interface do BM Air, em **Configurações**.

```bash
npm start
```

Mantenha esse terminal aberto e acesse **http://localhost:3000**. Se mudou `PORT`, use a porta escolhida. Para encerrar, pressione `Ctrl+C`. Alterações no `.env` exigem reiniciar o servidor.

## 4. Experimentar sem simulador

1. Selecione **Demo** no menu.
2. Aceite um contrato e clique em **Preparar telemetria na origem**.
3. Clique em **Validar origem e iniciar**.
4. No **Laboratório de voo**, escolha um cenário e clique em **Reproduzir voo**.

A demonstração usa um banco separado, repõe contratos após conclusão/cancelamento e não controla o plugin real. Ela permite conferir a instalação antes de configurar o X-Plane.

## 5. Conectar ao X-Plane

1. No mesmo PC, abra o X-Plane e carregue o **Cessna 172 SP**, parado em a origem do contrato escolhido. A malha inclui SBFZ, SNIG, SBJU, SBAC, SBJE, SNWS e SNWC; confira a disponibilidade do aeroporto no cenário instalado.
2. No BM Air, selecione **Carreira** e abra **Configurações**.
3. Comece com host `127.0.0.1` e porta `8086`. Se iniciou o simulador com `--web_server_port=...`, informe essa porta.
4. Confira a política de tráfego nas configurações de rede do X-Plane e clique em **Reconectar** no BM Air.
5. Confira o diagnóstico da conexão. Para um teste pelo terminal, com o simulador carregado e o projeto compilado, execute:

```bash
npm run check:xplane -- 127.0.0.1 8086
```

O diagnóstico apenas lê dados. Host, porta e regras são salvos separadamente em Carreira e Demo. O [roteiro do primeiro voo](../README.md#conexão-e-primeiro-voo-real) explica o embarque, a validação da origem e o estacionamento no destino. Peso, combustível e balanceamento são preparados manualmente no simulador.

## Acessar pelo tablet

Execute o BM Air no PC, mantenha PC e tablet na mesma rede local e deixe `HOST=0.0.0.0`. No Linux, consulte o IP local com `hostname -I`. No navegador do tablet, abra `http://IP-DO-PC:3000`, substituindo o IP e, se necessário, a porta.

`localhost` no tablet aponta para o próprio tablet. Apenas o backend do PC precisa acessar o X-Plane. Se houver bloqueio, confira as permissões da rede e do firewall. O BM Air não tem autenticação e foi feito para uma rede local confiável; não publique sua porta na internet.

## Passageiros 3D opcionais

Missões e manifesto funcionam sem o plugin. O 3D é experimental, fica desativado por padrão e exige **Linux x86_64**, X-Plane **12.4.4 ou superior**, SDK oficial com `XPLMCreateInstanceEx`, g++, Python 3 e binutils. CMake 3.16+ é opcional. O adaptador aceita a variante analógica do C172 SP e os Bonanza `MP_A36.acf`/`MP_A36_TN.acf` identificados pelos perfis/hashes do projeto; outras variantes podem ser recusadas mesmo na mesma versão do simulador.

Depois de instalar essas ferramentas no sistema, execute na raiz do projeto:

```bash
npm run prepare:3d
```

Esse comando baixa o SDK oficial com Git para `plugin/vendor/xpsdk` e compila. Se já tem o SDK, use o caminho da pasta que contém `CHeaders`:

```bash
XPLANE_SDK="/caminho/para/xpsdk" bash plugin/scripts/build.sh
```

Após a compilação, feche o X-Plane e instale o pacote gerado, substituindo o caminho do simulador:

```bash
bash plugin/scripts/install.sh "/caminho/para/X-Plane 12" "plugin/build/BMAirPassengers" --install
```

Reabra o simulador e diagnostique a instalação:

```bash
npm run check:3d -- "/caminho/para/X-Plane 12"
```

Siga a [prova de um passageiro e as limitações do plugin](../plugin/README.md#instalação-manual-e-prova-de-um-passageiro-primeiro) antes de ativar vários ocupantes. O arquivo em `artifacts/` citado nos relatórios históricos é um pacote antigo de fontes e não é necessário para instalar a partir do GitHub. Modelos proprietários são lidos da instalação do usuário, sem serem distribuídos pelo projeto.

## Atualizar preservando a carreira

1. Pare o BM Air com `Ctrl+C`.
2. Faça uma cópia da pasta indicada por `BM_DATA_DIR` e guarde também o `.env`. Com o servidor parado, a cópia da pasta inteira inclui os arquivos auxiliares do SQLite.
3. Se instalou com Git, execute `git pull --ff-only`. Se usou ZIP, extraia a nova versão em outra pasta e copie para ela o `.env` e os dados; confira `BM_DATA_DIR` se ele aponta para um caminho externo.
4. Na pasta atualizada, execute:

```bash
npm ci
npm run build
npm start
```

Recarregue a página no navegador. A atualização da malha acrescenta contratos automaticamente e preserva os antigos, mesmo se todos já foram concluídos. As migrações são aplicadas ao iniciar; não apague `career.sqlite` para atualizar. Se mudou o código do plugin, recompile-o e, com o X-Plane fechado, execute o mesmo comando de instalação trocando `--install` por `--update`. O instalador guarda uma cópia da versão anterior em `Output/BMAirPassengers-backups/`.

## Repor contratos em uma carreira existente

A versão atual repõe até 12 ofertas ao iniciar e após concluir/cancelar missões. Para acrescentar contratos imediatamente em um banco já criado, sem reinicializar uma missão em voo, use na raiz do projeto compilado:

```bash
npm run missions:refresh
```

O comando usa a carreira por padrão, respeita `BM_DATA_DIR` e cria um backup consistente na subpasta `backups/` antes de migrar a progressão/categorias e inserir ofertas. Para a demonstração, use `npm run missions:refresh -- demo`. A progressão é calculada uma vez a partir do histórico e ofertas antigas podem receber categorias. Saldo, voos históricos, manifesto, configurações e missão ativa são preservados. Consulte as [regras de carreira](career.md). Reinicie o backend atualizado quando puder para habilitar a reposição contínua após cada voo.

## Recursos de operação

Após reiniciar a versão atualizada, abra **Operação** para conexões com várias etapas, frota, demanda e conquistas. O C172 inicial é preservado como próprio. O uso de outro modelo exige carregá-lo manualmente no X-Plane; o aplicativo não distribui aeronaves do simulador. Consulte [o guia da operação](operations.md).

## Horários e espera do aeroporto

Contratos novos mostram saída/chegada previstas e conservam os horários reais. Há tolerância de 30 minutos, ampliada pela espera aeroportuária registrada em Meu voo. Atrasos além disso geram multa e retirada de XP acumulado; voos antigos não recebem cobranças retroativas. O embarque antecipado continua permitido. Veja [o guia de horários](schedules.md).

## Problemas comuns

| Sintoma | O que conferir |
| --- | --- |
| `node`/`npm` não encontrado ou `EBADENGINE` | Instale Node.js 24+ com npm e reabra o terminal. |
| Erro de `node:sqlite` ou opção `--env-file-if-exists` desconhecida | Confirme qual executável `node --version` está usando; a versão precisa ser 24+. O aviso de SQLite experimental, sozinho, não indica falha. |
| `tsc` ausente | Rode `npm ci` sem omitir dependências de desenvolvimento. |
| `build/server/index.js` ausente ou interface indisponível | Execute `npm run build` na pasta que contém `package.json` antes de `npm start`. |
| `EADDRINUSE` | A porta já está ocupada. Encerre outra instância ou altere `PORT` no `.env` e reinicie. |
| Falha no download de dependências | Confira conexão, proxy e acesso ao registro npm; depois repita `npm ci`. |
| X-Plane desconectado ou HTTP 403 | Carregue um voo, confira host/porta e a política de tráfego do simulador; execute `check:xplane`. |
| Tablet não acessa | Use o IP do PC, a mesma rede, `HOST=0.0.0.0` e confira firewall/isolamento entre dispositivos. |
| SQLite sem permissão de escrita | Escolha uma pasta gravável em `BM_DATA_DIR` e reinicie a partir da raiz do projeto. |
| Passageiros 3D não aparecem | Ativar a preferência não instala o plugin. Confira a compilação, instalação, compatibilidade da aeronave e `check:3d`. |

Para verificar o código localmente, execute `npm test`. Os testes não comprovam o funcionamento visual dentro do simulador. Ao relatar um problema, inclua os comandos usados e as versões do Node, sistema e X-Plane, sem anexar seu `.env` ou banco pessoal.
