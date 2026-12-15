# Listed in ToolIndex: programa de badges e recompensas em esmeraldas

O programa recompensa colaboradores que facilitam a descoberta de ferramentas reutilizáveis. Não há pagamento nem obrigação de usar Harneloop. Os destaques de **14 dias** concedidos antes de **2026-12-16** UTC seguem válidos até expirarem; novas verificações de badge a partir de **2026-12-16** UTC concedem **30** esmeraldas uma vez por listagem em vez de um destaque automático.

1. Obtenha a aprovação da sua entrada.
2. Copie o trecho do badge da página de detalhes no diretório e coloque-o nas **primeiras 30 linhas** do README da branch padrão do repositório de origem.
3. Mantenha a imagem vinculada à sua entrada exata. A próxima execução de verificação concede um único **período de 14 dias**, iniciado na primeira verificação bem-sucedida em UTC.

Exemplo:

```md
[![Listed in ToolIndex](https://toolindex.org/badges/your-slug.svg)](https://toolindex.org/tools/your-slug/)
```

São aceitos o Markdown exato ou uma imagem HTML vinculada equivalente. O texto alternativo da imagem deve ser “Listed in ToolIndex”. Exemplos dentro de blocos de código ou comentários HTML não se qualificam.

Links de retorno emitidos anteriormente, `https://toolindex.org/#your-slug`, continuam válidos e levam à página correspondente. Use a URL real da página para novos badges.

A navegação usa por padrão uma nova ordem aleatória. Os visitantes também podem escolher Popular (visitas contadas à página da ferramenta) ou Recent (data da primeira publicação). As promoções ativas mantêm o rótulo **Community boost** e a expiração na página de detalhes, mas não alteram a ordenação escolhida. Os filtros de busca e categoria continuam aplicáveis. O status de revisão e as afirmações de qualidade permanecem independentes.

O fluxo de trabalho diário da branch main confiável lê apenas metadados públicos dos READMEs no GitHub. Ele registra a concessão inicial, a expiração, a presença mais recente do badge e o horário da verificação em `data/boosts.json`. Não executa código de repositórios de harnesses. Remover o badge interrompe o destaque após a próxima verificação. Colocá-lo de volta pode restaurar apenas o restante do período original. Concessões expiradas nunca são renovadas automaticamente. Envios duplicados, mudanças de slug ou transferências de repositório não dão ao mesmo harness o direito a uma segunda recompensa inicial; os mantenedores verificam a identidade.

Se o GitHub ficar temporariamente indisponível, nenhum novo destaque será concedido. Badges já verificados continuam elegíveis por no máximo 48 horas sem uma nova verificação e nunca além da expiração original. Tanto a geração estática quanto o navegador verificam novamente os horários registrados. Os registros precisam de aprovação de um mantenedor; alterar um campo JSON em um envio não pode conceder um destaque.

O badge pode permanecer após a expiração. Uma nova política seria discutida publicamente; não há promoção recorrente oculta nem ranking pago.

Badges emitidos antes da migração para Kaelux Labs em `https://toolindex.org/` continuam válidos. A migração não reinicia a janela original de 14 dias. Atualize tanto a imagem quanto o link de retorno para o novo endereço canônico quando for conveniente.

O ToolIndex inclui qualquer ferramenta que agentes de IA possam usar: skills, servidores MCP, CLIs, APIs, bibliotecas, plugins, fluxos de trabalho e harnesses. Serviços hospedados e ferramentas comerciais são aceitos quando acesso, preços, autenticação e termos estão claros. Cada listagem aponta diretamente para o repositório de origem ou a documentação oficial.

## Listagens enviadas pelo site

Ferramentas publicadas a partir de uma conta do ToolIndex solicitam o impulso por conta própria, em **Sua conta → Seus envios → Impulso por selo**:

1. Copie o selo (Markdown ou HTML) mostrado ali. Ele precisa apontar para a página da sua listagem, com o texto alternativo “Listed in ToolIndex”.
2. Coloque-o em uma página sua: o site da sua ferramenta (o mesmo domínio do link de origem, subdomínios incluídos), o site do seu perfil ou o README do repositório. No GitHub, o próprio arquivo README é lido.
3. Informe o endereço dessa página e clique em **Verificar selo**. A primeira verificação bem-sucedida inicia um único impulso de **14 dias**.

Depois disso, o ToolIndex verifica a página uma vez por dia enquanto o impulso durar. Se o selo tiver sumido, o impulso para nessa verificação; colocá-lo de volta restaura apenas o tempo restante. Se a página não puder ser lida, o impulso permanece por no máximo 48 horas após a última verificação bem-sucedida. Um impulso nunca é renovado, e cada listagem recebe um, seja qual for a forma de solicitação. Retirar a listagem, ou mudar sua origem de modo que a página não pertença mais a ela, encerra o impulso.

A verificação lê o HTML da página como é servido, via HTTPS, e não executa nada nele. Selos adicionados apenas por JavaScript não são vistos, nem selos dentro de comentários, scripts ou exemplos de código. Só o resultado (encontrado ou não, e quando) é guardado, nunca a página.

O logotipo ou uma imagem personalizada são opcionais. Se houver imagem, informe a fonte e o texto alternativo; caso contrário, a listagem mostra iniciais neutras. Escolha o tipo de ferramenta e explique a instalação ou o acesso ao serviço. Fontes fora do GitHub são aceitas. Listagens de repositório são verificadas pelo README do GitHub; listagens de site, pela página que o dono indicar (veja acima).

## Pré-requisito de envio e mudança para esmeraldas a partir de 2026-12-16

A partir de **2026-12-16** UTC, todo novo envio (pelo site, MCP, CLI ou PR do GitHub) exige um de dois pré-requisitos:

- Dar estrela em https://github.com/OpenRootdev/toolindex no GitHub (usando sua conta do GitHub vinculada no site, ou a conta do autor do PR ou dono do repositório no GitHub).
- Colocar o badge `Listed in ToolIndex` no README ou site da sua ferramenta usando `https://toolindex.org/badges/toolindex.svg` apontando para `https://toolindex.org/`, ou o badge específico da sua listagem.

De **2026-12-16** UTC em diante, verificar o badge de uma listagem publicada não ativa mais um destaque automático de 14 dias. Destaques de 14 dias concedidos antes de **2026-12-16** UTC continuam ativos até expirar. Novas verificações concedem **30** esmeraldas uma vez por listagem — metade do caminho para um destaque de **7** dias no Workshop (**60** esmeraldas no mínimo).
