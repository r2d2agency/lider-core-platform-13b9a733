# Regras de Negócio — Reteste dos Testes do Líder

## Objetivo

Definir **quando o líder deve refazer os testes** para garantir que objetivos e metas estejam baseados em uma auto-percepção atualizada.

## Regras implementadas hoje

| Instrumento | Frequência definida | Onde está |
|---|---|---|
| Quociente Positivo | diário | `api/src/lib/bootstrap-assessments.ts:55` |
| Dominância Cerebral (Herrmann) | semestral | `api/src/lib/bootstrap-assessments.ts:119` |
| DISC — Perfil Comportamental | semestral | `api/src/lib/bootstrap-assessments.ts:185` |
| Radar Hard · Soft · Heart | trimestral | `api/src/lib/bootstrap-assessments.ts:251` |
| Radar de Autogestão e Performance Mental | semestral | `api/src/lib/bootstrap-assessments.ts:344` |

`Assessment.frequency` (`prisma/schema.prisma:2515`) é um **texto livre**; o admin pode cadastrar `one_off`, `monthly`, `quarterly` etc. em `admin.neo.assessments.index.tsx`.

Regra de alerta: `LeaderProfile.assessmentAt` com mais de **90 dias** gera sinal `self_awareness_stale` em `/me/cross-signals` e aviso "A metodologia pede revisão trimestral do assessment" (`api/src/routes/consciencia.routes.ts:164`, `:532`). `markAssessedNow: true` atualiza a data.

Regra de ciclo: o reteste do Radar HSH é oferecido no fechamento de ciclo (`app.cycle-closure.tsx:662`) e o `CycleClosure.radarSnapshot` registra a medição por ciclo.

## Lacunas identificadas

1. Frequência de cada assessment é metadado informativo. **Não há cálculo de "próxima data de reteste" por instrumento** nem disparo automático por frequência (diário/semestral/trimestral).
2. O alerta de 90 dias usa apenas `assessmentAt`, um campo único do perfil. Se o líder refez só um teste, a data de todos os outros é considerada atualizada.
3. Prazos de PDI/ciclo e reteste não são coordenados: `reviewAt` e `goal.dueAt` são definidos manualmente, sem exigir reteste recente antes de gerar/fechar metas.
4. Não há histórico por instrumento em `LeaderProfile` (só snapshots agregados em `LeadershipScoreSnapshot` e `CycleClosure`). Não é possível auditar "qual teste foi refeito e quando".
5. Não existe regra de dependência entre reteste e Metas da Corporação / Análise de Metas.

## Proposta de validação (tempo necessário)

Para **garantir objetivo e metas**, a regra mais segura e simples de implantar:

- **Antes de gerar/atualizar PDI ou metas do ciclo**, exigir que os instrumentos obrigatórios tenham reteste com idade ≤ **90 dias** (equivalente ao alerta já existente).
- Quem estiver com reteste vencido vê aviso com prazo: "Refaça os testes até {data} para validar suas metas".
- Exceção: Quociente Positivo é diário — usar janela de **24 h** para o estado emocional, mas **não bloquear** metas por ele (é termômetro, não perfil).
- Herrmann, DISC e Autogestão são semestrais: manter **180 dias** como recomendação e **90 dias** apenas para o Radar HSH (que já tem alerta e ligação com fechamento de ciclo).
- Registrar `lastTakenAt` por instrumento (DISC, Herrmann, HSH, Autogestão, Positividade) para取代 `assessmentAt` único.

### Estimativa de tempo para implantar

| Etapa | Tempo |
|---|---|
| Modelo: campos de reteste por instrumento + migração | 1–2 h |
| Backend: calcular vencimento e expor em `/me/...` | 2–3 h |
| Backend: guarda no PDI/metas + bloqueio/aviso | 2–3 h |
| Frontend: aviso, prazo e link para reteste | 2–3 h |
| Testes manuais (fluxo completo) | 1–2 h |
| **Total** | **8–13 h** |

## Decisão pendente

Confirmar se o ajuste que você pediu antes era:

- (A) exigir reteste **antes** de gerar/fechar metas, ou
- (B) apenas **avisar** que o perfil está desatualizado, sem bloquear.

A sugestão é **(A) com aviso e prazo**, mantendo bloqueio só para o Radar HSH (que já é vinculado ao ciclo) e aviso para os demais.
