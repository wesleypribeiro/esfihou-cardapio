/* eslint-disable @typescript-eslint/no-explicit-any -- RPC is added by the isolated V2.4 migration. */
import { useState } from "react";
import { format, subDays } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { SalesIntelligenceDashboard } from "@/components/SalesIntelligenceDashboard";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import type { SalesDateRange, SalesIntelligence } from "@/lib/sales-intelligence";

export const Route = createFileRoute("/app/vendas")({ component: SalesPage });

function initialRange(): SalesDateRange {
  const to = new Date();
  return { from: format(subDays(to, 29), "yyyy-MM-dd"), to: format(to, "yyyy-MM-dd") };
}

function SalesPage() {
  const { companyId } = useAuth();
  const [range, setRange] = useState<SalesDateRange>(initialRange);
  const query = useQuery({
    queryKey: ["sales-intelligence-v1", companyId, range.from, range.to],
    enabled: Boolean(companyId && range.from && range.to && range.from <= range.to),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("sales_intelligence_v1", {
        _date_from: range.from,
        _date_to: range.to,
      });
      if (error) throw error;
      return data as SalesIntelligence;
    },
  });

  return (
    <SalesIntelligenceDashboard
      data={query.data}
      error={query.error instanceof Error ? query.error.message : null}
      loading={query.isLoading || query.isFetching}
      range={range}
      onRangeChange={(next) => {
        if (next.from && next.to && next.from <= next.to) setRange(next);
      }}
    />
  );
}
