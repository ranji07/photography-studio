"use strict";

// ==========================================
// DOM ELEMENTS
// ==========================================

const portfolioGrid =
    document.getElementById("portfolioGrid");

const portfolioMessage =
    document.getElementById("portfolioMessage");

const portfolioLightbox =
    document.getElementById("portfolioLightbox");

const lightboxImage =
    document.getElementById("lightboxImage");

const lightboxTitle =
    document.getElementById("lightboxTitle");

const lightboxDescription =
    document.getElementById("lightboxDescription");

const closeLightboxButton =
    document.getElementById("closeLightbox");

const lightboxBackdrop =
    document.getElementById("lightboxBackdrop");

let portfolioCategories = new Map();
const lightboxPreviousButton =
    document.getElementById("lightboxPrevious");

const lightboxNextButton =
    document.getElementById("lightboxNext");

const lightboxCounter =
    document.getElementById("lightboxCounter");


// Gallery navigation state

let currentPortfolioItems = [];

// Every published photograph, and the albums built from them.
let allPortfolioItems = [];

let portfolioAlbums = [];

const portfolioAlbumsSection =
    document.getElementById("portfolioAlbums");

const portfolioAlbumGrid =
    document.getElementById("portfolioAlbumGrid");

const portfolioAlbumView =
    document.getElementById("portfolioAlbumView");

const portfolioAlbumTitle =
    document.getElementById("portfolioAlbumTitle");

const portfolioAlbumCount =
    document.getElementById("portfolioAlbumCount");

const portfolioAlbumBack =
    document.getElementById("portfolioAlbumBack");

// Hover slideshow sets (admin-chosen slides, else the photo's story).
let portfolioSlideSets = null;

let currentLightboxItems = [];

let currentLightboxIndex = -1;

let lastLightboxTrigger = null;

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener(
    "DOMContentLoaded",
    initializePortfolio
);


async function initializePortfolio() {

    if (!portfolioGrid || !portfolioMessage) {
        console.error("Portfolio HTML elements are missing.");
        return;
    }

    if (
        typeof supabaseClient === "undefined" ||
        !supabaseClient
    ) {
        showPortfolioMessage(
            "Supabase connection is unavailable.",
            true
        );
        return;
    }

    registerLightboxEvents();

    await loadPortfolio();

}


// ==========================================
// LOAD CATEGORY INFORMATION
// ==========================================

async function loadPortfolioCategories() {

    const { data, error } = await supabaseClient
        .from("categories")
        .select("id, name")
        .order("name", { ascending: true });

    if (error) {
        console.error("Category loading error:", error);
        return;
    }

    portfolioCategories.clear();

    (data || []).forEach(category => {

        portfolioCategories.set(
            category.id,
            category.name
        );

    });

}


// ==========================================
// FETCH PUBLISHED PHOTOGRAPHS
// ==========================================

async function loadPortfolio() {

    portfolioMessage.textContent =
        "Loading albums...";

    portfolioGrid.replaceChildren();

    try {

        await loadPortfolioCategories();

        const { data, error } = await supabaseClient
            .from("media")
            .select(`
                id,
                title,
                description,
                category_id,
                media_type,
                file_url,
                created_at
            `)
            .in("media_type", ["photo", "image"])
            .eq("is_published", true)
            .order("created_at", {
                ascending: false
            });

        if (error) {
            throw error;
        }

        console.log("Portfolio records:", data);

        console.log(
            "Published photographs loaded:",
            data ? data.length : 0
        );

        if (!data || data.length === 0) {

            showPortfolioMessage(
                "No published photographs available."
            );

            return;
        }

        // Ignore malformed records instead of breaking
        // the entire gallery.

        const validPhotos = data.filter(item => {
            return item.file_url &&
                typeof item.file_url === "string";
        });

        if (validPhotos.length === 0) {

            showPortfolioMessage(
                "Published records were found, but no valid image URLs are available.",
                true
            );

            console.error(
                "Check the file_url column in Supabase."
            );

            return;
        }

        portfolioMessage.textContent = "";

        allPortfolioItems = validPhotos;

        buildPortfolioAlbums();

        renderPortfolioAlbums();

        registerAlbumNavigation();

        showAlbumFromUrl(false);

        loadPortfolioSlides();

    } catch (error) {

        console.error(
            "Portfolio loading error:",
            error
        );

        showPortfolioMessage(
            "Unable to load photographs: " + error.message,
            true
        );

    }

}


// ==========================================
// PHOTO ALBUMS
// One photo card per category. The cover changes while
// the mouse rests on it. Photographs are only shown
// after an album is opened.
// ==========================================

