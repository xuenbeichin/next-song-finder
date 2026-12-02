ALTER TABLE public.song_features ADD COLUMN blocked jsonb NOT NULL DEFAULT '{}';
ALTER TABLE public.song_processing_control ADD COLUMN cooldown_until timestamptz, ADD COLUMN paused_detail jsonb;
CREATE OR REPLACE FUNCTION public.songmatch_claim() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE token uuid := gen_random_uuid();
BEGIN
 UPDATE song_processing_control SET lease_token = token, lease_until = now() + interval '120 seconds'
 WHERE singleton AND paused_reason IS NULL AND (cooldown_until IS NULL OR cooldown_until <= now()) AND (lease_until IS NULL OR lease_until < now());
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN token;
END $$;
REVOKE ALL ON FUNCTION public.songmatch_claim() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_claim() TO service_role;
CREATE OR REPLACE FUNCTION public.songmatch_wake() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE config song_processing_control;
BEGIN
 SELECT * INTO config FROM song_processing_control WHERE singleton FOR UPDATE;
 IF config.paused_reason IS NOT NULL OR (config.cooldown_until IS NOT NULL AND config.cooldown_until > now()) OR config.callback_url IS NULL OR config.callback_secret IS NULL OR (config.last_wake IS NOT NULL AND config.last_wake > now() - interval '2 seconds') THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM song_discovery WHERE status IN ('queued','running','retry') AND remaining_ticks > 0) THEN RETURN; END IF;
 UPDATE song_processing_control SET last_wake = now() WHERE singleton;
 PERFORM net.http_post(url := config.callback_url, headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || config.callback_secret), body := '{"kind":"tick"}'::jsonb, timeout_milliseconds := 5000);
END $$;
REVOKE ALL ON FUNCTION public.songmatch_wake() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.songmatch_wake() TO service_role;
DROP POLICY IF EXISTS "Shared discovery progress is public" ON public.song_discovery;
DROP POLICY IF EXISTS "Completed discovery snapshots are public" ON public.song_discovery_snapshots;
REVOKE ALL ON public.song_discovery FROM anon, authenticated;
REVOKE ALL ON public.song_discovery_snapshots FROM anon, authenticated;
COMMENT ON COLUMN public.song_features.blocked IS 'Per-check provider refusals; blocked checks are never replayed automatically and the song is never ranked.';
COMMENT ON COLUMN public.song_processing_control.paused_detail IS 'Gateway code, outcome and request IDs for owner inspection before recovery.';