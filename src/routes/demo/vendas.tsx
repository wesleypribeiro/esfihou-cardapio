import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SalesIntelligenceDashboard } from "@/components/SalesIntelligenceDashboard";
import { buildDemoSalesIntelligence, type SalesDateRange } from "@/lib/sales-intelligence";

export const Route = createFileRoute("/demo/vendas")({ component: SalesDemoPage });

function SalesDemoPage() {
  const [range, setRange] = useState<SalesDateRange>({ from: "2026-09-23", to: "2026-10-22" });
  const data = useMemo(() => buildDemoSalesIntelligence(range), [range]);

  return (
    <SalesIntelligenceDashboard
      demo
      data={data}
      range={range}
      onRangeChange={(next) => {
        if (next.from && next.to && next.from <= next.to) setRange(next);
      }}
    />
  );
}
