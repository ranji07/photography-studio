"use strict";


// ==========================================
// HOMEPAGE DOM ELEMENTS
// ==========================================

const heroImage = document.getElementById("homeHeroImage");

const featuredGallery =
    document.getElementById("featuredGallery");

const featuredImagesMessage =
    document.getElementById("featuredImagesMessage");

const homeCategories =
    document.getElementById("homeCategories");

const homeCategoriesMessage =
    document.getElementById("homeCategoriesMessage");

const featuredFilms =
    document.getElementById("featuredFilms");

const featuredFilmsMessage =
    document.getElementById("featuredFilmsMessage");

const aboutImage =
    document.getElementById("homeAboutImage");

const aboutImageFallback =
    document.querySelector(".home-about-image-fallback");

let homeCategoryNames = new Map();
// ==========================================
// INITIALIZE HOMEPAGE
// ==========================================

document.addEventListener(
    "DOMContentLoaded",
    initializeHomepage
);

document.addEventListener(
    "DOMContentLoaded",
    setupHomeHeroParallax
);

document.addEventListener(
    "DOMContentLoaded",
    setupHomeHeaderScrollState
);

// The home header floats transparently over the hero photo and
// turns solid once the visitor scrolls past the top of the page.
function setupHomeHeaderScrollState() {
    const header = document.querySelector(".home-header");
    if (!header) return;

    let ticking = false;

    const update = () => {
        ticking = false;
        header.classList.toggle("is-scrolled", window.scrollY > 40);
    };

    window.addEventListener("scroll", () => {
        if (!ticking) {
            ticking = true;
            window.requestAnimationFrame(update);
        }
    }, { passive: true });

    update();
}


async function initializeHomepage() {

    if (typeof supabaseClient === "undefined") {

        console.error("Supabase client is unavailable.");

        showMessage(
            featuredImagesMessage,
            "Website connection is unavailable."
        );

        showMessage(
            homeCategoriesMessage,
            "Unable to load categories."
        );

        showMessage(
            featuredFilmsMessage,
            "Unable to load films."
        );

        return;
    }


    setupStudioDetails();

    setupWhatsAppLinks();

    setupMobileNavigation();


    // Load all homepage content independently.

    const results = await Promise.allSettled([

        loadPublishedImages(),

        loadPublishedVideos(),

        loadPublishedCategories(),

        loadSelectedHomeHero()

    ]);

    const selectedHomeHero = results[3].status === "fulfilled"
        ? results[3].value
        : null;

    if (results[3].status === "rejected") {
        console.error("Selected homepage hero could not be loaded:", results[3].reason);
    }

if (results[2].status === "fulfilled") {

    homeCategoryNames = new Map(
        results[2].value.map(category => [
            category.id,
            category.name
        ])
    );

}
    // Photography

    if (results[0].status === "fulfilled") {

        const images = results[0].value;

        renderHero(images, selectedHomeHero);

        renderFeaturedPhotography(images);

    } else {

        console.error(
            "Homepage photography error:",
            results[0].reason
        );

        // The selected hero is loaded through a separate RPC, so it can
        // still appear even if the public published-gallery query fails.
        renderHero([], selectedHomeHero);

        showMessage(
            featuredImagesMessage,
            "Unable to load featured photographs."
        );

    }


    // Videography

    if (results[1].status === "fulfilled") {

        renderFeaturedFilms(results[1].value);

    } else {

        console.error(
            "Homepage films error:",
            results[1].reason
        );

        showMessage(
            featuredFilmsMessage,
            "Unable to load featured films."
        );

    }


    // Categories

    if (results[2].status === "fulfilled") {

        renderHomeCategories(
            results[2].value
        );

    } else {

        console.error(
            "Homepage categories error:",
            results[2].reason
        );

        showMessage(
            homeCategoriesMessage,
            "Unable to load categories."
        );

    }

}


// ==========================================
// GET PUBLISHED IMAGES
// ==========================================

