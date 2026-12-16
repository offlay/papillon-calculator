-- Только агрегированные размеры; имена и ссылки закрытых файлов не возвращаются.
create or replace function public.photo_storage_usage(p_actor uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if not exists(select 1 from public.moderators where user_id=p_actor and role='admin') then
    raise exception 'Только для администратора';
  end if;
  select jsonb_build_object(
    'bytes',coalesce(sum(bytes),0),
    'files',coalesce(sum(files),0),
    'buckets',coalesce(jsonb_agg(jsonb_build_object('id',bucket_id,'bytes',bytes,'files',files)),'[]'::jsonb),
    'checkedAt',now()
  ) into result from (
    select bucket_id,count(*) as files,
      coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::numeric else 0 end),0) as bytes
    from storage.objects group by bucket_id
  ) totals;
  return result;
end;
$$;
revoke all on function public.photo_storage_usage(uuid) from public,anon,authenticated;
grant execute on function public.photo_storage_usage(uuid) to service_role;
