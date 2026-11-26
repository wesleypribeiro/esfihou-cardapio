import { createFileRoute } from "@tanstack/react-router";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  return !!secret && request.headers.get("authorization") === `Bearer ${secret}`;
}

export const Route = createFileRoute("/api/jobs/ifood-events")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!authorized(request)) return new Response("unauthorized", { status: 401 });
        try {
          const [{ supabaseAdmin }, { runIfoodEventSync }] = await Promise.all([
            import("@/integrations/supabase/client.server"),
            import("@/lib/ifood-sync.server"),
          ]);
          const result = await runIfoodEventSync({ db: supabaseAdmin, forcePoll: false });
          return Response.json(result);
        } catch (error) {
          console.error("[foodcontrol.ifood-sync]", error instanceof Error ? error.message : error);
          return Response.json({ error: "iFood unavailable" }, { status: 503 });
        }
      },
    },
  },
});
