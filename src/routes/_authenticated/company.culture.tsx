import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Trash2, Compass, Eye, Sparkles, Heart, BookOpen } from "lucide-react";
import { TenantPageHeader } from "@/components/tenant/TenantShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  type CultureValue,
  useCanManageCompany,
  useCompanyProfile,
  useSaveCompanyProfile,
} from "@/lib/company-profile";

export const Route = createFileRoute("/_authenticated/company/culture")({
  component: CompanyCulturePage,
  head: () => ({ meta: [{ title: "Cultura · Portal da Empresa" }] }),
});

function CompanyCulturePage() {
  const q = useCompanyProfile();
  const save = useSaveCompanyProfile("Cultura atualizada");
  const canManage = useCanManageCompany();

  const [mission, setMission] = useState("");
  const [vision, setVision] = useState("");
  const [purpose, setPurpose] = useState("");
  const [values, setValues] = useState<CultureValue[]>([]);
  const [cultureCode, setCultureCode] = useState("");

  useEffect(() => {
    if (!q.data) return;
    setMission(q.data.mission ?? "");
    setVision(q.data.vision ?? "");
    setPurpose(q.data.purpose ?? "");
    setValues(q.data.cultureValues ?? []);
    setCultureCode(q.data.cultureCode ?? "");
  }, [q.data]);

  const updateValue = (i: number, patch: Partial<CultureValue>) =>
    setValues((vs) => vs.map((v, idx) => (idx === i ? { ...v, ...patch } : v)));

  const submit = () =>
    save.mutate({
      mission: mission.trim() || null,
      vision: vision.trim() || null,
      purpose: purpose.trim() || null,
      cultureValues: values
        .filter((v) => v.name.trim())
        .map((v) => ({ name: v.name.trim(), description: v.description?.trim() || null })),
      cultureCode: cultureCode.trim() || null,
    });

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando cultura…</p>;

  return (
    <>
      <TenantPageHeader
        eyebrow="Organização"
        title="Cultura da empresa"
        description="Missão, visão, propósito e valores. É a base que os líderes vinculados levam para as equipes."
        action={
          canManage ? (
            <Button onClick={submit} disabled={save.isPending}>
              {save.isPending ? "Salvando…" : "Salvar cultura"}
            </Button>
          ) : undefined
        }
      />

      {!canManage && (
        <div className="mb-6 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-xs text-muted-foreground">
          Somente o dono ou o RH da empresa podem editar a cultura.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Statement icon={Compass} label="Missão" hint="Por que a empresa existe hoje." value={mission} onChange={setMission} disabled={!canManage} />
        <Statement icon={Eye} label="Visão" hint="Onde a empresa quer chegar." value={vision} onChange={setVision} disabled={!canManage} />
        <Statement icon={Sparkles} label="Propósito" hint="O impacto que queremos causar." value={purpose} onChange={setPurpose} disabled={!canManage} />
      </div>

      <section className="mt-6 rounded-2xl border border-border bg-card p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Heart className="h-4 w-4 text-primary" />
            <h2 className="font-display text-lg">Valores</h2>
          </div>
          {canManage && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setValues((vs) => [...vs, { name: "", description: "" }])}
              disabled={values.length >= 20}
            >
              <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar valor
            </Button>
          )}
        </div>
        {values.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum valor cadastrado ainda.</p>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {values.map((v, i) => (
            <div key={i} className="rounded-xl border border-border bg-background p-4">
              <div className="flex items-center gap-2">
                <Input
                  value={v.name}
                  onChange={(e) => updateValue(i, { name: e.target.value })}
                  placeholder="Ex.: Dono do resultado"
                  disabled={!canManage}
                  className="font-medium"
                />
                {canManage && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setValues((vs) => vs.filter((_, idx) => idx !== i))}
                    aria-label="Remover valor"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <Textarea
                className="mt-2"
                rows={2}
                value={v.description ?? ""}
                onChange={(e) => updateValue(i, { description: e.target.value })}
                placeholder="Como esse valor aparece no dia a dia"
                disabled={!canManage}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-border bg-card p-6">
        <div className="mb-1 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-primary" />
          <h2 className="font-display text-lg">Código de cultura</h2>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Comportamentos esperados, o que é inegociável, como tomamos decisões e como tratamos pessoas.
        </p>
        <Textarea
          rows={10}
          value={cultureCode}
          onChange={(e) => setCultureCode(e.target.value)}
          placeholder="Descreva os comportamentos e acordos que definem a cultura da empresa."
          disabled={!canManage}
        />
      </section>
    </>
  );
}

function Statement({
  icon: Icon,
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" />
        <Label className="font-display text-base">{label}</Label>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      <Textarea className="mt-3" rows={5} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
    </div>
  );
}
