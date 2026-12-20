(() => {
    "use strict";

    const menu = document.getElementById("main-menu");
    const landing = document.getElementById("menu-landing");
    const archive = document.getElementById("piece-archive-view");
    const backButton = document.getElementById("archive-back-button");
    const game = document.getElementById("game-container");

    if (!menu || !landing || !archive || !game) return;

    document.addEventListener("nullfield:menu-new-game", showGame);
    document.addEventListener("nullfield:menu-continue", showGame);
    document.getElementById("piece-archive-button")?.addEventListener("click", () => {
        landing.hidden = true;
        archive.hidden = false;
        window.NULLFIELD_ARCHIVE?.show();
    });

    backButton?.addEventListener("click", () => {
        archive.hidden = true;
        landing.hidden = false;
        landing.classList.remove("menu-landing-refresh");
        void landing.offsetWidth;
        landing.classList.add("menu-landing-refresh");
    });

    function showGame() {
        if (menu.dataset.transitioning === "true") return;

        menu.dataset.transitioning = "true";
        game.hidden = false;
        game.classList.add("menu-entering");
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                game.classList.remove("menu-entering");
                menu.classList.add("is-exiting");
                window.dispatchEvent(new Event("resize"));
            });
        });

        window.setTimeout(() => {
            menu.hidden = true;
            menu.classList.remove("is-exiting");
            menu.dataset.transitioning = "false";
        }, 500);
    }
})();
