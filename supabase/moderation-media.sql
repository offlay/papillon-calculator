-- Дополнительные функции удаления: запись и очередь очистки меняются транзакционно.
create table private.media_cleanup (
  id uuid primary key default gen_random_uuid(),
  files jsonb not null,
  created_at timestamptz not null default now()
);
alter table private.media_cleanup enable row level security;
revoke all on private.media_cleanup from public,anon,authenticated;
grant usage on schema private to service_role;
grant all on private.media_cleanup to service_role;

create function public.delete_example_media(p_id uuid,p_actor uuid,p_kind text)
returns void language plpgsql security invoker set search_path=public as $$
declare old_row public.examples; actor_email text; paths jsonb; cleanup jsonb;
begin
  select email into actor_email from public.moderators where user_id=p_actor;
  if actor_email is null then raise exception 'Нет доступа к модерации'; end if;
  if p_kind not in ('puppy','adult','example') then raise exception 'Неизвестное действие'; end if;
  select * into old_row from public.examples where id=p_id for update;
  if not found then raise exception 'Пример не найден'; end if;
  if p_kind='example' then
    paths=to_jsonb(array_remove(array[old_row.puppy_path,old_row.adult_path],null));
    cleanup=jsonb_build_object('incoming-photos',paths,'public-photos',paths,
      'genetic-tests',case when old_row.test_path is null then '[]'::jsonb else jsonb_build_array(old_row.test_path) end);
  else
    if old_row.puppy_path is null or old_row.adult_path is null then
      raise exception 'Единственное фото нельзя удалить отдельно — удалите весь пример';
    end if;
    paths=jsonb_build_array(case when p_kind='puppy' then old_row.puppy_path else old_row.adult_path end);
    cleanup=jsonb_build_object('incoming-photos',paths,'public-photos',paths);
  end if;
  insert into private.media_cleanup(files) values(cleanup);
  insert into public.review_history(example_id,actor_id,actor_email,action,reason,changes)
    values(p_id,p_actor,actor_email,'delete-'||p_kind,'',jsonb_build_object('example_id',p_id,'kind',p_kind));
  if p_kind='example' then delete from public.examples where id=p_id;
  elsif p_kind='puppy' then update public.examples set puppy_path=null,puppy_age=null,reviewed_by=p_actor,reviewed_at=now() where id=p_id;
  else update public.examples set adult_path=null,adult_age=null,reviewed_by=p_actor,reviewed_at=now() where id=p_id;
  end if;
end;
$$;
revoke all on function public.delete_example_media(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.delete_example_media(uuid,uuid,text) to service_role;

create function public.pending_media_cleanup() returns jsonb language sql security invoker set search_path=public as $$
  select coalesce(jsonb_agg(to_jsonb(j)),'[]'::jsonb) from
    (select id,files from private.media_cleanup order by created_at limit 50) j;
$$;
create function public.complete_media_cleanup(p_id uuid) returns void language sql security invoker set search_path=public as $$
  delete from private.media_cleanup where id=p_id;
$$;
revoke all on function public.pending_media_cleanup(),public.complete_media_cleanup(uuid) from public,anon,authenticated;
grant execute on function public.pending_media_cleanup(),public.complete_media_cleanup(uuid) to service_role;

create function public.set_example_evidence(p_id uuid,p_actor uuid,p_evidence text)
returns void language plpgsql security invoker set search_path=public as $$
declare actor_email text; previous text;
begin
  select email into actor_email from public.moderators where user_id=p_actor;
  if actor_email is null then raise exception 'Нет доступа к модерации'; end if;
  if p_evidence not in ('owner','verified') then raise exception 'Неверное основание'; end if;
  select evidence into previous from public.examples where id=p_id for update;
  if not found then raise exception 'Пример не найден'; end if;
  update public.examples set evidence=p_evidence,reviewed_by=p_actor,reviewed_at=now() where id=p_id;
  insert into public.review_history(example_id,actor_id,actor_email,action,reason,changes)
    values(p_id,p_actor,actor_email,'set-evidence','',jsonb_build_object('before',previous,'after',p_evidence));
end;
$$;
revoke all on function public.set_example_evidence(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.set_example_evidence(uuid,uuid,text) to service_role;
