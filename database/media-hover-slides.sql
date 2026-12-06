-- ZIRIA: Per-photo hover slideshows.
-- Run once in Supabase Dashboard > SQL Editor.
--
-- Each photograph can list other photographs (by media id, in order) that
-- cross-fade on hover on the Home and Portfolio pages. Slide photos may be
-- drafts, so "hover only" extras do not appear in the public portfolio grid.
-- The admin manages the list from Admin > Media (Hover Slides button).

BEGIN;

ALTER TABLE public.media
    ADD COLUMN IF NOT EXISTS hover_slide_ids TEXT[] NOT NULL DEFAULT '{}';

-- Keep the slideshow short: at most 8 extra photographs per photo.
ALTER TABLE public.media
    DROP CONSTRAINT IF EXISTS media_hover_slide_ids_limit;

ALTER TABLE public.media
    ADD CONSTRAINT media_hover_slide_ids_limit
    CHECK (cardinality(hover_slide_ids) <= 8);

-- Public read: for every PUBLISHED photograph that has hover slides,
-- return the slide image URLs in the admin's order. Draft slides are
-- exposed only through this list (their URL), never as portfolio items.
CREATE OR REPLACE FUNCTION public.get_hover_slides()
RETURNS TABLE (
    media_id TEXT,
    slide_urls TEXT[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        m.id::TEXT AS media_id,
        ARRAY(
            SELECT s.file_url
            FROM unnest(m.hover_slide_ids) WITH ORDINALITY AS h(slide_id, position)
            JOIN public.media AS s
              ON s.id::TEXT = h.slide_id
            WHERE s.media_type IN ('image', 'photo')
              AND s.file_url IS NOT NULL
            ORDER BY h.position
        ) AS slide_urls
    FROM public.media AS m
    WHERE m.is_published IS TRUE
      AND m.media_type IN ('image', 'photo')
      AND cardinality(m.hover_slide_ids) > 0;
$$;

REVOKE ALL ON FUNCTION public.get_hover_slides() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_hover_slides() TO anon, authenticated;

COMMIT;
