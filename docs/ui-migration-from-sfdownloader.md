# Inventário de interface do SFDownloader e migração para SFTranslator

Levantamento do código local do SFDownloader 2.0.6, referência de commit `8bc3a0c`, comparado ao SFTranslator 1.0.0 clonado. Este documento especifica o trabalho; não significa que as funções já foram implementadas no Translator. A inspeção foi estática, incluindo componentes, estilos, configurações e código Rust. Comportamentos nativos precisam de validação na build instalada.

## 1. Escopo e regras da migração

- Reproduzir o sistema visual e os comportamentos de personalização, adaptando textos, navegação, logo e estados ao SFTranslator.
- Preservar biblioteca, projetos, modelos, motores, sessões e fluxos de tradução. Não substituir AppSettings inteiro pelo modelo do Downloader.
- Não copiar motor HTTP/torrent, categorias de download, protocolos, bucket, identificador do aplicativo ou credenciais. Reaproveitar a apresentação quando fizer sentido.
- Manter separados: fundo/tema, cor de destaque, RGB do fundo, RGB do destaque, contorno da janela e estados funcionais.
- Um campo em AppSettings não prova que existe um seletor na interface. Escala, parâmetros legados e opções internas estão identificados abaixo.
- Reutilizar padrões e componentes, evitando copiar o app.css completo: contém seletores específicos de downloads, múltiplas sobreposições e correções históricas.

## 2. Comparação inicial com o Translator

| Área | Encontrado no SFTranslator | Trabalho para atingir o Downloader |
|---|---|---|
| Base técnica | React 18, TypeScript, Tauri 2, motion, lucide-react | Compatibilidade favorável; preservar comandos e permissões próprios |
| Chrome da janela | AppChrome, titlebar customizada, arraste e maximização | Variantes de controles, layouts, ações e posicionamento adaptativo |
| Sidebar | Hook com largura persistida, 240 padrão, 68 compacta, expansão 140–260 | Acrescentar direita/topo/rodapé/titlebar e indicador compatível |
| Temas básicos | Seis presets: Padrão, Azul neon, Roxo gradiente, Alto contraste, Carmim Obscuro, Crepúsculo Esmeralda | Catálogo completo, claros, RGB e Clássico 98 |
| Aparência | Cores de fundo/painel/superfície/destaque, imagem, gradientes e fonte | Editores com perfis e prévia transacional, contraste automático |
| Ícones | Lucide animado; opções Padrão/Cor de destaque/Suave | São tratamentos de cor, não equivalentes a Sólido/Normal; integrar conjuntos |
| Galeria oficial/local | OfficialThemes, catálogo, imagens, ZIPs e geometria por tema | Preservar implementação existente; comparar consulta, cache, variantes e exclusão |
| CSS customizado | Compilador restrito e editor | Adaptar vocabulário, limites e precedência; não sobrescrever o compilador existente |
| Animações | Chaves separadas para interface e ícones | Acrescentar rolagem, perfis RGB e coerência com preferência de movimento reduzido |
| Janela | 1171×653, mínimo igual, borderless, transparente e redimensionável | Decidir tamanho próprio; não trocar cegamente por 1104×611 |
| Atualização | Updater com notas e progresso | Histórico, modal, motion de transferência e estatísticas visuais |
| Recursos novos sem equivalente localizado | Nenhum conjunto correspondente nas áreas inspecionadas | Contorno independente, formatos manuais, 10 controles, 6 scrollbars, inércia, perfis RGB, Clássico 98 |

Referências Translator: `src/types.ts`, `src/theme/{presets,applyTheme,AppearanceSettings,OfficialThemes,customCss}.tsx/ts`, `src/hooks/useSidebarWidth.ts`, `src/components/layout/AppChrome.tsx`, `src/components/Updater.tsx`, `src-tauri/src/themes/`, `src-tauri/tauri.conf.json`. A ausência indicada é resultado das áreas inspecionadas, não teste funcional de todas as telas.

## 3. Estrutura, navegação e sidebar

