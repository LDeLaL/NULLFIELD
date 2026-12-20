(() => {
    "use strict";

    const button = document.getElementById("continue-button");
    const status = document.getElementById("continue-status");
    if (!button || !status) return;

    function refresh() {
        const available = Boolean(window.NULLFIELD_SAVE?.hasSave());
        button.disabled = !available;
        status.textContent = available ? window.NULLFIELD_SAVE.getSavedLabel() : "No saved game yet";
        button.setAttribute("aria-label", available ? "Continue saved game" : "Continue unavailable: no saved game");
    }

    button.addEventListener("click", () => {
        const result = window.NULLFIELD_SAVE?.load();
        if (!result?.ok) {
            status.textContent = result?.message || "Unable to load save";
            return;
        }
        document.dispatchEvent(new CustomEvent("nullfield:menu-continue"));
    });

    window.addEventListener("nullfield:savechange", refresh);
    window.addEventListener("storage", refresh);
    refresh();
})();
