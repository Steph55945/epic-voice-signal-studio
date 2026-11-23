drop policy if exists "Anyone views settings" on public.app_settings;
create policy "Anyone views public feature flags" on public.app_settings for select to anon, authenticated
  using (key in ('payments_enabled', 'gpu_processing_enabled'));
create policy "Super admins view all settings" on public.app_settings for select to authenticated
  using (public.is_super_admin(auth.uid()));