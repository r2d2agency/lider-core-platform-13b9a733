import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

export const PUBLIC_API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export async function publicPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${PUBLIC_API}/api/public${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? "Falha na comunicação. Tente novamente.");
  return json as T;
}

export async function publicUpload(protocol: string, key: string, file: File) {
  const fd = new FormData();
  fd.append("protocol", protocol);
  fd.append("key", key);
  fd.append("file", file);
  const res = await fetch(`${PUBLIC_API}/api/public/nr1/track/attachment`, { method: "POST", body: fd });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? "Falha ao enviar o arquivo.");
}

export const ACCEPT_FILES = ".pdf,.png,.jpg,.jpeg,.webp,.txt,.mp3,.m4a,.mp4";

export function PublicShell({ children, subtitle = "Canal de denúncia" }: { children: ReactNode; subtitle?: string }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-32 top-0 h-96 w-96 rounded-full bg-rose-500/10 blur-3xl" />
        <div className="absolute right-0 top-40 h-[28rem] w-[28rem] rounded-full bg-amber-500/10 blur-3xl" />
      </div>
      <div className="relative mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <div className="mb-8 flex items-center gap-2.5">
          <Logo variant="mark" className="h-9 w-9 rounded-xl shadow-md" />
          <div>
            <div className="font-display text-base font-bold uppercase leading-none tracking-tight">Líder C.O.R.E.</div>
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground">NR-1 · {subtitle}</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs transition-colors",
        active ? "border-rose-500 bg-rose-500 text-white" : "border-border text-muted-foreground hover:border-rose-300",
      )}
    >
      {children}
    </button>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl border border-border bg-card p-5 shadow-sm", className)}>{children}</div>;
}

export const fieldCls =
  "mt-2 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-rose-400";
