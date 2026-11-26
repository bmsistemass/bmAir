# Diagnóstico do 3D — 25/11/2026

## Causa constatada

A pasta `Resources/plugins/BMAirPassengers` **não existe** na instalação real encontrada. Não existe `lin_x64/BMAirPassengers.xpl` e o `Log.txt` da sessão iniciada em 25/11/2026 às 09:01:29 não contém carregamento do plugin BM Air. O log mostra a variante analógica correta do C172 SP carregada como aeronave 0; o hash do ACF permanece igual ao perfil.

O banco foi consultado **somente para leitura**: 3D habilitado, limite visual 3, manifesto CE-001 embarcado com um passageiro. Ativar esse recurso no aplicativo registra a preferência, mas não compila nem instala o plugin. A ausência do módulo nativo é suficiente para impedir qualquer personagem, independentemente de qual modelo for escolhido.

Isso não comprova que todos os demais componentes estão isentos de erros; ainda não houve execução nativa nem validação visual. A entrega anterior continha fontes experimentais, não um `.xpl` pronto.

## Correções implementadas

- `npm run check:3d`: procura a instalação, o binário, seu cabeçalho ELF x86_64, o OBJ8, a textura PNG e mensagens do log. Apenas lê arquivos. Falha com código 2 quando falta instalação, binário ou ativos. `installed` significa arquivos encontrados, não instâncias renderizadas.
- O aplicativo passa a informar a ausência do plugin quando o 3D está ativado sem ACK, em vez de mostrar somente uma desconexão genérica. O botão informa que requer plugin instalado.
- O plugin registra `[BM Air]` no Log.txt para versões, estados, objeto carregado ou recusado, falhas de rede/pin e desativação.
- Falhas da thread de rede deixam de ser sobrescritas silenciosamente por `waiting` na flight loop. O último estado visual é preservado.
- Pacotes recebidos após o fechamento do canal não acessam um banco já fechado.
- CMake passou a ser opcional: há compilação direta com g++, mantendo o **SDK oficial obrigatório**. O build verifica as cinco entradas exportadas do plugin e gera pacote completo, sem instalar no simulador.
- `npm run prepare:3d` busca somente as fontes do SDK no repositório oficial e compila localmente. Pode usar um SDK local por `XPLANE_SDK`. Nenhum binário desconhecido é baixado/executado e nenhum instalador do X-Plane é acionado.
- Pasta de ativos alternativa permite usar um personagem externo convertido, preservando o original do projeto. O empacotamento limpa ativos antigos da saída para não misturar modelos/licenças de builds diferentes.

## Modelos prontos pesquisados

