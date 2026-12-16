alter table public.examples add column if not exists photo_credit text check(length(photo_credit)<=150);
grant select(photo_credit) on public.examples to anon;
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

