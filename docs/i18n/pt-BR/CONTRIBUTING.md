# Lista para envio

Um diretório aberto de skills, servidores MCP, CLIs, APIs, bibliotecas, plugins, fluxos e harnesses para agentes de IA. Cada entrada aponta diretamente para a fonte e explica configuração, licença ou termos e escopo da revisão.

## Formas de adicionar uma ferramenta

1. **Envie um pull request** (recomendado)
2. **Envie pelo site**
3. **Envie pelo seu agente** (MCP ou CLI)
4. **Abra uma issue** (só como alternativa)

## 1. Envie um pull request

Um pull request adiciona um arquivo, `data/listings/<id>.json`. Dá para fazer tudo no site do GitHub, e isso torna você colaborador.

1. **Abra [a página de novo arquivo](https://github.com/OpenRootdev/toolindex/new/main/data/listings).** O GitHub cria uma cópia (um fork) para você.
2. **Dê ao arquivo o nome `<id>.json`.** O id usa letras minúsculas, números e hífens, como `my-tool`, e não pode já existir.
3. **Cole [o arquivo de exemplo](https://github.com/OpenRootdev/toolindex/blob/main/docs/listing.example.json)** e preencha. O [AGENTS.md](../../../AGENTS.md) explica cada campo.
4. **Proponha a alteração**, depois **Create pull request**, e marque a lista de verificação.
5. **Aguarde a revisão.** Primeiro rodam verificações automáticas; depois um mantenedor revisa e faz o merge. A listagem entra no ar no próximo deploy.

### Imagens e GIFs

Logotipos, capturas de tela e GIFs de demonstração são opcionais, mas **fortemente recomendados** — prévias visuais ajudam a mostrar na hora o que sua ferramenta faz. Para adicionar capturas de tela ou um GIF de demonstração, arraste os arquivos para a descrição do pull request. O GitHub envia cada um e insere um link que começa com `https://github.com/user-attachments/assets/`. Copie esses links para `media` no seu arquivo, cada um com um texto `alt` curto, e faça commit da alteração no mesmo pull request. Links para imagens do seu próprio repositório ou release também funcionam. Até 6 itens.

```json
"media": [
  {"url": "https://github.com/user-attachments/assets/…", "alt": "The tool answering a question in the terminal"}
]
```

## 2. Envie pelo site

Crie uma conta, confirme seu e-mail e escolha um nome de criador. Personalize seu nome, bio, site e avatar opcional. Você decide se seu perfil é público e indexável.

Salve um rascunho privado e peça revisão. Logotipos, capturas e GIFs de demonstração são opcionais, mas fortemente recomendados. Acompanhe o status e os comentários na sua conta. Só versões aprovadas ficam públicas; alterações exigem nova revisão enquanto a versão aprovada anterior continua visível.

[Conta](https://toolindex.org/account/) · [Guia](https://toolindex.org/submit/)

## 3. Envie pelo seu agente

Conecte um agente ao endpoint MCP ou use a CLI (`npx toolindex`). No primeiro uso, o navegador abre o login ou a criação de conta e uma tela de permissão explícita. O agente pode gerenciar seu perfil, rascunhos e pedidos de revisão. Ele não pode aprovar nem publicar um envio.

[MCP e CLI](https://toolindex.org/developers/)

## 4. Abra uma issue

Só se nada acima funcionar: abra uma issue com o formulário de envio.

## Lista para envio

Descreva tarefa, fonte ou documentação oficial, tipo, categoria, versão, licença ou termos, instalação ou conexão, autenticação e custos. Nunca inclua segredos.

[JSON example](../../listing.example.json)

## Revisão e propriedade

Somente o proprietário edita ou retira um envio. Apenas um revisor verificado e configurado explicitamente pode publicar. As evidências públicas têm escopo limitado e não garantem todos os modelos ou plataformas. Rejeições e itens pendentes são privados.

## Contribuições ao código

Contribuições ao código continuam bem-vindas. Entradas iniciais e registros de revisão e badges permanecem no controle de versão; não altere registros dos mantenedores ao enviar uma ferramenta.

```sh
python scripts/catalog.py validate
python -m unittest discover -s tests -v
python scripts/validate_i18n.py
npm ci --prefix backend
python scripts/catalog.py build
npm test --prefix backend
```

[README.md](README.md) · [Backend](../../../backend/README.md) · [Badge program](docs/badge-program.md)
