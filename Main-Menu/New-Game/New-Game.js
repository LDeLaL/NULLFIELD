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
        beginner: "Plays mostly by immediate opportunities. Often misses threats, spends coins quickly, and rarely plans around support units or abilities.",
        novice: "Recognizes basic captures and danger. Starts protecting weak units and makes simple choices about when to summon or save coins.",
        casual: "Considers unit roles and the next turn more often. Sometimes invests in C. Miner, avoids obvious danger, and uses a few strong abilities.",
        tactical: "Uses more piece-specific attack patterns, checks retaliation, chooses useful tactical abilities, and begins protecting its economy deliberately.",
        strategic: "Plans its coin spending, invests in C. Miner when the payoff is worthwhile, builds a balanced team, and looks for multi-unit combinations.",
        expert: "Compares attacks, safe moves, summons, and tactical abilities together. Preserves coins for valuable units and abilities and actively protects important pieces.",
        null: "Full strategy enabled: evaluates every unit's movement and attack rules, tactical abilities, C. Miner income, coin reserves, team synergy, captures, and counterattacks with the most consistent decisions."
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
