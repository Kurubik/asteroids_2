import { serve } from "bun";
import { join } from "path";

const PORT = 3000;
const TICK_RATE = 60;
const WORLD_WIDTH = 800;
const WORLD_HEIGHT = 600;

// --- Game State Types ---

type InputState = {
  up: boolean;
  left: boolean;
  right: boolean;
  shoot: boolean;
  respawn: boolean;
};

type Player = {
  id: string;
  x: number;
  y: number;
  rotation: number;
  vx: number;
  vy: number;
  dead: boolean;
  color: string;
  score: number;
  lastShootTime: number;
  ws: any; // WebSocket
  input: InputState;
};

type Bullet = {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
};

type Asteroid = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number; // 3 (Large), 2 (Medium), 1 (Small)
  radius: number;
};

// --- State Storage ---

const players = new Map<string, Player>();
let bullets: Bullet[] = [];
let asteroids: Asteroid[] = [];
let nextBulletId = 0;
let nextAsteroidId = 0;

// --- Constants ---

const SHIP_RADIUS = 10;
const BULLET_RADIUS = 2;
const ASTEROID_RADIUS_BASE = 15; // Size 1 = 15, Size 2 = 30, Size 3 = 45
const THRUST_POWER = 0.1;
const ROTATION_SPEED = 0.08;
const FRICTION = 0.99;
const BULLET_SPEED = 5;
const BULLET_LIFE = 60; // frames
const FIRE_COOLDOWN = 15; // frames

// --- Helper Functions ---

function randomRange(min: number, max: number) {
  return Math.random() * (max - min) + min;
}

function spawnAsteroid(x?: number, y?: number, size: number = 3) {
  const angle = Math.random() * Math.PI * 2;
  const speed = randomRange(0.5, 2);
  asteroids.push({
    id: `ast_${nextAsteroidId++}`,
    x: x ?? randomRange(0, WORLD_WIDTH),
    y: y ?? randomRange(0, WORLD_HEIGHT),
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    size: size,
    radius: size * ASTEROID_RADIUS_BASE,
  });
}

// Spawn initial asteroids
for (let i = 0; i < 5; i++) {
  spawnAsteroid();
}

// --- Game Loop ---

setInterval(() => {
  // 1. Update Players
  players.forEach((p) => {
    if (p.dead) {
      if (p.input.respawn) {
        p.dead = false;
        p.x = randomRange(0, WORLD_WIDTH);
        p.y = randomRange(0, WORLD_HEIGHT);
        p.vx = 0;
        p.vy = 0;
        p.rotation = 0;
      }
      return;
    }

    // Rotation
    if (p.input.left) p.rotation += ROTATION_SPEED;
    if (p.input.right) p.rotation -= ROTATION_SPEED;

    // Thrust
    if (p.input.up) {
      p.vx += Math.cos(p.rotation) * THRUST_POWER;
      p.vy += Math.sin(p.rotation) * THRUST_POWER;
    }

    // Friction
    p.vx *= FRICTION;
    p.vy *= FRICTION;

    // Movement
    p.x += p.vx;
    p.y += p.vy;

    // Wrap
    if (p.x < 0) p.x += WORLD_WIDTH;
    if (p.x > WORLD_WIDTH) p.x -= WORLD_WIDTH;
    if (p.y < 0) p.y += WORLD_HEIGHT;
    if (p.y > WORLD_HEIGHT) p.y -= WORLD_HEIGHT;

    // Shooting
    if (p.input.shoot && Date.now() - p.lastShootTime > FIRE_COOLDOWN * 16) {
      p.lastShootTime = Date.now();
      bullets.push({
        id: `bul_${nextBulletId++}`,
        ownerId: p.id,
        x: p.x + Math.cos(p.rotation) * SHIP_RADIUS,
        y: p.y + Math.sin(p.rotation) * SHIP_RADIUS,
        vx: p.vx + Math.cos(p.rotation) * BULLET_SPEED,
        vy: p.vy + Math.sin(p.rotation) * BULLET_SPEED,
        life: BULLET_LIFE,
      });
    }
  });

  // 2. Update Bullets
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx;
    b.y += b.vy;
    b.life--;

    // Wrap Bullet
    if (b.x < 0) b.x += WORLD_WIDTH;
    if (b.x > WORLD_WIDTH) b.x -= WORLD_WIDTH;
    if (b.y < 0) b.y += WORLD_HEIGHT;
    if (b.y > WORLD_HEIGHT) b.y -= WORLD_HEIGHT;

    if (b.life <= 0) {
      bullets.splice(i, 1);
      continue;
    }
  }

  // 3. Update Asteroids
  asteroids.forEach((a) => {
    a.x += a.vx;
    a.y += a.vy;

    // Wrap Asteroid
    if (a.x < 0) a.x += WORLD_WIDTH;
    if (a.x > WORLD_WIDTH) a.x -= WORLD_WIDTH;
    if (a.y < 0) a.y += WORLD_HEIGHT;
    if (a.y > WORLD_HEIGHT) a.y -= WORLD_HEIGHT;
  });

  // 4. Collision Detection

  // Bullets vs Ships (Friendly Fire ENABLED)
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    let bulletHit = false;

    // Check against Players
    for (const [id, p] of players) {
      if (p.dead) continue;
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < SHIP_RADIUS + BULLET_RADIUS) {
        p.dead = true;
        bulletHit = true;
        break; // Bullet can only hit one thing
      }
    }

    if (bulletHit) {
      bullets.splice(i, 1);
      continue;
    }

    // Check against Asteroids
    for (let j = asteroids.length - 1; j >= 0; j--) {
      const a = asteroids[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < a.radius + BULLET_RADIUS) {
        // Destroy Asteroid
        asteroids.splice(j, 1);
        bulletHit = true;

        // Split
        if (a.size > 1) {
          spawnAsteroid(a.x, a.y, a.size - 1);
          spawnAsteroid(a.x, a.y, a.size - 1);
        }
        break;
      }
    }

    if (bulletHit) {
      bullets.splice(i, 1);
    }
  }

  // Ships vs Asteroids
  players.forEach((p) => {
    if (p.dead) return;
    for (const a of asteroids) {
      const dx = p.x - a.x;
      const dy = p.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < SHIP_RADIUS + a.radius) {
        p.dead = true;
        break;
      }
    }
  });

  // Respawn Asteroids if too few
  if (asteroids.length < 3) {
    spawnAsteroid();
  }

  // 5. Broadcast State
  const state = {
    players: Array.from(players.values()).map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      rotation: p.rotation,
      dead: p.dead,
      color: p.color,
    })),
    bullets: bullets.map((b) => ({ x: b.x, y: b.y })),
    asteroids: asteroids.map((a) => ({ id: a.id, x: a.x, y: a.y, size: a.size, radius: a.radius })),
  };

  const msg = JSON.stringify({ type: "update", state });
  players.forEach((p) => {
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  });
}, 1000 / TICK_RATE);

