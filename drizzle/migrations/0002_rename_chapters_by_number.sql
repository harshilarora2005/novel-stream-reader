create or replace function public.rename_chapters_by_number(p_book_id uuid)
returns integer language plpgsql set search_path to 'public' as $$
declare v_count int;
begin
  update public.chapters set title = 'Chapter ' || n where book_id = p_book_id;
  get diagnostics v_count = row_count;
  return v_count;
end; $$;
grant execute on function public.rename_chapters_by_number(uuid) to authenticated, service_role;