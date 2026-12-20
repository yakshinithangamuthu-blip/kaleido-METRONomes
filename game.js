const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = canvas.width;
const H = canvas.height;

const hudLevel = document.getElementById("level");
const hudBpm = document.getElementById("bpm");
const hudSync = document.getElementById("sync");
const hudBeat = document.getElementById("beat");
const message = document.getElementById("message");

const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const overlayBtn = document.getElementById("overlayBtn");

let gameState = "menu";
let currentLevel = 1;
let lastTime = 0;
let elapsed = 0;
let beatTimer = 0;
let beatCount = 0;
let bpm = 60;
let soundEnabled = true;
let audioContext = null;

const gravity = 1500;
const moveSpeed = 280;
const jumpForce = -620;

const keys = {};

let player;
let platforms = [];
let shards = [];
let draggingShard = null;
let pointer = { x: 0, y: 0 };
let exitPortal;
let particles = [];

const levels = {
    1: {
        name: "THE FIRST REFLECTION",
        bpm: 60,
        targets: [300, 540, 780],
        shards: [180, 450, 900],
        platforms: [
            { x: 0, y: 540, w: 200, h: 60, crumble: false },
            { x: 230, y: 465, w: 125, h: 20, crumble: false },
            { x: 390, y: 390, w: 125, h: 20, crumble: true },
            { x: 555, y: 315, w: 125, h: 20, crumble: false },
            { x: 720, y: 390, w: 125, h: 20, crumble: true },
            { x: 875, y: 465, w: 125, h: 20, crumble: false }
        ]
    },

    2: {
        name: "FRACTURED HARMONY",
        bpm: 90,
        targets: [250, 420, 590, 760, 860, 930],
        shards: [120, 280, 500, 650, 800, 980],
        platforms: [
            { x: 0, y: 540, w: 145, h: 60, crumble: false },
            { x: 165, y: 460, w: 105, h: 20, crumble: true },
            { x: 305, y: 375, w: 105, h: 20, crumble: false },
            { x: 450, y: 460, w: 105, h: 20, crumble: true },
            { x: 595, y: 365, w: 105, h: 20, crumble: false },
            { x: 740, y: 455, w: 105, h: 20, crumble: true },
            { x: 875, y: 370, w: 125, h: 20, crumble: false }
        ]
    }
};

function initAudio() {
    if (!audioContext) {
        audioContext = new (
            window.AudioContext || window.webkitAudioContext
        )();
    }

    if (audioContext.state === "suspended") {
        audioContext.resume();
    }
}

