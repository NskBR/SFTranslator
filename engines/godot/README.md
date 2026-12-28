# Godot 3.5, 3.6 e 4

O scanner identifica pacotes GDPC do Godot 3.5 e 3.6 (PCK 1) e do Godot 4 (PCK 2 a 4) com arquivo PCK homônimo ou rodapé no executável Windows. A versão exibida é a declarada pelo pacote. Um pacote reconhecido não garante que o jogo aceite extensões.

Use apenas com jogos offline que permitam modificações. Se já existir `override.cfg`, a sessão é cancelada para preservar a configuração. No primeiro uso, o aplicativo grava um script identificado pelo hash do conteúdo ao lado do jogo. A configuração de autoload é temporária e só é removida se ainda corresponder ao que o SFTranslator gravou. Após encerramento forçado do aplicativo, verifique se restou uma configuração do SFTranslator antes de tentar novamente.

A extensão acompanha Label, Label3D, Button e RichTextLabel visíveis. Usa o servidor local Argos e um cache por jogo e fluxo. O glossário para comandos comuns cobre inglês → português brasileiro. A extensão lê o texto exibido quando uma janela conserva um texto de exemplo ou apenas uma tag de alinhamento. Preserva blocos de imagem BBCode e modificadores numéricos de escolhas. Formatação criada inteiramente por código pode perder estilos ou ficar no idioma original. Imagens, desenho personalizado, opções internas de listas, campos editáveis e integrações específicas de plugins de diálogo não têm suporte dedicado.

O aplicativo escolhe o script pelo cabeçalho do pacote a cada sessão. O Godot 3 usa `translator3.gd` com as APIs de sinais, HTTP, arquivos, BBCode e revelação de caracteres daquela versão. O Godot 4 usa `translator.gd`. A leitura de páginas de texto dinâmico e os benchmarks abaixo foram validados na versão 4.

## Testes

- Para o Godot 3, copie `translator3.gd` e `test_translator3.gd` para um projeto Godot 3 vazio. Defina `SFT_GODOT_PORT=1`, `SFT_GODOT_FROM=en`, `SFT_GODOT_TO=pb` e deixe `SFT_GODOT_CACHE` vazio. Na pasta do projeto, execute `godot --script test_translator3.gd`. O teste cobre botões entre colchetes, revelação, BBCode e modificadores. Validado na versão 3.6.2. No Love Inn 3.5.2 foram verificados o menu e os diálogos. No REC 4.7.2 foram verificados o menu, a entrada de nome e a escolha de introdução do Dialogic.

- Na raiz do projeto, execute `godot --headless --path engines/godot --script test_translator.gd` com o Godot 4. O teste usa traduções em memória e verifica o menu inicial, controles novos e reutilizados, texto progressivo, BBCode, ícones, escolhas, variáveis e troca de páginas de tutorial. Execute também sem `--headless` para verificar a centralização pelos pixels renderizados.
- A suíte Rust testa os dois formatos de pacote e a preservação de configurações externas. Para testar uma pasta contendo apenas exportações Godot, defina `SFT_GODOT_SAMPLES` e `SFT_GODOT_COUNT` e rode o teste ignorado `scan_godot_exports` com `--ignored --nocapture`.
- Nas amostras Windows 4.5.1, 4.6.2 e 4.7.2, o teste de renderização conferiu o texto do controle no sinal de desenho usando cópias isoladas. Para testar uma versão nova, confira ainda o menu, uma fala longa, troca rápida de cena, escolhas, fontes e recuperação do cache no segundo lançamento.

## Latência da tradução no Godot 4

A extensão acompanha o redesenho dos controles 2D e mantém uma varredura de segurança a cada 100 ms, inclusive para Label3D. Textos que crescem por fragmentos e rótulos sem terminação reconhecida esperam 100 ms de estabilidade. Botões e frases completas podem seguir imediatamente. Até dois pedidos HTTP ficam em andamento, com deduplicação por trecho. O servidor mantém o mesmo modelo e os mesmos parâmetros. A extensão relê o controle antes de aplicar a resposta e respeita a revelação de caracteres.

Medição no Windows com Godot 4.8, OpenGL, limite de 60 FPS e Argos local EN → PB direto com três threads. Cada uma das três rodadas usou um cache vazio, 12 falas completas em sequência e cinco botões simultâneos. A segunda passagem reutilizou a memória. A terceira abriu outro processo do Godot com o servidor desligado. Os tempos começam ao inserir o texto e terminam após observar a alteração e aguardar o desenho do quadro. Não incluem a inicialização do servidor nem uma animação de digitação.

| Mediana em ms | Antes | Depois |
| --- | ---: | ---: |
| Fala nova | 441,5 | 133 |
| Fala em memória | 222 | 44 |
| Fala em disco | 210 | 46 |
| Primeira opção nova | 532 | 100 |
| Cinco opções novas prontas | 1378 | 332 |
| Cinco opções em memória | 183 | 13 |
| Cinco opções em disco | 201 | 14 |

As 153 comparações de saída coincidiram (17 textos distintos × 3 passagens × 3 rodadas). As passagens com cache não enviaram pedidos HTTP. Os tempos variam com a máquina, a cena, o tamanho e a pontuação do texto. O ensaio usa uma cena controlada, sem medir a jogabilidade individual de cada título.

Para repetir no Windows, com o runtime empacotado e o modelo instalados, execute `python scripts/bench-godot.py "C:/caminho/Godot.exe" --rounds 3` na raiz. Use `--script caminho/translator.gd` para avaliar outra revisão compatível. Nos [dados brutos](benchmark-results.json), `times` contém as falas e `buttons` contém os tempos da primeira e da última opção, em ms.
