# Inventário de Funções Exportadas — LiderCore

Lista de todas as funções/constantes/componentes exportados do projeto (src + api/src).

## Backend (api/src) — funções
- `api` — cliente HTTP
- `assertOrgAccess`, `resolveOrgContext`, `isSuperUser` — controle de acesso org
- `requireAuth`, `requireRoles`, `requirePermission`, `requirePlan`, `requireModule` — guards de rota
- `notifyInApp`, `sendNotification`, `sendEmail` — notificações
- `loadAIConfig`, `loadAsaasConfig`, `loadNotificationsConfig` — configuração
- `completeChat`, `buildNeoContext`, `neoContextMessage`, `transcribeAudio`, `extractDocumentText` — IA/Neo
- `computeCrossSignals`, `computeIndicatorSignals`, `computeConcentration`, `computeScoreForUser` — cálculos
- `createSubscription`, `createOneTimeCharge`, `cancelSubscription`, `ensureSeatAvailable`, `ensureAsaasCustomer`, `getAsaasClient`, `getPixQr`, `handleAsaasEvent`, `runDunning`, `getBillingSetting` — billing/Asaas
- `bootstrapCoreAssessments`, `bootstrapFeatureTemplates`, `bootstrapSignupPlans` — bootstrap
- `recordAudit` — auditoria
- `uploadFile`, `metaPing`, `metaSendTemplate`, `metaSendText`, `uazapiPing`, `uazapiSendText` — integrações

## Routers (endpoints)
adminRouter, aiRouter, authRouter, baseRouter, billingRouter, calendarRouter, coachRouter, companyRouter, conscienciaRouter, corporateBriefingsRouter, cyclesRouter, dashboardRouter, dataRouter, evolutionRouter, featureTemplatesRouter, feedbacksRouter, franchiseRouter, goalAlignmentRouter, goalAnalysesRouter, indicatorsRouter, invitesRouter, jornadaRouter, kudosRouter, meRouter, neoRouter, notificationsRouter, nr1Router, oneOnOnesRouter, organizationRouter, orgsRouter, pdisRouter, platformRouter, pulsesRouter, signupPlansRouter, teamRouter, threeSixtyRouter, webhooksRouter (+ públicos).

## Frontend (src) — hooks
useAppUpdate, useAppearance, useAuth, useBillingMe, useCan, useCurrentOrg, useFeature, useFeatures, useIsMobile, usePermissions, usePlan.

## Componentes UI
AdminPageHeader, AdminShell, AiGenerateDialog, AppearanceProvider, AuthProvider, Can, ColorPicker, CompositionBars, CountUp, ExplainButton, FadeIn, Feature, GlobalSearch, HoverLift, ImageUploader, ImportDialog, InstallButton, KpiCard, KudosWall, LeaderOnboarding, LeadershipDrawer, Logo, MetricCard, NeoCrudPage, NeoHelp, NotificationBell, Nr1IndicatorsCard, PageTransition, PdiSnapshotPanel, RankBars, ScoreGauge, SectionHeader, Sparkline, StaggerItem, StaggerList, TeamHealthPill, TenantPageHeader, TenantShell, TodayList, TrendArea, UpdateBanner, VoiceCapture.

## Utilitários / helpers
api, applyUpdate, brokeredPreviewStorage, cn, consumeLastCapturedError, downloadCsv, exportCsv, findFeature, getToken, heuristicTrack, invalidateNeoContext, isAutogestaoAssessment, isDiscAssessment, isHerrmannAssessment, isPositivityAssessment, isRadarHshAssessment, normalizePhone, normalizeSabotagemAnswer, nr1FactorHistory, nr1FactorResult, nr1FactorResults, nr1IndicatorName, nr1IndicatorSnapshot, nr1Message, nr1QuestionTabulation, nr1QuestionsForFactor, parseCsv, pickNr1ComparisonSurveys, renderErrorPage, reportLovableError, resolveIsDark, sabotagemBand, sabotagemPattern, scoreAutogestao, scoreDisc, scoreHerrmann, scorePositivity, scoreRadarHsh, scoreSabotagem, setToken, shallowDiff, signToken, toCsv, verifyToken.

## Constantes / dados
ACTIVATION_BY_QUADRANT, ACTIVATION_MODES, AUTOGESTAO_*, Constants, DEFAULT_LIMIT_FIELDS, DISC_*, FEATURES_BY_CATEGORY, FEATURE_CATALOG, FEATURE_CATEGORIES, FONT_SCALE_LABELS, HERRMANN_*, HSH_AXES, NR1_*, PLAN_FEATURES, POSITIVITY_*, QUESTIONS, RADAR_HSH_*, Route, SABOTAGEM_*, TEMPLATE_DEFAULTS, THEME_LABEL_MAP, THREE_SIXTY_QUESTIONS.

## Funções de scoring/assessment
scoreAutogestao, scoreDisc, scoreHerrmann, scorePositivity, scoreRadarHsh, scoreSabotagem, normalizeSabotagemAnswer, sabotagemPattern, sabotagemBand, autogestaoBand, classifyNr1Percent, nr1FactorResult(s), nr1QuestionTabulation, nr1QuestionsForFactor, nr1IndicatorName, nr1IndicatorSnapshot, nr1FactorHistory, nr1Message, pickNr1ComparisonSurveys.
