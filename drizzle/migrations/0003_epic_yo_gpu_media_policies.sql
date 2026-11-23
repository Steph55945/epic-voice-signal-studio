create policy "Users upload own GPU inputs" on storage.objects for insert to authenticated
  with check (bucket_id = 'gpu-inputs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users read own GPU inputs" on storage.objects for select to authenticated
  using (bucket_id = 'gpu-inputs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete own GPU inputs" on storage.objects for delete to authenticated
  using (bucket_id = 'gpu-inputs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users read own GPU results" on storage.objects for select to authenticated
  using (bucket_id = 'gpu-outputs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Super admins read GPU media" on storage.objects for select to authenticated
  using (bucket_id in ('gpu-inputs', 'gpu-outputs') and public.is_super_admin(auth.uid()));