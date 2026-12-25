-- Candidate only. Do not execute against production until institutional approval.
-- Sentinel denies every real account until explicitly replaced by approved administrator UUID.
begin;
create table public.party_points_state (
  owner_id uuid not null default auth.uid(),
  _id text not null check (_id = 'admin_account_v2'),
  key text not null check (key = 'main_admin_account_v2'),
  salt text not null check (length(salt) > 0),
  iv text not null check (length(iv) > 0),
  data text not null check (length(data) between 1 and 950000),
  revision bigint not null check (revision >= 1),
  "updatedAt" bigint not null,
  "recoveredAt" bigint,
  primary key (owner_id, _id),
  unique (owner_id, key)
);
alter table public.party_points_state enable row level security;
revoke all on public.party_points_state from public, anon, authenticated;
grant select on public.party_points_state to authenticated;
grant insert (_id, key, salt, iv, data, revision, "updatedAt", "recoveredAt") on public.party_points_state to authenticated;
grant update (iv, data, revision, "updatedAt") on public.party_points_state to authenticated;
create policy approved_admin_account_only on public.party_points_state
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    and owner_id = '00000000-0000-4000-8000-000000000000'::uuid
  )
  with check (
    owner_id = (select auth.uid())
    and owner_id = '00000000-0000-4000-8000-000000000000'::uuid
  );
-- Server also rejects skipped revisions, unchanged IVs and immutable metadata changes.
create function public.party_points_require_next_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.revision <> old.revision + 1 or new.iv = old.iv
     or new.owner_id <> old.owner_id or new._id <> old._id
     or new.key <> old.key or new.salt <> old.salt
     or new."recoveredAt" is distinct from old."recoveredAt" then
    raise exception 'invalid revision transition';
  end if;
  return new;
end;
$$;
create trigger party_points_revision_guard before update on public.party_points_state
for each row execute function public.party_points_require_next_revision();
commit;
