/* eslint-disable @typescript-eslint/no-explicit-any -- V2.7 integration types follow cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  KeyRound,
  PlayCircle,
  RadioTower,
  RefreshCw,
  Store,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  saveRestaurantIfoodMerchant,
  syncRestaurantIfoodNow,
  testRestaurantIfoodMerchant,
} from "@/lib/ifood.functions";

export const Route = createFileRoute("/app/canais")({ component: ChannelsPage });

function ChannelsPage() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const saveMerchant = useServerFn(saveRestaurantIfoodMerchant);
  const testMerchant = useServerFn(testRestaurantIfoodMerchant);
  const syncNow = useServerFn(syncRestaurantIfoodNow);
  const [merchantId, setMerchantId] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const connection = useQuery({
    queryKey: ["ifood-connection", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("external_channel_connection")
        .select(
          "id,merchant_id,merchant_name,merchant_status,status,credential_verified_at,webhook_verified_at,first_order_at,connected_at,last_event_at,last_sync_at,last_error",
        )
        .eq("company_id", companyId)
        .eq("provider", "ifood")
        .maybeSingle();
      if (error) throw error;
      if (data?.merchant_id) setMerchantId(data.merchant_id);
      return data;
    },
  });
  const events = useQuery({
    queryKey: ["ifood-events", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("external_order_event")
        .select("id,provider_order_id,event_code,processed_at,processing_error,created_at")
        .eq("company_id", companyId)
        .eq("provider", "ifood")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });

  async function prepareConnection() {
    if (!companyId || merchantId.trim().length < 5)
      return toast.error("Informe o merchant ID do iFood.");
    setSaving(true);
    try {
      await saveMerchant({ data: { merchantId: merchantId.trim() } });
      await queryClient.invalidateQueries({ queryKey: ["ifood-connection"] });
      toast.success("Merchant ID salvo. Agora valide o acesso oficial do iFood.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível preparar o iFood.");
    } finally {
      setSaving(false);
    }
  }

  async function validateConnection() {
    if (merchantId.trim().length < 5) return toast.error("Informe o Merchant ID do iFood.");
    setTesting(true);
    try {
      const result = await testMerchant({ data: { merchantId: merchantId.trim() } });
      await queryClient.invalidateQueries({ queryKey: ["ifood-connection"] });
      toast.success(`Acesso confirmado para ${result.merchantName}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível validar o iFood.");
    } finally {
      setTesting(false);
    }
  }

  async function synchronizeNow() {
    setSyncing(true);
    try {
      const result = await syncNow();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ifood-connection"] }),
        queryClient.invalidateQueries({ queryKey: ["ifood-events"] }),
        queryClient.invalidateQueries({ queryKey: ["orders-v2"] }),
      ]);
      toast.success(
        `Sincronização concluída: ${result.imported} importado(s), ${result.updated} atualizado(s).`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível sincronizar o iFood.");
    } finally {
      setSyncing(false);
    }
  }

  const status = connection.data?.status || "disconnected";
  return (
    <div className="space-y-6">
      <PageHeader
        title="Canais e iFood"
        description="Centralize os pedidos externos sem misturar o cardápio próprio"
      />
      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-orange-100 text-orange-700">
              <Store className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-semibold">iFood</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Pedidos entram no mesmo Kanban com a origem identificada.
              </p>
            </div>
          </div>
          <Badge variant={status === "connected" ? "default" : "secondary"}>
            {status === "connected"
              ? "Conectado"
              : status === "homologating"
                ? "Em homologação"
                : status === "configured"
                  ? "Aguardando validação"
                  : status === "error"
                    ? "Erro na conexão"
                    : "Desconectado"}
          </Badge>
        </div>
        <div className="mt-5 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-950">
          A integração usa a aplicação centralizada do aluno. Configure as credenciais no
          SuperAdmin, autorize esta loja no Portal do Desenvolvedor e valide o acesso abaixo. O selo
          “Conectado” só aparece depois que um pedido de teste é processado.
        </div>
        <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_auto_auto] lg:items-end">
          <div>
            <Label>Merchant ID da loja</Label>
            <Input
              value={merchantId}
              onChange={(event) => setMerchantId(event.target.value)}
              placeholder="ID exibido no Portal do Desenvolvedor iFood"
            />
          </div>
          <Button disabled={saving} onClick={() => void prepareConnection()}>
            {saving ? "Salvando…" : "Preparar homologação"}
          </Button>
          <Button
            variant="outline"
            disabled={testing || !connection.data?.merchant_id}
            onClick={() => void validateConnection()}
          >
            <KeyRound className="mr-2 h-4 w-4" />
            {testing ? "Validando…" : "Validar acesso"}
          </Button>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Merchant ID salvo", Boolean(connection.data?.merchant_id)],
            ["Credenciais e permissão validadas", Boolean(connection.data?.credential_verified_at)],
            ["Webhook assinado recebido", Boolean(connection.data?.webhook_verified_at)],
            ["Pedido de teste processado", Boolean(connection.data?.first_order_at)],
          ].map(([step, done]) => {
            return (
              <div key={String(step)} className="flex gap-2 rounded-xl border p-3 text-sm">
                {done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <CircleAlert className="h-4 w-4 text-amber-600" />
                )}{" "}
                {String(step)}
              </div>
            );
          })}
        </div>
        <div className="mt-5 flex flex-col gap-3 rounded-xl border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm">
            <div className="font-semibold">
              {connection.data?.merchant_name || "Loja ainda não validada"}
            </div>
            <div className="text-xs text-muted-foreground">
              Última sincronização:{" "}
              {connection.data?.last_sync_at
                ? new Date(connection.data.last_sync_at).toLocaleString("pt-BR")
                : "—"}
            </div>
            {connection.data?.last_error && (
              <div className="mt-1 text-xs text-red-600">{connection.data.last_error}</div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <a href="https://developer.ifood.com.br/" target="_blank" rel="noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" /> Portal iFood
              </a>
            </Button>
            <Button
              size="sm"
              disabled={syncing || !connection.data?.credential_verified_at}
              onClick={() => void synchronizeNow()}
            >
              <PlayCircle className="mr-2 h-4 w-4" />
              {syncing ? "Sincronizando…" : "Sincronizar agora"}
            </Button>
          </div>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b p-5">
          <div>
            <h2 className="font-semibold">Eventos recentes</h2>
            <p className="text-sm text-muted-foreground">Inbox idempotente por event ID.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => void events.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar
          </Button>
        </div>
        <div className="divide-y">
          {(events.data ?? []).map((event: any) => (
            <div key={event.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <RadioTower className="h-4 w-4 text-orange-600" />
              <span className="font-semibold">{event.event_code}</span>
              <span className="text-muted-foreground">Pedido {event.provider_order_id || "—"}</span>
              <Badge
                variant={
                  event.processed_at
                    ? "default"
                    : event.processing_error
                      ? "destructive"
                      : "secondary"
                }
              >
                {event.processed_at ? "Processado" : event.processing_error ? "Erro" : "Na fila"}
              </Badge>
              <span className="ml-auto text-xs text-muted-foreground">
                {new Date(event.created_at).toLocaleString("pt-BR")}
              </span>
            </div>
          ))}
          {!events.data?.length && (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Nenhum evento recebido. Isso é esperado antes da homologação.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
