# MCP do Claude

Permite conversar com o Claude usando os dados do LíderCORE. São dois endereços, um para cada visão:

| Endereço | Quem conecta | O que alcança |
|---|---|---|
| `<API>/mcp/lider` | Quem lidera | Equipe direta, delegações, 1:1, feedbacks que escreveu, PDI do time, metas e rituais |
| `<API>/mcp/empresa` | Dono e RH | Uso, metas, rituais e delegações de todos os líderes |

Cada pessoa conecta com a própria conta, em **Conexões** (no app ou no Portal da Empresa). Dono e RH veem ali todos os acessos da empresa, inclusive os dos líderes, e podem encerrar qualquer um.

## O que nunca sai

- **Na visão do líder:** notas privadas do 1:1, humor, pulsos, testes de perfil e NR-1.
- **Na visão da empresa:** além disso, o conteúdo de feedbacks, PDIs e 1:1. Deles, só a contagem de uso.

## Ferramentas

| Líder consulta | Líder altera | Empresa consulta | Empresa altera |
|---|---|---|---|
| `meu_dia` | `criar_delegacao` | `panorama_da_empresa` | `cobrar_checkin` |
| `minha_equipe` | `atualizar_delegacao` | `uso_dos_lideres` | `comentar_checkin` |
| `ver_pessoa` | `comentar_delegacao` | `metas_da_empresa` | |
| `minhas_delegacoes` | `cobrar_delegacao` | `rituais_da_empresa` | |
| `meus_1a1` | `agendar_1a1` | `delegacoes_da_empresa` | |
| `meus_feedbacks` | `registrar_feedback` | | |
| `minhas_metas` | `fazer_checkin_meta` | | |
| `meus_rituais` | | | |

As que alteram só aparecem se a pessoa ligou **Permitir alterações** ao conectar. Nenhuma exclui dados. Cada alteração fica no `audit_log` como `mcp.<ferramenta>`.

## Como funciona

- As ferramentas (`api/src/lib/mcp/`) chamam as rotas do próprio app com a identidade da pessoa. Valem as mesmas permissões e avisos das telas. A visão do líder ainda filtra de novo, porque dono e RH enxergam mais nessas rotas.
- O papel é conferido a cada chamada. Quem deixa de liderar ou sai da empresa perde o acesso na hora.
- **Login (OAuth 2.1 com PKCE):** o Claude descobre tudo sozinho a partir do endereço e abre `/conectar-claude`. O acesso vale 1 hora e se renova por até 90 dias sem uso.
- **Token (`lcm_…`):** para o Claude Code ou outro programa. Vale 1 ano e aparece uma vez.
- O banco guarda só o hash dos tokens (`mcp_grants`).
- Limite: 120 chamadas por minuto em cada acesso.

## Configuração do servidor

| Variável | Para quê |
|---|---|
| `PUBLIC_API_URL` | Endereço público da API (https). É a base dos endereços do MCP |
| `PUBLIC_APP_URL` | Endereço do app, onde fica a tela de autorização. Vazio = `CORS_ORIGIN`, se for um endereço só |
| `MCP_REDIRECT_HOSTS` | Outros programas que podem usar o login, além do Claude. Nomes de domínio separados por vírgula |

Trocar a senha encerra os acessos da pessoa. Trocar `INTEGRATIONS_KEY` (ou `JWT_SECRET`, sem ela) obriga todos a conectar de novo pelo login.

A API precisa estar aberta na internet: no Claude web e no celular, quem chama são os servidores da Anthropic. O proxy precisa repassar `/mcp`, `/oauth` e `/.well-known`.

## Ferramenta nova

Acrescente em `leader-tools.ts` ou `company-tools.ts`. Escolha campo por campo o que devolver, nunca a resposta inteira da rota. Se altera dados ou avisa alguém, marque `write: true`.
