-- Выполнить один раз в SQL Editor нового проекта Supabase.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin','moderator')),
  created_at timestamptz not null default now()
);
create function private.is_moderator() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.moderators where user_id=(select auth.uid()));
$$;
create function private.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.moderators where user_id=(select auth.uid()) and role='admin');
$$;
revoke all on function private.is_moderator(),private.is_admin() from public;
grant execute on function private.is_moderator(),private.is_admin() to authenticated;

create table public.examples (
  id uuid primary key,
  color_id text not null check(color_id in ('dy','sy','bs','at','red','dominant-black','recessive-black')),
  mask boolean not null default false,
  dog_name text not null check(length(dog_name) between 1 and 100),
  owner_name text not null check(length(owner_name) between 1 and 100),
  photo_credit text check(length(photo_credit)<=150),
  puppy_path text,
  puppy_age text,
  adult_path text,
  adult_age text,
  test_path text,
  contact_email text not null,
  comment text not null default '',
  consent_at timestamptz not null default now(),
  consent_version text not null default '2026-12-16-v1',
  evidence text not null default 'owner' check(evidence in ('owner','verified')),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check(puppy_path is not null or adult_path is not null),
  check(puppy_path is null or (puppy_age is not null and length(puppy_age) between 1 and 60)),
  check(adult_path is null or (adult_age is not null and length(adult_age) between 1 and 60)),
  check(not mask or color_id in ('dy','sy','bs','at'))
);
create index examples_status_created on public.examples(status,created_at);
create index examples_color on public.examples(color_id) where status='approved';

create table public.review_history (
  id bigint generated always as identity primary key,
  example_id uuid references public.examples(id) on delete set null,
  actor_id uuid references auth.users(id),
  actor_email text not null,
  action text not null,
  reason text not null default '',
  changes jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table public.upload_limits (
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index review_history_example_id on public.review_history(example_id);
create index review_history_actor_id on public.review_history(actor_id);
create index examples_reviewed_by on public.examples(reviewed_by);
create index upload_limits_ip_time on public.upload_limits(ip_hash,created_at);

alter table public.examples enable row level security;
alter table public.moderators enable row level security;
alter table public.review_history enable row level security;
alter table public.upload_limits enable row level security;

-- У anon нет разрешения SELECT на email, тест, комментарий и другие закрытые столбцы.
revoke all on public.examples, public.moderators, public.review_history, public.upload_limits from anon,authenticated;
grant select(id,color_id,mask,dog_name,owner_name,photo_credit,puppy_path,puppy_age,adult_path,adult_age,evidence,created_at,status) on public.examples to anon;
grant select on public.examples, public.moderators, public.review_history to authenticated;
create policy public_approved_examples on public.examples for select to anon using(status='approved');
create policy moderator_examples on public.examples for select to authenticated using((select private.is_moderator()));
create policy moderator_own_role on public.moderators for select to authenticated using(user_id=(select auth.uid()) or (select private.is_admin()));
create policy moderator_history on public.review_history for select to authenticated using((select private.is_moderator()));

-- Транзакционное ограничение загрузок. IP хранится только как salted hash.
create function public.consume_upload_limit(p_hash text) returns boolean language plpgsql security invoker set search_path=public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_hash,0));
  delete from public.upload_limits where created_at < now()-interval '1 day';
  if (select count(*) from public.upload_limits where ip_hash=p_hash and created_at>now()-interval '1 hour') >= 3
     or (select count(*) from public.upload_limits where ip_hash=p_hash) >= 10 then return false; end if;
  insert into public.upload_limits(ip_hash) values(p_hash);
  return true;
end;
$$;
revoke all on function public.consume_upload_limit(text) from public,anon,authenticated;
grant execute on function public.consume_upload_limit(text) to service_role;

-- Изменение записи и запись истории выполняются одной транзакцией.
create function public.review_example(p_id uuid,p_actor uuid,p_action text,p_reason text,p_changes jsonb)
returns void language plpgsql security invoker set search_path=public as $$
declare actor_email text; old_row public.examples;
begin
  select email into actor_email from public.moderators where user_id=p_actor;
  if actor_email is null then raise exception 'Нет доступа к модерации'; end if;
  if p_action not in ('approve','reject') then raise exception 'Неизвестное действие'; end if;
  select * into old_row from public.examples where id=p_id for update;
  if not found then raise exception 'Заявка не найдена'; end if;
  if p_action='reject' and length(trim(p_reason))=0 then raise exception 'Укажите причину'; end if;
  update public.examples set
    status=case when p_action='approve' then 'approved' else 'rejected' end,
    color_id=coalesce(p_changes->>'color_id',color_id),
    mask=coalesce((p_changes->>'mask')::boolean,mask),
    dog_name=coalesce(p_changes->>'dog_name',dog_name),
    owner_name=coalesce(p_changes->>'owner_name',owner_name),
    photo_credit=case when p_changes ? 'photo_credit' then nullif(trim(p_changes->>'photo_credit'),'') else photo_credit end,
    puppy_age=coalesce(p_changes->>'puppy_age',puppy_age),
    adult_age=coalesce(p_changes->>'adult_age',adult_age),
    evidence=case when p_action='approve' and (p_changes->>'verified')::boolean then 'verified' else 'owner' end,
    reviewed_by=p_actor,reviewed_at=now()
    where id=p_id;
  insert into public.review_history(example_id,actor_id,actor_email,action,reason,changes)
    values(p_id,p_actor,actor_email,p_action,left(p_reason,1000),jsonb_build_object('before',to_jsonb(old_row)-'contact_email'-'comment'-'test_path','after',p_changes));
end;
$$;
revoke all on function public.review_example(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.review_example(uuid,uuid,text,text,jsonb) to service_role;

-- Закрытые оригиналы и тесты не получают клиентских Storage policies.
-- Доступ только через Edge Function с проверкой роли и временной ссылкой.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('incoming-photos','incoming-photos',false,3145728,array['image/jpeg','image/png','image/webp']),
 ('genetic-tests','genetic-tests',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']),
 ('public-photos','public-photos',true,3145728,array['image/jpeg','image/png','image/webp']);

-- После создания первого пользователя в Authentication → Users:
-- insert into public.moderators(user_id,email,role)
-- select id,email,'admin' from auth.users where email='ВАШ_EMAIL';

grant all on public.examples,public.moderators,public.review_history,public.upload_limits to service_role;
grant usage,select on sequence public.review_history_id_seq to service_role;