const ALBUM_HOVER_PHOTOS = 8;

// Hand-picked photos for each album: the first is the cover, the
// rest show on hover. Photos no longer in the album are skipped, and
// albums without picks use photos spread across the album.
const ALBUM_PICKS = {
    // Bali Beach Shoots
    "354d22dc-638c-44ca-80d0-8b8f7fee6a09": [
        "9d35f417-faf9-4227-85c8-163483b51600",
        "5d54a9bd-22e4-4a09-b904-ad529cc1c560",
        "dbbc07bb-2553-4426-847a-a8f4b3d2aa6e",
        "2fa3a39b-c75d-4eb0-a152-4e182ce8f9f7",
        "bbfb9e1f-df6a-4e88-a049-da173044125c"
    ],
    // Bali Traditionals
    "1b2571b8-41d3-4a80-9c2b-8ae827fd5853": [
        "6e1eba58-562a-4880-b380-6a834f36e4ed",
        "da7e2405-a48e-4911-b4fe-70556177337c"
    ],
    // Bali Travels
    "e42dc84a-75aa-4553-ad44-2fbb35e6cbd4": [
        "e6f02798-39f8-4908-862e-621e1bdeeeb3",
        "ce23466a-d6ae-4675-a2d1-a60a1157f5dc",
        "d9e6b6ba-58c0-44af-9f3d-7f013c628f87",
        "f071f5c7-347e-4afb-9fb3-a041c243dbcd",
        "7b09776c-a386-4e20-a6e3-30256bd65b7c"
    ],
    // Branding
    "52ba170d-f8c5-41dd-a630-d84e813a7e38": [
        "00ad4063-18d6-4281-9ca0-b61f9a08db71",
        "adbe745d-862c-4199-bf10-bf9bfff2bc27",
        "d30d06be-c3da-4910-9404-5a7976a45939",
        "39a00217-fbe9-4731-97fa-4783ad956434",
        "bf96c2ea-773e-4bb2-a5ca-5eb15196c42a",
        "54c769f5-c921-495e-988b-08e0a1fd035d",
        "ae4df5bb-ba11-4d85-a22f-fcf92b6514ca",
        "739cc7b7-5a7e-417a-bfe5-b2fb3e748a85"
    ],
    // Couples
    "e4354693-f8d7-4160-9da3-e471b9369fb0": [
        "9aa6a0bd-ad0f-4b25-bc1a-bcccaadf2607",
        "7544892f-4550-4e1a-89d7-6cb3c1ff78dc"
    ],
    // Events & Celebrations
    "49fcb44a-f084-41b4-ad61-77ca4f0ea73e": [
        "0cfd32ff-c585-42fb-aef2-5a5f085a3365",
        "70a9cabb-739a-4f82-8dd7-c8d1491b7fba",
        "7a6a24cd-c7d9-43e6-b86a-2e483abca5f5",
        "5270d805-7436-45e6-af08-4cd45e2346e6",
        "da6d81e0-26d3-471f-b5c3-609e8eaf0a6c",
        "377355d6-1815-440e-8d0c-0e2cc6ec58ea"
    ],
    // Fashion & Editorial Models
    "6fdfb6d4-614a-4919-a82b-ea7142a82108": [
        "23f399dc-5a0e-4bc4-a990-43e36d702888",
        "022968df-b379-46c3-88a7-0a4d833cc332",
        "3df33972-6f92-41b7-a0d5-5fab2bbc09a7",
        "1fc24b2f-8d68-4ef5-8f59-930088b11fde",
        "b1fd8358-8f5b-498a-be42-566c17a5be01",
        "17d191db-4bf2-4aaa-a1e9-fdc886fe2153",
        "cbfcaebd-ac10-4e16-8dc8-e0294c4e1bc4"
    ],
    // Food & Drink
    "42b7299c-9f2d-41d4-9ce1-a3feddc180d1": [
        "d2379441-dc5c-4ccd-a8a8-958c917cb1a0",
        "b65bec77-1440-47f7-b408-226ae99d8fef",
        "e775190a-a8a5-4990-813c-617c12400d2f",
        "20a8749b-ba47-44aa-8452-187c159265ba",
        "d01b0776-06fd-4ec4-92d0-e3291f743ca3",
        "494ab372-d2c5-4a12-8a77-b32f8baf5247",
        "f8c63510-6f30-47f8-af5d-2dda04791d4e",
        "cdde213d-fe2e-4a53-b8ba-69990407577f"
    ],
    // Lifestyles & Portraits
    "bd65f9f0-b309-4417-a4d6-56934c182623": [
        "50ded086-5ab9-48cf-b185-eef1ffb364ff",
        "31822541-b61d-40fd-aac8-5522958ad36e",
        "86da9eee-3728-4160-83fe-b3186911811c",
        "b317eb96-5cea-4bf6-bd7d-515c17096ab3",
        "269b8214-210a-4bda-bf07-7805a7426b82",
        "ce59cc30-3319-4cc3-aefe-ee17eb3f5bc3",
        "504b1437-d5e7-4e77-b56a-8ada9bebaead"
    ],
    // Villas & Restaurants
    "0b6b1ca7-018b-49f8-8faa-c69a50c895f3": [
        "5fd004d2-00c8-4d67-9bff-c05c3d61c3e8",
        "f87e4757-8ad7-4994-9008-6394461da1f7",
        "ee4f397b-373d-4d9f-9834-17c0df233ab2",
        "0d7743ac-eb5f-402a-81f7-6b6795c891e4",
        "6c88e531-0a9d-4213-a5cb-5fb388947115",
        "7af71e4d-62b7-4f95-bfb6-4845cd862856",
        "3baac09e-74af-48ef-bf1c-c10f32db8de7",
        "b1260ed2-fa66-4b7c-9967-e49747b35cdb"
    ]
};

