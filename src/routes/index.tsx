import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  ArrowRight,
  Brain,
  LayoutDashboard,
  Target,
  TrendingUp,
  ShieldCheck,
  Zap,
  Users,
  Building2,
  User,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    title: "Líder C.O.R.E. | Seu Sistema Operacional de Liderança",
    meta: [
      {
        name: "description",
        content: "O líder não entra no sistema para preencher formulários. Ele entra para liderar. Transforme sua liderança com a metodologia C.O.R.E.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  const [type, setType] = useState<"corporate" | "solo">("corporate");
  const [form, setForm] = useState({ name: "", email: "", phone: "", whatsapp: "", cnpj: "", password: "", planId: "" });
  const [submitting, setSubmitting] = useState(false);
  const [plans, setPlans] = useState<Array<{ id: string; name: string; description: string | null; priceMonthly: number; currency: string; features: string[]; target: string; limits: Record<string, number | null> | null }>>([]);

  useEffect(() => {
    void (async () => {
      try {
        const list = await api<Array<any>>("/api/public/plans", { auth: false }).catch(() => []);
        setPlans(Array.isArray(list) ? list : []);
      } catch { /* ignore */ }
    })();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api("/api/public/registration-requests", { method: "POST", body: { type, ...form, planId: form.planId || undefined } });
      toast.success("Solicitação enviada! Aguarde aprovação do administrador.");
      setForm({ name: "", email: "", phone: "", whatsapp: "", cnpj: "", password: "", planId: "" });
    } catch (err: any) {
      toast.error(err?.message ?? "Erro ao enviar solicitação");
    } finally {
      setSubmitting(false);
    }
  };

  const visiblePlans = plans.filter((p) => type === "corporate" ? p.target !== "individual" : p.target === "individual" || p.target === "organization");
  const selectedPlan = plans.find((p) => p.id === form.planId);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-16 items-center justify-between px-4 md:px-6">
          <div className="flex items-center gap-2 font-display text-xl font-bold">
            <span style={{ color: "var(--pilar-c)" }}>C</span>
            <span style={{ color: "var(--pilar-o)" }}>O</span>
            <span style={{ color: "var(--pilar-r)" }}>R</span>
            <span style={{ color: "var(--pilar-e)" }}>E</span>
            <span className="ml-1">Líder</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="/#cadastro"><Button size="sm">Cadastrar</Button></a>
            <a href="/auth"><Button variant="ghost" size="sm">Entrar</Button></a>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="container px-4 py-24 md:px-6 md:py-32 lg:py-40">
          <div className="flex flex-col items-center gap-8 text-center">
            <div className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
              <Zap className="mr-2 h-4 w-4" />
              Metodologia de Alto Impacto
            </div>
            <h1 className="max-w-4xl font-display text-5xl font-extrabold tracking-tight sm:text-6xl md:text-7xl">
              O líder não entra no sistema para preencher formulários.{" "}
              <span className="bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent italic">
                Ele entra para liderar.
              </span>
            </h1>
            <p className="max-w-[700px] text-lg text-muted-foreground md:text-xl">
              Este é o seu sistema de liderança, agora você pode ter a liderança diretamente em suas mãos diariamente.
              Uma plataforma que continua útil depois do treinamento.
            </p>
          </div>
        </section>

        {/* Registration form */}
        <section id="cadastro" className="border-t bg-muted/30 py-24">
          <div className="container px-4 md:px-6 max-w-xl mx-auto">
            <h2 className="font-display text-3xl font-bold tracking-tight text-center mb-2">Solicite seu acesso</h2>
            <p className="text-muted-foreground text-center mb-8">Preencha os dados básicos. Após aprovação do administrador, você receberá acesso ao ambiente.</p>

            <div className="flex gap-2 mb-6 justify-center">
              <Button type="button" variant={type === "corporate" ? "default" : "outline"} onClick={() => setType("corporate")} className="gap-2">
                <Building2 className="h-4 w-4" /> Empresa
              </Button>
              <Button type="button" variant={type === "solo" ? "default" : "outline"} onClick={() => setType("solo")} className="gap-2">
                <User className="h-4 w-4" /> Líder Solo
              </Button>
            </div>

            <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
              <div>
                <Label>{type === "corporate" ? "Nome da empresa" : "Seu nome"}</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div>
                <Label>E-mail</Label>
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </div>
              {type === "corporate" && (
                <div>
                  <Label>CNPJ</Label>
                  <Input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Telefone</Label>
                  <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div>
                  <Label>WhatsApp</Label>
                  <Input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Plano desejado</Label>
                <div className="grid gap-2">
                  {visiblePlans.length === 0 && (
                    <p className="text-xs text-muted-foreground">Nenhum plano público disponível no momento. O admin definirá na aprovação.</p>
                  )}
                  {visiblePlans.map((p) => {
                    const selected = form.planId === p.id;
                    const price = p.priceMonthly > 0 ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: p.currency || "BRL" }).format(p.priceMonthly / 100) : "Sob consulta";
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setForm({ ...form, planId: selected ? "" : p.id })}
                        className={`rounded-xl border px-4 py-3 text-left transition ${selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/40"}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium">{p.name}</span>
                          <span className="text-xs text-muted-foreground">{price}/mês</span>
                        </div>
                        {p.description && <p className="mt-1 text-xs text-muted-foreground">{p.description}</p>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <Label>Senha de acesso</Label>
                <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={6} />
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Enviando..." : "Solicitar acesso"}
              </Button>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t py-12">
        <div className="container px-4 md:px-6">
          <div className="flex flex-col items-center justify-between gap-6 md:flex-row">
            <div className="font-display font-bold text-xl">Líder C.O.R.E.</div>
            <p className="text-sm text-muted-foreground">
              © {new Date().getFullYear()} Líder C.O.R.E. Todos os direitos reservados.
            </p>
            <div className="flex gap-6 text-sm text-muted-foreground">
              <a href="#" className="hover:text-foreground">Privacidade</a>
              <a href="#" className="hover:text-foreground">Termos</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}