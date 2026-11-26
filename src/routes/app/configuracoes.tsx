/* eslint-disable @typescript-eslint/no-explicit-any -- Growth fields are added by the isolated migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Download, ExternalLink, QrCode, Upload } from "lucide-react";
import { brl } from "@/lib/format";
import {
  formatBrazilPhone,
  formatCnpj,
  isValidBrazilPhone,
  isValidEmail,
  normalizeBrazilPhone,
  normalizeEmail,
} from "@/lib/input-format";
import { toast } from "sonner";
import QRCode from "qrcode";
import { BASE_PATH, caminho } from "@/lib/base-path";

export const Route = createFileRoute("/app/configuracoes")({ component: Config });

const DAYS: { key: string; label: string }[] = [
  { key: "seg", label: "Segunda" },
  { key: "ter", label: "Terça" },
  { key: "qua", label: "Quarta" },
  { key: "qui", label: "Quinta" },
  { key: "sex", label: "Sexta" },
  { key: "sab", label: "Sábado" },
  { key: "dom", label: "Domingo" },
];

function Config() {
  const { companyId, membership, refresh } = useAuth();
  const [form, setForm] = useState({
    name: "",
    slug: "",
    cnpj: "",
    telefone: "",
    whatsapp: "",
    email: "",
    cor_primaria: "#EF4444",
    cor_secundaria: "#18181B",
    cor_destaque: "#F59E0B",
    descricao_curta: "",
    logo_url: "",
    endereco: { street: "", number: "", neighborhood: "", city: "", state: "", zip: "" },
    delivery_fee: 0,
    min_order: 0,
    menu_banner_text: "",
    menu_banner_url: "",
    satisfaction_enabled: true,
    payment_methods: {
      cash: true,
      credit_card: true,
      debit_card: true,
      pix_at_counter: false,
    },
    service_modes: { delivery: true, pickup: true, dine_in: true, counter: true },
    operation_settings: {
      default_prep_minutes: 30,
      accept_scheduled_orders: true,
      require_table_guests: false,
    },
  });
  const [hours, setHours] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const publicUrl =
    typeof window !== "undefined" ? `${window.location.origin}${BASE_PATH}/pedir/${form.slug}` : "";

  useEffect(() => {
    if (!companyId) return;
    (supabase as any)
      .from("company")
      .select("*")
      .eq("id", companyId)
      .single()
      .then(({ data }: { data: any }) => {
        if (!data) return;
        setForm({
          name: data.name,
          slug: data.slug,
          cnpj: formatCnpj(data.cnpj ?? ""),
          telefone: formatBrazilPhone(data.telefone ?? ""),
          whatsapp: formatBrazilPhone(data.whatsapp ?? ""),
          email: data.email ?? "",
          cor_primaria: data.cor_primaria,
          cor_secundaria: data.cor_secundaria ?? "#18181B",
          cor_destaque: data.cor_destaque ?? "#F59E0B",
          descricao_curta: data.descricao_curta ?? "",
          logo_url: data.logo_url ?? "",
          endereco: {
            street: data.endereco?.street ?? data.endereco?.rua ?? "",
            number: data.endereco?.number ?? "",
            neighborhood: data.endereco?.neighborhood ?? data.endereco?.bairro ?? "",
            city: data.endereco?.city ?? data.endereco?.cidade ?? "",
            state: data.endereco?.state ?? data.endereco?.uf ?? "",
            zip: data.endereco?.zip ?? data.endereco?.cep ?? "",
          },
          delivery_fee: Number(data.delivery_fee ?? 0),
          min_order: Number(data.min_order ?? 0),
          menu_banner_text: data.menu_banner_text ?? "",
          menu_banner_url: data.menu_banner_url ?? "",
          satisfaction_enabled: data.satisfaction_enabled ?? true,
          payment_methods: {
            cash: data.payment_methods?.cash ?? true,
            credit_card: data.payment_methods?.credit_card ?? true,
            debit_card: data.payment_methods?.debit_card ?? true,
            pix_at_counter: data.payment_methods?.pix_at_counter ?? false,
          },
          service_modes: {
            delivery: data.service_modes?.delivery ?? true,
            pickup: data.service_modes?.pickup ?? true,
            dine_in: data.service_modes?.dine_in ?? true,
            counter: data.service_modes?.counter ?? true,
          },
          operation_settings: {
            default_prep_minutes: Number(data.operation_settings?.default_prep_minutes ?? 30),
            accept_scheduled_orders: data.operation_settings?.accept_scheduled_orders ?? true,
            require_table_guests: data.operation_settings?.require_table_guests ?? false,
          },
        });
        setHours((data.business_hours ?? {}) as Record<string, string>);
      });
  }, [companyId]);

  useEffect(() => {
    if (!publicUrl || !form.slug) return setQrDataUrl("");
    let active = true;
    void QRCode.toDataURL(publicUrl, {
      width: 720,
      margin: 2,
      color: { dark: "#111827", light: "#ffffff" },
      errorCorrectionLevel: "H",
    }).then((value) => active && setQrDataUrl(value));
    return () => {
      active = false;
    };
  }, [form.slug, publicUrl]);

  const save = async () => {
    if (!companyId) return;
    const normalizedSlug = form.slug.trim().toLowerCase();
    if (form.name.trim().length < 2 || form.name.trim().length > 120)
      return toast.error("Informe um nome válido para o restaurante.");
    if (!/^[a-z0-9-]{2,80}$/.test(normalizedSlug))
      return toast.error("O link deve usar apenas letras minúsculas, números e hífen.");
    if (form.email && !isValidEmail(form.email)) return toast.error("Informe um e-mail válido.");
    if (form.telefone && !isValidBrazilPhone(form.telefone))
      return toast.error("Informe um telefone válido com DDD.");
    if (form.whatsapp && !isValidBrazilPhone(form.whatsapp))
      return toast.error("Informe um WhatsApp válido com DDD.");
    if (!Number.isFinite(form.delivery_fee) || form.delivery_fee < 0)
      return toast.error("Informe uma taxa de entrega válida.");
    if (!Number.isFinite(form.min_order) || form.min_order < 0)
      return toast.error("Informe um pedido mínimo válido.");
    if (
      ![form.cor_primaria, form.cor_secundaria, form.cor_destaque].every((color) =>
        /^#[0-9A-Fa-f]{6}$/.test(color),
      )
    )
      return toast.error("Use cores válidas no formato hexadecimal.");
    if (form.descricao_curta.trim() && form.descricao_curta.trim().length > 180)
      return toast.error("A descrição curta deve ter até 180 caracteres.");
    if (!Object.values(form.service_modes).some(Boolean))
      return toast.error("Ative pelo menos um canal de atendimento.");
    if (!Object.values(form.payment_methods).some(Boolean))
      return toast.error("Ative pelo menos uma forma de pagamento.");
    const bannerText = form.menu_banner_text.trim();
    if (bannerText && (bannerText.length < 2 || bannerText.length > 140))
      return toast.error("O texto do banner deve ter entre 2 e 140 caracteres.");
    const { error } = await (supabase as any)
      .from("company")
      .update({
        ...form,
        name: form.name.trim(),
        slug: normalizedSlug,
        email: form.email ? normalizeEmail(form.email) : null,
        telefone: form.telefone ? normalizeBrazilPhone(form.telefone) : null,
        whatsapp: form.whatsapp ? normalizeBrazilPhone(form.whatsapp) : null,
        descricao_curta: form.descricao_curta.trim() || null,
        menu_banner_text: bannerText || null,
        menu_banner_url: form.menu_banner_url || null,
        business_hours: hours,
      })
      .eq("id", companyId);
    if (error) return toast.error(error.message);
    await refresh();
    toast.success("Configurações salvas");
  };

  const uploadImage = async (file: File, target: "logo" | "banner") => {
    if (!companyId) return;
    if (!file.type.startsWith("image/")) return toast.error("Escolha um arquivo de imagem.");
    if (file.size > 5 * 1024 * 1024) return toast.error("A imagem deve ter no máximo 5 MB.");
    setUploading(true);
    const path = `${companyId}/${target}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;
    const { error } = await supabase.storage
      .from("tenant-assets")
      .upload(path, file, { upsert: true });
    setUploading(false);
    if (error) return toast.error(error.message);
    const { data: pub } = supabase.storage.from("tenant-assets").getPublicUrl(path);
    setForm((current) =>
      target === "logo"
        ? { ...current, logo_url: pub.publicUrl }
        : { ...current, menu_banner_url: pub.publicUrl },
    );
    toast.success("Imagem enviada — clique em Salvar");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
        description="Dados do restaurante, branding, entrega, horários e cobrança"
      />
      <Tabs defaultValue="restaurante">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="restaurante">Restaurante</TabsTrigger>
          <TabsTrigger value="aparencia">Aparência</TabsTrigger>
          <TabsTrigger value="atendimento">Atendimento</TabsTrigger>
          <TabsTrigger value="entrega">Entrega</TabsTrigger>
          <TabsTrigger value="horarios">Horários</TabsTrigger>
          <TabsTrigger value="link">Link público</TabsTrigger>
          <TabsTrigger value="experiencia">Experiência</TabsTrigger>
          <TabsTrigger value="cobranca">Cobrança</TabsTrigger>
        </TabsList>

        <TabsContent value="restaurante">
          <Card className="p-5 space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <Label>Nome</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  autoComplete="organization"
                />
              </div>
              <div>
                <Label>CNPJ</Label>
                <Input
                  value={form.cnpj}
                  onChange={(e) => setForm({ ...form, cnpj: formatCnpj(e.target.value) })}
                  inputMode="numeric"
                  placeholder="00.000.000/0000-00"
                  maxLength={18}
                />
              </div>
              <div>
                <Label>E-mail</Label>
                <Input
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="contato@restaurante.com"
                />
              </div>
              <div>
                <Label>Telefone</Label>
                <Input
                  value={form.telefone}
                  onChange={(e) =>
                    setForm({ ...form, telefone: formatBrazilPhone(e.target.value) })
                  }
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(11) 99999-9999"
                  maxLength={15}
                />
              </div>
              <div>
                <Label>WhatsApp</Label>
                <Input
                  value={form.whatsapp}
                  onChange={(e) =>
                    setForm({ ...form, whatsapp: formatBrazilPhone(e.target.value) })
                  }
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(11) 99999-9999"
                  maxLength={15}
                />
              </div>
              <div>
                <Label>Slug (link público)</Label>
                <Input
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
              <div className="md:col-span-2">
                <Label>Descrição curta que aparece no cardápio</Label>
                <Input
                  value={form.descricao_curta}
                  maxLength={180}
                  onChange={(e) => setForm({ ...form, descricao_curta: e.target.value })}
                  placeholder="Ex.: Hambúrguer artesanal, porções e bebidas geladas"
                />
              </div>
              <div className="md:col-span-2 border-t pt-4">
                <div className="mb-3 font-semibold">Endereço da unidade</div>
                <div className="grid gap-3 md:grid-cols-[1fr_120px]">
                  <div>
                    <Label>Rua / avenida</Label>
                    <Input
                      value={form.endereco.street}
                      onChange={(e) =>
                        setForm({ ...form, endereco: { ...form.endereco, street: e.target.value } })
                      }
                      autoComplete="address-line1"
                    />
                  </div>
                  <div>
                    <Label>Número</Label>
                    <Input
                      value={form.endereco.number}
                      onChange={(e) =>
                        setForm({ ...form, endereco: { ...form.endereco, number: e.target.value } })
                      }
                      autoComplete="address-line2"
                    />
                  </div>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-4">
                  <div>
                    <Label>Bairro</Label>
                    <Input
                      value={form.endereco.neighborhood}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          endereco: { ...form.endereco, neighborhood: e.target.value },
                        })
                      }
                      autoComplete="address-level3"
                    />
                  </div>
                  <div>
                    <Label>Cidade</Label>
                    <Input
                      value={form.endereco.city}
                      onChange={(e) =>
                        setForm({ ...form, endereco: { ...form.endereco, city: e.target.value } })
                      }
                      autoComplete="address-level2"
                    />
                  </div>
                  <div>
                    <Label>UF</Label>
                    <Input
                      value={form.endereco.state}
                      maxLength={2}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          endereco: { ...form.endereco, state: e.target.value.toUpperCase() },
                        })
                      }
                      autoComplete="address-level1"
                    />
                  </div>
                  <div>
                    <Label>CEP</Label>
                    <Input
                      value={form.endereco.zip}
                      inputMode="numeric"
                      onChange={(e) =>
                        setForm({ ...form, endereco: { ...form.endereco, zip: e.target.value } })
                      }
                      autoComplete="postal-code"
                    />
                  </div>
                </div>
              </div>
            </div>
            <Button onClick={save}>Salvar</Button>
          </Card>
        </TabsContent>

        <TabsContent value="aparencia">
          <Card className="p-5 space-y-5 max-w-4xl">
            <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
              <div className="space-y-4">
                {(
                  [
                    ["cor_primaria", "Cor principal", "Botões e destaques"],
                    ["cor_secundaria", "Cor escura", "Cabeçalho e contraste"],
                    ["cor_destaque", "Cor de apoio", "Ofertas e chamadas"],
                  ] as const
                ).map(([field, label, hint]) => (
                  <div key={field}>
                    <Label>{label}</Label>
                    <div className="flex gap-2">
                      <Input
                        type="color"
                        value={form[field]}
                        onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                        className="h-10 w-20"
                      />
                      <Input
                        value={form[field]}
                        maxLength={7}
                        onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
                  </div>
                ))}
              </div>
              <div
                className="overflow-hidden rounded-2xl border bg-white shadow-sm"
                style={{ borderColor: `${form.cor_primaria}55` }}
              >
                <div
                  className="p-5 text-white"
                  style={{
                    background: `linear-gradient(135deg, ${form.cor_secundaria}, ${form.cor_primaria})`,
                  }}
                >
                  <div className="flex items-center gap-3">
                    {form.logo_url ? (
                      <img
                        src={form.logo_url}
                        alt="Prévia"
                        className="h-12 w-12 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="grid h-12 w-12 place-items-center rounded-xl bg-white/15 font-bold">
                        {form.name.slice(0, 1) || "F"}
                      </div>
                    )}
                    <div>
                      <div className="font-bold">{form.name || "Seu restaurante"}</div>
                      <div className="text-xs opacity-80">
                        {form.descricao_curta || "Sua descrição aqui"}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="space-y-3 p-4">
                  <div className="h-3 w-2/3 rounded bg-zinc-200" />
                  <div className="h-3 w-1/2 rounded bg-zinc-100" />
                  <button
                    type="button"
                    className="w-full rounded-lg px-3 py-2 text-sm font-semibold text-white"
                    style={{ backgroundColor: form.cor_primaria }}
                  >
                    Adicionar ao pedido
                  </button>
                  <div
                    className="rounded-lg p-2 text-center text-xs font-bold"
                    style={{ backgroundColor: `${form.cor_destaque}22`, color: form.cor_destaque }}
                  >
                    Oferta em destaque
                  </div>
                </div>
              </div>
            </div>
            <div>
              <Label>Logo</Label>
              <div className="flex items-center gap-4">
                {form.logo_url ? (
                  <img
                    src={form.logo_url}
                    alt="logo"
                    className="h-16 w-16 rounded object-cover border"
                  />
                ) : (
                  <div className="h-16 w-16 rounded border bg-muted" />
                )}
                <label className="cursor-pointer inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
                  <Upload className="h-4 w-4" />
                  {uploading ? "Enviando..." : "Trocar logo"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadImage(f, "logo");
                    }}
                  />
                </label>
              </div>
            </div>
            <div>
              <Label>Banner do cardápio</Label>
              <Input
                maxLength={140}
                value={form.menu_banner_text}
                onChange={(e) => setForm({ ...form, menu_banner_text: e.target.value })}
                placeholder="Ex.: Combo da semana com preço especial"
              />
              <div className="mt-3 flex items-center gap-4">
                {form.menu_banner_url ? (
                  <img
                    src={form.menu_banner_url}
                    alt="Banner"
                    className="h-20 w-40 rounded object-cover border"
                  />
                ) : (
                  <div className="flex h-20 w-40 items-center justify-center rounded border bg-muted text-xs text-muted-foreground">
                    Sem imagem
                  </div>
                )}
                <label className="cursor-pointer inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
                  <Upload className="h-4 w-4" />
                  {uploading ? "Enviando..." : "Enviar banner"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadImage(f, "banner");
                    }}
                  />
                </label>
              </div>
            </div>
            <Button onClick={save}>Salvar</Button>
          </Card>
        </TabsContent>

        <TabsContent value="atendimento">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-4 p-5">
              <div>
                <div className="font-semibold">Canais de atendimento</div>
                <p className="text-sm text-muted-foreground">
                  Ative somente o que esta unidade realmente opera.
                </p>
              </div>
              {(
                [
                  ["delivery", "Tele-entrega", "Pedido online com endereço, bairro e motoboy"],
                  ["pickup", "Retirada", "Cliente busca o pedido no balcão"],
                  ["dine_in", "Salão e mesas", "Comandas abertas por mesa"],
                  ["counter", "Balcão", "Venda interna rápida sem mesa"],
                ] as const
              ).map(([key, label, description]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 rounded-xl border p-4"
                >
                  <div>
                    <div className="font-medium">{label}</div>
                    <div className="text-xs text-muted-foreground">{description}</div>
                  </div>
                  <Switch
                    checked={form.service_modes[key]}
                    onCheckedChange={(value) =>
                      setForm({
                        ...form,
                        service_modes: { ...form.service_modes, [key]: value },
                      })
                    }
                  />
                </div>
              ))}
              <div>
                <Label>Tempo padrão de preparo (minutos)</Label>
                <Input
                  type="number"
                  min={5}
                  max={240}
                  value={form.operation_settings.default_prep_minutes}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      operation_settings: {
                        ...form.operation_settings,
                        default_prep_minutes: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border p-4">
                <div>
                  <div className="font-medium">Aceitar pedidos agendados</div>
                  <div className="text-xs text-muted-foreground">Até sete dias antes</div>
                </div>
                <Switch
                  checked={form.operation_settings.accept_scheduled_orders}
                  onCheckedChange={(value) =>
                    setForm({
                      ...form,
                      operation_settings: {
                        ...form.operation_settings,
                        accept_scheduled_orders: value,
                      },
                    })
                  }
                />
              </div>
            </Card>

            <Card className="space-y-4 p-5">
              <div>
                <div className="font-semibold">Formas de pagamento no atendimento</div>
                <p className="text-sm text-muted-foreground">
                  Aqui não há cobrança online: o recebimento acontece na entrega ou no caixa.
                </p>
              </div>
              {(
                [
                  ["cash", "Dinheiro", "Permite informar troco"],
                  ["credit_card", "Cartão de crédito", "Maquininha na entrega ou caixa"],
                  ["debit_card", "Cartão de débito", "Maquininha na entrega ou caixa"],
                  ["pix_at_counter", "Pix no atendimento", "Comprovação conferida pela equipe"],
                ] as const
              ).map(([key, label, description]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 rounded-xl border p-4"
                >
                  <div>
                    <div className="font-medium">{label}</div>
                    <div className="text-xs text-muted-foreground">{description}</div>
                  </div>
                  <Switch
                    checked={form.payment_methods[key]}
                    onCheckedChange={(value) =>
                      setForm({
                        ...form,
                        payment_methods: { ...form.payment_methods, [key]: value },
                      })
                    }
                  />
                </div>
              ))}
              <Button onClick={save}>Salvar atendimento e pagamentos</Button>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="entrega">
          <Card className="p-5 space-y-4 max-w-md">
            <div>
              <Label>Taxa de entrega padrão (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={form.delivery_fee}
                onChange={(e) => setForm({ ...form, delivery_fee: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label>Pedido mínimo (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={form.min_order}
                onChange={(e) => setForm({ ...form, min_order: Number(e.target.value) })}
              />
            </div>
            <Button onClick={save}>Salvar</Button>
          </Card>
        </TabsContent>

        <TabsContent value="horarios">
          <Card className="p-5 space-y-3 max-w-xl">
            <p className="text-sm text-muted-foreground">
              Use o formato 11:00-23:00. Deixe um dia vazio para mantê-lo fechado. Sem nenhum
              horário cadastrado, o cardápio permanece aberto 24 horas.
            </p>
            {DAYS.map((d) => (
              <div key={d.key} className="flex items-center gap-3">
                <Label className="w-24">{d.label}</Label>
                <Input
                  placeholder="11:00-23:00"
                  value={hours[d.key] ?? ""}
                  onChange={(e) => setHours({ ...hours, [d.key]: e.target.value })}
                />
              </div>
            ))}
            <Button onClick={save}>Salvar horários</Button>
          </Card>
        </TabsContent>

        <TabsContent value="link">
          <Card className="p-5">
            <div className="grid items-center gap-6 md:grid-cols-[1fr_260px]">
              <div className="space-y-3">
                <div className="flex items-center gap-2 font-semibold">
                  <QrCode className="h-5 w-5 text-primary" />
                  Link e QR Code do cardápio
                </div>
                <Label>Link público de pedidos</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input readOnly value={publicUrl} />
                  <Button
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(publicUrl);
                      toast.success("Link copiado");
                    }}
                  >
                    Copiar
                  </Button>
                  <Button variant="outline" onClick={() => window.open(publicUrl, "_blank")}>
                    <ExternalLink className="mr-2 h-4 w-4" />
                    Abrir
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Use o mesmo código em balcões, embalagens, mesas e redes sociais. Alterações no
                  cardápio aparecem sem reimprimir.
                </p>
              </div>
              <div className="rounded-2xl border bg-white p-4 text-center shadow-sm">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="QR Code do cardápio" className="mx-auto h-48 w-48" />
                ) : (
                  <div className="h-48" />
                )}
                {qrDataUrl && (
                  <Button asChild variant="outline" size="sm" className="mt-3 w-full">
                    <a href={qrDataUrl} download={`cardapio-${form.slug}.png`}>
                      <Download className="mr-2 h-4 w-4" />
                      Baixar PNG
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="experiencia">
          <Card className="max-w-2xl p-5">
            <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <div>
                <div className="font-semibold">Pesquisa após a entrega</div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Mostra uma avaliação de 1 a 5 estrelas no acompanhamento do pedido entregue.
                </p>
              </div>
              <Switch
                checked={form.satisfaction_enabled}
                onCheckedChange={(value) => setForm({ ...form, satisfaction_enabled: value })}
              />
            </div>
            <Button className="mt-4" onClick={save}>
              Salvar experiência
            </Button>
          </Card>
        </TabsContent>

        <TabsContent value="cobranca">
          <Card className="p-5 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-sm text-muted-foreground">Plano atual</div>
                <div className="mt-1 flex items-center gap-3">
                  <div className="text-2xl font-bold capitalize">{membership?.company?.plano}</div>
                  <Badge>{membership?.company?.status}</Badge>
                </div>
              </div>
              <Badge
                variant="outline"
                className="border-emerald-200 bg-emerald-50 text-emerald-700"
              >
                Administrado pela FoodControl
              </Badge>
            </div>
            <div className="text-lg">
              {brl(membership?.company?.valor_mensal ?? 0)}
              <span className="text-sm text-muted-foreground">/mês</span>
            </div>
            <div className="mt-4 rounded-xl border bg-muted/35 p-4 text-sm leading-6 text-muted-foreground">
              A faixa do plano é acompanhada pela quantidade de pedidos do mês. Alterações de
              contrato, vencimento ou limite são feitas com segurança pela administração da
              plataforma, sem interromper os pedidos do restaurante.
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
