DROP POLICY IF EXISTS "Song analysis is public to read" ON public.song_analysis;
REVOKE ALL ON public.song_analysis FROM anon, authenticated;
GRANT ALL ON public.song_analysis TO service_role;