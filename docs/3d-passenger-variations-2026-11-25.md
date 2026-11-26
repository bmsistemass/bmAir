# Variações dos passageiros — 25/11/2026

O usuário confirmou que o personagem nativo do C172 ficou bem encaixado e pediu variações para evitar cópias do piloto. O catálogo agora usa três personagens existentes na instalação:

| Aparência | Origem local |
| --- | --- |
| Jaqueta escura, cabelo e óculos diferentes | Cirrus Vision SF50 |
| Roupa verde, cabelo preso e capacete | Aero-Works Aerolite 103 |
| Jaqueta com emblemas e camiseta clara | Sikorsky S-76 |

Os objetos e texturas são lidos diretamente do simulador. O pacote contém apenas os caminhos, hashes e origens dos modelos. Os personagens mantêm acessórios e roupas de aviação; ainda não é um catálogo de pessoas com roupas civis.

## Seleção e posicionamento

O plugin confere o ACF do C172, os hashes dos modelos e a existência das texturas antes de habilitar o catálogo. Um índice derivado da carreira e missão rotaciona a lista: três assentos ocupados recebem aparências diferentes quando os três modelos estão disponíveis. A seleção é estável em novas revisões, mudança do limite de um para três e reinício com a mesma instalação.

As coordenadas dos assentos já usadas no C172 permanecem iguais. Cada personagem tem sua própria origem, descrita no perfil. As novas origens foram estimadas por inspeção da geometria e por prévias da pose neutra; o encaixe dos novos modelos ainda precisa ser conferido dentro do avião. A confirmação anterior do usuário se aplica ao modelo original do C172.

Os valores de animação pertencem somente às instâncias: câmera externa em 1 para manter a pessoa visível na cabine, manche e leme neutros e aceleração normal em 1. Nenhum comando real de voo é escrito. A versão desta revisão guarda um objeto/callback por assento; falhas e callbacks atrasados são tratados individualmente.

Modelo importado com `assets/source.json` e `simple-model.mode` continuam tendo prioridade. Na ausência de uma variante, o catálogo inclui o modelo original do C172. Se o SDK recusar um personagem, apenas aquele assento tenta o C172 e depois o modelo simples. A repetição de estados não repete indefinidamente uma carga que falhou.

## Prévia e aplicação

Para gerar a comparação com os arquivos instalados:

```bash
python3 scripts/preview-native-passenger.py --catalog --out /tmp/bm-passenger-variations-preview.png
```

Essa é uma renderização externa ao simulador. O renderizador de prévia foi estendido para aplicar as transformações hierárquicas e os keyframes da pose neutra; isso é necessário porque o Aerolite guarda cabeça e membros em coordenadas locais.

Feche completamente o X-Plane e execute na raiz do projeto:

```bash
bash plugin/scripts/install.sh "/caminho/para/X-Plane 12" "plugin/build/BMAirPassengers" --update
```

Reabra o C172 SP analógico, reinicie o BM Air e teste uma missão com três passageiros e limite visual 3. O log identifica `modelo=casual-dark`, `modelo=casual-green` e `modelo=casual-patches`, com o índice do assento e caminho carregado. O modo de prova continua mostrando somente uma pessoa.

O instalador guarda a versão anterior em `Output/BMAirPassengers-backups/`. A instalação real permite somente leitura pelo agente, então a aplicação precisa ser feita no terminal do usuário.

## Validação desta revisão

O seletor encontrou e validou os três modelos na instalação real, somente por leitura. Os testes C++ passaram para modelos diferentes por assento, estabilidade entre revisões, origens individuais, catálogo incompleto, falha isolada de carregamento e callbacks atrasados após trocar missão/aeronave. `npm test` passou 51 testes; o teste Python do instalador e a sintaxe dos scripts passaram. A comparação visual foi gerada em `/tmp/bm-passenger-variations-preview.png` e inspecionada. O build oficial concluiu e as cinco entradas SDK estão exportadas; o módulo continua sem libcrypto. O carregamento das novas aparências no simulador não foi realizado pelo agente.

SHA-256 do módulo preparado: `a6113dd929c1d0efd9b3525daa991922b9b65632fcc76c4e9c4e1ceff68c88da`.
