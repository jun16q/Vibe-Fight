import { io } from 'socket.io-client';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const uiLayer = document.getElementById('ui-layer');

// For local testing, we assume the server is running on localhost:3000
// When deploying, this should point to your server URL.
const socket = io('http://localhost:3000');

let gameState = null;
let myId = null;

// Input state
const inputs = {
  w: false,
  a: false,
  s: false,
  d: false,
  j: false,
  k: false,
  dash: false
};

const lastTap = { a: 0, d: 0 };
const DOUBLE_TAP_TIME = 250; // ms

// Keyboard listeners
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'j', 'k'].includes(key)) {
    if (!inputs[key]) {
      // Key just pressed
      if (key === 'a' || key === 'd') {
        const now = Date.now();
        if (now - lastTap[key] < DOUBLE_TAP_TIME) {
          inputs.dash = true;
        }
        lastTap[key] = now;
      }
    }
    inputs[key] = true;
    socket.emit('input', inputs);
  }
});

window.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'j', 'k'].includes(key)) {
    inputs[key] = false;
    // Turn off dash if neither A nor D is pressed
    if (!inputs.a && !inputs.d) {
      inputs.dash = false;
    }
    socket.emit('input', inputs);
  }
});

socket.on('connect', () => {
  console.log('Connected to server');
  myId = socket.id;
});

socket.on('stateUpdate', (state) => {
  gameState = state;
  updateUI();
});

function updateUI() {
  if (!gameState) return;
  
  let html = '';
  // Sort players to keep UI order consistent (e.g. by ID)
  const playerIds = Object.keys(gameState.players).sort();
  
  playerIds.forEach(id => {
    const p = gameState.players[id];
    let dmgClass = 'dmg-low';
    if (p.damage > 50) dmgClass = 'dmg-med';
    if (p.damage > 100) dmgClass = 'dmg-high';
    if (p.damage > 150) dmgClass = 'dmg-fatal';
    
    const isMe = id === myId ? '(You)' : '';
    
    html += `
      <div class="player-ui" style="border-bottom-color: ${p.color}">
        <div style="color: ${p.color}; font-size: 12px;">P${playerIds.indexOf(id) + 1} ${isMe}</div>
        <div class="damage ${dmgClass}">${Math.floor(p.damage)}%</div>
        <div class="lives">Lives: ${p.lives}</div>
      </div>
    `;
  });
  
  if (uiLayer.innerHTML !== html) {
    uiLayer.innerHTML = html;
  }
}

function render() {
  // Clear canvas without trail effect to prevent visual lag
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  if (!gameState) {
    requestAnimationFrame(render);
    return;
  }

  // Draw platforms
  ctx.fillStyle = '#555';
  gameState.platforms.forEach(plat => {
    ctx.fillRect(plat.x, plat.y, plat.width, plat.height);
    // Add some styling to the platform
    ctx.fillStyle = '#777';
    ctx.fillRect(plat.x, plat.y, plat.width, 5);
  });

  // Draw players
  Object.values(gameState.players).forEach(p => {
    // Draw character body (placeholder box)
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.width, p.height);

    // Draw eyes to show facing direction
    ctx.fillStyle = 'white';
    const eyeOffsetX = p.facingRight ? 25 : 5;
    ctx.fillRect(p.x + eyeOffsetX, p.y + 10, 10, 10);
    
    // Draw hitstun effect
    if (p.state === 'hitstun') {
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x - 2, p.y - 2, p.width + 4, p.height + 4);
    }

    // Draw active hitbox (attacks)
    if (p.activeHitbox) {
      ctx.fillStyle = 'rgba(255, 0, 0, 0.5)';
      const hbX = p.x + p.activeHitbox.offsetX;
      const hbY = p.y + p.activeHitbox.offsetY;
      ctx.fillRect(hbX, hbY, p.activeHitbox.width, p.activeHitbox.height);
    }

    // Draw player tag above head
    ctx.fillStyle = 'white';
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(p.id === myId ? 'P1' : 'P2', p.x + p.width/2, p.y - 10);
  });

  requestAnimationFrame(render);
}

// Start render loop
render();