function playSound(frequency = 440, duration = 0.1) {
    if (!soundEnabled) return;

    initAudio();

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();

    oscillator.frequency.value = frequency;
    oscillator.type = "sine";

    gain.gain.setValueAtTime(0.12, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(
        0.001,
        audioContext.currentTime + duration
    );

    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
}

function loadLevel(level) {
    currentLevel = level;

    const data = levels[level];

    bpm = data.bpm;
    elapsed = 0;
    beatTimer = 0;
    beatCount = 0;
    particles = [];

    player = {
        x: 45,
        y: 450,
        w: 28,
        h: 42,
        vx: 0,
        vy: 0,
        grounded: false,
        alive: true,
        facing: 1
    };

    platforms = data.platforms.map((p, i) => ({
        ...p,
        originalY: p.y,
        offset: 0,
        phase: i * 0.8,
        active: true,
        collapseTimer: 0,
        warning: false,
        collapsed: false,
        previousTop: p.y
    }));

    shards = data.shards.map((x, i) => ({
        x,
        y: 110,
        target: data.targets[i],
        originalTarget: data.targets[i],
        radius: 17,
        snapped: false,
        index: i,
        lane: level === 2 && i >= 3 ? 2 : 1
    }));

    exitPortal = {
        x: 940,
        y: 405,
        radius: 28
    };

    updateHUD();
}

function startGame() {
    initAudio();
    loadLevel(1);
    gameState = "playing";
    overlay.classList.add("hidden");
    message.textContent =
        "Drag each shard to its glowing target. Move with A/D and jump with SPACE.";
}

function restartLevel() {
    loadLevel(currentLevel);
    gameState = "playing";
    overlay.classList.add("hidden");
}

function updateHUD() {
    hudLevel.textContent = "LEVEL " + currentLevel;
    hudBpm.textContent = "BPM: " + bpm;

    const synced = shards.filter(s => s.snapped).length;
    const percent = Math.round(synced / shards.length * 100);

    hudSync.textContent = "SYNC: " + percent + "%";
    hudBeat.textContent = "BEAT: " + (beatCount % 2 === 0 ? "●" : "○");
}

function updateMetronome(dt) {
    beatTimer += dt;

    const beatDuration = 60 / bpm;

    while (beatTimer >= beatDuration) {
        beatTimer -= beatDuration;
        beatCount++;

        playSound(beatCount % 2 === 0 ? 650 : 420, 0.08);

        if (currentLevel === 2 && beatCount % 8 === 0) {
            bpm = bpm === 90 ? 120 : 90;
            hudBpm.textContent = "BPM: " + bpm;
        }
    }
}

function checkSynchronization() {
    shards.forEach(shard => {
        const distance = Math.abs(shard.x - shard.target);

        if (distance < 24) {
            shard.x = shard.target;
            shard.snapped = true;
        } else {
            shard.snapped = false;
        }
    });

    updateHUD();
}

function updatePlatforms() {
    const synchronized = shards.every(s => s.snapped);

    platforms.forEach((p, i) => {
        p.previousTop = p.y + p.offset;

        if (!p.active || p.collapsed) return;

        if (synchronized) {
            const beat = beatCount % 2 === 0 ? 1 : -1;
            p.offset = Math.sin(
                elapsed * 2 + p.phase
            ) * 7 * beat;
        } else {
            p.offset = 0;
        }
    });
}

function updateCollapsingTiles(dt) {
    platforms.forEach(p => {
        if (!p.crumble || p.collapsed) return;

        if (p.collapseTimer > 0) {
            p.collapseTimer -= dt * 1000;

            if (p.collapseTimer <= 700) {
                p.warning = true;
            }

            if (p.collapseTimer <= 0) {
                p.collapsed = true;
                p.active = false;
                p.offset = 0;
                playSound(130, 0.3);

                for (let i = 0; i < 12; i++) {
                    particles.push({
                        x: p.x + Math.random() * p.w,
                        y: p.y,
                        vx: (Math.random() - 0.5) * 180,
                        vy: Math.random() * 120,
                        life: 1
                    });
                }
            }
        }
    });
}

function updatePlayer(dt) {
    if (!player.alive) return;

    const oldBottom = player.y + player.h;

    player.vx = 0;

    if (keys["ArrowLeft"] || keys["a"] || keys["A"]) {
        player.vx = -moveSpeed;
        player.facing = -1;
    }

    if (keys["ArrowRight"] || keys["d"] || keys["D"]) {
        player.vx = moveSpeed;
        player.facing = 1;
    }

    player.x += player.vx * dt;

    player.x = Math.max(0, Math.min(W - player.w, player.x));

    player.vy += gravity * dt;
    player.y += player.vy * dt;

    player.grounded = false;

    if (player.vy >= 0) {
        platforms.forEach(p => {
            if (!p.active || p.collapsed) return;

            const top = p.y + p.offset;

            const horizontal =
                player.x + player.w > p.x &&
                player.x < p.x + p.w;

            const crossedTop =
                oldBottom <= top + 4 &&
                player.y + player.h >= top;

            if (horizontal && crossedTop) {
                player.y = top - player.h;
                player.vy = 0;
                player.grounded = true;

                if (p.crumble && p.collapseTimer === 0) {
                    p.collapseTimer = 2000;
                    playSound(700, 0.08);
                }
            }
        });
    }

    if (player.y > H + 60) {
        showGameOver();
    }

    // Exit portal collision
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;

    const distance = Math.hypot(
        px - exitPortal.x,
        py - exitPortal.y
    );

    if (distance < exitPortal.radius + 22) {
        const allSynced = shards.every(s => s.snapped);

        if (allSynced) {
            showVictory();
        }
    }
}

function jump() {
    if (gameState !== "playing") return;

    if (player && player.grounded) {
        player.vy = jumpForce;
        player.grounded = false;
        playSound(500, 0.1);
    }
}

function updateParticles(dt) {
    particles.forEach(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 450 * dt;
        p.life -= dt;
    });

    particles = particles.filter(p => p.life > 0);
}

