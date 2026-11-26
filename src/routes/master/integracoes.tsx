import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type ComponentType } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  CircleHelp,
  ClipboardCopy,
  CloudCog,
  Code2,
  ExternalLink,
  KeyRound,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Store,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  getMasterIntegrationOverview,
  saveMasterAiOrderingConfig,
  testMasterEvolutionIntegration,
  testMasterIfoodIntegration,
} from "@/lib/integration.functions";

export const Route = createFileRoute("/master/integracoes")({
  component: MasterIntegrationsPage,
});

const LOVABLE_PROJECTS_URL = "https://lovable.dev/projects";

const LOVABLE_PERSONALIZATION_PROMPT = `Quero personalizar a identidade visual desta cópia do FoodControl para minha própria marca SaaS.

Altere apenas nome da plataforma, logotipo, favicon, cores, textos institucionais, contato de suporte e domínio exibido. Preserve banco, autenticação, permissões, rotas, pedidos, restaurantes, SuperAdmin, WhatsApp e integrações existentes. Antes de editar, liste exatamente os arquivos que serão alterados. Não coloque chaves ou segredos no código, no frontend, no banco ou em variáveis VITE_.`;

const EVOLUTION_PROMPT = `Configure a Evolution API desta cópia somente no backend do Lovable Cloud.

1. Solicite pelo formulário seguro de secrets os valores de EVOLUTION_API_URL e EVOLUTION_API_KEY.
2. Nunca use prefixo VITE_, nunca grave a chave no banco, localStorage, código ou frontend.
3. Preserve o fluxo atual de WhatsApp por restaurante e o webhook /api/public/whatsapp-webhook.
4. Não recrie telas nem altere o sistema. Depois de salvar os secrets, apenas confirme que eles estão disponíveis no runtime do backend e peça para eu voltar ao SuperAdmin > Integrações e clicar em “Testar conexão”.
5. Não mostre nem repita a chave no chat.`;

const META_PROMPT = `Quero preparar um segundo provedor de WhatsApp usando a API oficial da Meta Cloud, sem remover nem substituir a Evolution API.

Primeiro faça um plano isolado e mostre os arquivos que serão alterados. Use um adapter de provedor para manter Evolution e Meta separados por restaurante. Solicite pelo formulário seguro do Lovable Cloud os secrets META_WHATSAPP_ACCESS_TOKEN, META_WHATSAPP_PHONE_NUMBER_ID, META_WHATSAPP_BUSINESS_ACCOUNT_ID, META_WHATSAPP_VERIFY_TOKEN e META_APP_SECRET. Nunca exponha esses valores no frontend, banco, logs ou variáveis VITE_.

O webhook da Meta deve validar o desafio de verificação, conferir a assinatura do app secret, ser idempotente e isolar mensagens por restaurante. Mantenha o provedor Meta desativado até concluir um teste real de envio e recebimento. Não altere o fluxo Evolution já funcionando.`;

const CHECKOUT_PROMPT = `Quero integrar o checkout [NOME DO CHECKOUT] para cobrar a assinatura mensal dos restaurantes no meu SaaS FoodControl.

Antes de programar, confirme comigo a documentação oficial, os eventos disponíveis, o identificador do cliente/produto e o método de assinatura do webhook. Faça a integração isolada do checkout do consumidor final em /pedir/:slug, que continuará sendo pagamento na entrega.

Crie um endpoint de assinatura específico para o provedor, com validação criptográfica da assinatura, segredo somente no backend, idempotência por ID do evento, log de recebimento e resposta rápida. Nunca confie no preço, plano, e-mail ou status enviados pelo navegador.

Mapeie somente eventos confirmados pelo provedor: pagamento aprovado ativa o restaurante; falha marca inadimplência; reembolso ou chargeback suspende sem apagar dados; cancelamento respeita o fim do ciclo. Não libere acesso apenas porque o checkout redirecionou para uma página de sucesso. Antes de publicar, crie teste de evento repetido, assinatura inválida, reembolso e chargeback.`;

