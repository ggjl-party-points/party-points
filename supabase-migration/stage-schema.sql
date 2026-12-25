-- Staging only. Replace the sentinel UID with the dedicated synthetic-test
-- account's UID before applying. Never import an actual member backup here.
begin;
create table public.party_points_stage_state (
  owner_id uuid not null default auth.uid(),
  _id text not null check (_id = 'admin_account_v2'),
  key text not null check (key = 'main_admin_account_v2'),
  salt text not null check (length(salt) > 0),
  iv text not null check (length(iv) > 0),
  data text not null check (length(data) > 0),
  revision bigint not null check (revision >= 1),
  "updatedAt" bigint not null,
  "recoveredAt" bigint,
  primary key (owner_id, _id),
  unique (owner_id, key)
);
alter table public.party_points_stage_state enable row level security;
revoke all on public.party_points_stage_state from public, anon, authenticated;
grant select on public.party_points_stage_state to authenticated;
grant insert (_id, key, salt, iv, data, revision, "updatedAt", "recoveredAt") on public.party_points_stage_state to authenticated;
grant update (iv, data, revision, "updatedAt") on public.party_points_stage_state to authenticated;
create policy stage_test_account_only on public.party_points_stage_state
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    and owner_id = '00000000-0000-4000-8000-000000000000'::uuid
  )
  with check (
    owner_id = (select auth.uid())
    and owner_id = '00000000-0000-4000-8000-000000000000'::uuid
  );
commit;
