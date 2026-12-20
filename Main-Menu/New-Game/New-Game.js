(() => {
    "use strict";

    document.getElementById("new-game-button")?.addEventListener("click", () => {
        window.NULLFIELD?.startNewGame?.();
        document.dispatchEvent(new CustomEvent("nullfield:menu-new-game"));
    });
})();