const OPENAI_PROMPT = `Configure a IA de pedidos do WhatsApp desta cópia do FoodControl somente no backend do Lovable Cloud.

Abra o formulário seguro de secrets e solicite OPENAI_API_KEY. Nunca grave nem repita a chave no chat, banco, código, logs, localStorage, frontend ou variável VITE_. Não altere telas ou regras do sistema. Depois de salvar, confirme apenas que o secret está disponível no runtime e peça para eu voltar ao SuperAdmin > Integrações para configurar modelo, prompt, limite e ativação. Sem chave, preserve o atendimento determinístico e o link do cardápio.`;

const IFOOD_PROMPT = `Prepare a conexão oficial do iFood e as automações desta cópia do FoodControl usando a documentação atual do iFood Developer.

Abra o formulário seguro de secrets e solicite IFOOD_CLIENT_ID, IFOOD_CLIENT_SECRET e um CRON_SECRET forte e aleatório. Nunca exponha esses valores no frontend, banco, código, logs ou variáveis VITE_. Preserve pagamento na entrega do cardápio próprio. Agende POST autenticado com Bearer CRON_SECRET para /api/jobs/ifood-events a cada 1 minuto; o próprio adapter limita o polling de contingência e processa a fila do webhook. Mantenha /api/jobs/abandoned-carts a cada 5 minutos. O adapter já possui inbox idempotente, retentativas, cancelamento por motivos oficiais e centralização; não marque como conectado antes de concluir autorização do merchant, homologação, pedido de teste, evento válido, consulta de detalhes e confirmação dentro do SLA oficial.`;

function copyText(value: string, label: string) {
  void navigator.clipboard.writeText(value).then(
    () => toast.success(`${label} copiado.`),
    () => toast.error("Não foi possível copiar automaticamente."),
  );
}

function StatusBadge({ ready, label }: { ready: boolean; label?: string }) {
  return ready ? (
    <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50">
      <CheckCircle2 className="mr-1 h-3 w-3" /> {label || "Configurado"}
    </Badge>
  ) : (
    <Badge className="border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-50">
      <CircleHelp className="mr-1 h-3 w-3" /> {label || "A configurar"}
    </Badge>
  );
}

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-zinc-950 text-xs font-black text-white">
        {number}
      </span>
      <div>
        <div className="text-sm font-black text-zinc-900">{title}</div>
        <div className="mt-1 text-xs leading-5 text-zinc-600">{children}</div>
      </div>
    </div>
  );
}

function IntegrationHeading({
  icon: Icon,
  title,
  subtitle,
  ready,
  statusLabel,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  ready: boolean;
  statusLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-zinc-950 text-white">
          <Icon className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-black tracking-tight">{title}</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">{subtitle}</p>
        </div>
      </div>
      <StatusBadge ready={ready} label={statusLabel} />
    </div>
  );
}