// DRAWING

function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, W, H);

    gradient.addColorStop(0, "#160b2e");
    gradient.addColorStop(0.5, "#32114a");
    gradient.addColorStop(1, "#10091f");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    // Rose window geometry
    ctx.save();
    ctx.translate(500, 300);

    for (let i = 0; i < 16; i++) {
        ctx.rotate(Math.PI / 8);

        ctx.strokeStyle = "rgba(210,130,255,0.16)";
        ctx.lineWidth = 2;

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -340);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, -160, 85, 0, Math.PI * 2);
        ctx.stroke();
    }

    ctx.restore();

    // Background particles
    for (let i = 0; i < 35; i++) {
        const x = (i * 137 + elapsed * 8) % W;
        const y = (i * 73) % H;

        ctx.fillStyle = "rgba(230,170,255,0.45)";
        ctx.fillRect(x, y, 2, 2);
    }
}

function drawPlatforms() {
    platforms.forEach(p => {
        if (p.collapsed) return;

        const y = p.y + p.offset;

        ctx.save();

        ctx.shadowBlur = 15;
        ctx.shadowColor = p.warning ? "#ff3434" : "#28e8ff";

        ctx.fillStyle = p.warning ? "#d72b45" : "#20b9d2";
        ctx.fillRect(p.x, y, p.w, p.h);

        ctx.strokeStyle = p.warning ? "#ffb1b1" : "#a8ffff";
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x, y, p.w, p.h);

        if (p.crumble && p.collapseTimer > 0) {
            ctx.strokeStyle = "#ff5252";
            ctx.beginPath();
            ctx.moveTo(p.x + 15, y + 3);
            ctx.lineTo(p.x + 35, y + 15);
            ctx.lineTo(p.x + 55, y + 5);
            ctx.stroke();

            ctx.fillStyle = "white";
            ctx.font = "bold 12px Arial";
            ctx.fillText(
                Math.max(0, p.collapseTimer / 1000).toFixed(1) + "s",
                p.x + p.w / 2 - 12,
                y - 8
            );
        }

        ctx.restore();
    });
}

function drawShards() {
    shards.forEach(shard => {
        ctx.save();

        // Target
        ctx.beginPath();
        ctx.arc(
            shard.target,
            shard.y,
            shard.radius + 5,
            0,
            Math.PI * 2
        );

        ctx.strokeStyle = shard.snapped ? "#ffe77a" : "#b85bff";
        ctx.lineWidth = 3;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Shard
        ctx.translate(shard.x, shard.y);
        ctx.rotate(Math.PI / 4);

        ctx.shadowBlur = 20;
        ctx.shadowColor = shard.snapped ? "#ffe77a" : "#ee51ff";

        ctx.fillStyle = shard.snapped ? "#ffe77a" : "#d946ff";

        ctx.fillRect(
            -shard.radius,
            -shard.radius,
            shard.radius * 2,
            shard.radius * 2
        );

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.strokeRect(
            -shard.radius,
            -shard.radius,
            shard.radius * 2,
            shard.radius * 2
        );

        ctx.restore();

        ctx.fillStyle = "#ffffff";
        ctx.font = "12px Arial";
        ctx.textAlign = "center";
        ctx.fillText(
            "SHARD " + (shard.index + 1),
            shard.x,
            145
        );
    });
}

