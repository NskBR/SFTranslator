# Módulos de tradução do SFTranslator 1.1.0

A aba **Motores** mostra o estado dos componentes, as versões e as ações de cada módulo. A consulta usa [o manifesto no GitHub Raw](https://raw.githubusercontent.com/NskBR/SFTranslator/refs/heads/codex/sftranslator-tauri/engines/latest.json) da branch `codex/sftranslator-tauri`. Mudar essa origem exige atualizar o cliente.

| Motor | Conteúdo atualizável |
| --- | --- |
| Godot | Scripts para Godot 3 e 4 em `godot/` |
| RPG Maker | Plugin MV/MZ em `rpgmaker/js/` |
| Unreal | Observador Lua em `unreal/` |
| Ren'Py | Integração RPY e scripts Python selecionados em `uat-renpy/` |
| Unity | Lista de pacotes e hashes em `uat-unity/loaders.json` para o instalador |

A lista completa de arquivos fica em `scripts/engine-catalog.mjs` e em `src-tauri/src/engine_modules.rs`. O suporte a novos tipos de módulos, motores e adaptadores Rust continua dependendo de uma versão do aplicativo. A atualização do catálogo Unity vale na próxima instalação de componentes e preserva instalações existentes.

## Publicar uma correção de módulo

1. Edite os arquivos do motor. Teste o jogo com a nova integração.
2. Aumente `version` no `engine.json` da pasta correspondente. Use três números, como `1.0.1`. Ajuste `minApp` se a correção exigir uma versão mais recente do SFTranslator.
3. Atualize o `changelog.json` do motor conforme a seção de histórico abaixo. Na raiz do projeto, no perfil do Windows usado para assinar, execute `npm run engines:sign`. Confira o diff do manifesto e dos arquivos antes de publicar.
4. Rode `npm run engines:check` e `node --test scripts/engine-catalog.test.mjs`. A validação dispensa a chave privada.
5. Envie os arquivos, os respectivos `engine.json`, `changelog.json`, `engines/manifest.json` e `engines/latest.json` juntos no mesmo commit para a branch acima. Na primeira publicação inclua também `engines/catalog.pub`. O GitHub Actions confere os arquivos. A publicação no Raw ocorre com o push e independe do resultado da verificação do Actions.
6. No app, abra **Motores**, verifique atualizações, instale e teste. Se o Raw ainda servir arquivos de versões diferentes, o app recusará o conteúdo. Aguarde a propagação e verifique novamente. Para desfazer uma publicação, republique o conteúdo corrigido com uma versão superior.

## Assinatura e recuperação

A chave privada Ed25519 fica fora do projeto em `%LOCALAPPDATA%\SFTranslator\publisher\engines.ed25519.dpapi`, protegida com DPAPI do usuário atual. Não envie a chave ao GitHub. Planeje uma recuperação segura antes de migrar ou excluir o perfil. Copiar somente o arquivo protegido para outro computador não garante acesso. Perder a chave exige distribuir uma atualização do aplicativo que confie em uma nova chave pública. O comando de inicialização é exclusivo da primeira configuração.

Cada assinatura cobre o identificador, a versão, a versão mínima do app e a lista ordenada de caminhos, tamanhos e hashes SHA-256. Os textos usam UTF-8 com finais de linha normalizados em LF e limite de 2 MiB por arquivo. O cliente verifica novamente o módulo antes do uso.

## Funcionamento offline

Ao iniciar, o app lê o estado local e consulta `engines/latest.json`. A interface agenda uma consulta a cada 20 segundos para todos os motores juntos. Uma operação em andamento adia a próxima consulta. Com ETag, o servidor pode responder com HTTP 304 sem reenviar o catálogo. O cache do GitHub Raw pode atrasar a exibição de uma publicação. Se a rede falhar, o último catálogo validado continua disponível. O contador azul em Motores indica quantas atualizações compatíveis estão disponíveis. Clicar na linha azul destaca o motor no gerenciador. A instalação depende de ação do usuário. As sessões precisam estar encerradas para ativar, remover ou reverter um módulo.

A pasta `engine-modules` nos dados do aplicativo guarda o catálogo e, por motor, a cópia baixada ativa e até uma anterior. A troca usa arquivo temporário e renomeação. Voltar à versão anterior exige uma cópia válida. Remover o módulo baixado reativa a versão integrada e exclui as duas cópias locais. Jogos, modelos e caches de tradução ficam separados. Um módulo inválido ou mais antigo que a base integrada é ignorado. O uso offline pressupõe que os demais componentes necessários ao jogo já estejam instalados.

## Componentes nativos

O instalador 1.1.0 incorpora os tamanhos e hashes SHA-256 dos pacotes Windows x64. Os ZIPs ficam no Filebase. As versões antigas precisam receber uma atualização do aplicativo para reconhecer as dependências assinadas de forma independente.

| Pacote | Utilização |
| --- | --- |
| MiniSBD | Segmentação de frases nos cinco motores |
| Argos + OCR | Unity, RPG Maker, Godot e Unreal |
| LibreTranslate | Ren'Py |
| UE4SS | Três variantes usadas pelo adaptador Unreal |

Use **Motores** para instalar antecipadamente ou confirme o tamanho ao iniciar o jogo. **Downloads** permite acompanhar, cancelar e tentar novamente. O app grava cada pacote validado em uma pasta pelo hash em `app_local_data_dir()/native-v1`. Os arquivos são extraídos em uma área temporária e ativados ao fim da verificação. Se o download seguinte falhar, os anteriores continuam disponíveis. Uma versão nova reaproveita os pacotes de mesmo hash. Versões antigas do cache nativo não são apagadas automaticamente.

### Publicação no Filebase

1. Antes da primeira publicação modular, atualize o Worker com `scripts/filebase-worker.mjs`. A rota pública é `/sftranslator/desktop/native/<sha256>.zip`. A versão anterior do Worker devolve 404.
2. Execute `npm run release` para preparar os quatro pacotes em uma área limpa e gerar o instalador com o catálogo correspondente. Guarde o diretório `release/native` junto ao instalador. Não substitua o catálogo depois da compilação.
3. Confira com `scripts/publish-filebase.ps1 -DryRun`. O fluxo de publicação normal confere o vínculo entre o instalador e o catálogo, envia os ZIPs ausentes e baixa cada arquivo pelo Worker para comparar tamanho e hash antes de publicar a atualização. Preserve os objetos antigos para os clientes que ainda usam outras versões.
4. Em uma instalação limpa, teste o primeiro download, o cancelamento, a retomada por nova tentativa e a abertura offline. Instale Godot antes de Unreal para verificar que apenas o UE4SS é solicitado na segunda instalação.

O modo dev usa o mesmo catálogo `src-tauri/native.json` e os mesmos downloads verificados da versão instalada. A preparação da distribuição sincroniza o catálogo. O comando `npm run runtimes` fica disponível para testes isolados de desenvolvimento.

### Manutenção pelo menu de cada motor

Cada motor ativado tem um registro em `native-v1/registered`. Se todos os pacotes necessários estiverem disponíveis, a ativação dispensa um novo download. O menu de três pontos oferece quatro ações.

- **Verificar integridade** confere os scripts baixados e compara o conteúdo dos pacotes com o resumo SHA-256 das listas ordenadas de arquivos do pacote ativo.
- **Reparar motor** repõe os pacotes com problemas e recupera os scripts inválidos pelo catálogo assinado. O reparo e a remoção exigem que as sessões estejam encerradas.
- **Ver espaço ocupado** separa os arquivos exclusivos dos compartilhados. A estimativa usa o tamanho lógico dos arquivos da versão atual, sem contabilizar diferenças de alocação no disco ou pacotes de versões antigas.
- **Desinstalar motor** remove o registro, as cópias locais de scripts e os pacotes exclusivos. Argos e MiniSBD permanecem instalados até a remoção manual em **Dependências**. O app confere novamente a estimativa antes da remoção. Os modelos, os caches e os arquivos nas pastas dos jogos permanecem intactos.

Dev e produção compartilham os pacotes em `%LOCALAPPDATA%/com.uat.desktop/native-v1` e os scripts assinados em `%APPDATA%/com.uat.desktop/engine-modules`. A manutenção afeta as duas versões e preserva os arquivos do checkout. Godot e RPG Maker exigem a instalação dos respectivos scripts também em dev.

## Histórico por motor

Mantenha o arquivo `changelog.json` ao lado de cada `engine.json`. Adicione cada versão no início da lista e preserve as anteriores para consulta e reversão. A primeira versão precisa coincidir com a do motor. Use pelo menos uma das categorias `improvements`, `additions` e `fixes`, com até 500 caracteres por item. Omita categorias vazias.

```json
[
  {
    "version": "1.0.0",
    "additions": ["Traduz os diálogos do jogo."]
  }
]
```

O comando `npm run engines:sign` gera `latest.json` com os históricos e mantém uma cópia idêntica em `manifest.json` para clientes antigos. A verificação falha se os catálogos divergirem. Para corrigir somente o texto, execute `node scripts/engine-catalog.mjs notes` e depois `npm run engines:check`. O limite do catálogo completo é 64 KiB. As notas são metadados em texto simples fora da assinatura dos módulos. Elas não determinam versões disponíveis, URLs ou permissões de instalação.

O gerenciador usa o catálogo em cache ou as notas integradas quando não há histórico remoto. Abra **Mais opções → Histórico de versões** para consultar as notas ou **Ver alterações** para revisar uma atualização. A confirmação de reversão lista as alterações das versões entre a atual e a de destino.


## Validação dos servidores pelo fonte

O adaptador de Unity, também usado por Godot, Unreal e RPG Maker, delega a tradução direta e em duas etapas a `uat-unity/argos_text.py`. O módulo preserva símbolos e termos do glossário. O servidor do Ren’Py usa `uat-renpy/uat/libre_config.py` para selecionar idiomas e porta do LibreTranslate. Mantenha esses arquivos ao lado dos respectivos scripts de inicialização.

Execute `python scripts/test-translation-core.py` em um ambiente com `regex`. Para incluir inferência local, use um ambiente com Argos e MiniSBD, defina `ARGOS_PACKAGES_DIR` com os pacotes JA → EN e EN → PB, `UAT_SBD_DIR` com os modelos de segmentação e `SFT_TEST_MODELS=1`. O teste bloqueia conexões de rede durante a inferência. Ele não inicia servidores ou jogos.

## Atualizar uma dependência sem gerar instalador

Abra **Motores → Dependências → Verificar atualizações**. A consulta manual e a consulta periódica de 20 segundos usam o mesmo `engines/latest.json`. A consulta não instala nada. A primeira instalação de um motor obtém também as dependências necessárias. Para trocar a versão de um pacote instalado, encerre os jogos, clique em **Atualizar** e confirme. **Reparar** mantém a versão ativa. A remoção só é permitida sem motores vinculados.

1. Prepare em uma pasta limpa apenas os arquivos de distribuição. Use `unity/` para `argos`, `minisbd/` para `minisbd`, `renpy/` para `renpy` ou as três pastas Unreal para `ue4ss`. Os servidores devem incluir a pasta `_internal`. A versão inicial de cada pacote é 1.0.0, independente da versão da biblioteca.
2. Exemplo para MiniSBD — execute `py -3.12 scripts/native_packages.py component minisbd 1.0.1 D:/stage`. Confira o ZIP em `release/components/minisbd` e os metadados no arquivo `native.json` dessa pasta.
3. Envie apenas o ZIP para a mesma rota do Filebase usada na distribuição do desktop. Baixe `https://sftranslator-updates.nskbr.workers.dev/sftranslator/desktop/native/<sha256>.zip` e confira o tamanho e o SHA-256 antes de prosseguir. Preserve os ZIPs anteriores.
4. Na máquina de publicação, execute `node scripts/engine-catalog.mjs component minisbd 1.0.1 X.Y.Z "Notas da atualização"`, substituindo X.Y.Z pela versão mínima compatível do app. A assinatura vincula o ID, as versões, os hashes, os tamanhos, a contagem de arquivos e as notas. O aplicativo valida a assinatura antes de aceitar a entrada e verifica o ZIP e os arquivos extraídos antes da ativação.
5. Execute `node scripts/engine-catalog.mjs check`, revise e publique `engines/manifest.json` e `engines/latest.json` juntos no ramo do catálogo. Confira o indicador da aba Dependências em uma instalação com a versão anterior. Os catálogos antigos sem o campo `components` continuam válidos para a primeira instalação.
