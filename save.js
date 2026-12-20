(() => {
    "use strict";

    const SAVE_KEY = "NULLFIELD_SAVE_V1";
    const saveButton = document.getElementById("save-game-button");

    function readSave() {
        try {
            const raw = window.localStorage.getItem(SAVE_KEY);
            if (!raw) return null;
            const record = JSON.parse(raw);
            return record?.version === 1 && record.state && typeof record.state === "object" ? record : null;
        } catch (error) {
            return null;
        }
    }

    function hasSave() {
        return Boolean(readSave());
    }

    function getSavedLabel() {
        const record = readSave();
        if (!record?.savedAt) return "Saved game available";
        const date = new Date(record.savedAt);
        if (Number.isNaN(date.getTime())) return "Saved game available";
        return `Saved ${date.toLocaleString()}`;
    }

    function save() {
        if (!window.NULLFIELD?.getState) return { ok: false, message: "Game state is unavailable." };
        const record = {
            version: 1,
            savedAt: new Date().toISOString(),
            state: window.NULLFIELD.getState()
        };
        try {
            window.localStorage.setItem(SAVE_KEY, JSON.stringify(record));
            saveButton?.classList.remove("is-error");
            saveButton?.classList.add("is-saved");
            if (saveButton) {
                saveButton.innerHTML = '<span aria-hidden="true">✓</span> SAVED';
                saveButton.title = "Game saved. Click to save again.";
                saveButton.setAttribute("aria-label", "Game saved. Click to save again.");
            }
            window.dispatchEvent(new CustomEvent("nullfield:savechange", { detail: { available: true, savedAt: record.savedAt } }));
            window.setTimeout(() => {
                if (!saveButton) return;
                saveButton.classList.remove("is-saved");
                saveButton.innerHTML = '<span aria-hidden="true">▣</span> SAVE';
                saveButton.title = "Save game";
                saveButton.setAttribute("aria-label", "Save game");
            }, 1800);
            return { ok: true, savedAt: record.savedAt };
        } catch (error) {
            saveButton?.classList.add("is-error");
            if (saveButton) {
                saveButton.title = "Save could not be written in this browser context.";
                saveButton.setAttribute("aria-label", "Save failed");
            }
            return { ok: false, message: "Save storage is unavailable in this browser context." };
        }
    }

    function load() {
        const record = readSave();
        if (!record) return { ok: false, message: "No valid saved game was found." };
        if (!window.NULLFIELD?.loadState?.(record.state)) {
            return { ok: false, message: "This saved game is not compatible with the current game." };
        }
        return { ok: true, savedAt: record.savedAt };
    }

    saveButton?.addEventListener("click", () => {
        const result = save();
        if (!result.ok) window.alert(result.message);
    });

    window.NULLFIELD_SAVE = { save, load, hasSave, getSavedLabel };
})();