async function loadPublishedImages() {

    const { data, error } = await supabaseClient

        .from("media")

        .select(`
            id,
            title,
            description,
            category_id,
            media_type,
            file_url,
            is_featured,
            is_home_hero,
            created_at
        `)

        .in("media_type", ["image", "photo"])

        .eq("is_published", true)

        // Always bring the explicitly selected hero into the first result.
        .order("is_home_hero", { ascending: false })

        .order("is_featured", {
            ascending: false
        })
        .order("created_at", {
            ascending: false
        })

        .limit(30);


    if (error) {
        throw error;
    }


    return prioritizeFeaturedMedia(data || []);

}


// ==========================================
// GET THE ADMIN-SELECTED HOME HERO
// This RPC returns only the selected hero, even when its media record
// is unpublished. Drafts are not added to the public portfolio query.
// ==========================================

async function loadSelectedHomeHero() {

    const { data, error } = await supabaseClient.rpc("get_home_hero");

    if (error) {
        throw error;
    }

    // The RPC returns every slide in the admin-defined order.
    if (Array.isArray(data)) {
        return data.filter(slide => slide && slide.file_url);
    }

    return data && data.file_url ? [data] : [];
}


// ==========================================
// GET PUBLISHED VIDEOS
// ==========================================

async function loadPublishedVideos() {

    const { data, error } = await supabaseClient

        .from("media")

        .select(`
            id,
            title,
            description,
            category_id,
            media_type,
            file_url,
            is_featured,
            created_at
        `)

        .eq("media_type", "video")

        .eq("is_published", true)

        .order("is_featured", {
            ascending: false
        })
        .order("created_at", {
            ascending: false
        })

        .limit(10);


    if (error) {
        throw error;
    }


    return prioritizeFeaturedMedia(data || []);

}


// ==========================================
// PRIORITIZE FEATURED MEDIA
// ==========================================

function prioritizeFeaturedMedia(items) {

    return [...items].sort((a, b) => {

        // Home hero has priority, without changing featured-work flags.
        const heroPriority =
            Number(Boolean(b.is_home_hero)) -
            Number(Boolean(a.is_home_hero));

        if (heroPriority !== 0) return heroPriority;

        return Number(Boolean(b.is_featured)) -
               Number(Boolean(a.is_featured));

    });

}


// ==========================================
// GET PUBLISHED CATEGORIES
// ==========================================

async function loadPublishedCategories() {


    // Fetch categories.

    const {
        data: categories,
        error: categoryError
    } = await supabaseClient

        .from("categories")

        .select("id, name, slug")

        .order("name", {
            ascending: true
        });


    if (categoryError) {
        throw categoryError;
    }


    // Fetch published photography.

    const {
        data: media,
        error: mediaError
    } = await supabaseClient

        .from("media")

        .select("category_id, file_url")

        .in("media_type", ["image", "photo"])

        .eq("is_published", true)

        .not("category_id", "is", null);


    if (mediaError) {
        throw mediaError;
    }


    // Calculate counts and preview images.

    const categoryData = new Map();


    (media || []).forEach(item => {

        if (!item.category_id) {
            return;
        }


        if (!categoryData.has(item.category_id)) {

            categoryData.set(item.category_id, {
                count: 0,
                previewImage: item.file_url
            });

        }


        const entry = categoryData.get(
            item.category_id
        );

        entry.count++;

    });


    // Return categories having published photographs.

    return (categories || [])

        .filter(category =>
            categoryData.has(category.id)
        )

        .map(category => {

            const details = categoryData.get(
                category.id
            );

            return {
                ...category,
                mediaCount: details.count,
                previewImage: details.previewImage
            };

        })

        .sort((a, b) =>
            b.mediaCount - a.mediaCount
        );

}


// ==========================================
// RENDER DYNAMIC HOME HERO SLIDESHOW
// ==========================================

let homeHeroSlides = [];
let homeHeroCurrentIndex = 0;
let homeHeroActiveLayer = 0;
let homeHeroTimer = null;
let homeHeroLayers = null;
let homeHeroIsTransitioning = false;

// Each photo holds for 4.5s, then cross-fades for 1.4s
// (the fade length lives in css/home-slideshow.css).
const HOME_HERO_INTERVAL_MS = 5900;

