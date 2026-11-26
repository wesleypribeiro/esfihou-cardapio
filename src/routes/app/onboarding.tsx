import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { slugify } from "@/lib/format";
import {
  digitsOnly,
  formatBrazilPhone,
  formatCnpj,
  isValidBrazilPhone,
  normalizeBrazilPhone,
} from "@/lib/input-format";
import { Trash2, Plus } from "lucide-react";

export const Route = createFileRoute("/app/onboarding")({ component: Onboarding });

type Cat = { name: string; items: { name: string; price: number }[] };
type Zone = { name: string; fee: number; eta: number };
type CreatedCompany = { id: string; slug: string };

function Onboarding() {
  const navigate = useNavigate();
  const { user, refresh } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  // Step 1 — Dados
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [cnpj, setCnpj] = useState("");

  // Step 2 — Branding
  const [cor, setCor] = useState("#EF4444");
  const [logo, setLogo] = useState("");

  // Step 3 — Cardápio inicial
  const [cats, setCats] = useState<Cat[]>([
    { name: "Lanches", items: [{ name: "Hambúrguer Artesanal", price: 32.9 }] },
  ]);

  // Step 4 — Zonas de entrega
  const [zones, setZones] = useState<Zone[]>([{ name: "Centro", fee: 5, eta: 30 }]);

  const addCat = () => setCats([...cats, { name: "", items: [] }]);
  const removeCat = (i: number) => setCats(cats.filter((_, idx) => idx !== i));
  const addItem = (ci: number) => {
    const next = [...cats];
    next[ci].items.push({ name: "", price: 0 });
    setCats(next);
  };

  const addZone = () => setZones([...zones, { name: "", fee: 0, eta: 30 }]);
  const removeZone = (i: number) => setZones(zones.filter((_, idx) => idx !== i));

  const finish = async () => {
    if (!user) return;
    if (phone && !isValidBrazilPhone(phone)) {
      toast.error("Informe um telefone válido com DDD.");
      setStep(1);
      return;
    }
    if (cnpj && digitsOnly(cnpj, 14).length !== 14) {
      toast.error("Informe um CNPJ válido.");
      setStep(1);
      return;
    }
    setLoading(true);
    try {
      const desiredSlug = slugify(name) || `restaurante-${user.id.slice(0, 8)}`;
      const onboardingClient = supabase as unknown as {
        rpc: (
          name: "create_own_company_v1",
          args: Record<string, string | null>,
        ) => Promise<{
          data: CreatedCompany | CreatedCompany[] | null;
          error: { message: string } | null;
        }>;
      };
      const { data, error } = await onboardingClient.rpc("create_own_company_v1", {
        _name: name.trim(),
        _desired_slug: desiredSlug,
        _phone: phone ? normalizeBrazilPhone(phone) : null,
        _cnpj: cnpj ? digitsOnly(cnpj, 14) : null,
        _primary_color: cor,
        _logo_url: logo.trim() || null,
      });
      const c = Array.isArray(data) ? data[0] : data;
      if (error || !c?.id)
        throw new Error(error?.message || "Não foi possível criar o restaurante.");

      // Cardápio inicial
      for (let ci = 0; ci < cats.length; ci++) {
        const cat = cats[ci];
        if (!cat.name.trim()) continue;
        const { data: mc } = await supabase
          .from("menu_category")
          .insert({ company_id: c.id, name: cat.name, sort_order: ci })
          .select()
          .single();
        if (mc) {
          const itemsToInsert = cat.items
            .filter((it) => it.name.trim())
            .map((it) => ({
              company_id: c.id,
              category_id: mc.id,
              name: it.name,
              price: it.price,
            }));
          if (itemsToInsert.length) await supabase.from("menu_item").insert(itemsToInsert);
        }
      }

      // Zonas
      const zonesToInsert = zones
        .filter((z) => z.name.trim())
        .map((z) => ({
          company_id: c.id,
          name: z.name,
          delivery_fee: z.fee,
          eta_minutes: z.eta,
        }));
      if (zonesToInsert.length) await supabase.from("delivery_zone").insert(zonesToInsert);

      await refresh();
      toast.success("Restaurante criado com sucesso!");
      navigate({ to: "/app/pedidos" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao criar restaurante");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <Card className="p-6">
        <div className="mb-5 flex gap-1">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className={`h-1.5 flex-1 rounded ${step >= n ? "bg-primary" : "bg-muted"}`}
            />
          ))}
        </div>
        <div className="mb-1 text-xs text-muted-foreground">Etapa {step} de 4</div>

        {step === 1 && (
          <>
            <h2 className="text-xl font-semibold">Dados do restaurante</h2>
            <div className="mt-4 space-y-3">
              <div>
                <Label>Nome do restaurante*</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Burger House"
                  autoComplete="organization"
                />
              </div>
              <div>
                <Label>Telefone</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(formatBrazilPhone(e.target.value))}
                  placeholder="(11) 99999-9999"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={15}
                />
              </div>
              <div>
                <Label>CNPJ</Label>
                <Input
                  value={cnpj}
                  onChange={(e) => setCnpj(formatCnpj(e.target.value))}
                  placeholder="00.000.000/0000-00"
                  inputMode="numeric"
                  maxLength={18}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  disabled={!name.trim() || (!!phone && !isValidBrazilPhone(phone))}
                  onClick={() => setStep(2)}
                >
                  Continuar
                </Button>
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="text-xl font-semibold">Identidade visual</h2>
            <div className="mt-4 space-y-3">
              <div>
                <Label>Cor principal</Label>
                <div className="flex gap-2 items-center">
                  <Input
                    type="color"
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    className="h-10 w-20 p-1"
                  />
                  <Input value={cor} onChange={(e) => setCor(e.target.value)} />
                </div>
              </div>
              <div>
                <Label>Logo (URL)</Label>
                <Input
                  value={logo}
                  onChange={(e) => setLogo(e.target.value)}
                  placeholder="https://…"
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                />
              </div>
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Voltar
                </Button>
                <Button onClick={() => setStep(3)}>Continuar</Button>
              </div>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="text-xl font-semibold">Cardápio inicial</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Adicione categorias e alguns itens. Você poderá editar depois.
            </p>
            <div className="mt-4 space-y-4">
              {cats.map((cat, ci) => (
                <div key={ci} className="border rounded p-3 space-y-2">
                  <div className="flex gap-2">
                    <Input
                      value={cat.name}
                      onChange={(e) => {
                        const n = [...cats];
                        n[ci].name = e.target.value;
                        setCats(n);
                      }}
                      placeholder="Nome da categoria (ex: Pizzas)"
                    />
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeCat(ci)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="space-y-2 pl-2">
                    {cat.items.map((it, ii) => (
                      <div
                        key={ii}
                        className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_120px_auto]"
                      >
                        <Input
                          value={it.name}
                          onChange={(e) => {
                            const n = [...cats];
                            n[ci].items[ii].name = e.target.value;
                            setCats(n);
                          }}
                          placeholder="Nome do item"
                        />
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          inputMode="decimal"
                          value={it.price}
                          onChange={(e) => {
                            const n = [...cats];
                            n[ci].items[ii].price = Number(e.target.value);
                            setCats(n);
                          }}
                          placeholder="0,00"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            const n = [...cats];
                            n[ci].items.splice(ii, 1);
                            setCats(n);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                    <Button type="button" size="sm" variant="outline" onClick={() => addItem(ci)}>
                      <Plus className="h-3 w-3 mr-1" />
                      Item
                    </Button>
                  </div>
                </div>
              ))}
              <Button type="button" variant="outline" onClick={addCat}>
                <Plus className="h-4 w-4 mr-1" />
                Categoria
              </Button>
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep(2)}>
                  Voltar
                </Button>
                <Button onClick={() => setStep(4)}>Continuar</Button>
              </div>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h2 className="text-xl font-semibold">Zonas de entrega</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Defina taxas e tempos por bairro/região.
            </p>
            <div className="mt-4 space-y-3">
              {zones.map((z, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_120px_120px_auto]"
                >
                  <Input
                    value={z.name}
                    onChange={(e) => {
                      const n = [...zones];
                      n[i].name = e.target.value;
                      setZones(n);
                    }}
                    placeholder="Nome (Centro, Zona Sul…)"
                  />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    value={z.fee}
                    onChange={(e) => {
                      const n = [...zones];
                      n[i].fee = Number(e.target.value);
                      setZones(n);
                    }}
                    placeholder="Taxa R$"
                  />
                  <Input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={z.eta}
                    onChange={(e) => {
                      const n = [...zones];
                      n[i].eta = Number(e.target.value);
                      setZones(n);
                    }}
                    placeholder="Tempo min"
                  />
                  <Button type="button" variant="ghost" size="icon" onClick={() => removeZone(i)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" onClick={addZone}>
                <Plus className="h-4 w-4 mr-1" />
                Zona
              </Button>
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(3)}>
                  Voltar
                </Button>
                <Button disabled={loading || !name} onClick={finish}>
                  {loading ? "Criando…" : "Criar restaurante"}
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