1. [Innerscene — Seated with open posture](https://www.innerscene.com/tools/library/3d-parts/seated-with-open-posture-3d-person-resting-f87d1c8d): personagem já sentado, estático, com roupa e texturas embutidas em GLB. O próprio publicador declara CC0 e origem MakeHuman CC0. A pose aberta exige conferir braços e encaixe na cabine. É o candidato escolhido para a tentativa de importação; **não foi baixado nem usado como modelo ativo aqui**.
2. [Kenney — Animated Characters 3](https://kenney-assets.itch.io/animated-characters-3): o publicador declara CC0, mas as poses anunciadas são idle/jump/running. Exigiria aplicar uma pose sentada e fazer bake do rig antes da conversão; não foi tratado como passageiro sentado pronto.
3. [Quaternius — Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html): publicador declara CC0 para a parte gratuita; personagens rigados requerem pose/bake. Não foi incorporado um pacote pago ou uma fonte sem licença.

Foi implementado `scripts/import-passenger-glb.py` para o candidato estático:

- Lê GLB 2 e buffers embutidos, aplica hierarquia/TRS, triangulação e orientação.
- Gera **OBJ8**, atlas PNG de cores/texturas, licença declarada e origem/SHA-256 do arquivo importado.
- Exige confirmação de pose sentada, licença, origem/autoria e posição do quadril. Não inventa um rig nem tenta converter uma pose em pé silenciosamente.
- Recusa skins/rigs, buffers externos, Draco, morphs não aplicados e outras configurações não suportadas.
- Preserva o arquivo fonte e recusa sobrescrever pasta de ativos não vazia.
- Texturas são reduzidas para atlas difuso; normais são recalculadas por face. PBR e animações não são preservados. Orientação, escala e encaixe ainda exigem observação.

Referência técnica: [especificação glTF 2.0 da Khronos](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html). Assinatura do log nativo: [XPLMDebugString](https://developer.x-plane.com/sdk/XPLMDebugString/).

## Execuções reais desta revisão

| Comando | Resultado |
| --- | --- |
| `npm run check:3d` | Código 2, `plugin_missing`; nenhum registro de carregamento |
| `npm run prepare:3d` | Falha do git: `Could not resolve host: github.com`; SDK não baixado, plugin não compilado |
| `bash plugin/scripts/fetch-ready-model.sh` | Falha do curl: `Could not resolve host: www.innerscene.com`; nenhum modelo ativo substituído |
| `npm test` | **42 testes passaram**, zero falhas, incluindo build |
| `python3 tests/model_import_test.py` | **3 testes passaram** com GLB próprio de teste: transformação/textura, preservação, rigs/buffers externos e entradas inválidas |
| `bash plugin/scripts/test-core.sh` | Parser C++ passou |
| `bash plugin/scripts/test-renderer-mocks.sh` | Adaptador passou com funções do SDK simuladas, incluindo diagnóstico de falha de rede |
| `bash -n plugin/scripts/*.sh` | Sintaxe aprovada |
| `node --check dist/app.js` | Sintaxe aprovada |

Os testes Python usam geometria de teste própria, não o modelo externo. Os testes C++ usam doubles, não o simulador. Não existe binário compilado com o SDK oficial nesta revisão, nem comprovação visual real. Não foram modificados o ACF, arquivos do X-Plane, firewall, carreira ou saldo.

## Para concluir no terminal normal do Mint

Na raiz do BM Air, com acesso normal à internet:

```bash
npm run prepare:3d
```

Se o SDK já estiver disponível localmente:

```bash
XPLANE_SDK=/caminho/para/xpsdk bash plugin/scripts/build.sh
```

Depois de **compilação bem-sucedida**, feche o X-Plane e instale explicitamente o pacote completo:

```bash
bash plugin/scripts/install.sh "/caminho/real/X-Plane 12" "plugin/build/BMAirPassengers" --install
```

Reabra o X-Plane, reinicie o backend e execute `npm run check:3d`. Confira o plugin no Plugin Admin e no Log.txt. Comece pela prova de um passageiro descrita no [README do plugin](../plugin/README.md). Só após a prova amplie para três.

Para experimentar o modelo pronto:

```bash
bash plugin/scripts/fetch-ready-model.sh
python3 scripts/import-passenger-glb.py plugin/downloads/innerscene-seated/rest-seated-open.glb --inspect
```

Defina o quadril e a escala após inspecionar. Exemplo de chamada, **com valores provisórios, não calibrados**:

```bash
python3 scripts/import-passenger-glb.py plugin/downloads/innerscene-seated/rest-seated-open.glb \
  --out plugin/custom-assets/innerscene-seated --already-seated --license-cc0 \
  --source-url https://www.innerscene.com/tools/library/3d-parts/seated-with-open-posture-3d-person-resting-f87d1c8d \
  --author "Innerscene / MakeHuman CC0" --hip 0 0.43 0 --scale 0.85 --facing=+Z
BM_PASSENGER_ASSETS="$PWD/plugin/custom-assets/innerscene-seated" npm run prepare:3d
```

O atlas requer Pillow (`python3-pil` no Mint). Confira `source.json`, largura e encaixe; a pose aberta pode exigir edição em um modelador antes de caber no C172. O comando gera um pacote novo; não instala nem substitui nada no simulador. O modelo simples atual continua disponível como fallback e já basta para provar o carregamento do plugin.