// Scroll parallax: the photo drifts down slower than the page,
// while the headline rises and fades out.
function setupHomeHeroParallax() {
    const hero = document.getElementById("homeHero");
    const media = document.getElementById("homeHeroMedia");
    const content = hero && hero.querySelector(".home-hero-content");

    if (!hero || !media || !content) return;

    const reduceMotion = window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion) return;

    let ticking = false;

    const update = () => {
        ticking = false;

        const heroHeight = hero.offsetHeight || window.innerHeight;
        const y = Math.min(Math.max(window.scrollY, 0), heroHeight);

        media.style.transform =
            `translate3d(0, ${(y * 0.27).toFixed(1)}px, 0) scale(${(1 + y / heroHeight * 0.06).toFixed(4)})`;

        content.style.transform =
            `translate3d(0, ${(-y * 0.2).toFixed(1)}px, 0)`;
        content.style.opacity =
            Math.max(0, 1 - y / (heroHeight * 0.75)).toFixed(3);
    };

    window.addEventListener("scroll", () => {
        if (!ticking) {
            ticking = true;
            window.requestAnimationFrame(update);
        }
    }, { passive: true });

    update();
}

function ensureHomeHeroLayers() {
    if (!heroImage) return null;

    let secondary = document.getElementById("homeHeroImageSecondary");

    if (!secondary) {
        secondary = document.createElement("img");
        secondary.id = "homeHeroImageSecondary";
        secondary.className = heroImage.className + " home-hero-image-secondary";
        secondary.alt = "";
        secondary.setAttribute("aria-hidden", "true");
        secondary.decoding = "async";
        secondary.fetchPriority = "low";
        heroImage.insertAdjacentElement("afterend", secondary);
    }

    return [heroImage, secondary];
}

function stopHomeHeroSlideshow() {
    if (homeHeroTimer) {
        window.clearInterval(homeHeroTimer);
        homeHeroTimer = null;
    }
}

function startHomeHeroSlideshow(slides) {
    stopHomeHeroSlideshow();

    homeHeroIsTransitioning = false;

    homeHeroSlides = (Array.isArray(slides) ? slides : [])
        .filter(slide => slide && slide.file_url);

    homeHeroLayers = ensureHomeHeroLayers();

    // No slides from Supabase: keep the default hero image from the HTML.
    if (!homeHeroLayers || homeHeroSlides.length === 0) {
        return;
    }

    const [firstLayer, secondLayer] = homeHeroLayers;

    firstLayer.hidden = false;
    secondLayer.hidden = false;

    // The default image from the HTML stays on the first layer. Treat it
    // as "the slide before slide 0", so the first Supabase photo
    // cross-fades in exactly like every later slide (no hard cut, and
    // the default stays visible if that photo fails to load).
    firstLayer.classList.add("is-active");
    secondLayer.classList.remove("is-active");
    homeHeroActiveLayer = 0;
    homeHeroCurrentIndex = homeHeroSlides.length - 1;
    advanceHomeHeroSlide();

    // A single selected image behaves as a static hero.
    // Reduced-motion users also get a stable first image.
    const reduceMotion = window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (homeHeroSlides.length < 2 || reduceMotion) return;

    homeHeroTimer = window.setInterval(() => {
        if (!document.hidden && !homeHeroIsTransitioning) advanceHomeHeroSlide();
    }, HOME_HERO_INTERVAL_MS);
}

