import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Flame, LockKeyhole, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { normalizeEmail } from "@/lib/input-format";

export const Route = createFileRoute("/superadmin")({
  head: () => ({
    meta: [{ title: "Superadmin — FoodControl" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: SuperAdminLogin,
});

function SuperAdminLogin() {
  const navigate = useNavigate();
  const { loading: authLoading, session, isSuperAdmin } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && session && isSuperAdmin) {
      void navigate({ to: "/master/painel", replace: true });
    }
  }, [authLoading, isSuperAdmin, navigate, session]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizeEmail(email),
        password,
      });
      if (error) throw new Error("E-mail ou senha inválidos.");
      const { data: allowed, error: roleError } = await supabase.rpc("is_super_admin");
      if (roleError || allowed !== true) {
        await supabase.auth.signOut();
        throw new Error("Esta conta não possui acesso ao superadmin.");
      }
      toast.success("Acesso administrativo confirmado.");
      window.location.href = "/master/painel";
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível entrar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f6f2] text-zinc-950 lg:grid lg:grid-cols-[1.08fr_.92fr]">
      <section className="relative hidden overflow-hidden bg-zinc-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="absolute -right-28 -top-28 h-[520px] w-[520px] rounded-full bg-red-600/25 blur-3xl"
        />
        <div
          aria-hidden
          className="absolute -bottom-52 -left-24 h-[540px] w-[540px] rounded-full bg-orange-500/15 blur-3xl"
        />
        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-red-600 to-orange-400 shadow-lg shadow-red-950/40">
            <Flame className="h-5 w-5" />
          </span>
          <div>
            <div className="font-black tracking-tight">FoodControl</div>
            <div className="text-[10px] font-bold uppercase tracking-[.2em] text-zinc-500">
              Central proprietária
            </div>
          </div>
        </div>

        <div className="relative max-w-xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-red-400/20 bg-red-400/10 px-3 py-1.5 text-xs font-bold text-red-300">
            <ShieldCheck className="h-4 w-4" /> Ambiente administrativo separado
          </div>
          <h1 className="text-5xl font-black leading-[.98] tracking-[-.05em]">
            Toda a operação dos restaurantes em uma visão só.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-zinc-400">
            Receita da plataforma, saúde de cada restaurante, pedidos, clientes, cardápio e WhatsApp
            com acesso restrito ao proprietário do SaaS.
          </p>
        </div>

        <div className="relative grid grid-cols-3 gap-3 text-xs">
          {["Acesso restrito", "Dados globais", "Restaurantes separados"].map((item) => (
            <div
              key={item}
              className="rounded-2xl border border-white/10 bg-white/[.04] p-4 text-zinc-300"
            >
              {item}
            </div>
          ))}
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-2.5 font-black">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-red-600 to-orange-400 text-white">
                <Flame className="h-5 w-5" />
              </span>
              FoodControl
            </div>
            <Link to="/" className="text-sm font-semibold text-zinc-600 hover:text-zinc-950">
              Voltar
            </Link>
          </div>

          <div className="mb-6">
            <p className="text-xs font-black uppercase tracking-[.16em] text-red-600">
              Área do proprietário
            </p>
            <h2 className="mt-2 text-3xl font-black tracking-[-.04em]">Acessar o superadmin</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-600">
              Use exclusivamente a conta administrativa autorizada.
            </p>
          </div>

          <Card className="border-zinc-200 bg-white p-6 shadow-xl shadow-zinc-900/5 sm:p-7">
            <form className="space-y-5" onSubmit={submit}>
              <div className="space-y-2">
                <Label htmlFor="admin-email">E-mail administrativo</Label>
                <Input
                  id="admin-email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="admin@empresa.com"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-password">Senha</Label>
                <div className="relative">
                  <Input
                    id="admin-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-0 top-0 grid h-10 w-11 place-items-center text-zinc-500 hover:text-zinc-950"
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button
                type="submit"
                disabled={submitting || !email.trim() || !password}
                className="h-11 w-full bg-zinc-950 text-white hover:bg-zinc-800"
              >
                <LockKeyhole className="h-4 w-4" />
                {submitting ? "Validando…" : "Entrar na central"}
                {!submitting && <ArrowRight className="ml-auto h-4 w-4" />}
              </Button>
            </form>
          </Card>

          <p className="mt-5 text-center text-xs leading-5 text-zinc-500">
            O painel dos restaurantes continua em uma área separada. Este endereço não aparece na
            navegação pública.
          </p>
        </div>
      </section>
    </main>
  );
}
