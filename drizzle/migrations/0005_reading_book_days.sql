CREATE TABLE public.reading_book_days (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  day date NOT NULL,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  seconds integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, book_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reading_book_days TO authenticated;
GRANT ALL ON public.reading_book_days TO service_role;
ALTER TABLE public.reading_book_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own book days" ON public.reading_book_days FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.log_book_reading(p_day date, p_book uuid, p_seconds integer)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  INSERT INTO public.reading_book_days(user_id, day, book_id, seconds)
  VALUES (auth.uid(), p_day, p_book, p_seconds)
  ON CONFLICT (user_id, day, book_id) DO UPDATE SET seconds = reading_book_days.seconds + EXCLUDED.seconds;
$$;
GRANT EXECUTE ON FUNCTION public.log_book_reading(date, uuid, integer) TO authenticated;