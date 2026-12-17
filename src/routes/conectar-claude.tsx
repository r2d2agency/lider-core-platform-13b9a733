import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Logo } from "@/components/brand/Logo";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { rememberAfterLogin } from "@/lib/after-login";

export const Route = createFileRoute("/conectar-claude")({
  ssr: false,
  component: ConnectClaudePage,
  head: () => ({ meta: [{ title: "Conectar ao Claude · Líder C.O.R.E." }, { name: "robots", content: "noindex" }] }),
});

type Consent = {
  clientName: string;
  returnsTo: string;
  scope: "leader" | "company";
  options: Array<{ id: string; name: string }>;
};

const SEES = {
  leader: ["Sua equipe direta e suas delegações", "Seus 1:1, feedbacks que você escreveu e PDIs do time", "Suas metas e rituais"],
  company: ["Uso do sistema por líder e por área", "Metas, check-ins e rituais de todos os líderes", "Delegações de todos os líderes"],
};
const HIDES = {
  leader: "Suas notas privadas, humor, testes de perfil e NR-1 não são enviados.",
  company: "O conteúdo de feedbacks, PDIs e 1:1, os testes de perfil e a NR-1 não são enviados.",
};
const WRITES = {
  leader: "Criar e cobrar delegações, agendar 1:1, registrar feedback e fazer check-in de meta, em seu nome.",
  company: "Cobrar e comentar check-ins de meta, em seu nome.",
};

function ConnectClaudePage() {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const [request] = useState(() => Object.fromEntries(new URLSearchParams(window.location.search)));
  const [orgId, setOrgId] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const framed = window.top !== window.self;

  const goToLogin = () => {
    rememberAfterLogin(`/conectar-claude?${new URLSearchParams(request)}`);
    void navigate({ to: "/auth", search: {}, replace: true });
  };
  useEffect(() => {
    if (!loading && !user) goToLogin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user]);

  const q = useQuery({
    queryKey: ["mcp-consent", user?.id, request.state, request.code_challenge],
    queryFn: () => api<Consent>("/oauth/consent", { method: "POST", body: request }),
    enabled: !!user && !framed,
    retry: false,
  });
  const chosen = orgId || q.data?.options[0]?.id;

  const decide = useMutation({
    mutationFn: (approve: boolean) =>
      api<{ redirectTo: string }>("/oauth/decision", {
        method: "POST",
        body: { request, approve, ...(approve ? { orgId: chosen, canWrite } : {}) },
      }),
    onSuccess: (r) => window.location.assign(r.redirectTo),
  });

  if (framed) return null;
  const c = q.data;
  const done = decide.isSuccess;

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <Logo className="h-8 w-auto" />

        {loading || !user || q.isLoading ? (
          <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
          </p>
        ) : q.isError || !c ? (
          <p className="mt-8 text-sm text-destructive" role="alert">
            {(q.error as Error)?.message ?? "Não foi possível abrir o pedido."}
          </p>
        ) : done ? (
          <p className="mt-8 text-sm text-muted-foreground">Voltando para o Claude. Você já pode fechar esta página.</p>
        ) : c.options.length === 0 ? (
          <>
            <h1 className="mt-6 text-xl font-semibold">Esta conta não tem este acesso</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {c.scope === "company"
                ? "Só dono e RH conectam a visão da empresa. Se você é líder, use o endereço que aparece em Conexões, no app."
                : "Só quem lidera conecta esta visão."}
            </p>
            <AccountLine email={user.email} onSwitch={signOut} />
          </>
        ) : (
          <>
            <h1 className="mt-6 text-xl font-semibold">Conectar {c.clientName} ao Líder C.O.R.E.?</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {c.scope === "company" ? "Visão da empresa." : "Visão do líder."} O acesso volta para {c.returnsTo}. Se não foi você quem pediu,
              recuse.
            </p>

            {c.options.length > 1 ? (
              <div className="mt-5 space-y-1.5">
                <Label htmlFor="cc-org">Empresa</Label>
                <select
                  id="cc-org"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={chosen}
                  onChange={(e) => setOrgId(e.target.value)}
                >
                  {c.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="mt-5 text-sm">
                Empresa: <span className="font-medium">{c.options[0].name}</span>
              </p>
            )}

            <div className="mt-5">
              <p className="text-sm font-medium">O Claude poderá ver</p>
              <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
                {SEES[c.scope].map((t) => (
                  <li key={t} className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {t}
                  </li>
                ))}
                <li className="flex gap-2">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" /> {HIDES[c.scope]}
                </li>
              </ul>
            </div>

            <div className="mt-5 flex items-start justify-between gap-4 rounded-xl border p-3">
              <div>
                <Label htmlFor="cc-write">Permitir alterações</Label>
                <p className="mt-1 text-xs text-muted-foreground">{WRITES[c.scope]}</p>
              </div>
              <Switch id="cc-write" checked={canWrite} onCheckedChange={setCanWrite} />
            </div>

            {decide.isError && (
              <p className="mt-4 text-sm text-destructive" role="alert">
                {(decide.error as Error).message}
              </p>
            )}
            <div className="mt-6 flex gap-2">
              <Button variant="outline" className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate(false)}>
                Recusar
              </Button>
              <Button className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate(true)}>
                {decide.isPending ? "Conectando…" : "Conectar"}
              </Button>
            </div>
            <AccountLine email={user.email} onSwitch={signOut} />
          </>
        )}
      </div>
    </main>
  );
}

function AccountLine({ email, onSwitch }: { email: string; onSwitch: () => void }) {
  return (
    <p className="mt-5 text-xs text-muted-foreground">
      Conta: {email}.{" "}
      <button type="button" className="underline underline-offset-2" onClick={onSwitch}>
        Trocar de conta
      </button>
    </p>
  );
}
