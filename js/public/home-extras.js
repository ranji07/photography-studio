// ==========================================
// HOME EXTRAS
// Fills the footer contact block from js/config.js so the phone,
// email and social links are edited in one place only.
// ==========================================

(function () {
    "use strict";

    // Config values are top-level consts in js/config.js.
    const CONFIG = {
        STUDIO_WHATSAPP_NUMBER: typeof STUDIO_WHATSAPP_NUMBER !== "undefined" ? STUDIO_WHATSAPP_NUMBER : "",
        STUDIO_EMAIL: typeof STUDIO_EMAIL !== "undefined" ? STUDIO_EMAIL : "",
        STUDIO_INSTAGRAM_URL: typeof STUDIO_INSTAGRAM_URL !== "undefined" ? STUDIO_INSTAGRAM_URL : "",
        STUDIO_FACEBOOK_URL: typeof STUDIO_FACEBOOK_URL !== "undefined" ? STUDIO_FACEBOOK_URL : "",
        STUDIO_THREADS_URL: typeof STUDIO_THREADS_URL !== "undefined" ? STUDIO_THREADS_URL : ""
    };

    function read(name) {
        const value = CONFIG[name];
        return typeof value === "string" ? value.trim() : "";
    }

    function isPlaceholder(value) {
        return !value || /YOUR_|example\.com/i.test(value);
    }

    function handleFromUrl(url) {
        try {
            const parts = new URL(url).pathname.split("/").filter(Boolean);
            const last = parts[parts.length - 1] || "";
            return last.startsWith("@") ? last : `@${last}`;
        } catch (error) {
            return url;
        }
    }

    function formatPhone(digits) {
        // 919629488849 -> +91 96294 88849 ; 628213461304 -> +62 821 346 1304
        if (digits.startsWith("91") && digits.length === 12) {
            return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
        }
        if (digits.startsWith("62")) {
            const rest = digits.slice(2);
            return `+62 ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`.trim();
        }
        return `+${digits}`;
    }

    function show(key, href, text) {
        const item = document.querySelector(`[data-contact-item="${key}"]`);
        const link = document.querySelector(`[data-contact-link="${key}"]`);
        if (!item || !link || !href) return;

        link.href = href;
        link.textContent = text;
        item.hidden = false;
    }

    function setupFooterContact() {
        const whatsapp = read("STUDIO_WHATSAPP_NUMBER").replace(/\D/g, "");
        if (/^\d{9,15}$/.test(whatsapp)) {
            show("whatsapp", `https://wa.me/${whatsapp}`, formatPhone(whatsapp));
        }

        const email = read("STUDIO_EMAIL");
        if (!isPlaceholder(email) && email.includes("@")) {
            show("email", `mailto:${email}`, email);
        }

        [
            ["instagram", read("STUDIO_INSTAGRAM_URL")],
            ["facebook", read("STUDIO_FACEBOOK_URL")],
            ["threads", read("STUDIO_THREADS_URL")]
        ].forEach(([key, url]) => {
            if (!isPlaceholder(url) && /^https:\/\//.test(url)) {
                show(key, url, handleFromUrl(url));
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", setupFooterContact);
    } else {
        setupFooterContact();
    }
})();
