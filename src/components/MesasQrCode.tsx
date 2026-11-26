import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, Printer, QrCode } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BASE_PATH, caminho } from "@/lib/base-path";

// Café da Ane: um QR Code por mesa. O cliente lê, abre o cardápio já com a mesa
// e o pedido chega no painel como "no salão", na mesa certa.
type Mesa = { id: string; name: string; qr_token: string };

export function MesasQrCode({ companyId }: { companyId: string }) {
  const [qrs, setQrs] = useState<Record<string, string>>({});

  const { data: slug } = useQuery({
    queryKey: ["qr-mesas-slug", companyId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("company")
        .select("slug")
        .eq("id", companyId)
        .single();
      if (error) throw error;
      return String(data.slug);
    },
  });

  const { data: mesas = [] } = useQuery({
    queryKey: ["qr-mesas", companyId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("dining_table")
        .select("id,name,qr_token")
        .eq("company_id", companyId)
        .eq("active", true)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Mesa[];
    },
  });

  const linkDaMesa = (mesa: Mesa) =>
    typeof window === "undefined" || !slug
      ? ""
      : `${window.location.origin}${BASE_PATH}/pedir/${slug}?mesa=${mesa.qr_token}`;

  useEffect(() => {
    let ativo = true;
    if (!slug || mesas.length === 0) return;
    Promise.all(
      mesas.map(async (mesa) => [
        mesa.id,
        await QRCode.toDataURL(linkDaMesa(mesa), {
          width: 512,
          margin: 2,
          color: { dark: "#3B2716" },
        }),
      ]),
    ).then((pares) => ativo && setQrs(Object.fromEntries(pares)));
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, mesas]);

  function imprimirTodos() {
    const janela = window.open("", "_blank");
    if (!janela) return;
    const cartoes = mesas
      .map(
        (mesa) =>
          `<div class="c"><img src="${qrs[mesa.id] ?? ""}" alt=""><b>${mesa.name}</b><span>Aponte a câmera e faça o pedido</span></div>`,
      )
      .join("");
    janela.document.write(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code das mesas</title><style>
      body{font-family:system-ui,sans-serif;color:#3B2716;margin:0;padding:16px}
      .g{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
      .c{border:1.5px dashed #865D39;border-radius:16px;padding:16px;text-align:center;break-inside:avoid}
      .c img{width:70%;display:block;margin:0 auto 8px}.c b{display:block;font-size:26px}.c span{font-size:14px}
      </style></head><body><div class="g">${cartoes}</div><script>onload=()=>print()</script></body></html>`,
    );
    janela.document.close();
  }

  return (
    <Card className="mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <QrCode className="h-5 w-5 text-primary" /> QR Code das mesas
          </h2>
          <p className="text-sm text-muted-foreground">
            Imprima e cole em cada mesa. O pedido chega aqui como pedido do salão.
          </p>
        </div>
        <Button onClick={imprimirTodos} disabled={mesas.length === 0}>
          <Printer className="mr-2 h-4 w-4" /> Imprimir todos
        </Button>
      </div>
      {mesas.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Cadastre as mesas acima para gerar os QR Codes.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {mesas.map((mesa) => (
            <div key={mesa.id} className="rounded-xl border p-3 text-center">
              {qrs[mesa.id] ? (
                <img
                  src={qrs[mesa.id]}
                  alt={`QR Code da ${mesa.name}`}
                  className="mx-auto w-full"
                />
              ) : (
                <div className="aspect-square animate-pulse rounded bg-muted" />
              )}
              <div className="mt-2 font-semibold">{mesa.name}</div>
              <a
                href={qrs[mesa.id]}
                download={`qr-${mesa.name.toLowerCase().replace(/\s+/g, "-")}.png`}
                className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                <Download className="h-4 w-4" /> Baixar
              </a>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
