# Migração visual para SFTranslator 1.0.1

O inventário completo está em `ui-migration-from-sfdownloader.md`. Ele descreve a referência de origem; não é uma lista de recursos já entregues no Translator.

## Implementado nesta etapa

Layouts, controles da janela, ícones, temas adicionais e Clássico 98, editores com prévia e confirmação, configurações RGB independentes e perfis, formatos e contornos, fontes e escala, inércia e barras de rolagem, importação/exportação visual, restauração visual, consulta de catálogo e virtualização da biblioteca. O patch note está em `release-notes/1.0.1.txt`.

## Ainda pendente para concluir o levantamento completo

- Revisão visual completa em execução nativa, incluindo temas claros, formatos e todas as combinações de layout.
- Resolver a execução dos testes Rust no Windows (o executável retorna STATUS_ENTRYPOINT_NOT_FOUND).
- Adaptar splash de atualização com velocidade e tempo estimado, histórico de notas e aviso após atualização.
- Sons de conclusão personalizáveis e redefinição completa com confirmação por pressão prolongada.
- Adaptar os gráficos e demais elementos de métricas aos dados de tradução, sem introduzir métricas de downloads fictícias.
- Revisar os componentes e estados restantes do inventário antes de marcar a migração como completa.

Nenhum instalador ou publicação foi gerado nesta etapa.

## Revisão da interface e ambiente Bun

Removidas as regras duplicadas de contorno nos temas com wallpaper. Sidebar sem painel redundante de visão geral, navegação compacta e rodapé glass; galeria unificada usando uma miniatura compartilhada; variações dos temas sobre a imagem; painéis na largura disponível e título centralizado na janela inteira. A janela nativa iniciou com Bun/Vite, usando a porta 1425 para evitar conflito com o Downloader. Build frontend e três testes de interface passaram. As demais pendências acima permanecem abertas.
