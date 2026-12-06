// =========================================================
// ADMIN IMAGE COMPRESSION
// Resizes and re-encodes photos in the browser before they
// are uploaded to Supabase Storage, so a 25 MB camera export
// becomes a web-ready file of a few hundred KB.
//
// Usage:
//   const result = await ZiriaImageCompress.compress(file, options);
//   result.file          -> File to upload (original if skipped)
//   result.originalSize  -> bytes before
//   result.newSize       -> bytes after
//   result.skipped       -> true when the original was kept
//   result.width/height  -> output dimensions (when known)
//
//   ZiriaImageCompress.formatBytes(1234567) -> "1.2 MB"
// =========================================================

(function () {
    "use strict";

    const DEFAULTS = {
        maxEdge: 2560,          // longest side in pixels, never upscaled
        quality: 0.82,          // WebP quality (JPEG fallback uses +0.03)
        skipBelowBytes: 600 * 1024, // small, already-sized files are left alone
        onlyIfLargerThan: 0,    // compress only when file exceeds this size (0 = always consider)
        targetBytes: 0          // if set, lower quality/resolution until the result fits
    };

    const COMPRESSIBLE_TYPES = ["image/jpeg", "image/png", "image/webp"];

    let webpSupport = null;

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) {
            return "0 KB";
        }

        if (bytes < 1024 * 1024) {
            return `${Math.max(1, Math.round(bytes / 1024))} KB`;
        }

        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function canvasToBlob(canvas, type, quality) {
        return new Promise(resolve => {
            canvas.toBlob(blob => resolve(blob), type, quality);
        });
    }

    async function supportsWebp() {
        if (webpSupport !== null) {
            return webpSupport;
        }

        const canvas = document.createElement("canvas");
        canvas.width = 2;
        canvas.height = 2;

        const blob = await canvasToBlob(canvas, "image/webp", 0.8);
        webpSupport = Boolean(blob && blob.type === "image/webp");

        return webpSupport;
    }

    async function decode(file) {
        // createImageBitmap applies the EXIF orientation so portrait
        // camera shots are not uploaded sideways.
        if (typeof createImageBitmap === "function") {
            try {
                return await createImageBitmap(file, {
                    imageOrientation: "from-image"
                });
            } catch (error) {
                // Fall through to the <img> decoder below.
            }
        }

        const url = URL.createObjectURL(file);

        try {
            const image = new Image();
            image.decoding = "async";
            image.src = url;
            await image.decode();
            return image;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function renameWithExtension(name, extension) {
        const base = String(name || "photo").replace(/\.[^.]+$/, "") || "photo";
        return `${base}.${extension}`;
    }

    function keepOriginal(file, extra) {
        return Object.assign({
            file,
            originalSize: file.size,
            newSize: file.size,
            skipped: true
        }, extra);
    }

    async function compress(file, options) {
        const settings = Object.assign({}, DEFAULTS, options);

        if (!file || !COMPRESSIBLE_TYPES.includes(file.type)) {
            return keepOriginal(file || { size: 0 }, { reason: "unsupported-type" });
        }

        if (settings.onlyIfLargerThan && file.size <= settings.onlyIfLargerThan) {
            return keepOriginal(file, { reason: "within-limit" });
        }

        let source;

        try {
            source = await decode(file);
        } catch (error) {
            console.warn("Image compression: could not decode", file.name, error);
            return keepOriginal(file, { reason: "decode-failed" });
        }

        const sourceWidth = source.width || source.naturalWidth;
        const sourceHeight = source.height || source.naturalHeight;

        if (!sourceWidth || !sourceHeight) {
            return keepOriginal(file, { reason: "no-dimensions" });
        }

        const longestEdge = Math.max(sourceWidth, sourceHeight);

        if (longestEdge <= settings.maxEdge && file.size <= settings.skipBelowBytes) {
            if (typeof source.close === "function") source.close();
            return keepOriginal(file, {
                reason: "already-small",
                width: sourceWidth,
                height: sourceHeight
            });
        }

        const scale = Math.min(1, settings.maxEdge / longestEdge);
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const context = canvas.getContext("2d");
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";

        // JPEG has no alpha; paint a dark base so transparent PNG
        // areas do not turn black-and-jagged or white unexpectedly.
        const useWebp = await supportsWebp();

        if (!useWebp) {
            context.fillStyle = "#0b0b0a";
            context.fillRect(0, 0, width, height);
        }

        context.drawImage(source, 0, 0, width, height);

        if (typeof source.close === "function") {
            source.close();
        }

        const type = useWebp ? "image/webp" : "image/jpeg";
        const quality = useWebp
            ? settings.quality
            : Math.min(0.95, settings.quality + 0.03);

        let blob = await canvasToBlob(canvas, type, quality);
        let outWidth = width;
        let outHeight = height;

        // Step quality down, then resolution, until the target fits.
        if (settings.targetBytes) {
            let attemptQuality = quality;
            let attempts = 0;

            while (blob && blob.size > settings.targetBytes && attempts < 8) {
                attempts++;

                if (attemptQuality > 0.62) {
                    attemptQuality = Math.max(0.6, attemptQuality - 0.1);
                } else {
                    const shrink = document.createElement("canvas");
                    shrink.width = Math.max(1, Math.round(outWidth * 0.8));
                    shrink.height = Math.max(1, Math.round(outHeight * 0.8));

                    const shrinkContext = shrink.getContext("2d");
                    shrinkContext.imageSmoothingEnabled = true;
                    shrinkContext.imageSmoothingQuality = "high";
                    shrinkContext.drawImage(canvas, 0, 0, shrink.width, shrink.height);

                    canvas.width = shrink.width;
                    canvas.height = shrink.height;
                    context.drawImage(shrink, 0, 0);

                    outWidth = shrink.width;
                    outHeight = shrink.height;
                    shrink.width = 0;
                    shrink.height = 0;
                }

                blob = await canvasToBlob(canvas, type, attemptQuality);
            }
        }

        // Release the canvas memory straight away (large photos).
        canvas.width = 0;
        canvas.height = 0;

        if (!blob || blob.size === 0 || blob.size >= file.size) {
            return keepOriginal(file, {
                reason: "no-gain",
                width: sourceWidth,
                height: sourceHeight
            });
        }

        const extension = type === "image/webp" ? "webp" : "jpg";

        const compressedFile = new File(
            [blob],
            renameWithExtension(file.name, extension),
            { type, lastModified: Date.now() }
        );

        return {
            file: compressedFile,
            originalSize: file.size,
            newSize: compressedFile.size,
            skipped: false,
            width: outWidth,
            height: outHeight
        };
    }

    function describe(result) {
        if (!result) {
            return "";
        }

        if (result.skipped) {
            return `${formatBytes(result.originalSize)} (kept original)`;
        }

        return `${formatBytes(result.originalSize)} → ${formatBytes(result.newSize)}`;
    }

    window.ZiriaImageCompress = {
        compress,
        describe,
        formatBytes
    };
})();
