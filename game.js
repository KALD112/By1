const DATA = {
    "أكل": ["شاورما", "كبسة", "برجر", "بيتزا", "سليق", "فلافل", "مطازيز", "جريش", "ورق عنب"],
    "أماكن": ["المطار", "المستشفى", "المدرسة", "السينما", "النادي", "مكة", "الرياض", "دبي", "لندن"],
    "مهن": ["طيار", "طبيب", "مبرمج", "عسكري", "مهندس", "نجار", "حلاق", "مدرس"],
    "أشياء": ["جوال", "سيارة", "ساعة", "نظارة", "مفتاح", "قلم", "كتاب", "شاحن"],
    "عشوائي": [] // Special case handled in code
};

let gameState = {
    mode: 'local', // 'local' or 'online'
    isHost: false,
    roomCode: '',
    playerCount: 3,
    selectedCategory: "أكل",
    imposterIndex: -1,
    secretWord: "",
    currentRevealIndex: 0,
    players: [],
    timerInterval: null,
    secondsElapsed: 0,
    socket: null
};

// DOM Elements
const screenMode = document.getElementById('screen-mode');
const screenMultiplayer = document.getElementById('screen-multiplayer');
const screenLobby = document.getElementById('screen-lobby');
const screenStart = document.getElementById('screen-start');
const screenReveal = document.getElementById('screen-reveal');
const screenGame = document.getElementById('screen-game');
const screenResult = document.getElementById('screen-result');

// Mode Selection
function setMode(mode) {
    gameState.mode = mode;
    if (mode === 'local') {
        showScreen('start');
        document.getElementById('setup-back-btn').onclick = () => showScreen('mode');
        document.getElementById('player-count-setup').classList.remove('hidden');
    } else {
        showScreen('multiplayer');
        initSocket();
    }
}

// Socket initialization
function initSocket() {
    if (typeof io === 'undefined') {
        alert("تنبيه: يجب تشغيل السيرفر (npm start) لتفعيل خاصية الأونلاين.");
        return;
    }
    if (gameState.socket) return;
    
    gameState.socket = io();

    gameState.socket.on('roomCreated', ({ roomCode, players }) => {
        gameState.roomCode = roomCode;
        gameState.isHost = true;
        document.getElementById('room-code-display').textContent = roomCode;
        document.getElementById('host-start-btn').classList.remove('hidden');
        updateLobbyPlayers(players);
        showScreen('lobby');
    });

    gameState.socket.on('joinedSuccess', ({ roomCode, players }) => {
        gameState.roomCode = roomCode;
        gameState.isHost = false;
        document.getElementById('room-code-display').textContent = roomCode;
        document.getElementById('guest-msg').classList.remove('hidden');
        updateLobbyPlayers(players);
        showScreen('lobby');
    });

    gameState.socket.on('playerJoined', ({ players }) => {
        updateLobbyPlayers(players);
    });

    gameState.socket.on('gameStarted', ({ secretWord, imposterIndex, category }) => {
        gameState.secretWord = secretWord;
        gameState.imposterIndex = imposterIndex;
        gameState.selectedCategory = category;
        gameState.playerCount = document.querySelectorAll('.lobby-player').length;
        
        // Find my index in the lobby list
        const myId = gameState.socket.id;
        const players = Array.from(document.querySelectorAll('.lobby-player'));
        const myIndex = players.findIndex(p => p.getAttribute('data-id') === myId);
        
        gameState.currentRevealIndex = myIndex;
        setupOnlineRevealUI();
        showScreen('reveal');
    });

    gameState.socket.on('imposterRevealed', () => {
        revealImposter(false); // don't emit back
    });

    gameState.socket.on('error', (msg) => alert(msg));
}

function createRoom() {
    if (!gameState.socket) return initSocket();
    gameState.socket.emit('createRoom');
}

function joinRoom() {
    const code = document.getElementById('room-input').value.toUpperCase();
    if (!code) return alert("ادخل كود الغرفة");
    if (!gameState.socket) return initSocket();
    gameState.socket.emit('joinRoom', code);
}

