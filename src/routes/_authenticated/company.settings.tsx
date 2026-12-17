import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { authApi } from "@/lib/api";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { ColorPicker } from "@/components/admin/ColorPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  type CompanyProfile,
  useCanManageCompany,
  useCompanyProfile,
  useSaveCompanyProfile,
} from "@/lib/company-profile";

export const Route = createFileRoute("/_authenticated/company/settings")({
  component: CompanySettingsPage,
  head: () => ({ meta: [{ title: "Dados da empresa · Portal da Empresa" }] }),
});

type TextField = Exclude<
  keyof CompanyProfile,
  "id" | "slug" | "plan" | "status" | "cultureValues" | "employeeCount" | "mission" | "vision" | "purpose" | "cultureCode"
>;

const SECTIONS: Array<{ title: string; fields: Array<{ key: TextField; label: string; placeholder?: string }> }> = [
  {
    title: "Identificação",
    fields: [
      { key: "name", label: "Nome no portal" },
      { key: "tradeName", label: "Nome fantasia" },
      { key: "legalName", label: "Razão social" },
      { key: "cnpj", label: "CNPJ", placeholder: "00.000.000/0000-00" },
      { key: "segment", label: "Segmento" },
    ],
  },
  {
    title: "Contato",
    fields: [
      { key: "email", label: "E-mail" },
      { key: "phone", label: "Telefone" },
      { key: "whatsapp", label: "WhatsApp" },
      { key: "website", label: "Site", placeholder: "https://" },
    ],
  },
  {
    title: "Endereço",
    fields: [
      { key: "address", label: "Endereço" },
      { key: "city", label: "Cidade" },
      { key: "state", label: "UF" },
      { key: "zipCode", label: "CEP" },
    ],
  },
];

function CompanySettingsPage() {
  const q = useCompanyProfile();
  const save = useSaveCompanyProfile("Dados da empresa salvos");
  const canManage = useCanManageCompany();
  const [form, setForm] = useState<Partial<Record<TextField, string>>>({});
  const [employeeCount, setEmployeeCount] = useState("");

  useEffect(() => {
    if (!q.data) return;
    const next: Partial<Record<TextField, string>> = {};
    for (const s of SECTIONS) for (const f of s.fields) next[f.key] = (q.data[f.key] as string | null) ?? "";
    next.logoUrl = q.data.logoUrl ?? "";
    next.primaryColor = q.data.primaryColor ?? "";
    setForm(next);
    setEmployeeCount(q.data.employeeCount != null ? String(q.data.employeeCount) : "");
  }, [q.data]);

  const set = (key: TextField, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const submit = () => {
    const body: Partial<CompanyProfile> = {};
    for (const [k, v] of Object.entries(form)) {
      const key = k as TextField;
      const val = (v ?? "").trim();
      if (key === "name") {
        if (val) body.name = val;
      } else {
        (body as Record<string, string | null>)[key] = val || null;
      }
    }
    const n = Number(employeeCount);
    body.employeeCount = employeeCount.trim() && Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
    save.mutate(body);
  };

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;

  return (
    <>
      <TenantPageHeader
        eyebrow="Conta"
        title="Dados da empresa"
        description="Cadastro e identidade visual da empresa no portal."
        action={
          canManage ? (
            <Button onClick={submit} disabled={save.isPending}>
              {save.isPending ? "Salvando…" : "Salvar"}
            </Button>
          ) : undefined
        }
      />
      <div className="space-y-6">
        {SECTIONS.map((s) => (
          <section key={s.title} className="rounded-2xl border border-border bg-card p-6">
            <h2 className="mb-4 font-display text-lg">{s.title}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {s.fields.map((f) => (
                <div key={f.key} className="space-y-1.5">
                  <Label>{f.label}</Label>
                  <Input
                    value={form[f.key] ?? ""}
                    placeholder={f.placeholder}
                    onChange={(e) => set(f.key, e.target.value)}
                    disabled={!canManage}
                  />
                </div>
              ))}
              {s.title === "Identificação" && (
                <div className="space-y-1.5">
                  <Label>Nº de colaboradores</Label>
                  <Input
                    type="number"
                    min={0}
                    value={employeeCount}
                    onChange={(e) => setEmployeeCount(e.target.value)}
                    disabled={!canManage}
                  />
                </div>
              )}
            </div>
          </section>
        ))}

        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="mb-4 font-display text-lg">Identidade visual</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>URL do logo</Label>
              <Input
                value={form.logoUrl ?? ""}
                placeholder="https://…/logo.png"
                onChange={(e) => set("logoUrl", e.target.value)}
                disabled={!canManage}
              />
              {form.logoUrl && (
                <div className="mt-2 flex h-20 items-center justify-center rounded-xl border border-border p-3">
                  <img src={form.logoUrl} alt="Logo da empresa" className="max-h-full max-w-full object-contain" />
                </div>
              )}
            </div>
            {canManage ? (
              <ColorPicker
                label="Cor principal"
                value={form.primaryColor ?? ""}
                onChange={(v) => set("primaryColor", v)}
              />
            ) : (
              <div className="space-y-1.5">
                <Label>Cor principal</Label>
                <div className="font-mono text-sm">{form.primaryColor || "—"}</div>
              </div>
            )}
          </div>
        </section>

        <MyAccess />
      </div>
    </>
  );
}

/** Login (e-mail) e troca de senha de quem está usando o portal. */
function MyAccess() {
  const { user } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (next.length < 8) return toast.error("A nova senha precisa ter pelo menos 8 caracteres.");
    if (next !== confirm) return toast.error("As senhas não conferem.");
    setSaving(true);
    try {
      await authApi.changePassword(current, next);
      toast.success("Senha alterada. Os outros aparelhos saíram da conta.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível alterar a senha");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h2 className="mb-1 font-display text-lg">Meu acesso</h2>
      <p className="mb-4 text-xs text-muted-foreground">Seu usuário de login é o e-mail abaixo. Ao trocar a senha, os outros aparelhos e o Claude precisam entrar de novo.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Usuário (e-mail)</Label>
          <Input value={user?.email ?? ""} disabled />
        </div>
        <div className="space-y-1.5">
          <Label>Senha atual</Label>
          <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Nova senha</Label>
          <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="Mínimo 8 caracteres" />
        </div>
        <div className="space-y-1.5">
          <Label>Confirmar nova senha</Label>
          <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="outline" onClick={submit} disabled={saving || !current || !next || !confirm}>
          {saving ? "Alterando…" : "Alterar senha"}
        </Button>
      </div>
    </section>
  );
}
