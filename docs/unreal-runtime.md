# UE4SS por jogo

O SFTranslator usa o [UE4SS 4.0.0](https://github.com/UE4SS-RE/RE-UE4SS/releases/tag/v4.0.0) em instalações novas. Em jogos identificados pela assinatura de versão ++UE5+Release-5.9- nos últimos 8 MiB do executável Shipping, usa a compilação experimental 4.0.0-83-gbe802251. O marcador original do SFTranslator mantém as instalações anteriores na compilação 3.0.1-1147. A preparação com `python scripts/stage-unreal-observer.py` verifica os três arquivos ZIP por SHA-256 e dispensa downloads ao abrir o jogo.

## Trocar de versão

Com o jogo fechado, abra a pasta `Binaries/Win64` do projeto. Se não houver o marcador `.sftranslator-observer` e já existir um carregador, preserve a instalação externa e não siga estas etapas.

1. Para uma instalação do SFTranslator, guarde juntos em uma pasta de backup externa o marcador, a pasta `ue4ss` inteira e `dwmapi.dll`. Mova os três para o backup antes de reinstalar. Isso também guarda mods adicionais que estejam nessa pasta.
2. Para testar a versão antiga, crie um arquivo vazio chamado `.sftranslator-use-legacy` nessa pasta Win64. Para usar a versão 4, deixe esse arquivo ausente.
3. Inicie pelo SFTranslator. Confira a versão em `.sftranslator-observer`. Teste diálogos, opções, menus e a reabertura do jogo.

Para restaurar o estado anterior, feche o jogo, mova os três componentes novos para outro backup e recoloque os três originais. O seletor só vale na primeira instalação. O aplicativo não troca a versão automaticamente após uma falha.
