/* =========================================================
   ZIRIA — EDITORIAL INTERACTIONS
   - restrained scroll reveals
   - cinematic hero image entrance
   - homepage testimonials from consent-approved records
   ========================================================= */
(() => {
    "use strict";

    let revealObserver = null;

    function isReducedMotion() {
        return window.matchMedia &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    function attachReveal(elements) {
        if (!revealObserver || !elements) return;

        elements.forEach((element, index) => {
            if (!(element instanceof HTMLElement)) return;
            if (element.dataset.storyRevealAttached === "true") return;

            element.dataset.storyRevealAttached = "true";
            element.classList.add("story-reveal");
            element.style.setProperty(
                "--story-reveal-delay",
                `${(index % 5) * 65}ms`
            );
            revealObserver.observe(element);
        });
    }

    function setupScrollReveals() {
        if (isReducedMotion() || !("IntersectionObserver" in window)) return;

        document.documentElement.classList.add("has-story-reveal");

        revealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add("is-revealed");
                observer.unobserve(entry.target);
            });
        }, {
            threshold: 0.12,
            rootMargin: "0px 0px -35px 0px"
        });

        const pageSelectors = {
            "home-page": [
                "main > .home-intro",
                "main > .home-featured",
                "main > .home-categories",
                "main > .home-films",
                "main > .home-services",
                "main > .home-about",
                "main > .home-session",
                "main > .home-testimonials",
                "main > .home-booking"
            ],
            "about-page": [
                "main > .about-hero",
                "main > .about-image-section",
                "main > .about-story",
                "main > .about-tools",
                "main > .about-approach",
                "main > .about-services",
                "main > .about-cta"
            ],
            "booking-page": [
                "main > .booking-hero",
                "main > .booking-workspace"
            ],
            "portfolio-page": [
                "main > .portfolio-hero",
                "main > .portfolio-category-filter-section",
                "main > .portfolio-gallery-section",
                "main > .portfolio-cta"
            ]
        };

        const selectors = pageSelectors[document.body.classList[0]] || [];
        const topLevel = selectors.flatMap(selector =>
            Array.from(document.querySelectorAll(selector))
        );

        const cards = Array.from(document.querySelectorAll(
            ".home-featured-card, .home-category-card, .home-film-card, " +
            ".home-service-card, .home-session-step, .about-approach-grid article, " +
            ".about-tool-card, .portfolio-card"
        ));

        attachReveal([...topLevel, ...cards]);

        // Home galleries and portfolio cards are inserted after Supabase loads.
        ["featuredGallery", "homeCategories", "featuredFilms", "portfolioGrid"].forEach(id => {
            const container = document.getElementById(id);
            if (!container) return;

            const mutationObserver = new MutationObserver(() => {
                attachReveal(container.querySelectorAll(
                    ".home-featured-card, .home-category-card, .home-film-card, .portfolio-card"
                ));
            });

            mutationObserver.observe(container, {
                childList: true,
                subtree: true
            });
        });
    }

    function setupHeroImageEntrance() {
        const image = document.getElementById("homeHeroImage");
        if (!image) return;

        const markLoaded = () => image.classList.add("is-loaded");
        image.addEventListener("load", markLoaded, { once: true });

        if (image.complete && image.naturalWidth > 0) {
            markLoaded();
        }
    }

    function createTestimonialCard(item) {
        const card = document.createElement("article");
        card.className = "testimonial-card";

        if (item.rating !== null && item.rating !== undefined) {
            const rating = Math.min(5, Math.max(1, Number(item.rating)));
            const stars = document.createElement("div");
            stars.className = "testimonial-stars";
            stars.setAttribute("aria-label", `${rating} out of 5 stars`);
            stars.textContent = "★".repeat(rating) + "☆".repeat(5 - rating);
            card.appendChild(stars);
        }

        const quote = document.createElement("p");
        quote.textContent = item.quote || "";

        const name = document.createElement("h3");
        name.textContent = item.client_name || "Client";

        const details = document.createElement("span");
        details.textContent = [item.event_type, item.location]
            .filter(Boolean)
            .join(" · ") || "Client experience";

        card.append(quote, name, details);
        return card;
    }

    async function loadApprovedHomeTestimonials() {
        const section = document.getElementById("homeTestimonialsSection");
        const grid = document.getElementById("homeTestimonials");
        const db = window.supabaseClient;

        if (!section || !grid || !db) return;

        try {
            const { data, error } = await db
                .from("client_testimonials")
                .select(`
                    id,
                    client_name,
                    quote,
                    event_type,
                    location,
                    rating,
                    is_featured,
                    display_order,
                    created_at
                `)
                .eq("is_published", true)
                .eq("publication_consent", true)
                .order("is_featured", { ascending: false })
                .order("display_order", { ascending: true })
                .order("created_at", { ascending: false })
                .limit(3);

            if (error) throw error;

            const approved = (data || []).filter(item =>
                typeof item.quote === "string" && item.quote.trim()
            );

            if (!approved.length) {
                section.hidden = true;
                return;
            }

            const fragment = document.createDocumentFragment();
            approved.forEach(item => fragment.appendChild(createTestimonialCard(item)));
            grid.replaceChildren(fragment);
            section.hidden = false;

            if (revealObserver) {
                attachReveal(grid.querySelectorAll(".testimonial-card"));
            }
        } catch (error) {
            console.error("Homepage testimonials could not be loaded:", error);
            section.hidden = true;
        }
    }

    function initializeEditorialExperience() {
        setupScrollReveals();
        setupHeroImageEntrance();
        loadApprovedHomeTestimonials();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeEditorialExperience, { once: true });
    } else {
        initializeEditorialExperience();
    }
})();
