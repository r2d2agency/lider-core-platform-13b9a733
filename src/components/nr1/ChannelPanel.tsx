import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Loader2, Printer, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { publicChannelUrl, qrImg, trackUrl } from "@/lib/nr1-cases";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Link copiado");
  } catch {
    toast.error("Não foi possível copiar");
  }
}

const esc = (v: string) => v.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[ch] ?? ch);

function printPoster(rawUrl: string, rawTrack: string, rawOrg: string) {
  const url = esc(rawUrl);
  const track = esc(rawTrack);
  const orgName = esc(rawOrg);
  const w = window.open("", "_blank", "width=800,height=1000");
  if (!w) return toast.error("Libere pop-ups para imprimir o cartaz.");
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Canal de denúncia</title>
<style>
  body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:48px;color:#111}
  .box{border:3px solid #e11d48;border-radius:28px;padding:48px;text-align:center;max-width:620px;margin:0 auto}
  .tag{display:inline-block;background:#e11d48;color:#fff;font-weight:700;letter-spacing:.15em;font-size:12px;padding:6px 14px;border-radius:999px}
  h1{font-size:40px;margin:20px 0 8px}
  p{font-size:17px;line-height:1.5;color:#333}
  img{margin:24px auto;width:260px;height:260px}
  .url{font-family:monospace;font-size:13px;word-break:break-all;color:#555}
  ul{text-align:left;font-size:15px;color:#333;line-height:1.7}
  .small{font-size:13px;color:#666;margin-top:20px}
</style></head><body><div class="box">
  <span class="tag">CANAL DE DENÚNCIA · NR-1</span>
  <h1>Algo errado no trabalho?<br/>Conte pra gente.</h1>
  <p>Assédio, discriminação, violência, sobrecarga ou conduta antiética. ${orgName} leva isso a sério.</p>
  <img src="${esc(qrImg(rawUrl, 520))}" alt="QR Code" />
  <div class="url">${url}</div>
  <ul>
    <li><b>Anônimo:</b> não pedimos nome, e-mail nem dados do celular.</li>
    <li><b>Sigiloso:</b> só o comitê de ética lê. Quem é citado não vê.</li>
    <li><b>Com retorno:</b> você recebe um protocolo para acompanhar o caso.</li>
  </ul>
  <p class="small">Acompanhar uma denúncia: ${track}</p>
</div><script>window.onload=()=>setTimeout(()=>window.print(),400)</script></body></html>`);
  w.document.close();
}

export function ChannelPanel({ orgId, orgName, canManage }: { orgId: string; orgName: string; canManage: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["nr1", "complaint-channel", orgId],
    queryFn: () => api<{ token: string }>(`/organization/${orgId}/nr1/complaint-channel`),
  });
  const rotate = useMutation({
    mutationFn: () => api<{ token: string }>(`/organization/${orgId}/nr1/complaint-channel/rotate`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nr1", "complaint-channel", orgId] });
      toast.success("Novo link gerado. O link antigo deixou de funcionar.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (!q.data) return <p className="text-sm text-muted-foreground">{(q.error as Error)?.message ?? "Canal indisponível."}</p>;
  const url = publicChannelUrl(q.data.token);
  const track = trackUrl();

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="card-elevated p-5">
          <div className="flex items-center gap-2 font-medium text-rose-700 dark:text-rose-300">
            <ShieldAlert className="h-4 w-4" /> Link do canal de denúncia
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Link fixo da empresa. Ninguém precisa de login e nada identifica quem denuncia (nem o IP é guardado).
          </p>
          <div className="mt-3 break-all rounded-lg bg-secondary/60 px-3 py-2 font-mono text-xs">{url}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" className="gap-1.5" onClick={() => copy(url)}><Copy className="h-3.5 w-3.5" /> Copiar link</Button>
            <Button size="sm" variant="outline" className="gap-1.5" asChild>
              <a href={url} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Abrir formulário</a>
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => printPoster(url, track, orgName)}>
              <Printer className="h-3.5 w-3.5" /> Imprimir cartaz
            </Button>
            {canManage && (
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 text-muted-foreground"
                disabled={rotate.isPending}
                onClick={() => {
                  if (confirm("Gerar um novo link? O link e os QR codes atuais deixam de funcionar.")) rotate.mutate();
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Gerar novo link
              </Button>
            )}
          </div>
        </div>

        <div className="card-elevated p-5">
          <div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-primary" /> Acompanhamento pelo denunciante</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Ao enviar, a pessoa recebe protocolo e chave. Com eles, acompanha o status, responde perguntas do comitê e envia anexos — sem se identificar.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="break-all rounded-lg bg-secondary/60 px-3 py-2 font-mono text-xs">{track}</span>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => copy(track)}><Copy className="h-3.5 w-3.5" /> Copiar</Button>
          </div>
        </div>

        <div className="card-elevated p-5 text-sm">
          <div className="font-medium">Como divulgar</div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Cartaz com QR code nas áreas comuns (refeitório, vestiário, recepção).</li>
            <li>Rodapé de comunicados internos, intranet e integração de novos colaboradores.</li>
            <li>Lembrete na abertura de cada rodada do diagnóstico NR-1.</li>
            <li>Reforce sempre: anônimo, sigiloso e com retorno pelo protocolo.</li>
          </ul>
        </div>
      </div>

      <div className="card-elevated grid place-items-center p-5 text-center">
        <img src={qrImg(url, 440)} alt="QR Code do canal" className="h-56 w-56 rounded-xl border border-border bg-white p-2" />
        <p className="mt-3 text-xs text-muted-foreground">Escaneie para abrir o canal</p>
      </div>
    </div>
  );
}
