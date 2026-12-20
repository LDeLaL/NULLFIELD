(() => {
    "use strict";

    const button = document.getElementById("continue-button");
    const status = document.getElementById("continue-status");
    const list = document.getElementById("saved-games-list");
    const countLabel = document.getElementById("saved-games-count");
    if (!button || !status || !list) return;

    function getSaveLabel(save) {
        const date = new Date(save.savedAt);
        return Number.isNaN(date.getTime()) ? "Saved game" : date.toLocaleString();
    }

    function refreshButton() {
        const count = window.NULLFIELD_SAVE?.getSaves().length || 0;
        status.textContent = count === 0 ? "Browse your saved games" : `${count} saved ${count === 1 ? "match" : "matches"}`;
        button.disabled = false;
        button.setAttribute("aria-label", count ? `Continue: browse ${count} saved games` : "Continue: open the saved games list");
    }

    function makeCard(save, index) {
        const card = document.createElement("article");
        card.className = "saved-game-card";

        const copy = document.createElement("div");
        copy.className = "saved-game-copy";
        const title = document.createElement("h3");
        title.className = "saved-game-title";
        title.textContent = save.name || `SAVE SLOT ${String(index + 1).padStart(2, "0")}`;
        const date = document.createElement("p");
        date.className = "saved-game-date";
        date.textContent = getSaveLabel(save);
        const summary = document.createElement("p");
        summary.className = "saved-game-summary";
        const state = save.state || {};
        const whiteCount = (state.units || []).filter(unit => unit.team === "WHITE").length;
        const blackCount = (state.units || []).filter(unit => unit.team === "BLACK").length;
        const phase = state.phase === "SETUP" ? "DEPLOYMENT" : state.phase === "GAME_OVER" ? "GAME OVER" : "MATCH";
        summary.textContent = `${state.currentTurn || "WHITE"} · ${phase} · WHITE ${whiteCount} / BLACK ${blackCount} UNITS`;
        copy.append(title, date, summary);

        const actions = document.createElement("div");
        actions.className = "saved-game-actions";
        const loadButton = document.createElement("button");
        loadButton.type = "button";
        loadButton.textContent = "LOAD";
        loadButton.setAttribute("aria-label", `Load ${title.textContent}`);
        loadButton.addEventListener("click", () => {
            const result = window.NULLFIELD_SAVE?.load(save.id);
            if (!result?.ok) {
                summary.textContent = result?.message || "Unable to load this save.";
                return;
            }
            document.dispatchEvent(new CustomEvent("nullfield:menu-continue"));
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "saved-game-delete";
        deleteButton.textContent = "DELETE";
        deleteButton.setAttribute("aria-label", `Delete ${title.textContent}`);
        deleteButton.addEventListener("click", () => {
            const result = window.NULLFIELD_SAVE?.deleteSave(save.id);
            if (!result?.ok) {
                summary.textContent = result?.message || "Unable to delete this save.";
                return;
            }
            render();
        });
        actions.append(loadButton, deleteButton);
        card.append(copy, actions);
        return card;
    }

    function render() {
        const saves = window.NULLFIELD_SAVE?.getSaves() || [];
        list.replaceChildren();
        if (countLabel) countLabel.textContent = `${saves.length} ${saves.length === 1 ? "SAVE" : "SAVES"}`;
        if (saves.length === 0) {
            const empty = document.createElement("div");
            empty.className = "saved-games-empty";
            const heading = document.createElement("strong");
            heading.textContent = "NO SAVED MATCHES";
            const message = document.createElement("span");
            message.textContent = "Start a game and use SAVE at any point. Each save will appear here as a separate match.";
            empty.append(heading, message);
            list.appendChild(empty);
        } else {
            saves.forEach((save, index) => list.appendChild(makeCard(save, index)));
        }
        refreshButton();
    }

    button.addEventListener("click", () => {
        render();
        document.dispatchEvent(new CustomEvent("nullfield:menu-saves"));
    });

    window.addEventListener("nullfield:savechange", render);
    window.addEventListener("storage", render);
    window.NULLFIELD_CONTINUE = { show: render };
    render();
})();
