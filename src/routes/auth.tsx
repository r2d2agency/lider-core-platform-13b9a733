import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { ApiError, authApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { homeFor } from "@/lib/portal-access";
import { takeAfterLogin } from "@/lib/after-login";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    mode: search.mode === "forgot" ? "forgot" : search.mode === "reset" ? "reset" : undefined,
  }) as { mode?: "forgot" | "reset" },
  head: () => ({
    meta: [
      { title: "Entrar — LÍDER C.O.R.E." },
      { name: "description", content: "Acesse a plataforma LÍDER C.O.R.E." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { mode: searchMode } = Route.useSearch();
  const { user, signIn } = useAuth();
  const [mode, setMode] = useState<"signin" | "forgot" | "reset">(searchMode || "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      // Veio da autorização do Claude: volta para lá.
      const back = takeAfterLogin();
      if (back) {
        window.location.replace(back);
        return;
      }
      // Dono/RH da empresa entram no Portal da Empresa; líderes e
      // colaboradores vinculados à empresa entram no app.
      navigate({ to: homeFor(user), replace: true });
    }
  }, [user, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFormError(null);
    try {
      if (mode === "forgot") {
        await authApi.forgotPassword(email);
        setMode("reset");
        toast.success("Se o e-mail estiver cadastrado, você receberá o código temporário.");
        return;
      }
      if (mode === "reset") {
        if (password !== confirmPassword) throw new Error("As senhas não coincidem.");
        await authApi.resetPassword(email, resetCode, password);
        setMode("signin");
        setPassword("");
        setConfirmPassword("");
        setResetCode("");
        toast.success("Senha cadastrada. Agora você já pode entrar.");
        return;
      }
      await signIn(email, password);
      toast.success("Bem-vindo de volta.");
    } catch (err: unknown) {
      const message =
        err instanceof ApiError && err.status === 401
          ? "Usuário ou senha inválidos. Confira os dados e tente novamente."
          : err instanceof ApiError && err.status === 0
            ? "Não conseguimos conectar ao servidor agora. Tente novamente em instantes."
            : err instanceof Error
              ? err.message
              : "Erro ao autenticar";
      setFormError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-background md:grid-cols-2">
      {/* Painel esquerdo — marca */}
      <aside className="relative hidden overflow-hidden bg-primary p-12 text-primary-foreground md:flex md:flex-col md:justify-between">
        <div className="absolute inset-0 bg-grid opacity-10" />
        <Link to="/" className="relative flex items-center gap-2">
          <Logo variant="mark" className="h-9 w-9" />
          <span className="font-display text-lg font-bold uppercase tracking-wider">Líder C.O.R.E.</span>
        </Link>
        <div className="relative">
          <p className="font-display text-3xl leading-tight md:text-4xl">
            "O líder não entra no sistema para preencher formulários.
            <br />
            Ele entra para <em className="text-accent">liderar</em>."
          </p>
          <p className="mt-6 text-sm text-primary-foreground/70">
            Neo Pessoas · Metodologia C.O.R.E.
          </p>
        </div>
      </aside>

      <main className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="md:hidden mb-8 flex items-center gap-2">
            <Logo variant="mark" className="h-8 w-8" />
            <span className="font-display text-lg font-bold uppercase tracking-wider">Líder C.O.R.E.</span>
          </div>
          <h1 className="font-display text-3xl">
            {mode === "signin" ? "Entrar" : mode === "forgot" ? "Esqueci minha senha" : "Cadastrar nova senha"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {mode === "signin"
              ? "Acesse sua rotina de liderança."
              : mode === "forgot"
                ? "Informe seu e-mail para receber um código temporário."
                : "Digite o código recebido por e-mail e escolha sua nova senha."}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            {mode === "reset" && (
              <div className="space-y-1.5">
                <Label htmlFor="reset-code">Código temporário</Label>
                <Input
                  id="reset-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                  className="text-center text-lg tracking-[0.35em]"
                />
              </div>
            )}
            {mode !== "forgot" && <div className="space-y-1.5">
              <Label htmlFor="password">Senha</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFormError(null);
                  }}
                  required
                  minLength={8}
                  className="pr-11"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>}
            {mode === "reset" && (
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">Confirmar nova senha</Label>
                <Input id="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} />
              </div>
            )}
            {mode === "signin" && (
              <button type="button" className="block text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => { setMode("forgot"); setFormError(null); }}>
                Esqueci minha senha
              </button>
            )}
            {formError && (
              <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            <Button type="submit" className="w-full h-11" disabled={loading}>
              {loading ? "Carregando..." : mode === "signin" ? "Entrar" : mode === "forgot" ? "Enviar código por e-mail" : "Cadastrar nova senha"}
            </Button>
          </form>

          {mode === "signin" ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Ainda não tem conta?{" "}
              <a href="/#cadastro" className="font-medium text-foreground underline underline-offset-4">
                Solicitar acesso
              </a>
            </p>
          ) : (
            <div className="mt-6 flex justify-center gap-4 text-sm">
              {mode === "reset" && (
                <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={() => setMode("forgot")}>
                  Reenviar código
                </button>
              )}
              <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={() => setMode("signin")}>
                Voltar para o login
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
