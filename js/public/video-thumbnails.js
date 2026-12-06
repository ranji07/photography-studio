// ==========================================
// VIDEO THUMBNAILS
// Shows the first frame of each film as its thumbnail
// instead of a blank box before the visitor presses play.
//
// The media table has no thumbnail column, so we ask the browser
// to fetch only the start of the video (preload="metadata") and
// show the frame at 0.1s (the "#t=0.1" media fragment).
// Videos are prepared only when they come near the screen, so a
// page full of films does not download them all at once.
// ==========================================

(function () {
    "use strict";

    const FRAME_TIME = 0.1;

    function withFrameFragment(url) {
        if (!url || url.includes("#")) return url;
        return `${url}#t=${FRAME_TIME}`;
    }

    function loadThumbnail(video) {
        const url = video.dataset.thumbSrc;
        if (!url) return;

        delete video.dataset.thumbSrc;

        video.preload = "metadata";

        video.addEventListener("loadeddata", () => {
            video.classList.add("has-thumbnail");

            // Swap a generic placeholder poster for the real frame.
            if (video.dataset.dropPoster === "true") {
                video.removeAttribute("poster");
            }
        }, { once: true });

        // Some browsers ignore the #t fragment; nudge them to the frame.
        video.addEventListener("loadedmetadata", () => {
            if (video.paused && video.currentTime < FRAME_TIME / 2) {
                try {
                    video.currentTime = FRAME_TIME;
                } catch (error) {
                    // Not seekable yet: the browser shows frame 0 instead.
                }
            }
        }, { once: true });

        const frameUrl = withFrameFragment(url);
        const source = video.querySelector("source");

        if (source) {
            source.src = frameUrl;
            video.load();
        } else {
            video.src = frameUrl;
        }
    }

    const observer = "IntersectionObserver" in window
        ? new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    observer.unobserve(entry.target);
                    loadThumbnail(entry.target);
                }
            });
        }, { rootMargin: "300px 0px" })
        : null;

    window.ZiriaVideoThumbnail = {
        // video: a <video> element (optionally with a <source> child)
        // url: the film's file URL
        // options.dropPosterWhenReady: remove a placeholder poster once
        //   the real first frame has loaded
        prepare(video, url, options = {}) {
            if (!video || !url) return;

            video.dataset.thumbSrc = url;
            video.preload = "none";

            if (options.dropPosterWhenReady) {
                video.dataset.dropPoster = "true";
            }

            if (observer) {
                observer.observe(video);
            } else {
                loadThumbnail(video);
            }
        }
    };
})();
