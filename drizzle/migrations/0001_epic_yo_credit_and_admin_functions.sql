-- ===== Credit operations (backend only) =====
create or replace function public.reserve_job_credits(_job_id uuid, _credits bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare _job public.processing_jobs; _new_balance bigint;
begin
  if _credits is null or _credits <= 0 then raise exception 'invalid_amount'; end if;
  select * into _job from public.processing_jobs where id = _job_id for update;
  if not found then raise exception 'job_not_found'; end if;
  if _job.status <> 'queued' or _job.reserved_credits > 0 or _job.unlimited then raise exception 'job_already_reserved'; end if;
  if exists (select 1 from public.profiles where id = _job.user_id and status <> 'active') then raise exception 'account_suspended'; end if;
  if public.is_super_admin(_job.user_id) then
    update public.processing_jobs set unlimited = true where id = _job_id;
    return 0;
  end if;
  update public.credit_balances set balance = balance - _credits, reserved = reserved + _credits
    where user_id = _job.user_id and balance >= _credits
    returning balance into _new_balance;
  if not found then raise exception 'insufficient_credits'; end if;
  update public.processing_jobs set reserved_credits = _credits where id = _job_id;
  insert into public.credit_transactions (user_id, type, amount, balance_after, job_id, description)
    values (_job.user_id, 'reservation', -_credits, _new_balance, _job_id, 'Credits held for processing');
  return _credits;
end $$;

-- Settles a finished job: releases the hold, then charges actual usage (capped by available balance; never negative).
create or replace function public.settle_job_credits(_job_id uuid, _actual_seconds numeric, _charge bigint, _output jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare _job public.processing_jobs; _bal bigint; _taken bigint;
begin
  if _charge is null or _charge < 0 or _actual_seconds is null or _actual_seconds < 0 then raise exception 'invalid_amount'; end if;
  select * into _job from public.processing_jobs where id = _job_id for update;
  if not found then raise exception 'job_not_found'; end if;
  if _job.status in ('completed', 'failed', 'cancelled') then return _job.charged_credits; end if;

  if _job.unlimited then
    update public.processing_jobs set status = 'completed', actual_seconds = _actual_seconds, charged_credits = 0,
      output = _output, completed_at = now() where id = _job_id;
    select balance into _bal from public.credit_balances where user_id = _job.user_id;
    insert into public.credit_transactions (user_id, type, amount, balance_after, job_id, description)
      values (_job.user_id, 'usage', 0, coalesce(_bal, 0), _job_id, 'Processing (Super Admin unlimited access)');
    return 0;
  end if;

  select balance into _bal from public.credit_balances where user_id = _job.user_id for update;
  if _job.reserved_credits > 0 then
    _bal := _bal + _job.reserved_credits;
    update public.credit_balances set balance = _bal, reserved = greatest(reserved - _job.reserved_credits, 0) where user_id = _job.user_id;
    insert into public.credit_transactions (user_id, type, amount, balance_after, job_id, description)
      values (_job.user_id, 'release', _job.reserved_credits, _bal, _job_id, 'Held credits released');
  end if;
  _taken := least(_charge, _bal);
  _bal := _bal - _taken;
  update public.credit_balances set balance = _bal, lifetime_used = lifetime_used + _taken where user_id = _job.user_id;
  insert into public.credit_transactions (user_id, type, amount, balance_after, job_id, description)
    values (_job.user_id, 'usage', -_taken, _bal, _job_id,
      case when _taken < _charge then 'Processing usage (capped at available balance)' else 'Processing usage' end);
  update public.processing_jobs set status = 'completed', actual_seconds = _actual_seconds, charged_credits = _taken,
    output = _output, completed_at = now() where id = _job_id;
  return _taken;
end $$;

create or replace function public.refund_job_credits(_job_id uuid, _reason text)
returns bigint language plpgsql security definer set search_path = public as $$
declare _job public.processing_jobs; _bal bigint;
begin
  select * into _job from public.processing_jobs where id = _job_id for update;
  if not found then raise exception 'job_not_found'; end if;
  if _job.status in ('completed', 'failed', 'cancelled') then return 0; end if;
  if _job.reserved_credits > 0 then
    update public.credit_balances set balance = balance + _job.reserved_credits, reserved = greatest(reserved - _job.reserved_credits, 0)
      where user_id = _job.user_id returning balance into _bal;
    insert into public.credit_transactions (user_id, type, amount, balance_after, job_id, description)
      values (_job.user_id, 'refund', _job.reserved_credits, _bal, _job_id, 'Refund for failed job');
  end if;
  update public.processing_jobs set status = 'failed', error = left(coalesce(_reason, 'Processing failed'), 500),
    charged_credits = 0, completed_at = now() where id = _job_id;
  return _job.reserved_credits;
end $$;

-- Allocates credits for a verified Paystack payment. Idempotent.
create or replace function public.allocate_payment_credits(_reference text, _amount_minor bigint, _currency text, _provider_tx_id text, _channel text)
returns boolean language plpgsql security definer set search_path = public as $$
declare _p public.payments; _bal bigint;
begin
  select * into _p from public.payments where reference = _reference for update;
  if not found then raise exception 'payment_not_found'; end if;
  if _p.status = 'success' then return false; end if;
  if _p.amount_minor <> _amount_minor or _p.currency <> _currency then
    update public.payments set status = 'failed', failure_reason = 'amount_or_currency_mismatch' where id = _p.id;
    perform public.write_audit(null, 'payment.mismatch', 'payment', _p.id::text,
      jsonb_build_object('expected', _p.amount_minor, 'received', _amount_minor, 'currency', _currency));
    return false;
  end if;
  update public.payments set status = 'success', verified_at = now(), provider_transaction_id = _provider_tx_id, channel = _channel,
    failure_reason = null where id = _p.id;
  update public.credit_balances set balance = balance + _p.credits, lifetime_purchased = lifetime_purchased + _p.credits
    where user_id = _p.user_id returning balance into _bal;
  insert into public.credit_transactions (user_id, type, amount, balance_after, payment_id, description)
    values (_p.user_id, 'purchase', _p.credits, _bal, _p.id, 'Credit purchase (Paystack)');
  perform public.write_audit(null, 'payment.verified', 'payment', _p.id::text,
    jsonb_build_object('reference', _reference, 'credits', _p.credits, 'currency', _currency, 'amount_minor', _amount_minor));
  return true;
end $$;

create or replace function public.mark_payment_failed(_reference text, _status public.payment_status, _reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _status not in ('failed', 'abandoned') then raise exception 'invalid_status'; end if;
  update public.payments set status = _status, failure_reason = left(_reason, 300)
    where reference = _reference and status = 'pending';
end $$;

-- ===== Super Admin operations (callable by signed-in users; checked inside) =====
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

create or replace function public.admin_set_user_status(_user_id uuid, _status public.account_status)
returns void language plpgsql security definer set search_path = public as $$
declare _actor uuid := auth.uid();
begin
  if not public.is_super_admin(_actor) then raise exception 'not_authorized'; end if;
  if _user_id = _actor then raise exception 'cannot_change_own_account'; end if;
  if public.is_super_admin(_user_id) then raise exception 'cannot_change_super_admin'; end if;
  update public.profiles set status = _status where id = _user_id;
  if not found then raise exception 'user_not_found'; end if;
  perform public.write_audit(_actor, 'user.status', 'user', _user_id::text, jsonb_build_object('status', _status));
end $$;

create or replace function public.admin_update_package(_package_id uuid, _name text, _credits integer, _price_ngn_kobo bigint, _price_usd_cents bigint, _is_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare _actor uuid := auth.uid(); _before public.pricing_packages;
begin
  if not public.is_super_admin(_actor) then raise exception 'not_authorized'; end if;
  if _name is null or length(trim(_name)) < 2 or length(_name) > 60 then raise exception 'invalid_name'; end if;
  if _credits is null or _credits <= 0 or _price_ngn_kobo is null or _price_ngn_kobo <= 0 then raise exception 'invalid_amount'; end if;
  if _price_usd_cents is not null and _price_usd_cents <= 0 then raise exception 'invalid_amount'; end if;
  select * into _before from public.pricing_packages where id = _package_id for update;
  if not found then raise exception 'package_not_found'; end if;
  update public.pricing_packages set name = trim(_name), credits = _credits, price_ngn_kobo = _price_ngn_kobo,
    price_usd_cents = _price_usd_cents, is_active = _is_active where id = _package_id;
  perform public.write_audit(_actor, 'package.update', 'pricing_package', _package_id::text, jsonb_build_object(
    'before', jsonb_build_object('name', _before.name, 'credits', _before.credits, 'ngn', _before.price_ngn_kobo, 'usd', _before.price_usd_cents, 'active', _before.is_active),
    'after', jsonb_build_object('name', trim(_name), 'credits', _credits, 'ngn', _price_ngn_kobo, 'usd', _price_usd_cents, 'active', _is_active)));
end $$;

create or replace function public.admin_set_setting(_key text, _value jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare _actor uuid := auth.uid();
begin
  if not public.is_super_admin(_actor) then raise exception 'not_authorized'; end if;
  if _key not in ('payments_enabled', 'gpu_processing_enabled') then raise exception 'unknown_setting'; end if;
  if jsonb_typeof(_value) <> 'boolean' then raise exception 'invalid_value'; end if;
  update public.app_settings set value = _value, updated_by = _actor where key = _key;
  perform public.write_audit(_actor, 'setting.update', 'setting', _key, jsonb_build_object('value', _value));
end $$;

-- ===== Function permissions =====
revoke execute on function public.write_audit(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_email_change() from public, anon, authenticated;
revoke execute on function public.reserve_job_credits(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.settle_job_credits(uuid, numeric, bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.refund_job_credits(uuid, text) from public, anon, authenticated;
revoke execute on function public.allocate_payment_credits(text, bigint, text, text, text) from public, anon, authenticated;
revoke execute on function public.mark_payment_failed(text, public.payment_status, text) from public, anon, authenticated;
grant execute on function public.write_audit(uuid, text, text, text, jsonb) to service_role;
grant execute on function public.reserve_job_credits(uuid, bigint) to service_role;
grant execute on function public.settle_job_credits(uuid, numeric, bigint, jsonb) to service_role;
grant execute on function public.refund_job_credits(uuid, text) to service_role;
grant execute on function public.allocate_payment_credits(text, bigint, text, text, text) to service_role;
grant execute on function public.mark_payment_failed(text, public.payment_status, text) to service_role;

revoke execute on function public.admin_adjust_credits(uuid, bigint, text) from public, anon;
revoke execute on function public.admin_set_user_status(uuid, public.account_status) from public, anon;
revoke execute on function public.admin_update_package(uuid, text, integer, bigint, bigint, boolean) from public, anon;
revoke execute on function public.admin_set_setting(text, jsonb) from public, anon;
grant execute on function public.admin_adjust_credits(uuid, bigint, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, public.account_status) to authenticated;
grant execute on function public.admin_update_package(uuid, text, integer, bigint, bigint, boolean) to authenticated;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;

revoke execute on function public.has_role(uuid, public.app_role) from anon;
revoke execute on function public.is_super_admin(uuid) from anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function public.is_super_admin(uuid) to authenticated, service_role;