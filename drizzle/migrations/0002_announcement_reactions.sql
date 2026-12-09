CREATE TABLE IF NOT EXISTS public.announcement_reactions (
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_reactions_user_id_idx ON public.announcement_reactions (user_id);

GRANT SELECT, INSERT, DELETE ON public.announcement_reactions TO authenticated;
GRANT ALL ON public.announcement_reactions TO service_role;

ALTER TABLE public.announcement_reactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Readers see their own loves" ON public.announcement_reactions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Readers add their own love" ON public.announcement_reactions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Readers remove their own love" ON public.announcement_reactions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.get_announcement_loves()
RETURNS TABLE(announcement_id uuid, loves bigint, mine boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT r.announcement_id,
         count(*)::bigint AS loves,
         coalesce(bool_or(r.user_id = auth.uid()), false) AS mine
  FROM public.announcement_reactions r
  GROUP BY r.announcement_id
$$;
REVOKE EXECUTE ON FUNCTION public.get_announcement_loves() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_announcement_loves() TO authenticated, service_role;