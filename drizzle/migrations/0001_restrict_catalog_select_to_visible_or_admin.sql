DROP POLICY IF EXISTS "Catalog novels are public" ON public.catalog_novels;
CREATE POLICY "Public reads visible catalog novels"
  ON public.catalog_novels
  FOR SELECT
  TO anon
  USING (NOT hidden);

CREATE POLICY "Authenticated reads visible catalog novels or admin reads all"
  ON public.catalog_novels
  FOR SELECT
  TO authenticated
  USING (NOT hidden OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));

DROP POLICY IF EXISTS "Catalog videos are public" ON public.catalog_videos;
CREATE POLICY "Public reads visible catalog videos"
  ON public.catalog_videos
  FOR SELECT
  TO anon
  USING (NOT hidden);

CREATE POLICY "Authenticated reads visible catalog videos or admin reads all"
  ON public.catalog_videos
  FOR SELECT
  TO authenticated
  USING (NOT hidden OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));