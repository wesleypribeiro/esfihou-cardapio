/* eslint-disable @typescript-eslint/no-explicit-any -- New migration types are regenerated after cloud apply. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  checkRestaurantWhatsapp,
  connectRestaurantWhatsapp,
  disconnectRestaurantWhatsapp,
  markRestaurantConversationRead,
  saveRestaurantWhatsappSettings,
  saveRestaurantContactDetails,
  sendRestaurantWhatsappMessage,
  setRestaurantContactAutomation,
  setRestaurantConversationStatus,
} from "@/lib/whatsapp.functions";
import { retryRestaurantOrderWhatsapp } from "@/lib/order.functions";
import { DEFAULT_ORDER_STATUS_TEMPLATES } from "@/lib/whatsapp-automation";
import {
  Archive,
  Bot,
  CheckCircle2,
  CheckCheck,
  CircleAlert,
  Inbox,
  Loader2,
  MessageCircle,
  Power,
  QrCode,
  RefreshCw,
  Send,
  Search,
  Smartphone,
  Tags,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/app/whatsapp")({ component: WhatsappPage });

type ConnectionStatus = "disconnected" | "connecting" | "connected";
type Contact = {
  phone_number: string;
  contact_name: string | null;
  human_handoff: boolean;
  opted_out: boolean;
  last_inbound_at: string | null;
  last_message_at: string | null;
  unread_count: number;
  conversation_status: "open" | "closed";
  contact_notes: string | null;
  tags: string[];
  transactional_opt_in: boolean;
};
type Message = {
  id: string;
  direction: "inbound" | "outbound";
  author: "contact" | "automation" | "human";
  body: string;
  created_at: string;
  delivery_status: "received" | "queued" | "sent" | "delivered" | "read" | "failed";
};
type Notification = {
  id: string;
  order_id: string;
  order_status: string;
  phone_number: string;
  status: "queued" | "sent" | "delivered" | "read" | "failed" | "skipped";
  attempts: number;
  last_error: string | null;
  created_at: string;
};

function WhatsappPage() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const connect = useServerFn(connectRestaurantWhatsapp);
  const check = useServerFn(checkRestaurantWhatsapp);
  const disconnect = useServerFn(disconnectRestaurantWhatsapp);
  const saveSettings = useServerFn(saveRestaurantWhatsappSettings);
  const sendMessage = useServerFn(sendRestaurantWhatsappMessage);
  const setContactAutomation = useServerFn(setRestaurantContactAutomation);
  const markRead = useServerFn(markRestaurantConversationRead);
  const setConversationStatus = useServerFn(setRestaurantConversationStatus);
  const saveContactDetails = useServerFn(saveRestaurantContactDetails);
  const retryOrderWhatsapp = useServerFn(retryRestaurantOrderWhatsapp);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [phoneNumber, setPhoneNumber] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(true);
  const [aiOrderingEnabled, setAiOrderingEnabled] = useState(false);
  const [recoveryEnabled, setRecoveryEnabled] = useState(false);
  const [recoveryDelayMinutes, setRecoveryDelayMinutes] = useState(45);
  const [recoveryMessage, setRecoveryMessage] = useState(
    "Oi, {cliente}! Seu carrinho no {restaurante} ficou salvo. Continue por aqui: {link}",
  );
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [statusNotificationsEnabled, setStatusNotificationsEnabled] = useState(true);
  const [statusTemplates, setStatusTemplates] = useState<Record<string, string>>(
    DEFAULT_ORDER_STATUS_TEMPLATES,
  );
  const [busy, setBusy] = useState(false);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [contactFilter, setContactFilter] = useState<"open" | "unread" | "human" | "closed">(
    "open",
  );
  const [contactNotes, setContactNotes] = useState("");
  const [contactTags, setContactTags] = useState("");
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  const { data: contacts = [] } = useQuery({
    queryKey: ["whatsapp-contacts", companyId],
    enabled: !!companyId && status === "connected",
    refetchInterval: 8_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_contact_state")
        .select(
          "phone_number,contact_name,human_handoff,opted_out,last_inbound_at,last_message_at,unread_count,conversation_status,contact_notes,tags,transactional_opt_in",
        )
        .eq("company_id", companyId)
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as Contact[];
    },
  });
  const normalizedContactSearch = contactSearch.trim().toLocaleLowerCase("pt-BR");
  const filteredContacts = contacts.filter((contact) => {
    const matchesSearch =
      !normalizedContactSearch ||
      `${contact.contact_name || ""} ${contact.phone_number} ${(contact.tags || []).join(" ")}`
        .toLocaleLowerCase("pt-BR")
        .includes(normalizedContactSearch);
    const matchesFilter =
      contactFilter === "unread"
        ? contact.unread_count > 0
        : contactFilter === "human"
          ? contact.human_handoff && contact.conversation_status === "open"
          : contact.conversation_status === contactFilter;
    return matchesSearch && matchesFilter;
  });
  const activePhone = selectedPhone || filteredContacts[0]?.phone_number || null;
  const activeContact = contacts.find((contact) => contact.phone_number === activePhone) ?? null;
  const { data: messages = [] } = useQuery({
    queryKey: ["whatsapp-messages", companyId, activePhone],
    enabled: !!companyId && !!activePhone,
    refetchInterval: 5_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_message")
        .select("id,direction,author,body,created_at,delivery_status")
        .eq("company_id", companyId)
        .eq("phone_number", activePhone)
        .order("created_at", { ascending: true })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as Message[];
    },
  });
  const { data: notifications = [] } = useQuery({
    queryKey: ["whatsapp-order-notifications", companyId],
    enabled: !!companyId,
    refetchInterval: 8_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_order_notification")
        .select("id,order_id,order_status,phone_number,status,attempts,last_error,created_at")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as Notification[];
    },
  });

  const stopPolling = () => {
    if (poll.current) clearInterval(poll.current);
    poll.current = null;
  };

  const refresh = async (silent = false) => {
    try {
      const result = await check();
      setStatus(result.status as ConnectionStatus);
      setPhoneNumber(result.phoneNumber ?? null);
      setAutoReplyEnabled(result.autoReplyEnabled ?? true);
      setAiOrderingEnabled(result.aiOrderingEnabled ?? false);
      setRecoveryEnabled(result.recoveryEnabled ?? false);
      setRecoveryDelayMinutes(result.recoveryDelayMinutes ?? 45);
      setRecoveryMessage(
        result.recoveryMessage ??
          "Oi, {cliente}! Seu carrinho no {restaurante} ficou salvo. Continue por aqui: {link}",
      );
      setWelcomeMessage(result.welcomeMessage ?? "");
      setStatusNotificationsEnabled(result.statusNotificationsEnabled ?? true);
      setStatusTemplates({
        ...DEFAULT_ORDER_STATUS_TEMPLATES,
        ...((result.statusTemplates ?? {}) as Record<string, string>),
      });
      if (result.status === "connected") {
        setQrCode(null);
        stopPolling();
        if (!silent) toast.success("WhatsApp conectado.");
      }
    } catch (error) {
      if (!silent)
        toast.error(
          error instanceof Error ? error.message : "Não foi possível consultar o WhatsApp.",
        );
    }
  };

  const startPolling = () => {
    stopPolling();
    poll.current = setInterval(() => void refresh(true), 5000);
  };

  useEffect(() => {
    void refresh(true);
    return stopPolling;
    // Intentionally run once: polling owns subsequent refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setContactNotes(activeContact?.contact_notes ?? "");
    setContactTags((activeContact?.tags ?? []).join(", "));
    if (activeContact && activeContact.unread_count > 0) {
      void markRead({ data: { phoneNumber: activeContact.phone_number } }).then(() =>
        queryClient.invalidateQueries({ queryKey: ["whatsapp-contacts"] }),
      );
    }
    // Contact data is intentionally reloaded only when the active conversation or unread count changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeContact?.phone_number, activeContact?.unread_count]);

  const handleConnect = async () => {
    setBusy(true);
    setQrCode(null);
    try {
      const result = await connect();
      setStatus(result.status as ConnectionStatus);
      setPhoneNumber(result.phoneNumber ?? null);
      setQrCode(result.qrBase64 ?? null);
      if (result.status === "connected") toast.success("O WhatsApp já está conectado.");
      else {
        toast.message("QR Code pronto. Escaneie no WhatsApp do restaurante.");
        startPolling();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o QR Code.");
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnect();
      stopPolling();
      setStatus("disconnected");
      setPhoneNumber(null);
      setQrCode(null);
      toast.success("WhatsApp desconectado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível desconectar.");
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      await saveSettings({
        data: {
          autoReplyEnabled,
          aiOrderingEnabled,
          recoveryEnabled,
          recoveryDelayMinutes,
          recoveryMessage,
          welcomeMessage,
          statusNotificationsEnabled,
          statusTemplates: statusTemplates as typeof DEFAULT_ORDER_STATUS_TEMPLATES,
        },
      });
      toast.success("Configurações e mensagens salvas.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    if (!activePhone || !reply.trim()) return;
    setBusy(true);
    try {
      const result = await sendMessage({ data: { phoneNumber: activePhone, body: reply } });
      setReply("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["whatsapp-messages"] }),
        queryClient.invalidateQueries({ queryKey: ["whatsapp-contacts"] }),
      ]);
      if (result.recorded) toast.success("Mensagem enviada.");
      else {
        toast.warning(
          "Mensagem enviada pelo WhatsApp, mas o histórico não pôde ser salvo. Não reenvie automaticamente.",
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar.");
    } finally {
      setBusy(false);
    }
  };

  const toggleContactAutomation = async () => {
    if (!activeContact) return;
    setBusy(true);
    try {
      await setContactAutomation({
        data: {
          phoneNumber: activeContact.phone_number,
          enabled: activeContact.human_handoff,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["whatsapp-contacts"] });
      toast.success(
        activeContact.human_handoff ? "Automação retomada." : "Atendimento humano ativado.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível alterar o atendimento.",
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleConversationStatus = async () => {
    if (!activeContact) return;
    setBusy(true);
    try {
      const nextStatus = activeContact.conversation_status === "open" ? "closed" : "open";
      await setConversationStatus({
        data: { phoneNumber: activeContact.phone_number, status: nextStatus },
      });
      await queryClient.invalidateQueries({ queryKey: ["whatsapp-contacts"] });
      toast.success(nextStatus === "closed" ? "Conversa arquivada." : "Conversa reaberta.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível atualizar a conversa.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveContact = async () => {
    if (!activeContact) return;
    setBusy(true);
    try {
      await saveContactDetails({
        data: {
          phoneNumber: activeContact.phone_number,
          notes: contactNotes,
          tags: contactTags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["whatsapp-contacts"] });
      toast.success("Dados do contato salvos.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o contato.");
    } finally {
      setBusy(false);
    }
  };

  const handleRetryNotification = async (orderId: string) => {
    setBusy(true);
    try {
      await retryOrderWhatsapp({ data: { orderId } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["whatsapp-order-notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["whatsapp-messages"] }),
      ]);
      toast.success("Aviso reenviado pelo WhatsApp.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível reenviar o aviso.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp do restaurante"
        description="Conecte o número por QR Code e leve o cliente do WhatsApp ao cardápio próprio."
      />

      <div className="grid gap-6 xl:grid-cols-[1.1fr_.9fr]">
        <Card className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
                <Smartphone className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm text-muted-foreground">Conexão deste restaurante</div>
                <div className="mt-1 flex items-center gap-2">
                  {status === "connected" ? (
                    <Badge className="bg-emerald-600">Conectado</Badge>
                  ) : status === "connecting" ? (
                    <Badge variant="secondary">Aguardando leitura</Badge>
                  ) : (
                    <Badge variant="outline">Desconectado</Badge>
                  )}
                  {phoneNumber && <span className="text-sm font-medium">{phoneNumber}</span>}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void refresh()}>
                <RefreshCw className="mr-2 h-4 w-4" /> Atualizar
              </Button>
              {status === "connected" ? (
                <Button variant="destructive" size="sm" disabled={busy} onClick={handleDisconnect}>
                  <Power className="mr-2 h-4 w-4" /> Desconectar
                </Button>
              ) : (
                <Button size="sm" disabled={busy} onClick={handleConnect}>
                  {busy ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <QrCode className="mr-2 h-4 w-4" />
                  )}
                  {qrCode ? "Gerar novo QR" : "Conectar por QR"}
                </Button>
              )}
            </div>
          </div>

          {qrCode ? (
            <div className="mt-8 grid items-center gap-6 md:grid-cols-2">
              <div className="mx-auto w-fit rounded-2xl border bg-white p-4 shadow-sm">
                <img
                  src={qrCode}
                  alt="QR Code para conectar o WhatsApp"
                  className="h-64 w-64 object-contain"
                />
              </div>
              <div>
                <h2 className="font-semibold">Escaneie no celular do restaurante</h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
                  <li>Abra o WhatsApp no celular.</li>
                  <li>
                    Entre em <strong>Aparelhos conectados</strong>.
                  </li>
                  <li>
                    Toque em <strong>Conectar um aparelho</strong>.
                  </li>
                  <li>Aponte a câmera para este QR Code.</li>
                </ol>
                <p className="mt-4 text-xs text-muted-foreground">
                  A tela verifica a conexão automaticamente a cada 5 segundos.
                </p>
              </div>
            </div>
          ) : status === "connected" ? (
            <div className="mt-8 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <div className="font-semibold">Número pronto para atender</div>
                <p className="mt-1 text-sm">
                  Mensagens recebidas podem enviar o cardápio, consultar o último pedido ou chamar
                  uma pessoa.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-8 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Clique em <strong>Conectar por QR</strong> para parear o WhatsApp deste restaurante.
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Bot className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-semibold">Atendimento automático</h2>
              <p className="text-sm text-muted-foreground">
                Regras simples, sem depender de IA externa.
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label htmlFor="auto-reply">Responder automaticamente</Label>
              <p className="text-xs text-muted-foreground">
                Cardápio, status do pedido e transferência para humano.
              </p>
            </div>
            <Switch
              id="auto-reply"
              checked={autoReplyEnabled}
              onCheckedChange={setAutoReplyEnabled}
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-4 rounded-lg border border-violet-200 bg-violet-50/60 p-3">
            <div>
              <Label htmlFor="ai-ordering">Pedidos conversacionais com IA</Label>
              <p className="text-xs text-muted-foreground">
                Entende texto livre, monta carrinho e confirma pagamento na entrega. O SuperAdmin
                precisa liberar a IA e configurar o secret no Lovable.
              </p>
            </div>
            <Switch
              id="ai-ordering"
              checked={aiOrderingEnabled}
              onCheckedChange={setAiOrderingEnabled}
            />
          </div>

          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="cart-recovery">Recuperar carrinho abandonado</Label>
                <p className="text-xs text-muted-foreground">
                  Só envia para quem informou telefone e autorizou mensagens no checkout.
                </p>
              </div>
              <Switch
                id="cart-recovery"
                checked={recoveryEnabled}
                onCheckedChange={setRecoveryEnabled}
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[150px_1fr]">
              <div>
                <Label htmlFor="recovery-delay">Aguardar (minutos)</Label>
                <Input
                  id="recovery-delay"
                  type="number"
                  min={15}
                  max={10080}
                  disabled={!recoveryEnabled}
                  value={recoveryDelayMinutes}
                  onChange={(event) => setRecoveryDelayMinutes(Number(event.target.value))}
                />
              </div>
              <div>
                <Label htmlFor="recovery-message">Mensagem</Label>
                <Textarea
                  id="recovery-message"
                  rows={3}
                  maxLength={1000}
                  disabled={!recoveryEnabled}
                  value={recoveryMessage}
                  onChange={(event) => setRecoveryMessage(event.target.value)}
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Variáveis: {"{cliente}"}, {"{restaurante}"} e {"{link}"}.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <Label htmlFor="welcome">Mensagem inicial personalizada</Label>
            <Textarea
              id="welcome"
              rows={5}
              maxLength={500}
              value={welcomeMessage}
              onChange={(event) => setWelcomeMessage(event.target.value)}
              placeholder="Deixe vazio para usar a mensagem padrão com o link do cardápio."
            />
            <p className="text-xs text-muted-foreground">
              O link do cardápio é incluído automaticamente na mensagem padrão.
            </p>
          </div>

          <div className="mt-5 border-t pt-5">
            <div className="flex items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
              <div>
                <Label htmlFor="status-notifications">Avisar mudanças do pedido</Label>
                <p className="text-xs text-muted-foreground">
                  Envia pelo número conectado quando o cliente autorizar no checkout.
                </p>
              </div>
              <Switch
                id="status-notifications"
                checked={statusNotificationsEnabled}
                onCheckedChange={setStatusNotificationsEnabled}
              />
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold">Mensagens por etapa</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Variáveis: {"{cliente}"}, {"{pedido}"}, {"{restaurante}"}, {"{status}"} e{" "}
                  {"{link}"}.
                </p>
              </div>
              {[
                ["novo", "Pedido recebido"],
                ["preparo", "Em preparo"],
                ["pronto", "Pedido pronto"],
                ["saiu", "Saiu para entrega"],
                ["entregue", "Entregue"],
                ["cancelado", "Cancelado"],
              ].map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <Label htmlFor={`template-${key}`} className="text-xs">
                    {label}
                  </Label>
                  <Textarea
                    id={`template-${key}`}
                    rows={2}
                    maxLength={1000}
                    disabled={!statusNotificationsEnabled}
                    value={statusTemplates[key] ?? ""}
                    onChange={(event) =>
                      setStatusTemplates((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          <Button className="mt-5 w-full" disabled={busy} onClick={handleSave}>
            Salvar automação
          </Button>
        </Card>
      </div>

      {status === "connected" && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b p-5">
            <div className="flex items-center gap-3">
              <MessageCircle className="h-5 w-5 text-primary" />
              <div>
                <h2 className="font-semibold">Conversas recentes</h2>
                <p className="text-sm text-muted-foreground">
                  Assuma o atendimento quando o cliente pedir uma pessoa.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">
                {contacts.filter((contact) => contact.unread_count > 0).length} não lidas
              </Badge>
              <Badge variant="outline">{contacts.length} contatos</Badge>
            </div>
          </div>

          <div className="grid min-h-[620px] lg:grid-cols-[300px_1fr]">
            <div className="border-r">
              <div className="space-y-3 border-b p-3">
                <label className="relative block">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={contactSearch}
                    onChange={(event) => setContactSearch(event.target.value)}
                    placeholder="Buscar conversa"
                    className="pl-9"
                  />
                </label>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1 text-[10px] font-semibold">
                  {[
                    ["open", "Abertas"],
                    ["unread", "Não lidas"],
                    ["human", "Humano"],
                    ["closed", "Fechadas"],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setContactFilter(value as typeof contactFilter);
                        setSelectedPhone(null);
                      }}
                      className={`rounded-md px-1.5 py-2 transition ${contactFilter === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {filteredContacts.map((contact) => (
                <button
                  key={contact.phone_number}
                  type="button"
                  className={`w-full border-b p-4 text-left transition hover:bg-muted/50 ${activePhone === contact.phone_number ? "bg-muted" : ""}`}
                  onClick={() => setSelectedPhone(contact.phone_number)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">
                      {contact.contact_name || contact.phone_number}
                    </span>
                    <span className="flex items-center gap-2">
                      {contact.unread_count > 0 && (
                        <Badge className="h-5 min-w-5 justify-center rounded-full px-1.5 text-[10px]">
                          {contact.unread_count}
                        </Badge>
                      )}
                      {contact.human_handoff ? (
                        <UserRound className="h-4 w-4 text-amber-600" />
                      ) : (
                        <Bot className="h-4 w-4 text-primary" />
                      )}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">{contact.phone_number}</div>
                  {!!contact.tags?.length && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {contact.tags.slice(0, 2).map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-[9px]">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {contact.opted_out && (
                    <Badge variant="outline" className="mt-2 text-[10px]">
                      Sem automação
                    </Badge>
                  )}
                </button>
              ))}
              {filteredContacts.length === 0 && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  Nenhuma conversa neste filtro.
                </p>
              )}
            </div>

            <div className="flex min-w-0 flex-col">
              {activeContact ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
                    <div>
                      <div className="font-semibold">
                        {activeContact.contact_name || activeContact.phone_number}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-[10px]">
                          {activeContact.human_handoff ? "Atendimento humano" : "Automação ativa"}
                        </Badge>
                        {activeContact.transactional_opt_in && (
                          <Badge className="bg-emerald-600 text-[10px]">Avisos autorizados</Badge>
                        )}
                        {activeContact.opted_out && (
                          <Badge variant="destructive" className="text-[10px]">
                            Sem mensagens
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy || activeContact.opted_out}
                        onClick={toggleContactAutomation}
                      >
                        {activeContact.human_handoff ? (
                          <Bot className="mr-2 h-4 w-4" />
                        ) : (
                          <UserRound className="mr-2 h-4 w-4" />
                        )}
                        {activeContact.human_handoff ? "Retomar automação" : "Assumir"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={toggleConversationStatus}
                      >
                        {activeContact.conversation_status === "open" ? (
                          <Archive className="mr-2 h-4 w-4" />
                        ) : (
                          <Inbox className="mr-2 h-4 w-4" />
                        )}
                        {activeContact.conversation_status === "open" ? "Arquivar" : "Reabrir"}
                      </Button>
                    </div>
                  </div>
                  <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-4">
                    {messages.map((message) => (
                      <div
                        key={message.id}
                        className={`flex ${message.direction === "outbound" ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2 text-sm ${message.direction === "outbound" ? "bg-primary text-primary-foreground" : "border bg-background"}`}
                        >
                          <p className="whitespace-pre-wrap">{message.body}</p>
                          <div
                            className={`mt-1 text-[10px] ${message.direction === "outbound" ? "text-primary-foreground/70" : "text-muted-foreground"}`}
                          >
                            {message.author === "automation"
                              ? "Automação · "
                              : message.author === "human"
                                ? "Equipe · "
                                : ""}
                            {new Date(message.created_at).toLocaleTimeString("pt-BR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                            {message.direction === "outbound" && (
                              <span className="ml-1 inline-flex align-middle">
                                {message.delivery_status === "read" ? (
                                  <CheckCheck className="h-3 w-3 text-sky-300" />
                                ) : message.delivery_status === "failed" ? (
                                  <CircleAlert className="h-3 w-3" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 border-t p-4">
                    <Input
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) void handleSend();
                      }}
                      placeholder="Responder como equipe…"
                      disabled={activeContact.opted_out}
                    />
                    <Button
                      size="icon"
                      disabled={busy || !reply.trim() || activeContact.opted_out}
                      onClick={handleSend}
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="grid gap-3 border-t bg-muted/20 p-4 md:grid-cols-[1fr_1.35fr_auto] md:items-end">
                    <div className="space-y-1">
                      <Label htmlFor="contact-tags" className="flex items-center gap-1.5 text-xs">
                        <Tags className="h-3.5 w-3.5" /> Etiquetas
                      </Label>
                      <Input
                        id="contact-tags"
                        value={contactTags}
                        onChange={(event) => setContactTags(event.target.value)}
                        placeholder="vip, reclamação, retorno"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="contact-notes" className="text-xs">
                        Nota interna
                      </Label>
                      <Input
                        id="contact-notes"
                        value={contactNotes}
                        onChange={(event) => setContactNotes(event.target.value)}
                        placeholder="Visível somente para a equipe"
                      />
                    </div>
                    <Button variant="secondary" disabled={busy} onClick={handleSaveContact}>
                      Salvar contato
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
                  Selecione uma conversa.
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
          <div>
            <h2 className="font-semibold">Avisos dos pedidos</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Rastreamento das mensagens automáticas, tentativas e falhas dos últimos pedidos.
            </p>
          </div>
          <div className="flex gap-2">
            <Badge className="bg-emerald-600">
              {
                notifications.filter((item) => ["sent", "delivered", "read"].includes(item.status))
                  .length
              }{" "}
              enviados
            </Badge>
            <Badge variant="destructive">
              {notifications.filter((item) => item.status === "failed").length} falhas
            </Badge>
          </div>
        </div>
        <div className="divide-y">
          {notifications.map((notification) => (
            <div key={notification.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <span
                className={`grid h-9 w-9 place-items-center rounded-full ${
                  notification.status === "failed"
                    ? "bg-red-100 text-red-700"
                    : notification.status === "read"
                      ? "bg-sky-100 text-sky-700"
                      : "bg-emerald-100 text-emerald-700"
                }`}
              >
                {notification.status === "failed" ? (
                  <CircleAlert className="h-4 w-4" />
                ) : notification.status === "read" ? (
                  <CheckCheck className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Pedido #{notification.order_id.slice(0, 8).toUpperCase()} ·{" "}
                  {notification.order_status}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {notification.phone_number} · {notification.status} · {notification.attempts}{" "}
                  tentativa(s)
                  {notification.last_error ? ` · ${notification.last_error}` : ""}
                </p>
              </div>
              {notification.status === "failed" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleRetryNotification(notification.order_id)}
                >
                  <RefreshCw className="mr-2 h-3.5 w-3.5" /> Reenviar
                </Button>
              )}
            </div>
          ))}
          {notifications.length === 0 && (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Os avisos aparecerão quando clientes autorizarem o WhatsApp no checkout.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