function updateLobbyPlayers(players) {
    const list = document.getElementById('lobby-players');
    const countBadge = document.getElementById('current-players-count');
    list.innerHTML = '';
    players.forEach((p, i) => {
        const div = document.createElement('div');
        div.className = 'lobby-player';
        div.setAttribute('data-id', p.id);
        div.innerHTML = `<span>اللاعب ${i+1}</span> <span>${p.id === gameState.socket?.id ? '(أنت)' : ''}</span>`;
        list.appendChild(div);
    });
    if (countBadge) countBadge.textContent = players.length;
}

function copyRoomCode() {
    const code = document.getElementById('room-code-display').textContent;
    navigator.clipboard.writeText(code).then(() => {
        const btn = document.querySelector('.copy-btn');
        const icon = btn.querySelector('i');
        btn.style.background = '#10b981'; // Green
        alert("تم نسخ الكود! أرسله لأخوياك 🚀");
        setTimeout(() => {
            btn.style.background = '';
        }, 2000);
    });
}

function leaveRoom() {
    location.reload(); // Simple way to reset state and disconnect
}

// Multiplayer Setup Screen
function hostStartGame() {
    showScreen('start');
    document.getElementById('player-count-setup').classList.add('hidden');
    document.getElementById('setup-back-btn').onclick = () => showScreen('lobby');
}

// Initialization of Categories
function initCategories() {
    const list = document.getElementById('category-list');
    list.innerHTML = '';
    Object.keys(DATA).forEach((cat) => {
        const btn = document.createElement('div');
        btn.className = `cat-btn ${cat === gameState.selectedCategory ? 'active' : ''}`;
        btn.textContent = cat;
        btn.onclick = () => selectCategory(cat, btn);
        list.appendChild(btn);
    });
}

function selectCategory(cat, el) {
    gameState.selectedCategory = cat;
    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
}

function changePlayerCount(delta) {
    const newCount = gameState.playerCount + delta;
    if (newCount >= 3 && newCount <= 10) {
        gameState.playerCount = newCount;
        document.getElementById('player-count').textContent = newCount;
    }
}

// Game Flow
function startGame() {
    let categoryToUse = gameState.selectedCategory;
    if (categoryToUse === "عشوائي") {
        const categories = Object.keys(DATA).filter(c => c !== "عشوائي");
        categoryToUse = categories[Math.floor(Math.random() * categories.length)];
    }

    const words = DATA[categoryToUse];
    gameState.secretWord = words[Math.floor(Math.random() * words.length)];
    
    if (gameState.mode === 'online' && gameState.isHost) {
        const pCount = document.querySelectorAll('.lobby-player').length;
        gameState.imposterIndex = Math.floor(Math.random() * pCount);
        gameState.socket.emit('startGame', {
            roomCode: gameState.roomCode,
            secretWord: gameState.secretWord,
            imposterIndex: gameState.imposterIndex,
            category: categoryToUse
        });
    } else {
        gameState.imposterIndex = Math.floor(Math.random() * gameState.playerCount);
        gameState.currentRevealIndex = 0;
        showScreen('reveal');
        setupRevealUI();
    }
}

function setupRevealUI() {
    const isImposter = gameState.currentRevealIndex === gameState.imposterIndex;
    document.getElementById('reveal-title').textContent = `اللاعب رقم ${gameState.currentRevealIndex + 1}`;
    document.getElementById('reveal-instr').textContent = "مرر الجوال ولا تخلي أحد يشوف!";
    
    const card = document.getElementById('main-card');
    card.classList.remove('flipped');
    
    updateCardContent(isImposter);

    document.getElementById('next-player-btn').classList.add('hidden');
    document.getElementById('finish-reveal-btn').classList.add('hidden');
    lucide.createIcons();
}

