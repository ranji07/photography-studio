-- ZIRIA: Convert the single selected homepage hero into an ordered slideshow.
-- Run once in Supabase Dashboard > SQL Editor.
-- Existing selected hero is retained as slide 1. Published and unpublished
-- photographs may be selected; videos are never allowed.

BEGIN;

ALTER TABLE public.media
    ADD COLUMN IF NOT EXISTS is_home_hero BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.media
    ADD COLUMN IF NOT EXISTS home_hero_order INTEGER;

-- Remove the former single-selection constraint.
DROP INDEX IF EXISTS public.media_single_home_hero_idx;

-- Preserve any existing hero selection as the first slide and repair ordering.
WITH ranked AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            ORDER BY created_at ASC NULLS FIRST, id ASC
        ) AS slide_order
    FROM public.media
    WHERE is_home_hero IS TRUE
)
UPDATE public.media AS m
SET home_hero_order = ranked.slide_order::INTEGER
FROM ranked
WHERE m.id = ranked.id
  AND (m.home_hero_order IS NULL OR m.home_hero_order < 1);

CREATE INDEX IF NOT EXISTS media_home_hero_order_idx
    ON public.media (home_hero_order)
    WHERE is_home_hero IS TRUE;

-- Add a photograph to the slideshow. The order is appended automatically.
CREATE OR REPLACE FUNCTION public.set_home_hero(p_media_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_next_order INTEGER;
BEGIN
    IF auth.uid() IS DISTINCT FROM
       '48e6ddb7-5212-4682-aa9c-c34b3ed4ed93'::UUID THEN
        RAISE EXCEPTION 'Only the studio administrator can manage the homepage slideshow.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.media AS m
        WHERE m.id::TEXT = p_media_id
          AND m.media_type IN ('image', 'photo')
    ) THEN
        RAISE EXCEPTION 'Select a photograph from the media library.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.media AS m
        WHERE m.id::TEXT = p_media_id
          AND m.is_home_hero IS TRUE
    ) THEN
        RAISE EXCEPTION 'This photograph is already in the homepage slideshow.';
    END IF;

    SELECT COALESCE(MAX(m.home_hero_order), 0) + 1
    INTO v_next_order
    FROM public.media AS m
    WHERE m.is_home_hero IS TRUE;

    IF v_next_order > 8 THEN
        RAISE EXCEPTION 'The homepage slideshow supports up to 8 photographs.';
    END IF;

    UPDATE public.media AS m
    SET is_home_hero = TRUE,
        home_hero_order = v_next_order
    WHERE m.id::TEXT = p_media_id
      AND m.media_type IN ('image', 'photo');
END;
$$;

REVOKE ALL ON FUNCTION public.set_home_hero(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_home_hero(TEXT) TO authenticated;

-- Remove one photograph from the slideshow and normalize the remaining order.
CREATE OR REPLACE FUNCTION public.remove_home_hero(p_media_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS DISTINCT FROM
       '48e6ddb7-5212-4682-aa9c-c34b3ed4ed93'::UUID THEN
        RAISE EXCEPTION 'Only the studio administrator can manage the homepage slideshow.';
    END IF;

    UPDATE public.media AS m
    SET is_home_hero = FALSE,
        home_hero_order = NULL
    WHERE m.id::TEXT = p_media_id
      AND m.media_type IN ('image', 'photo')
      AND m.is_home_hero IS TRUE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'That photograph is not in the homepage slideshow.';
    END IF;

    WITH ranked AS (
        SELECT
            id,
            ROW_NUMBER() OVER (
                ORDER BY home_hero_order ASC NULLS LAST, created_at ASC NULLS FIRST, id ASC
            ) AS slide_order
        FROM public.media
        WHERE is_home_hero IS TRUE
    )
    UPDATE public.media AS m
    SET home_hero_order = ranked.slide_order::INTEGER
    FROM ranked
    WHERE m.id = ranked.id;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_home_hero(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_home_hero(TEXT) TO authenticated;

-- Publicly expose only photographs explicitly selected for the public hero.
-- This includes selected unpublished media by design, not arbitrary drafts.
CREATE OR REPLACE FUNCTION public.get_home_hero()
RETURNS TABLE (
    id TEXT,
    title TEXT,
    description TEXT,
    file_url TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        m.id::TEXT,
        m.title::TEXT,
        m.description::TEXT,
        m.file_url::TEXT
    FROM public.media AS m
    WHERE m.is_home_hero IS TRUE
      AND m.media_type IN ('image', 'photo')
      AND m.file_url IS NOT NULL
    ORDER BY m.home_hero_order ASC NULLS LAST,
             m.created_at ASC NULLS FIRST,
             m.id ASC;
$$;

REVOKE ALL ON FUNCTION public.get_home_hero() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_home_hero() TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
