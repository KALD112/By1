const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

const rooms = new Map();

function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No O, 0, I, 1 to avoid confusion
    let code = '';
    for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('createRoom', () => {
        const roomCode = generateRoomCode();
        rooms.set(roomCode, {
            host: socket.id,
            players: [{ id: socket.id, name: 'المضيّف (أنت)' }],
            gameState: 'lobby'
        });
        socket.join(roomCode);
        socket.emit('roomCreated', { roomCode, players: rooms.get(roomCode).players });
    });

    socket.on('joinRoom', (roomCode) => {
        const room = rooms.get(roomCode.toUpperCase());
        if (room) {
            const player = { id: socket.id, name: `لاعب ${room.players.length + 1}` };
            room.players.push(player);
            socket.join(roomCode.toUpperCase());
            io.to(roomCode.toUpperCase()).emit('playerJoined', { players: room.players });
            socket.emit('joinedSuccess', { roomCode, players: room.players });
        } else {
            socket.emit('error', 'الغرفة غير موجودة!');
        }
    });

    socket.on('startGame', ({ roomCode, secretWord, imposterIndex, category }) => {
        const room = rooms.get(roomCode);
        if (room && room.host === socket.id) {
            room.gameState = 'playing';
            io.to(roomCode).emit('gameStarted', { secretWord, imposterIndex, category });
        }
    });

    socket.on('revealImposter', (roomCode) => {
        const room = rooms.get(roomCode);
        if (room) {
            io.to(roomCode).emit('imposterRevealed');
        }
    });

    socket.on('disconnect', () => {
        // Simple cleanup
        rooms.forEach((room, code) => {
            const index = room.players.findIndex(p => p.id === socket.id);
            if (index !== -1) {
                room.players.splice(index, 1);
                io.to(code).emit('playerLeft', { players: room.players });
            }
        });
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running at port: ${PORT}`);
});
