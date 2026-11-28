ALTER TABLE public.song_discovery ADD COLUMN progress integer NOT NULL DEFAULT 0;
GRANT SELECT(discovery_key, status, progress, latest_revision) ON public.song_discovery TO anon, authenticated;
CREATE POLICY "Shared discovery progress is public" ON public.song_discovery FOR SELECT TO anon, authenticated USING (true);
COMMENT ON COLUMN public.song_processing_control.callback_secret IS 'Backend-only webhook credential; never exposed through the public Data API.';