function MasterIntegrationsPage() {
  const getOverview = useServerFn(getMasterIntegrationOverview);
  const testEvolution = useServerFn(testMasterEvolutionIntegration);
  const testIfood = useServerFn(testMasterIfoodIntegration);
  const saveAiConfig = useServerFn(saveMasterAiOrderingConfig);
  const query = useQuery({
    queryKey: ["master-integration-overview"],
    queryFn: () => getOverview(),
  });
  const [testingEvolution, setTestingEvolution] = useState(false);
  const [testingIfood, setTestingIfood] = useState(false);
  const [ifoodResult, setIfoodResult] = useState<{
    merchantCount: number;
    checkedAt: string;
  } | null>(null);
  const [evolutionResult, setEvolutionResult] = useState<{
    host: string | null;
    instances: number | null;
    checkedAt: string;
  } | null>(null);
  const [savingAi, setSavingAi] = useState(false);
  const [aiForm, setAiForm] = useState({
    enabled: false,
    model: "gpt-5-mini",
    prompt:
      "Atenda com objetividade, confirme cada item e nunca invente produtos, preços, taxas ou prazo.",
    maxTurns: 12,
  });
  const data = query.data;

  useEffect(() => {
    if (!data?.ai) return;
    setAiForm({
      enabled: data.ai.enabled,
      model: data.ai.model,
      prompt: data.ai.prompt,
      maxTurns: data.ai.maxTurns,
    });
  }, [data?.ai]);

  async function runEvolutionTest() {
    setTestingEvolution(true);
    try {
      const result = await testEvolution();
      setEvolutionResult(result);
      toast.success("Evolution API respondeu corretamente.");
      await query.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível testar a Evolution.");
    } finally {
      setTestingEvolution(false);
    }
  }

  async function saveAi() {
    setSavingAi(true);
    try {
      await saveAiConfig({ data: aiForm });
      toast.success("Configuração da IA salva.");
      await query.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a IA.");
    } finally {
      setSavingAi(false);
    }
  }

  async function runIfoodTest() {
    setTestingIfood(true);
    try {
      const result = await testIfood();
      setIfoodResult(result);
      toast.success(
        result.merchantCount
          ? `iFood autenticado com ${result.merchantCount} loja(s) autorizada(s).`
          : "Credenciais válidas. Autorize uma loja no Portal do Desenvolvedor.",
      );
      await query.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível testar o iFood.");
    } finally {
      setTestingIfood(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-zinc-200 pb-6">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[.16em] text-red-600">
          <CloudCog className="h-4 w-4" /> Implantação guiada
        </div>
        <h1 className="mt-2 text-3xl font-black tracking-[-.045em] sm:text-4xl">
          Integrações e webhooks
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-zinc-600">
          Configure serviços externos sem colocar chaves no navegador. O Lovable recebe os secrets
          pelo formulário seguro; esta tela explica, verifica e testa o resultado.
        </p>
      </header>

      <Card className="border-emerald-200 bg-emerald-50 p-5 shadow-none">
        <div className="flex gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            <div className="text-sm font-black text-emerald-950">Regra de segurança das chaves</div>
            <p className="mt-1 text-xs leading-5 text-emerald-900/80">
              Nunca cole token ou API key no FoodControl, em uma mensagem comum, variável VITE_,
              banco ou frontend. Peça ao Lovable para abrir o formulário seguro de secrets. Aqui
              aparecem apenas o estado da configuração e o domínio do servidor, nunca a chave.
            </p>
          </div>
        </div>
      </Card>

      <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
        <IntegrationHeading
          icon={Code2}
          title="Personalização continua no Lovable"
          subtitle="A marca é alterada por prompt. As integrações e regras do produto permanecem protegidas."
          ready
          statusLabel="Via prompt"
        />
        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs leading-5 text-zinc-600">
            Use o prompt pronto para mudar nome, logo, cores e textos sem pedir uma reconstrução do
            sistema. O aluno pratica o Lovable e mantém a parte crítica intacta.
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => copyText(LOVABLE_PERSONALIZATION_PROMPT, "Prompt de personalização")}
            >
              <ClipboardCopy className="mr-2 h-4 w-4" /> Copiar prompt
            </Button>
            <Button asChild className="bg-zinc-950 text-white hover:bg-zinc-800">
              <a href={LOVABLE_PROJECTS_URL} target="_blank" rel="noreferrer">
                Abrir Lovable <ExternalLink className="ml-2 h-4 w-4" />
              </a>
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
          <IntegrationHeading
            icon={MessageCircle}
            title="Evolution API"
            subtitle="WhatsApp por QR Code, com uma sessão isolada para cada restaurante."
            ready={data?.evolution.configured === true}
          />

          <div className="mt-5 space-y-4">
            <div className="grid gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:grid-cols-2">
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                  Endereço da API
                </div>
                <div className="mt-1 text-sm font-bold text-zinc-900">
                  {data?.evolution.host ||
                    (data?.evolution.hasUrl ? "URL inválida" : "Não informado")}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                  Chave privada
                </div>
                <div className="mt-1 text-sm font-bold text-zinc-900">
                  {data?.evolution.hasKey ? "Salva no backend" : "Não configurada"}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                  Webhook do WhatsApp
                </div>
                <div className="mt-1 text-sm font-bold text-emerald-700">
                  Rota pronta e protegida
                </div>
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                  Secrets necessários
                </div>
                <div className="mt-1 font-mono text-[11px] text-zinc-700">
                  EVOLUTION_API_URL · EVOLUTION_API_KEY
                </div>
              </div>
            </div>

            {!data?.evolution.validUrl && data?.evolution.hasUrl && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800">
                A URL cadastrada é inválida ou não usa HTTPS. Corrija o secret no Lovable antes de
                conectar restaurantes.
              </div>
            )}

            <div className="space-y-3">
              <Step number={1} title="Copie o prompt seguro">
                Ele instrui o Lovable a pedir os dois valores sem colocá-los no código.
              </Step>
              <Step number={2} title="Salve pelo formulário do Lovable">
                A URL deve ser a raiz da Evolution, sem barra final. A API key fica somente no
                backend.
              </Step>
              <Step number={3} title="Teste antes de liberar o QR">
                O teste consulta a Evolution sem criar, alterar ou desconectar instâncias.
              </Step>
            </div>

            {evolutionResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                Conexão validada em {new Date(evolutionResult.checkedAt).toLocaleString("pt-BR")}.
                {evolutionResult.instances == null
                  ? " O servidor respondeu corretamente."
                  : ` ${evolutionResult.instances} instância(s) encontrada(s).`}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                onClick={() => copyText(EVOLUTION_PROMPT, "Prompt da Evolution")}
              >
                <ClipboardCopy className="mr-2 h-4 w-4" /> Copiar prompt
              </Button>
              <Button
                onClick={runEvolutionTest}
                disabled={testingEvolution || data?.evolution.configured !== true}
                className="bg-zinc-950 text-white hover:bg-zinc-800"
              >
                <RefreshCw className={`mr-2 h-4 w-4 ${testingEvolution ? "animate-spin" : ""}`} />
                {testingEvolution ? "Testando…" : "Testar conexão"}
              </Button>
            </div>
          </div>
        </Card>

        <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
          <IntegrationHeading
            icon={Activity}
            title="WhatsApp oficial da Meta"
            subtitle="Estrutura prevista como segundo provedor, sem substituir o QR da Evolution."
            ready={false}
            statusLabel={
              data?.meta.configured
                ? "Secrets detectados; homologação pendente"
                : "Preparação avançada"
            }
          />

          <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs leading-5 text-blue-900">
            Esta opção ainda não envia mensagens. Ela serve para preparar a evolução oficial com
            segurança. Só marque o provedor como ativo depois de validar webhook, assinatura,
            template aprovado, envio e recebimento reais.
          </div>

          <div className="mt-5 space-y-3">
            {[
              "Token de acesso permanente somente no backend",
              "WABA e número vinculados ao restaurante correto",
              "Webhook com desafio e assinatura validados",
              "Mensagens idempotentes e isoladas por restaurante",
              "Evolution preservada enquanto a Meta é homologada",
            ].map((item) => (
              <div key={item} className="flex gap-2 text-sm text-zinc-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" /> {item}
              </div>
            ))}
          </div>

          <div className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-500">
              <KeyRound className="h-3.5 w-3.5" /> Secrets previstos
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                "META_WHATSAPP_ACCESS_TOKEN",
                "META_WHATSAPP_PHONE_NUMBER_ID",
                "META_WHATSAPP_BUSINESS_ACCOUNT_ID",
                "META_WHATSAPP_VERIFY_TOKEN",
                "META_APP_SECRET",
              ].map((name) => (
                <code
                  key={name}
                  className="rounded-md bg-white px-2 py-1 text-[10px] text-zinc-700"
                >
                  {name}
                </code>
              ))}
            </div>
          </div>

          <Button
            className="mt-5 w-full bg-blue-600 text-white hover:bg-blue-700"
            onClick={() => copyText(META_PROMPT, "Prompt da Meta")}
          >
            <ClipboardCopy className="mr-2 h-4 w-4" /> Copiar prompt para preparar a Meta
          </Button>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
          <IntegrationHeading
            icon={Bot}
            title="IA de pedidos no WhatsApp"
            subtitle="O aluno controla a IA do próprio SaaS; preços e criação do pedido continuam validados no servidor."
            ready={data?.ai.keyConfigured === true && data?.ai.enabled === true}
            statusLabel={
              data?.ai.keyConfigured
                ? data?.ai.enabled
                  ? "Ativa"
                  : "Chave salva; IA pausada"
                : "Secret pendente"
            }
          />
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-xs leading-5 text-violet-950">
              A chave não aparece nesta tela. O SuperAdmin configura comportamento, modelo e limite;
              cada restaurante decide se usa IA na tela do WhatsApp. Sem chave ou em caso de falha,
              o atendimento volta automaticamente para o fluxo seguro do cardápio.
            </div>
            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <div className="text-sm font-bold">Ativação global</div>
                <div className="text-xs text-zinc-500">
                  Libera a IA para os restaurantes conectados.
                </div>
              </div>
              <Switch
                checked={aiForm.enabled}
                onCheckedChange={(enabled) => setAiForm({ ...aiForm, enabled })}
              />
            </div>
            <div>
              <Label>Modelo</Label>
              <Input
                value={aiForm.model}
                onChange={(event) => setAiForm({ ...aiForm, model: event.target.value })}
                placeholder="gpt-5-mini"
              />
            </div>
            <div>
              <Label>Instrução principal</Label>
              <Textarea
                value={aiForm.prompt}
                onChange={(event) => setAiForm({ ...aiForm, prompt: event.target.value })}
                rows={4}
                maxLength={4000}
              />
            </div>
            <div>
              <Label>Máximo de turnos automáticos por conversa</Label>
              <Input
                type="number"
                min={1}
                max={40}
                value={aiForm.maxTurns}
                onChange={(event) => setAiForm({ ...aiForm, maxTurns: Number(event.target.value) })}
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => copyText(OPENAI_PROMPT, "Prompt da IA")}>
                <ClipboardCopy className="mr-2 h-4 w-4" /> Configurar secret no Lovable
              </Button>
              <Button
                className="bg-zinc-950 text-white hover:bg-zinc-800"
                disabled={savingAi}
                onClick={() => void saveAi()}
              >
                {savingAi ? "Salvando…" : "Salvar configuração"}
              </Button>
            </div>
          </div>
        </Card>

        <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
          <IntegrationHeading
            icon={Store}
            title="Central iFood"
            subtitle="Adapter oficial para receber eventos e centralizar pedidos no mesmo Kanban."
            ready={false}
            statusLabel={
              data?.ifood.configured ? "Credenciais detectadas" : "Credenciais pendentes"
            }
          />
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-xs leading-5 text-orange-950">
              A estrutura idempotente já separa eventos por restaurante e suporta o canal iFood. Ela
              só deve ser marcada como conectada depois do OAuth, autorização do merchant, pedido de
              teste e homologação no Portal do Desenvolvedor.
            </div>
            {[
              "OAuth 2.0 com client ID e secret somente no backend",
              "Webhook com assinatura validada e deduplicação por event ID",
              "Polling de contingência e acknowledgment após processamento",
              "Cancelamento com motivos oficiais e confirmação assíncrona",
              "Pedidos iFood no Kanban com origem identificada",
              "Itens externos preservados; mapeamento opcional sem sobrescrever o cardápio próprio",
            ].map((item) => (
              <div key={item} className="flex gap-2 text-sm text-zinc-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" /> {item}
              </div>
            ))}
            <div className="rounded-xl border bg-zinc-50 p-3 font-mono text-[11px] text-zinc-700">
              IFOOD_CLIENT_ID · IFOOD_CLIENT_SECRET · CRON_SECRET
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs leading-5 text-zinc-600">
              Automações: {data?.automation.configured ? "secret salvo" : "CRON_SECRET pendente"}. O
              job do iFood deve rodar a cada 1 minuto para processar a fila do webhook sem depender
              de uma tela aberta; o polling de contingência é limitado internamente.
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-3 text-xs leading-5 text-zinc-700">
              <div className="font-bold text-zinc-950">URL do webhook oficial</div>
              <code className="mt-1 block overflow-x-auto rounded-lg bg-zinc-950 p-2 text-[11px] text-white">
                SEU-DOMINIO/api/public/ifood-webhook
              </code>
              <button
                type="button"
                className="mt-2 font-semibold text-orange-700 hover:underline"
                onClick={() =>
                  copyText(
                    `${window.location.origin}/api/public/ifood-webhook`,
                    "URL do webhook iFood",
                  )
                }
              >
                Copiar URL deste projeto
              </button>
              <div className="mt-2 text-zinc-500">
                Cadastre essa URL no Portal do Desenvolvedor. O status só vira conectado após
                assinatura válida, Merchant ID autorizado e pedido de homologação processado.
              </div>
            </div>
            {ifoodResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                Teste concluído em {new Date(ifoodResult.checkedAt).toLocaleString("pt-BR")}:{" "}
                {ifoodResult.merchantCount} loja(s) autorizada(s).
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                variant="outline"
                disabled={testingIfood || data?.ifood.configured !== true}
                onClick={() => void runIfoodTest()}
              >
                <RefreshCw className={`mr-2 h-4 w-4 ${testingIfood ? "animate-spin" : ""}`} />
                {testingIfood ? "Testando…" : "Testar credenciais"}
              </Button>
              <Button
                className="bg-orange-600 text-white hover:bg-orange-700"
                onClick={() => copyText(IFOOD_PROMPT, "Prompt do iFood")}
              >
                <ClipboardCopy className="mr-2 h-4 w-4" /> Configurar no Lovable
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden border-zinc-200 bg-white p-0 shadow-sm">
        <div className="border-b border-zinc-200 bg-zinc-950 p-5 text-white sm:p-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-500/15 text-red-400 ring-1 ring-red-400/20">
                <Webhook className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-xl font-black tracking-tight">
                  Webhook do checkout da assinatura
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-zinc-400">
                  É o webhook que confirma o pagamento mensal do restaurante ao aluno dono do SaaS.
                </p>
              </div>
            </div>
            <StatusBadge
              ready={false}
              label={
                data?.checkout.configured
                  ? "Secrets detectados; integração pendente"
                  : "Escolha o provedor"
              }
            />
          </div>
        </div>

        <div className="space-y-7 p-5 sm:p-7">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-center gap-2 font-black text-emerald-950">
                <ShoppingCart className="h-4 w-4" /> Checkout do pedido do restaurante
              </div>
              <p className="mt-2 text-xs leading-5 text-emerald-900/80">
                É o carrinho em <code>/pedir/restaurante</code>. O consumidor escolhe produtos e
                paga na entrega ou retirada. Ele já existe e não deve ser misturado com a cobrança
                da assinatura do software.
              </p>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
              <div className="flex items-center gap-2 font-black text-blue-950">
                <Webhook className="h-4 w-4" /> Checkout da assinatura do SaaS
              </div>
              <p className="mt-2 text-xs leading-5 text-blue-900/80">
                É onde o restaurante paga o plano mensal ao aluno. O checkout externo avisa o
                FoodControl por webhook; somente esse aviso validado pode ativar, suspender ou
                marcar inadimplência.
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-black uppercase tracking-[.12em] text-zinc-500">
              Fluxo correto
            </h3>
            <div className="mt-4 grid gap-3 md:grid-cols-5">
              {[
                ["1", "Checkout externo", "Stripe, Appmax, Kiwify, Hotmart ou outro"],
                ["2", "Webhook backend", "Recebe o evento sem depender do navegador"],
                ["3", "Validação", "Confere assinatura, segredo e ID do evento"],
                ["4", "Atualização", "Altera plano e status do restaurante"],
                ["5", "Registro", "Salva resultado para auditoria e suporte"],
              ].map(([number, title, detail], index) => (
                <div
                  key={title}
                  className="relative rounded-2xl border border-zinc-200 bg-zinc-50 p-4"
                >
                  <span className="text-xs font-black text-red-600">{number}</span>
                  <div className="mt-2 text-sm font-black">{title}</div>
                  <p className="mt-1 text-[11px] leading-4 text-zinc-500">{detail}</p>
                  {index < 4 && (
                    <ArrowRight className="absolute -right-2.5 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 rounded-full bg-white text-zinc-300 md:block" />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-zinc-200">
            <div className="grid grid-cols-[.8fr_1.2fr] bg-zinc-100 px-4 py-3 text-[10px] font-black uppercase tracking-wider text-zinc-500 sm:grid-cols-[1fr_1fr_1.5fr]">
              <span>Evento</span>
              <span className="hidden sm:block">Ação segura</span>
              <span>O que nunca fazer</span>
            </div>
            {[
              [
                "Pagamento aprovado",
                "Ativar após validação persistida",
                "Ativar pela página de sucesso",
              ],
              ["Falha / vencido", "Marcar inadimplente e avisar", "Apagar restaurante ou pedidos"],
              ["Reembolso", "Suspender e preservar os dados", "Ignorar porque já foi pago"],
              ["Chargeback", "Suspender e abrir alerta", "Confiar apenas no e-mail recebido"],
              ["Cancelamento", "Respeitar o fim do ciclo", "Cortar acesso sem conferir a data"],
            ].map(([event, action, never]) => (
              <div
                key={event}
                className="grid grid-cols-[.8fr_1.2fr] border-t border-zinc-200 px-4 py-3 text-xs sm:grid-cols-[1fr_1fr_1.5fr]"
              >
                <span className="font-bold text-zinc-900">{event}</span>
                <span className="hidden text-zinc-600 sm:block">{action}</span>
                <span className="text-zinc-500">{never}</span>
              </div>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
              <h3 className="flex items-center gap-2 text-sm font-black">
                <ClipboardCopy className="h-4 w-4" /> Prompt de integração do checkout
              </h3>
              <p className="mt-2 text-xs leading-5 text-zinc-600">
                Substitua <strong>[NOME DO CHECKOUT]</strong> pelo provedor escolhido. O prompt
                obriga o Lovable a perguntar pela documentação antes de criar um webhook genérico e
                inseguro.
              </p>
              <Button
                className="mt-4 bg-zinc-950 text-white hover:bg-zinc-800"
                onClick={() => copyText(CHECKOUT_PROMPT, "Prompt do checkout")}
              >
                <ClipboardCopy className="mr-2 h-4 w-4" /> Copiar prompt do checkout
              </Button>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
              <h3 className="flex items-center gap-2 text-sm font-black text-amber-950">
                <CircleHelp className="h-4 w-4" /> Quando aparece a URL do webhook?
              </h3>
              <p className="mt-2 text-xs leading-5 text-amber-900/80">
                Depois de escolher o checkout e implementar a validação específica dele. Não existe
                uma URL genérica segura para todos os gateways. O Lovable deverá entregar uma rota
                semelhante a:
              </p>
              <code className="mt-3 block break-all rounded-xl bg-white p-3 text-[11px] text-zinc-700">
                https://SEU-DOMINIO/api/public/billing-webhook/PROVEDOR
              </code>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 p-5">
            <h3 className="text-sm font-black">Checklist antes de considerar o checkout pronto</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                "Secret salvo pelo formulário seguro",
                "Assinatura inválida retorna erro",
                "Mesmo evento não processa duas vezes",
                "Pagamento aprovado ativa uma vez",
                "Reembolso e chargeback suspendem",
                "Log mostra evento sem expor segredo",
              ].map((item) => (
                <div key={item} className="flex gap-2 text-xs leading-5 text-zinc-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {item}
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
