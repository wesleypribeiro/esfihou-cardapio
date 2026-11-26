import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ExternalLink,
  Mail,
  Phone,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatBrazilPhone, formatCnpj, normalizeEmail } from "@/lib/input-format";
import { createMasterRestaurant } from "@/lib/master.functions";

export const Route = createFileRoute("/master/novo-restaurante")({ component: NewRestaurantPage });

const plans = [
  { id: "starter", name: "Até 150", price: "R$ 99,99", detail: "pedidos por mês" },
  { id: "pro", name: "Até 250", price: "R$ 199,99", detail: "pedidos por mês" },
  {
    id: "enterprise",
    name: "Personalizado",
    price: "R$ 299,99",
    detail: "a partir de 251 pedidos",
  },
] as const;

type Plan = (typeof plans)[number]["id"];

function NewRestaurantPage() {
  const createRestaurant = useServerFn(createMasterRestaurant);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [plan, setPlan] = useState<Plan>("starter");
  const [trialDays, setTrialDays] = useState(14);
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<{ name: string; slug: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      const result = await createRestaurant({
        data: {
          name,
          email: normalizeEmail(email),
          phone,
          cnpj,
          plan,
          trialDays,
        },
      });
      setCreated({ name: result.name, slug: result.slug });
      toast.success("Restaurante criado com segurança.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o restaurante.");
    } finally {
      setLoading(false);
    }
  }

  if (created) {
    return (
      <div className="mx-auto max-w-2xl py-8 sm:py-16">
        <Card className="overflow-hidden border-zinc-200 bg-white p-0 text-center shadow-xl shadow-zinc-950/[.05]">
          <div className="bg-zinc-950 px-6 py-10 text-white">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-400/15 text-emerald-400 ring-1 ring-emerald-400/30">
              <CheckCircle2 className="h-8 w-8" />
            </span>
            <p className="mt-6 text-xs font-black uppercase tracking-[.16em] text-emerald-400">
              Cadastro concluído
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-tight">{created.name}</h1>
            <p className="mt-3 text-sm text-zinc-400">
              A operação foi criada sem gerar senha fictícia ou expor credenciais.
            </p>
          </div>
          <div className="space-y-4 p-6 sm:p-8">
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-left">
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                Próximo passo seguro
              </p>
              <p className="mt-2 text-sm leading-6 text-zinc-700">
                Vincule o proprietário por um fluxo autenticado de convite. O cadastro do
                restaurante, sozinho, não cria uma conta de acesso.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button asChild className="bg-zinc-950 text-white hover:bg-zinc-800">
                <a href={`/pedir/${created.slug}`} target="_blank" rel="noreferrer">
                  Abrir cardápio <ExternalLink className="ml-2 h-4 w-4" />
                </a>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setCreated(null);
                  setName("");
                  setEmail("");
                  setPhone("");
                  setCnpj("");
                }}
              >
                Cadastrar outro
              </Button>
              <Button asChild variant="ghost">
                <a href="/master/lista-restaurantes">Ver restaurantes</a>
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-zinc-200 pb-6">
        <p className="text-xs font-black uppercase tracking-[.16em] text-red-600">Implantação</p>
        <h1 className="mt-2 text-3xl font-black tracking-[-.045em] sm:text-4xl">
          Novo restaurante
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
          Crie a estrutura da operação com dados comerciais corretos. O acesso do proprietário
          permanece em um fluxo separado e seguro.
        </p>
      </header>

      <form onSubmit={submit} className="grid gap-5 xl:grid-cols-[1.35fr_.65fr]">
        <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-7">
          <section>
            <div className="mb-5 flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-red-50 text-red-600">
                <Building2 className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-black">Dados do estabelecimento</h2>
                <p className="text-xs text-zinc-500">Informações administrativas e de contato</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="restaurant-name">Nome do restaurante *</Label>
                <Input
                  id="restaurant-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="organization"
                  placeholder="Ex.: Burger House Centro"
                  minLength={2}
                  maxLength={120}
                  required
                  className="h-11"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-email">E-mail comercial</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <Input
                    id="restaurant-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="contato@restaurante.com"
                    className="h-11 pl-10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-phone">Telefone / WhatsApp</Label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <Input
                    id="restaurant-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(event) => setPhone(formatBrazilPhone(event.target.value))}
                    placeholder="(11) 99999-9999"
                    className="h-11 pl-10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-cnpj">CNPJ</Label>
                <div className="relative">
                  <ReceiptText className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <Input
                    id="restaurant-cnpj"
                    inputMode="numeric"
                    autoComplete="off"
                    value={cnpj}
                    onChange={(event) => setCnpj(formatCnpj(event.target.value))}
                    placeholder="00.000.000/0000-00"
                    className="h-11 pl-10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="trial-days">Período de teste</Label>
                <select
                  id="trial-days"
                  value={trialDays}
                  onChange={(event) => setTrialDays(Number(event.target.value))}
                  className="h-11 w-full rounded-md border border-input bg-white px-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-zinc-300"
                >
                  <option value={0}>Sem trial — ativar agora</option>
                  <option value={7}>7 dias</option>
                  <option value={14}>14 dias</option>
                  <option value={30}>30 dias</option>
                </select>
              </div>
            </div>
          </section>

          <section className="mt-8 border-t border-zinc-200 pt-7">
            <div className="mb-4">
              <h2 className="font-black">Plano contratado</h2>
              <p className="mt-1 text-xs text-zinc-500">
                Define o valor mensal administrativo da conta
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {plans.map((item) => {
                const active = plan === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPlan(item.id)}
                    className={`relative rounded-2xl border p-4 text-left transition ${active ? "border-zinc-950 bg-zinc-950 text-white shadow-lg" : "border-zinc-200 hover:border-zinc-400"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-black">{item.name}</span>
                      {active && (
                        <span className="grid h-5 w-5 place-items-center rounded-full bg-red-600">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className={`mt-1 text-xs ${active ? "text-zinc-400" : "text-zinc-500"}`}>
                      {item.detail}
                    </p>
                    <p className="mt-5 text-xl font-black">
                      {item.price}
                      <span
                        className={`ml-1 text-[10px] font-semibold ${active ? "text-zinc-500" : "text-zinc-400"}`}
                      >
                        /mês
                      </span>
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="mt-8 flex flex-col-reverse gap-3 border-t border-zinc-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-md text-xs leading-5 text-zinc-500">
              Ao continuar, apenas a empresa é criada. Nenhuma senha ou usuário é inventado
              automaticamente.
            </p>
            <Button
              type="submit"
              disabled={loading || name.trim().length < 2}
              className="h-11 bg-zinc-950 px-6 text-white hover:bg-zinc-800"
            >
              {loading ? "Criando…" : "Criar restaurante"}
              {!loading && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          </div>
        </Card>

        <aside className="space-y-4">
          <Card className="border-zinc-800 bg-zinc-950 p-5 text-white shadow-sm sm:p-6">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-red-500/15 text-red-400 ring-1 ring-red-400/20">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <h2 className="mt-5 text-lg font-black">O que acontece agora</h2>
            <div className="mt-5 space-y-4">
              {[
                "Cria um ambiente isolado para o restaurante",
                "Gera um endereço público único para o cardápio",
                "Registra plano, valor mensal e período de teste",
                "Mantém o acesso do proprietário para convite seguro",
              ].map((item) => (
                <div key={item} className="flex gap-3 text-sm leading-5 text-zinc-300">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-400">
                    <Check className="h-3 w-3" />
                  </span>
                  {item}
                </div>
              ))}
            </div>
          </Card>
          <Card className="border-amber-200 bg-amber-50 p-5">
            <p className="text-xs font-black uppercase tracking-wider text-amber-800">
              Separação preservada
            </p>
            <p className="mt-2 text-sm leading-6 text-amber-900/80">
              Este superadmin enxerga o conjunto da plataforma. Cada restaurante continua acessando
              somente os próprios clientes, pedidos, equipe e financeiro.
            </p>
          </Card>
        </aside>
      </form>
    </div>
  );
}