function photoCountLabel(count) {
    return `${count} ${count === 1 ? "photograph" : "photographs"}`;
}

function buildPortfolioAlbums() {

    const groups = new Map();

    allPortfolioItems.forEach(item => {

        if (!portfolioCategories.has(item.category_id)) {
            return;
        }

        if (!groups.has(item.category_id)) {
            groups.set(item.category_id, []);
        }

        groups.get(item.category_id).push(item);

    });

    // portfolioCategories is already sorted by name.
    portfolioAlbums = [...portfolioCategories]
        .filter(([id]) => groups.has(id))
        .map(([id, name]) => ({ id, name, items: groups.get(id) }));

}

// The newest photo first, then photos spread across the album
// so the hover preview shows its variety.
function albumPreviewUrls(albumId, items) {

    const picked = (ALBUM_PICKS[albumId] || [])
        .map(id => items.find(item => item.id === id))
        .filter(Boolean)
        .map(item => item.file_url);

    if (picked.length > 0) {
        return picked;
    }

    const count = Math.min(items.length, ALBUM_HOVER_PHOTOS);

    return Array.from({ length: count }, (unused, index) =>
        items[Math.floor(index * items.length / count)].file_url
    );

}

function renderPortfolioAlbums() {

    portfolioAlbumGrid.replaceChildren();

    if (portfolioAlbums.length === 0) {
        showPortfolioMessage("No albums available yet.");
        return;
    }

    portfolioAlbums.forEach(album => {

        const urls = albumPreviewUrls(album.id, album.items);

        const card = document.createElement("a");

        card.className = "portfolio-album-card";

        card.href = `?category=${encodeURIComponent(album.id)}`;

        card.dataset.albumId = album.id;


        const cover = document.createElement("img");

        cover.className = "portfolio-album-cover";

        cover.dataset.noMotion = "";

        cover.alt = "";

        cover.loading = "lazy";

        cover.decoding = "async";

        // If the cover cannot load, use the next photo.
        let coverIndex = 0;

        cover.addEventListener("error", function () {
            coverIndex += 1;

            if (coverIndex < urls.length) {
                cover.src = urls[coverIndex];
            } else {
                cover.hidden = true;
            }
        });

        cover.src = urls[0];


        const caption = document.createElement("span");

        caption.className = "portfolio-album-caption";

        const name = document.createElement("span");

        name.className = "portfolio-album-name";

        name.textContent = album.name;

        const count = document.createElement("span");

        count.className = "portfolio-album-count";

        count.textContent = photoCountLabel(album.items.length);

        caption.append(name, count);


        card.append(cover, caption);

        portfolioAlbumGrid.appendChild(card);

        if (window.ZiriaHoverSlideshow) {
            window.ZiriaHoverSlideshow.attach(card, urls);
        }

    });

}