- [ ] Cinco presets: barra esquerda, barra direita, abas no topo, abas no rodapé e navegação por ícones na titlebar.
- [ ] Cards de seleção com miniaturas do layout e estado selecionado.
- [ ] Sidebar lateral expandida/compacta; alternância e alça arrastável; largura persistida.
- [ ] Downloader: 240 de largura padrão/máxima, 68 compacta, faixa expandida 140–240, limiar de recolhimento ao arrastar. Translator já admite máximo 260: definir conscientemente a regra final.
- [ ] Redimensionamento espelhado quando a barra fica à direita.
- [ ] Logo alinhado e centralizado no espaço da sidebar; no topo/rodapé permanece à esquerda das abas.
- [ ] Categorias, contadores, agrupamento recolhível e item ativo visível. No Translator adaptar para seções e contadores próprios.
- [ ] Indicador ativo animado que acompanha posição e tamanho do item, rolagem e resize.
- [ ] Indicador também no topo e rodapé, respeitando a chave de animação.
- [ ] Ações Configurações/Métricas/Sobre em rodapé glass nas laterais expandidas.
- [ ] Ações transferidas para a titlebar na sidebar compacta e nos layouts horizontais.
- [ ] Opção “Mostrar nomes” somente para topo/rodapé; não impedir expandir a sidebar lateral.
- [ ] Topo/rodapé com opções centralizadas, sem deformar texto em temas com cards; overflow horizontal quando necessário.
- [ ] Layout titlebar só com ícones, logo à esquerda e controle de atualização reposicionado à direita.
- [ ] Em janelas grandes: evitar distribuição vertical excessiva entre categorias e achatamento do rodapé.
- [ ] Respeitar responsividade, área de conteúdo e menu compacto sem deixar margens herdadas da sidebar anterior.

Fontes: `src/components/layout/{AppShell,TitleBar}.tsx`, `src/styles/layout-presets.css`, `src/styles/app.css`, `src/pages/SettingsPage.tsx`.

## 4. Janela nativa, tamanho e titlebar

- [ ] Janela sem decoração nativa, superfície transparente e chrome próprio.
- [ ] Arraste por áreas explicitamente marcadas; texto e elementos decorativos não bloquear arraste; botões não iniciar drag.
- [ ] Minimizar, maximizar/restaurar e fechar; duplo clique na titlebar.
- [ ] Nome do app centralizado na janela, mesmo com ações de larguras diferentes nos lados.
- [ ] Logo e ações reposicionados conforme layout e estilo Apple.
- [ ] Indicadores compactos na titlebar: atualização, aviso importante dispensável, conexão/status. No Translator adaptar indicadores aos motores/sessões existentes.
- [ ] Fechamento da principal para tray conforme política do aplicativo; abrir, ocultar e sair pelo menu nativo.
- [ ] Escala consistente entre janela principal, modais e auxiliares; evitar corte e texto longo sem ellipsis.
- [ ] Base do Downloader: principal 1104×611, mínimo aplicado no Rust; uiScale padrão 1,1, normalizado entre 0,8 e 1,5 e aplicado por setZoom. Não foi localizado seletor dedicado de escala na aba avançada inspecionada.
- [ ] Janelas auxiliares abertas ocultas e reveladas após CSS/fontes; fallback de 2s; evitar flash branco/cinza.
- [ ] Tema/fonte/escala recebidos antes de exibir janela auxiliar e sincronizados depois por eventos.
- [ ] Janelas compactas com largura estável e altura adaptável ao conteúdo; erros não criar scrollbar externa nem empurrar ações para fora.
- [ ] Header/footer fixos e rolagem interna quando os detalhes precisam crescer.

