CREATE TABLE public.song_catalog (track_id text PRIMARY KEY, payload jsonb NOT NULL, input_hash text NOT NULL, details_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.song_catalog TO service_role;
ALTER TABLE public.song_catalog ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.song_features (track_id text PRIMARY KEY, input_hash text NOT NULL, version integer NOT NULL DEFAULT 1, payload jsonb NOT NULL DEFAULT '{}', checks jsonb NOT NULL DEFAULT '{}', vectors jsonb NOT NULL DEFAULT '{}', evidence jsonb NOT NULL DEFAULT '{}', attempts integer NOT NULL DEFAULT 0, retry_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.song_features TO service_role;
ALTER TABLE public.song_features ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.song_discovery (discovery_key text PRIMARY KEY, reference_id text NOT NULL, genres jsonb NOT NULL DEFAULT '[]', status text NOT NULL DEFAULT 'queued', reference jsonb, candidates jsonb, latest_revision uuid, remaining_ticks integer NOT NULL DEFAULT 64, refresh_after timestamptz NOT NULL DEFAULT now(), retry_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.song_discovery TO service_role;
ALTER TABLE public.song_discovery ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.song_discovery_snapshots (revision uuid PRIMARY KEY DEFAULT gen_random_uuid(), discovery_key text NOT NULL, scoring_version integer NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.song_discovery_snapshots TO anon, authenticated;
GRANT ALL ON public.song_discovery_snapshots TO service_role;
ALTER TABLE public.song_discovery_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Completed discovery snapshots are public" ON public.song_discovery_snapshots FOR SELECT TO anon, authenticated USING (true);
CREATE INDEX song_discovery_snapshots_key ON public.song_discovery_snapshots(discovery_key, created_at DESC);
CREATE TABLE public.song_processing_control (singleton boolean PRIMARY KEY DEFAULT true, lease_token uuid, lease_until timestamptz, paused_reason text, last_wake timestamptz, rate_failures integer NOT NULL DEFAULT 0, provider_next jsonb NOT NULL DEFAULT '{}', callback_url text, callback_secret text);
GRANT ALL ON public.song_processing_control TO service_role;
ALTER TABLE public.song_processing_control ENABLE ROW LEVEL SECURITY;
INSERT INTO public.song_processing_control(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.songmatch_claim() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE token uuid := gen_random_uuid();
BEGIN
 UPDATE song_processing_control SET lease_token = token, lease_until = now() + interval '120 seconds' WHERE singleton AND paused_reason IS NULL AND (lease_until IS NULL OR lease_until < now());
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN token;
END $$;
REVOKE ALL ON FUNCTION public.songmatch_claim() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_claim() TO service_role;
CREATE OR REPLACE FUNCTION public.songmatch_release(token uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 UPDATE song_processing_control SET lease_token = NULL, lease_until = NULL WHERE singleton AND lease_token = token;
END $$;
REVOKE ALL ON FUNCTION public.songmatch_release(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_release(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.songmatch_pace(provider text, gap_ms integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE at_time timestamptz; slot_time timestamptz;
BEGIN
 SELECT COALESCE((provider_next ->> provider)::timestamptz, now()) INTO at_time FROM song_processing_control WHERE singleton FOR UPDATE;
 slot_time := greatest(now(), at_time);
 UPDATE song_processing_control SET provider_next = jsonb_set(provider_next, ARRAY[provider], to_jsonb(slot_time + make_interval(secs => greatest(100, least(gap_ms, 10000)) / 1000.0))) WHERE singleton;
 RETURN greatest(0, ceil(extract(epoch FROM (slot_time - now())) * 1000)::integer);
END $$;
REVOKE ALL ON FUNCTION public.songmatch_pace(text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_pace(text,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.songmatch_publish(key text, token uuid, contents jsonb, scoring integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE revision_id uuid;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM song_processing_control WHERE singleton AND lease_token = token AND lease_until > now() AND paused_reason IS NULL) THEN RETURN NULL; END IF;
 INSERT INTO song_discovery_snapshots(discovery_key, scoring_version, payload) VALUES(key, scoring, contents) RETURNING revision INTO revision_id;
 UPDATE song_discovery SET latest_revision = revision_id, status = 'ready', refresh_after = now() + interval '1 day', updated_at = now() WHERE discovery_key = key;
 RETURN revision_id;
END $$;
REVOKE ALL ON FUNCTION public.songmatch_publish(text,uuid,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_publish(text,uuid,jsonb,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.songmatch_wake() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE config song_processing_control;
BEGIN
 SELECT * INTO config FROM song_processing_control WHERE singleton FOR UPDATE;
 IF config.paused_reason IS NOT NULL OR config.callback_url IS NULL OR config.callback_secret IS NULL OR (config.last_wake IS NOT NULL AND config.last_wake > now() - interval '2 seconds') THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM song_discovery WHERE status IN ('queued','running','retry') AND remaining_ticks > 0) THEN RETURN; END IF;
 UPDATE song_processing_control SET last_wake = now() WHERE singleton;
 PERFORM net.http_post(url := config.callback_url, headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || config.callback_secret), body := '{"kind":"tick"}'::jsonb, timeout_milliseconds := 5000);
END $$;
REVOKE ALL ON FUNCTION public.songmatch_wake() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_wake() TO service_role;
CREATE OR REPLACE FUNCTION public.songmatch_enqueue_wake() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.status = 'queued' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN PERFORM songmatch_wake(); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.songmatch_enqueue_wake() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER songmatch_enqueue AFTER INSERT OR UPDATE OF status ON public.song_discovery FOR EACH ROW EXECUTE FUNCTION public.songmatch_enqueue_wake();
COMMENT ON TABLE public.song_features IS 'Trusted backend-only reusable analysis and masked feature vectors; raw lyrics and audio are never stored.';
COMMENT ON TABLE public.song_discovery_snapshots IS 'Immutable completed inputs; match scores are recalculated, never persisted.';