function registerAlbumNavigation() {

    function isPlainClick(event) {
        return event.button === 0 && !event.metaKey &&
            !event.ctrlKey && !event.shiftKey && !event.altKey;
    }

    portfolioAlbumGrid.addEventListener("click", function (event) {

        const card = event.target.closest("[data-album-id]");

        if (!card || !isPlainClick(event)) {
            return;
        }

        event.preventDefault();

        history.pushState(null, "", card.href);

        showAlbumFromUrl(true);

    });

    portfolioAlbumBack.addEventListener("click", function (event) {

        if (!isPlainClick(event)) {
            return;
        }

        event.preventDefault();

        history.pushState(null, "", window.location.pathname);

        showAlbumFromUrl(true);

    });

    window.addEventListener("popstate", function () {

        if (!portfolioLightbox.hidden) {
            closePortfolioLightbox();
        }

        showAlbumFromUrl(true);

    });

}

// ?category=<id> opens that album (the home page links here);
// otherwise only the album covers are shown.
function showAlbumFromUrl(moveFocus) {

    const albumId =
        new URLSearchParams(window.location.search).get("category");

    const album =
        portfolioAlbums.find(entry => entry.id === albumId);

    const previousId = portfolioAlbumView.dataset.albumId;

    portfolioAlbumsSection.hidden = Boolean(album);

    portfolioAlbumView.hidden = !album;

    if (album) {

        portfolioAlbumView.dataset.albumId = album.id;

        portfolioAlbumTitle.textContent = album.name;

        portfolioAlbumCount.textContent =
            photoCountLabel(album.items.length);

        renderPortfolio(album.items);

        portfolioAlbumView.scrollIntoView({ behavior: "instant" });

        if (moveFocus) {
            portfolioAlbumTitle.focus({ preventScroll: true });
        }

        return;

    }

    delete portfolioAlbumView.dataset.albumId;

    currentPortfolioItems = [];

    portfolioGrid.replaceChildren();

    if (moveFocus && previousId) {

        const card = portfolioAlbumGrid.querySelector(
            `[data-album-id="${CSS.escape(previousId)}"]`
        );

        if (card) {
            card.scrollIntoView({ behavior: "instant", block: "center" });
            card.focus({ preventScroll: true });
        }

    }

}


// ==========================================
// RENDER GALLERY
// ==========================================

function renderPortfolio(items) {

    currentPortfolioItems = items;
    portfolioGrid.replaceChildren();

    items.forEach(item => {

        const card = document.createElement("article");

        card.className = "portfolio-card";

        card.dataset.mediaId = item.id;


        const imageButton = document.createElement("button");

        imageButton.type = "button";

        imageButton.className = "portfolio-image-button";

        imageButton.setAttribute(
            "aria-label",
            "View photograph: " + (item.title || "Untitled")
        );


        const image = document.createElement("img");

        image.src = item.file_url;

        image.alt = item.title || "Portfolio photograph";

        image.loading = "lazy";

        image.decoding = "async";


        const fallback = document.createElement("span");

        fallback.className = "portfolio-image-fallback";

        fallback.textContent = "Photograph unavailable";

        fallback.hidden = true;


        image.addEventListener("error", function () {

            console.error(
                "Image loading failed:",
                item.file_url
            );

            image.hidden = true;

            fallback.hidden = false;

        });


        imageButton.append(image, fallback);


        imageButton.addEventListener("click", function () {

            openLightbox(item);

        });


        const details = document.createElement("div");

        details.className = "portfolio-card-details";


        const category = document.createElement("p");

        category.className = "portfolio-card-category";

        category.textContent =
            portfolioCategories.get(item.category_id)
            || "Photography";


        const title = document.createElement("h3");

        title.textContent = item.title || "Untitled";


        const description = document.createElement("p");

        description.className =
            "portfolio-card-description";

        description.textContent =
            item.description || "";


        details.append(category, title);

        if (item.description) {
            details.appendChild(description);
        }


        card.append(imageButton, details);

        portfolioGrid.appendChild(card);

        attachPortfolioSlideshow(imageButton, item.id, item.file_url);

    });

}


// ==========================================
// HOVER SLIDESHOW
// Photos that belong to a Story cycle through the
// rest of that story's photographs on hover.
// ==========================================

function attachPortfolioSlideshow(imageButton, mediaId, ownUrl) {
    if (!portfolioSlideSets || !window.ZiriaHoverSlideshow) {
        return;
    }

    const urls = window.ZiriaHoverSlideshow.slidesForPhoto(
        portfolioSlideSets,
        mediaId,
        ownUrl
    );

    if (urls && window.ZiriaHoverSlideshow) {
        window.ZiriaHoverSlideshow.attach(imageButton, urls);
    }
}