function drawMetronome() {
    const x = 500;
    const y = 200;

    const swing = Math.sin(elapsed * bpm / 60 * Math.PI) * 0.5;

    ctx.save();
    ctx.translate(x, y);

    ctx.strokeStyle = "#ffd66b";
    ctx.lineWidth = 6;

    ctx.shadowBlur = 20;
    ctx.shadowColor = "#ffd66b";

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.sin(swing) * 35, -95);
    ctx.stroke();

    ctx.fillStyle = "#ffe37b";
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    ctx.fillStyle = "#ffe8a4";
    ctx.font = "bold 13px Arial";
    ctx.textAlign = "center";
    ctx.fillText("METRONOME", x, y + 25);
}

function drawPlayer() {
    if (!player) return;

    ctx.save();

    ctx.shadowBlur = 15;
    ctx.shadowColor = "#ffffff";

    // Body
    ctx.fillStyle = "#fff0ff";
    ctx.fillRect(player.x, player.y, player.w, player.h);

    // Head
    ctx.fillStyle = "#ffb7ed";
    ctx.beginPath();
    ctx.arc(
        player.x + player.w / 2,
        player.y + 7,
        12,
        0,
        Math.PI * 2
    );
    ctx.fill();

    // Eyes
    ctx.fillStyle = "#24102f";
    ctx.fillRect(
        player.x + (player.facing === 1 ? 18 : 7),
        player.y + 5,
        4,
        4
    );

    ctx.restore();
}

