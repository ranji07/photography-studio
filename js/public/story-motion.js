/* =========================================================
   ZIRIA — EDITORIAL STORY MOTION
   Hero: dedicated page-load sequence, kicker -> title -> copy -> CTA.
   Body: one-time scroll reveals, including Supabase-inserted cards.
   Progressive enhancement: text is visible if JS/observer is unavailable.
   ========================================================= */
(() => {
    "use strict";

    const reduceMotion = window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const root = document.documentElement;

    const heroSelector = [
        ".home-hero",
        ".portfolio-hero",
        ".films-hero",
        ".about-hero",
        ".contact-hero",
        ".stories-hero",
        ".booking-hero",
        ".guide-hero",
        ".showreel-hero",
        ".project-intro",
        ".gallery-hero",
        ".gallery-locked"
    ].join(",");

    const heroKickerSelector = [
        ".eyebrow",
        ".booking-eyebrow",
        ".films-kicker",
        ".stories-eyebrow",
        ".guide-eyebrow",
        ".showreel-eyebrow",
        ".project-eyebrow",
        ".gallery-eyebrow"
    ].join(",");

    const heroActionSelector = [
        ".home-hero-actions a",
        ".home-hero-actions button",
        "a[class*='button']",
        "button[class*='button']",
        ".guide-primary-button",
        ".showreel-watch-button",
        ".showreel-explore-link",
        ".project-back-link",
        ".portfolio-contact-link"
    ].join(",");

    const observed = new WeakSet();
    let observer = null;

    function setHeroRole(element, role, delay) {
        if (!element) return;
        element.classList.add(`ziria-hero-${role}`);
        if (delay !== undefined) {
            element.style.setProperty("--ziria-hero-delay", `${delay}ms`);
        }
    }

    function prepareHeroIntro() {
        const hero = document.querySelector(heroSelector);
        if (!hero) return;

        const kicker = hero.querySelector(heroKickerSelector);
        const title = hero.querySelector("h1");

        const excludedCopy = [
            ".home-hero-location",
            ".showreel-hero-status",
            "[role='status']",
            "[aria-live]",
            ".gallery-error"
        ].join(",");

        const copy = [...hero.querySelectorAll("p")].find(paragraph =>
            paragraph !== kicker &&
            !paragraph.matches(excludedCopy) &&
            paragraph.textContent.trim().length > 0
        );

        const actions = [...hero.querySelectorAll(heroActionSelector)]
            .filter((element, index, all) => all.indexOf(element) === index);

        setHeroRole(kicker, "kicker");
        setHeroRole(title, "title");
        setHeroRole(copy, "copy");

        actions.forEach((action, index) => {
            setHeroRole(action, "action", 650 + index * 130);
        });

        const meta = hero.querySelector(
            ".home-hero-location, .showreel-hero-status, .portfolio-hero-location"
        );
        setHeroRole(meta, "meta");

        /* The Home hero image can receive its URL asynchronously from Supabase.
           Animate it after the real image has loaded, not while src is empty. */
        const photo = hero.querySelector("img");
        if (photo) {
            const animatePhoto = () => {
                if (!photo.naturalWidth) return;
                photo.classList.remove("ziria-hero-photo-enter");
                void photo.offsetWidth;
                photo.classList.add("ziria-hero-photo-enter");
            };

            if (photo.complete && photo.naturalWidth > 0) {
                animatePhoto();
            } else {
                photo.addEventListener("load", animatePhoto, { once: true });
            }
        }

        /* Two frames ensure the pre-animation state is painted first.
           This avoids the browser batching both states and skipping the effect. */
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                hero.classList.add("ziria-hero-intro-active");
            });
        });
    }

    const motionSelectors = {
        heading: "main h1, main h2, main h3",
        kicker: "main .eyebrow, main .section-kicker, main .section-label, main .overline",
        copy: "main section p:not([role='status']):not([aria-live]):not(.portfolio-message):not(.home-section-message)",
        cta: "main a[class*='button'], main a.btn, main a.button, main .home-view-all, main .home-session-link",
        image: "main section img:not(.home-hero-image):not([data-no-motion]):not(.lightbox-image)"
    };

    function addCards(scope) {
        const selector = [
            ".home-featured-card", ".home-category-card", ".home-film-card",
            ".home-service-card", ".home-session-step", ".testimonial-card",
            ".portfolio-card", ".about-tool-card", ".about-approach-grid article"
        ].join(",");

        const cards = [];
        if (scope instanceof Element && scope.matches(selector)) cards.push(scope);
        if (scope.querySelectorAll) cards.push(...scope.querySelectorAll(selector));

        cards.forEach(card => {
            if (!card.closest(heroSelector)) card.classList.add("ziria-motion-card");
        });
    }

    function observeElement(element, type, delay) {
        if (!(element instanceof HTMLElement) || observed.has(element)) return;
        if (element.closest(heroSelector)) return;
        if (element.closest("[hidden], [aria-hidden='true'], .portfolio-lightbox")) return;
        if (element.matches("script, style, template, input, textarea, select, option, label")) return;

        observed.add(element);
        element.classList.add(`ziria-motion-${type}`);
        element.style.setProperty("--ziria-motion-delay", `${delay}ms`);
        if (observer) observer.observe(element);
    }

    function prepare(scope = document) {
        const all = [];

        Object.entries(motionSelectors).forEach(([type, selector]) => {
            if (scope instanceof Element && scope.matches(selector)) {
                all.push({ element: scope, type });
            }
            if (scope.querySelectorAll) {
                scope.querySelectorAll(selector).forEach(element => all.push({ element, type }));
            }
        });

        /* Keep reveal order aligned with the actual document reading order. */
        all.sort((a, b) => {
            if (a.element === b.element) return 0;
            const position = a.element.compareDocumentPosition(b.element);
            return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });

        const sectionCounts = new Map();
        all.forEach(({ element, type }) => {
            const section = element.closest("section") || element.parentElement;
            const count = sectionCounts.get(section) || 0;
            sectionCounts.set(section, count + 1);
            observeElement(element, type, Math.min(count, 5) * 90);
        });

        addCards(scope);
    }

    function watchDynamicContent() {
        const containerIds = [
            "featuredGallery", "homeCategories", "featuredFilms",
            "portfolioGrid", "homeTestimonials", "homeTestimonialsGrid"
        ];

        containerIds.forEach(id => {
            const container = document.getElementById(id);
            if (!container) return;

            const mutationObserver = new MutationObserver(records => {
                records.forEach(record => {
                    record.addedNodes.forEach(node => {
                        if (node instanceof Element) prepare(node);
                    });
                });
            });

            mutationObserver.observe(container, { childList: true, subtree: true });
        });
    }

    function initialize() {
        if (reduceMotion) return;

        /* Hero sequence is independent of IntersectionObserver and runs on load. */
        prepareHeroIntro();

        root.classList.add("ziria-motion-ready");

        if ("IntersectionObserver" in window) {
            observer = new IntersectionObserver((entries, instance) => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    entry.target.classList.add("is-visible");
                    instance.unobserve(entry.target);
                });
            }, {
                threshold: 0.06,
                rootMargin: "0px 0px -7% 0px"
            });

            prepare(document);
            watchDynamicContent();
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize, { once: true });
    } else {
        initialize();
    }
})();
