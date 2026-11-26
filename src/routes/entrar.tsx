import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { normalizeEmail } from "@/lib/input-format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BASE_PATH, caminho } from "@/lib/base-path";

export const Route = createFileRoute("/entrar")({
  head: () => ({
    meta: [{ title: "Painel | Esfihou!" }, { name: "robots", content: "noindex" }],
  }),
  component: Entrar,
});

function Brand() {
  return (
    <img src={caminho("/esfihou/logo.webp")} alt="Esfihou!" className="h-auto w-24" />
  );
}

function Entrar() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: normalizeEmail(email),
      password,
    });
    setLoading(false);
    if (error) return toast.error("Não foi possível entrar. Confira e-mail e senha.");
    toast.success("Bem-vindo!");
    navigate({ to: "/app/pedidos" });
  };

  const signup = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    const normalizedEmail = normalizeEmail(email);
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        emailRedirectTo: window.location.origin + BASE_PATH + "/app/pedidos",
        data: { full_name: fullName.trim() },
      },
    });
    if (error) {
      setLoading(false);
      return toast.error("Não foi possível criar a conta. Revise os dados informados.");
    }
    if (!data.session) {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (signInError) {
        setLoading(false);
        return toast.error("Conta criada. Confirme seu e-mail para continuar.");
      }
    }
    setLoading(false);
    toast.success("Conta criada!");
    navigate({ to: "/app/pedidos" });
  };

  return (
    <div className="min-h-screen bg-[#f7f6f3] lg:grid lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden overflow-hidden esf-noite p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Link to="/" className="relative text-xl">
          <Brand />
        </Link>
        <div className="relative max-w-xl py-16">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-orange-300">
            <Sparkles className="h-3.5 w-3.5" /> Painel do Esfihou
          </div>
          <h1 className="mt-6 text-5xl font-black leading-[1.05] tracking-[-0.045em]">
            Pedidos da entrega e da retirada num lugar só.
          </h1>
          <p className="mt-5 max-w-lg leading-7 text-zinc-400">
            Receba os pedidos do cardápio, mande para a cozinha e acompanhe cada entrega.
          </p>
          <div className="mt-8 space-y-3 text-sm text-zinc-300">
            {[
              "Cardápio com os preços de hoje",
              "Tela da cozinha ao vivo",
              "Sem comissão por pedido",
            ].map((item) => (
              <div key={item} className="flex items-center gap-3">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500/15">
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                </span>
                {item}
              </div>
            ))}
          </div>
        </div>
        <div className="relative flex items-center gap-2 text-xs text-zinc-500">
          <ShieldCheck className="h-4 w-4" /> Acesso seguro e dados separados por restaurante.
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <Link to="/" className="text-lg">
              <Brand />
            </Link>
            <Button asChild variant="ghost" size="sm">
              <Link to="/">
                <ArrowLeft className="mr-1 h-4 w-4" /> Voltar
              </Link>
            </Button>
          </div>
          <div className="mb-6">
            <div className="text-sm font-semibold text-[#C81E16]">Área do Esfihou!</div>
            <h2 className="mt-1 text-3xl font-black tracking-tight">Entrar no painel</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-500">
              Use o e-mail e a senha da sua conta.
            </p>
          </div>
          <Card className="rounded-3xl border-zinc-200 bg-white p-5 shadow-xl shadow-zinc-900/5 sm:p-7">
            <Tabs defaultValue="login">
              <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-zinc-100 p-1">
                <TabsTrigger value="login" className="rounded-lg">
                  Entrar
                </TabsTrigger>
                <TabsTrigger value="signup" className="rounded-lg">
                  Criar conta
                </TabsTrigger>
              </TabsList>
              <TabsContent value="login" className="mt-6">
                <form onSubmit={login} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email">E-mail</Label>
                    <Input
                      id="login-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="voce@email.com"
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="login-password">Senha</Label>
                      <Link
                        to="/esqueci-senha"
                        className="text-xs font-semibold text-red-600 hover:underline"
                      >
                        Esqueci a senha
                      </Link>
                    </div>
                    <Input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="h-11"
                    />
                  </div>
                  <Button
                    type="submit"
                    className="h-11 w-full rounded-xl bg-[#2A1F17] text-white hover:bg-[#271a0d]"
                    disabled={loading}
                  >
                    {loading ? (
                      "Entrando…"
                    ) : (
                      <>
                        Entrar <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                </form>
              </TabsContent>
              <TabsContent value="signup" className="mt-6">
                <form onSubmit={signup} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-name">Nome completo</Label>
                    <Input
                      id="signup-name"
                      required
                      minLength={2}
                      autoComplete="name"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="Seu nome"
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-email">E-mail profissional</Label>
                    <Input
                      id="signup-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="voce@email.com"
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-password">Crie uma senha</Label>
                    <Input
                      id="signup-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="h-11"
                    />
                    <p className="text-[11px] text-zinc-500">Use pelo menos 6 caracteres.</p>
                  </div>
                  <Button
                    type="submit"
                    className="h-11 w-full rounded-xl bg-[#C81E16] text-white hover:bg-[#6E4A2D]"
                    disabled={loading}
                  >
                    {loading ? (
                      "Criando…"
                    ) : (
                      <>
                        Continuar para configuração <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </Card>
          <div className="mt-5 text-center text-xs text-zinc-500">
            <Link to="/" className="font-bold text-zinc-900 hover:underline">
              Ver o cardápio do café
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
