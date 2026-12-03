import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { homeFor } from "@/lib/portal-access";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";

/**
 * Espaço do colaborador. O app do colaborador ainda não existe: por enquanto
 * mostramos onde ele está vinculado e que o acesso chega em breve.
 */
export const Route = createFileRoute("/_authenticated/colaborador")({
  ssr: false,
  component: CollaboratorHome,
  head: () => ({ meta: [{ title: "Colaborador · LíderCore" }] }),
});

function CollaboratorHome() {
  const { user, signOut } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();

  // Quem não é só colaborador (ex.: virou líder) vai para o lugar certo.
  useEffect(() => {
    if (!user) return;
    const home = homeFor(user);
    if (home !== "/colaborador") navigate({ to: home, replace: true });
  }, [user, navigate]);

  if (!user) return null;
  const companies = (user.memberships ?? []).filter((m) => m.organization.kind === "corporate");

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">
        <Logo className="mx-auto h-7 w-auto" />
        <div className="mx-auto mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Sparkles className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl">
          Olá{user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}!
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Seu acesso de colaborador está ativo. O app do colaborador está chegando — assim que for liberado, ele abre aqui
          com este mesmo login.
        </p>
        {companies.length > 0 && (
          <div className="mt-6 rounded-xl border border-border bg-background p-4 text-left text-sm">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Vinculado a</div>
            <ul className="mt-1 space-y-1">
              {companies.map((m) => (
                <li key={m.organization.id} className="font-medium">{m.organization.name}</li>
              ))}
            </ul>
          </div>
        )}
        <Button
          className="mt-6"
          variant="outline"
          onClick={async () => {
            await qc.cancelQueries();
            qc.clear();
            signOut();
            navigate({ to: "/auth", search: {}, replace: true } as any);
          }}
        >
          Sair
        </Button>
      </div>
    </div>
  );
}
