import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronDown, Copy, Lightbulb, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { demoAIInsightsPremium } from "@/lib/demoData";

const PRIORITY_STYLES: Record<string, string> = {
  ALTA: "border-red-200 bg-red-100 text-red-700",
  MÉDIA: "border-amber-200 bg-amber-100 text-amber-700",
  OPORTUNIDADE: "border-emerald-200 bg-emerald-100 text-emerald-700",
};

export const Route = createFileRoute("/demo/ai-growth")({ component: Page });

function Page() {
  const [openId, setOpenId] = useState<string | null>(demoAIInsightsPremium[0]?.id ?? null);
  const customers = new Set(demoAIInsightsPremium.flatMap((insight) => insight.clientes)).size;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Crescimento"
        description="Oportunidades calculadas sobre a operação fictícia da demonstração"
        actions={<Badge variant="outline">Dados demonstrativos</Badge>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Oportunidades" value={demoAIInsightsPremium.length} />
        <KpiCard label="Clientes envolvidos" value={customers} />
        <KpiCard
          label="Prioridade alta"
          value={demoAIInsightsPremium.filter((item) => item.priority === "ALTA").length}
        />
        <KpiCard label="Ações automáticas" value="Nenhuma" hint="Você mantém o controle" />
      </div>

      <Card className="overflow-hidden border-zinc-200 bg-zinc-950 p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-red-500 to-orange-400">
              <Sparkles className="h-6 w-6" />
            </span>
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-orange-300">
                Leitura da demo
              </div>
              <h2 className="mt-1 text-xl font-bold">
                Priorize o que pode melhorar a próxima semana
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-400">
                Os cartões abaixo explicam o sinal encontrado e deixam a ação nas mãos do
                restaurante.
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        {demoAIInsightsPremium.map((insight) => {
          const open = openId === insight.id;
          return (
            <Collapsible
              key={insight.id}
              open={open}
              onOpenChange={(value) => setOpenId(value ? insight.id : null)}
            >
              <Card className="overflow-hidden">
                <CollapsibleTrigger asChild>
                  <button className="flex w-full items-center gap-4 p-5 text-left transition hover:bg-muted/40">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-50 text-red-600">
                      <Lightbulb className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${PRIORITY_STYLES[insight.priority]}`}
                        >
                          {insight.priority}
                        </span>
                        {insight.count > 0 && (
                          <Badge variant="outline">
                            <Users className="mr-1 h-3 w-3" />
                            {insight.count} clientes
                          </Badge>
                        )}
                      </div>
                      <h3 className="mt-2 font-semibold">{insight.title}</h3>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 text-muted-foreground transition ${open ? "rotate-180" : ""}`}
                    />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="space-y-4 border-t bg-muted/25 p-5">
                    {insight.clientes.length > 0 && (
                      <div>
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Exemplos desta base fictícia
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {insight.clientes.map((customer) => (
                            <Badge key={customer} variant="secondary">
                              {customer}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Mensagem sugerida para revisão
                      </div>
                      <blockquote className="rounded-r-xl border-l-4 border-red-500 bg-card px-4 py-3 text-sm leading-6">
                        {insight.mensagem}
                      </blockquote>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(insight.mensagem)
                          .then(() => toast.success("Mensagem copiada"))
                      }
                    >
                      <Copy className="mr-1.5 h-3.5 w-3.5" /> Copiar mensagem
                    </Button>
                  </div>
                </CollapsibleContent>
              </Card>
            </Collapsible>
          );
        })}
      </div>

      <Card className="border-blue-200 bg-blue-50 p-5 text-sm leading-6 text-blue-950">
        No painel real, receita, recorrência e satisfação são calculadas somente com os dados do
        próprio restaurante. Nenhuma campanha é disparada automaticamente.
      </Card>
    </div>
  );
}
