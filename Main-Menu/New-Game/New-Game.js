(() => {
    "use strict";

    document.getElementById("new-game-button")?.addEventListener("click", () => {
        document.dispatchEvent(new CustomEvent("nullfield:menu-new-game"));
    });
})();
