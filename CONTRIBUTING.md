# Como contribuir

Para preparar o ambiente, siga o [guia de instalação](docs/installation.md). O aplicativo usa TypeScript, React, Node.js 24+ e SQLite nativo; o plugin C++ é opcional.

## Desenvolver e verificar

Crie uma branch para a alteração. Na raiz do projeto:

```bash
npm ci
npm test
```

`npm test` compila o projeto e executa os testes TypeScript sem exigir X-Plane. Para abrir a interface, use `npm start` após o build. `npm run dev` recompila uma vez e observa a saída JavaScript; após editar TypeScript ou CSS, execute `npm run build` novamente.

Se alterar o plugin, consulte os [comandos de teste e compilação](plugin/README.md). Testes com SDK simulado não confirmam compatibilidade com o SDK oficial nem renderização no X-Plane. Informe separadamente o que foi verificado no simulador.

## Issues e pull requests

Abra relatos em [Issues](https://github.com/bmsistemass/bmAir/issues) e envie contribuições por [pull request](https://github.com/bmsistemass/bmAir/pulls) no repositório `bmsistemass/bmAir`.

- Em bugs, descreva os passos para reproduzir, resultado esperado, resultado observado e versões do sistema, Node e X-Plane, quando aplicável.
- Em pull requests, explique o problema, o comportamento resultante e a verificação realizada. Acrescente testes quando a mudança de comportamento precisar deles.
- Atualize a documentação se mudar configuração, instalação ou comandos.
- Não inclua `.env`, bancos pessoais, logs locais, SDK baixado, binários de build ou arquivos proprietários do simulador. Use dados fictícios nos exemplos.

O código e a documentação seguem a [licença MIT](LICENSE). Preserve os avisos de licença existentes e registre a origem e a licença de novos ativos. Os modelos e a paleta próprios do plugin têm [dedicação CC0-1.0](plugin/assets/LICENSE.txt).