Tamanhos de referência, não requisitos do Translator: progresso HTTP 440×220; torrent 440×232; confirmação HTTP 520×266; confirmação torrent 800×510; seleção de arquivos 640×500; integração 700×510; diagnóstico 840×580, mínimo 680×440. Referências: `src-tauri/src/commands/windows.rs`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src/main.tsx`, `src/pages/DownloadWindow.tsx`. Os fluxos de tradução exigem seus próprios tamanhos.

## 5. Botões de minimizar/maximizar/fechar

- [ ] Dez variantes com miniaturas: Padrão, Arredondado, Contornado, Semáforo, Compacto, Minimalista, Xbox, PlayStation, Nintendo, Apple.
- [ ] Seleção com preview ao vivo e Aplicar/Cancelar.
- [ ] Símbolos vetoriais alinhados e legíveis, inclusive Minimalista e PlayStation.
- [ ] Apple posiciona os controles à esquerda; confirmar convivência com navegação na titlebar.
- [ ] Estados hover, pressionado, foco e fechar destrutivo adaptados ao tema.
- [ ] Cards quebram linha com a última linha centralizada.

Fontes: `src/components/settings/WindowControlsPicker.tsx`, `src/components/ui/WindowControlSymbols.tsx`, `src/styles/window-controls.css`, `src/components/layout/TitleBar.tsx`.

## 6. Temas, galerias, cores e fontes

- [ ] 17 presets comuns mais Clássico 98 integrado como card na mesma galeria.
- [ ] Presets: Padrão; Azul neon; Roxo gradiente; Alto contraste; Carmim Obscuro; Crepúsculo Esmeralda; Ártico; Quartzo Rosa; Âmbar Noturno; Vulcânico; Oceano Profundo; Aurora Boreal; Horizonte Solar; Espectro RGB; Pérola; Areia; Menta Clara.
- [ ] Miniaturas reais de UI, indicação “Atual”, seleção visível e botão expandir/recolher catálogo.
- [ ] Cards e última linha centralizados, sem buracos por tema ausente; miniaturas com recorte correto.
- [ ] Cores de destaque entre os temas do app e a galeria personalizada.
- [ ] Swatches sólidos e gradientes, RGB animado e engrenagem de configuração; marcador selecionado sem quadrado/recorte indevido.
- [ ] Paleta visível: ciano, esmeralda, âmbar, vermelho, azul, violeta, rosa, coral, lima, turquesa, índigo, lavanda, rosa suave, prata; quatro gradientes estáticos e RGB. Valores legados do tipo AccentColor não equivalem a novas opções visíveis.
- [ ] Tema de fundo não sobrescrever cor de destaque escolhida pelo usuário; RGB de fundo e de destaque independentes.
- [ ] Engrenagem no tema padrão, substituindo o antigo botão Personalizar separado.
- [ ] Editor de fundo à direita, glass fosco e preview do aplicativo ao fundo.
- [ ] Uma a quatro cores, faixa contínua de edição, HEX, conta-gotas quando suportado, adicionar/remover cor.
- [ ] Gradiente linear/radial, direção e intensidade, prévia de legibilidade.
- [ ] Perfis nomeados de tema, restauração, Redefinir e Surpreenda-me.
- [ ] Aplicar persiste; Cancelar/X restaura; não gravar cada passo da prévia.
- [ ] Fonte global: padrão, Segoe UI, Rajdhani, Arial, Tahoma, Verdana, Trebuchet MS, Georgia.
- [ ] Importação TTF/OTF até 10 MB, armazenamento local e aplicação em todas as janelas; fallback se fonte inválida/indisponível.

Fontes: `src/domain/{settingsThemes,settings,themeProfiles,appFonts}.ts`, `src/components/ui/ThemeCustomizerModal.tsx`, `src/pages/SettingsPage.tsx`, `src/services/theme.ts`, `src-tauri/src/commands/fonts.rs`.

## 7. RGB configurável

- [ ] Editores distintos para tema RGB, destaque RGB e RGB do contorno.
- [ ] Modal lateral com glass, preview real do app e Aplicar/Cancelar.
- [ ] Sequência de duas a oito cores; faixa contínua com seletores, adicionar/remover e ordem da sequência.
- [ ] Direção de 0 a 360 graus e inversão da sequência.
- [ ] Velocidade por três opções: Lento 36s, Médio 18s, Rápido 6s. Normalização aceita durações internas entre 4 e 60s.
- [ ] Perfis nomeados, limite de 12 e nome até 32 caracteres; configuração só consolidada ao aplicar.
- [ ] Preview animado que representa a configuração, sem sliders herdando branco ao mudar a cor corrente.
- [ ] Animação respeita movimento reduzido; impedir flicker de linhas, vazamento de fundo e alteração do layout.

Fontes: `src/domain/rgbTheme.ts`, `src/components/settings/RgbThemeDialog.tsx`, `src/services/theme.ts`, `src/styles/settings.css`.

## 8. Temas de jogos, locais e CSS

- [ ] Galeria baixável com nome, miniatura, variantes/wallpapers, navegação anterior/próximo e posição x/n.
- [ ] Status não baixado, verificando, baixando, baixado/aplicar e atual; tratamento de falha e exclusão do pacote.
- [ ] Botão Consultar novos temas para atualizar manifesto e reconhecer conteúdo alterado no repositório.
- [ ] Cache offline; evitar baixar novamente e decodificar wallpapers grandes inativos.
- [ ] Revelação em lotes da galeria expandida, reduzir picos de textura/memória.
- [ ] Coleções locais declaradas: Cyberpunk, Counter-Strike 2, Star Citizen, God of War Ragnarök, Valorant, League of Legends, Overwatch, Among Us, GTA VI, GTA San Andreas, The Last of Us II, Red Dead Redemption 2, Minecraft, One Punch Man e Naruto. Algumas têm variantes/coleções, não um único card por personagem.
- [ ] Variantes adicionais de GTA VI, Cyberpunk, San Andreas, One Punch Man e Naruto; catálogo remoto pode ampliar a lista.
- [ ] Superfícies, paleta, fonte, transparência, geometria da janela/cards/navegação e posição do wallpaper por tema.
- [ ] Garantir opacidade suficiente nos painéis sobre wallpaper; preservar leitura em vez de tornar tudo transparente.
- [ ] Importação de tema ZIP com configuração, preview e imagens; catálogo local, seleção e exclusão; uso offline.
- [ ] Editor CSS opcional, importação de imagens, escuridão, opacidade e posição; compilador restrito a propriedades/seletores visuais.
- [ ] Validar pacote, hashes, caminhos e formatos; CSS não pode executar scripts ou carregar origem arbitrária.

Fontes: `src/components/settings/{GameThemesCard,LocalThemes,TestThemesCard}.tsx`, `src/services/{themeCatalog,gameThemeManifest,testThemes,localThemes,themeAppearance}.ts`, `src/domain/{testThemePresets,themeWallpapers}.ts`, `src/domain/themeCollections/`, `themes/manifest.json`, `src-tauri/src/commands/{theme_images,local_themes}.rs`.

## 9. Temas claros e contraste automático

- [ ] Adaptar paleta ao brilho do fundo personalizado, inclusive branco escolhido manualmente.
- [ ] Texto principal/secundário, divisórias, cards, campos, placeholders, tabelas, menus, toggles e botões com contraste correspondente.
- [ ] Evitar preto puro excessivo e fundos escuros herdados nos temas claros.
- [ ] Estados de sucesso/erro/alerta/informação e preenchimentos de destaque ajustados à paleta.
- [ ] Scrollbar visível no claro, incluindo hover/foco.
- [ ] Modais e janelas de progresso/conclusão/atualização usando a mesma paleta.
- [ ] Miniaturas de temas preservam sua aparência demonstrativa sem receber indevidamente toda a paleta externa.
- [ ] Mesmo princípio de paleta no popup da extensão do Downloader; no Translator só aplicar a eventuais superfícies auxiliares existentes.

Fontes: `src/domain/backgroundPalette.ts`, `src/styles/{light-theme,tokens,game-theme-surfaces,game-theme-window-contrast}.css`, `src/services/theme.ts`.

## 10. Formato e contorno da janela

- [ ] Categoria Layout agrupa navegação, formato e contorno.
- [ ] Modal de formatos com seis cards: Seguir o tema, Arredondado, Reto, Cantos recortados, Diagonal e Recorte inferior.
- [ ] Raio ajustável de 0 a 28 px no arredondado.
- [ ] Contorno em modal próprio: Sem contorno, Sólido, Neon e RGB; sem chave redundante de ativação.
- [ ] Espessura de 1 a 6 px, cor personalizada/paleta e intensidade de brilho quando aplicável.
- [ ] RGB com direção, velocidade, sequência de cores e perfis.
- [ ] Contorno acompanha o desenho efetivo da janela, inclusive recortes; atualizar ao redimensionar e trocar layout/tema.
- [ ] Preview ao vivo sem perder a alteração ao trocar layout, Apply para persistir e Cancel para reverter.
- [ ] Contorno base fino do app e contorno personalizado são camadas diferentes; evitar duplicação/corte/vazamento.
- [ ] Não mostrar bordas do tema atrás do splash.

Fontes: `src/components/settings/WindowBorderEditor.tsx`, `src/components/WindowOutline.tsx`, `src/domain/{windowBorder,windowOutlineGeometry}.ts`, `src/styles/window-border.css`.

## 11. Ícones e identidade

- [ ] Alternância Sólido (Kineticons) e Normal (Lucide/coleção animada antiga), com cards demonstrativos.
- [ ] Animação por hover/foco do controle; consistente em desenvolvimento e build instalada, CSS empacotado.
- [ ] Desabilitados e movimento reduzido não disparar animações indevidas.
- [ ] Não confundir estilo de ícone com paleta; manter cores semânticas/arquivo onde necessário.
- [ ] Ícones de arquivo por extensão, capas/miniaturas e fallback genérico; Translator adaptar a projetos, engines e formatos suportados.
- [ ] Logos alinhados em sidebar/titlebar e telas de informação/atualização.
- [ ] Troca de estilo e tema sem reiniciar o app e sem destruir preferências do estilo anterior.

Fontes: `src/components/icons/`, `src/styles/kineticons.css`, `src/components/downloads/{FileIcon,FileGlyph}.tsx`, `src/components/layout/`.

## 12. Clássico 98

- [ ] Card compacto na galeria principal; preview ampliado só no modal.
- [ ] Fundo cinza, titlebar azul, fonte Tahoma, botões em relevo, campos brancos rebaixados, abas clássicas e cantos retos.
- [ ] Barras de progresso segmentadas, scrollbar clássica e toggles no estilo checkbox.
- [ ] Skin nos modais, menus e janelas auxiliares; não somente na principal.
- [ ] Ícones principais coloridos em grade pixelada própria; não aplicar relevo de botão às colunas de gráficos.
- [ ] Logo retrô derivado da identidade do aplicativo. Criar versão do SFTranslator, não trocar sua marca pela do Downloader.
- [ ] Logo da interface e ícone nativo da janela/tray mudam com o tema e voltam ao original ao sair.
- [ ] Taskbar do processo pode atualizar; atalho fixado pode continuar com ícone em cache do Windows.
- [ ] Preferências normais de fundo, destaque, fonte e controles preservadas sob a skin.
- [ ] Titlebar principal de 30 px com botões de 22 px; janelas de download com duas linhas usam header de 44 px. No Translator medir seu conteúdo antes de aplicar esses valores.
- [ ] Avisos, extensão/ações e controles cabem no bloco azul; texto com ellipsis sem perder subtítulo.

Fontes: `src/styles/classic98.css`, `src/components/settings/SpecialThemesCard.tsx`, `src/components/icons/retro98.tsx`, `src/assets/sf-logo-98.svg`, `src-tauri/src/retro_brand.rs`.

## 13. Movimento, scrollbar e carregamento

- [ ] Categoria Movimento e rolagem abre editor com prévia, Aplicar e Cancelar.
- [ ] Animações da interface: indicadores de abas/sidebar e transições coerentes.
- [ ] Seis estilos de scrollbar: Padrão, Fina, Arredondada, Destaque, Neon, Oculta.
- [ ] Seleção por cards, foco/hover e preview no app; Neon sem rastros de brilho no trilho.
- [ ] Oculta mantém rolagem por mouse/teclado.
- [ ] Inércia opcional Suave/Forte, ícone próprio e desaceleração por frame.
- [ ] Respeitar limites superior/inferior, scroll aninhado, trackpad, teclado, campos editáveis e movimento reduzido.
- [ ] Fades nas bordas de áreas roláveis; espaço curto até o conteúdo superior, sem esconder o começo de cards.
- [ ] Splash de inicialização animado preservado; separação visual do conteúdo atrás e transição de saída.
- [ ] Skeletons de janelas/lista com cores do tema, dimensões previsíveis e aria-busy.
- [ ] Loading de consulta de mídia é específico, não deve ser substituído automaticamente pelo skeleton de janela; no Translator criar linguagem própria para consulta/carregamento/tradução.
- [ ] Motion demonstrativo de arrastar pacote para navegador, transferências de atualização entre pastas e feedback de espera.

Fontes: `src/hooks/useScrollInertia.ts`, `src/components/{WindowSkeleton,MediaQueryLoading,ExtensionDragDemo,UpdateTransferMotion}.tsx`, `src/components/ui/SplashScreen.tsx`, `src/styles/{scrollbar-presets,extension-drag-demo,update-transfer-motion}.css`.

## 14. Modais, campos e feedback

- [ ] Linguagem visual compartilhada: títulos, descrição curta, hierarquia, ícones, espaçamentos e ações consistentes.
- [ ] Alguns modais informativos com ilustração/coluna visual à esquerda e texto à direita, sem impor isso a todo formulário.
- [ ] Editores de tema/RGB/formato/contorno à direita, glass fosco e fundo do aplicativo visível para preview.
- [ ] Ao abrir editor filho, ocultar o painel anterior que impediria a pessoa de enxergar a prévia.
- [ ] Aplicar/Cancelar nos editores de layout, controles, scroll, temas e contorno; não salvar implicitamente no meio da prévia.
- [ ] X/Cancelar reverte rascunho; clicar no backdrop fecha editor limpo; com alterações avisa e chacoalha o diálogo, respeitando movimento reduzido.
- [ ] Fechar por Escape passa pela política de alterações não salvas; foco inicial e retorno ao controle de origem quando implementados.
- [ ] Campos com foco discreto correspondente ao tema; sem outline azul do navegador duplicado em campos internos.
- [ ] CustomSelect com menu, seleção, teclado e posicionamento consistente; sliders customizados e controles segmentados em vez de dropdown onde o usuário precisa comparar variantes.
- [ ] Mensagens de erro compactas, quebra de URL/texto e contenção de overflow; não gerar scroll externo só por exibir erro.
- [ ] Mini painéis de telemetria abrem acima do ícone, não pelo valor inteiro; continuam abertos enquanto mouse estiver no painel.
- [ ] Números tabulares e espaços estáveis para velocidade, tempo e contadores; rótulos explicativos sem vazios excessivos.
- [ ] Ícones de alerta e status compactos; avisos importantes dispensáveis, evitar banners que deslocam a página inteira.

Fontes: `src/styles/dialog-language.css`, `src/components/DialogVisualRail.tsx`, `src/components/ui/{CustomSelect,Toggle,useDialogDismissGuard}.tsx`, `src/components/torrent/TorrentTelemetryTooltip.tsx`, `src/components/ExtensionInstancesNotice.tsx`.

## 15. Organização das configurações e persistência

- [ ] Abas de configuração com indicador animado, navegação estável e estados selecionados.
- [ ] Três entradas compactas de personalização: Layout; Ícones e controles; Movimento e rolagem.
- [ ] Abaixo: temas do app, destaque, temas personalizados/locais e fonte; eliminar controles redundantes.
- [ ] Botão Restaurar personalização no topo; restaura aparência/layout/fonte/scroll/bordas/controles e remove efeitos. Implementação do Downloader desliga animações nesse reset; decidir explicitamente se manter essa política no Translator.
- [ ] Reset visual não apaga os dados funcionais; perfis não são necessariamente todos apagados pelo reset visual atual.
- [ ] Redefinir aplicativo é outra ação, em Avançado: confirmação de segurar por 3s, progresso e recuo gradual ao soltar, bloqueio de clique repetido e mensagem de erro.
- [ ] Backup/importação versionada de preferências, validação por campo e migração de esquema.
- [ ] Persistência própria do Translator; não compartilhar chave localStorage/identificador/arquivos de configuração com o Downloader.
- [ ] Sincronização por settings-changed e storage, cache no Rust para novas janelas, sem reemitir eventos em loop.
- [ ] Evitar corrida de carregamento de wallpaper/fonte sobrescrever preview mais recente; revisão/cancelamento lógico.

Fontes: `src/pages/SettingsPage.tsx`, `src/components/settings/{PersonalizationPanel,ResetApplicationDialog,SettingsTabNavigation}.tsx`, `src/domain/resetPersonalization.ts`, `src/services/{settingsStorage,resetApplication}.ts`, `src/main.tsx`.

## 16. Listas, detalhes e desempenho visual

- [ ] Toolbar responsiva com busca reformulada, ícone integrado no mesmo fundo e recorte único.
- [ ] Layout lista/grade com preferência persistida, ordenação e filtros.
- [ ] Virtualização por linhas: apenas viewport e pequena margem; medir alturas reais por tema/escala e recalcular colunas no resize.
- [ ] Grade mantém cards compactos, não a tentativa rejeitada de cards excessivamente grandes com espaço vazio.
- [ ] Scroll não deve desmontar cabeçalhos e rodapés; buffer da grade não multiplicar custo por coluna.
- [ ] Estados vazio, loading e erro; ações bloqueadas enquanto a operação está sendo iniciada/retomada.
- [ ] Detalhes com título à esquerda, voltar/X, tabs superiores para conjuntos de informação e leitura confortável.
- [ ] Cards com status semântico, ícone/miniatura e indicadores; no Translator usar tradução/carregamento/concluído/falha, não transferir semântica de torrent.
- [ ] Context menu com ações pertinentes, divisores, estados e posicionamento dentro da janela.
- [ ] Copiar com feedback temporário, tooltip do texto completo e linhas longas truncadas corretamente.

Fontes: `src/components/downloads/{DownloadsToolbar,VirtualDownloadList}.tsx`, `src/pages/{DownloadsPage,DownloadWindow,TorrentProgressWindow}.tsx`, `src/hooks/{useContextMenu,useDownloadViewPreferences,useDownloadSelection}.ts`.

## 17. Métricas, atualização e interfaces auxiliares

- [ ] Dashboard com tipografia e cards compactos, donut centralizado sem repetir legenda já listada em cards vizinhos.
- [ ] Gráfico mensal com curvas comparáveis, média geral dourada, filtro por mês e agrupamento por tipo; no Translator projetar tempo/velocidade de tradução e grupos por engine/arquivo, não reutilizar GB/s como métrica de tradução.
- [ ] Atualização automática de gráficos/indicadores sem desmontar o conteúdo durante consulta.
- [ ] Gráfico de atividade por período e unidade; controles interativos das barras não herdar relevo de botões no tema 98.
- [ ] Aba Atualização: versão atual, checagem, histórico e modal de notas por versão. A opção de mostrar notas automaticamente após instalar foi solicitada na conversa, mas não foi localizada no código atual; tratar como requisito pendente, não função já confirmada.
- [ ] Painel de atualização com motion de transferência, progresso, velocidade e tempo estimado; estados preparando/verificando/instalando/falhou/cancelando.
- [ ] Som de conclusão com variações, preview, engrenagem e MP3 personalizado de até 5s; gate de conclusão evita repetição e sons podem se sobrepor.
- [ ] Assistente em etapas com progresso, voltar e demonstração animada. O fluxo de extensão é exclusivo do Downloader; padrão pode servir para onboarding de runtimes/modelos do Translator.
- [ ] Janelas de diagnóstico com filtros, logs e ações de copiar/exportar conforme escopo próprio.

Fontes: `src/pages/MetricsPage.tsx`, `src/components/{MetricsInsights,DownloadSpeedChart,UpdateDownloadPanel,UpdateDownloadStats,UpdateReleaseNotes,BrowserIntegrationWizard}.tsx`, `src/components/settings/{SettingsUpdatesTab,CompletionSoundDialog}.tsx`, `src/pages/DebugLogsWindow.tsx`.

## 18. Dependências e cuidados antes de portar

1. Extrair tokens e contrato de aparência para o esquema ThemePreferences existente do Translator.
2. Mapear seletores sem copiar identificadores de app, deep links, banco, pasta de dados e recursos de atualização.
3. Resolver chrome/layout/escala primeiro; depois controles e estilo de ícones.
4. Portar editores, RGB, contorno, fontes e sincronização entre janelas.
5. Completar paleta clara e skins das telas reais do Translator: biblioteca, importação, modelos, sessões, configurações, progresso e erros.
6. Integrar a galeria oficial/local já existente, sem duplicar catálogos e formatos.
7. Portar Clássico 98 por último, com logo próprio e ícones nativos.
8. Aplicar motion/skeleton/virtualização apenas nas áreas em que beneficiam o fluxo de tradução.
9. Concluir notas de atualização, reset/backup e validação em instalador.

Há uma divergência de segurança observável: tauri.conf do Translator usa csp:null, enquanto o Downloader possui política CSP. Não copiar a configuração global sem revisão; esta migração de UI não autoriza mudar segurança ou expor novos recursos automaticamente.

O código do Downloader ainda usa imports diretos de lucide-react em algumas telas. Portanto “todos os ícones já obedecem a todos os estilos” não está comprovado. A portabilidade precisa de um inventário de imports por tela, incluindo esses fallbacks. Há componentes históricos que não são prova de uso ativo; usar a árvore importada pelo App como referência.

## 19. Critérios de aceite da migração

- [ ] Os cinco layouts funcionam no mínimo da janela e maximizado, com nomes ligados/desligados quando aplicável.
- [ ] Os dez controles mantêm funções e alinhamento; Apple à esquerda sem colisão.
- [ ] Tema claro, escuro, wallpaper, fundo branco customizado e RGB mantêm contraste de todos os elementos.
- [ ] Salvar/reabrir mantém escolhas; Cancelar/X não persiste preview; backdrop com rascunho avisa.
- [ ] RGB do fundo, destaque e contorno independentes; perfis restauram seus próprios valores.
- [ ] Contorno não desaparece na troca de layout e acompanha todos os formatos/resize.
- [ ] Preview mostra a aplicação, sem outro modal cobrindo o resultado.
- [ ] Skeleton e splash não vazam fundo, contorno ou conteúdo; nenhuma janela aparece branca antes de pronta.
- [ ] Escala 80%, 100%, 110%, 125% e 150% sem cortes; testar DPI de Windows separado do zoom do app.
- [ ] Valores mudando não empurram ações; textos longos/erros não criam scroll indevido.
- [ ] Scroll chega aos dois extremos; trackpad/teclado não recebem inércia duplicada; foco visível.
- [ ] Clássico 98 não transforma barras do gráfico em botões, titlebars não cortam títulos e logos restauram ao sair.
- [ ] Testar app instalado fora da pasta de build; processos/atalhos/tray apontam para instalação correta.
- [ ] Testar galeria offline, arquivos ausentes, fonte inválida e consultas que falham.
- [ ] Verificar payloads de configurações e tipos Rust/TS; nenhum dado do Downloader é lido pelo Translator.
- [ ] Não aceitar só screenshot: conferir aplicar/cancelar, persistência, mouse/teclado e build de produção.

## 20. Arquivos mínimos de referência no Downloader

| Bloco | Entrada principal |
|---|---|
| Preferências | src/domain/settings.ts; src/services/settingsStorage.ts |
| Aplicação visual | src/services/theme.ts; src/main.tsx |
| Chrome | src/components/layout/AppShell.tsx; TitleBar.tsx |
| Organização | src/pages/SettingsPage.tsx; src/components/settings/PersonalizationPanel.tsx |
| Tokens/contraste | src/styles/tokens.css; light-theme.css; src/domain/backgroundPalette.ts |
| Tema custom/RGB | src/components/ui/ThemeCustomizerModal.tsx; src/components/settings/RgbThemeDialog.tsx |
| Formas/contorno | src/components/settings/WindowBorderEditor.tsx; src/components/WindowOutline.tsx |
| Controles/ícones | src/components/settings/WindowControlsPicker.tsx; src/components/icons/ |
| Galeria | src/components/settings/GameThemesCard.tsx; LocalThemes.tsx; src/services/themeCatalog.ts |
| Scroll/motion | src/hooks/useScrollInertia.ts; src/styles/scrollbar-presets.css |
| Modais | src/styles/dialog-language.css; src/components/ui/useDialogDismissGuard.tsx |
| Clássico 98 | src/styles/classic98.css; src/components/icons/retro98.tsx; src-tauri/src/retro_brand.rs |
| Nativo | src-tauri/src/commands/windows.rs; src-tauri/src/lib.rs; capabilities/ |

Este arquivo deve acompanhar a implementação: marcar itens só após conferir o resultado equivalente no SFTranslator. Não é um compromisso de transportar funcionalidades de download para um tradutor.
