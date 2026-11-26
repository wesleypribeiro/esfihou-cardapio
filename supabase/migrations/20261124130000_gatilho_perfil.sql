-- Café da Ane: a reconstrução do FoodControl trouxe a função mas não o gatilho.
-- Cria o perfil quando um usuário novo entra. bootstrap_super_admin fica sem gatilho de propósito.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
