create or replace function public.move_chapter(p_id uuid, p_target int)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_book uuid;
  v_total int;
  v_to int;
begin
  select book_id into v_book from public.chapters where id = p_id;
  if v_book is null then
    raise exception 'Chapter not found';
  end if;

  select count(*) into v_total from public.chapters where book_id = v_book;
  v_to := least(greatest(coalesce(p_target, 1), 1), v_total);

  with others as (
    select id, row_number() over (order by n, id) as rk
    from public.chapters
    where book_id = v_book and id <> p_id
  ),
  target as (
    select id, case when rk < v_to then rk else rk + 1 end as np from others
    union all
    select p_id, v_to
  )
  update public.chapters c
  set n = 1000000 + t.np
  from target t
  where c.id = t.id;

  update public.chapters
  set n = n - 1000000
  where book_id = v_book and n >= 1000000;

  return v_to;
end;
$$;

create or replace function public.renumber_chapters(p_book_id uuid)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_count int;
begin
  with ord as (
    select id, row_number() over (order by n, id) as rk
    from public.chapters
    where book_id = p_book_id
  )
  update public.chapters c
  set n = 1000000 + o.rk
  from ord o
  where c.id = o.id;

  update public.chapters
  set n = n - 1000000
  where book_id = p_book_id and n >= 1000000;

  select count(*) into v_count from public.chapters where book_id = p_book_id;
  return v_count;
end;
$$;

grant execute on function public.move_chapter(uuid, int) to authenticated;
grant execute on function public.renumber_chapters(uuid) to authenticated;
grant execute on function public.move_chapter(uuid, int) to service_role;
grant execute on function public.renumber_chapters(uuid) to service_role;