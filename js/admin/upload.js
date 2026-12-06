//const ADMIN_UID = "48e6ddb7-5212-4682-aa9c-c34b3ed4ed93";

const uploadForm = document.getElementById("mediaUploadForm");
const categorySelect = document.getElementById("mediaCategory");
const mediaTypeSelect = document.getElementById("mediaType");
console.log("mediaTypeSelect === ",mediaTypeSelect);
const fileInput = document.getElementById("mediaFile");
const uploadButton = document.getElementById("uploadBtn");
const uploadMessage = document.getElementById("uploadMessage");
const logoutButton = document.getElementById("logoutBtn");
const hoverSlidesGroup = document.getElementById("hoverSlidesGroup");
const hoverSlideFilesInput = document.getElementById("hoverSlideFiles");

// Hover slideshow photos only apply to photographs.
function updateHoverSlidesVisibility() {
    if (hoverSlidesGroup) {
        hoverSlidesGroup.hidden = mediaTypeSelect.value === "video";
    }
}

const MAX_FILE_SIZE = 50 * 1024 * 1024;

const ALLOWED_TYPES = {
    photo: ["image/jpeg", "image/png", "image/webp"],
    video: ["video/mp4"]
};


// Check whether the logged-in user is the admin
async function checkAdminAccess() {
    const { data, error } = await window.supabaseClient.auth.getUser();

    if (error || !data.user || data.user.id !== ADMIN_UID) {
        await window.supabaseClient.auth.signOut();
        window.location.href = "login.html";
        return false;
    }

    return true;
}


// Load categories from Supabase
async function loadCategories() {
    categorySelect.innerHTML =
        '<option value="">Select a category</option>';

    const { data, error } = await window.supabaseClient
        .from("categories")
        .select("id, name")
        .order("name");

    if (error) {
        console.error("Category loading error:", error);
        categorySelect.innerHTML =
            '<option value="">Unable to load categories</option>';
        return;
    }

    data.forEach(category => {
        const option = document.createElement("option");

        option.value = category.id;
        option.textContent = category.name;

        categorySelect.appendChild(option);
    });
}


// Change accepted file types based on selected media type
mediaTypeSelect.addEventListener("change", function () {

    if (this.value === "photo" || this.value === "image") {
        fileInput.accept =
            "image/jpeg,image/png,image/webp";
        document.getElementById("fileHelp").textContent =
            "Accepted: JPG, PNG, WebP. Large photos are optimised automatically before upload.";
    } else {
        fileInput.accept = "video/mp4";
        document.getElementById("fileHelp").textContent =
            "Accepted: MP4 videos. Maximum size: 50 MB.";
    }
    fileInput.value = "";
    updateHoverSlidesVisibility();
});


// Validate selected file
function validateFile(file, mediaType) {

    if (!file) {
        return "Please select a file.";
    }

    if (!ALLOWED_TYPES[mediaType]) {
        return "Invalid media type.";
    }

    if (!ALLOWED_TYPES[mediaType].includes(file.type)) {

        return mediaType === "image"
            ? "Please select JPG, PNG or WebP."
            : "Please select an MP4 video.";

    }

    if (file.size === 0) {
        return "The selected file is empty.";
    }

    if (file.size > MAX_FILE_SIZE) {
        return "Maximum file size is 50 MB.";
    }

    return null;
}


// Create a safe filename for Storage
function createStoragePath(file, mediaType) {

    const extension = file.name
        .split(".")
        .pop()
        .toLowerCase();

    // The form sends "photo" or "video".
    const folder = mediaType === "video"
        ? "videos"
        : "photos";

    return `${folder}/${crypto.randomUUID()}.${extension}`;
}


// Display messages to the admin
function showMessage(message, isError = false) {
    uploadMessage.textContent = message;
    uploadMessage.style.color = isError ? "#b42318" : "#287a45";
}


