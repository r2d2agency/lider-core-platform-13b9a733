# Planos, aprovação de cadastro e liberação de ambientes

Este documento descreve onde estão implementados os 4 itens do fluxo de planos corporativos.

## 1. Planos com limites de vagas

**Onde:**
- `prisma/schema.prisma` — modelos `Plan` (`limits Json`, `features String[]`, `target organization|individual`), `Subscription`, `Organization.plan/status`.
- `src/lib/plan-features.ts` — `DEFAULT_LIMIT_FIELDS` com as chaves:
  - `max_leaders` (líderes)
  - `max_collaborators` (colaboradores — acesso ao app do colaborador)
  - `max_hr_admins` (RH Admin)
  - `max_supervisors` (supervisores)
  - `max_companies`, `max_ai_tokens`, `max_storage_mb`
  - **vazio = ilimitado**
- `src/routes/_authenticated/admin.plans.tsx` — UI de criação/edição de planos (campos `limits`).
- `api/src/routes/admin.routes.ts` — CRUD `GET/POST/PATCH/DELETE /admin/plans` (schema `planSchema`).

**Como funciona:** o admin cria planos em `/admin/plans`, define o preço, features (módulos, incluindo `nr1.*`) e os limites. Um plano com `target=organization` é para empresas; `individual` para líder solo.

## 2. Aprovação da solicitação vincula o plano

**Onde:**
- `src/routes/_authenticated/admin.registration-requests.tsx` — tela **Solicitações de cadastro** (home do admin, menu lateral, atalhos). No card de cada solicitação pendente: seletor de plano + checkbox **Incluir NR-1 (add-on)** + botões Aprovar/Rejeitar.
- `api/src/routes/registration-requests.routes.ts` — `POST /admin/registration-requests/:id/approve` com body `{ planId, includeNr1 }`.

**O que a aprovação faz (transação lógica):**
1. Cria `User` (senha já hash no cadastro) + `Profile` + role `leader`.
2. Cria `Organization` (`corporate` ou `personal`) com `Membership` do líder.
3. Ativa a organização: `status=active` e `plan` definido pelo plano escolhido.
4. Cria `Subscription` (`ownerType=organization`, `status=active`, `provider=manual`) ligando org ao plano.
5. Marca os 9 itens de onboarding como concluídos (empresa já entra pronta no dashboard; não cai no wizard do líder).
6. Se `includeNr1` ou o plano tiver qualquer feature `nr1.*`, cria `NR1Activation` ativa (`source=plan`).

## 3. Empresa usa os acessos, estrutura, metas e NR-1

**Onde:**
- `src/routes/_authenticated/company.tsx` — layout `/company`: aceita qualquer membro de org corporativa, força o workspace corporativo ativo e menu com Dashboard, NR-1, Liderança, Colaboradores, Líderes, Admin corporativo, Plano e cobrança.
- `src/routes/_authenticated/company.index.tsx` — dashboard corporativo: KPIs (colaboradores, líderes, licenças, filiais, áreas, equipes, IA) e bloco **NR-1** com link para `/company/nr1` quando ativo.
- `src/routes/_authenticated/company.nr1.tsx` — tela `/company/nr1` reutilizando `NR1Page`.
- `src/routes/_authenticated/company.admin.tsx` — admin corporativo (dados da empresa, razão social/nome fantasia, estrutura e membros).
- `src/routes/_authenticated/app.goals.corporate.tsx` / `app.goals.alignment.tsx` — metas da corporação e alinhamento.
- `src/routes/_authenticated/company.billing.tsx` — plano e cobrança da empresa.
- `src/routes/auth.tsx` — login de empresa redireciona para `/company`, nunca para `/app`.
- `src/components/onboarding/LeaderOnboarding.tsx` — wizard só abre em workspace `personal`.

## 4. Guards de limite ao criar acessos

**Onde:**
- `api/src/routes/company.routes.ts` — `POST /companies/:id/members` antes de criar/reativar membership:
  - Busca a `Subscription` ativa da org e lê `plan.limits`.
  - Conta memberships ativas por papel na org.
  - Aplica `max_hr_admins` → `hr_admin`, `max_leaders` → `leader`, `max_collaborators` → `collaborator`.
  - `max_supervisors` é chave do plano (supervisores = líderes com cargo de supervisão; o campo está disponível para o admin configurar e é exibido no cadastro de plano).
  - Bloqueia com HTTP `402` quando o limite é atingido ou a org está suspensa/cancelada.

**Chaves de limite (resumo):**

| Papel / recurso | Chave no `Plan.limits` |
|---|---|
| Líderes | `max_leaders` |
| Colaboradores (app do colaborador) | `max_collaborators` |
| RH Admin | `max_hr_admins` |
| Supervisores | `max_supervisors` |
| Empresas (franquia) | `max_companies` |
| Tokens IA | `max_ai_tokens` |
| Armazenamento | `max_storage_mb` |

## Fluxo completo (resumo)

1. Cliente solicita acesso na landing (`/` → **Cadastrar** → formulário com tipo empresa/solo).
2. Admin vê em `/admin` (destaque + menu "Solicitações de cadastro") e aprova escolhendo o plano e o add-on NR-1.
3. Ambiente é criado ativo com usuário/senha já cadastrados no formulário.
4. Empresa entra em `/company` (dashboard) e o líder solo entra em `/app` (wizard pessoal se ainda não concluído).
5. Empresa cria acessos dentro dos limites do plano, monta estrutura/metas e acessa NR-1 se ativo.
