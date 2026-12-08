import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Info, Lightbulb, ListChecks, Target, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { findPageHelp } from "@/lib/page-help";
import { cn } from "@/lib/utils";

const SEEN_KEY = "lc.help.seen";
const AUTO_KEY = "lc.help.auto";

function readSeen(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function markSeen(key: string) {
  try {
    const s = readSeen();
    if (!s.includes(key)) localStorage.setItem(SEEN_KEY, JSON.stringify([...s, key].slice(-300)));
  } catch {
    /* sem storage: ignora */
  }
}
function readAuto() {
  try {
    return localStorage.getItem(AUTO_KEY) !== "0";
  } catch {
    return false;
  }
}

/**
 * Botão "i" do topo: explica para que serve a tela aberta e como usar.
 * Na primeira visita a cada tela abre sozinho (dá para desligar no próprio painel).
 */
export function PageHelp({ className, helpCenter }: { className?: string; helpCenter?: string }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const help = findPageHelp(pathname);
  const [open, setOpen] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    setOpen(false);
    if (!help) return;
    const isNew = !readSeen().includes(help.key);
    const autoOn = readAuto();
    setAuto(autoOn);
    setUnseen(isNew);
    if (isNew && autoOn) {
      // Marca como vista já: mesmo saindo da tela antes de abrir, não abre sozinha de novo.
      markSeen(help.key);
      const t = window.setTimeout(() => {
        setOpen(true);
        setUnseen(false);
      }, 700);
      return () => window.clearTimeout(t);
    }
  }, [help?.key]);

  if (!help) return null;

  const toggleAuto = (v: boolean) => {
    setAuto(v);
    try {
      localStorage.setItem(AUTO_KEY, v ? "1" : "0");
    } catch {
      /* ignora */
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          markSeen(help.key);
          setUnseen(false);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Como usar: ${help.title}`}
          title="Para que serve esta tela e como usar"
          className={cn(
            "relative grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-sm transition hover:text-foreground",
            open && "border-primary/40 text-primary",
            className,
          )}
        >
          <Info className="h-4 w-4" />
          {unseen && (
            <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} className="w-[min(92vw,400px)] overflow-hidden rounded-2xl p-0 shadow-xl">
        <div className="relative border-b border-border bg-gradient-to-br from-primary/10 via-card to-card px-5 pb-4 pt-5">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute right-3 top-3 rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">
            <Info className="h-3 w-3" /> Como usar esta tela
          </div>
          <div className="mt-1.5 pr-6 font-display text-lg leading-tight">{help.title}</div>
        </div>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <section>
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Target className="h-3.5 w-3.5 text-primary" /> Para que serve
            </div>
            <p className="leading-relaxed text-muted-foreground">{help.what}</p>
          </section>

          {help.steps.length > 0 && (
            <section>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ListChecks className="h-3.5 w-3.5 text-primary" /> Como usar
              </div>
              <ol className="space-y-2">
                {help.steps.map((s, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed text-muted-foreground">{s}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {help.tips && help.tips.length > 0 && (
            <section className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <Lightbulb className="h-3.5 w-3.5" /> Dica
              </div>
              <ul className="space-y-1 text-[13px] leading-relaxed text-muted-foreground">
                {help.tips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border bg-secondary/30 px-5 py-2.5 text-xs">
          <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
            <input type="checkbox" checked={auto} onChange={(e) => toggleAuto(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--primary)]" />
            Abrir sozinho em telas novas
          </label>
          {helpCenter && (
            <Link to={helpCenter} onClick={() => setOpen(false)} className="font-medium text-primary hover:underline">
              Central de ajuda
            </Link>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