function advanceHomeHeroSlide() {
    if (!homeHeroLayers || homeHeroSlides.length === 0 || homeHeroIsTransitioning) return;

    const nextIndex = (homeHeroCurrentIndex + 1) % homeHeroSlides.length;
    const nextSlide = homeHeroSlides[nextIndex];
    const incomingLayerIndex = homeHeroActiveLayer === 0 ? 1 : 0;
    const outgoingLayerIndex = homeHeroActiveLayer;
    const incomingLayer = homeHeroLayers[incomingLayerIndex];
    const outgoingLayer = homeHeroLayers[outgoingLayerIndex];

    // Lock the slideshow while the next image is loading. This prevents
    // overlapping requests when a photo takes longer than the slide interval.
    homeHeroIsTransitioning = true;

    const preload = new Image();
    preload.decoding = "async";

    const unlockWithoutChangingSlide = () => {
        homeHeroIsTransitioning = false;
    };

    preload.onload = () => {
        let activated = false;

        const activateIncomingLayer = () => {
            if (activated) return;
            activated = true;

            incomingLayer.classList.add("is-active");
            outgoingLayer.classList.remove("is-active");
            homeHeroCurrentIndex = nextIndex;
            homeHeroActiveLayer = incomingLayerIndex;
            homeHeroIsTransitioning = false;
        };

        incomingLayer.onload = activateIncomingLayer;
        incomingLayer.onerror = () => {
            console.error("Homepage slideshow image failed:", nextSlide.file_url);
            unlockWithoutChangingSlide();
        };
        incomingLayer.alt = nextSlide.title || "ZIRIA photography";
        incomingLayer.hidden = false;
        incomingLayer.src = preload.src;

        // Handle cached images without activating an old image before the
        // new source has actually been assigned and decoded by the browser.
        if (incomingLayer.complete && incomingLayer.naturalWidth > 0 &&
            incomingLayer.currentSrc === preload.src) {
            requestAnimationFrame(() => requestAnimationFrame(activateIncomingLayer));
        }
    };

    preload.onerror = () => {
        console.warn("Could not load homepage slide; retaining current image:", nextSlide.file_url);
        unlockWithoutChangingSlide();
    };

    preload.src = nextSlide.file_url;
}

function renderHero(images, selectedHomeHeroSlides = []) {
    const publishedImages = Array.isArray(images) ? images : [];
    const selectedSlides = Array.isArray(selectedHomeHeroSlides)
        ? selectedHomeHeroSlides
        : selectedHomeHeroSlides && selectedHomeHeroSlides.file_url
            ? [selectedHomeHeroSlides]
            : [];

    // Use all selected homepage slides. If none have been chosen, retain
    // the existing featured-published-photo fallback.
    const slides = selectedSlides.length
        ? selectedSlides
        : [publishedImages.find(image => image.is_featured) || publishedImages[0]].filter(Boolean);

    startHomeHeroSlideshow(slides);

    // The updated photographer profile uses its own dedicated cut-out portrait.
    // Do not inject a second portfolio/hero photograph into the same image frame.
    const hasDedicatedFounderPortrait = Boolean(
        document.querySelector(".home-founder-portrait")
    );

    if (hasDedicatedFounderPortrait) {
        if (aboutImage) {
            aboutImage.hidden = true;
            aboutImage.removeAttribute("src");
            aboutImage.alt = "";
        }

        if (aboutImageFallback) {
            aboutImageFallback.hidden = true;
        }

        return;
    }

    // Legacy fallback for older Home markup that has no dedicated founder portrait.
    const aboutSelectedImage = publishedImages[1] || publishedImages[0] || null;

    if (aboutImage && aboutSelectedImage && aboutSelectedImage.file_url) {
        aboutImage.hidden = false;
        aboutImage.src = aboutSelectedImage.file_url;
        aboutImage.alt = aboutSelectedImage.title || "Studio photography";
        aboutImage.onerror = function () {
            aboutImage.hidden = true;
            if (aboutImageFallback) aboutImageFallback.hidden = false;
        };
    } else if (aboutImage) {
        aboutImage.hidden = true;
        if (aboutImageFallback) aboutImageFallback.hidden = false;
    }
}


// ==========================================
// RENDER FEATURED PHOTOGRAPHY
// ==========================================

