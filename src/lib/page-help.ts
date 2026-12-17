/**
 * Dicas de uso de cada tela (botão "i" do topo).
 *
 * Chave = caminho da tela. Telas filhas sem dica própria herdam a da tela mãe
 * (ex.: /app/team/123 usa /app/team/*), mas nunca a da raiz do ambiente.
 */
export type PageHelpEntry = {
  title: string;
  what: string;
  steps: string[];
  tips?: string[];
};

const HELP: Record<string, PageHelpEntry> = {
  // =====================================================================
  // APP DO LÍDER
  // =====================================================================
  "/app": {
    title: "Hoje",
    what: "Sua tela inicial. Mostra o que precisa da sua atenção hoje: rituais do dia, 1:1s, delegações vencendo e sinais da equipe.",
    steps: [
      "Comece o dia por aqui antes de abrir qualquer outra área.",
      "Resolva primeiro os itens em destaque — são os que estão atrasados ou vencem hoje.",
      "Marque rituais e tarefas como feitos direto nos cartões.",
      "Use o botão “Nova ação” no topo para registrar algo rápido (nota, feedback, delegação).",
    ],
    tips: ["Quanto mais você registra no app, mais precisos ficam os alertas e as sugestões da IA."],
  },
  "/app/consciencia": {
    title: "Meu perfil de liderança",
    what: "Quem você é como líder: propósito, forças, riscos, estilo e padrões que podem te sabotar. É a base de todas as recomendações do app.",
    steps: [
      "Faça a autoavaliação inicial (leva uns 15 minutos).",
      "Escreva o propósito da sua liderança em uma frase.",
      "Faça o DISC para entender seu estilo de comportamento.",
      "Revise a cada 3 meses ou depois de um feedback importante.",
    ],
    tips: ["Seja honesto nas respostas: o conteúdo é seu e a empresa não vê suas respostas."],
  },
  "/app/consciencia/assessment": {
    title: "Autoavaliação",
    what: "Questionário que mede sua autopercepção, autorregulação e escolhas como líder. É o ponto de partida para medir sua evolução.",
    steps: [
      "Em cada bloco, escolha a frase que MAIS representa você hoje — não a ideal.",
      "Responda de uma vez, num momento tranquilo.",
      "No fim, veja o resultado no Meu perfil.",
    ],
    tips: ["Depois disso o app mede sua evolução pelo uso real — não precisa responder toda semana."],
  },
  "/app/consciencia/relatorio": {
    title: "Meu relatório de Consciência",
    what: "Todos os seus testes do módulo C num só lugar, explicados: o que cada resultado significa para a sua liderança e o que fazer com ele.",
    steps: [
      "Leia primeiro “Quem você é como líder” — é o resumo de todos os testes.",
      "Escolha um dos focos dos próximos 30 dias e coloque em prática.",
      "Desça até cada teste para ver forças, pontos de atenção e práticas.",
      "Use “Imprimir ou salvar em PDF” para levar a uma conversa com seu gestor ou mentor.",
    ],
    tips: ["Só você vê este relatório. Refaça o radar a cada 3 meses para acompanhar a evolução."],
  },
  "/app/consciencia/disc": {
    title: "Perfil comportamental (DISC)",
    what: "Mostra seu estilo de comportamento: como você decide, se comunica e reage sob pressão.",
    steps: ["Responda o questionário escolhendo o que mais combina com você.", "Leia os pontos fortes e os de atenção do seu perfil.", "Use isso para ajustar a forma de falar com cada liderado."],
  },
  "/app/consciencia/agenda": {
    title: "Agenda do líder",
    what: "Seu calendário de liderança: 1:1s, rituais, reuniões e prazos num só lugar.",
    steps: ["Veja os compromissos da semana.", "Clique num dia para ver ou criar eventos.", "Mantenha os rituais recorrentes aqui para não esquecer."],
    tips: ["Você pode sincronizar com o Google Calendar ou Outlook na tela Coach preditivo."],
  },
  "/app/consciencia/liderados": {
    title: "Mapa comportamental do time",
    what: "O estilo de cada liderado lado a lado, para você saber como falar, dar feedback e delegar para cada um.",
    steps: ["Peça para cada liderado responder o perfil (pela tela de pulsos).", "Compare os estilos do time.", "Use as dicas de cada perfil antes de um 1:1 ou feedback."],
  },
  "/app/consciencia/pdi": {
    title: "Meu PDI pessoal",
    what: "Seu plano de desenvolvimento como líder: o que você vai desenvolver neste ciclo e como.",
    steps: ["Escolha 1 ou 2 pontos para desenvolver.", "Defina ações práticas com prazo.", "Atualize o andamento a cada mês."],
  },
  "/app/consciencia/coach": {
    title: "O que fazer agora",
    what: "Diagnóstico direto da sua liderança e as próximas ações recomendadas, geradas pela metodologia C.O.R.E.",
    steps: ["Leia o diagnóstico.", "Escolha uma ação e coloque em prática esta semana.", "Volte aqui depois para ver o que mudou."],
  },
  "/app/consciencia/activity": {
    title: "O que você faz de verdade",
    what: "Registro do que você faz no dia a dia. Alimenta o PDI automático e ajuda a ver onde vai o seu tempo.",
    steps: ["Descreva suas atividades reais (ou anexe sua descrição de cargo).", "Seja específico: quantas pessoas lidera, que decisões toma.", "Revise quando seu papel mudar."],
  },
  "/app/team": {
    title: "Minha equipe",
    what: "Seus liderados diretos: momento de cada um, últimas conversas, PDIs e sinais de atenção.",
    steps: ["Clique numa pessoa para abrir o painel dela.", "Veja quem está há mais tempo sem 1:1 ou feedback.", "Registre observações rápidas — elas viram pauta do próximo 1:1."],
  },
  "/app/team/*": {
    title: "Painel do liderado",
    what: "Tudo sobre uma pessoa da sua equipe: último 1:1, último feedback, andamento do PDI, delegações, parte nas metas do time e o que conversar agora.",
    steps: [
      "Antes do 1:1, olhe “O que conversar agora”: são as pendências reais (atrasos, PDI parado, tempo sem feedback ou sem 1:1).",
      "Na aba Metas e PDI veja o que a pessoa entrega (metas do time) e o que desenvolve (PDI). O PDI é criado e ativado ali mesmo, com ação, prazo e evidência em cada meta.",
      "Use as ações rápidas: feedback, 1:1 e delegação já abrem com a pessoa escolhida.",
    ],
    tips: [
      "Ao registrar um feedback, escolha a pessoa em “Para quem” para ele aparecer aqui.",
      "O conteúdo de feedbacks e PDIs fica com quem conduz. Dono e RH veem só status e andamento.",
    ],
  },
  "/app/one-on-ones": {
    title: "1:1s",
    what: "Conversas individuais com cada liderado, com roteiro, histórico e combinados.",
    steps: [
      "Agende uma recorrência (quinzenal ou mensal) para cada pessoa.",
      "Use o roteiro sugerido para não falar só de tarefa.",
      "No fim, registre os combinados — eles viram itens de acompanhamento.",
      "Marque como realizado para contar no seu ritmo de liderança.",
    ],
    tips: ["A empresa vê só quantos 1:1s foram feitos, nunca o que foi conversado."],
  },
  "/app/feedbacks": {
    title: "Feedbacks",
    what: "Dar e receber feedbacks estruturados: situação, comportamento e impacto.",
    steps: ["Clique em novo feedback e escolha a pessoa.", "Descreva a situação, o comportamento e o impacto.", "Dê o feedback logo depois do fato, não guarde para o 1:1."],
    tips: ["Feedback positivo também conta — reconheça o que deve continuar."],
  },
  "/app/pdis": {
    title: "PDIs da equipe",
    what: "Planos de desenvolvimento dos seus liderados: objetivo, ações e prazo de cada um.",
    steps: ["Crie um PDI por pessoa: 1 objetivo + até 3 ações + prazo.", "Revise o andamento no 1:1 mensal.", "Use os filtros para ver PDIs atrasados."],
  },
  "/app/360": {
    title: "360 leve",
    what: "Feedback rápido de várias pessoas sobre você ou sobre um liderado.",
    steps: ["Escolha quem será avaliado.", "Convide de 3 a 6 pessoas para responder.", "Leia o resultado consolidado e transforme em ações do PDI."],
  },
  "/app/ninebox": {
    title: "Nine Box do time",
    what: "Matriz de competências e aderência ao cargo × potencial de cada liderado, com orientação do que fazer, plano de desenvolvimento e histórico.",
    steps: [
      "Clique numa pessoa (ou em “Avaliar agora”) e dê nota de 1 a 5 em cada critério — ou marque que não há evidências.",
      "O sistema calcula as médias e posiciona a pessoa no quadrante sozinho.",
      "Toque no quadrante para ver o que significa e o que o líder deve fazer.",
      "Inclua as sugestões no plano, com prazo e responsável, e acompanhe até concluir.",
      "Reavalie a cada ciclo: o histórico mostra se a pessoa avançou, estagnou ou recuou.",
    ],
    tips: ["A Nine Box apoia a decisão — não é promoção, sucessão ou desligamento automático."],
  },
  "/app/evolution": {
    title: "Evolução",
    what: "Seu índice de liderança e o da equipe ao longo do tempo: rituais, delegações, indicadores e desenvolvimento.",
    steps: ["Veja como você está em cada dimensão.", "Clique nas barras para entender o que puxou o índice.", "Escolha a dimensão mais fraca para trabalhar no próximo mês."],
  },
  "/app/growth": {
    title: "Minha evolução",
    what: "O histórico das suas avaliações e da sua liderança: cada vez que você refaz, o resultado fica guardado para comparar.",
    steps: [
      "Veja em Prazos das avaliações o que a empresa pede para refazer e até quando.",
      "Compare o Radar Hard · Soft · Heart, o perfil e os sabotadores de uma vez para outra.",
      "Monte o plano de carreira com objetivos e prazos, ligados ao seu PDI.",
    ],
    tips: ["A empresa vê só datas e números. Perfil, sabotadores e respostas são só seus."],
  },
  "/app/indicators": {
    title: "Indicadores",
    what: "Os números que você acompanha (vendas, prazos, qualidade, pessoas), com meta e histórico mês a mês.",
    steps: [
      "Crie o indicador com nome, unidade, meta e se é melhor subir ou descer.",
      "Lance o valor de cada mês no ritual de revisão.",
      "Quando ficar fora da meta, registre o plano de ação (PDCA).",
    ],
    tips: ["Dá para sincronizar automaticamente com uma planilha CSV ou Google Sheets."],
  },
  "/app/results": {
    title: "Gestão à vista",
    what: "Painel de resultados: faróis por área e ranking das metas do ciclo ativo.",
    steps: ["Veja primeiro “O que exige atuação agora”.", "Abra uma meta vermelha ou amarela para ver o plano de ação.", "Atualize os números para o painel refletir a realidade."],
  },
  "/app/goals/corporate": {
    title: "Metas da empresa",
    what: "As metas oficiais que o dono ou o RH definiu para o ciclo. É o que a empresa espera que as equipes entreguem.",
    steps: ["Leia o contexto, as prioridades e as metas do ciclo.", "Depois vá em Minha análise para mostrar como sua equipe vai contribuir.", "Volte aqui quando a empresa revisar as metas."],
  },
  "/app/goals/analysis": {
    title: "Minha análise de metas",
    what: "Onde você mostra como sua equipe vai contribuir para cada meta da empresa e o que falta para chegar lá.",
    steps: [
      "Para cada meta da empresa, escreva a contribuição da sua equipe.",
      "Ligue as metas do seu time que ajudam nessa meta.",
      "Aponte as lacunas (o que falta: gente, verba, ferramenta).",
      "Envie para aprovação. Se voltar, ajuste e reenvie.",
    ],
  },
  "/app/goals/results": {
    title: "Check-in de metas",
    what: "As metas que a empresa passou para você. Aqui você aceita (ou questiona) o alvo e atualiza o andamento para a empresa acompanhar pelo farol.",
    steps: [
      "Leia a meta e clique em “Aceitar meta”. Se o número não for realista, use “Questionar o alvo” e explique por quê.",
      "Clique em “Desdobrar com minha equipe”: vira uma meta do time com o mesmo alvo, para dividir entre os liderados e montar o plano de ação.",
      "Na cadência combinada, clique em “Fazer check-in”: informe o valor atual (ou use o “Valor da equipe”, a soma dos liderados), sua confiança e o que está travando.",
      "Marque “Preciso de ajuda” quando quiser que o dono ou o RH entre no assunto.",
      "Use “Ajuda da IA” para montar um plano de ação e um rascunho do próximo check-in.",
    ],
    tips: [
      "A barra mostra seu progresso; a linha vertical, quanto do prazo já passou. Fique à frente da linha.",
      "“Nova meta minha” cria uma meta pontual só sua: a empresa não vê o detalhe.",
      "A empresa vê seu check-in e quantas partes e ações você tem com a equipe, nunca o detalhe.",
    ],
  },
  "/app/goals/alignment": {
    title: "Alinhamento de metas",
    what: "Mostra cada meta da empresa e quais metas das equipes estão ajudando nela.",
    steps: ["Veja se alguma meta da empresa está sem nenhuma meta de equipe ligada.", "Crie ou ligue metas do time para cobrir as lacunas."],
  },
  "/app/organization": {
    title: "Organização",
    what: "Como o trabalho acontece na sua área: estrutura, papéis, rituais, delegações, decisões, acordos e documentos.",
    steps: ["Comece pelo Mapa para ver a estrutura.", "Configure os rituais recorrentes do time.", "Registre delegações claras: quem faz o quê até quando."],
    tips: ["Uma área saudável tem pelo menos um ritual semanal ativo."],
  },
  "/app/organization/map": {
    title: "Mapa da empresa",
    what: "Organograma vivo com filiais, áreas, equipes, cargos e líderes.",
    steps: ["Navegue clicando nos blocos.", "Se a estrutura estiver vazia, importe uma planilha CSV com o modelo da tela.", "Mantenha atualizado quando alguém entrar ou sair."],
  },
  "/app/organization/areas": {
    title: "Áreas",
    what: "Os grandes núcleos da empresa, acima das equipes (ex.: Comercial, Operações, RH).",
    steps: ["Crie a área com um nome claro.", "Descreva o que precisa acontecer ali sempre, independente de quem estiver.", "Depois distribua equipes e responsabilidades dentro dela."],
  },
  "/app/organization/roles": {
    title: "Papéis e cargos",
    what: "O que cada cargo faz: responsabilidades, entregas esperadas e competências.",
    steps: ["Crie o papel e liste as responsabilidades (uma por linha).", "Descreva as entregas esperadas.", "Liste as competências — elas aparecem no desenvolvimento das pessoas."],
  },
  "/app/organization/rituals": {
    title: "Rituais",
    what: "As reuniões recorrentes que dão ritmo ao time: daily, semanal, 1:1, retrospectiva, revisão de indicadores.",
    steps: ["Escolha um modelo pronto ou crie o seu.", "Defina frequência, dia e participantes.", "Marque como feito a cada ocorrência para medir a cadência."],
  },
  "/app/organization/agenda": {
    title: "Agenda da organização",
    what: "Calendário com os rituais, eventos e prazos da área.",
    steps: ["Veja a semana ou o mês.", "Clique num dia para ver os eventos.", "Crie eventos que envolvem o time todo."],
  },
  "/app/organization/delegations": {
    title: "Delegações",
    what: "O que você passou para alguém fazer, com responsável, prazo e acompanhamento.",
    steps: ["Crie a delegação e escolha o responsável.", "Defina o que é “pronto” e o prazo.", "Acompanhe e marque como concluída quando entregar."],
    tips: ["Delegar com prazo e critério claro evita retrabalho e cobrança no escuro."],
  },
  "/app/organization/decisions": {
    title: "Decisões",
    what: "Registro das decisões importantes: o que foi decidido, por quê e por quem.",
    steps: ["Registre a decisão logo depois da reunião.", "Anote o motivo e quem participou.", "Consulte aqui antes de rediscutir um assunto."],
  },
  "/app/organization/agreements": {
    title: "Acordos do time",
    what: "Combinados de comportamento e de entrega que o time não abre mão para cumprir os objetivos do ciclo.",
    steps: ["Construa os acordos junto com o time.", "Registre cada acordo com contexto e responsáveis.", "Anexe documentos (PDF ou imagem) se precisar."],
  },
  "/app/organization/documents": {
    title: "Base documental",
    what: "POPs, procedimentos e políticas da empresa e da sua área num só lugar. A IA Coach consulta esse conteúdo para responder.",
    steps: [
      "Em Central da empresa, consulte o que a empresa publicou.",
      "Na sua área, clique em Enviar arquivo ou arraste os arquivos para a lista.",
      "Crie pastas para organizar e use a busca para achar pelo título ou pelo conteúdo.",
    ],
    tips: ["Cada líder tem um limite de espaço. Para vídeos muito grandes, prefira um link."],
  },
  "/app/organization/cycles": {
    title: "Metas do time",
    what: "As metas da sua equipe para o ciclo, com indicador, alvo e plano de ação.",
    steps: [
      "Crie o ciclo (ex.: trimestre) e escreva o que precisa ser entregue.",
      "Cadastre 2 ou 3 metas que realmente movem o resultado.",
      "Ligue cada meta a um indicador e defina o alvo.",
      "Em “Desdobramento”, divida a meta entre os liderados: cada parte vira uma delegação para a pessoa.",
      "Em “Plano de ação”, toda ação com responsável vira delegação: aparece em Delegações e no Hoje, e concluir lá conclui aqui.",
      "Atualize o valor atual com frequência para o farol ficar certo.",
    ],
    tips: [
      "Escreva metas específicas: “12 contratos fechados”, não “vender mais”.",
      "A parte de cada liderado aparece no painel dele e na pauta do 1:1.",
      "Marque “Meta pontual minha” para metas que só você deve ver.",
    ],
  },
  "/app/cycle-closure": {
    title: "Fechamento de ciclo",
    what: "Fecha o ciclo: resultado × meta, causas, decisões e as metas dos próximos 90 dias.",
    steps: ["Compare o resultado com a meta.", "Liste as causas do que deu certo e errado.", "Defina o OKR dos próximos 90 dias e atualize o PDI."],
  },
  "/app/journey": {
    title: "Jornada",
    what: "Sua trilha de desenvolvimento como líder, passo a passo.",
    steps: ["Siga as etapas na ordem.", "Conclua as atividades de cada etapa.", "Acompanhe o avanço em Progresso C.O.R.E."],
  },
  "/app/journey-progress": {
    title: "Progresso C.O.R.E.",
    what: "Onde você está em cada etapa (Consciência, Organização, Resultado e Evolução) e o que fazer a seguir.",
    steps: ["Veja o status de cada letra.", "Siga os próximos passos recomendados.", "Volte aqui para fechar o ciclo."],
  },
  "/app/coach": {
    title: "Coach preditivo",
    what: "Antecipa riscos (pessoas sem 1:1, delegações atrasando, metas em risco) e prepara lembretes prontos.",
    steps: ["Veja os riscos previstos para as próximas semanas.", "Use os lembretes prontos para mandar no WhatsApp.", "Conecte sua agenda pelo link de calendário."],
  },
  "/app/ai": {
    title: "Assistente IA",
    what: "Seu coach com IA. Responde usando os dados que você já registrou no app.",
    steps: [
      "Escreva sua pergunta (ex.: “monte a pauta do 1:1 com a Ana”).",
      "Peça análises da sua rotina, ajuda em conversas difíceis ou decisões.",
      "Gere o insight da semana no painel lateral.",
    ],
    tips: ["Se a IA disser que não há dados, é porque falta registrar aquele fato no app."],
  },
  "/app/notes": {
    title: "Notas e reuniões",
    what: "Anotações rápidas e registros de reunião, ligados às pessoas e aos assuntos.",
    steps: ["Crie uma nota rápida ou um registro de reunião.", "Marque as pessoas envolvidas.", "Transforme combinados em tarefas ou delegações."],
  },
  "/app/pulses": {
    title: "Pulsos",
    what: "Perguntas rápidas e automáticas para o time: humor da semana, feedback para você, perfil de novos liderados.",
    steps: ["Escolha um pulso pronto.", "Defina para quem e quando enviar.", "Leia as respostas antes da reunião do time."],
  },
  "/app/nr1": {
    title: "NR-1 e riscos psicossociais",
    what: "Diagnóstico, riscos e plano de ação da NR-1 para a sua equipe.",
    steps: ["Aplique a pesquisa de diagnóstico.", "Registre os riscos identificados.", "Crie ações com responsável e prazo e acompanhe até concluir."],
  },
  "/app/comite-nr1": {
    title: "Comitê NR-1",
    what: "Área do comitê: denúncias, diagnóstico, riscos, canal e relatório da NR-1.",
    steps: ["Veja o painel e as denúncias em aberto.", "Abra um caso para conversar com o denunciante pelo protocolo.", "Registre a conclusão dentro do prazo."],
    tips: ["Quem é citado numa denúncia fica impedido de ver aquele caso automaticamente."],
  },
  "/app/profile": {
    title: "Perfil",
    what: "Seus dados pessoais e de contato.",
    steps: ["Atualize nome, foto e telefone.", "Salve as alterações."],
  },
  "/app/notifications": {
    title: "Notificações",
    what: "Avisos do app: prazos, pedidos de aprovação, lembretes e novidades.",
    steps: ["Clique num aviso para ir direto ao assunto.", "Marque como lido o que já resolveu."],
  },
  "/app/connections": {
    title: "Conexões",
    what: "Liga o app ao Claude e suas delegações à ferramenta de tarefas do time, como Trello, Monday ou Gleego.",
    steps: ["Claude: copie o endereço, adicione como conector no Claude e entre com a sua conta.", "Tarefas: escolha a ferramenta, o quadro e o que cada andamento significa lá.", "Ligue: as próximas delegações vão sozinhas."],
    tips: ["O Claude vê só a sua equipe. Você pode encerrar o acesso quando quiser.", "Vão só as delegações que você fez.", "Se a sua ferramenta não está na lista, use Webhook e API com Zapier, Make ou n8n."],
  },
  "/app/settings": {
    title: "Configurações",
    what: "Perfil, aparência (tema claro/escuro, tamanho da letra), senha e atualizações.",
    steps: ["Escolha o tema e o tamanho da letra.", "Troque sua senha quando precisar."],
  },
  "/app/trajectory": {
    title: "Minha trajetória",
    what: "O que você construiu em empresas anteriores. Seu histórico continua seu.",
    steps: ["Veja o resumo de cada ambiente em que liderou.", "Use como base para o seu desenvolvimento."],
  },
  "/app/help": {
    title: "Central de ajuda",
    what: "Explicação de todas as áreas do app e como instalar no celular.",
    steps: ["Busque um assunto na caixa de busca.", "Clique num item para ver o passo a passo."],
  },

  // =====================================================================
  // PORTAL DA EMPRESA
  // =====================================================================
  "/company": {
    title: "Painel da empresa",
    what: "Visão geral da empresa: quem está usando o app, ritmo dos líderes, pessoas, metas do ciclo e NR-1.",
    steps: [
      "Se aparecer “Implantação”, conclua as etapas: cultura, estrutura, líderes e metas.",
      "Olhe os anéis do topo: adoção, líderes ativos, 1:1s e progresso das metas.",
      "Veja os líderes que precisam de atenção e fale com eles.",
      "Clique nos atalhos de cada bloco para ir ao detalhe.",
    ],
    tips: ["A empresa vê só números de 1:1, feedback e PDI — o conteúdo das conversas é privado do líder."],
  },
  "/company/culture": {
    title: "Cultura",
    what: "Missão, visão, propósito e valores da empresa. Os líderes levam isso para as equipes no app.",
    steps: ["Escreva a missão e a visão em frases curtas.", "Cadastre os valores com uma descrição do comportamento esperado.", "Salve — os líderes passam a ver no app."],
  },
  "/company/admin": {
    title: "Estrutura",
    what: "Filiais, áreas, equipes e cargos da empresa.",
    steps: ["Cadastre as filiais (se houver).", "Crie as áreas e, dentro delas, as equipes.", "Defina os cargos.", "Depois libere o acesso dos líderes em Líderes e acessos."],
    tips: ["Tem muita gente? Use Importar planilha para subir tudo de uma vez."],
  },
  "/company/org-chart": {
    title: "Organograma",
    what: "Desenho da hierarquia: filiais, áreas, equipes e pessoas.",
    steps: ["Navegue pelos níveis clicando nos blocos.", "Confira se cada equipe tem um líder.", "Corrija a estrutura em Estrutura quando algo estiver errado."],
  },
  "/company/import": {
    title: "Importar planilha",
    what: "Cadastra filiais, áreas, equipes e pessoas de uma vez, a partir de uma planilha.",
    steps: ["Baixe o modelo da planilha.", "Preencha uma linha por pessoa.", "Envie o arquivo e confira a prévia antes de confirmar.", "Corrija as linhas com erro e envie de novo."],
  },
  "/company/goals": {
    title: "Metas corporativas",
    what: "Onde a empresa define as metas do ciclo. Ao publicar, os líderes recebem no app e mostram como suas equipes vão contribuir.",
    steps: [
      "Crie o ciclo (ex.: 1º trimestre) com início e fim.",
      "Escreva o contexto e as prioridades do período.",
      "Cadastre até 5 metas, com indicador e alvo.",
      "Publique. Depois desdobre para os líderes e acompanhe a entrega na Central de Resultados.",
    ],
    tips: ["Metas claras e com número fazem os líderes entregarem análises melhores."],
  },
  "/company/results": {
    title: "Central de Resultados",
    what: "Onde a empresa passa as metas para cada líder e acompanha, a qualquer momento, quem está entregando — com farol, check-ins e uma IA que aponta riscos e ações.",
    steps: [
      "Na aba Desdobramento, abra cada meta da empresa e clique em “Desdobrar para líderes”: escolha os líderes e o ponto de partida e o alvo de cada um.",
      "O líder recebe no app, aceita ou questiona o número e faz check-ins na cadência escolhida (semanal, quinzenal ou mensal).",
      "No Painel, veja a matriz metas × líderes: verde está no ritmo, amarelo pede atenção, vermelho está atrasado em relação ao prazo.",
      "Clique numa célula para ver o histórico, comentar um check-in ou mandar um lembrete.",
      "Na aba IA de resultados, gere a análise do ciclo ou pergunte o que quiser sobre as metas.",
    ],
    tips: [
      "O farol compara o progresso com o tempo que já passou: 50% do alvo com 50% do prazo está no ritmo.",
      "A IA usa só os números e o que os líderes escrevem nos check-ins — nunca conversas de 1:1 ou feedbacks.",
    ],
  },
  "/company/evolution": {
    title: "Evolução dos líderes",
    what: "Como os líderes estão evoluindo: o Radar Hard · Soft · Heart a cada reavaliação e o score de liderança mês a mês, por empresa, por área e por líder.",
    steps: [
      "Veja a tendência da empresa no gráfico de linhas.",
      "Clique numa área ou num dos contadores (evoluiu, parado, caiu) para filtrar os líderes.",
      "Clique num líder para ver o detalhe: radar ao longo do tempo, score, metas por ciclo e plano de carreira.",
    ],
    tips: ["Evoluiu ou caiu conta a partir de 3 pontos de mudança. Perfil e sabotadores não aparecem para a empresa."],
  },
  "/company/reassessment": {
    title: "Reavaliação dos líderes",
    what: "De quanto em quanto tempo cada líder refaz as avaliações, e quem está em dia ou atrasado.",
    steps: [
      "Em Prazos da empresa, escolha o intervalo de cada avaliação para todos os líderes.",
      "Se um líder precisa de outro ritmo, abra o prazo próprio dele na lista.",
      "Em Ver evolução, acompanhe a tendência do líder no C.O.R.E., nos resultados e no plano de carreira.",
    ],
    tips: ["O líder recebe aviso no app 7 dias antes de vencer. Perfil e sabotadores não aparecem para a empresa."],
  },
  "/company/documents": {
    title: "Base documental",
    what: "A central única da empresa: o que é publicado aqui todos os líderes consultam, e a IA usa como referência.",
    steps: [
      "Crie pastas (ex.: POPs, Políticas, Onboarding) e envie os arquivos ou arraste para a lista.",
      "Use as abas de área para ver e organizar o que cada setor guarda.",
      "Em Espaço e limites, defina quanto cada líder pode ocupar e o tamanho máximo de um arquivo.",
    ],
  },
  "/company/rituals": {
    title: "Ritmos e rituais",
    what: "A cadência que a empresa espera dos líderes: 1:1s, reuniões, feedbacks e revisões.",
    steps: ["Defina a frequência esperada de cada ritual.", "Acompanhe quem está cumprindo.", "Converse com os líderes que estão abaixo do ritmo."],
  },
  "/company/leaders": {
    title: "Líderes e acessos",
    what: "Libera o app para os líderes de cada setor e cuida da troca de líder.",
    steps: [
      "Clique em liberar acesso e informe nome, e-mail e equipe do líder.",
      "O líder recebe o convite e entra no app.",
      "Quando um líder sair, use a sucessão: a equipe e as metas passam para o novo líder.",
    ],
  },
  "/company/access": {
    title: "Uso do app",
    what: "Quem está usando o app, quem está há dias sem entrar e o ritmo de cada líder.",
    steps: ["Filtre por área ou situação.", "Veja quem nunca acessou e reenvie o convite.", "Fale com quem está há mais de 30 dias sem usar."],
  },
  "/company/members": {
    title: "Colaboradores",
    what: "RH, gestores e outras pessoas da empresa que não são líderes de equipe.",
    steps: ["Adicione a pessoa com e-mail e papel.", "Dê acesso de RH a quem vai ajudar a administrar o portal.", "Arquive quem saiu da empresa."],
  },
  "/company/leadership": {
    title: "Indicadores de liderança",
    what: "Visão do time de líderes: ritmo de rituais, adoção e estrutura de cada um.",
    steps: ["Compare os líderes pelo ritmo de 1:1s, feedbacks e PDIs.", "Identifique quem precisa de apoio.", "Use em conversas de desenvolvimento com os líderes."],
  },
  "/company/nr1": {
    title: "Central NR-1",
    what: "Tudo da NR-1: diagnóstico psicossocial, riscos e plano de ação, canal de denúncia, comitê e relatório para fiscalização.",
    steps: [
      "Monte o comitê (aba Comitê) com quem vai cuidar dos casos.",
      "Divulgue o canal de denúncia (aba Canal) — tem cartaz para imprimir.",
      "Aplique o diagnóstico e registre os riscos e ações.",
      "Acompanhe as denúncias dentro dos prazos e gere o relatório.",
    ],
    tips: ["Só o dono da empresa pode desativar a NR-1."],
  },
  "/company/settings": {
    title: "Dados da empresa",
    what: "Cadastro e identidade visual da empresa no portal.",
    steps: ["Confira nome, CNPJ e contato.", "Envie o logo da empresa.", "Salve as alterações."],
  },
  "/company/connections": {
    title: "Conexões",
    what: "Liga a empresa ao Claude e as delegações de todos os líderes à ferramenta de tarefas.",
    steps: ["Claude: copie o endereço, adicione como conector no Claude e entre com a sua conta.", "Tarefas: escolha a ferramenta, o quadro, o andamento e quem é quem.", "Ligue e acompanhe o que foi enviado."],
    tips: ["O conteúdo de feedbacks, PDIs e 1:1 não vai para o Claude da empresa.", "As conexões que os líderes criaram também aparecem aqui, e você pode pausar ou remover."],
  },
  "/company/billing": {
    title: "Plano e cobrança",
    what: "Plano contratado, licenças e faturas da empresa.",
    steps: ["Veja o plano e quantas licenças estão em uso.", "Baixe ou pague as faturas em aberto.", "Fale com o suporte para mudar de plano."],
  },

  // =====================================================================
  // PORTAL DA FRANQUIA
  // =====================================================================
  "/franchise": {
    title: "Painel da franquia",
    what: "Visão geral da sua rede: empresas vinculadas, uso e situação comercial.",
    steps: ["Veja os números da rede.", "Abra Empresas vinculadas para acompanhar cada cliente.", "Fique de olho nas empresas com pouco uso."],
  },
  "/franchise/companies": {
    title: "Empresas vinculadas",
    what: "Cadastro e acompanhamento das empresas da sua rede.",
    steps: ["Cadastre uma nova empresa com os dados do responsável.", "Acompanhe o status de cada uma.", "Ajude as que ainda estão em implantação."],
  },
  "/franchise/members": {
    title: "Membros da franquia",
    what: "Donos, administradores e consultores que operam a franquia.",
    steps: ["Convide a pessoa por e-mail.", "Escolha o papel dela.", "Remova quem não faz mais parte."],
  },
  "/franchise/billing": {
    title: "Cobrança e plano",
    what: "Plano contratado pela franquia e faturas em aberto.",
    steps: ["Confira o plano.", "Baixe ou pague as faturas."],
  },

  // =====================================================================
  // ADMIN DA PLATAFORMA
  // =====================================================================
  "/admin": {
    title: "Painel da plataforma",
    what: "Visão geral do negócio: crescimento, receita, uso real, consumo de IA e saúde de cada empresa.",
    steps: ["Veja os alertas do topo primeiro.", "Use a tabela de saúde para achar empresas em risco.", "Aprove as solicitações de cadastro pendentes."],
  },
  "/admin/organizations": {
    title: "Empresas",
    what: "Todas as empresas clientes da plataforma.",
    steps: ["Crie uma empresa com nome e dados do responsável.", "Altere plano, status e módulos de cada uma.", "Toda alteração fica registrada nos logs."],
  },
  "/admin/franchises": {
    title: "Franquias",
    what: "Franquias e regionais que revendem a plataforma.",
    steps: ["Cadastre a franquia.", "Vincule as empresas a ela.", "O dono da franquia vê só as empresas dele."],
  },
  "/admin/registration-requests": {
    title: "Solicitações de cadastro",
    what: "Pedidos de novas empresas e líderes que se cadastraram pelo site.",
    steps: ["Confira os dados do pedido.", "Aprove para criar o acesso ou recuse com um motivo."],
  },
  "/admin/users": {
    title: "Usuários",
    what: "Todas as pessoas com acesso à plataforma.",
    steps: ["Busque pelo nome ou e-mail.", "Veja os vínculos com empresas.", "Bloqueie ou redefina o acesso quando necessário."],
  },
  "/admin/plans": {
    title: "Planos",
    what: "Planos comerciais, preços e o que cada um inclui.",
    steps: ["Crie ou edite um plano.", "Defina o preço e os módulos incluídos.", "Ative para aparecer na contratação."],
  },
  "/admin/modules": {
    title: "Módulos",
    what: "Liga e desliga áreas do app (Consciência, Organização, Resultado, Evolução, NR-1).",
    steps: ["Escolha o módulo.", "Defina em quais planos ele aparece."],
  },
  "/admin/subscriptions": {
    title: "Assinaturas",
    what: "Assinaturas ativas, em teste, atrasadas e canceladas.",
    steps: ["Filtre pela situação.", "Abra uma assinatura para ver o histórico.", "Resolva as atrasadas com o cliente."],
  },
  "/admin/ai": {
    title: "IA",
    what: "Configuração do provedor de IA, modelos e consumo.",
    steps: ["Escolha o provedor e o modelo.", "Defina limites de uso.", "Acompanhe o consumo e o custo."],
  },
  "/admin/logs": {
    title: "Logs de auditoria",
    what: "Registro de tudo que foi alterado na plataforma, por quem e quando.",
    steps: ["Filtre por pessoa, empresa ou período.", "Abra um registro para ver o que mudou."],
  },
};

const ROOTS = new Set(["/app", "/company", "/franchise", "/admin"]);

export type FoundPageHelp = PageHelpEntry & { key: string };

export function findPageHelp(pathname: string): FoundPageHelp | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (HELP[path]) return { key: path, ...HELP[path] };
  // Telas filhas: procura a mãe mais próxima (com "/*" ou não), sem cair na raiz.
  const parts = path.split("/");
  for (let i = parts.length - 1; i > 1; i--) {
    const base = parts.slice(0, i).join("/");
    if (HELP[`${base}/*`]) return { key: `${base}/*`, ...HELP[`${base}/*`] };
    if (!ROOTS.has(base) && HELP[base]) return { key: base, ...HELP[base] };
  }
  return null;
}
