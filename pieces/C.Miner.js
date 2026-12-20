/* =========================================
   NULLFIELD - C. MINER
   Stationary passive unit that increases its
   owner's turn income by one coin per copy.
   ========================================= */
(function () {
    "use strict";

    const CMiner = {
        id: "cminer",
        name: "C. Miner",
        special: true,
        cost: 6,
        health: 1,
        attack: 0,
        movement: 0,
        range: 0,
        description:
            "A stationary support unit. It cannot move or attack. Each C. Miner you own increases the coins you receive at the end of each of your turns by 1. The income bonus stacks.",
        images: {
            WHITE: "./assets/pieces/C.Miner-white.png",
            BLACK: "./assets/pieces/C.Miner-black.png"
        },

        getMoveTargets() {
            return [];
        },

        getAttackTargets() {
            return [];
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.CMiner = CMiner;
})();
