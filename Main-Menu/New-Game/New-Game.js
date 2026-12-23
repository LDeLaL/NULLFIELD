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
        beginner: "Notices immediate danger and obvious attacks, but often overlooks distant threats, support positions, and longer plans.",
        novice: "Starts keeping vulnerable units safer, spots basic attack lanes, and takes clear chances when an enemy leaves an opening.",
        casual: "Balances safe positioning with useful attacks, protects C. Miner and support pieces, and begins reading the shape of the whole board.",
        tactical: "Checks likely retaliation, reinforces threatened allies, uses piece-specific abilities, and attacks quickly when the opponent's formation loosens.",
        strategic: "Reads unit relationships and barrier lanes, plans coin spending, protects valuable pieces, and prepares counterattacks several actions ahead.",
        expert: "Compares defensive formations, enemy threats, attack opportunities, summons, and tactical abilities while adapting to changes across the board.",
        null: "Highest-level field awareness: continuously evaluates threats, ally coverage, barrier routes, vulnerable targets, counterattacks, economy, and tactical openings before choosing a move."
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
