(() => {
    "use strict";

    const registry = window.NULLFIELD_PIECES || {};
    const list = document.getElementById("archive-piece-list");
    const detail = document.getElementById("archive-piece-detail");
    if (!list || !detail) return;

    const pieces = Object.values(registry);
    const movementNotes = {
        inn: "8방향으로 한 칸 이동하고 인접 칸을 공격합니다.",
        oert: "직선으로 최대 3칸 이동한 뒤, 끝 지점에서 옆 칸으로 한 번 꺾을 수 있습니다. 점유된 칸이 경로를 막습니다.",
        raes: "가로·세로 직선으로 최대 5칸 이동하거나 공격합니다.",
        kilikal: "가로·세로로 한 칸 이동합니다. KILLUST 활성화 시 다음 성공 행동까지 사거리가 2칸이 되며, 사용 전까지 턴이 지나도 유지됩니다.",
        pifer: "네 대각선 방향으로 최대 8칸 이동하거나 공격합니다. 다른 기물이 경로를 막습니다.",
        y: "가로·세로 한 칸, 또는 전방 대각선으로 최대 6칸 이동·공격합니다.",
        lumin: "같은 가로줄의 빈 칸 어디든 이동·공격할 수 있고, 같은 세로줄로 한 칸 이동합니다.",
        lagaxy: "8방향 한 칸 이동. 공격은 현재 위치 기준 세로 3개 열 전체에 닿습니다.",
        fipler: "대각선으로 한 칸 이동하고, 대각선 직선 어디든 원거리 공격을 합니다. 기물이 공격 경로를 막습니다.",
        projectq: "8방향으로 정확히 두 칸 뛰어 이동·공격합니다. 중간 칸은 건너뜁니다.",
        alipadra: "직교 방향 3칸 거리의 12개 목적지로 도약합니다. 중간 칸은 통과합니다.",
        chromemac: "8방향으로 정확히 세 칸 도약합니다. 착지 후 주변 적에게 피해를 줍니다.",
        barrier: "8방향으로 한 칸 이동합니다. 직접 공격은 하지 않으며 기물 이동과 일부 원거리 공격을 막습니다.",
        cminer: "움직이거나 공격하지 않습니다. 살아 있는 동안 매 턴 종료 시 소유 팀에 코인 1개를 보탭니다."
    };

    const tacticalNotes = {
        inn: ["기본 전술", "저렴한 전방 배치 기물입니다. 인접한 적을 공격해 상대의 배치를 압박합니다."],
        oert: ["경로 장악", "직선 기동에 끝 칸 옆 이동을 더해 접근 경로를 바꿉니다. 적 기물 뒤로는 통과할 수 없습니다."],
        raes: ["HARDCORE · 3 코인", "활성화할 때 행동 1회를 소비합니다. 다음 성공적인 착지에서 주변 8칸의 적에게 1 피해를 주며, 사용 전까지 턴이 지나도 충전 상태가 유지됩니다."],
        kilikal: ["KILLUST · 3 코인", "활성화 시 행동 1회를 소비합니다. 다음 성공적인 이동 또는 공격까지 이동·공격 거리가 직교 2칸으로 증가하며, 사용 전까지 턴이 지나도 유지됩니다."],
        pifer: ["대각선 관통 경로", "먼 거리의 대각선 라인을 지킵니다. 적 기물을 공격할 수 있지만 앞에 다른 기물이 있으면 그 뒤는 막힙니다."],
        y: ["전방 대각선 진입", "팀 방향에 따라 전방이 달라집니다. 전방 대각선 기동으로 넓은 거리를 빠르게 연결합니다."],
        lumin: ["SOLVERN · 8 코인", "행동 1회를 소비해 같은 가로줄의 적에게 2 피해를 줍니다. Barrier가 빛의 경로를 차단합니다."],
        lagaxy: ["TELEPORT BLAST · 12 코인", "활성화 시 행동 1회와 코인 12개를 소비합니다. 세로 3개 열의 빈 칸을 선택해 순간이동하고 주변 8칸의 적에게 6 피해를 줍니다. 사용 전까지 선택 상태가 유지됩니다."],
        fipler: ["HYPER SHOT · 7 코인", "활성화 시 행동 1회를 소비합니다. 대각선 한 방향으로 관통 사격을 해 경로의 적마다 4 피해를 줍니다. Barrier에서 멈추며, 사용 전까지 선택 상태가 유지됩니다."],
        projectq: ["QU · 13 코인 / XU · 3 코인", "QU는 5칸 반경 안의 적 하나를 제거합니다. XU는 방벽을 무시하고 보드 가장자리 76칸 중 빈 칸으로 순간이동합니다. 각 전술은 활성화 시 행동 1회를 소비하고, 사용 전까지 선택 상태를 유지합니다."],
        alipadra: ["도약 공격", "고정된 12개 목적지를 이용해 기물 위를 뛰어넘습니다. 도착한 칸의 적을 공격할 수 있습니다."],
        chromemac: ["ENFUSE · 8 코인", "행동 1회를 소비해 반경 3칸 안의 적 모두에게 4 피해를 줍니다. 이동 착지 시에는 주변 8칸의 적에게 2 피해를 줍니다."],
        barrier: ["방어 장애물", "양 팀의 이동과 배치를 차단합니다. Lumin, Lagaxy, Project. Q, Alipadra의 해당 공격 경로도 막습니다."],
        cminer: ["수익 지원", "보유한 C. Miner마다 소유 팀 턴 종료 시 코인 1개를 추가로 얻습니다. 효과는 중첩됩니다."]
    };

    let selectedPiece = pieces[0] || null;
    let selectedTeam = "WHITE";
    const center = 9;
    const emptySquare = () => null;

    function listItem(piece, index) {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-current", String(piece === selectedPiece));
        button.setAttribute("aria-label", `View ${piece.name}`);

        const image = document.createElement("img");
        image.src = piece.images?.[selectedTeam] || "";
        image.alt = "";
        image.draggable = false;

        const name = document.createElement("strong");
        name.textContent = piece.name;
        const number = document.createElement("small");
        number.textContent = String(index + 1).padStart(2, "0");
        button.append(image, name, number);
        button.addEventListener("click", () => selectPiece(piece));
        return button;
    }

    function buildRange(piece) {
        const origin = { row: center, col: center };
        const demoUnit = { team: selectedTeam, pieceId: piece.id, killustActive: false };
        const toKeys = result => new Set((Array.isArray(result) ? result : [])
            .filter(position => Number.isInteger(position?.row) && Number.isInteger(position?.col))
            .filter(position => position.row >= 0 && position.row < 19 && position.col >= 0 && position.col < 19)
            .map(position => `${position.row},${position.col}`));
        let moveKeys = new Set();
        let attackKeys = new Set();

        try {
            if (typeof piece.getMoveTargets === "function") {
                moveKeys = toKeys(piece.getMoveTargets.call(piece, origin.row, origin.col, emptySquare, demoUnit));
            }
            if (typeof piece.getAttackTargets === "function") {
                attackKeys = toKeys(piece.getAttackTargets.call(piece, origin.row, origin.col, emptySquare, demoUnit));
            }
        } catch (error) {
            console.warn(`Unable to preview range for ${piece.name}.`, error);
        }

        const grid = document.createElement("div");
        grid.className = "archive-range-grid";
        grid.setAttribute("role", "img");
        grid.setAttribute("aria-label", `Movement and attack range for ${piece.name}; the center square is the piece position`);
        for (let row = 0; row < 19; row += 1) {
            for (let col = 0; col < 19; col += 1) {
                const cell = document.createElement("span");
                const key = `${row},${col}`;
                cell.className = "archive-range-cell";
                if (moveKeys.has(key)) cell.classList.add("is-move");
                if (attackKeys.has(key)) cell.classList.add("is-attack");
                if (row === center && col === center) cell.classList.add("is-origin");
                grid.appendChild(cell);
            }
        }
        return grid;
    }

    function renderDetail() {
        if (!selectedPiece) return;
        const piece = selectedPiece;
        const index = pieces.indexOf(piece);
        const ability = tacticalNotes[piece.id] || ["전술 정보", "기물의 고유한 이동 및 공격 패턴을 활용하세요."];
        detail.replaceChildren();

        const portrait = document.createElement("div");
        portrait.className = "archive-portrait";
        const image = document.createElement("img");
        image.src = piece.images?.[selectedTeam] || "";
        image.alt = `${selectedTeam} ${piece.name}`;
        image.draggable = false;

        const switcher = document.createElement("div");
        switcher.className = "archive-team-switch";
        switcher.setAttribute("aria-label", "Choose piece color");
        for (const team of ["WHITE", "BLACK"]) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = team === "WHITE" ? "W" : "B";
            button.setAttribute("aria-label", `${team} piece image`);
            button.setAttribute("aria-pressed", String(team === selectedTeam));
            button.addEventListener("click", () => {
                selectedTeam = team;
                renderList();
                renderDetail();
            });
            switcher.appendChild(button);
        }
        portrait.append(image, switcher);

        const profile = document.createElement("div");
        profile.className = "archive-profile";
        const indexLabel = document.createElement("span");
        indexLabel.className = "archive-unit-index";
        indexLabel.textContent = `UNIT PROFILE / ${String(index + 1).padStart(2, "0")}`;
        const title = document.createElement("h3");
        title.textContent = piece.name;
        const stats = document.createElement("div");
        stats.className = "archive-stats";
        [
            ["HEALTH", piece.health],
            ["ATTACK", piece.attack],
            ["COST", piece.cost]
        ].forEach(([label, value]) => {
            const stat = document.createElement("div");
            stat.className = "archive-stat";
            const heading = document.createElement("span");
            heading.textContent = label;
            const number = document.createElement("strong");
            number.textContent = String(value);
            stat.append(heading, number);
            stats.appendChild(stat);
        });
        const kind = document.createElement("span");
        kind.className = "archive-unit-kind";
        kind.textContent = piece.special ? "SPECIAL UNIT" : "FIELD UNIT";
        const movement = document.createElement("p");
        movement.className = "archive-description";
        movement.textContent = movementNotes[piece.id] || piece.description || "이 기물의 이동 정보를 확인하세요.";
        const abilityCard = document.createElement("div");
        abilityCard.className = "archive-ability";
        const abilityLabel = document.createElement("span");
        abilityLabel.className = "archive-ability-label";
        abilityLabel.textContent = ability[0];
        const abilityText = document.createElement("p");
        abilityText.textContent = ability[1];
        abilityCard.append(abilityLabel, abilityText);
        profile.append(indexLabel, title, stats, kind, movement, abilityCard);

        const rangePanel = document.createElement("div");
        rangePanel.className = "archive-range-panel";
        const rangeHeading = document.createElement("div");
        rangeHeading.className = "archive-range-heading";
        const rangeTitle = document.createElement("strong");
        rangeTitle.textContent = "RANGE MAP";
        const rangeText = document.createElement("span");
        rangeText.textContent = `MOVE ${piece.movement} · RANGE ${piece.range}`;
        rangeHeading.append(rangeTitle, rangeText);
        const legend = document.createElement("div");
        legend.className = "archive-range-legend";
        [["legend-move", "이동"], ["legend-attack", "공격"], ["legend-origin", "기물"]].forEach(([className, label]) => {
            const item = document.createElement("span");
            const swatch = document.createElement("i");
            swatch.className = className;
            const text = document.createElement("b");
            text.textContent = label;
            item.append(swatch, text);
            legend.appendChild(item);
        });
        const note = document.createElement("p");
        note.className = "archive-special-note";
        note.textContent = "빈 보드에서 기물의 기본 이동·공격 패턴을 표시합니다. 특수 능력 범위는 설명에 있습니다.";
        rangePanel.append(rangeHeading, buildRange(piece), legend, note);
        detail.append(portrait, profile, rangePanel);
    }

    function renderList() {
        list.replaceChildren(...pieces.map(listItem));
    }

    function selectPiece(piece) {
        selectedPiece = piece;
        renderList();
        renderDetail();
    }

    renderList();
    renderDetail();
    window.NULLFIELD_ARCHIVE = { show: () => { if (selectedPiece) renderDetail(); } };
})();
