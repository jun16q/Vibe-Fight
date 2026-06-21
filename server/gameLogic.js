class GameState {
  constructor() {
    this.players = {};
    this.projectiles = []; // 如果有投射物
    this.platforms = [
      { x: 200, y: 500, width: 600, height: 20, isMainStage: true }, // 主舞台 (Main Stage)
      { x: 250, y: 380, width: 140, height: 10 }, // 左邊平台 (Left Platform)
      { x: 610, y: 380, width: 140, height: 10 }, // 右邊平台 (Right Platform)
      { x: 425, y: 260, width: 150, height: 10 }  // 中上平台 (Top-Middle Platform)
    ];
    this.blastZones = {
      minX: -500,
      maxX: 1500,
      minY: -500,
      maxY: 1500
    };
    // Colors for different players
    this.colors = ['#ff4444', '#4444ff', '#44ff44', '#ffff44'];
    this.playerCount = 0;
  }

  addPlayer(id, charType) {
    const color = charType === 'mage' ? '#4444ff' : '#ff4444';
    this.playerCount++;

    this.players[id] = {
      id: id,
      x: 400 + (Math.random() * 200 - 100),
      y: 300,
      vx: 0,
      vy: 0,
      width: 40,
      height: 40,
      color: color,
      damage: 0,
      lives: 3,
      facingRight: true,
      isGrounded: false,
      doubleJumpUsed: false,
      state: 'idle', // idle, hitstun, attacking
      stateTimer: 0,
      inputs: { w: false, a: false, s: false, d: false, j: false, k: false },
      prevInputs: { w: false, a: false, s: false, d: false, j: false, k: false },
      charType: charType || 'assassin',
      lastAttack: 0,
      activeHitbox: null // { offsetX, offsetY, width, height, damage, knockback, duration }
    };
  }

  removePlayer(id) {
    delete this.players[id];
  }

  setPlayerInput(id, inputs) {
    if (this.players[id]) {
      this.players[id].prevInputs = { ...this.players[id].inputs };
      this.players[id].inputs = inputs;
    }
  }

  update() {
    // Physics constants
    const gravity = 1.5;
    const maxFallSpeed = 24;
    const friction = 0.8;
    const airFriction = 0.95;
    const jumpForce = -22;

    for (let id in this.players) {
      let p = this.players[id];

      // Respawn check
      if (p.x < this.blastZones.minX || p.x > this.blastZones.maxX ||
        p.y < this.blastZones.minY || p.y > this.blastZones.maxY) {
        this.dieAndRespawn(p);
        continue;
      }

      // State timer
      if (p.stateTimer > 0) {
        p.stateTimer--;
        if (p.stateTimer <= 0) {
          p.state = 'idle';
          p.activeHitbox = null;
        }
      }

      // Hitbox update
      if (p.activeHitbox) {
        p.activeHitbox.duration--;
        if (p.activeHitbox.duration <= 0) {
          p.activeHitbox = null;
        } else {
          this.checkCollisions(p);
        }
      }

      // Input handling if not in hitstun
      if (p.state !== 'hitstun') {
        const moveSpeed = p.charType === 'assassin' ? 2.5 : 1.5;

        // Movement (Disabled while attacking so they can't walk during Jab/Dash)
        if (p.inputs.a && p.state !== 'attacking') {
          p.vx -= moveSpeed;
          p.facingRight = false;
        }
        if (p.inputs.d && p.state !== 'attacking') {
          p.vx += moveSpeed;
          p.facingRight = true;
        }

        // Jump & Double Jump (Allow Jump Canceling)
        if (p.inputs.w && !p.prevInputs.w) {
          if (p.isGrounded || !p.doubleJumpUsed) {
            p.vy = jumpForce;

            if (!p.isGrounded) {
              p.doubleJumpUsed = true;
            }
            p.isGrounded = false;

            // Interrupt attack if currently attacking
            if (p.state === 'attacking') {
              p.state = 'idle';
              p.stateTimer = 0;
              p.activeHitbox = null;
            }
          }
        }

        // Fast Fall (S in mid-air)
        if (p.inputs.s && !p.isGrounded && !p.prevInputs.s && p.state !== 'attacking' && p.vy >= -5) {
          p.vy = maxFallSpeed;
        }

        // Attacks
        this.handleAttacks(p);
      }

      // Apply friction and limits
      if (p.isGrounded && (!p.inputs.a && !p.inputs.d || p.state === 'attacking') && p.state !== 'hitstun') {
        p.vx *= friction;
      } else if (!p.isGrounded && p.state !== 'hitstun') {
        p.vx *= airFriction;
      }

      if (p.state !== 'hitstun' && p.state !== 'attacking') {
        const currentMaxSpeed = p.charType === 'assassin' ? 10 : 6;
        if (p.vx > currentMaxSpeed) p.vx = currentMaxSpeed;
        if (p.vx < -currentMaxSpeed) p.vx = -currentMaxSpeed;
      }

      // Apply Gravity
      p.vy += gravity;
      if (p.vy > maxFallSpeed) p.vy = maxFallSpeed;

      // Update position
      p.x += p.vx;
      p.y += p.vy;

      // Platform Collisions
      p.isGrounded = false;
      for (let plat of this.platforms) {
        // Drop through platforms if pressing S (except main stage)
        if (p.inputs.s && !plat.isMainStage) {
          continue;
        }

        // Simple AABB collision for ground
        if (p.vy >= 0 &&
          p.x < plat.x + plat.width && p.x + p.width > plat.x &&
          p.y + p.height >= plat.y && p.y + p.height - p.vy <= plat.y) { // only top collision
          p.y = plat.y - p.height;
          p.vy = 0;
          p.isGrounded = true;
          p.doubleJumpUsed = false;
          // Hitstun on ground bounce check (optional)
        }
      }

      // Sync prevInputs
      p.prevInputs = { ...p.inputs };
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      let proj = this.projectiles[i];
      proj.x += proj.vx;
      proj.y += proj.vy;
      proj.life--;

      if (proj.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Check collision with players
      for (let id in this.players) {
        if (id === proj.ownerId) continue;
        let target = this.players[id];
        if (target.state !== 'hitstun' &&
          proj.x < target.x + target.width && proj.x + proj.width > target.x &&
          proj.y < target.y + target.height && proj.y + proj.height > target.y) {

          this.applyHit(target, { facingRight: proj.vx > 0 }, proj);
          this.projectiles.splice(i, 1);
          break;
        }
      }
    }
  }

  handleAttacks(p) {
    if (p.state === 'attacking') return;

    const jPressed = p.inputs.j && !p.prevInputs.j;
    const kPressed = p.inputs.k && !p.prevInputs.k;

    if (jPressed) {
      p.state = 'attacking';

      if (p.inputs.w) {
        // Up-J (Up Attack)
        p.stateTimer = p.charType === 'assassin' ? 12 : 20;
        p.activeHitbox = {
          offsetX: 0,
          offsetY: -40,
          width: 40,
          height: 50,
          damage: 7,
          baseKnockback: 7,
          knockbackScaling: 0.15,
          angle: -Math.PI / 2,
          duration: p.charType === 'assassin' ? 6 : 12
        };
      } else {
        // Standard Attack (Jab)
        const hitboxWidth = p.charType === 'assassin' ? 20 : 40;
        p.stateTimer = p.charType === 'assassin' ? 10 : 15;
        p.activeHitbox = {
          offsetX: p.facingRight ? 40 : -hitboxWidth,
          offsetY: 10,
          width: hitboxWidth,
          height: 20,
          damage: 5,
          baseKnockback: 5,
          knockbackScaling: 0.1,
          angle: -Math.PI / 4,
          duration: p.charType === 'assassin' ? 5 : 10
        };
      }
    } else if (kPressed) {
      p.state = 'attacking';

      if (p.charType === 'mage') {
        if (p.inputs.a || p.inputs.d) {
          // Mage Side-K: Triple Shot (Shotgun)
          p.stateTimer = 35; // 較長的硬直
          
          // 發射三發火球 (平飛、微上、微下)
          const angles = [0, -Math.PI / 8, Math.PI / 8];
          const speed = 12;
          
          for (let ang of angles) {
             let finalAngle = p.facingRight ? ang : Math.PI - ang;
             this.projectiles.push({
               ownerId: p.id,
               x: p.x + (p.facingRight ? 40 : -20),
               y: p.y + 10,
               width: 15,
               height: 15,
               vx: Math.cos(finalAngle) * speed,
               vy: Math.sin(finalAngle) * speed,
               life: 40,
               damage: 5,
               baseKnockback: 4,
               knockbackScaling: 0.1,
               angle: finalAngle
             });
          }
          // 施放散彈的後座力 (Kickback)
          p.vx = p.facingRight ? -8 : 8;
          return;
        } else if (!p.inputs.w && !p.inputs.s) {
          // Mage Neutral-K: Standard Fireball
          p.stateTimer = 25;
          this.projectiles.push({
            ownerId: p.id,
            x: p.x + (p.facingRight ? 40 : -20),
            y: p.y + 10,
            width: 20,
            height: 20,
            vx: p.facingRight ? 15 : -15,
            vy: 0,
            life: 60,
            damage: 8,
            baseKnockback: 6,
            knockbackScaling: 0.15,
            angle: p.facingRight ? -Math.PI / 6 : -5 * Math.PI / 6
          });
          return;
        }
      }

      if (p.inputs.w) {
        // Up-K: Recovery
        p.vy = -20;
        p.stateTimer = 30;
        p.activeHitbox = {
          offsetX: 0,
          offsetY: -30,
          width: 40, // 寬度與角色一致
          height: 60,
          damage: 8,
          baseKnockback: 8,
          knockbackScaling: 0.15,
          angle: -Math.PI / 2, // Straight up
          duration: 20
        };
      } else if (p.inputs.a || p.inputs.d) {
        // Side-K: Dash attack
        p.vx = p.facingRight ? 50 : -50; // 極速衝刺
        p.stateTimer = 20;
        p.activeHitbox = {
          offsetX: p.facingRight ? 20 : -30, // 對稱的左偏移
          offsetY: 0,
          width: 50,
          height: 40,
          damage: 10,
          baseKnockback: 12,
          knockbackScaling: 0.2,
          angle: -Math.PI / 8, // 水平方向擊退
          duration: 15
        };
      } else if (p.inputs.s) {
        // Down-K: Stomp
        p.vy = 20; // Fast fall
        p.stateTimer = 30;
        p.activeHitbox = {
          offsetX: -10,
          offsetY: 30,
          width: 60,
          height: 30,
          damage: 12,
          baseKnockback: 10,
          knockbackScaling: 0.25,
          angle: -Math.PI / 4,
          duration: 20
        };
      } else {
        // Neutral-K: Burst
        p.stateTimer = 20;
        p.activeHitbox = {
          offsetX: -20,
          offsetY: -20,
          width: 80,
          height: 80,
          damage: 6,
          baseKnockback: 6,
          knockbackScaling: 0.12,
          angle: p.facingRight ? -Math.PI / 4 : -3 * Math.PI / 4,
          duration: 15
        };
      }
    }
  }

  checkCollisions(attacker) {
    if (!attacker.activeHitbox) return;
    const hb = attacker.activeHitbox;
    const hbX = attacker.x + (hb.offsetX || 0);
    const hbY = attacker.y + (hb.offsetY || 0);

    for (let id in this.players) {
      if (id === attacker.id) continue;
      let target = this.players[id];

      // AABB collision
      if (hbX < target.x + target.width && hbX + hb.width > target.x &&
        hbY < target.y + target.height && hbY + hb.height > target.y) {

        // Apply Damage and Knockback
        if (target.state !== 'hitstun') {
          this.applyHit(target, attacker, hb);
        }
      }
    }
  }

  applyHit(target, attacker, hitbox) {
    target.damage += hitbox.damage;

    // Knockback Formula: base + damage * scaling
    const totalKnockback = hitbox.baseKnockback + (target.damage * hitbox.knockbackScaling);

    // Calculate vector based on angle
    // If attacker is facing left, flip horizontal angle if it's a directional attack
    let angle = hitbox.angle;
    if (!attacker.facingRight && Math.abs(hitbox.offsetX) > 0) {
      // Mirror the angle horizontally
      angle = Math.PI - angle;
    }

    target.vx = Math.cos(angle) * totalKnockback;
    target.vy = Math.sin(angle) * totalKnockback;

    // Set hitstun state
    target.state = 'hitstun';
    target.stateTimer = Math.max(10, Math.floor(totalKnockback * 1.5)); // longer hitstun for bigger hits
  }

  dieAndRespawn(p) {
    p.lives--;
    p.damage = 0;
    p.x = 400 + (Math.random() * 200 - 100);
    p.y = 200;
    p.vx = 0;
    p.vy = 0;
    p.state = 'idle';
    p.activeHitbox = null;
    p.stateTimer = 0;
    p.doubleJumpUsed = false;
  }

  getState() {
    return {
      players: this.players,
      platforms: this.platforms,
      projectiles: this.projectiles
    };
  }
}

module.exports = { GameState };
