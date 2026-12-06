// =========================================================
// HOVER SLIDESHOW
// While the pointer rests on a card, its photo cross-fades
// through other photographs from the same story. Leaving the
// card returns to the cover photo.
//
// Usage:
//   ZiriaHoverSlideshow.attach(hostElement, [url1, url2, ...], {
//       slideClass: "story-card-image" // optional extra class
//   });
//
// - hostElement must contain the cover <img> and be a positioned,
//   overflow-hidden box (story and portfolio cards already are).
// - urls[0] should be the cover; it is what the card shows at rest.
// - Images beyond the cover are only downloaded on first hover.
// - Touch-only devices and reduced-motion users keep the static card.
// =========================================================

(function () {
    "use strict";

    const FIRST_DELAY_MS = 450;
    const INTERVAL_MS = 1300;
    // Photo + up to 8 admin-chosen hover slides.
    const MAX_SLIDES = 9;
    // Story-based slideshows use the story's first 6 photos.
    const STORY_SLIDES = 6;

    const canHover = window.matchMedia
        ? window.matchMedia("(hover: hover) and (pointer: fine)").matches
        : true;

    const reduceMotion = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false;

    function uniqueUrls(urls, limit = MAX_SLIDES) {
        const seen = new Set();

        return (urls || []).filter(url => {
            if (!url || typeof url !== "string" || seen.has(url)) {
                return false;
            }

            seen.add(url);
            return true;
        }).slice(0, limit);
    }

    function preload(url) {
        return new Promise(resolve => {
            const image = new Image();
            image.decoding = "async";
            image.onload = () => resolve(true);
            image.onerror = () => resolve(false);
            image.src = url;
        });
    }

    function attach(host, urls, options) {
        const slides = uniqueUrls(urls);

        if (!host || slides.length < 2 || !canHover || reduceMotion) {
            return null;
        }

        if (host.dataset.hoverSlideshow === "ready") {
            return null;
        }

        host.dataset.hoverSlideshow = "ready";
        host.classList.add("has-hover-slideshow");

        const settings = Object.assign({ slideClass: "" }, options);

        // Small badge so visitors know there is more to see.
        const badge = document.createElement("span");
        badge.className = "hover-slide-badge";
        badge.setAttribute("aria-hidden", "true");
        badge.textContent = `${slides.length} photos`;

        const dots = document.createElement("span");
        dots.className = "hover-slide-dots";
        dots.setAttribute("aria-hidden", "true");

        slides.forEach((url, index) => {
            const dot = document.createElement("span");

            if (index === 0) {
                dot.classList.add("is-active");
            }

            dots.appendChild(dot);
        });

        host.append(badge, dots);

        // Two stacked layers that take turns fading in.
        let layers = null;
        let frontLayer = 0;
        let currentIndex = 0;
        let timer = null;
        let active = false;
        const loaded = new Map();

        function createLayers() {
            layers = [0, 1].map(() => {
                const image = document.createElement("img");
                image.className = `hover-slide ${settings.slideClass}`.trim();
                image.alt = "";
                image.setAttribute("aria-hidden", "true");
                image.decoding = "async";
                host.insertBefore(image, badge);
                return image;
            });
        }

        function setDot(index) {
            [...dots.children].forEach((dot, dotIndex) => {
                dot.classList.toggle("is-active", dotIndex === index);
            });
        }

        async function ensureLoaded(index) {
            const url = slides[index];

            if (!loaded.has(url)) {
                loaded.set(url, preload(url));
            }

            return loaded.get(url);
        }

        async function showSlide(index) {
            const ok = await ensureLoaded(index);

            if (!active) {
                return;
            }

            if (!ok) {
                // Skip a broken image and move on.
                scheduleNext(index, 0);
                return;
            }

            if (index === 0) {
                // Back to the cover: just fade the layers out.
                layers.forEach(layer => layer.classList.remove("is-visible"));
            } else {
                const nextLayer = 1 - frontLayer;
                const incoming = layers[nextLayer];
                const outgoing = layers[frontLayer];

                incoming.src = slides[index];
                incoming.style.zIndex = "2";
                outgoing.style.zIndex = "1";
                incoming.classList.add("is-visible");

                // Hide the old layer once the new one has faded in.
                window.setTimeout(() => {
                    if (incoming.classList.contains("is-visible")) {
                        outgoing.classList.remove("is-visible");
                    }
                }, 650);

                frontLayer = nextLayer;
            }

            currentIndex = index;
            setDot(index);
            scheduleNext(index, INTERVAL_MS);

            // Warm up the following image while this one is on screen.
            ensureLoaded((index + 1) % slides.length);
        }

        function scheduleNext(index, delay) {
            window.clearTimeout(timer);

            timer = window.setTimeout(() => {
                if (active) {
                    showSlide((index + 1) % slides.length);
                }
            }, delay);
        }

        function start() {
            if (active) {
                return;
            }

            active = true;

            if (!layers) {
                createLayers();
            }

            host.classList.add("is-sliding");
            ensureLoaded(1);
            scheduleNext(currentIndex, FIRST_DELAY_MS);
        }

        function stop() {
            active = false;
            window.clearTimeout(timer);
            host.classList.remove("is-sliding");

            if (layers) {
                layers.forEach(layer => layer.classList.remove("is-visible"));
            }

            currentIndex = 0;
            setDot(0);
        }

        host.addEventListener("pointerenter", event => {
            if (event.pointerType === "mouse" || event.pointerType === "pen") {
                start();
            }
        });

        host.addEventListener("pointerleave", stop);

        // Keyboard users get the same preview when the card link is focused.
        const focusTarget = host.closest("a, button") || host;

        focusTarget.addEventListener("focusin", () => {
            if (focusTarget.matches(":focus-visible")) {
                start();
            }
        });

        focusTarget.addEventListener("focusout", stop);

        return { start, stop };
    }

    // ------------------------------------------
    // Story photo sets from Supabase.
    // Uses each published story's ordered photo list (project_media),
    // so the admin manages slideshows simply by choosing a story's
    // photographs on the Projects page.
    //
    // Resolves to:
    //   byProject: Map(projectId -> [url, ...])  cover first
    //   byMedia:   Map(mediaId   -> [url, ...])  that photo first,
    //              then the rest of its story
    // ------------------------------------------

    let storySetsPromise = null;

    function loadStorySets(db) {
        if (storySetsPromise) {
            return storySetsPromise;
        }

        storySetsPromise = (async () => {
            const result = { byProject: new Map(), byMedia: new Map() };

            if (!db || !canHover || reduceMotion) {
                return result;
            }

            try {
                const { data: projects, error: projectError } = await db
                    .from("projects")
                    .select("id, cover_image_url")
                    .eq("is_published", true);

                if (projectError || !projects || projects.length === 0) {
                    return result;
                }

                const projectIds = projects.map(project => project.id);

                const { data: relations, error: relationError } = await db
                    .from("project_media")
                    .select("project_id, media_id, sort_order")
                    .in("project_id", projectIds)
                    .order("sort_order", { ascending: true });

                if (relationError || !relations || relations.length === 0) {
                    return result;
                }

                const mediaIds = [...new Set(relations.map(item => item.media_id))];

                const { data: mediaRows, error: mediaError } = await db
                    .from("media")
                    .select("id, file_url")
                    .in("id", mediaIds)
                    .eq("is_published", true)
                    .in("media_type", ["image", "photo"]);

                if (mediaError || !mediaRows) {
                    return result;
                }

                const urlById = new Map(
                    mediaRows
                        .filter(row => row.file_url)
                        .map(row => [row.id, row.file_url])
                );

                const coverById = new Map(
                    projects.map(project => [project.id, project.cover_image_url])
                );

                const groups = new Map();

                relations.forEach(relation => {
                    const url = urlById.get(relation.media_id);

                    if (!url) {
                        return;
                    }

                    if (!groups.has(relation.project_id)) {
                        groups.set(relation.project_id, []);
                    }

                    groups.get(relation.project_id).push({
                        mediaId: relation.media_id,
                        url
                    });
                });

                groups.forEach((items, projectId) => {
                    const cover = coverById.get(projectId);
                    const urls = items.map(item => item.url);

                    result.byProject.set(
                        String(projectId),
                        uniqueUrls([cover, ...urls], STORY_SLIDES)
                    );

                    items.forEach(item => {
                        // A photo in several stories uses the first one found.
                        if (!result.byMedia.has(String(item.mediaId))) {
                            result.byMedia.set(
                                String(item.mediaId),
                                uniqueUrls([item.url, ...urls], STORY_SLIDES)
                            );
                        }
                    });
                });
            } catch (error) {
                console.warn("Hover slideshow sets could not be loaded:", error);
            }

            return result;
        })();

        return storySetsPromise;
    }

    // ------------------------------------------
    // Photo sets: admin-chosen hover slides per photo
    // (media.hover_slide_ids via the get_hover_slides function),
    // falling back to the photo's story.
    // ------------------------------------------

    let photoSetsPromise = null;

    function loadPhotoSets(db) {
        if (photoSetsPromise) {
            return photoSetsPromise;
        }

        photoSetsPromise = (async () => {
            const custom = new Map();

            if (db && canHover && !reduceMotion) {
                try {
                    const { data, error } = await db.rpc("get_hover_slides");

                    if (!error && Array.isArray(data)) {
                        data.forEach(row => {
                            if (row && row.media_id && Array.isArray(row.slide_urls) &&
                                row.slide_urls.length > 0) {
                                custom.set(String(row.media_id), row.slide_urls);
                            }
                        });
                    }
                    // An error here usually means the SQL has not been run
                    // yet; story-based slides still work.
                } catch (error) {
                    console.warn("Hover slides could not be loaded:", error);
                }
            }

            const stories = await loadStorySets(db);

            return {
                custom,
                byMedia: stories.byMedia,
                byProject: stories.byProject
            };
        })();

        return photoSetsPromise;
    }

    // Slides for one photo: its own hover slides if the admin set any,
    // otherwise the rest of its story. ownUrl is shown first.
    function slidesForPhoto(sets, mediaId, ownUrl) {
        if (!sets) {
            return null;
        }

        const key = String(mediaId);

        if (sets.custom && sets.custom.has(key)) {
            return uniqueUrls([ownUrl, ...sets.custom.get(key)]);
        }

        if (sets.byMedia && sets.byMedia.has(key)) {
            return sets.byMedia.get(key);
        }

        return null;
    }

    window.ZiriaHoverSlideshow = {
        attach,
        loadStorySets,
        loadPhotoSets,
        slidesForPhoto,
        MAX_SLIDES
    };
})();
