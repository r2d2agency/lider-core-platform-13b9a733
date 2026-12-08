import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Ícone "o que é isto": uma linha sobre o que o número mede, de onde vem e como subir. Funciona com toque. */
export function InfoHint({ text, className }: { text: string; className?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="O que é isto"
          onClick={(e) => e.stopPropagation()}
          className={cn("inline-grid h-4 w-4 place-items-center rounded-full text-muted-foreground hover:text-foreground", className)}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 text-xs leading-relaxed" onClick={(e) => e.stopPropagation()}>
        {text}
      </PopoverContent>
    </Popover>
  );
}
