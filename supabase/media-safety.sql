alter table public.examples add column if not exists puppy_preview_path text;
alter table public.examples add column if not exists adult_preview_path text;
grant select(puppy_preview_path,adult_preview_path) on public.examples to anon;
alter table private.media_cleanup add column if not exists not_before timestamptz not null default now();
alter table private.media_cleanup add column if not exists example_id uuid;
alter table private.media_cleanup add column if not exists preserve_approved boolean not null default false;
create table private.media_review_locks(example_id uuid primary key, operation_id uuid not null, expires_at timestamptz not null);
alter table private.media_review_locks enable row level security;
revoke all on private.media_review_locks from public,anon,authenticated;
grant all on private.media_review_locks to service_role;
create function public.start_media_review(p_id uuid,p_actor uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare token uuid:=gen_random_uuid(); claimed uuid;
begin
 if not exists(select 1 from public.moderators where user_id=p_actor) then raise exception 'Нет доступа'; end if;
 insert into private.media_review_locks(example_id,operation_id,expires_at) values(p_id,token,now()+interval '10 minutes')
 on conflict(example_id) do update set operation_id=excluded.operation_id,expires_at=excluded.expires_at
 where private.media_review_locks.expires_at<now() returning operation_id into claimed;
 if claimed is null then raise exception 'Карточка уже обрабатывается. Повторите действие позже.'; end if;
 return claimed;
end; $$;
create function public.end_media_review(p_id uuid,p_operation uuid) returns void
language sql security invoker set search_path='' as $$
 delete from private.media_review_locks where example_id=p_id and operation_id=p_operation;
$$;
create function public.prepare_public_photo_copy(p_id uuid,p_actor uuid,p_operation uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare row public.examples;
begin
 if not exists(select 1 from public.moderators where user_id=p_actor) then raise exception 'Нет доступа'; end if;
 if not exists(select 1 from private.media_review_locks where example_id=p_id and operation_id=p_operation and expires_at>now()) then raise exception 'Операция завершилась'; end if;
 select * into row from public.examples where id=p_id;
 if not found then raise exception 'Карточка не найдена'; end if;
 insert into private.media_cleanup(id,files,not_before,example_id,preserve_approved)
 values(p_operation,jsonb_build_object('public-photos',to_jsonb(array_remove(array[row.puppy_path,row.adult_path,row.puppy_preview_path,row.adult_preview_path,p_id::text||'/puppy-preview.jpg',p_id::text||'/adult-preview.jpg'],null))),now()+interval '11 minutes',p_id,true);
end; $$;
create function public.retry_public_photo_cleanup(p_operation uuid) returns void
language sql security invoker set search_path='' as $$
 update private.media_cleanup set not_before=now() where id=p_operation;
$$;
create or replace function public.pending_media_cleanup() returns jsonb
language sql security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(j)),'[]'::jsonb) from
 (select id,files,example_id,preserve_approved from private.media_cleanup where not_before<=now() order by created_at limit 50) j;
$$;
create or replace function public.review_example(p_id uuid,p_actor uuid,p_action text,p_reason text,p_changes jsonb)
returns void language plpgsql security invoker set search_path=public as $$
declare actor_email text; old_row public.examples;
begin
  select email into actor_email from public.moderators where user_id=p_actor;
  if actor_email is null then raise exception 'Нет доступа к модерации'; end if;
  if p_action not in ('approve','reject') then raise exception 'Неизвестное действие'; end if;
  select * into old_row from public.examples where id=p_id for update;
  if not found then raise exception 'Заявка не найдена'; end if;
  if p_action='reject' and length(trim(p_reason))=0 then raise exception 'Укажите причину'; end if;
  if p_action='reject' then
    insert into private.media_cleanup(files,example_id,preserve_approved)
    values(jsonb_build_object('public-photos',to_jsonb(array_remove(array[old_row.puppy_path,old_row.adult_path,old_row.puppy_preview_path,old_row.adult_preview_path],null))),p_id,true);
  end if;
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


create function public.review_example(p_id uuid,p_actor uuid,p_action text,p_reason text,p_changes jsonb,p_operation uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from private.media_review_locks where example_id=p_id and operation_id=p_operation and expires_at>now()) then raise exception 'Операция завершилась'; end if;
 perform public.review_example(p_id,p_actor,p_action,p_reason,p_changes);
 if p_action='approve' then delete from private.media_cleanup where id=p_operation; end if;
end; $$;
revoke all on function public.start_media_review(uuid,uuid),public.end_media_review(uuid,uuid),public.prepare_public_photo_copy(uuid,uuid,uuid),public.retry_public_photo_cleanup(uuid),public.review_example(uuid,uuid,text,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.start_media_review(uuid,uuid),public.end_media_review(uuid,uuid),public.prepare_public_photo_copy(uuid,uuid,uuid),public.retry_public_photo_cleanup(uuid),public.review_example(uuid,uuid,text,text,jsonb,uuid) to service_role;

create or replace function public.delete_example_media(p_id uuid,p_actor uuid,p_kind text)
returns void language plpgsql security invoker set search_path=public as $$
declare old_row public.examples; actor_email text; paths jsonb; cleanup jsonb;
begin
  select email into actor_email from public.moderators where user_id=p_actor;
  if actor_email is null then raise exception 'Нет доступа к модерации'; end if;
  if p_kind not in ('puppy','adult','example') then raise exception 'Неизвестное действие'; end if;
  select * into old_row from public.examples where id=p_id for update;
  if not found then raise exception 'Пример не найден'; end if;
  if p_kind='example' then
    paths=to_jsonb(array_remove(array[old_row.puppy_path,old_row.adult_path,old_row.puppy_preview_path,old_row.adult_preview_path],null));
    cleanup=jsonb_build_object('incoming-photos',paths,'public-photos',paths,
      'genetic-tests',case when old_row.test_path is null then '[]'::jsonb else jsonb_build_array(old_row.test_path) end);
  else
    if old_row.puppy_path is null or old_row.adult_path is null then
      raise exception 'Единственное фото нельзя удалить отдельно — удалите весь пример';
    end if;
    paths=to_jsonb(array_remove(array[case when p_kind='puppy' then old_row.puppy_path else old_row.adult_path end,case when p_kind='puppy' then old_row.puppy_preview_path else old_row.adult_preview_path end],null));
    cleanup=jsonb_build_object('incoming-photos',paths,'public-photos',paths);
  end if;
  insert into private.media_cleanup(files) values(cleanup);
  insert into public.review_history(example_id,actor_id,actor_email,action,reason,changes)
    values(p_id,p_actor,actor_email,'delete-'||p_kind,'',jsonb_build_object('example_id',p_id,'kind',p_kind));
  if p_kind='example' then delete from public.examples where id=p_id;
  elsif p_kind='puppy' then update public.examples set puppy_path=null,puppy_preview_path=null,puppy_age=null,reviewed_by=p_actor,reviewed_at=now() where id=p_id;
  else update public.examples set adult_path=null,adult_preview_path=null,adult_age=null,reviewed_by=p_actor,reviewed_at=now() where id=p_id;
  end if;
end;
$$;
revoke all on function public.delete_example_media(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.delete_example_media(uuid,uuid,text) to service_role;

