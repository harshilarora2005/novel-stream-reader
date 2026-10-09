ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rating integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'reading',
  ADD COLUMN IF NOT EXISTS shelves text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS queue_pos integer;

CREATE TABLE public.reading_days (
  user_id uuid NOT NULL,
  day date NOT NULL,
  seconds integer NOT NULL DEFAULT 0,
  words integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reading_days TO authenticated;
GRANT ALL ON public.reading_days TO service_role;
ALTER TABLE public.reading_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own reading days" ON public.reading_days
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.log_reading(p_day date, p_seconds integer, p_words integer)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  INSERT INTO public.reading_days (user_id, day, seconds, words)
  VALUES (auth.uid(), p_day, greatest(0, least(p_seconds, 3600)), greatest(0, least(p_words, 200000)))
  ON CONFLICT (user_id, day) DO UPDATE
    SET seconds = public.reading_days.seconds + excluded.seconds,
        words = public.reading_days.words + excluded.words;
$$;
GRANT EXECUTE ON FUNCTION public.log_reading(date, integer, integer) TO authenticated;