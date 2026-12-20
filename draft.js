/* NULLFIELD's five-unit pools rotate after four completed turns per team. */
(() => {
    "use strict";

    const TEAMS = ["WHITE", "BLACK"];
    const POOL_SIZE = 5;
    const TURNS_PER_POOL = 4;
    const pieces = Object.values(window.NULLFIELD_PIECES || {});
    const regularPieces = pieces.filter(piece => !piece.special);
    const pieceById = new Map(pieces.map(piece => [piece.id, piece]));
    const modal = document.getElementById("draft-modal");
    const teamsHost = document.getElementById("draft-modal-teams");
    const title = document.getElementById("draft-modal-title");
    const kicker = document.getElementById("draft-modal-kicker");
    const description = document.getElementById("draft-modal-description");
    const status = document.getElementById("draft-modal-status");
    const whiteNote = document.getElementById("white-draft-note");
    const blackNote = document.getElementById("black-draft-note");
    const enterButton = document.getElementById("draft-modal-enter");
    let hideTimer = 0;

    if (!modal || !teamsHost || !window.NULLFIELD) return;

    const state = {
        version: 2,
        pools: { WHITE: [], BLACK: [] },
        turns: { WHITE: 0, BLACK: 0 },
        cycles: { WHITE: 1, BLACK: 1 },
        lastRefreshed: null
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
        for (const team of TEAMS) {
            state.pools[team] = drawPool();
            state.turns[team] = 0;
            state.cycles[team] = 1;
        }
        state.lastRefreshed = null;
        refreshUI();
    }

    function isAllowed(team, pieceId) {
        const piece = pieceById.get(pieceId);
        return Boolean(piece && (piece.special || state.pools[team]?.includes(pieceId)));
    }

    function turnsRemaining(team) {
        return Math.max(0, TURNS_PER_POOL - (state.turns[team] || 0));
    }

    function noteFor(team) {
        const remaining = turnsRemaining(team);
        return `DRAFT ${String(state.cycles[team]).padStart(2, "0")} · ${remaining} ${remaining === 1 ? "TURN" : "TURNS"} LEFT`;
    }

    function refreshUI() {
        if (whiteNote) whiteNote.textContent = noteFor("WHITE");
        if (blackNote) blackNote.textContent = noteFor("BLACK");
        window.NULLFIELD?.refreshDraftUI?.();
        if (!modal.hidden) renderModal();
    }

    function makePieceCard(team, piece) {
        const card = document.createElement("article");
        card.className = "draft-piece-card";
        const portrait = document.createElement("div");
        portrait.className = "draft-piece-portrait";
        const image = document.createElement("img");
        image.src = piece.images?.[team] || "";
        image.alt = "";
        image.loading = "lazy";
        portrait.appendChild(image);

        const copy = document.createElement("div");
        copy.className = "draft-piece-copy";
        const name = document.createElement("strong");
        name.textContent = piece.name;
        const cost = document.createElement("span");
        cost.textContent = `COST ${piece.cost}`;
        copy.append(name, cost);
        card.append(portrait, copy);
        return card;
    }

    function renderModal() {
        const game = window.NULLFIELD.getState();
        teamsHost.replaceChildren();
        for (const team of TEAMS) {
            const section = document.createElement("section");
            section.className = `draft-team-card draft-team-${team.toLowerCase()}`;
            const header = document.createElement("header");
            const label = document.createElement("div");
            label.className = "draft-team-label";
            const name = document.createElement("strong");
            name.textContent = team;
            const cycle = document.createElement("span");
            cycle.textContent = `CYCLE ${String(state.cycles[team]).padStart(2, "0")}`;
            const timing = document.createElement("span");
            timing.className = "draft-team-timing";
            timing.textContent = noteFor(team);
            label.append(name, cycle);
            header.append(label, timing);

            const cards = document.createElement("div");
            cards.className = "draft-piece-grid";
            for (const pieceId of state.pools[team]) {
                const piece = pieceById.get(pieceId);
                if (piece) cards.appendChild(makePieceCard(team, piece));
            }
            section.append(header, cards);
            teamsHost.appendChild(section);
        }

        if (state.lastRefreshed) {
            kicker.textContent = `${state.lastRefreshed} POOL UPDATED`;
            title.textContent = "A NEW FIELD";
            description.textContent = `Five units were drawn for ${state.lastRefreshed}. Its new pool lasts for four of that team's turns.`;
        } else {
            kicker.textContent = "MATCH INITIALIZATION";
            title.textContent = "FIELD DRAFT";
            description.textContent = "Five random units for each side. Use only these units for four of your own turns.";
        }

        enterButton.disabled = game.phase === "GAME_OVER";
        status.textContent = game.phase === "GAME_OVER"
            ? "This match has ended. Restart to draw new pools."
            : `${game.currentTurn} starts with ${game.coins[game.currentTurn]} coins. Barrier and C. Miner are always available.`;
    }

    function showModal() {
        window.clearTimeout(hideTimer);
        renderModal();
        modal.hidden = false;
        requestAnimationFrame(() => {
            modal.classList.add("is-visible");
            enterButton.focus({ preventScroll: true });
        });
    }

    function hideModal() {
        modal.classList.remove("is-visible");
        state.lastRefreshed = null;
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => { modal.hidden = true; }, 170);
    }

    function refreshPool(team) {
        state.pools[team] = drawPool();
        state.turns[team] = 0;
        state.cycles[team] += 1;
        state.lastRefreshed = team;
        refreshUI();
        showModal();
    }

    function loadState(saved) {
        if (!saved || ![1, 2].includes(saved.version) || !saved.pools || !saved.turns || !saved.cycles) {
            makeFreshDraft();
            return;
        }
        for (const team of TEAMS) {
            const savedPool = Array.isArray(saved.pools[team]) ? saved.pools[team] : [];
            const validPool = [...new Set(savedPool)].filter(id => regularPieces.some(piece => piece.id === id)).slice(0, POOL_SIZE);
            state.pools[team] = validPool.length === POOL_SIZE ? validPool : drawPool();
            state.turns[team] = Number.isInteger(saved.turns[team]) ? Math.max(0, Math.min(TURNS_PER_POOL - 1, saved.turns[team])) : 0;
            state.cycles[team] = Number.isInteger(saved.cycles[team]) ? Math.max(1, saved.cycles[team]) : 1;
        }
        state.lastRefreshed = TEAMS.includes(saved.lastRefreshed) ? saved.lastRefreshed : null;
        refreshUI();
    }

    function getState() {
        return {
            version: state.version,
            pools: { WHITE: state.pools.WHITE.slice(), BLACK: state.pools.BLACK.slice() },
            turns: { ...state.turns },
            cycles: { ...state.cycles },
            lastRefreshed: state.lastRefreshed
        };
    }

    window.NULLFIELD_DRAFT = { isAllowed, getState, loadState, refreshUI };
    enterButton.addEventListener("click", hideModal);
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !modal.hidden) hideModal();
    });
    document.addEventListener("nullfield:reset", makeFreshDraft);
    document.addEventListener("nullfield:menu-new-game", showModal);
    document.addEventListener("nullfield:menu-continue", showModal);
    window.addEventListener("nullfield:turnchange", event => {
        const team = event.detail?.incomeTeam;
        if (!TEAMS.includes(team)) return;
        state.turns[team] += 1;
        if (state.turns[team] >= TURNS_PER_POOL) refreshPool(team);
        else refreshUI();
    });
    window.addEventListener("nullfield:loaded", () => {
        if (window.NULLFIELD.getState().phase !== "GAME_OVER") hideModal();
        refreshUI();
    });
    makeFreshDraft();
})();