function setupOnlineRevealUI() {
    const isImposter = gameState.currentRevealIndex === gameState.imposterIndex;
    document.getElementById('reveal-title').textContent = "دورك!";
    document.getElementById('reveal-instr').textContent = "اضغط للتعرف على دورك في هذه الجولة";
    
    const card = document.getElementById('main-card');
    card.classList.remove('flipped');
    
    updateCardContent(isImposter);

    document.getElementById('next-player-btn').classList.add('hidden');
    document.getElementById('finish-reveal-btn').classList.remove('hidden');
    lucide.createIcons();
}

function updateCardContent(isImposter) {
    const roleText = document.getElementById('role-text');
    const roleSub = document.getElementById('role-sub');
    const roleIcon = document.getElementById('role-icon');

    if (isImposter) {
        roleText.textContent = "برا السالفة";
        roleSub.textContent = "حاول ترقّع وتعرف السالفة!";
        roleIcon.innerHTML = '<i data-lucide="ghost"></i>';
    } else {
        roleText.textContent = gameState.secretWord;
        roleSub.textContent = "أنت داخل السالفة";
        roleIcon.innerHTML = '<i data-lucide="user-check"></i>';
    }
}

// Card Flip Logic
document.getElementById('main-card').addEventListener('click', function() {
    if (!this.classList.contains('flipped')) {
        this.classList.add('flipped');
        
        if (gameState.mode === 'local') {
            if (gameState.currentRevealIndex < gameState.playerCount - 1) {
                document.getElementById('next-player-btn').classList.remove('hidden');
            } else {
                document.getElementById('finish-reveal-btn').classList.remove('hidden');
            }
        }
    }
});

function nextReveal() {
    gameState.currentRevealIndex++;
    setupRevealUI();
}

function startInGame() {
    showScreen('game');
    document.getElementById('game-cat-name').textContent = gameState.selectedCategory;
    
    // Timer
    gameState.secondsElapsed = 0;
    if (gameState.timerInterval) clearInterval(gameState.timerInterval);
    gameState.timerInterval = setInterval(() => {
        gameState.secondsElapsed++;
        const mins = Math.floor(gameState.secondsElapsed / 60).toString().padStart(2, '0');
        const secs = (gameState.secondsElapsed % 60).toString().padStart(2, '0');
        document.getElementById('game-timer').textContent = `${mins}:${secs}`;
    }, 1000);

    const grid = document.getElementById('player-status-grid');
    grid.innerHTML = '';
    
    if (gameState.mode === 'online') {
        const playersCount = document.querySelectorAll('.lobby-player').length;
        for (let i = 0; i < playersCount; i++) {
            const badge = document.createElement('div');
            badge.className = 'player-badge';
            badge.textContent = `لاعب ${i + 1}`;
            grid.appendChild(badge);
        }
        // Only host can reveal imposter online
        if (!gameState.isHost) {
            document.getElementById('reveal-imposter-btn').classList.add('hidden');
        } else {
            document.getElementById('reveal-imposter-btn').classList.remove('hidden');
        }
    } else {
        for (let i = 0; i < gameState.playerCount; i++) {
            const badge = document.createElement('div');
            badge.className = 'player-badge';
            badge.textContent = `اللاعب ${i + 1}`;
            grid.appendChild(badge);
        }
        document.getElementById('reveal-imposter-btn').classList.remove('hidden');
    }
}

function revealImposter(sync = true) {
    if (sync && gameState.mode === 'online' && gameState.isHost) {
        gameState.socket.emit('revealImposter', gameState.roomCode);
    }
    
    clearInterval(gameState.timerInterval);
    showScreen('result');
    document.getElementById('imposter-name').textContent = `اللاعب رقم ${gameState.imposterIndex + 1}`;
    document.getElementById('final-word').textContent = gameState.secretWord;
}

function resetToStart() {
    if (gameState.mode === 'online') {
        showScreen('lobby');
    } else {
        showScreen('mode');
    }
}

// Utility
function showScreen(id) {
    const screens = document.querySelectorAll('.screen');
    screens.forEach(s => s.classList.remove('active'));
    document.getElementById(`screen-${id}`).classList.add('active');
}

// Init on load
initCategories();
