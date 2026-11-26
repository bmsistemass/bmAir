# Aparência do passageiro — personagem nativo do C172

O usuário confirmou que o boneco simples apareceu no X-Plane. O problema atual é a qualidade do modelo de teste: 488 triângulos, tronco e membros em caixas e uma paleta de oito cores.

A instalação já contém um personagem humano mais detalhado em `Aircraft/Laminar Research/Cessna 172 SP/objects/pilot/pilot.obj`: 20.218 triângulos e textura DDS 2048 × 2048, além de normal map. Foi implementado o carregamento direto desse objeto pelo SDK; o pacote não copia nem redistribui a arte do C172.

## Comportamento implementado

- O worker confere a aeronave, o hash do objeto e a presença das texturas. O ponto de referência do modelo original fica no perfil JSON e é subtraído de cada objeto da instância para transferir o personagem aos assentos de passageiros.
- A lista de animações da instância fixa `view_is_external=1`, yoke pitch/roll em zero e g normal em 1. Esses valores pertencem à instância; não alteram os datarefs reais do avião. Isso evita que o personagem suma na câmera interna ou acompanhe o manche do piloto.
- A roupa, headset, cintos e pose são os do piloto. Os três passageiros usam a mesma aparência. O posicionamento dos pés e dos cintos ainda exige observação no simulador.
- Modelo importado com `assets/source.json` tem prioridade. `simple-model.mode` força o modelo simples do pacote. Se o modelo nativo estiver ausente, alterado ou não carregar pelo SDK, o plugin volta ao modelo do pacote e registra o motivo.
- O log de sucesso identifica `modelo=cessna-native` ou `modelo=bundled` e o caminho efetivamente carregado.

O SDK permite offsets por objeto em `XPLMInstanceObject_t`; os valores de animação são fornecidos por instância em [XPLMInstanceSetPosition](https://developer.x-plane.com/sdk/XPLMInstanceSetPosition/).

Uma prévia local pode ser gerada com `python3 scripts/preview-native-passenger.py` (Pillow). A saída padrão é `/tmp/bm-native-passenger-preview.png`; ela renderiza os arquivos instalados, não mostra o X-Plane nem valida o encaixe dentro da cabine.

Validação realizada: o seletor escolheu `verified-c172-native` na instalação real, somente por leitura. Os testes nativos passaram para seleção/hash/texturas, translação da origem, valores de animação, três passageiros e retorno ao modelo simples após falha de carregamento. `npm test` passou 51 testes; o teste Python de atualização passou. `npm run prepare:3d` recompilou o pacote com SDK oficial e verificou as cinco entradas exportadas; `readelf` confirma ausência de libcrypto. Prévia local gerada e inspecionada. O novo uso do modelo ainda não foi executado dentro do simulador.

SHA-256 do módulo preparado: `4f043331f0887bcc5f790ea530b44286d845b24955386fd5d3472e43f275379f`.

## Atualizar

Feche completamente o simulador e execute na raiz do projeto:

```bash
bash plugin/scripts/install.sh "/caminho/para/X-Plane 12" "plugin/build/BMAirPassengers" --update
```

Reabra o C172 SP analógico, reinicie o BM Air e embarque um passageiro com 3D habilitado. `npm run check:3d` deve mostrar no log `modelo=cessna-native` após a criação. A atualização precisa ser executada no terminal do usuário porque a pasta real do simulador está disponível somente para leitura pelo agente. O instalador preserva a versão anterior em `Output/BMAirPassengers-backups/`.

## Modelo civil externo

Foi consultado o [personagem sentado da Innerscene](https://www.innerscene.com/tools/library/3d-parts/seated-with-open-posture-3d-person-resting-f87d1c8d), declarado CC0 pelo publicador. A tentativa de baixar o GLB voltou a falhar por DNS neste ambiente. Ele não foi incorporado e não é o modelo desta atualização. Seu encaixe e escala continuam pendentes, enquanto o nativo permite melhorar o visual sem download.
