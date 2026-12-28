<p align="center">
  <img src="src/assets/sf-dialogue.svg" width="104" height="104" alt="Logo SF Diálogo">
</p>

<h1 align="center">SFTranslator</h1>

<p align="center">Tradução local de jogos para Windows</p>

O SFTranslator reúne seus jogos em uma biblioteca e traduz textos durante a partida. Escolha os idiomas de cada jogo, instale os modelos Argos e acompanhe as traduções no console. Jogos com o mesmo par de idiomas podem compartilhar o modelo instalado.

## Interface

A biblioteca mostra os jogos recentes, os idiomas escolhidos e o estado da instalação de cada integração.

![Biblioteca com To the Moon, Hollow Knight, Stray e OMORI](docs/screenshots/biblioteca.jpg)

> As capturas usam a janela mínima de **1104 × 611 px** e dados de demonstração. Os caminhos, as datas, os modelos e os resultados são fictícios. As capas vêm das páginas oficiais de [To the Moon](https://store.steampowered.com/app/206440/), [Hollow Knight](https://store.steampowered.com/app/367520/), [Stray](https://store.steampowered.com/app/1332010/) e [OMORI](https://store.steampowered.com/app/1150690/) na Steam. A presença desses jogos nas imagens não confirma compatibilidade. O repositório não distribui jogos nem modelos.

<details>
<summary><strong>Modelos instalados e jogos que usam cada par de idiomas</strong></summary>

![Modelo de inglês para português do Brasil expandido para mostrar três jogos](docs/screenshots/modelos.jpg)

</details>

<details>
<summary><strong>Métricas de tradução por jogo</strong></summary>

![Painel de demonstração com palavras traduzidas, jogos com tradução e falhas](docs/screenshots/metricas.jpg)

</details>

<details>
<summary><strong>Personalização da interface</strong></summary>

![Configurações de layout, ícones, movimento, temas e cor de destaque](docs/screenshots/personalizacao.jpg)

</details>

## Motores

| Motor | Integração atual |
| --- | --- |
| Ren'Py | Hooks para versões modernas e legadas; tradução pelo servidor local. |
| Unity Mono e IL2CPP | Instalação de BepInEx e XUnity compatíveis com o runtime detectado. O jogo instala a integração ao iniciar. |
| RPG Maker MV/MZ | Plugin JavaScript para diálogos, escolhas e textos de interface que o plugin consegue alcançar. |
| RPG Maker Unite | Integração Unity BepInEx/XUnity. |
| RPG Maker 95, 2000/2003, XP/VX/VX Ace | OCR local experimental com sobreposição na janela do jogo. Depende dos idiomas OCR do Windows e do modo de exibição. |
| [Godot 3.5, 3.6 e 4](engines/godot/README.md) | Tradução local de diálogos, escolhas e menus em jogos offline compatíveis com PCK externo ou integrado. |
| Unreal | Integração UMG experimental em jogos Win64 compatíveis. A cobertura varia conforme a implementação da interface do jogo. |

As versões de RPG Maker são sugeridas quando a estrutura do jogo permite a identificação, mas a escolha final é feita pelo usuário. Unreal continua experimental. Veja [arquitetura dos motores](docs/ENGINE_ARCHITECTURE.md) e [detalhes dos runtimes](RUNTIME.md) para limites e dependências.

## Como funciona

1. Adicione o executável do jogo à biblioteca e confirme o motor e, quando necessário, sua versão.
2. Escolha origem e destino. O fluxo direto usa um modelo `origem → destino`; o fluxo experimental em cadeia usa `origem → inglês → destino` e exige os dois modelos.
3. Instale os modelos Argos pelo aplicativo. Eles ficam no diretório de dados do SFTranslator e são reutilizados entre jogos compatíveis.
4. Inicie o jogo pela biblioteca. O console acompanha a preparação do motor, o servidor local e as traduções. O cache evita traduzir repetidamente o mesmo texto no mesmo fluxo.

A partir da versão 1.1.0, baixe os componentes locais na aba **Motores** ou confirme o download ao iniciar o primeiro jogo. O app reaproveita os pacotes compatíveis entre jogos e versões. A integração específica de alguns jogos, como BepInEx/XUnity para Unity, pode ser obtida e instalada ao iniciar conforme a versão do jogo. A primeira abertura de um jogo IL2CPP pode demorar enquanto o BepInEx gera as assemblies de interop.

## Desenvolvimento

Execute na raiz do repositório:

```powershell
bun install
bun run dev:app
```

O modo dev compartilha os motores e os scripts com a versão instalada. Abra **Motores** para baixar, verificar ou reparar os componentes. A primeira execução não exige preparar os runtimes localmente. Reparos e desinstalações afetam as duas versões.

`Dev.bat` também inicia o aplicativo em desenvolvimento. `bun run dev:web` abre somente a interface no navegador. React/CSS recarregam sem novo instalador; mudanças em Rust recompilam o backend. O alvo de compilação fica em `%LOCALAPPDATA%\SFTranslator\build-target`.

Para conferir as telas de documentação com dados fictícios, inicie `bun run dev:web` e acesse `http://127.0.0.1:1425/?screenshot-demo` ou `http://127.0.0.1:1425/?screenshot-demo&page=modelos`. Esse modo só existe em builds de desenvolvimento no navegador e não consulta a biblioteca do usuário.

O catálogo Argos distribuído está em `src-tauri/resources/argos-index.json`. O índice local pode complementá-lo; os modelos instalados são reconhecidos pelos seus `metadata.json` no diretório de dados. Os fontes dos adaptadores ficam em `engines/`.

## Atualizações e publicação

O atualizador consulta o manifesto público do SFTranslator no Worker/Filebase ao abrir o aplicativo e também quando o usuário escolhe **Verificar agora**. Ele compara versões, verifica tamanho e SHA-256 do instalador e só instala depois da ação do usuário. Um jogo ativo precisa ser encerrado antes da instalação. A instalação automática não é oferecida em `tauri dev`.

Para gerar um release, altere a versão em `package.json` e execute `Build.bat` ou `bun run release`. O build sincroniza `src-tauri/Cargo.toml` e `src-tauri/tauri.conf.json` e gera o setup NSIS em `release/`. Escreva as notas em `docs/release-notes/<versão>.txt` e siga [o procedimento de publicação no Filebase](docs/filebase-release.md). O publicador verifica o arquivo final antes de promover `latest.json`. Releases de código no GitHub podem ser publicados separadamente; o atualizador atual usa o manifesto do Worker.

As versões anteriores à migração para manifesto consultavam a API do GitHub. Para migrar essas instalações, o primeiro instalador novo precisa chegar pelo atualizador antigo ou ser instalado manualmente.
