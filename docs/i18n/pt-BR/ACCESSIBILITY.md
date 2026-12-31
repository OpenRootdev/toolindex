# Acessibilidade

O ToolIndex busca tornar a descoberta, avaliação e envio de ferramentas para desenvolvedores e agentes de IA confortáveis para todas as pessoas, incluindo quem tem baixa visão, daltonismo, fadiga visual ou navega apenas com o teclado.

## Controles de acessibilidade integrados no ToolIndex

Abra o botão **Accessibility** na barra de navegação superior (ou pressione `Alt+A` em qualquer página de `https://toolindex.org`) para ativar modos opcionais de exibição e navegação. As preferências ficam salvas no navegador (`localStorage`) e funcionam com ou sem conta.

- **Predefinições de contraste:** Alterne entre Padrão, Alto contraste claro e Alto contraste escuro (mirando legibilidade WCAG 2.1 AAA para texto, bordas, blocos de código e indicadores de foco).
- **Paletas para daltonismo:** Escolha paletas seguras para Vermelho-Verde (Protanopia / Deuteranopia) ou Azul-Amarelo (Tritanopia), combinadas com texto e símbolos para que o estado nunca dependa apenas da cor.
- **Escala de texto sem quebrar o layout:** Ajuste a tipografia para `100%`, `115%`, `130%` ou `150%` com contêineres fluidos para que cabeçalhos, filtros de busca e cartões se adaptem sem cortes nem sobreposição.
- **Modo simplificado de leitura:** Remove texturas pontilhadas e de planta técnica dos cartões, expande resumos cortados, aumenta o espaçamento entre linhas e exibe as notas de revisão e segurança diretamente no texto em vez de dicas apenas ao passar o mouse.
- **Modo de navegação por teclado:** Exibe contornos de foco de alto contraste em todos os controles interativos, usa `Escape` para fechar modais, pré-visualizações, galerias ou dicas, e oferece navegação 2D opcional (`I`/`J`/`K`/`L` ou setas para Cima/Esquerda/Baixo/Direita em todas as páginas, `Enter` para abrir, `P` para pré-visualização inline, `/` para buscar, `?` para ver os atalhos). As teclas de caractere único podem ser desativadas separadamente para compatibilidade com leitores de tela.

## Padrões e práticas de design

- Regiões semânticas (`<header>`, `<nav>`, `<main>`, `<footer>`) e link **Pular para o conteúdo** no topo de cada página.
- Contornos `:focus-visible` visíveis e controles acessíveis por teclado em menus, diálogos, carrosséis e formulários de avaliação.
- Alternativas em Markdown puro (`/index.md`, `/tools/<id>/index.md`), APIs estruturadas e CLI (`npx toolindex`) para fluxos baseados em texto ou tecnologia assistiva.
- Respeita a preferência do sistema `prefers-reduced-motion` e desativa a rotação animada de selos no modo simplificado.

## Limitações conhecidas

- Capturas de tela, GIFs de demonstração e logotipos enviados por autores externos podem variar em contraste ou depender do texto `alt` fornecido pelo autor.
- Algumas molduras cosméticas opcionais da comunidade usam arte em pixel decorativa; ativar o **Modo simplificado de leitura** remove essas sobreposições decorativas em listagens e perfis.

## Relatar um problema de acessibilidade

Se encontrar alguma barreira em `https://toolindex.org` ou na CLI, avise a gente:

1. Abra uma issue em [GitHub Issues](https://github.com/OpenRootdev/toolindex/issues) informando a URL da página, o navegador ou tecnologia assistiva e o que impediu o uso.
2. Envie um e-mail para [hello@toolindex.org](mailto:hello@toolindex.org) se preferir não usar o GitHub.
