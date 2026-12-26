(() => {
    "use strict";

    const SAVE_KEY = "NULLFIELD_SAVE_SLOTS_V2";
    const LEGACY_SAVE_KEY = "NULLFIELD_SAVE_V1";
    const saveButton = document.getElementById("save-game-button");

    function normalizeSave(record, fallbackId = null) {
        if (!record || typeof record !== "object" || !record.state || typeof record.state !== "object") return null;
        return {
            id: String(record.id || fallbackId || ""),
            name: String(record.name || ""),
            version: 1,
            savedAt: String(record.savedAt || ""),
            state: record.state
        };
    }

    function readSaves() {
        try {
            const rawSlots = window.localStorage.getItem(SAVE_KEY);
            if (rawSlots !== null) {
                const slots = JSON.parse(rawSlots);
                return Array.isArray(slots)
                    ? slots.map(record => normalizeSave(record)).filter(record => record?.id)
                        .sort((left, right) => new Date(right.savedAt).getTime() - new Date(left.savedAt).getTime())
                    : [];
            }

            // Keep a save created by the previous single-slot version available.
            const legacyRaw = window.localStorage.getItem(LEGACY_SAVE_KEY);
            if (!legacyRaw) return [];
            const legacy = normalizeSave(JSON.parse(legacyRaw), "legacy-save");
            if (!legacy) return [];
            legacy.name = "PREVIOUS SAVE";
            return [legacy];
        } catch (error) {
            return [];
        }
    }

    function writeSaves(saves) {
        try {
            window.localStorage.setItem(SAVE_KEY, JSON.stringify(saves));
            return true;
        } catch (error) {
            return false;
        }
    }

    function dispatchChange() {
        window.dispatchEvent(new CustomEvent("nullfield:savechange", { detail: { count: readSaves().length } }));
    }

    function getSaves() {
        return readSaves().map(save => ({ ...save }));
    }

    function hasSave() {
        return readSaves().length > 0;
    }

    function getSavedLabel() {
        const count = readSaves().length;
        return count ? `${count} saved ${count === 1 ? "match" : "matches"}` : "No saved games yet";
    }

    function save() {
        if (!window.NULLFIELD?.getState) return { ok: false, message: "Game state is unavailable." };
        const now = new Date();
        const record = {
            id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
            name: `SAVE · ${now.toLocaleString()}`,
            version: 1,
            savedAt: now.toISOString(),
            state: window.NULLFIELD.getSaveState?.() || window.NULLFIELD.getState()
        };
        const saves = readSaves();
        saves.unshift(record);
        if (!writeSaves(saves)) {
            saveButton?.classList.add("is-error");
            if (saveButton) {
                saveButton.title = "Save could not be written in this browser context.";
                saveButton.setAttribute("aria-label", "Save failed");
            }
            return { ok: false, message: "Save storage is unavailable in this browser context." };
        }

        saveButton?.classList.remove("is-error");
        saveButton?.classList.add("is-saved");
        if (saveButton) {
            saveButton.innerHTML = '<span aria-hidden="true">✓</span> SAVED';
            saveButton.title = "A new save slot was created.";
            saveButton.setAttribute("aria-label", "Game saved as a new slot");
        }
        dispatchChange();
        window.setTimeout(() => {
            if (!saveButton) return;
            saveButton.classList.remove("is-saved");
            saveButton.innerHTML = '<span aria-hidden="true">▣</span> SAVE';
            saveButton.title = "Save game as a new slot";
            saveButton.setAttribute("aria-label", "Save game as a new slot");
        }, 1800);
        return { ok: true, id: record.id, savedAt: record.savedAt };
    }

    function load(id = null) {
        const saves = readSaves();
        const record = id ? saves.find(save => save.id === id) : saves[0];
        if (!record) return { ok: false, message: "No valid saved game was found." };
        if (!window.NULLFIELD?.loadState?.(record.state)) {
            return { ok: false, message: "This saved game is not compatible with the current game." };
        }
        return { ok: true, id: record.id, savedAt: record.savedAt };
    }

    function deleteSave(id) {
        const saves = readSaves();
        const remaining = saves.filter(save => save.id !== id);
        if (remaining.length === saves.length) return { ok: false, message: "That save could not be found." };
        if (!writeSaves(remaining)) return { ok: false, message: "Save storage is unavailable in this browser context." };
        dispatchChange();
        return { ok: true, remaining: remaining.length };
    }

    saveButton?.addEventListener("click", () => {
        const result = save();
        if (!result.ok) window.alert(result.message);
    });

    window.NULLFIELD_SAVE = { save, load, deleteSave, getSaves, hasSave, getSavedLabel };
})();