function renderFeaturedPhotography(images) {

    featuredGallery.replaceChildren();


    if (!images.length) {

        showMessage(
            featuredImagesMessage,
            "Our selected photographs will be available soon."
        );

        return;

    }


    featuredImagesMessage.textContent = "";


    const selectedImages = images.slice(0, 6);


    selectedImages.forEach(item => {

        const card = document.createElement("a");

        card.className = "home-featured-card";


        // Clicking a card opens the category
        // in the public portfolio.

        card.href = item.category_id

            ? `pages/portfolio.html?category=${encodeURIComponent(item.category_id)}`

            : "pages/portfolio.html";


        const imageWrap = document.createElement("div");

        imageWrap.className =
            "home-featured-image-wrap";


        const image = document.createElement("img");

        image.src = item.file_url;

        image.alt = item.title || "Featured photography";

        image.loading = "lazy";

        image.decoding = "async";


        image.addEventListener(
            "error",
            function () {

                imageWrap.textContent =
                    "Photograph unavailable";

            },
            { once: true }
        );


        imageWrap.appendChild(image);


        const details = document.createElement("div");

        details.className =
            "home-featured-details";


        const category = document.createElement("span");

        category.textContent =
            getCategoryName(item.category_id);


        const title = document.createElement("h3");

        title.textContent =
            item.title || "Untitled";


        details.append(category, title);

        card.append(imageWrap, details);

        featuredGallery.appendChild(card);

        card.dataset.mediaId = item.id;

    });


    setupFeaturedHoverSlides(selectedImages);

}


// ==========================================
// FEATURED PHOTOGRAPHY HOVER SLIDESHOW
// Uses the photo's admin-chosen hover slides,
// otherwise the rest of its story.
// ==========================================

async function setupFeaturedHoverSlides(items) {

    if (!window.ZiriaHoverSlideshow) {
        return;
    }

    const sets =
        await window.ZiriaHoverSlideshow.loadPhotoSets(supabaseClient);

    items.forEach(item => {

        const card = featuredGallery.querySelector(
            `.home-featured-card[data-media-id="${CSS.escape(String(item.id))}"]`
        );

        const imageWrap = card &&
            card.querySelector(".home-featured-image-wrap");

        if (!imageWrap || !imageWrap.querySelector("img")) {
            return;
        }

        const urls = window.ZiriaHoverSlideshow.slidesForPhoto(
            sets,
            item.id,
            item.file_url
        );

        if (urls) {
            window.ZiriaHoverSlideshow.attach(imageWrap, urls);
        }

    });

}


// ==========================================
// RENDER CATEGORY PREVIEWS
// ==========================================

function renderHomeCategories(categories) {

    homeCategories.replaceChildren();


    if (!categories.length) {

        showMessage(
            homeCategoriesMessage,
            "New categories and stories are coming soon."
        );

        return;

    }


    homeCategoriesMessage.textContent = "";


    categories.slice(0, 4).forEach(category => {

        const card = document.createElement("a");

        card.className = "home-category-card";

        card.href =
            `pages/portfolio.html?category=${encodeURIComponent(category.id)}`;


        const image = document.createElement("img");

        image.src = category.previewImage;

        image.alt = category.name;

        image.loading = "lazy";


        const overlay = document.createElement("div");

        overlay.className = "home-category-overlay";


        const details = document.createElement("div");

        details.className = "home-category-details";


        const heading = document.createElement("h3");

        heading.textContent = category.name;


        const count = document.createElement("span");

        count.textContent =
            `${category.mediaCount} photographs`;


        details.append(heading, count);

        card.append(image, overlay, details);


        image.addEventListener(
            "error",
            function () {

                image.hidden = true;

                overlay.hidden = true;

                card.classList.add(
                    "home-category-fallback"
                );

            },
            { once: true }
        );


        homeCategories.appendChild(card);

    });

}


// ==========================================
// RENDER FEATURED FILMS
// ==========================================

