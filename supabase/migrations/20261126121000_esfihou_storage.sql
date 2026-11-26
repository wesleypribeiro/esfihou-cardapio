-- Fotos do cardápio enviadas pelo painel: bucket público tenant-assets, cada loja na sua pasta.
CREATE EXTENSION IF NOT EXISTS http WITH SCHEMA extensions;
INSERT INTO storage.buckets (id, name, public) VALUES ('tenant-assets', 'tenant-assets', true) ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS tenant_assets_public_read ON storage.objects;
DROP POLICY IF EXISTS tenant_assets_insert_own ON storage.objects;
DROP POLICY IF EXISTS tenant_assets_update_own ON storage.objects;
DROP POLICY IF EXISTS tenant_assets_delete_own ON storage.objects;
CREATE POLICY tenant_assets_public_read ON storage.objects FOR SELECT TO public USING (bucket_id = 'tenant-assets');
CREATE POLICY tenant_assets_insert_own ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'tenant-assets' AND (public.is_super_admin() OR (storage.foldername(name))[1] = public.current_company_id()::text));
CREATE POLICY tenant_assets_update_own ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'tenant-assets' AND (public.is_super_admin() OR (storage.foldername(name))[1] = public.current_company_id()::text));
CREATE POLICY tenant_assets_delete_own ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'tenant-assets' AND (public.is_super_admin() OR (storage.foldername(name))[1] = public.current_company_id()::text));
