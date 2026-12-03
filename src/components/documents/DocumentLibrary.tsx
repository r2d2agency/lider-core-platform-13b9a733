import { useMemo, useRef, useState, type DragEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  HardDrive,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  Presentation,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, apiBlob, apiUrl, getToken } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// ------------------------------------------------------------------
// Tipos e rótulos
// ------------------------------------------------------------------
type Space = "company" | "area" | "mine";
type Overview = {
  corporate: boolean;
  canManage: boolean;
  areas: Array<{ id: string; name: string; canWrite: boolean }>;
  quota: { maxFileMb: number; orgLimitBytes: number | null; orgUsedBytes: number; userLimitBytes: number | null; userUsedBytes: number };
};
type Doc = {
  id: string;
  title: string;
  kind: string;
  url: string | null;
  mime: string | null;
  size: number | null;
  fileName: string | null;
  description: string | null;
  tags: string[];
  space: Space;
  updatedAt: string;
  hasFile: boolean;
  hasText: boolean;
  canEdit: boolean;
};
type FolderRow = { id: string; name: string; count: number };
type Listing = { folders: FolderRow[]; docs: Doc[]; path: Array<{ id: string; name: string }>; canWrite?: boolean };

export const KIND_LABEL: Record<string, string> = {
  policy: "Política",
  procedure: "Procedimento / POP",
  flow: "Fluxo",
  material: "Material de apoio",
  video: "Vídeo",
  pdf: "PDF",
  link: "Link",
  other: "Outro",
};
const KIND_OPTIONS = Object.entries(KIND_LABEL);

/** Ícone e nome do formato, como num escritório: Word, Excel, PowerPoint… */
function fileType(d: Pick<Doc, "fileName" | "mime" | "url" | "hasFile">) {
  if (!d.hasFile) return { label: "Link", Icon: Link2, cls: "text-sky-600 bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300" };
  const ext = (d.fileName?.split(".").pop() ?? "").toLowerCase();
  if (["doc", "docx", "odt", "rtf"].includes(ext)) return { label: "Word", Icon: FileText, cls: "text-blue-700 bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300" };
  if (["xls", "xlsx", "ods", "csv"].includes(ext)) return { label: "Planilha", Icon: FileSpreadsheet, cls: "text-emerald-700 bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300" };
  if (["ppt", "pptx", "odp"].includes(ext)) return { label: "Apresentação", Icon: Presentation, cls: "text-orange-700 bg-orange-100 dark:bg-orange-500/15 dark:text-orange-300" };
  if (ext === "pdf") return { label: "PDF", Icon: FileText, cls: "text-red-700 bg-red-100 dark:bg-red-500/15 dark:text-red-300" };
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return { label: "Imagem", Icon: FileImage, cls: "text-violet-700 bg-violet-100 dark:bg-violet-500/15 dark:text-violet-300" };
  if (["mp4", "mov", "webm", "m4v"].includes(ext)) return { label: "Vídeo", Icon: FileVideo, cls: "text-pink-700 bg-pink-100 dark:bg-pink-500/15 dark:text-pink-300" };
  if (["mp3", "m4a", "wav", "ogg"].includes(ext)) return { label: "Áudio", Icon: FileAudio, cls: "text-amber-700 bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300" };
  if (["txt", "md"].includes(ext)) return { label: "Texto", Icon: FileText, cls: "text-slate-700 bg-slate-100 dark:bg-slate-500/15 dark:text-slate-300" };
  if (ext === "zip") return { label: "Compactado", Icon: FileArchive, cls: "text-stone-700 bg-stone-100 dark:bg-stone-500/15 dark:text-stone-300" };
  return { label: "Arquivo", Icon: File, cls: "text-muted-foreground bg-secondary" };
}

