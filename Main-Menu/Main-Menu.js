(() => {
    "use strict";

    const openButton = document.getElementById("new-game-button");
    const dialog = document.getElementById("new-game-dialog");
    const closeButton = document.getElementById("new-game-dialog-close");
    const choices = document.getElementById("new-game-mode-choices");
    const settings = document.getElementById("new-game-ai-settings");
    const levelSelect = document.getElementById("new-game-ai-level");
    const description = document.getElementById("new-game-ai-description");
    const backButton = document.getElementById("new-game-settings-back");

    if (!openButton || !dialog || !choices || !settings || !levelSelect || !description) return;

    const levelDescriptions = {
        beginner: "A very new player. Looks at immediate moves, sometimes misses attacks, and rarely protects units or spends coins well.",
        novice: "Understands basic attacks and defense. Tries to protect weak units, but can still leave pieces exposed or spend coins without a plan.",
        casual: "Usually considers the next one or two turns, checks some enemy attack ranges, and weighs a summon's price and role.",
        tactical: "Balances attack and defense, looks for the opponent's next move, and uses coordinated attacks and tactical abilities.",
        strategic: "Plans several turns ahead, manages coins, builds useful unit groups, and tries to disrupt the opponent's plans.",
        expert: "Compares several candidate moves, uses unit abilities actively, and avoids most obvious mistakes while looking for a comeback.",
        null: "The strongest level. Searches broadly across possible moves, summon plans, unit synergy, and likely replies to reduce mistakes."
    };

    function openDialog() {
        choices.hidden = false;
        settings.hidden = true;
        dialog.hidden = false;
        closeButton?.focus();
    }

    function closeDialog() {
        dialog.hidden = true;
        openButton.focus();
    }

    function beginMatch(config) {
        window.NULLFIELD_AI?.configure(config);
        window.NULLFIELD?.startNewGame?.();
        closeDialog();
        document.dispatchEvent(new CustomEvent("nullfield:menu-new-game"));
    }

    openButton.addEventListener("click", openDialog);
    closeButton?.addEventListener("click", closeDialog);
    dialog.querySelector("[data-close-new-game-dialog]")?.addEventListener("click", closeDialog);
    dialog.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            event.preventDefault();
            closeDialog();
        }
    });

    choices.querySelector('[data-game-mode="solo"]')?.addEventListener("click", () => {
        beginMatch({ enabled: false, humanTeam: "WHITE" });
    });
    choices.querySelector('[data-game-mode="ai"]')?.addEventListener("click", () => {
        choices.hidden = true;
        settings.hidden = false;
        updateDescription();
        levelSelect.focus();
    });

    function updateDescription() {
        description.textContent = levelDescriptions[levelSelect.value] || levelDescriptions.casual;
    }
    levelSelect.addEventListener("change", updateDescription);
    backButton?.addEventListener("click", () => {
        settings.hidden = true;
        choices.hidden = false;
        choices.querySelector('[data-game-mode="ai"]')?.focus();
    });

    settings.addEventListener("submit", event => {
        event.preventDefault();
        const humanTeam = settings.querySelector('input[name="new-game-human-side"]:checked')?.value || "WHITE";
        beginMatch({ enabled: true, level: levelSelect.value, humanTeam });
    });

    updateDescription();
})();
