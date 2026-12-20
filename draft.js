/* NULLFIELD rotating unit draft and 5-coin priority deployment. */
(() => {
    "use strict";

    const TEAMS = ["WHITE", "BLACK"];
    const DRAFT_SIZE = 5;
    const TURNS_PER_DRAFT = 4;
    const PRIORITY_COST = 5;
    const pieces = Object.values(window.NULLFIELD_PIECES || {});
    const regularPieces = pieces.filter(piece => !piece.special);
    const byId = new Map(pieces.map(piece => [piece.id, piece]));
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
        version: 1,
        pools: { WHITE: [], BLACK: [] },
        turns: { WHITE: 0, BLACK: 0 },
        cycles: { WHITE: 1, BLACK: 1 },
        priorityAvailable: { WHITE: true, BLACK: true },
        lastRefreshed: null
    };

    function samplePool() {
        const shuffled = regularPieces.slice();
        for (let index = shuffled.length - 1; index > 0; index -= 1) {
            const swapIndex = Math.floor(Math.random() * (index + 1));
            [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
        }
        return shuffled.slice(0, Math.min(DRAFT_SIZE, shuffled.length)).map(piece => piece.id);
    }

    function makeFreshDraft() {
        for (const team of TEAMS) {
            state.pools[team] = samplePool();
            state.turns[team] = 0;
            state.cycles[team] = 1;
            state.priorityAvailable[team] = true;
        }
        state.lastRefreshed = null;
        refreshUI();
    }

    function isAllowed(team, pieceId) {
        const piece = byId.get(pieceId);
        return Boolean(piece && (piece.special || state.pools[team]?.includes(pieceId)));
    }

    function canPriorityPick(team, pieceId) {
        const game = window.NULLFIELD?.getState?.();
        return Boolean(game && team === game.currentTurn && game.phase !== "GAME_OVER" && !game.cheatEnabled &&
            state.priorityAvailable[team] && state.turns[team] === 0 && !byId.get(pieceId)?.special && isAllowed(team, pieceId) &&
            game.coins[team] >= PRIORITY_COST);
    }

    function markPriorityUsed(team) {
        if (!TEAMS.includes(team)) return;
        state.priorityAvailable[team] = false;
        refreshUI();
    }

    function noteFor(team) {
        const completed = state.turns[team] || 0;
        const remaining = Math.max(0, TURNS_PER_DRAFT - completed);
        return `DRAFT ${String(state.cycles[team]).padStart(2, "0")} · ${remaining} ${remaining === 1 ? "TURN" : "TURNS"} LEFT`;
    }

    function refreshUI() {
        if (whiteNote) whiteNote.textContent = noteFor("WHITE");
        if (blackNote) blackNote.textContent = noteFor("BLACK");
        window.NULLFIELD?.refreshDraftUI?.();
        if (!modal.hidden) renderModal();
    }

    function makePieceCard(team, piece) {
        const current = window.NULLFIELD.getState();
        const canPick = canPriorityPick(team, piece.id);
        const waiting = current.currentTurn !== team || current.phase === "GAME_OVER";
        const card = document.createElement("article");
        card.className = `draft-piece-card${canPick ? " is-pickable" : ""}`;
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
        const details = document.createElement("span");
        details.textContent = `COST ${piece.cost} · HP ${piece.health} · ATK ${piece.attack}`;
        copy.append(name, details);

        const pick = document.createElement("button");
        pick.type = "button";
        pick.className = "draft-pick-button";
        pick.disabled = !canPick;
        pick.textContent = state.priorityAvailable[team]
            ? waiting ? "ON TURN" : current.coins[team] < PRIORITY_COST ? "NEED 5 COINS" : "DEPLOY · 5"
            : "USED";
        pick.setAttribute("aria-label", `${team}: deploy ${piece.name} first for 5 coins`);
        pick.addEventListener("click", () => {
            if (!canPriorityPick(team, piece.id)) return;
            const started = window.NULLFIELD.beginPrioritySummon(piece.id, team);
            if (started) hideModal();
        });
        card.append(portrait, copy, pick);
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
            label.append(name, cycle);
            const timing = document.createElement("span");
            timing.className = "draft-team-timing";
            timing.textContent = noteFor(team);
            header.append(label, timing);

            const cards = document.createElement("div");
            cards.className = "draft-piece-grid";
            for (const pieceId of state.pools[team]) {
                const piece = byId.get(pieceId);
                if (piece) cards.appendChild(makePieceCard(team, piece));
            }
            section.append(header, cards);
            teamsHost.appendChild(section);
        }

        if (state.lastRefreshed) {
            kicker.textContent = `${state.lastRefreshed} DRAFT ROTATED`;
            title.textContent = "THE FIELD SHIFTS";
            description.textContent = `${state.lastRefreshed} has received five new units. Each side keeps its own pool for four completed turns.`;
        } else {
            kicker.textContent = "MATCH INITIALIZATION";
            title.textContent = "THE FIRST DRAFT";
            description.textContent = "Each side receives five units for the next four turns. Barrier and C. Miner remain available at all times.";
        }

        const canAct = game.phase !== "GAME_OVER";
        enterButton.disabled = !canAct;
        status.textContent = game.phase === "SETUP"
            ? `${game.currentTurn} deploys first. Its first summon can use the 5-coin pick, or enter the field and choose later.`
            : game.phase === "GAME_OVER"
                ? "This match has ended. Restart to begin a fresh draft."
                : `${game.currentTurn} is active. The first summon of this draft cycle costs 5 coins total.`;
    }

    function showModal() {
        window.clearTimeout(hideTimer);
        renderModal();
        modal.hidden = false;
        requestAnimationFrame(() => modal.classList.add("is-visible"));
        enterButton.focus({ preventScroll: true });
    }

    function hideModal() {
        modal.classList.remove("is-visible");
        state.lastRefreshed = null;
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => { modal.hidden = true; }, 190);
    }

    function refreshTeam(team) {
        state.pools[team] = samplePool();
        state.turns[team] = 0;
        state.cycles[team] += 1;
        state.priorityAvailable[team] = true;
        state.lastRefreshed = team;
        refreshUI();
        showModal();
    }

    function loadState(saved) {
        if (!saved || saved.version !== 1 || !saved.pools || !saved.turns || !saved.cycles) {
            makeFreshDraft();
            return;
        }
        for (const team of TEAMS) {
            const pool = Array.isArray(saved.pools[team]) ? saved.pools[team] : [];
            const validPool = [...new Set(pool)].filter(id => regularPieces.some(piece => piece.id === id)).slice(0, DRAFT_SIZE);
            state.pools[team] = validPool.length === DRAFT_SIZE ? validPool : samplePool();
            state.turns[team] = Number.isInteger(saved.turns[team]) ? Math.max(0, Math.min(TURNS_PER_DRAFT - 1, saved.turns[team])) : 0;
            state.cycles[team] = Number.isInteger(saved.cycles[team]) ? Math.max(1, saved.cycles[team]) : 1;
            state.priorityAvailable[team] = saved.priorityAvailable?.[team] !== false;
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
            priorityAvailable: { ...state.priorityAvailable },
            lastRefreshed: state.lastRefreshed
        };
    }

    window.NULLFIELD_DRAFT = { isAllowed, canPriorityPick, markPriorityUsed, getState, loadState, refreshUI };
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
        if (state.turns[team] >= TURNS_PER_DRAFT) refreshTeam(team);
        else {
            state.priorityAvailable[team] = false;
            refreshUI();
        }
    });
    window.addEventListener("nullfield:loaded", () => {
        if (window.NULLFIELD.getState().phase !== "GAME_OVER") hideModal();
        refreshUI();
    });
    makeFreshDraft();
})();
