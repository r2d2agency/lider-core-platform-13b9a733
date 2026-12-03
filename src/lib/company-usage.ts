import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useCurrentOrg } from "@/lib/use-current-org";

export type UsagePerson = {
  membershipId: string;
  userId: string;
  email: string;
  fullName: string | null;
  jobTitle: string | null;
  role: string;
  branch: string | null;
  area: string | null;
  areaId: string | null;
  team: string | null;
  memberSince: string;
  lastLoginAt: string | null;
  lastSeenAt: string | null;
  daysInactive: number | null;
  onlineNow: boolean;
  activity30d: { oneOnOnes: number; feedbacks: number; pdis: number };
};

export type CompanyUsage = {
  generatedAt: string;
  summary: {
    total: number;
    leaders: number;
    onlineNow: number;
    activeToday: number;
    active7d: number;
    active30d: number;
    inactive7to30: number;
    inactive30plus: number;
    neverAccessed: number;
    leadersActive7d: number;
    activeLicenses: number;
  };
  leadership30d: { oneOnOnes: number; feedbacks: number; pdis: number; leadersWithoutRituals: number };
  byArea: Array<{ area: string; total: number; active7d: number }>;
  people: UsagePerson[];
};

export function useCompanyUsage() {
  const { current: org } = useCurrentOrg();
  return useQuery({
    queryKey: ["company", "usage", org?.id],
    queryFn: () => api<CompanyUsage>(`/companies/${org!.id}/usage`),
    enabled: !!org,
    refetchInterval: 60_000,
  });
}

export const ROLE_LABEL: Record<string, string> = {
  franchise_owner: "Dono / RH principal",
  hr_admin: "RH / Admin",
  leader: "Líder",
  collaborator: "Colaborador",
};

export type AccessStatus = "online" | "active" | "idle" | "inactive" | "never";

export function accessStatus(p: Pick<UsagePerson, "onlineNow" | "daysInactive">): AccessStatus {
  if (p.daysInactive == null) return "never";
  if (p.onlineNow) return "online";
  if (p.daysInactive < 7) return "active";
  if (p.daysInactive < 30) return "idle";
  return "inactive";
}

export const ACCESS_META: Record<AccessStatus, { label: string; cls: string; dot: string }> = {
  online: { label: "Online agora", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  active: { label: "Ativo", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300", dot: "bg-sky-500" },
  idle: { label: "7–30 dias sem uso", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  inactive: { label: "30+ dias sem uso", cls: "bg-red-500/10 text-red-700 dark:text-red-300", dot: "bg-red-500" },
  never: { label: "Nunca acessou", cls: "bg-secondary text-muted-foreground", dot: "bg-muted-foreground" },
};

/** "agora", "há 3 h", "há 5 dias", "nunca". */
export function lastSeenLabel(iso: string | null): string {
  if (!iso) return "Nunca";
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 15) return "Agora";
  if (min < 60) return `Há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "Ontem" : `Há ${d} dias`;
}

export const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