function renderFeaturedFilms(videos) {

    featuredFilms.replaceChildren();


    if (!videos.length) {

        showMessage(
            featuredFilmsMessage,
            "Our cinematic films will be available soon."
        );

        return;

    }


    featuredFilmsMessage.textContent = "";


    videos.slice(0, 2).forEach(item => {

        const card = document.createElement("article");

        card.className = "home-film-card";


        const video = document.createElement("video");

        video.controls = true;

       video.preload = "none";

        video.playsInline = true;

        video.setAttribute(
            "aria-label",
            item.title || "Featured cinematic film"
        );


        const source = document.createElement("source");

        source.type = "video/mp4";

        video.appendChild(source);

        // Show the film's first frame as its thumbnail.
        if (window.ZiriaVideoThumbnail) {
            window.ZiriaVideoThumbnail.prepare(video, item.file_url);
        } else {
            video.preload = "metadata";
            source.src = item.file_url;
        }


        const details = document.createElement("div");

        details.className = "home-film-details";


        const title = document.createElement("h3");

        title.textContent =
            item.title || "Untitled Film";


        const description = document.createElement("p");

        description.textContent =
            item.description || "";


        details.append(title);


        if (item.description) {
            details.appendChild(description);
        }


        card.append(video, details);

        featuredFilms.appendChild(card);

    });

}


// ==========================================
// GET CATEGORY NAME
// ==========================================

function getCategoryName(categoryId) {

    return homeCategoryNames.get(categoryId)
        || "Photography";

}


// ==========================================
// STUDIO DETAILS
// ==========================================

function setupStudioDetails() {

    if (
        typeof STUDIO_NAME !== "undefined" &&
        STUDIO_NAME
    ) {

        document
            .querySelectorAll("[data-studio-name]")
            .forEach(element => {

                element.textContent = STUDIO_NAME;

            });

    }


    if (
        typeof STUDIO_LOCATION !== "undefined" &&
        STUDIO_LOCATION
    ) {

        document
            .querySelectorAll("[data-studio-location]")
            .forEach(element => {

                element.textContent =
                    STUDIO_LOCATION.toUpperCase()
                        .replace(/,\s*/g, " · ");

            });

    }


    if (
        typeof STUDIO_INSTAGRAM_URL !== "undefined" &&
        STUDIO_INSTAGRAM_URL &&
        !STUDIO_INSTAGRAM_URL.includes("YOUR_STUDIO")
    ) {

        const instagram = document.getElementById(
            "studioInstagram"
        );

        if (instagram) {
            instagram.href = STUDIO_INSTAGRAM_URL;
        }

    }

}


// ==========================================
// WHATSAPP LINKS
// ==========================================

function setupWhatsAppLinks() {

    const rawNumber =
        typeof STUDIO_WHATSAPP_NUMBER !== "undefined"
            ? STUDIO_WHATSAPP_NUMBER
            : "";


    const phoneNumber = rawNumber.replace(/\D/g, "");


    const validNumber =
        /^\d{9,15}$/.test(phoneNumber) &&
        !rawNumber.includes("YOUR_");


    document
        .querySelectorAll("[data-whatsapp-link]")
        .forEach(link => {

            if (validNumber) {

                const text =
                    "Hello! I would like to enquire about your photography and videography services.";

                link.href =
                    `https://wa.me/${phoneNumber}?text=${encodeURIComponent(text)}`;

                link.target = "_blank";

                link.rel = "noopener noreferrer";

            } else {

                link.href = "pages/contact.html";

            }

        });

}


// ==========================================
// MOBILE NAVIGATION
// ==========================================

function setupMobileNavigation() {

    const button = document.getElementById(
        "mobileMenuToggle"
    );

    const navigation = document.getElementById(
        "homeNavigation"
    );


    if (!button || !navigation) {
        return;
    }


    button.addEventListener("click", function () {

        const expanded =
            button.getAttribute("aria-expanded") === "true";


        button.setAttribute(
            "aria-expanded",
            String(!expanded)
        );


        navigation.classList.toggle(
            "is-open",
            !expanded
        );


        button.textContent =
            expanded ? "MENU" : "CLOSE";

    });


    document.addEventListener("keydown", function(event) {

        if (event.key === "Escape") {

            navigation.classList.remove("is-open");

            button.setAttribute(
                "aria-expanded",
                "false"
            );

            button.textContent = "MENU";

        }

    });

}


// ==========================================
// COMMON MESSAGE HANDLER
// ==========================================

function showMessage(element, text) {

    if (!element) {
        return;
    }

    element.textContent = text;

}