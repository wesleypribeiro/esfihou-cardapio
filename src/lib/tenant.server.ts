import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type TenantRole =
  "super_admin" | "admin" | "garcom" | "cozinha" | "entregador" | "caixa" | "demo";

export async function resolveCompanyId(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<string> {
  const { data, error } = await supabase
    .from("company_user")
    .select("company_id")
    .eq("user_id", userId)
    .eq("ativo", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data?.company_id) {
    throw new Error("Você ainda não possui um restaurante ativo.");
  }
  return data.company_id as string;
}

export async function requireCompanyRole(
  supabase: SupabaseClient<Database>,
  userId: string,
  allowed: readonly TenantRole[],
): Promise<{ companyId: string; role: TenantRole }> {
  const { data, error } = await supabase
    .from("company_user")
    .select("company_id,role")
    .eq("user_id", userId)
    .eq("ativo", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data?.company_id) throw new Error("Você ainda não possui um restaurante ativo.");
  const role = data.role as TenantRole;
  if (!allowed.includes(role)) throw new Error("Seu cargo não permite realizar esta ação.");
  return { companyId: data.company_id as string, role };
}
