// ═══════════════════════════════════════════
// Watch Together – Client Application
// ═══════════════════════════════════════════

(() => {
  // ──── State ────
  const state = {
    socket: null,
    roomId: null,
    username: null,
    player: null,
    playerType: null, // 'youtube' | 'video'
    isRemoteAction: false, // flag to prevent sync loops
    ytReady: false,
  };

  // ──── DOM Elements ────
  const $ = (sel) => document.querySelector(sel);
  const usernameModal = $('#username-modal');
  const usernameInput = $('#username-input');
  const usernameSubmit = $('#username-submit');
  const roomApp = $('#room-app');
  const roomIdDisplay = $('#room-id-display');
  const copyRoomBtn = $('#copy-room-btn');
  const userCountText = $('#user-count-text');
  const videoUrlInput = $('#video-url-input');
  const loadVideoBtn = $('#load-video-btn');
  const playerWrapper = $('#player-wrapper');
  const playerPlaceholder = $('#player-placeholder');
  const playerContainer = $('#player-container');
  const chatMessages = $('#chat-messages');
  const chatInput = $('#chat-input');
  const sendChatBtn = $('#send-chat-btn');
  const chatSidebar = $('#chat-sidebar');
  const closeChatBtn = $('#close-chat-btn');
  const mobileChatBtn = $('#mobile-chat-btn');

  // ──── Init ────
  function init() {
    const params = new URLSearchParams(window.location.search);
    state.roomId = params.get('id');

    if (!state.roomId) {
      window.location.href = '/';
      return;
    }

    roomIdDisplay.textContent = state.roomId;

    // Show username modal
    usernameSubmit.addEventListener('click', handleUsernameSubmit);
    usernameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleUsernameSubmit();
    });

    // Other event listeners
    copyRoomBtn.addEventListener('click', copyRoomId);
    loadVideoBtn.addEventListener('click', handleLoadVideo);
    videoUrlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleLoadVideo();
    });
    sendChatBtn.addEventListener('click', handleSendChat);
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleSendChat();
    });

    // Mobile chat toggle
    if (mobileChatBtn) {
      mobileChatBtn.addEventListener('click', () => {
        chatSidebar.classList.toggle('open');
      });
    }
    if (closeChatBtn) {
      closeChatBtn.addEventListener('click', () => {
        chatSidebar.classList.remove('open');
      });
    }

    // Load YouTube IFrame API
    loadYouTubeAPI();
  }

  // ──── Username Submit ────
  function handleUsernameSubmit() {
    const name = usernameInput.value.trim();
    if (!name) {
      usernameInput.style.borderColor = '#f87171';
      usernameInput.focus();
      setTimeout(() => usernameInput.style.borderColor = '', 1500);
      return;
    }
    state.username = name;
    usernameModal.style.display = 'none';
    roomApp.style.display = 'flex';

    // Show mobile chat button
    if (window.innerWidth <= 768 && mobileChatBtn) {
      mobileChatBtn.style.display = 'flex';
    }

    connectSocket();
  }

  // ──── Socket Connection ────
  function connectSocket() {
    state.socket = io();

    state.socket.on('connect', () => {
      state.socket.emit('join-room', {
        roomId: state.roomId,
        name: state.username
      });
    });

    // Room state (on join)
    state.socket.on('room-state', (data) => {
      // Update user count
      updateUserCount(data.users.length);

      // Load existing messages
      data.messages.forEach(msg => appendChatMessage(msg));

      // Load video if there is one
      if (data.videoUrl) {
        videoUrlInput.value = data.videoUrl;
        loadVideo(data.videoUrl, data.currentTime, data.isPlaying);
      }
    });

    // User joined/left
    state.socket.on('user-list', (data) => {
      updateUserCount(data.users.length);
    });

    state.socket.on('user-joined', (data) => {
      appendSystemMessage(`${data.user.name} odaya katıldı`);
    });

    state.socket.on('user-left', (data) => {
      appendSystemMessage(`${data.name} odadan ayrıldı`);
    });

    // Video URL change from another user
    state.socket.on('video-url', (data) => {
      videoUrlInput.value = data.url;
      loadVideo(data.url, 0, false);
      appendSystemMessage(`${data.changedBy} yeni bir video yükledi`);
    });

    // Sync state from another user
    state.socket.on('sync-state', (data) => {
      state.isRemoteAction = true;
      applySyncState(data);
      setTimeout(() => { state.isRemoteAction = false; }, 500);

      if (data.action === 'play') {
        appendSystemMessage(`${data.by} videoyu oynatmaya başladı`);
      } else if (data.action === 'pause') {
        appendSystemMessage(`${data.by} videoyu durdurdu`);
      } else if (data.action === 'seek') {
        appendSystemMessage(`${data.by} videoyu ileri/geri sardı`);
      }
    });

    // Chat message
    state.socket.on('chat-message', (msg) => {
      appendChatMessage(msg);
    });
  }

  // ──── Video Loading ────
  function handleLoadVideo() {
    const url = videoUrlInput.value.trim();
    if (!url) {
      videoUrlInput.focus();
      videoUrlInput.style.borderColor = '#f87171';
      setTimeout(() => videoUrlInput.style.borderColor = '', 1500);
      return;
    }

    loadVideo(url, 0, false);
    state.socket.emit('video-url', { url });
  }

  function loadVideo(url, startTime = 0, autoplay = false) {
    playerPlaceholder.style.display = 'none';
    playerContainer.style.display = 'flex';
    playerContainer.innerHTML = '';

    const ytId = extractYouTubeId(url);

    if (ytId) {
      loadYouTubeVideo(ytId, startTime, autoplay);
    } else {
      loadGenericVideo(url, startTime, autoplay);
    }
  }

  // ──── YouTube ────
  function loadYouTubeAPI() {
    if (window.YT && window.YT.Player) {
      state.ytReady = true;
      return;
    }
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }

  window.onYouTubeIframeAPIReady = () => {
    state.ytReady = true;
  };

  function extractYouTubeId(url) {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
      /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/
    ];
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) return match[1];
    }
    return null;
  }

  function loadYouTubeVideo(videoId, startTime, autoplay) {
    state.playerType = 'youtube';

    // Create div for YT player
    const div = document.createElement('div');
    div.id = 'yt-player';
    playerContainer.appendChild(div);

    const waitForYT = () => {
      if (!state.ytReady) {
        setTimeout(waitForYT, 100);
        return;
      }

      state.player = new YT.Player('yt-player', {
        videoId: videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: autoplay ? 1 : 0,
          start: Math.floor(startTime),
          controls: 1,
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onReady: (event) => {
            if (startTime > 0) {
              event.target.seekTo(startTime, true);
            }
            if (autoplay) {
              event.target.playVideo();
            }
          },
          onStateChange: onYTStateChange,
        }
      });
    };

    waitForYT();
  }

  let lastYTState = -1;
  let seekCheckInterval = null;

  function onYTStateChange(event) {
    if (state.isRemoteAction) return;

    const ytState = event.data;
    const currentTime = state.player.getCurrentTime();

    if (ytState === YT.PlayerState.PLAYING) {
      state.socket.emit('sync-state', {
        currentTime,
        isPlaying: true,
        action: 'play'
      });

      // Start seek detection
      startSeekDetection();
    } else if (ytState === YT.PlayerState.PAUSED) {
      state.socket.emit('sync-state', {
        currentTime,
        isPlaying: false,
        action: 'pause'
      });

      stopSeekDetection();
    }

    lastYTState = ytState;
  }

  function startSeekDetection() {
    stopSeekDetection();
    let lastTime = state.player ? state.player.getCurrentTime() : 0;

    seekCheckInterval = setInterval(() => {
      if (!state.player || state.isRemoteAction) return;

      try {
        const currentTime = state.player.getCurrentTime();
        const diff = Math.abs(currentTime - lastTime);

        // If time jumped more than 2 seconds, it's a seek
        if (diff > 2 && lastTime > 0) {
          state.socket.emit('sync-state', {
            currentTime,
            isPlaying: true,
            action: 'seek'
          });
        }

        lastTime = currentTime;
      } catch (e) {
        // Player might be destroyed
        stopSeekDetection();
      }
    }, 1000);
  }

  function stopSeekDetection() {
    if (seekCheckInterval) {
      clearInterval(seekCheckInterval);
      seekCheckInterval = null;
    }
  }

  // ──── Generic Video ────
  function loadGenericVideo(url, startTime, autoplay) {
    state.playerType = 'video';

    const video = document.createElement('video');
    video.src = url;
    video.controls = true;
    video.currentTime = startTime;
    video.style.maxWidth = '100%';
    video.style.maxHeight = '100%';

    if (autoplay) {
      video.autoplay = true;
    }

    video.addEventListener('play', () => {
      if (state.isRemoteAction) return;
      state.socket.emit('sync-state', {
        currentTime: video.currentTime,
        isPlaying: true,
        action: 'play'
      });
    });

    video.addEventListener('pause', () => {
      if (state.isRemoteAction) return;
      state.socket.emit('sync-state', {
        currentTime: video.currentTime,
        isPlaying: false,
        action: 'pause'
      });
    });

    video.addEventListener('seeked', () => {
      if (state.isRemoteAction) return;
      state.socket.emit('sync-state', {
        currentTime: video.currentTime,
        isPlaying: !video.paused,
        action: 'seek'
      });
    });

    playerContainer.appendChild(video);
    state.player = video;
  }

  // ──── Apply Sync State ────
  function applySyncState(data) {
    if (state.playerType === 'youtube' && state.player && state.player.seekTo) {
      try {
        state.player.seekTo(data.currentTime, true);
        if (data.isPlaying) {
          state.player.playVideo();
        } else {
          state.player.pauseVideo();
        }
      } catch (e) {
        console.error('YT sync error:', e);
      }
    } else if (state.playerType === 'video' && state.player) {
      state.player.currentTime = data.currentTime;
      if (data.isPlaying) {
        state.player.play().catch(() => {});
      } else {
        state.player.pause();
      }
    }
  }

  // ──── Chat ────
  function handleSendChat() {
    const text = chatInput.value.trim();
    if (!text) return;
    state.socket.emit('chat-message', { text });
    chatInput.value = '';
    chatInput.focus();
  }

  function appendChatMessage(msg) {
    const div = document.createElement('div');
    div.className = 'chat-message';

    const time = new Date(msg.timestamp);
    const timeStr = time.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

    div.innerHTML = `
      <div class="msg-header">
        <span class="msg-user">${escapeHtml(msg.user)}</span>
        <span class="msg-time">${timeStr}</span>
      </div>
      <div class="msg-text">${escapeHtml(msg.text)}</div>
    `;

    chatMessages.appendChild(div);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function appendSystemMessage(text) {
    const div = document.createElement('div');
    div.className = 'chat-message system-msg';
    div.innerHTML = `<div class="msg-text">${escapeHtml(text)}</div>`;
    chatMessages.appendChild(div);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // ──── Helpers ────
  function updateUserCount(count) {
    userCountText.textContent = `${count} kişi`;
  }

  function copyRoomId() {
    const url = window.location.href;
    navigator.clipboard.writeText(url).then(() => {
      showToast('Oda linki kopyalandı! 📋');
    }).catch(() => {
      // Fallback
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      showToast('Oda linki kopyalandı! 📋');
    });
  }

  function showToast(message) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // ──── Start ────
  init();
})();
