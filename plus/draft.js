/* NULLFIELD's shared five-unit draft rotates after BLACK completes four turns. */
(() => {
    "use strict";

    const TEAMS = ["WHITE", "BLACK"];
    const POOL_SIZE = 5;
    const BLACK_TURNS_PER_POOL = 4;
    const ALERT_DURATION = 3400;
    const pieces = Object.values(window.NULLFIELD_PIECES || {});
    const regularPieces = pieces.filter(piece => !piece.special);
    const pieceById = new Map(pieces.map(piece => [piece.id, piece]));
    const notes = {
        WHITE: document.getElementById("white-draft-note"),
        BLACK: document.getElementById("black-draft-note")
    };
    const alerts = {
        WHITE: document.getElementById("white-draft-alert"),
        BLACK: document.getElementById("black-draft-alert")
    };
    const alertTimers = { WHITE: 0, BLACK: 0 };
    const alertHideTimers = { WHITE: 0, BLACK: 0 };

    if (!window.NULLFIELD) return;

    const state = {
        version: 3,
        pools: { WHITE: [], BLACK: [] },
        blackTurns: 0,
        cycle: 1
    };

    function drawPool() {
        const shuffled = regularPieces.slice();
        for (let index = shuffled.length - 1; index > 0; index -= 1) {
            const target = Math.floor(Math.random() * (index + 1));
            [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
        }
        return shuffled.slice(0, Math.min(POOL_SIZE, shuffled.length)).map(piece => piece.id);
    }

    function makeFreshDraft() {
        for (const team of TEAMS) state.pools[team] = drawPool();
        state.blackTurns = 0;
        state.cycle = 1;
        clearAlerts();
        refreshUI();
    }

    function isAllowed(team, pieceId) {
        const piece = pieceById.get(pieceId);
        return Boolean(piece && (piece.special || state.pools[team]?.includes(pieceId)));
    }

    function noteFor() {
        return `CYCLE ${String(state.cycle).padStart(2, "0")} · BLACK TURNS ${state.blackTurns}/${BLACK_TURNS_PER_POOL}`;
    }

    function refreshUI() {
        for (const team of TEAMS) {
            if (notes[team]) notes[team].textContent = noteFor();
        }
        window.NULLFIELD?.refreshDraftUI?.();
    }

    function clearAlerts() {
        for (const team of TEAMS) {
            window.clearTimeout(alertTimers[team]);
            window.clearTimeout(alertHideTimers[team]);
            const alert = alerts[team];
            if (!alert) continue;
            alert.classList.remove("is-visible");
            alert.hidden = true;
            alert.replaceChildren();
        }
    }

    function showRefreshAlert(team) {
        const alert = alerts[team];
        if (!alert) return;

        window.clearTimeout(alertTimers[team]);
        window.clearTimeout(alertHideTimers[team]);
        alert.replaceChildren();

        const marker = document.createElement("span");
        marker.className = "draft-refresh-alert-marker";
        marker.textContent = "FIELD UPDATED";
        const heading = document.createElement("strong");
        heading.textContent = `${team} · NEW FIVE UNITS`;
        const detail = document.createElement("small");
        detail.textContent = "BLACK'S 4TH TURN COMPLETED";
        alert.append(marker, heading, detail);
        alert.hidden = false;
        alert.classList.remove("is-visible");
        requestAnimationFrame(() => alert.classList.add("is-visible"));

        alertTimers[team] = window.setTimeout(() => {
            alert.classList.remove("is-visible");
            alertHideTimers[team] = window.setTimeout(() => {
                alert.hidden = true;
            }, 260);
        }, ALERT_DURATION);
    }

    function refreshPools() {
        for (const team of TEAMS) state.pools[team] = drawPool();
        state.blackTurns = 0;
        state.cycle += 1;
        refreshUI();
        for (const team of TEAMS) showRefreshAlert(team);
        window.dispatchEvent(new CustomEvent("nullfield:draftrefresh", {
            detail: { cycle: state.cycle, completedBlackTurns: BLACK_TURNS_PER_POOL }
        }));
    }

    function loadState(saved) {
        if (!saved || ![1, 2, 3].includes(saved.version) || !saved.pools) {
            makeFreshDraft();
            return;
        }

        for (const team of TEAMS) {
            const savedPool = Array.isArray(saved.pools[team]) ? saved.pools[team] : [];
            const validPool = [...new Set(savedPool)]
                .filter(id => regularPieces.some(piece => piece.id === id))
                .slice(0, POOL_SIZE);
            state.pools[team] = validPool.length === POOL_SIZE ? validPool : drawPool();
        }

        // Older saves counted each team's turns separately. Continue from BLACK's
        // counter so the next shared refresh still happens at the correct boundary.
        const legacyBlackTurns = Number.isInteger(saved.turns?.BLACK) ? saved.turns.BLACK : 0;
        const savedBlackTurns = Number.isInteger(saved.blackTurns) ? saved.blackTurns : legacyBlackTurns;
        state.blackTurns = Math.max(0, Math.min(BLACK_TURNS_PER_POOL - 1, savedBlackTurns));
        const legacyCycle = Number.isInteger(saved.cycles?.BLACK) ? saved.cycles.BLACK : 1;
        const savedCycle = Number.isInteger(saved.cycle) ? saved.cycle : legacyCycle;
        state.cycle = Math.max(1, savedCycle);
        clearAlerts();
        refreshUI();
    }

    function getState() {
        return {
            version: state.version,
            pools: { WHITE: state.pools.WHITE.slice(), BLACK: state.pools.BLACK.slice() },
            blackTurns: state.blackTurns,
            cycle: state.cycle,
            // Keep legacy-shaped fields so older save readers can still inspect the draft.
            turns: { WHITE: state.blackTurns, BLACK: state.blackTurns },
            cycles: { WHITE: state.cycle, BLACK: state.cycle }
        };
    }

    window.NULLFIELD_DRAFT = { isAllowed, getState, loadState, refreshUI };
    document.addEventListener("nullfield:reset", makeFreshDraft);
    window.addEventListener("nullfield:turnchange", event => {
        if (event.detail?.incomeTeam !== "BLACK") return;
        state.blackTurns += 1;
        if (state.blackTurns >= BLACK_TURNS_PER_POOL) refreshPools();
        else refreshUI();
    });
    window.addEventListener("nullfield:loaded", () => {
        clearAlerts();
        refreshUI();
    });

    makeFreshDraft();
})();
