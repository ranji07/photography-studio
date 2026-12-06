// =========================================================
// ADMIN HOVER SLIDES
// Lets the admin choose which photographs cross-fade when a
// visitor points at a photo on the Home and Portfolio pages.
//
//   ZiriaHoverSlides.open(item, { mediaItems, categories, onSaved })
//   ZiriaHoverSlides.uploadPhoto(file, { title, categoryId, isPublished })
//   ZiriaHoverSlides.saveSlides(mediaId, slideIds)
//   ZiriaHoverSlides.MAX_SLIDES
//
// Stored in media.hover_slide_ids (see database/media-hover-slides.sql).
// =========================================================

(function () {
    "use strict";

    const MAX_SLIDES = 8;
    const PHOTO_TYPES = ["image", "photo"];
    const ALLOWED_UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"];

    const db = () => window.supabaseClient;

    function isPhoto(item) {
        return item && PHOTO_TYPES.includes(item.media_type);
    }

    function missingColumnMessage(error) {
        const text = String((error && (error.message || error.code)) || "");

        if (/hover_slide_ids|42703|column/i.test(text)) {
            return "Hover slides need a one-time database update. Run database/media-hover-slides.sql in the Supabase SQL Editor, then try again.";
        }

        return null;
    }

    // ------------------------------------------
    // Shared upload: compress, store, create media row
    // ------------------------------------------

    async function uploadPhoto(originalFile, options) {
        const settings = Object.assign({
            title: "",
            categoryId: null,
            isPublished: false
        }, options);

        let file = originalFile;
        let note = "";

        if (window.ZiriaImageCompress) {
            const result = await window.ZiriaImageCompress.compress(file);
            file = result.file;

            if (!result.skipped) {
                note = window.ZiriaImageCompress.describe(result);
            }
        }

        if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) {
            throw new Error(`${originalFile.name}: only JPG, PNG or WebP photos can be uploaded.`);
        }

        if (file.size > 50 * 1024 * 1024) {
            throw new Error(`${originalFile.name}: larger than 50 MB.`);
        }

        if (!settings.categoryId) {
            throw new Error("A category is required for uploaded photos.");
        }

        const extension = (file.name.split(".").pop() || "jpg").toLowerCase();
        const storagePath = `photos/${crypto.randomUUID()}.${extension}`;

        const { error: storageError } = await db()
            .storage
            .from("portfolio")
            .upload(storagePath, file, {
                cacheControl: "3600",
                upsert: false,
                contentType: file.type
            });

        if (storageError) {
            throw storageError;
        }

        const { data: urlData } = db()
            .storage
            .from("portfolio")
            .getPublicUrl(storagePath);

        const { data: inserted, error: insertError } = await db()
            .from("media")
            .insert({
                title: settings.title || originalFile.name.replace(/\.[^.]+$/, ""),
                description: null,
                category_id: settings.categoryId,
                media_type: "image",
                file_url: urlData.publicUrl,
                storage_path: storagePath,
                is_published: Boolean(settings.isPublished)
            })
            .select("id, title, category_id, media_type, file_url, storage_path, is_published, created_at")
            .single();

        if (insertError) {
            await db().storage.from("portfolio").remove([storagePath]);
            throw insertError;
        }

        return { media: inserted, note };
    }

    async function saveSlides(mediaId, slideIds) {
        const ids = [...new Set((slideIds || []).map(String))]
            .filter(id => id !== String(mediaId))
            .slice(0, MAX_SLIDES);

        const { data, error } = await db()
            .from("media")
            .update({ hover_slide_ids: ids })
            .eq("id", mediaId)
            .select("id");

        if (error) {
            throw new Error(missingColumnMessage(error) || error.message);
        }

        if (!data || data.length === 0) {
            throw new Error("No media record was updated. Please check your admin permissions.");
        }

        return ids;
    }

    // ------------------------------------------
    // Editor modal
    // ------------------------------------------

    let modal = null;
    let state = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);

        if (className) {
            node.className = className;
        }

        if (text != null) {
            node.textContent = text;
        }

        return node;
    }

    function buildModal() {
        modal = el("div", "edit-modal hover-slides-modal");
        modal.hidden = true;

        modal.innerHTML = `
            <div class="edit-modal-overlay" data-hs-close></div>
            <div class="edit-modal-content hover-slides-content"
                 role="dialog" aria-modal="true" aria-labelledby="hoverSlidesTitle">
                <div class="edit-modal-header">
                    <div>
                        <p class="eyebrow">HOVER SLIDESHOW</p>
                        <h2 id="hoverSlidesTitle">Hover slides</h2>
                        <p class="hover-slides-subtitle" data-hs-subtitle></p>
                    </div>
                    <button type="button" class="modal-close-btn"
                            aria-label="Close hover slides" data-hs-close>&times;</button>
                </div>

                <section class="hover-slides-block">
                    <div class="hover-slides-block-head">
                        <h3>Plays on hover, in this order</h3>
                        <span data-hs-count></span>
                    </div>
                    <ol class="hover-slides-strip" data-hs-strip></ol>
                    <p class="hover-slides-hint">
                        The photo itself shows first. Use the arrows to reorder.
                        Leave empty to use its story's photos (if it is in a story).
                    </p>
                </section>

                <section class="hover-slides-block">
                    <div class="hover-slides-block-head">
                        <h3>Upload new hover photos</h3>
                    </div>
                    <label class="hover-slides-upload">
                        <input type="file" accept="image/jpeg,image/png,image/webp"
                               multiple data-hs-upload>
                        <span>Choose photos</span>
                    </label>
                    <p class="hover-slides-hint">
                        Saved as drafts in this photo's category, so they only
                        appear on hover, not in the portfolio grid.
                    </p>
                    <p class="hover-slides-status" role="status" data-hs-upload-status></p>
                </section>

                <section class="hover-slides-block">
                    <div class="hover-slides-block-head">
                        <h3>Or add from the Media Library</h3>
                        <div class="hover-slides-filters">
                            <select data-hs-category aria-label="Filter by category"></select>
                            <input type="search" placeholder="Search titles..."
                                   aria-label="Search photos" data-hs-search>
                        </div>
                    </div>
                    <div class="hover-slides-library" data-hs-library></div>
                </section>

                <p class="hover-slides-status" role="status" aria-live="polite" data-hs-message></p>

                <div class="edit-modal-actions">
                    <button type="button" class="cancel-edit-btn" data-hs-close>Cancel</button>
                    <button type="button" data-hs-save>Save hover slides</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.querySelectorAll("[data-hs-close]").forEach(button => {
            button.addEventListener("click", close);
        });

        modal.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                close();
            }
        });

        q("[data-hs-search]").addEventListener("input", renderLibrary);
        q("[data-hs-category]").addEventListener("change", renderLibrary);
        q("[data-hs-upload]").addEventListener("change", handleUpload);
        q("[data-hs-save]").addEventListener("click", handleSave);
    }

    function q(selector) {
        return modal.querySelector(selector);
    }

    function setMessage(selector, text, isError) {
        const node = q(selector);
        node.textContent = text || "";
        node.classList.toggle("is-error", Boolean(isError));
    }

    function photoById(id) {
        return state.photos.find(item => String(item.id) === String(id));
    }

    function renderStrip() {
        const strip = q("[data-hs-strip]");
        strip.innerHTML = "";

        const cover = el("li", "hover-slide-item is-cover");
        const coverImage = el("img");
        coverImage.src = state.item.file_url;
        coverImage.alt = "";
        cover.append(coverImage, el("span", "hover-slide-label", "This photo"));
        strip.appendChild(cover);

        state.slides.forEach((id, index) => {
            const photo = photoById(id);
            const li = el("li", "hover-slide-item");

            const image = el("img");
            image.src = photo ? photo.file_url : "";
            image.alt = photo ? photo.title || "" : "Missing photo";

            const label = el("span", "hover-slide-label", `${index + 1}`);

            if (photo && !photo.is_published) {
                label.textContent += " · draft";
            }

            const controls = el("div", "hover-slide-controls");

            const left = el("button", "", "←");
            left.type = "button";
            left.title = "Move earlier";
            left.disabled = index === 0;
            left.addEventListener("click", () => move(index, -1));

            const right = el("button", "", "→");
            right.type = "button";
            right.title = "Move later";
            right.disabled = index === state.slides.length - 1;
            right.addEventListener("click", () => move(index, 1));

            const remove = el("button", "is-remove", "✕");
            remove.type = "button";
            remove.title = "Remove from hover slides";
            remove.addEventListener("click", () => {
                state.slides.splice(index, 1);
                renderAll();
            });

            controls.append(left, right, remove);
            li.append(image, label, controls);
            strip.appendChild(li);
        });

        if (state.slides.length === 0) {
            strip.appendChild(el("li", "hover-slides-empty",
                "No hover photos yet. Upload new ones or pick from the library below."));
        }

        q("[data-hs-count]").textContent = `${state.slides.length} / ${MAX_SLIDES}`;
    }

    function move(index, direction) {
        const target = index + direction;

        if (target < 0 || target >= state.slides.length) {
            return;
        }

        const [id] = state.slides.splice(index, 1);
        state.slides.splice(target, 0, id);
        renderAll();
    }

    function renderLibrary() {
        const library = q("[data-hs-library]");
        const search = q("[data-hs-search]").value.trim().toLowerCase();
        const categoryId = q("[data-hs-category]").value;
        const chosen = new Set(state.slides.map(String));
        const full = state.slides.length >= MAX_SLIDES;

        const matches = state.photos.filter(photo =>
            String(photo.id) !== String(state.item.id) &&
            (!categoryId || String(photo.category_id) === categoryId) &&
            (!search || String(photo.title || "").toLowerCase().includes(search))
        );

        library.innerHTML = "";

        if (matches.length === 0) {
            library.appendChild(el("p", "hover-slides-hint", "No photos match."));
            return;
        }

        matches.slice(0, 120).forEach(photo => {
            const isChosen = chosen.has(String(photo.id));

            const button = el("button", "hover-library-item");
            button.type = "button";
            button.disabled = isChosen || full;
            button.classList.toggle("is-chosen", isChosen);
            button.title = isChosen
                ? "Already in the hover slides"
                : full ? `Maximum ${MAX_SLIDES} hover photos` : "Add to hover slides";

            const image = el("img");
            image.src = photo.file_url;
            image.alt = "";
            image.loading = "lazy";

            const caption = el("span", "", photo.title || "Untitled");

            if (!photo.is_published) {
                caption.textContent += " (draft)";
            }

            button.append(image, caption);

            button.addEventListener("click", () => {
                if (state.slides.length < MAX_SLIDES) {
                    state.slides.push(String(photo.id));
                    renderAll();
                }
            });

            library.appendChild(button);
        });
    }

    function renderAll() {
        renderStrip();
        renderLibrary();
    }

    async function handleUpload(event) {
        const input = event.target;
        const files = Array.from(input.files || []);

        if (files.length === 0) {
            return;
        }

        const room = MAX_SLIDES - state.slides.length;

        if (room <= 0) {
            setMessage("[data-hs-upload-status]", `Maximum ${MAX_SLIDES} hover photos. Remove one first.`, true);
            input.value = "";
            return;
        }

        const toUpload = files.slice(0, room);
        const failed = [];
        let added = 0;

        input.disabled = true;
        q("[data-hs-save]").disabled = true;

        for (let index = 0; index < toUpload.length; index++) {
            setMessage(
                "[data-hs-upload-status]",
                `Uploading ${index + 1} of ${toUpload.length}: ${toUpload[index].name}`
            );

            try {
                const { media } = await uploadPhoto(toUpload[index], {
                    title: `${state.item.title || "Photo"} · hover ${state.slides.length + 1}`,
                    categoryId: state.item.category_id,
                    isPublished: false
                });

                state.photos.unshift(media);
                state.slides.push(String(media.id));
                state.uploadedAny = true;
                added++;
                renderAll();
            } catch (error) {
                console.error("Hover photo upload failed:", error);
                failed.push(toUpload[index].name);
            }
        }

        const skipped = files.length - toUpload.length;

        setMessage(
            "[data-hs-upload-status]",
            `${added} photo${added === 1 ? "" : "s"} uploaded.` +
            (failed.length ? ` Failed: ${failed.join(", ")}.` : "") +
            (skipped ? ` ${skipped} skipped (limit ${MAX_SLIDES}).` : "") +
            (added ? " Click Save hover slides to keep them." : ""),
            failed.length > 0
        );

        input.value = "";
        input.disabled = false;
        q("[data-hs-save]").disabled = false;
    }

    async function handleSave() {
        const saveButton = q("[data-hs-save]");

        saveButton.disabled = true;
        saveButton.textContent = "Saving...";
        setMessage("[data-hs-message]", "");

        try {
            const ids = await saveSlides(state.item.id, state.slides);

            state.item.hover_slide_ids = ids;
            state.saved = true;
            setMessage("[data-hs-message]", "Hover slides saved.");

            const onSaved = state.onSaved;
            window.setTimeout(() => {
                close();

                if (typeof onSaved === "function") {
                    onSaved(ids);
                }
            }, 500);
        } catch (error) {
            console.error("Hover slides save failed:", error);
            setMessage("[data-hs-message]", error.message || "Could not save hover slides.", true);
        } finally {
            saveButton.disabled = false;
            saveButton.textContent = "Save hover slides";
        }
    }

    function open(item, options) {
        if (!isPhoto(item)) {
            return;
        }

        if (!modal) {
            buildModal();
        }

        const settings = Object.assign({ mediaItems: [], categories: [] }, options);

        state = {
            item,
            photos: settings.mediaItems.filter(isPhoto),
            slides: (item.hover_slide_ids || []).map(String),
            onSaved: settings.onSaved,
            uploadedAny: false,
            lastFocus: document.activeElement
        };

        q("[data-hs-subtitle]").textContent = item.title || "Untitled photo";

        const categorySelect = q("[data-hs-category]");
        categorySelect.innerHTML = '<option value="">All categories</option>';

        (settings.categories || []).forEach(category => {
            const option = el("option", "", category.name);
            option.value = category.id;
            categorySelect.appendChild(option);
        });

        categorySelect.value = item.category_id ? String(item.category_id) : "";
        q("[data-hs-search]").value = "";
        setMessage("[data-hs-message]", "");
        setMessage("[data-hs-upload-status]", "");

        renderAll();

        modal.hidden = false;
        document.body.classList.add("modal-open");
        q("[data-hs-save]").focus();
    }

    function close() {
        if (!modal || modal.hidden) {
            return;
        }

        modal.hidden = true;
        document.body.classList.remove("modal-open");

        // Uploaded drafts now exist in the library even if not saved.
        if (state && state.uploadedAny && !state.saved &&
            typeof state.onSaved === "function") {
            state.onSaved(null);
        }

        if (state && state.lastFocus && state.lastFocus.focus) {
            state.lastFocus.focus();
        }

        state = null;
    }

    window.ZiriaHoverSlides = {
        MAX_SLIDES,
        open,
        uploadPhoto,
        saveSlides,
        missingColumnMessage
    };
})();
