/* NULLFIELD computer opponent.
   Difficulty controls how reliably the AI understands combat, unit roles,
   economy, piece-specific rules, and tactical abilities. */
(() => {
    "use strict";

    const LEVELS = ["beginner", "novice", "casual", "tactical", "strategic", "expert", "null"];

    // Each level adds a little more consistency and strategic awareness.
    // NULL has every evaluation system enabled and the least decision noise.
    const PROFILES = {
        beginner: {
            noise: 3.2, randomness: 0.34, candidateWindow: 6, think: 360,
            combat: 0.38, defense: 0.30, positioning: 0.24, economy: 0.05,
            mining: 0.00, synergy: 0.00, saving: 0.02, abilities: 0.00,
            awareness: 0.16, abilityThreshold: Infinity, planning: 0.10, passThreshold: -2,
            moveBias: 0.05, summonActionTax: 0.15, barrierPenalty: 4.0
        },
        novice: {
            noise: 1.9, randomness: 0.22, candidateWindow: 5, think: 420,
            combat: 0.58, defense: 0.48, positioning: 0.40, economy: 0.20,
            mining: 0.12, synergy: 0.12, saving: 0.16, abilities: 0.08,
            awareness: 0.30, abilityThreshold: 12, planning: 0.30, passThreshold: -1,
            moveBias: 0.18, summonActionTax: 0.45, barrierPenalty: 5.0
        },
        casual: {
            noise: 1.05, randomness: 0.13, candidateWindow: 4, think: 500,
            combat: 0.72, defense: 0.68, positioning: 0.62, economy: 0.45,
            mining: 0.38, synergy: 0.38, saving: 0.38, abilities: 0.32,
            awareness: 0.48, abilityThreshold: 8.5, planning: 0.52, passThreshold: -0.2,
            moveBias: 0.34, summonActionTax: 0.85, barrierPenalty: 6.0
        },
        tactical: {
            noise: 0.62, randomness: 0.075, candidateWindow: 3, think: 600,
            combat: 0.84, defense: 0.82, positioning: 0.78, economy: 0.62,
            mining: 0.58, synergy: 0.60, saving: 0.58, abilities: 0.66,
            awareness: 0.66, abilityThreshold: 5.7, planning: 0.72, passThreshold: 0,
            moveBias: 0.55, summonActionTax: 1.35, barrierPenalty: 7.0
        },
        strategic: {
            noise: 0.34, randomness: 0.035, candidateWindow: 2, think: 690,
            combat: 0.92, defense: 0.92, positioning: 0.88, economy: 0.82,
            mining: 0.82, synergy: 0.82, saving: 0.82, abilities: 0.84,
            awareness: 0.82, abilityThreshold: 3.8, planning: 0.88, passThreshold: 0.2,
            moveBias: 0.78, summonActionTax: 1.9, barrierPenalty: 8.0
        },
        expert: {
            noise: 0.16, randomness: 0.012, candidateWindow: 1, think: 780,
            combat: 0.98, defense: 0.98, positioning: 0.96, economy: 0.95,
            mining: 0.95, synergy: 0.95, saving: 0.95, abilities: 0.96,
            awareness: 0.94, abilityThreshold: 2.4, planning: 0.97, passThreshold: 0.25,
            moveBias: 1.02, summonActionTax: 2.5, barrierPenalty: 9.0
        },
        null: {
            noise: 0.035, randomness: 0.001, candidateWindow: 1, think: 900,
            combat: 1, defense: 1, positioning: 1, economy: 1,
            mining: 1, synergy: 1, saving: 1, abilities: 1,
            awareness: 1, abilityThreshold: 1.25, planning: 1, passThreshold: 0.3,
            moveBias: 1.25, summonActionTax: 3.0, barrierPenalty: 10.0
        }
    };

    const PIECE_VALUE = {
        inn: 1.5,
        barrier: 0.65,
        oert: 3.35,
        raes: 3.55,
        kilikal: 4.25,
        y: 3.5,
        pifer: 5.0,
        alipadra: 5.6,
        cminer: 3.3,
        lumin: 5.4,
        chromemac: 4.9,
        fipler: 6.1,
        lagaxy: 7.8,
        projectq: 8.8
    };

    const ROLE = {
        inn: "frontline", barrier: "defense", oert: "frontline", raes: "frontline",
        kilikal: "frontline", y: "frontline", pifer: "ranged", alipadra: "mobile",
        cminer: "economy", lumin: "ranged", chromemac: "area", fipler: "ranged",
        lagaxy: "area", projectq: "specialist"
    };

    const ABILITY_COST = {
        solvern: 8, enfuse: 8, qu: 13, xu: 3, teleport: 12,
        hypershot: 7, hardcore: 3, killust: 3
    };

    const MAX_AI_TURN_TIME_MS = 100_000;

    let config = { enabled: false, level: "casual", humanTeam: "WHITE", aiTeam: "BLACK" };
    let timer = null;
    let busy = false;
    let turnStartedAt = null;
    let aiTurnsCompleted = 0;

    const api = () => window.NULLFIELD;
    const threatCache = new Map();
    const teamUnitCache = new WeakMap();
    const purchaseCatalogCache = new WeakMap();
    const currentProfile = () => PROFILES[config.level] || PROFILES.casual;
    const otherTeam = team => team === "WHITE" ? "BLACK" : "WHITE";
    const valueOfPiece = pieceOrId => {
        const id = typeof pieceOrId === "string" ? pieceOrId : pieceOrId?.pieceId || pieceOrId?.id;
        return PIECE_VALUE[id] || 2;
    };
    const unitValue = unit => valueOfPiece(unit) + Math.max(0, Number(unit?.health || 1) - 1) * 0.12;

    function updateMatchMarker() {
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
        updateMatchMarker();
        api()?.refreshTurnUI?.();
        if (config.enabled) schedule();
    }

    function getSaveState() {
        return {
            enabled: config.enabled,
            level: config.level,
            humanTeam: config.humanTeam,
            aiTurnsCompleted
        };
    }

    function loadSaveState(saved) {
        if (!saved || typeof saved !== "object" || saved.enabled !== true) {
            configure({ enabled: false });
            aiTurnsCompleted = 0;
            return;
        }
        configure({ enabled: true, level: saved.level, humanTeam: saved.humanTeam });
        aiTurnsCompleted = Math.max(0, Number(saved.aiTurnsCompleted) || 0);
    }

    function finishTimedOutTurn() {
        turnStartedAt = null;
        const state = api()?.getState?.();
        if (!config.enabled || !state || state.phase === "GAME_OVER" || state.currentTurn !== config.aiTeam) return;
        api().finishAITurn(config.aiTeam);
        updateMatchMarker();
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
        return scored[Math.floor(Math.random() * Math.min(profile.candidateWindow, scored.length))].item;
    }

    function getTeamUnits(state, team) {
        let byTeam = teamUnitCache.get(state);
        if (!byTeam) {
            byTeam = {
                WHITE: state.units.filter(unit => unit.team === "WHITE"),
                BLACK: state.units.filter(unit => unit.team === "BLACK")
            };
            teamUnitCache.set(state, byTeam);
        }
        return byTeam[team] || [];
    }

    function getMinerCount(state, team = config.aiTeam) {
        return getTeamUnits(state, team).reduce((count, unit) => count + (unit.pieceId === "cminer" ? 1 : 0), 0);
    }

    function estimateRemainingTurns(state) {
        if (state.phase === "SETUP") return Math.max(7, 10 - aiTurnsCompleted);
        let estimate = Math.max(1.5, 9 - aiTurnsCompleted);
        if (state.units.length <= 4) estimate -= 2.0;
        else if (state.units.length <= 7) estimate -= 0.8;
        else if (state.units.length >= 15) estimate += 0.6;
        return Math.max(1.5, estimate);
    }

    function getCatalog(state) {
        return api().getSummonCatalog?.(config.aiTeam) || api().getSummonOptions(config.aiTeam) || [];
    }

    function getBestFuturePurchase(state, remainingCoins) {
        let catalog = purchaseCatalogCache.get(state);
        if (!catalog) {
            catalog = getCatalog(state).map(piece => ({
                piece,
                power: valueOfPiece(piece) * 0.72 + (Number(piece.attack) || 0) * 0.26 +
                    (Number(piece.health) || 1) * 0.12 + 1.4
            }));
            purchaseCatalogCache.set(state, catalog);
        }
        let best = null;
        let bestEfficiency = -Infinity;
        for (const candidate of catalog) {
            if (candidate.piece.cost <= remainingCoins) continue;
            const efficiency = candidate.power / Math.max(1, candidate.piece.cost);
            if (efficiency > bestEfficiency) {
                best = candidate;
                bestEfficiency = efficiency;
            }
        }
        return best;
    }

    function getEnemyThreats(team, row, col) {
        const key = `${team}:${row}:${col}`;
        if (threatCache.has(key)) return threatCache.get(key);
        const threats = api().getThreateningUnits(team, row, col) || [];
        threatCache.set(key, threats);
        return threats;
    }

    function expectedDamage(threats) {
        let highest = 0;
        let second = 0;
        let total = 0;
        for (const unit of threats) {
            const damage = Math.max(0, Number(unit.attack) || 0);
            total += damage;
            if (damage > highest) {
                second = highest;
                highest = damage;
            } else if (damage > second) {
                second = damage;
            }
        }
        return highest + second * 0.45 + Math.max(0, total - highest - second) * 0.18;
    }

    function barrierProtectionScore(square, state) {
        const allies = getTeamUnits(state, config.aiTeam).filter(unit => unit.pieceId !== "barrier");
        let protection = 0;
        const between = (value, start, end) => value > Math.min(start, end) && value < Math.max(start, end);

        for (const ally of allies) {
            const threats = getEnemyThreats(config.aiTeam, ally.row, ally.col);
            for (const attacker of threats) {
                let blocksLane = false;
                if (attacker.pieceId === "lumin" && attacker.row === ally.row && square.row === ally.row) {
                    blocksLane = between(square.col, attacker.col, ally.col);
                } else if (attacker.pieceId === "lagaxy" && Math.abs(ally.col - attacker.col) <= 1 && square.col === ally.col) {
                    blocksLane = between(square.row, attacker.row, ally.row);
                } else if (attacker.pieceId === "projectq" || attacker.pieceId === "alipadra") {
                    const dr = ally.row - attacker.row;
                    const dc = ally.col - attacker.col;
                    const isStraight = dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc);
                    if (isStraight && (dr !== 0 || dc !== 0)) {
                        const rowStep = Math.sign(dr);
                        const colStep = Math.sign(dc);
                        const distance = Math.max(Math.abs(dr), Math.abs(dc));
                        for (let step = 1; step < distance; step += 1) {
                            if (attacker.row + rowStep * step === square.row && attacker.col + colStep * step === square.col) {
                                blocksLane = true;
                                break;
                            }
                        }
                    }
                }
                if (blocksLane) {
                    protection += (0.8 + unitValue(ally) * 0.12) * currentProfile().defense;
                    break;
                }
            }
        }
        return protection;
    }

    // Rewards positions that reinforce allies already under pressure. Higher
    // difficulties notice threatened support pieces and defensive gaps more reliably.
    function scoreFieldAwareness(square, piece, state, excludedUnitId = null) {
        const profile = currentProfile();
        if (profile.awareness <= 0) return 0;
        const allies = getTeamUnits(state, config.aiTeam).filter(ally =>
            ally.id !== excludedUnitId && ally.pieceId !== "barrier"
        );
        let score = 0;
        for (const ally of allies) {
            const threats = getEnemyThreats(config.aiTeam, ally.row, ally.col);
            if (!threats.length) continue;
            const distance = Math.max(Math.abs(ally.row - square.row), Math.abs(ally.col - square.col));
            if (distance > 3) continue;
            const health = Math.max(1, Number(ally.health) || 1);
            const urgency = Math.min(1.5, expectedDamage(threats) / health);
            const valueWeight = Math.min(8, unitValue(ally));
            if (distance <= 1) score += (0.18 + urgency * 0.30) * valueWeight * profile.awareness;
            else if (distance <= 2) score += (0.10 + urgency * 0.18) * valueWeight * profile.awareness;
            else score += (0.035 + urgency * 0.07) * valueWeight * profile.awareness;
        }

        // Non-miner pieces should not abandon every nearby ally to chase the
        // front. This is intentionally a modest bonus, not a clustering rule.
        if (piece?.id !== "cminer" && allies.length) {
            const nearest = Math.min(...allies.map(ally => Math.hypot(ally.row - square.row, ally.col - square.col)));
            if (nearest > 5.5) score -= (nearest - 5.5) * 0.08 * profile.awareness;
        }
        return score;
    }

    function scoreSquare(square, piece, state, setup = false) {
        const profile = currentProfile();
        const side = config.aiTeam;
        const allies = getTeamUnits(state, side);
        const enemies = getTeamUnits(state, otherTeam(side));
        const isMiner = piece?.id === "cminer";
        const centerDistance = Math.abs(square.col - 9.5) + Math.abs(square.row - 9.5);
        const frontRow = side === "WHITE" ? 10 : 9;
        const distanceFromFront = Math.abs(square.row - frontRow);
        const ownBackDepth = side === "WHITE" ? square.row - 13 : 6 - square.row;
        let score = (19 - centerDistance) * 0.12 * profile.positioning;
        score += scoreFieldAwareness(square, piece, state) * 0.72;

        if (setup) score += Math.max(0, 6 - distanceFromFront) * 0.18 * profile.positioning;
        else score += Math.max(0, 7 - distanceFromFront) * 0.12 * profile.positioning;

        if (allies.length) {
            const distances = allies.map(unit => Math.hypot(unit.row - square.row, unit.col - square.col));
            const nearestAlly = Math.min(...distances);
            if (isMiner) {
                // Miners should sit behind the front line, with a nearby ally
                // available to discourage easy captures.
                if (nearestAlly < 1.1) score -= 0.9 * profile.positioning;
                else if (nearestAlly <= 3.5) score += 0.5 * profile.defense;
                else if (nearestAlly > 4.5) score -= 0.22 * profile.defense;
                score += Math.min(ownBackDepth, 6) * 0.16 * profile.defense;
            } else {
                score += Math.min(nearestAlly, 5) * 0.12 * profile.positioning;
                if (nearestAlly < 1.2) score -= 0.85 * profile.positioning;
            }
        }

        if (enemies.length && !isMiner) {
            const nearestEnemy = Math.min(...enemies.map(unit => Math.hypot(unit.row - square.row, unit.col - square.col)));
            const blackout = Boolean(window.NULLFIELD_BLACKOUT?.isActive?.());
        const preferredRange = blackout ? 1 : (["pifer", "lumin", "fipler", "lagaxy"].includes(piece?.id) ? 5 : 3);
            score += Math.max(0, preferredRange + 2 - nearestEnemy) * 0.13 * profile.positioning;
        }

        const threats = getEnemyThreats(side, square.row, square.col);
        const incoming = expectedDamage(threats);
        if (threats.length) {
            score -= (isMiner ? 3.0 : 0.92) * incoming * profile.defense;
            score -= Math.min(3, threats.length) * 0.22 * profile.defense;
            if (isMiner) score -= 3.6 * profile.defense;
        }
        if (isMiner && enemies.length) {
            const nearestEnemy = Math.min(...enemies.map(unit => Math.hypot(unit.row - square.row, unit.col - square.col)));
            score += Math.min(nearestEnemy, 10) * 0.12 * profile.defense;
            if (nearestEnemy < 4) score -= (4 - nearestEnemy) * 0.55 * profile.defense;
        }

        if (piece?.id === "barrier") {
            score += Math.max(0, 5 - distanceFromFront) * 0.22 * profile.defense;
            score += barrierProtectionScore(square, state) * 0.9;
        }
        if (["pifer", "lumin", "fipler"].includes(piece?.id)) {
            score += Math.max(0, 5 - distanceFromFront) * 0.08 * profile.positioning;
        }
        return score;
    }

    function scorePieceRole(piece, state) {
        const profile = currentProfile();
        const allies = getTeamUnits(state, config.aiTeam);
        const enemies = getTeamUnits(state, otherTeam(config.aiTeam));
        const role = ROLE[piece.id] || "frontline";
        const roleCount = allies.filter(unit => ROLE[unit.pieceId] === role).length;
        const duplicateCount = allies.filter(unit => unit.pieceId === piece.id).length;
        let score = 0;

        if (roleCount === 0) score += 0.85 * profile.synergy;
        if (duplicateCount === 0) score += 0.38 * profile.synergy;
        else score -= Math.min(1.5, duplicateCount * 0.48) * profile.synergy;

        if (allies.length < enemies.length) score += 0.55 * profile.synergy;
        if (piece.attack > 0 && !allies.some(unit => Number(unit.attack) > 0)) score += 1.2 * profile.synergy;
        if (piece.id === "barrier") score -= 1.25 * profile.synergy;
        if (["pifer", "fipler", "lumin"].includes(piece.id) && enemies.some(unit => unit.health >= 5)) {
            score += 0.5 * profile.synergy;
        }
        return score;
    }

    function scoreMinerInvestment(piece, state, setup = false) {
        const profile = currentProfile();
        const minerCount = getMinerCount(state);
        const futureTurns = estimateRemainingTurns(state) + (setup ? 1.5 : 0);
        const diminishingReturns = Math.pow(0.72, minerCount);
        const expectedIncome = futureTurns * 0.95 * diminishingReturns;
        const coinInvestment = piece.cost * 0.50;
        const actionInvestment = setup ? 0.5 : 1.2;
        const nearbyEnemies = getTeamUnits(state, otherTeam(config.aiTeam)).filter(enemy =>
            Math.hypot(enemy.row - (config.aiTeam === "WHITE" ? 16 : 3), enemy.col - 9.5) < 7
        ).length;
        const riskAdjustment = nearbyEnemies > 3 ? 0.8 : nearbyEnemies > 1 ? 0.4 : 0;
        return 0.8 + Math.max(-3.5, expectedIncome - coinInvestment - actionInvestment - riskAdjustment) *
            0.9 * profile.mining * (0.65 + profile.economy * 0.35);
    }

    function scoreSetupPiece(piece, state) {
        if (piece.id === "cminer") return scoreMinerInvestment(piece, state, true) + 2.4;
        const base = valueOfPiece(piece) * 0.68 + (valueOfPiece(piece) / Math.max(1, piece.cost)) * 0.9;
        const health = Math.max(1, Number(piece.health) || 1) * 0.14;
        const attack = Math.max(0, Number(piece.attack) || 0) * 0.24;
        return base + health + attack + scorePieceRole(piece, state) * 0.65 - piece.cost * 0.08;
    }

    function scoreMove(action, state) {
        const profile = currentProfile();
        const unit = state.units.find(candidate => candidate.id === action.unitId);
        if (!unit) return -100;
        const oldThreats = getEnemyThreats(config.aiTeam, unit.row, unit.col);
        const oldDamage = expectedDamage(oldThreats);
        let score = 0;

        if (action.type === "attack") {
            const target = action.target || state.units.find(candidate => candidate.row === action.row && candidate.col === action.col);
            if (!target) return -100;
            const damage = Math.max(0, Number(unit.attack) || 0);
            const dealt = Math.min(Math.max(1, Number(target.health) || 1), damage);
            const captured = damage >= Math.max(1, Number(target.health) || 1);
            score += dealt * (1.35 + profile.combat * 0.65);
            if (captured) {
                score += unitValue(target) * (0.95 + profile.combat * 0.95) + 2.4;
                if (target.pieceId === "cminer") score += 1.7 * profile.economy;
                if (Number(target.attack) > 0) score += 0.45 * profile.defense * profile.awareness;
            } else {
                score += (damage / Math.max(1, target.health)) * 0.75 * profile.combat;
            }
            // Removing a dangerous attacker also improves the safety of every ally.
            if (captured && Number(target.attack) > 0) score += 0.65 * profile.defense;
        } else {
            const advancement = unit.team === "WHITE" ? unit.row - action.row : action.row - unit.row;
            score += advancement * 0.12 * profile.positioning;

            const newlyThreatened = api().getThreatenedEnemies(unit.id, action.row, action.col) || [];
            score += newlyThreatened.reduce((sum, target) => {
                const targetThreats = getEnemyThreats(otherTeam(config.aiTeam), target.row, target.col);
                const targetIsPressured = targetThreats.length > 0;
                return sum + (unitValue(target) * 0.18 + 0.18) *
                    (profile.combat * 0.48 + profile.planning * 0.52) *
                    (targetIsPressured ? 1.18 : 1);
            }, 0);

            const enemiesForApproach = getTeamUnits(state, otherTeam(config.aiTeam));
            if (enemiesForApproach.length) {
                const distanceToNearest = (row, col) => Math.min(...enemiesForApproach.map(enemy =>
                    Math.hypot(enemy.row - row, enemy.col - col)
                ));
                const oldDistance = distanceToNearest(unit.row, unit.col);
                const newDistance = distanceToNearest(action.row, action.col);
                const blackout = Boolean(window.NULLFIELD_BLACKOUT?.isActive?.());
                const ranged = !blackout && ["pifer", "lumin", "fipler", "lagaxy"].includes(unit.pieceId);
                const preferredRange = blackout ? 1 : unit.pieceId === "lagaxy" ? 3.8 : unit.pieceId === "lumin" ? 5.2 :
                    unit.pieceId === "pifer" ? 4.6 : unit.pieceId === "fipler" ? 3.2 : 2.8;
                if (ranged) {
                    score += (Math.abs(oldDistance - preferredRange) - Math.abs(newDistance - preferredRange)) *
                        0.34 * profile.positioning;
                } else {
                    score += (oldDistance - newDistance) * 0.22 * profile.planning;
                }
            }

            const centerDistance = Math.abs(action.col - 9.5) + Math.abs(action.row - 9.5);
            score += Math.max(0, 19 - centerDistance) * 0.045 * profile.positioning;

            // ChromeMAC deals splash damage on landing; an armed Raes detonates
            // around its landing square. Account for both before selecting a move.
            if (!window.NULLFIELD_BLACKOUT?.isActive?.() &&
                (unit.pieceId === "chromemac" || (unit.pieceId === "raes" && unit.hardcoreArmed))) {
                const splashDamage = unit.pieceId === "chromemac" ? 2 : 1;
                const splashTargets = state.units.filter(enemy => enemy.team !== config.aiTeam &&
                    Math.max(Math.abs(enemy.row - action.row), Math.abs(enemy.col - action.col)) <= 1
                );
                score += splashTargets.reduce((sum, target) => {
                    const dealt = Math.min(target.health, splashDamage);
                    const captureBonus = target.health <= splashDamage ? unitValue(target) * 0.9 + 1.5 : 0;
                    return sum + dealt * (1.1 + profile.combat * 0.4) + captureBonus;
                }, 0);
            }

            const destinationThreats = getEnemyThreats(config.aiTeam, action.row, action.col);
            const incoming = expectedDamage(destinationThreats);
            const unitRiskMultiplier = unit.pieceId === "cminer" || ["lumin", "pifer", "fipler", "lagaxy"].includes(unit.pieceId)
                ? 1.18 : 1;
            score -= incoming * (0.78 + profile.defense * 1.05) * unitRiskMultiplier;
            score -= Math.min(3, destinationThreats.length) * 0.20 * profile.defense;
            if (incoming >= Math.max(1, Number(unit.health) || 1)) {
                score -= unitValue(unit) * (1.05 + profile.defense * 1.45) * unitRiskMultiplier;
            }
            if (oldDamage > incoming) score += (oldDamage - incoming) * (0.62 + profile.awareness * 0.28) * profile.defense;
            if (oldThreats.length && !destinationThreats.length) score += 0.62 * profile.defense;
            score += scoreFieldAwareness({ row: action.row, col: action.col }, unit, state, unit.id);

            // Keep expensive and immobile support units covered when possible.
            if (unit.pieceId === "barrier") {
                score += barrierProtectionScore({ row: action.row, col: action.col }, state) * 1.15;
            }

            if (profile.defense > 0.3) {
                const miners = getTeamUnits(state, config.aiTeam).filter(ally => ally.pieceId === "cminer");
                const nearestMiner = miners.length ? Math.min(...miners.map(miner => Math.hypot(miner.row - action.row, miner.col - action.col))) : Infinity;
                if (nearestMiner <= 2.2) score += 0.25 * profile.defense;
            }
        }

        return score + randomFactor();
    }

    function scoreSummon(piece, square, state, setup = false) {
        const profile = currentProfile();
        if (piece.id === "cminer") {
            const threats = getEnemyThreats(config.aiTeam, square.row, square.col);
            const risk = threats.length ? expectedDamage(threats) * 1.8 + 3 : 0;
            return scoreMinerInvestment(piece, state, setup) + scoreSquare(square, piece, state, setup) * 0.65 - risk * profile.defense;
        }

        const health = Math.max(1, Number(piece.health) || 1);
        const attack = Math.max(0, Number(piece.attack) || 0);
        const base = valueOfPiece(piece) * 0.66 + (valueOfPiece(piece) / Math.max(1, piece.cost)) * 0.72 + health * 0.12 + attack * 0.2;
        const roleBonus = scorePieceRole(piece, state);
        const coinBalance = Number(state.coins[config.aiTeam]) || 0;
        const remaining = Math.max(0, coinBalance - piece.cost);
        const scarcity = coinBalance <= 5 ? 1.25 : coinBalance <= 9 ? 0.9 : coinBalance <= 14 ? 0.55 : 0.25;
        const spendingCost = piece.cost * (0.10 + profile.economy * 0.07 + profile.saving * 0.28 * scarcity);
        let savingPenalty = 0;

        const futurePurchase = getBestFuturePurchase(state, remaining);
        if (futurePurchase && profile.saving > 0.1) {
            const gap = futurePurchase.piece.cost - remaining;
            const income = 1 + getMinerCount(state);
            if (gap > 0 && gap <= Math.max(3, income * 3)) {
                const currentPower = valueOfPiece(piece) * 0.72 + attack * 0.28 + health * 0.1;
                const targetPower = futurePurchase.power;
                const purchaseEfficiencyGap = Math.max(0,
                    futurePurchase.power / Math.max(1, futurePurchase.piece.cost) -
                    currentPower / Math.max(1, piece.cost)
                );
                const closeness = Math.max(0.2, 1.15 - gap / Math.max(1, income * 3));
                savingPenalty += Math.max(0, targetPower - currentPower) * profile.saving *
                    (0.48 + closeness * 0.72 + purchaseEfficiencyGap * 0.55);
            }
        }

        // Preserve coins when a high-value tactical action is nearly affordable.
        const abilityCosts = getTeamUnits(state, config.aiTeam)
            .map(unit => unit.pieceId === "projectq" ? 13 : unit.pieceId === "lagaxy" ? 12 :
                unit.pieceId === "lumin" || unit.pieceId === "chromemac" ? 8 : unit.pieceId === "fipler" ? 7 :
                unit.pieceId === "raes" || unit.pieceId === "kilikal" ? 3 : 0)
            .filter(cost => cost > 0 && cost > remaining && cost <= coinBalance + 2);
        if (abilityCosts.length) savingPenalty += profile.saving * 0.75;

        const placement = scoreSquare(square, piece, state, setup) * (0.45 + profile.positioning * 0.48);
        const actionNeed = getTeamUnits(state, config.aiTeam).length < 3 ? 0.9 : 0;
        const barrierPenalty = piece.id === "barrier" ? profile.barrierPenalty : 0;
        return base + roleBonus + placement + actionNeed - spendingCost - savingPenalty - barrierPenalty + randomFactor();
    }

    function bestSummonCandidate(state, setup = false) {
        const options = api().getSummonOptions(config.aiTeam);
        const squares = api().getSummonSquares(config.aiTeam);
        if (!options.length || !squares.length) return null;

        // A stationary C. Miner cannot take a move action. During initial
        // deployment, buy an affordable mobile unit first whenever possible.
        const hasMovableAlly = getTeamUnits(state, config.aiTeam).some(unit =>
            unit.pieceId !== "cminer" && Number(unit.movement) > 0
        );
        const mobileOptions = setup && !hasMovableAlly
            ? options.filter(piece => Number(piece.movement) > 0)
            : options;
        const candidateOptions = mobileOptions.length ? mobileOptions : options;

        const candidates = [];
        const alreadyHasBarrier = state.units.some(unit => unit.team === config.aiTeam && unit.pieceId === "barrier");
        for (const piece of candidateOptions) {
            if (piece.id === "barrier" && alreadyHasBarrier) continue;
            let best = null;
            for (const square of squares) {
                // A Barrier is a situational support unit, not a default coin sink.
                // Only deploy one when its exact square blocks a real attack lane.
                if (piece.id === "barrier" && barrierProtectionScore(square, state) < 0.75) continue;
                const score = setup ? scoreSetupPiece(piece, state) + scoreSquare(square, piece, state, true) * 0.55
                    : scoreSummon(piece, square, state, false);
                if (!best || score > best.score) best = { piece, square, score };
            }
            if (best) candidates.push(best);
        }
        return choose(candidates, candidate => candidate.score);
    }

    function scoreTacticalOption(option, state) {
        const profile = currentProfile();
        const unit = state.units.find(candidate => candidate.id === option.unitId);
        if (!unit) return -100;
        const cost = Number(option.cost) || ABILITY_COST[option.ability] || 0;
        const coinBalance = Number(state.coins[config.aiTeam]) || 0;
        const scarcity = coinBalance <= 6 ? 1.5 : coinBalance <= 10 ? 1.0 : coinBalance <= 16 ? 0.6 : 0.3;
        const coinCost = cost * (0.10 + profile.saving * 0.14 * scarcity);
        const actionCost = 1.25 + profile.saving * 0.5;
        let value = Number(option.value) || 0;

        if (option.ability === "xu") {
            const currentThreat = expectedDamage(getEnemyThreats(config.aiTeam, unit.row, unit.col));
            const destinationThreat = expectedDamage(getEnemyThreats(config.aiTeam, option.row, option.col));
            value += Math.max(0, currentThreat - destinationThreat) * (1.2 + profile.defense);
            if (currentThreat >= unit.health && destinationThreat < unit.health) value += unitValue(unit) * 1.25;
        }

        // Avoid spending an action merely to arm an ability with no good follow-up.
        if (option.ability === "hardcore" && value < 2.5) return -100;
        if (option.ability === "killust" && value < 2.2) return -100;

        return value * (0.72 + profile.abilities * 0.48) - coinCost - actionCost;
    }

    function chooseAction(state) {
        const profile = currentProfile();
        const summon = bestSummonCandidate(state, false);
        const legalMoves = api().getLegalActions(config.aiTeam);
        let move = null;

        if (legalMoves.length) {
            const moveCandidates = legalMoves.map(action => ({
                kind: "move",
                action,
                value: scoreMove(action, state)
            }));
            move = choose(moveCandidates, candidate => candidate.value);
        }

        // Movement is a real strategic choice even when summoning is affordable.
        // Stronger levels value useful repositioning more and pay a larger
        // opportunity cost before spending coins on another unit.
        const alliedUnitCount = getTeamUnits(state, config.aiTeam).length;
        const boardSaturationTax = Math.max(0, alliedUnitCount - 2) * profile.saving * 0.45;
        const repeatedSummonTax = Number(state.actions?.summonCount) > 0 ? profile.saving * 1.2 : 0;
        const moveValue = move
            ? move.value * (1 + profile.positioning * 0.48) + profile.moveBias
            : -Infinity;
        const summonValue = summon
            ? summon.score * (1 - profile.saving * 0.24) - profile.summonActionTax -
                boardSaturationTax - repeatedSummonTax
            : -Infinity;

        if (summon && summonValue > moveValue) {
            return { kind: "summon", action: summon, value: summonValue };
        }
        if (move) return { ...move, value: moveValue };

        if (profile.abilities > 0) {
            const tactical = api().getTacticalOptions(config.aiTeam)
                .map(option => ({ kind: "tactical", action: option, value: scoreTacticalOption(option, state) }))
                .filter(candidate => candidate.value >= profile.abilityThreshold);
            if (tactical.length) return choose(tactical, candidate => candidate.value);
        }

        // With no legal move, an affordable purchase remains a valid fallback.
        if (summon) return { kind: "summon", action: summon, value: summonValue };
        return null;
    }

    function summonAt(piece, square, team) {
        const pending = api().getState().pendingSummon;
        if (pending?.pieceId !== piece.id || pending?.team !== team) {
            if (api().beginSummon(piece.id, team) === false) return false;
        }
        return api().performSummon(square.row, square.col);
    }

    function endAITurnWhenIdle() {
        const state = api().getState();
        if (!state || state.currentTurn !== config.aiTeam || state.phase !== "PLAY") return;
        if (state.cheatEnabled) api().finishAITurn(config.aiTeam);
        else api().skipAction(config.aiTeam);
    }

    function attemptFallbackMove() {
        try {
            const actions = api().getLegalActions(config.aiTeam);
            for (const action of actions) {
                try {
                    if (api().moveOrAttack(action.unitId, action.row, action.col)) return true;
                } catch (error) {
                    // One stale or malformed candidate should not hide later legal moves.
                    console.warn("NULLFIELD AI skipped an invalid fallback move:", error);
                }
            }
        } catch (error) {
            console.warn("NULLFIELD AI could not read fallback moves:", error);
        }
        return false;
    }

    function takeTurnStep() {
        if (!config.enabled || busy) return;
        // Threat maps are stable while evaluating one decision, but must be
        // refreshed before the next action changes the board.
        threatCache.clear();
        const state = api()?.getState?.();
        updateMatchMarker();
        if (!state || state.phase === "GAME_OVER" || state.currentTurn !== config.aiTeam) return;
        if (turnStartedAt !== null && Date.now() - turnStartedAt >= MAX_AI_TURN_TIME_MS) {
            finishTimedOutTurn();
            return;
        }

        busy = true;
        try {
            let changed = false;
            if (state.phase === "PLAY") {
                if (api().resolvePendingAIAbility(config.aiTeam)) {
                    changed = true;
                } else {
                    const choice = chooseAction(state);
                    if (choice?.kind === "move") {
                        changed = api().moveOrAttack(choice.action.unitId, choice.action.row, choice.action.col);
                    } else if (choice?.kind === "summon") {
                        changed = summonAt(choice.action.piece, choice.action.square, config.aiTeam);
                    } else if (choice?.kind === "tactical" && choice.action) {
                        changed = api().performTacticalOption(choice.action);
                    }
                }

                // If a chosen action became invalid, try a fresh legal move.
                // With no affordable summon, movement is the required fallback.
                // Skip the AI action slot only when no legal move is available.
                const after = api().getState();
                if (!changed && after.currentTurn === config.aiTeam && after.phase === "PLAY") {
                    if (!attemptFallbackMove()) endAITurnWhenIdle();
                }
            }
        } catch (error) {
            console.error("NULLFIELD AI turn failed:", error);
            const after = api()?.getState?.();
            if (after?.currentTurn === config.aiTeam && after.phase === "PLAY" && !attemptFallbackMove()) {
                endAITurnWhenIdle();
            }
        } finally {
            busy = false;
        }
        updateMatchMarker();
        schedule();
    }

    ["nullfield:reset", "nullfield:deploymentchange", "nullfield:turnchange", "nullfield:loaded"].forEach(eventName => {
        window.addEventListener(eventName, event => {
            if (eventName === "nullfield:reset") aiTurnsCompleted = 0;
            if (eventName === "nullfield:turnchange" && event.detail?.incomeTeam === config.aiTeam) aiTurnsCompleted += 1;
            updateMatchMarker();
            schedule();
        });
    });

    window.addEventListener("nullfield:gameover", () => {
        if (timer !== null) window.clearTimeout(timer);
        timer = null;
        turnStartedAt = null;
        updateMatchMarker();
    });

    window.NULLFIELD_AI = {
        configure,
        getConfig: () => ({ ...config }),
        getSaveState,
        loadSaveState,
        schedule,
        isAITurn: team => config.enabled && team === config.aiTeam
    };
    updateMatchMarker();
})();
