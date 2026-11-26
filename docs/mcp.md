# Como usar o MCP do Plane

Guia do servidor MCP do Plane (`plane-mcp-server` 0.3.7) com este fork (v1.8.0+). Com ele, o Claude Code lê e altera work items, projetos, pages e o Wiki direto pela conversa.

## 1. Instalação

O servidor roda num ambiente Python próprio:

```bash
python3 -m venv ~/.local/share/plane-mcp
~/.local/share/plane-mcp/bin/pip install plane-mcp-server
```

## 2. Chave de API

No Plane: **Configurações do perfil → Personal Access Tokens → Add token**. Guarde o token, ele só aparece uma vez. A chave age em nome do seu usuário, com as mesmas permissões que você tem em cada projeto.

## 3. Configuração no Claude Code

Em `~/.claude.json`, dentro de `mcpServers`:

```json
"plane": {
  "type": "stdio",
  "command": "/home/<usuario>/.local/share/plane-mcp/bin/plane-mcp-server",
  "args": ["stdio"],
  "env": {
    "PLANE_API_KEY": "<seu token>",
    "PLANE_WORKSPACE_SLUG": "<slug do workspace>",
    "PLANE_BASE_URL": "http://localhost:8090"
  }
}
```

Depois de mudar a configuração, reconecte com `/mcp` ou abra uma nova sessão. Uma sessão já aberta continua usando a configuração antiga, e o erro típico é `403 Given API token is not valid`.

## 4. O que funciona

- **Work items:** criar, editar, listar e buscar (`workitem`), com comentários, links, anexos, relações e atividades.
- **Projetos, estados, labels, membros, ciclos, módulos e views:** as ferramentas de mesmo nome.
- **Registro de horas:** `work_log`, e `project worklog_summary` para os totais.
- **Pages de projeto:** `page` com `project_id` lista, lê, cria (subpáginas com `parent_id`), edita o título e o conteúdo, arquiva, restaura e exclui.
- **Wiki:** `page` _sem_ `project_id` trabalha nas páginas do Wiki. As "páginas de workspace" do MCP são o Wiki.
- **Pastas do Wiki:** a ferramenta `collection` trabalha com as pastas do Wiki.
  - `collection list` mostra todas as pastas, com o caminho completo, inclusive subpastas.
  - `collection create` cria uma pasta na raiz do Wiki; `collection update` renomeia; `collection delete` exclui.
  - `page create` com `collection_id` cria o doc dentro da pasta.
  - `page set_collection` move um doc para outra pasta; `collection add_pages` põe na pasta docs que já existem.
  - `collection remove_page` tira o doc da pasta e o devolve à raiz.

## 5. Exemplos de pedidos ao Claude

- "Crie no Wiki a pasta _Processos_ e escreva dentro dela um doc de onboarding."
- "Mova o doc _Setup_ do Wiki para a pasta _Guias_."
- "Liste as pages do projeto X e resuma cada uma."
- "Crie um work item no projeto X com label _melhoria_ e registre 2h nele."

## 6. Limites e cuidados

- **Não edite pelo MCP uma página aberta no navegador.** O editor salva a cópia que tem em memória por cima e a edição do MCP se perde. Feche a página antes.
- **Excluir uma pasta nunca arquiva os docs:** o conteúdo sobe um nível, como no app. O MCP descreve outro comportamento, que vale só para o Plane oficial.
- **Para excluir um doc:** primeiro `page archive`, depois `page delete`.
- **Subpastas:** pastas novas só nascem na raiz. Subpastas criadas pelo app aparecem e recebem docs normalmente.
- **O pai de uma página** é definido na criação e não muda depois pelo MCP.
- **Pastas só no Wiki:** as pastas dos projetos comuns não aparecem no MCP.
- **Não suportado:** coleções privadas, membros de coleção, vínculo página ↔ work item e templates de página dão erro.
- **Rate limit:** 60 requisições por minuto por chave (`API_KEY_RATE_LIMIT` no `.env` do deploy). Operações em massa recebem `429` e precisam ir mais devagar.
- **Guests:** só leem as pastas do Wiki. Membros e admins alteram.

## 7. Onde está no código

- Pages v1: `apps/api/plane/api/views/page.py`
- Coleções (pastas do Wiki): `apps/api/plane/api/views/collection.py`
- Testes: `apps/api/plane/tests/contract/api/test_pages.py` e `test_wiki_collections.py`
