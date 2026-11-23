create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
      and (_user_id = auth.uid() or coalesce(auth.role(), '') not in ('authenticated', 'anon'))
  )
$$;

create or replace function public.admin_set_user_status(_user_id uuid, _status public.account_status)
returns void language plpgsql security definer set search_path = public as $$
declare _actor uuid := auth.uid();
begin
  if not public.is_super_admin(_actor) then raise exception 'not_authorized'; end if;
  if _user_id = _actor then raise exception 'cannot_change_own_account'; end if;
  if exists (select 1 from public.user_roles where user_id = _user_id and role = 'super_admin') then
    raise exception 'cannot_change_super_admin';
  end if;
  update public.profiles set status = _status where id = _user_id;
  if not found then raise exception 'user_not_found'; end if;
  perform public.write_audit(_actor, 'user.status', 'user', _user_id::text, jsonb_build_object('status', _status));
end $$;

create or replace function public.admin_adjust_credits(_user_id uuid, _amount bigint, _reason text)
returns bigint language plpgsql security definer set search_path = public as $$
declare _actor uuid := auth.uid(); _bal bigint;
begin
  if not public.is_super_admin(_actor) then raise exception 'not_authorized'; end if;
  if _user_id = _actor then raise exception 'cannot_adjust_own_account'; end if;
  if _amount is null or _amount = 0 or abs(_amount) > 10000000 then raise exception 'invalid_amount'; end if;
  if _reason is null or length(trim(_reason)) < 3 then raise exception 'reason_required'; end if;
  update public.credit_balances set balance = balance + _amount where user_id = _user_id and balance + _amount >= 0
    returning balance into _bal;
  if not found then raise exception 'insufficient_balance'; end if;
  insert into public.credit_transactions (user_id, type, amount, balance_after, description, created_by)
    values (_user_id, case when _amount > 0 then 'admin_grant'::public.credit_tx_type else 'admin_deduct'::public.credit_tx_type end,
      _amount, _bal, left(trim(_reason), 300), _actor);
  perform public.write_audit(_actor, 'credits.adjust', 'user', _user_id::text, jsonb_build_object('amount', _amount, 'reason', left(trim(_reason), 300), 'balance_after', _bal));
  return _bal;
end $$;

revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.is_super_admin(uuid) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function public.is_super_admin(uuid) to authenticated, service_role;
revoke execute on function public.admin_adjust_credits(uuid, bigint, text) from public, anon;
revoke execute on function public.admin_set_user_status(uuid, public.account_status) from public, anon;
grant execute on function public.admin_adjust_credits(uuid, bigint, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, public.account_status) to authenticated;