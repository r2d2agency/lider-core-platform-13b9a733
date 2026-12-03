import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCurrentOrg } from "@/lib/use-current-org";

export type CultureValue = { name: string; description?: string | null };

export type CompanyProfile = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: string;
  cnpj: string | null;
  legalName: string | null;
  tradeName: string | null;
  segment: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  employeeCount: number | null;
  mission: string | null;
  vision: string | null;
  purpose: string | null;
  cultureValues: CultureValue[];
  cultureCode: string | null;
};

export function useCompanyProfile() {
  const { current: org } = useCurrentOrg();
  return useQuery({
    queryKey: ["company", "profile", org?.id],
    queryFn: () => api<CompanyProfile>(`/companies/${org!.id}/profile`),
    enabled: !!org,
  });
}

export function useSaveCompanyProfile(successMessage = "Dados salvos") {
  const { current: org } = useCurrentOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<CompanyProfile>) =>
      api<CompanyProfile>(`/companies/${org!.id}/profile`, { method: "PATCH", body }),
    onSuccess: (data) => {
      qc.setQueryData(["company", "profile", org?.id], data);
      toast.success(successMessage);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Dono/RH da empresa (ou super admin) pode editar o conteúdo do portal. */
export function useCanManageCompany() {
  const { user } = useAuth();
  const { current: org } = useCurrentOrg();
  if (user?.roles?.includes("super_admin")) return true;
  const m = user?.memberships?.find((x) => x.organization.id === org?.id);
  return !!m && ["franchise_owner", "hr_admin"].includes(m.role);
}