function drawExit() {
    const pulse = 1 + Math.sin(elapsed * 4) * 0.12;

    ctx.save();
    ctx.translate(exitPortal.x, exitPortal.y);
    ctx.scale(pulse, pulse);

    ctx.shadowBlur = 30;
    ctx.shadowColor = "#ffe36c";

    ctx.strokeStyle = "#ffe36c";
    ctx.lineWidth = 6;

    ctx.beginPath();
    ctx.arc(0, 0, exitPortal.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(255,220,90,0.3)";
    ctx.beginPath();
    ctx.arc(0, 0, exitPortal.radius - 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    ctx.fillStyle = "#ffe99b";
    ctx.font = "bold 13px Arial";
    ctx.textAlign = "center";
    ctx.fillText("EXIT", exitPortal.x, exitPortal.y + 48);
}

function drawParticles() {
    particles.forEach(p => {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = "#a9faff";
        ctx.fillRect(p.x, p.y, 5, 5);
    });

    ctx.globalAlpha = 1;
}

function render() {
    drawBackground();

    // Shard puzzle area
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(0, 65, W, 105);

    drawShards();
    drawMetronome();
    drawPlatforms();
    drawExit();
    drawPlayer();
    drawParticles();
}

// GAME STATES

function showVictory() {
    if (gameState !== "playing") return;

    gameState = "victory";
    playSound(850, 0.4);

    overlayTitle.textContent = "HARMONY RESTORED!";
    overlayText.textContent =
        currentLevel === 1
            ? "Level 1 completed! The second rose window is now unlocked."
            : "Congratulations! You completed Kaleido Metronome!";

    overlayBtn.textContent =
        currentLevel === 1 ? "NEXT LEVEL" : "PLAY AGAIN";

    overlay.classList.remove("hidden");
}

function showGameOver() {
    if (gameState !== "playing") return;

    gameState = "gameover";
    playSound(100, 0.5);

    overlayTitle.textContent = "THE GLASS HAS FALLEN!";
    overlayText.textContent =
        "You fell into the fractured void. Try again and master the rhythm.";

    overlayBtn.textContent = "RETRY";
    overlay.classList.remove("hidden");
}

function handleOverlayButton() {
    if (gameState === "menu") {
        startGame();
    } else if (gameState === "victory") {
        if (currentLevel === 1) {
            loadLevel(2);
            gameState = "playing";
            overlay.classList.add("hidden");
        } else {
            startGame();
        }
    } else if (gameState === "gameover") {
        restartLevel();
    } else if (gameState === "paused") {
        gameState = "playing";
        overlay.classList.add("hidden");
    }
}

// MAIN LOOP

function update(dt) {
    if (gameState !== "playing") return;

    elapsed += dt;

    updateMetronome(dt);
    checkSynchronization();
    updatePlatforms();
    updatePlayer(dt);
    updateCollapsingTiles(dt);
    updateParticles(dt);
}

function gameLoop(timestamp) {
    const dt = Math.min(
        (timestamp - lastTime) / 1000 || 0,
        0.033
    );

    lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
}

// INPUT

function getCanvasPosition(event) {
    const rect = canvas.getBoundingClientRect();

    return {
        x: (event.clientX - rect.left) * W / rect.width,
        y: (event.clientY - rect.top) * H / rect.height
    };
}

canvas.addEventListener("pointerdown", event => {
    if (gameState !== "playing") return;

    pointer = getCanvasPosition(event);

    for (const shard of shards) {
        const distance = Math.hypot(
            pointer.x - shard.x,
            pointer.y - shard.y
        );

        if (distance < 32) {
            draggingShard = shard;
            canvas.setPointerCapture(event.pointerId);
            break;
        }
    }
});

canvas.addEventListener("pointermove", event => {
    if (!draggingShard) return;

    pointer = getCanvasPosition(event);

    draggingShard.x = Math.max(
        25,
        Math.min(W - 25, pointer.x)
    );

    draggingShard.snapped = false;
});

canvas.addEventListener("pointerup", () => {
    if (draggingShard) {
        const distance = Math.abs(
            draggingShard.x - draggingShard.target
        );

        if (distance < 24) {
            draggingShard.x = draggingShard.target;
            draggingShard.snapped = true;
            playSound(850, 0.15);
        } else {
            draggingShard.snapped = false;
            playSound(250, 0.1);
        }

        draggingShard = null;
        checkSynchronization();
    }
});

window.addEventListener("keydown", event => {
    if (["ArrowLeft", "ArrowRight", "Space", "ArrowUp"].includes(event.code)) {
        event.preventDefault();
    }

    keys[event.key] = true;

    if (
        event.code === "Space" ||
        event.key === "ArrowUp" ||
        event.key === "w" ||
        event.key === "W"
    ) {
        jump();
    }

    if (event.key.toLowerCase() === "r") {
        if (gameState !== "menu") restartLevel();
    }

    if (event.key === "Escape" && gameState === "playing") {
        gameState = "paused";
        overlayTitle.textContent = "GAME PAUSED";
        overlayText.textContent = "Take a breath and restore the rhythm.";
        overlayBtn.textContent = "RESUME";
        overlay.classList.remove("hidden");
    }
});

window.addEventListener("keyup", event => {
    keys[event.key] = false;
});

// BUTTONS

document.getElementById("startBtn").onclick = startGame;

document.getElementById("pauseBtn").onclick = () => {
    if (gameState === "playing") {
        gameState = "paused";
        overlayTitle.textContent = "GAME PAUSED";
        overlayText.textContent = "Resume your adventure.";
        overlayBtn.textContent = "RESUME";
        overlay.classList.remove("hidden");
    } else if (gameState === "paused") {
        gameState = "playing";
        overlay.classList.add("hidden");
    }
};

document.getElementById("restartBtn").onclick = () => {
    if (gameState !== "menu") restartLevel();
};

document.getElementById("soundBtn").onclick = () => {
    soundEnabled = !soundEnabled;

    document.getElementById("soundBtn").textContent =
        soundEnabled ? "SOUND: ON" : "SOUND: OFF";
};

overlayBtn.onclick = handleOverlayButton;

// INITIALIZE

loadLevel(1);
gameState = "menu";

requestAnimationFrame(gameLoop);