// Upload form submission
uploadForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    uploadButton.disabled = true;
    uploadButton.textContent = "Uploading...";
    showMessage("");

    let storagePath = null;
    let storageUploadCompleted = false;

    try {
        // Verify admin session
        const isAdmin = await checkAdminAccess();

        if (!isAdmin) {
            return;
        }

        // Read form values
        const title = document
            .getElementById("mediaTitle")
            .value.trim();

        const description = document
            .getElementById("mediaDescription")
            .value.trim();

        const categoryId = categorySelect.value;
        const mediaType = mediaTypeSelect.value;
        let file = fileInput.files[0];
        let compressionNote = "";

        const isPublished = document
            .getElementById("isPublished")
            .checked;

        // Validate form
        if (!title) {
            throw new Error("Please enter a media title.");
        }

        if (!categoryId) {
            throw new Error("Please select a category.");
        }

        // Shrink photos to web size before validating and uploading
        if (file && mediaType === "photo" && window.ZiriaImageCompress) {
            uploadButton.textContent = "Optimising photo...";
            showMessage("Optimising photo for the web...");

            const result = await window.ZiriaImageCompress.compress(file);

            file = result.file;

            if (!result.skipped) {
                compressionNote =
                    ` Optimised ${window.ZiriaImageCompress.describe(result)}.`;
            }

            uploadButton.textContent = "Uploading...";
            showMessage("Uploading...");
        }

        const validationError = validateFile(file, mediaType);

        if (validationError) {
            throw new Error(validationError);
        }

        // Generate unique Storage path
        storagePath = createStoragePath(file, mediaType);

        // Upload file to Supabase Storage
        const { error: storageError } = await window.supabaseClient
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

        storageUploadCompleted = true;

        // Get public URL of uploaded file
        const { data: publicUrlData } = window.supabaseClient
            .storage
            .from("portfolio")
            .getPublicUrl(storagePath);

        const fileUrl = publicUrlData.publicUrl;

console.log("Media Type:", mediaType);
console.log("Media Type JSON:", JSON.stringify(mediaType));
        // Insert media details into database
        // Convert frontend media type to database media type
        const dbMediaType = mediaType === "photo" ? "image" : "video";

        console.log("Frontend Media Type:", mediaType);
        console.log("Database Media Type:", dbMediaType);

        // Insert media details into database
        const { data: insertedMedia, error: databaseError } = await window.supabaseClient
            .from("media")
            .insert({
                title: title,
                description: description || null,
                category_id: categoryId,
                media_type: dbMediaType,
                file_url: fileUrl,
                storage_path: storagePath,
                is_published: isPublished
            })
            .select("id")
            .single();

        if (databaseError) {
            throw databaseError;
        }

        if (databaseError) {
            throw databaseError;
        }

        // The main photo is saved; from here on, never roll it back.
        storageUploadCompleted = false;

        // Optional hover slideshow photos, saved as drafts.
        const hoverNote = await uploadHoverSlides(
            mediaType,
            insertedMedia && insertedMedia.id,
            title,
            categoryId
        );

        showMessage("Media uploaded successfully!" + compressionNote + hoverNote);

        if (typeof loadMediaLibrary === "function") {
            loadMediaLibrary();
        }

        uploadForm.reset();

        fileInput.accept = "image/jpeg,image/png,image/webp";
        document.getElementById("fileHelp").textContent =
            "Accepted: JPG, PNG, WebP. Large photos are optimised automatically before upload.";
        updateHoverSlidesVisibility();

    } catch (error) {
        console.error("Media upload failed:", error);

        // Remove Storage file if database insertion failed
        if (storageUploadCompleted && storagePath) {
            const { error: cleanupError } = await window.supabaseClient
                .storage
                .from("portfolio")
                .remove([storagePath]);

            if (cleanupError) {
                console.error("Storage cleanup failed:", cleanupError);
            }
        }

        showMessage(
            error.message || "Something went wrong during upload.",
            true
        );

    } finally {
        uploadButton.disabled = false;
        uploadButton.textContent = "Upload Media";
    }
});


// Upload the optional hover slideshow photos and link them to the
// photo that was just created. Returns a note for the status message.
async function uploadHoverSlides(mediaType, mediaId, title, categoryId) {
    const files = hoverSlideFilesInput
        ? Array.from(hoverSlideFilesInput.files || [])
        : [];

    if (mediaType !== "photo" || files.length === 0 || !mediaId) {
        return "";
    }

    if (!window.ZiriaHoverSlides) {
        return " Hover photos were skipped (editor not loaded).";
    }

    const limit = window.ZiriaHoverSlides.MAX_SLIDES;
    const selected = files.slice(0, limit);
    const slideIds = [];
    const failed = [];

    for (let index = 0; index < selected.length; index++) {
        uploadButton.textContent = `Hover photo ${index + 1} of ${selected.length}...`;

        try {
            const { media } = await window.ZiriaHoverSlides.uploadPhoto(selected[index], {
                title: `${title} · hover ${index + 1}`,
                categoryId,
                isPublished: false
            });

            slideIds.push(media.id);
        } catch (error) {
            console.error("Hover photo upload failed:", error);
            failed.push(selected[index].name);
        }
    }

    if (slideIds.length === 0) {
        return ` Hover photos could not be uploaded${failed.length ? `: ${failed.join(", ")}` : ""}.`;
    }

    try {
        await window.ZiriaHoverSlides.saveSlides(mediaId, slideIds);
    } catch (error) {
        console.error("Hover slides link failed:", error);
        return ` ${slideIds.length} hover photo(s) uploaded as drafts, but linking failed: ${error.message}`;
    }

    return ` ${slideIds.length} hover photo${slideIds.length === 1 ? "" : "s"} added.` +
        (failed.length ? ` Failed: ${failed.join(", ")}.` : "") +
        (files.length > limit ? ` Only the first ${limit} were used.` : "");
}


// Logout
logoutButton.addEventListener("click", async function () {
    await window.supabaseClient.auth.signOut();
    window.location.href = "login.html";
});


// Initialize page
async function initializeMediaUpload() {
    const isAdmin = await checkAdminAccess();

    if (!isAdmin) {
        return;
    }

    await loadCategories();
}

initializeMediaUpload();