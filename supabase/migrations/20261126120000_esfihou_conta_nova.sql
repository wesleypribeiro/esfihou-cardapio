-- Sistema exclusivo do Esfihou!: conta nova entra no Esfihou como administradora
-- e ninguém cria outro restaurante. O cadastro público fica desligado no Supabase
-- (Authentication > Sign In / Providers > Allow new users to sign up), então só
-- entra quem a Koinonia convidar ou criar.

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _loja uuid;
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data->>'full_name')
  ON CONFLICT (user_id) DO NOTHING;

  SELECT id INTO _loja FROM public.company WHERE slug = 'esfihou';
  IF _loja IS NOT NULL THEN
    INSERT INTO public.company_user (company_id, user_id, email, nome, role)
    VALUES (_loja, NEW.id, NEW.email, NEW.raw_user_meta_data->>'full_name', 'admin')
    ON CONFLICT (company_id, user_id) DO NOTHING;
    INSERT INTO public.user_roles (user_id, role, company_id)
    VALUES (NEW.id, 'admin', _loja)
    ON CONFLICT (user_id, role, company_id) DO NOTHING;
  END IF;
  RETURN NEW;
END; $function$;

REVOKE EXECUTE ON FUNCTION public.create_own_company_v1 FROM PUBLIC, anon, authenticated;
