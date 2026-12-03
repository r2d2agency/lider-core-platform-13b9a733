import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
      </div>
    </>
  );
}
