const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const { GameState } = require('./gameLogic');

const app = express();
app.use(cors());

// 提供靜態檔案 (Vue/Vite 編譯後的前端)
const distPath = path.join(__dirname, '../client/dist');
console.log('Serving static files from:', distPath);
app.use(express.static(distPath));

// 捕捉所有未匹配的路由，回傳 index.html (SPA Fallback)
app.get('*', (req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const gameState = new GameState();

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);
  
  socket.on('joinGame', (data) => {
    // 建立新玩家，傳入職業選擇
    gameState.addPlayer(socket.id, data.character);
    // 廣播給其他玩家
    socket.broadcast.emit('playerJoined', socket.id);
  });

  socket.on('input', (inputs) => {
    gameState.setPlayerInput(socket.id, inputs);
  });

  socket.on('disconnect', () => {
    console.log('Player disconnected:', socket.id);
    gameState.removePlayer(socket.id);
    io.emit('playerLeft', socket.id);
  });
});

// Game Loop: 60 TPS
const TICK_RATE = 1000 / 60;
setInterval(() => {
  gameState.update();
  io.emit('stateUpdate', gameState.getState());
}, TICK_RATE);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
