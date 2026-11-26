import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ShieldCheck, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  garcom: "Garçom",
  cozinha: "Cozinha",
  caixa: "Caixa",
  entregador: "Entregador",
};

export const Route = createFileRoute("/app/equipe")({ component: Page });

type Member = {
  id: string;
  nome: string | null;
  email: string;
  role: string;
  ativo: boolean;
  ultimo_login: string | null;
};

function Page() {
  const { companyId } = useAuth();
  const qc = useQueryClient();
  const { data = [] } = useQuery<Member[]>({
    queryKey: ["company_user", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_user")
        .select("*")
        .eq("company_id", companyId!);
      if (error) throw error;
      return (data ?? []) as Member[];
    },
  });
  const toggle = useMutation({
    mutationFn: async ({ id, ativo }: { id: string; ativo: boolean }) => {
      const { error } = await supabase
        .from("company_user")
        .update({ ativo })
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["company_user"] }),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("company_user")
        .delete()
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["company_user"] }),
  });

  const ativos = data.filter((m) => m.ativo).length;
  const porRole = (r: string) => data.filter((m) => m.role === r).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Equipe" description={`${data.length} membros · ${ativos} ativos`} />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
        <KpiCard label="Total" value={data.length} />
        <KpiCard label="Admins" value={porRole("admin")} />
        <KpiCard label="Garçons" value={porRole("garcom")} />
        <KpiCard label="Cozinha" value={porRole("cozinha")} />
        <KpiCard label="Caixa" value={porRole("caixa")} />
      </div>

      <Card className="flex items-start gap-3 border-blue-200 bg-blue-50 p-4 text-blue-950">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
        <div>
          <div className="text-sm font-semibold">
            Convites seguros serão ativados pelo administrador
          </div>
          <p className="mt-1 text-xs leading-5 text-blue-800">
            A tela não cria usuários fictícios. Novos acessos só aparecerão aqui depois de um
            convite autenticado.
          </p>
        </div>
      </Card>

      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-3">Nome</th>
              <th className="p-3">E-mail</th>
              <th className="p-3">Cargo</th>
              <th className="p-3">Último acesso</th>
              <th className="p-3">Ativo</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {data.map((m) => (
              <tr key={m.id} className="border-t">
                <td className="p-3 font-medium">{m.nome ?? "—"}</td>
                <td className="p-3 text-muted-foreground">{m.email}</td>
                <td className="p-3">
                  <Badge variant="outline">{ROLE_LABEL[m.role] ?? m.role}</Badge>
                </td>
                <td className="p-3 text-muted-foreground">
                  {m.ultimo_login
                    ? formatDistanceToNow(new Date(m.ultimo_login), {
                        addSuffix: true,
                        locale: ptBR,
                      })
                    : "—"}
                </td>
                <td className="p-3">
                  <Switch
                    checked={m.ativo}
                    onCheckedChange={(v) => toggle.mutate({ id: m.id, ativo: v })}
                  />
                </td>
                <td className="p-3 text-right">
                  <Button size="icon" variant="ghost" onClick={() => del.mutate(m.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            ))}
            {data.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  Nenhum membro autenticado foi vinculado a este restaurante.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
