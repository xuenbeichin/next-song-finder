CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

ALTER TABLE public.song_features
  ADD COLUMN sound_vec extensions.vector(12),
  ADD COLUMN theme_vec extensions.vector(15);

COMMENT ON COLUMN public.song_features.sound_vec IS 'Chorus sound fingerprint for nearest-neighbour candidate lookup: 5 instrument/texture levels, 5 log-scaled hook spectrum bands, tempo as a half/double-time-invariant circle. NULL when the song has no current sound scan.';
COMMENT ON COLUMN public.song_features.theme_vec IS 'Lyric theme fingerprint for nearest-neighbour candidate lookup: 13 theme flags plus positive/negative mood. NULL when the song has no lyric themes.';

CREATE OR REPLACE FUNCTION public.songmatch_embed() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
  p jsonb := NEW.payload->'timbre'->'profile';
  th jsonb := NEW.vectors->'theme';
  bpm double precision;
  angle double precision;
  mood double precision;
  parts double precision[];
BEGIN
  NEW.sound_vec := NULL;
  NEW.theme_vec := NULL;
  BEGIN
    IF jsonb_typeof(p) = 'object' AND jsonb_typeof(p->'spectrum') = 'array' AND jsonb_array_length(p->'spectrum') = 5 THEN
      parts := ARRAY[(p->>'bass')::float8, (p->>'harmonic')::float8, (p->>'bright')::float8, (p->>'perc')::float8, (p->>'tonal')::float8]
        || ARRAY(SELECT log(greatest(v::float8, 0) + 0.002) / 1.2 FROM jsonb_array_elements_text(p->'spectrum') WITH ORDINALITY AS s(v, i) ORDER BY i);
      bpm := coalesce(nullif((NEW.payload->>'bpm')::float8, 0), nullif((p->>'bpm')::float8, 0));
      IF bpm IS NOT NULL AND bpm > 0 THEN
        angle := 2 * pi() * (ln(bpm) / ln(2));
        parts := parts || ARRAY[0.3 * cos(angle), 0.3 * sin(angle)];
      ELSE
        parts := parts || ARRAY[0::float8, 0::float8];
      END IF;
      IF array_position(parts, NULL) IS NULL THEN NEW.sound_vec := parts::real[]::vector(12); END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NEW.sound_vec := NULL;
  END;
  BEGIN
    IF jsonb_typeof(th) = 'object' AND jsonb_typeof(th->'values') = 'array' AND jsonb_array_length(th->'values') = 13
       AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(th->'values') v WHERE v::float8 > 0) THEN
      mood := coalesce((th->>'valence')::float8, 0);
      parts := ARRAY(SELECT v::float8 FROM jsonb_array_elements_text(th->'values') WITH ORDINALITY AS s(v, i) ORDER BY i)
        || ARRAY[greatest(mood, 0), greatest(-mood, 0)];
      NEW.theme_vec := parts::real[]::vector(15);
    END IF;
  EXCEPTION WHEN OTHERS THEN NEW.theme_vec := NULL;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.songmatch_embed() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER song_features_embed BEFORE INSERT OR UPDATE OF payload, vectors ON public.song_features
  FOR EACH ROW EXECUTE FUNCTION public.songmatch_embed();

UPDATE public.song_features SET payload = payload WHERE track_id IS NOT NULL;

CREATE INDEX song_features_sound_vec_idx ON public.song_features USING hnsw (sound_vec extensions.vector_l2_ops);
CREATE INDEX song_features_theme_vec_idx ON public.song_features USING hnsw (theme_vec extensions.vector_cosine_ops);

CREATE OR REPLACE FUNCTION public.songmatch_neighbors(ref text, ver integer, k integer DEFAULT 40)
RETURNS TABLE(track_id text, payload jsonb, checks jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  sv vector(12);
  tv vector(15);
  lim integer := least(greatest(coalesce(k, 40), 1), 100);
BEGIN
  SELECT f.sound_vec, f.theme_vec INTO sv, tv FROM song_features f WHERE f.track_id = ref;
  IF sv IS NOT NULL THEN
    RETURN QUERY SELECT f.track_id, f.payload, f.checks FROM song_features f
      WHERE f.sound_vec IS NOT NULL AND f.track_id <> ref AND f.version = ver AND f.blocked = '{}'::jsonb
        AND f.checks @> '{"details":true,"lyrics":true,"style":true,"sound":true}'::jsonb
      ORDER BY f.sound_vec <-> sv LIMIT lim;
  END IF;
  IF tv IS NOT NULL THEN
    RETURN QUERY SELECT f.track_id, f.payload, f.checks FROM song_features f
      WHERE f.theme_vec IS NOT NULL AND f.track_id <> ref AND f.version = ver AND f.blocked = '{}'::jsonb
        AND f.checks @> '{"details":true,"lyrics":true,"style":true,"sound":true}'::jsonb
      ORDER BY f.theme_vec <=> tv LIMIT lim;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.songmatch_neighbors(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_neighbors(text, integer, integer) TO service_role;