async function loadPortfolioSlides() {
    if (!window.ZiriaHoverSlideshow) {
        return;
    }

    portfolioSlideSets =
        await window.ZiriaHoverSlideshow.loadPhotoSets(supabaseClient);

    const urlById = new Map(
        currentPortfolioItems.map(item => [String(item.id), item.file_url])
    );

    portfolioGrid
        .querySelectorAll(".portfolio-card[data-media-id]")
        .forEach(card => {
            const imageButton = card.querySelector(".portfolio-image-button");

            if (imageButton) {
                attachPortfolioSlideshow(
                    imageButton,
                    card.dataset.mediaId,
                    urlById.get(card.dataset.mediaId)
                );
            }
        });
}


// ==========================================
// STATUS MESSAGE
// ==========================================

function showPortfolioMessage(message, isError = false) {

    portfolioMessage.textContent = message;

    portfolioMessage.classList.toggle(
        "error",
        isError
    );

}


// ==========================================
// OPEN LIGHTBOX
// ==========================================

function openLightbox(item) {

    lastLightboxTrigger = document.activeElement;


    // Navigation stays within the open album.

    currentLightboxItems = [...currentPortfolioItems];


    currentLightboxIndex =
        currentLightboxItems.findIndex(
            photo => photo.id === item.id
        );


    if (currentLightboxIndex < 0) {
        return;
    }


    portfolioLightbox.hidden = false;

    document.body.classList.add(
        "portfolio-lightbox-open"
    );


    displayCurrentLightboxImage();

    closeLightboxButton.focus();

}
function displayCurrentLightboxImage() {

    const item =
        currentLightboxItems[currentLightboxIndex];

    if (!item) {
        return;
    }


    lightboxImage.src = item.file_url;

    lightboxImage.alt =
        item.title || "Portfolio photograph";

    lightboxTitle.textContent =
        item.title || "Untitled";

    lightboxDescription.textContent =
        item.description || "";


    // Display image position.

    lightboxCounter.textContent =
        `${currentLightboxIndex + 1} / ${currentLightboxItems.length}`;


    const hasMultiple =
        currentLightboxItems.length > 1;


    lightboxPreviousButton.disabled = !hasMultiple;

    lightboxNextButton.disabled = !hasMultiple;


    // Preload next image.

    if (hasMultiple) {

        const nextIndex =
            (currentLightboxIndex + 1) %
            currentLightboxItems.length;

        const preloadImage = new Image();

        preloadImage.src =
            currentLightboxItems[nextIndex].file_url;

    }

}
function navigateLightbox(direction) {

    if (currentLightboxItems.length <= 1) {
        return;
    }


    const total =
        currentLightboxItems.length;


    currentLightboxIndex =
        (currentLightboxIndex + direction + total) % total;


    displayCurrentLightboxImage();

}

// ==========================================
// CLOSE LIGHTBOX
// ==========================================

function closePortfolioLightbox() {

    portfolioLightbox.hidden = true;

    lightboxImage.src = "";

    document.body.classList.remove(
        "portfolio-lightbox-open"
    );


    // Restore keyboard focus to the selected photograph.

    if (
        lastLightboxTrigger &&
        lastLightboxTrigger.isConnected
    ) {

        lastLightboxTrigger.focus();

    }


    lastLightboxTrigger = null;

    currentLightboxIndex = -1;

    currentLightboxItems = [];

}


// ==========================================
// LIGHTBOX EVENTS
// ==========================================

function registerLightboxEvents() {

    const requiredElements = [
        portfolioLightbox,
        lightboxImage,
        lightboxTitle,
        lightboxDescription,
        closeLightboxButton,
        lightboxBackdrop,
        lightboxPreviousButton,
        lightboxNextButton,
        lightboxCounter
    ];


    if (requiredElements.some(element => !element)) {

        console.error(
            "One or more lightbox HTML elements are missing."
        );

        return;

    }


    closeLightboxButton.addEventListener(
        "click",
        closePortfolioLightbox
    );


    lightboxBackdrop.addEventListener(
        "click",
        closePortfolioLightbox
    );


    lightboxPreviousButton.addEventListener(
        "click",
        () => navigateLightbox(-1)
    );


    lightboxNextButton.addEventListener(
        "click",
        () => navigateLightbox(1)
    );


    document.addEventListener("keydown", function(event) {

        if (portfolioLightbox.hidden) {
            return;
        }


        if (event.key === "Escape") {

            event.preventDefault();

            closePortfolioLightbox();

            return;

        }


        if (event.key === "ArrowLeft") {

            event.preventDefault();

            navigateLightbox(-1);

            return;

        }


        if (event.key === "ArrowRight") {

            event.preventDefault();

            navigateLightbox(1);

        }

    });

}