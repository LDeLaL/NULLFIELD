/* NULLFIELD computer opponent. The engine exposes legal actions so the AI uses
   the same movement, capture, summon, and turn rules as a human player. */
(() => {
    "use strict";

    const LEVELS = ["beginner", "novice", "casual", "tactical", "strategic", "expert", "null"];
    const NAMES = {
        beginner: "Beginner",
        novice: "Novice",
        casual: "Casual",
        tactical: "Tactical",
        strategic: "Strategic",
        expert: "Expert",
        null: "NULL"
    };
    const PROFILES = {
        beginner: { noise: 8, danger: 0.06, plan: 0.05, abilityThreshold: Infinity, think: 360, randomness: 0.82 },
        novice: { noise: 4.4, danger: 0.34, plan: 0.2, abilityThreshold: Infinity, think: 420, randomness: 0.48 },
        casual: { noise: 2.2, danger: 0.75, plan: 0.55, abilityThreshold: 13, think: 520, randomness: 0.25 },
        tactical: { noise: 1.3, danger: 1.05, plan: 0.95, abilityThreshold: 5.5, think: 620, randomness: 0.13 },
        strategic: { noise: 0.8, danger: 1.32, plan: 1.25, abilityThreshold: 4.5, think: 700, randomness: 0.08 },
        expert: { noise: 0.38, danger: 1.62, plan: 1.55, abilityThreshold: 3.8, think: 790, randomness: 0.035 },
        null: { noise: 0.12, danger: 1.9, plan: 1.9, abilityThreshold: 3, think: 880, randomness: 0.01 }
    };
    const PIECE_VALUE = {
        inn: 1.5, barrier: 0.7, oert: 3.2, raes: 4, kilikal: 4.7, y: 3.7,
        pifer: 5.2, alipadra: 6.7, cminer: 5.6, lumin: 6.2, chromemac: 7.2,
        fipler: 7.5, lagaxy: 9, projectq: 10
    };
    const MAX_AI_TURN_TIME_MS = 100_000;

    let config = { enabled: false, level: "casual", humanTeam: "WHITE", aiTeam: "BLACK" };
    let timer = null;
    let busy = false;
    let turnStartedAt = null;

    const api = () => window.NULLFIELD;
    const currentProfile = () => PROFILES[config.level] || PROFILES.casual;
    const pieceValue = piece => PIECE_VALUE[piece?.pieceId || piece?.id] || 2;
    const otherTeam = team => team === "WHITE" ? "BLACK" : "WHITE";

    function updateBadge() {
        const badge = document.getElementById("ai-turn-badge");
        const state = api()?.getState?.();
        if (!badge) return;
        badge.hidden = !config.enabled || state?.currentTurn !== config.aiTeam || state?.phase === "GAME_OVER";
        badge.textContent = config.enabled ? `AI · ${NAMES[config.level].toUpperCase()}` : "AI";
        document.getElementById("game-container")?.toggleAttribute("data-ai-match", config.enabled);
    }

    function configure(next = {}) {
        turnStartedAt = null;
        const humanTeam = next.humanTeam === "BLACK" ? "BLACK" : "WHITE";
        const level = LEVELS.includes(next.level) ? next.level : "casual";
        config = {
            enabled: Boolean(next.enabled),
            level,
            humanTeam,
            aiTeam: otherTeam(humanTeam)
        };
        updateBadge();
        if (config.enabled) schedule();
    }

    function getSaveState() {
        return { enabled: config.enabled, level: config.level, humanTeam: config.humanTeam };
    }

    function loadSaveState(saved) {
        if (!saved || typeof saved !== "object" || saved.enabled !== true) {
            configure({ enabled: false });
            return;
        }
        configure({ enabled: true, level: saved.level, humanTeam: saved.humanTeam });
    }

    function finishTimedOutTurn() {
        turnStartedAt = null;
        const state = api()?.getState?.();
        if (!config.enabled || !state || state.phase === "GAME_OVER" || state.currentTurn !== config.aiTeam) return;
        api().finishAITurn(config.aiTeam);
        updateBadge();
    }

    function schedule() {
        if (!config.enabled || timer !== null || busy) return;
        const state = api()?.getState?.();
        if (!state || state.phase === "GAME_OVER" || state.currentTurn !== config.aiTeam) {
            turnStartedAt = null;
            return;
        }
        if (turnStartedAt === null) turnStartedAt = Date.now();
        const remaining = MAX_AI_TURN_TIME_MS - (Date.now() - turnStartedAt);
        if (remaining <= 0) {
            finishTimedOutTurn();
            return;
        }
        timer = window.setTimeout(() => {
            timer = null;
            takeTurnStep();
        }, Math.min(currentProfile().think, remaining));
    }

    function randomFactor() {
        return (Math.random() - 0.5) * currentProfile().noise;
    }

    function choose(items, scoreFn) {
        if (!items.length) return null;
        const profile = currentProfile();
        const scored = items.map(item => ({ item, score: scoreFn(item) + randomFactor() }));
        if (profile.randomness > 0 && Math.random() < profile.randomness) {
            return scored[Math.floor(Math.random() * scored.length)].item;
        }
        scored.sort((a, b) => b.score - a.score);
        const window = config.level === "beginner" ? 8 : config.level === "novice" ? 5 : config.level === "casual" ? 3 : 1;
        return scored[Math.floor(Math.random() * Math.min(window, scored.length))].item;
    }

    function chooseSetupPiece(options, state) {
        return choose(options, piece => {
            const worth = PIECE_VALUE[piece.id] || 2;
            const costEfficiency = worth / Math.max(1, piece.cost);
            const remaining = state.coins[config.aiTeam] - piece.cost;
            const versatility = piece.special ? 0.2 : 0.55;
            const diversity = state.units.filter(unit => unit.team === config.aiTeam && unit.pieceId === piece.id).length ? -0.7 : 0;
            return worth * 0.45 + costEfficiency * 1.4 + versatility + diversity + Math.min(2, remaining * 0.14);
        });
    }

    function scoreSquare(square, piece, state, setup = false) {
        const side = config.aiTeam;
        const profile = currentProfile();
        const centerDistance = Math.abs(square.col - 9.5) + Math.abs(square.row - 9.5);
        const allies = state.units.filter(unit => unit.team === side);
        const enemies = state.units.filter(unit => unit.team !== side);
        const frontRow = side === "WHITE" ? 10 : 9;
        const distanceFromFront = Math.abs(square.row - frontRow);
        let score = (19 - centerDistance) * 0.13 * profile.plan;
        if (setup) score += Math.max(0, 6 - distanceFromFront) * 0.24;
        if (allies.length) {
            const nearestAlly = Math.min(...allies.map(unit => Math.hypot(unit.row - square.row, unit.col - square.col)));
            score += Math.min(nearestAlly, 5) * 0.17;
            if (nearestAlly < 1.5) score -= 1.1;
        }
        if (enemies.length && !setup) {
            const nearestEnemy = Math.min(...enemies.map(unit => Math.hypot(unit.row - square.row, unit.col - square.col)));
            score += Math.max(0, 9 - nearestEnemy) * 0.15;
        }
        const threats = api().getThreateningUnits(side, square.row, square.col);
        if (threats.length) score -= Math.min(5, threats.reduce((sum, unit) => sum + Math.max(1, Number(unit.attack) || 0), 0)) * profile.danger * 0.65;
        if (piece?.health <= 2 && threats.length) score -= 1.2 * profile.danger;
        return score + randomFactor();
    }

    function summonAt(piece, square, team) {
        const pending = api().getState().pendingSummon;
        if (pending?.pieceId !== piece.id || pending?.team !== team) {
            if (api().beginSummon(piece.id, team) === false) return false;
        }
        return api().performSummon(square.row, square.col);
    }

    function chooseSummon(state) {
        const options = api().getSummonOptions(config.aiTeam);
        const squares = api().getSummonSquares(config.aiTeam);
        if (!options.length || !squares.length) return false;

        const piece = choose(options, option => {
            const allies = state.units.filter(unit => unit.team === config.aiTeam).length;
            const countBonus = allies < 3 ? 3.1 : allies < 6 ? 1.2 : -0.5;
            const affordability = (state.coins[config.aiTeam] - option.cost) * 0.12;
            const repeated = state.units.filter(unit => unit.team === config.aiTeam && unit.pieceId === option.id).length;
            return (PIECE_VALUE[option.id] || 2) - option.cost * 0.24 + countBonus + affordability - repeated * 0.7;
        });
        if (!piece) return false;

        const setup = state.phase === "SETUP";
        const square = choose(squares, candidate => scoreSquare(candidate, piece, state, setup));
        if (!square) return false;
        return summonAt(piece, square, config.aiTeam);
    }

    function scoreMove(action, state) {
        const profile = currentProfile();
        const unit = state.units.find(candidate => candidate.id === action.unitId);
        if (!unit) return -100;
        let score = 0;
        if (action.type === "attack") {
            const target = action.target;
            const damage = Math.max(0, Number(unit.attack) || 0);
            const captured = damage >= Number(target?.health || 1);
            score += Math.min(damage, Number(target?.health || 1)) * 1.65;
            if (captured) score += (PIECE_VALUE[target?.pieceId] || 2) * (1.25 + profile.plan * 0.2) + 1.1;
            if (target?.pieceId === "cminer" && captured) score += 1.6 * profile.plan;
        } else {
            const advancement = unit.team === "WHITE" ? unit.row - action.row : action.row - unit.row;
            score += advancement * 0.14 * profile.plan;
            const newTargets = api().getThreatenedEnemies(unit.id, action.row, action.col);
            score += newTargets.reduce((sum, target) => sum + (PIECE_VALUE[target.pieceId] || 2) * 0.12 + 0.12, 0) * profile.plan;
            const centerDistance = Math.abs(action.col - 9.5) + Math.abs(action.row - 9.5);
            score += Math.max(0, 19 - centerDistance) * 0.08 * profile.plan;
        }

        const threats = api().getThreateningUnits(config.aiTeam, action.row, action.col);
        const damage = threats.map(attacker => Math.max(0, Number(attacker.attack) || 0)).sort((a, b) => b - a);
        const expectedDamage = (damage[0] || 0) + (damage[1] || 0) * 0.35;
        score -= expectedDamage * profile.danger * (0.8 + Math.max(0, 3 - Number(unit.health || 1)) * 0.24);
        if (damage.length && expectedDamage >= unit.health) score -= pieceValue(unit) * profile.danger * 0.85;
        if (action.type === "move" && state.actions.moveCount === 0 && state.actions.summonCount === 0) score += 0.05;
        return score;
    }

    function chooseMove(state) {
        const actions = api().getLegalActions(config.aiTeam);
        return choose(actions, action => scoreMove(action, state));
    }

    function chooseAction(state) {
        const profile = currentProfile();
        const actions = [];
        const move = chooseMove(state);
        if (move) actions.push({ kind: "move", value: scoreMove(move, state), action: move });

        const summonOptions = api().getSummonOptions(config.aiTeam);
        const summonSquares = api().getSummonSquares(config.aiTeam);
        if (summonOptions.length && summonSquares.length) {
            const bestSummon = Math.max(...summonOptions.map(piece => {
                const countBonus = state.units.filter(unit => unit.team === config.aiTeam).length < 4 ? 3 : 0.7;
                return (PIECE_VALUE[piece.id] || 2) - piece.cost * 0.24 + countBonus + (state.coins[config.aiTeam] - piece.cost) * 0.1;
            }));
            actions.push({ kind: "summon", value: bestSummon + 0.6, action: null });
        }

        if (config.level !== "beginner" && config.level !== "novice") {
            const tactical = api().getTacticalOptions(config.aiTeam)
                .filter(option => option.value >= profile.abilityThreshold)
                .map(option => ({ kind: "tactical", value: option.value * (0.58 + profile.plan * 0.2), action: option }));
            actions.push(...tactical);
        }
        return choose(actions, option => option.value) || null;
    }

    function hasAvailablePlayAction(team) {
        if (api().getLegalActions(team).length) return true;
        if (api().getSummonOptions(team).length && api().getSummonSquares(team).length) return true;
        return api().getTacticalOptions(team).length > 0;
    }

    function takeTurnStep() {
        if (!config.enabled || busy) return;
        const state = api()?.getState?.();
        updateBadge();
        if (!state || state.phase === "GAME_OVER" || state.currentTurn !== config.aiTeam) return;
        if (turnStartedAt !== null && Date.now() - turnStartedAt >= MAX_AI_TURN_TIME_MS) {
            finishTimedOutTurn();
            return;
        }

        busy = true;
        try {
            let changed = false;
            if (state.phase === "SETUP") {
                const options = api().getSummonOptions(config.aiTeam);
                if (options.length) {
                    const piece = chooseSetupPiece(options, state);
                    const squares = api().getSummonSquares(config.aiTeam);
                    const square = piece && choose(squares, candidate => scoreSquare(candidate, piece, state, true));
                    if (piece && square) {
                        changed = summonAt(piece, square, config.aiTeam);
                    }
                }
            } else if (state.phase === "PLAY") {
                if (api().resolvePendingAIAbility(config.aiTeam)) {
                    changed = true;
                } else {
                    const choice = chooseAction(state);
                    if (choice?.kind === "move") changed = api().moveOrAttack(choice.action.unitId, choice.action.row, choice.action.col);
                    else if (choice?.kind === "summon") changed = chooseSummon(state);
                    else if (choice?.kind === "tactical" && choice.action) changed = api().performTacticalOption(choice.action);
                }
                const after = api().getState();
                if (!changed && after.currentTurn === config.aiTeam && after.phase === "PLAY" && !hasAvailablePlayAction(config.aiTeam)) {
                    api().endTurn();
                }
            }
        } catch (error) {
            console.error("NULLFIELD AI turn failed:", error);
        } finally {
            busy = false;
        }
        updateBadge();
        schedule();
    }

    ["nullfield:reset", "nullfield:deploymentchange", "nullfield:turnchange", "nullfield:loaded"].forEach(eventName => {
        window.addEventListener(eventName, () => {
            updateBadge();
            schedule();
        });
    });
    window.addEventListener("nullfield:gameover", () => {
        if (timer !== null) window.clearTimeout(timer);
        timer = null;
        turnStartedAt = null;
        updateBadge();
    });

    window.NULLFIELD_AI = { configure, getConfig: () => ({ ...config }), getSaveState, loadSaveState, schedule, isAITurn: team => config.enabled && team === config.aiTeam };
    updateBadge();
})();
