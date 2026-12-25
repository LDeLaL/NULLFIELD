/* =========================================
   NULLFIELD - PROJECT. Q
   Exact two-square movement/attacks in all 8 directions.
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const DIRECTIONS = [
        [-1, -1], [-1, 0], [-1, 1],
        [0, -1],            [0, 1],
        [1, -1],  [1, 0],   [1, 1]
    ];
    const MOVE_DISTANCE = 2;

    const ProjectQ = {
        id: "projectq",
        name: "Project. Q",
        cost: 18,
        health: 9,
        attack: 2,
        movement: MOVE_DISTANCE,
        range: MOVE_DISTANCE,
        description:
            "Moves exactly two squares in any of the eight directions. It can attack an enemy on any of those destination squares for 2 damage. QU costs 13 coins and removes one enemy unit within a five-square radius. XU costs 3 coins and teleports to any empty one of the board's 76 perimeter squares, ignoring barriers along the route. Activating either tactical ability consumes one action; its target selection remains armed until used or canceled.",
        images: {
            WHITE: "./assets/pieces/Project.Q-white.png",
            BLACK: "./assets/pieces/Project.Q-black.png"
        },

        getMoveTargets(row, col) {
            return this.getTargets(row, col);
        },

        getAttackTargets(row, col) {
            return this.getTargets(row, col);
        },

        getTargets(row, col) {
            return DIRECTIONS
                .map(([dr, dc]) => ({
                    row: row + dr * MOVE_DISTANCE,
                    col: col + dc * MOVE_DISTANCE
                }))
                .filter(pos =>
                    pos.row >= 0 && pos.row < BOARD_SIZE &&
                    pos.col >= 0 && pos.col < BOARD_SIZE
                );
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.ProjectQ = ProjectQ;
})();