// --- Server Setup ---

type WebSocketData = {
  id: string;
};

const server = Bun.serve<WebSocketData>({
  port: PORT,
  fetch(req, server) {
    const url = new URL(req.url);

    // WebSocket Upgrade
    if (url.pathname === "/ws") {
      if (server.upgrade(req, { data: { id: "" } })) { // Initialize data
        return; // Bun automatically handles the 101 Switching Protocols
      }
      return new Response("Upgrade failed", { status: 500 });
    }

    // Static Files
    if (url.pathname === "/") {
      return new Response(Bun.file("public/index.html"));
    }
    if (url.pathname.startsWith("/public/")) {
      return new Response(Bun.file("." + url.pathname));
    }
    if (url.pathname === "/three") {
      return new Response(
        Bun.file("node_modules/three/build/three.module.js"),
        {
          headers: { "Content-Type": "application/javascript" },
        }
      );
    }

    return new Response("Not Found", { status: 404 });
  },
  websocket: {
    open(ws) {
      const id = `p_${Math.random().toString(36).substr(2, 9)}`;
      const color = `hsl(${Math.random() * 360}, 100%, 50%)`;

      const player: Player = {
        id,
        x: WORLD_WIDTH / 2,
        y: WORLD_HEIGHT / 2,
        rotation: 0,
        vx: 0,
        vy: 0,
        dead: false,
        color,
        score: 0,
        lastShootTime: 0,
        ws,
        input: {
          up: false,
          left: false,
          right: false,
          shoot: false,
          respawn: false,
        },
      };

      ws.data = { id }; // Store ID on WS object for close handler
      players.set(id, player);

      // Send Init Message
      ws.send(
        JSON.stringify({
          type: "init",
          id,
          width: WORLD_WIDTH,
          height: WORLD_HEIGHT,
        })
      );
    },
    message(ws, message) {
      const data = JSON.parse(message as string);
      // ws.data is now typed as WebSocketData
      if (ws.data?.id) {
         const player = players.get(ws.data.id);
         if (player && data.type === "input") {
           player.input = data.input;
         }
      }
    },
    close(ws) {
      if (ws.data?.id) {
        players.delete(ws.data.id);
      }
    },
  },
});

console.log(`Server running on http://localhost:${PORT}`);