export function formatBytes(n: number | null | undefined) {
  if (!n) return "0 KB";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0).replace(".", ",")} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1).replace(".", ",")} GB`;
}

const ACCEPT =
  ".pdf,.doc,.docx,.odt,.rtf,.txt,.md,.xls,.xlsx,.ods,.csv,.ppt,.pptx,.odp,.png,.jpg,.jpeg,.gif,.webp,.mp4,.mov,.webm,.m4v,.mp3,.m4a,.wav,.ogg,.zip";

type UploadItem = { id: string; name: string; progress: number; error?: string };

function uploadWithProgress(path: string, file: File, fields: Record<string, string>, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    fd.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", apiUrl(path));
    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = "Falha no envio.";
      try {
        msg = JSON.parse(xhr.responseText).error ?? msg;
      } catch {
        if (xhr.status === 413) msg = "Arquivo grande demais para o servidor.";
      }
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error("Sem conexão com o servidor."));
    xhr.send(fd);
  });
}

// ------------------------------------------------------------------
// Componente
// ------------------------------------------------------------------
export function DocumentLibrary({ orgId, companyMode = false }: { orgId: string; companyMode?: boolean }) {
  const qc = useQueryClient();
  const [space, setSpace] = useState<Space>("company");
  const [areaId, setAreaId] = useState<string | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [editing, setEditing] = useState<Doc | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const overview = useQuery({
    queryKey: ["docs", "overview", orgId],
    queryFn: () => api<Overview>(`/organization/${orgId}/docs/overview`),
    enabled: !!orgId,
  });

  const listKey = ["docs", "list", orgId, query ? `q:${query}` : `${space}:${areaId ?? ""}:${folderId ?? ""}`];
  const listing = useQuery({
    queryKey: listKey,
    queryFn: () => {
      const p = new URLSearchParams();
      if (query) p.set("q", query);
      else {
        p.set("space", space);
        if (areaId) p.set("areaId", areaId);
        if (folderId) p.set("folderId", folderId);
      }
      return api<Listing>(`/organization/${orgId}/documents?${p.toString()}`);
    },
    enabled: !!orgId && (space !== "area" || !!areaId || !!query),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["docs", "list", orgId] });
    qc.invalidateQueries({ queryKey: ["docs", "overview", orgId] });
    qc.invalidateQueries({ queryKey: ["docs", "storage", orgId] });
  };

  const ov = overview.data;
  const corporate = ov?.corporate ?? false;
  const canWrite = !query && (listing.data?.canWrite ?? false);

  const tabs = useMemo(() => {
    const t: Array<{ key: string; label: string; space: Space; areaId: string | null }> = [];
    t.push({ key: "company", label: corporate ? "Central da empresa" : "Biblioteca", space: "company", areaId: null });
    if (corporate) for (const a of ov?.areas ?? []) t.push({ key: `area:${a.id}`, label: a.name, space: "area", areaId: a.id });
    if (corporate && !companyMode) t.push({ key: "mine", label: "Meus arquivos", space: "mine", areaId: null });
    return t;
  }, [corporate, ov?.areas, companyMode]);

  function openTab(t: { space: Space; areaId: string | null }) {
    setSpace(t.space);
    setAreaId(t.areaId);
    setFolderId(null);
    setQuery("");
    setSearch("");
  }

  async function sendFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    if (!canWrite) return toast.error("Você só pode consultar este espaço.");
    const maxBytes = (ov?.quota.maxFileMb ?? 50) * 1024 * 1024;
    for (const file of list) {
      const id = `${Date.now()}-${file.name}`;
      if (file.size > maxBytes) {
        toast.error(`${file.name}: maior que o limite de ${ov?.quota.maxFileMb ?? 50} MB por arquivo.`);
        continue;
      }
      setUploads((u) => [...u, { id, name: file.name, progress: 0 }]);
      try {
        await uploadWithProgress(
          `/organization/${orgId}/documents/upload`,
          file,
          { space, areaId: areaId ?? "", folderId: folderId ?? "" },
          (progress) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress } : x))),
        );
        setUploads((u) => u.filter((x) => x.id !== id));
        toast.success(`${file.name} enviado.`);
      } catch (e) {
        setUploads((u) => u.map((x) => (x.id === id ? { ...x, error: (e as Error).message } : x)));
      }
      refresh();
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) void sendFiles(e.dataTransfer.files);
  }

  async function openDoc(d: Doc) {
    if (!d.hasFile) {
      if (d.url) window.open(d.url, "_blank", "noopener,noreferrer");
      return;
    }
    const win = window.open("", "_blank");
    try {
      const blob = await apiBlob(`/organization/${orgId}/documents/${d.id}/file`);
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      win?.close();
      toast.error((e as Error).message);
    }
  }

  async function downloadDoc(d: Doc) {
    try {
      const blob = await apiBlob(`/organization/${orgId}/documents/${d.id}/file`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = d.fileName ?? d.title;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const remove = useMutation({
    mutationFn: (id: string) => api(`/organization/${orgId}/documents/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Removido.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeFolder = useMutation({
    mutationFn: (id: string) => api(`/organization/${orgId}/doc-folders/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const renameFolder = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api(`/organization/${orgId}/doc-folders/${id}`, { method: "PATCH", body: { name } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const activeKey = space === "area" ? `area:${areaId}` : space;
  const q = ov?.quota;
  const userPct = q?.userLimitBytes ? Math.min(100, (q.userUsedBytes / q.userLimitBytes) * 100) : null;
  const orgPct = q?.orgLimitBytes ? Math.min(100, (q.orgUsedBytes / q.orgLimitBytes) * 100) : null;
  const data = listing.data;
  const spaceLabel = tabs.find((t) => t.key === activeKey)?.label ?? "";

  return (
    <div className="space-y-4">
      {/* Busca + espaço usado */}
      <div className="flex flex-wrap items-center gap-3">
        <form
          className="relative min-w-[220px] flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!e.target.value) setQuery("");
            }}
            placeholder="Pesquisar na base: título, conteúdo, etiqueta…"
            className="pl-9 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setQuery("");
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
        {q && (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
            <HardDrive className="h-3.5 w-3.5" />
            {userPct != null && !ov?.canManage ? (
              <>
                <span>
                  Seu espaço: <b className="text-foreground">{formatBytes(q.userUsedBytes)}</b> de {formatBytes(q.userLimitBytes)}
                </span>
                <Meter pct={userPct} />
              </>
            ) : orgPct != null ? (
              <>
                <span>
                  Empresa: <b className="text-foreground">{formatBytes(q.orgUsedBytes)}</b> de {formatBytes(q.orgLimitBytes)}
                </span>
                <Meter pct={orgPct} />
              </>
            ) : (
              <span>
                Usado: <b className="text-foreground">{formatBytes(ov?.canManage ? q.orgUsedBytes : q.userUsedBytes)}</b>
              </span>
            )}
            <span className="hidden sm:inline">· até {q.maxFileMb} MB por arquivo</span>
          </div>
        )}
      </div>

      {/* Espaços */}
      {!query && tabs.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => openTab(t)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                activeKey === t.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary",
              )}
            >
              {t.space === "area" ? `Área · ${t.label}` : t.label}
            </button>
          ))}
        </div>
      )}

      {/* Caminho + ações */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          {query ? (
            <span className="text-muted-foreground">
              Resultados para <b className="text-foreground">“{query}”</b> em tudo o que você pode ver
            </span>
          ) : (
            <>
              <button onClick={() => setFolderId(null)} className={cn("font-medium hover:underline", !folderId ? "text-foreground" : "text-muted-foreground")}>
                {spaceLabel}
              </button>
              {data?.path.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1">
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <button onClick={() => setFolderId(p.id)} className={cn("hover:underline", p.id === folderId ? "font-medium" : "text-muted-foreground")}>
                    {p.name}
                  </button>
                </span>
              ))}
            </>
          )}
        </div>
        {canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setFolderOpen(true)}>
              <FolderPlus className="h-3.5 w-3.5" /> Nova pasta
            </Button>
            <Button size="sm" variant="outline" onClick={() => setLinkOpen(true)}>
              <Link2 className="h-3.5 w-3.5" /> Adicionar link
            </Button>
            <Button size="sm" onClick={() => fileInput.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> Enviar arquivo
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void sendFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        ) : (
          !query &&
          data && <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] text-muted-foreground">Somente consulta</span>
        )}
      </div>

      {/* Envios em andamento */}
      {uploads.length > 0 && (
        <div className="space-y-1.5">
          {uploads.map((u) => (
            <div key={u.id} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-xs">
              {u.error ? <X className="h-3.5 w-3.5 text-destructive" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span className="min-w-0 flex-1 truncate">{u.name}</span>
              {u.error ? (
                <>
                  <span className="text-destructive">{u.error}</span>
                  <button onClick={() => setUploads((x) => x.filter((i) => i.id !== u.id))} className="text-muted-foreground hover:text-foreground">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <Meter pct={u.progress} />
                  <span className="w-9 text-right tabular-nums">{u.progress}%</span>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Área de arrastar e lista */}
      <div
        onDragOver={(e) => {
          if (!canWrite) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDragging(false);
        }}
        onDrop={onDrop}
        className={cn(
          "relative min-h-[220px] rounded-2xl border border-border bg-card p-3 transition-colors",
          dragging && "border-2 border-dashed border-primary bg-primary/5",
        )}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl">
            <div className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow">
              <Upload className="h-4 w-4" /> Solte para enviar aqui
            </div>
          </div>
        )}

        {listing.isLoading || overview.isLoading ? (
          <div className="grid place-items-center py-16">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {(data?.folders.length ?? 0) > 0 && (
              <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {data!.folders.map((f) => (
                  <div key={f.id} className="group flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 hover:border-primary/40">
                    <button onClick={() => setFolderId(f.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <Folder className="h-5 w-5 flex-none fill-amber-200 text-amber-500 dark:fill-amber-500/30" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{f.name}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          {f.count} {f.count === 1 ? "arquivo" : "arquivos"}
                        </span>
                      </span>
                    </button>
                    {canWrite && (
                      <DropdownMenu>
                        <DropdownMenuTrigger className="rounded p-1 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100">
                          <MoreHorizontal className="h-4 w-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              const name = window.prompt("Novo nome da pasta", f.name);
                              if (name?.trim()) renameFolder.mutate({ id: f.id, name: name.trim() });
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Renomear
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive" onClick={() => removeFolder.mutate(f.id)}>
                            <Trash2 className="h-3.5 w-3.5" /> Apagar pasta vazia
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                ))}
              </div>
            )}

            {(data?.docs.length ?? 0) > 0 ? (
              <ul className="divide-y divide-border">
                {data!.docs.map((d) => {
                  const t = fileType(d);
                  return (
                    <li key={d.id} className="group flex items-center gap-3 px-1 py-2.5">
                      <span className={cn("grid h-9 w-9 flex-none place-items-center rounded-lg", t.cls)}>
                        <t.Icon className="h-4.5 w-4.5" />
                      </span>
                      <button onClick={() => openDoc(d)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-sm font-medium hover:underline">{d.title}</span>
                        <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                          <span>{t.label}</span>
                          <span>·</span>
                          <span>{KIND_LABEL[d.kind] ?? d.kind}</span>
                          {d.size ? (
                            <>
                              <span>·</span>
                              <span>{formatBytes(d.size)}</span>
                            </>
                          ) : null}
                          <span>·</span>
                          <span>{new Date(d.updatedAt).toLocaleDateString("pt-BR")}</span>
                          {d.hasText && (
                            <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-300" title="A IA do líder consulta este conteúdo">
                              <Sparkles className="h-3 w-3" /> lido pela IA
                            </span>
                          )}
                        </span>
                        {d.description && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{d.description}</span>}
                      </button>
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => openDoc(d)} title="Abrir">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                        {d.hasFile && (
                          <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => downloadDoc(d)} title="Baixar">
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {d.canEdit && (
                          <DropdownMenu>
                            <DropdownMenuTrigger className="rounded p-1.5 text-muted-foreground hover:text-foreground">
                              <MoreHorizontal className="h-4 w-4" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setEditing(d)}>
                                <Pencil className="h-3.5 w-3.5" /> Editar informações
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => {
                                  if (window.confirm(`Apagar "${d.title}"? Isso não pode ser desfeito.`)) remove.mutate(d.id);
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Apagar
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              (data?.folders.length ?? 0) === 0 && (
                <div className="grid place-items-center gap-2 py-14 text-center text-sm text-muted-foreground">
                  {query ? (
                    "Nada encontrado."
                  ) : canWrite ? (
                    <>
                      <Upload className="h-7 w-7 opacity-60" />
                      <div>
                        Arraste arquivos para cá ou clique em <b>Enviar arquivo</b>.
                        <br />
                        POPs, procedimentos, políticas, planilhas, apresentações, vídeos…
                      </div>
                    </>
                  ) : (
                    "Ainda não há documentos aqui."
                  )}
                </div>
              )
            )}
          </>
        )}
      </div>

      <FolderDialog
        open={folderOpen}
        onOpenChange={setFolderOpen}
        onSave={async (name) => {
          try {
            await api(`/organization/${orgId}/doc-folders`, { method: "POST", body: { name, parentId: folderId, space, areaId } });
            setFolderOpen(false);
            refresh();
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}
      />
      <LinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        onSave={async (v) => {
          try {
            await api(`/organization/${orgId}/documents`, { method: "POST", body: { ...v, space, areaId, folderId } });
            setLinkOpen(false);
            toast.success("Link adicionado.");
            refresh();
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}
      />
      <EditDialog
        doc={editing}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          if (!editing) return;
          try {
            await api(`/organization/${orgId}/documents/${editing.id}`, { method: "PATCH", body: v });
            setEditing(null);
            refresh();
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}
      />
    </div>
  );
}

function Meter({ pct }: { pct: number }) {
  return (
    <span className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
      <span
        className={cn("block h-full rounded-full", pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-amber-500" : "bg-primary")}
        style={{ width: `${pct}%` }}
      />
    </span>
  );
}

function FolderDialog({ open, onOpenChange, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; onSave: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setName("");
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Nova pasta</DialogTitle>
        </DialogHeader>
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="ex: POPs do atendimento" onKeyDown={(e) => e.key === "Enter" && name.trim() && onSave(name.trim())} />
        <DialogFooter>
          <Button disabled={!name.trim()} onClick={() => onSave(name.trim())}>
            Criar pasta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinkDialog({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (v: { title: string; url: string; kind: string; description: string | null }) => void;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState("link");
  const [description, setDescription] = useState("");
  const valid = title.trim() && /^https?:\/\/\S+$/i.test(url.trim());
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adicionar link</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Título</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Endereço</Label>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-1.5">
            <Label>Categoria</Label>
            <KindSelect value={kind} onChange={setKind} />
          </div>
          <div className="space-y-1.5">
            <Label>Descrição (opcional)</Label>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button disabled={!valid} onClick={() => onSave({ title: title.trim(), url: url.trim(), kind, description: description.trim() || null })}>
            Adicionar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  doc,
  onClose,
  onSave,
}: {
  doc: Doc | null;
  onClose: () => void;
  onSave: (v: { title: string; kind: string; description: string | null; tags: string[] }) => void;
}) {
  return (
    <Dialog open={!!doc} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">{doc && <EditForm key={doc.id} doc={doc} onSave={onSave} />}</DialogContent>
    </Dialog>
  );
}

function EditForm({ doc, onSave }: { doc: Doc; onSave: (v: { title: string; kind: string; description: string | null; tags: string[] }) => void }) {
  const [title, setTitle] = useState(doc.title);
  const [kind, setKind] = useState(doc.kind);
  const [description, setDescription] = useState(doc.description ?? "");
  const [tags, setTags] = useState(doc.tags.join(", "));
  return (
    <>
      <DialogHeader>
        <DialogTitle>Editar informações</DialogTitle>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label>Título</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Categoria</Label>
          <KindSelect value={kind} onChange={setKind} />
        </div>
        <div className="space-y-1.5">
          <Label>Descrição</Label>
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Para que serve, quando usar" />
        </div>
        <div className="space-y-1.5">
          <Label>Etiquetas</Label>
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="separadas por vírgula: atendimento, onboarding" />
        </div>
      </div>
      <DialogFooter>
        <Button
          disabled={!title.trim()}
          onClick={() =>
            onSave({
              title: title.trim(),
              kind,
              description: description.trim() || null,
              tags: tags
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
            })
          }
        >
          Salvar
        </Button>
      </DialogFooter>
    </>
  );
}

function KindSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
      {KIND_OPTIONS.map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </select>
  );
}
