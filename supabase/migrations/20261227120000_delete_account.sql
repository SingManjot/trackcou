-- Lets people delete their own account. Everything they own goes with it, their
-- partner is unlinked and keeps their own data, and it cannot be undone.
-- It takes no arguments, so it can only ever delete the person calling it.

create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_account() from public, anon, authenticated;
grant execute on function public.delete_account() to authenticated;
