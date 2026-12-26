# Latência de tradução

Amostra de 100 falas sintéticas EN → PB, em ordem fixa, uma por vez. O teste usa o servidor empacotado e o observador Lua real. Python simula o widget UMG, os temporizadores e a ponte de arquivos com o intervalo lido do Rust. Não mede FPS, tempo de desenho nem disputa com o jogo. Cada linha é repetida imediatamente para medir acertos no cache Lua.

| Cenário | Mediana até exibir | P95 | Mediana HTTP | CPU acumulada | Pico de memória amostrado |
|---|---:|---:|---:|---:|---:|
| Original | 398 ms | 497 ms | 74 ms | 116 s | 226 MiB |
| Esperas menores | 172 ms | 274 ms | 82 ms | 95 s | 225 MiB |
| Esperas menores e dois threads | 171 ms | 251 ms | 78 ms | 59 s | 224 MiB |

O teste soma o consumo dos processos do benchmark e do servidor. O tempo de CPU inclui todos os núcleos. As três execuções produziram as mesmas 100 traduções. A redução veio sobretudo do agendamento. O tempo HTTP não melhorou. O cache Lua já respondia em menos de 1 ms na mediana. A primeira linha inclui a inicialização do modelo.

No [resumo das medições](benchmark-dialogue.json), `threads2` representa a configuração escolhida. `warm2` antecipa uma frase de teste, excluída das medições. O primeiro diálogo caiu de 460 para 145 ms, mas a mediana subiu para 195 ms. Essa preparação artificial não foi ativada nos jogos porque também pode contar palavras fictícias nas métricas. Ren’Py já aquece seu próprio servidor. O teste isolado HTTP desse servidor manteve a mediana em 84 ms, mas o P95 subiu de 160 para 179 ms com dois threads. A configuração original foi mantida nele.

## Unreal após a correção de DialogText

Nova comparação na mesma máquina de 16 processadores lógicos. Cada cenário usa um processo novo, sem aquecimento externo. Antes, dois threads e leitura de diálogos vinculados a cada 100 ms. Depois, quatro threads, preparação interna do par no início do servidor e leitura prioritária a cada 50 ms. O aplicativo mantém dois threads abaixo de 12 processadores lógicos e respeita ARGOS_INTRA_THREADS. A preparação interna não envia uma frase pelo HTTP e não contabiliza palavras.

| Entrada | Mediana antes → depois | P95 antes → depois | CPU acumulada antes → depois |
|---|---:|---:|---:|
| 100 falas sintéticas por SetText | 198,5 → 104,1 ms | 277,9 → 181,5 ms | 59,4 → 74,6 s |
| 4 falas do Broken Farmer Daughter por leitura de DialogText | 471,3 → 238,7 ms | 863,4 → 356,8 ms | 4,6 → 5,8 s |

A tabela compara pre e final. A execução post no JSON antecede o ajuste de ScriptWidget. As 104 saídas foram idênticas às da referência. O tempo vai da entrega do texto completo à atualização do widget simulado. Não inclui animação, carregamento do servidor, renderização nem filas concorrentes. A segunda passagem mede o cache por SetText. Com quatro amostras, o P95 corresponde ao máximo. Uma execução por cenário não estima o impacto no FPS. A confirmação de texto progressivo continua exigindo mais tempo quando detecta crescimento.

Para repetir o segundo cenário, acrescente `--bound-log caminho/observer.log` ao comando do benchmark. Use um registro com quatro linhas SNAP distintas cujo componente termina em .DialogText. O arquivo de saída local inclui as falas. O resumo publicado contém apenas medidas.

## Repetir no PowerShell

Com os runtimes preparados e os modelos instalados, execute na raiz do projeto.

```powershell
uv run --with lupa --with psutil python scripts/bench-dialogue.py --models "$env:APPDATA/com.uat.desktop/models" --output resultado.json
node scripts/bench-rpg-cache.cjs
```

Use `--renpy` para medir só o HTTP do Ren’Py ou `--warm` para antecipar uma tradução. Para reproduzir a referência, use as versões originais do Lua e da ponte em 1defec0 com ARGOS_INTRA_THREADS igual a 0. A referência do cache RPG Maker usa o plugin desse mesmo commit como argumento do script Node. Com 100 entradas e respostas simuladas, as gravações locais passaram de 100 para 1 em uma rajada, de 127 para 3,8 ms incluindo o fechamento simulado. O cache em memória é imediato. Um encerramento forçado pode perder até 200 ms de entradas recentes.

## Unity

O modo `--xunity` envia as mesmas 100 frases pelo endpoint GET que o CustomTranslate usa. O servidor original apresentou mediana de 84,1 ms e P95 de 178,3 ms. Com o par em memória e aquecimento no início da sessão, os valores foram 75,1 ms e 143,7 ms, respectivamente. A primeira resposta passou de 363,6 para 69,0 ms. As 100 saídas foram idênticas entre execuções. A medição começa após abrir a porta e não inclui o tempo de instalação do BepInEx ou renderização. O tempo de CPU foi de 64,2 s e 64,6 s, respectivamente. Uma execução por cenário não determina o ganho em outros computadores.
