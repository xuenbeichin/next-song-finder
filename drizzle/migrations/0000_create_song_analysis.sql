CREATE TABLE public.song_analysis (
  track_id text PRIMARY KEY,
  lyrics jsonb,
  lyrics_at timestamptz,
  style jsonb,
  style_checked boolean NOT NULL DEFAULT false,
  style_at timestamptz,
  chords jsonb,
  timbre jsonb,
  scan_at timestamptz,
  version smallint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.song_analysis TO anon, authenticated;
GRANT ALL ON public.song_analysis TO service_role;

ALTER TABLE public.song_analysis ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Song analysis is public to read"
ON public.song_analysis FOR SELECT
TO anon, authenticated
USING (true);