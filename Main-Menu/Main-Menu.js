(() => {
    "use strict";

    const menu = document.getElementById("main-menu");
    const landing = document.getElementById("menu-landing");
    const archive = document.getElementById("piece-archive-view");
    const savedGames = document.getElementById("saved-games-view");
    const backButton = document.getElementById("archive-back-button");
    const savedGamesBackButton = document.getElementById("saved-games-back-button");
    const game = document.getElementById("game-container");

    if (!menu || !landing || !archive || !savedGames || !game) return;

    document.addEventListener("nullfield:menu-new-game", showGame);
    document.addEventListener("nullfield:menu-continue", showGame);
    document.addEventListener("nullfield:menu-saves", showSavedGames);
    document.addEventListener("nullfield:menu-return", returnToMenu);
    document.addEventListener("nullfield:menu-back-to-landing", showLanding);

    document.getElementById("piece-archive-button")?.addEventListener("click", () => {
        landing.hidden = true;
        savedGames.hidden = true;
        archive.hidden = false;
        window.NULLFIELD_ARCHIVE?.show();
    });

    backButton?.addEventListener("click", showLanding);
    savedGamesBackButton?.addEventListener("click", showLanding);

    document.getElementById("return-main-menu-button")?.addEventListener("click", () => {
        document.dispatchEvent(new CustomEvent("nullfield:menu-return"));
    });

    function showSavedGames() {
        landing.hidden = true;
        archive.hidden = true;
        savedGames.hidden = false;
        window.NULLFIELD_CONTINUE?.show();
    }

    function showLanding() {
        archive.hidden = true;
        savedGames.hidden = true;
        landing.hidden = false;
        landing.classList.remove("menu-landing-refresh");
        void landing.offsetWidth;
        landing.classList.add("menu-landing-refresh");
    }

    function showGame() {
        if (menu.dataset.transitioning === "true") return;

        landing.hidden = true;
        archive.hidden = true;
        savedGames.hidden = true;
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

    function returnToMenu() {
        if (menu.dataset.transitioning === "true") return;

        menu.dataset.transitioning = "true";
        menu.hidden = false;
        showLanding();
        menu.classList.add("is-entering");
        game.classList.add("menu-leaving");

        requestAnimationFrame(() => {
            menu.classList.remove("is-entering");
            window.dispatchEvent(new Event("resize"));
        });

        window.setTimeout(() => {
            game.hidden = true;
            game.classList.remove("menu-leaving");
            menu.dataset.transitioning = "false";
        }, 500);
    }
})();
