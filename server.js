const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// In-memory room store
const rooms = new Map();

// API: Create room
app.get('/api/create-room', (req, res) => {
  const roomId = uuidv4().slice(0, 8);
  rooms.set(roomId, {
    videoUrl: '',
    currentTime: 0,
    isPlaying: false,
    users: [],
    messages: []
  });
  res.json({ roomId });
});

// API: Check if room exists
app.get('/api/room/:roomId', (req, res) => {
  const { roomId } = req.params;
  if (rooms.has(roomId)) {
    const room = rooms.get(roomId);
    res.json({ exists: true, userCount: room.users.length });
  } else {
    res.json({ exists: false });
  }
});

// Serve room page
app.get('/room', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'room.html'));
});

// Socket.IO
io.on('connection', (socket) => {
  let currentRoom = null;
  let username = null;

  socket.on('join-room', (data) => {
    const { roomId, name } = data;
    currentRoom = roomId;
    username = name || 'Anonim';

    // Create room if it doesn't exist
    if (!rooms.has(roomId)) {
      rooms.set(roomId, {
        videoUrl: '',
        currentTime: 0,
        isPlaying: false,
        users: [],
        messages: []
      });
    }

    const room = rooms.get(roomId);
    const user = { id: socket.id, name: username };
    room.users.push(user);
    socket.join(roomId);

    // Send current room state to the newcomer
    socket.emit('room-state', {
      videoUrl: room.videoUrl,
      currentTime: room.currentTime,
      isPlaying: room.isPlaying,
      users: room.users,
      messages: room.messages.slice(-50) // last 50 messages
    });

    // Notify others
    socket.to(roomId).emit('user-joined', { user, userCount: room.users.length });

    // Broadcast updated user list
    io.to(roomId).emit('user-list', { users: room.users });

    console.log(`${username} joined room ${roomId} (${room.users.length} users)`);
  });

  // Video URL changed
  socket.on('video-url', (data) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;

    room.videoUrl = data.url;
    room.currentTime = 0;
    room.isPlaying = false;

    socket.to(currentRoom).emit('video-url', { url: data.url, changedBy: username });
    console.log(`Video URL changed in room ${currentRoom}: ${data.url}`);
  });

  // Sync state (play, pause, seek)
  socket.on('sync-state', (data) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;

    room.currentTime = data.currentTime;
    room.isPlaying = data.isPlaying;

    socket.to(currentRoom).emit('sync-state', {
      currentTime: data.currentTime,
      isPlaying: data.isPlaying,
      action: data.action,
      by: username
    });
  });

  // Chat message
  socket.on('chat-message', (data) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;

    const message = {
      id: uuidv4().slice(0, 8),
      user: username,
      text: data.text,
      timestamp: Date.now()
    };

    room.messages.push(message);
    // Keep only last 100 messages
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }

    io.to(currentRoom).emit('chat-message', message);
  });

  // Disconnect
  socket.on('disconnect', () => {
    if (currentRoom && rooms.has(currentRoom)) {
      const room = rooms.get(currentRoom);
      room.users = room.users.filter(u => u.id !== socket.id);

      io.to(currentRoom).emit('user-left', { name: username, userCount: room.users.length });
      io.to(currentRoom).emit('user-list', { users: room.users });

      console.log(`${username} left room ${currentRoom} (${room.users.length} users)`);

      // Clean up empty rooms after a delay
      if (room.users.length === 0) {
        setTimeout(() => {
          if (rooms.has(currentRoom) && rooms.get(currentRoom).users.length === 0) {
            rooms.delete(currentRoom);
            console.log(`Room ${currentRoom} deleted (empty)`);
          }
        }, 60000); // 1 minute
      }
    }
  });
});

const HOST = '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`🎬 Watch Together server running at http://${HOST}:${PORT}`);
});
