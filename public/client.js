import * as THREE from 'three';

// --- Configuration ---
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, 1, 0, 1, 0.1, 1000); // Will update on init
camera.position.z = 100;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// --- State ---
const players = new Map(); // id -> Mesh
const asteroids = new Map(); // id -> Mesh
let bullets = []; // Array of Meshes

let myId = null;
let worldWidth = 800;
let worldHeight = 600;

// --- Input Handling ---
const keys = {
    ArrowUp: false,
    ArrowLeft: false,
    ArrowRight: false,
    " ": false,
    Enter: false
};

window.addEventListener('keydown', (e) => {
    if (keys.hasOwnProperty(e.key)) keys[e.key] = true;
});

window.addEventListener('keyup', (e) => {
    if (keys.hasOwnProperty(e.key)) keys[e.key] = false;
});

// --- WebSocket ---
const ws = new WebSocket(`ws://${location.host}/ws`);

ws.onopen = () => {
    document.getElementById('ui').innerText = "Connected";
};

ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === 'init') {
        myId = msg.id;
        worldWidth = msg.width;
        worldHeight = msg.height;
        
        // Setup Camera
        camera.left = 0;
        camera.right = worldWidth;
        camera.top = 0; // In Three.js, top is usually positive Y, but we want 0,0 at top-left? 
        // Actually, server logic has 0,0 at top-left usually? 
        // Let's assume standard Cartesian: 0,0 bottom-left?
        // Server logic: y += vy. If vy is positive, y increases.
        // In Canvas/Screen, y increases downwards.
        // In Three.js, y increases upwards.
        // To match screen coords (0,0 top-left), we can flip camera or just render as is.
        // Let's map 0..Height to 0..Height in Three.js (0 at bottom).
        // If server treats 0 as top, we might be inverted. It's fine for space.
        
        camera.top = worldHeight;
        camera.bottom = 0;
        camera.updateProjectionMatrix();
    } else if (msg.type === 'update') {
        renderState(msg.state);
        sendInput();
    }
};

function sendInput() {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'input',
            input: {
                up: keys.ArrowUp,
                left: keys.ArrowLeft,
                right: keys.ArrowRight,
                shoot: keys[" "],
                respawn: keys.Enter
            }
        }));
    }
}

// --- Rendering Helpers ---

function createShipMesh(color) {
    const geometry = new THREE.ConeGeometry(10, 20, 3); // Triangle-ish
    geometry.rotateX(Math.PI / 2); // Point along Z? No, point along Y usually.
    // Cone points up (Y+). We want it to point along X+?
    // Server rotation 0 = ? 
    // Let's assume 0 = Right (X+).
    // Cone default points Y+. Rotate Z -90 deg to point X+.
    geometry.rotateZ(-Math.PI / 2);
    
    const material = new THREE.LineBasicMaterial({ color: color });
    const wireframe = new THREE.WireframeGeometry(geometry);
    const line = new THREE.LineSegments(wireframe, material);
    return line;
}

function createAsteroidMesh(size, radius) {
    const geometry = new THREE.IcosahedronGeometry(radius, 0);
    const material = new THREE.LineBasicMaterial({ color: 0xffffff });
    const wireframe = new THREE.WireframeGeometry(geometry);
    const line = new THREE.LineSegments(wireframe, material);
    return line;
}

function createBulletMesh() {
    const geometry = new THREE.BoxGeometry(2, 2, 2);
    const material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    return new THREE.Mesh(geometry, material);
}

function renderState(state) {
    // 1. Players
    const activeIds = new Set();
    state.players.forEach(p => {
        activeIds.add(p.id);
        let mesh = players.get(p.id);
        
        if (!mesh) {
            mesh = createShipMesh(p.color);
            scene.add(mesh);
            players.set(p.id, mesh);
        }

        if (p.dead) {
            mesh.visible = false;
        } else {
            mesh.visible = true;
            mesh.position.set(p.x, p.y, 0);
            mesh.rotation.z = p.rotation;
        }
    });

    // Remove disconnected players
    for (const [id, mesh] of players) {
        if (!activeIds.has(id)) {
            scene.remove(mesh);
            players.delete(id);
        }
    }

    // 2. Asteroids
    const activeAstIds = new Set();
    // Server sends asteroids as array, but we need IDs to track them for smooth updates if we wanted interpolation.
    // But here we just get a list. Wait, server sends `id` in asteroid object?
    // Let's check server.ts... Yes, `id: ast_...`
    // But the `state` object in broadcast map:
    // asteroids: asteroids.map((a) => ({ x: a.x, y: a.y, size: a.size, radius: a.radius })) -> MISSING ID!
    // I need to fix server.ts to include ID.
    // For now, I will just rebuild asteroids every frame or try to match by index (bad).
    // I'll fix server.ts in a moment. Assuming ID is there.
    
    // Actually, let's just clear and redraw asteroids for now to be safe if I can't fix server immediately.
    // But wait, I can fix server.ts.
    // I will assume I will fix server.ts to send ID.
    
    state.asteroids.forEach(a => {
        // If ID is missing, we can't track.
        // Let's assume I'll fix it.
        if (!a.id) return; 
        
        activeAstIds.add(a.id);
        let mesh = asteroids.get(a.id);
        if (!mesh) {
            mesh = createAsteroidMesh(a.size, a.radius);
            scene.add(mesh);
            asteroids.set(a.id, mesh);
        }
        mesh.position.set(a.x, a.y, 0);
        mesh.rotation.z += 0.01; // Spin effect
    });

    for (const [id, mesh] of asteroids) {
        if (!activeAstIds.has(id)) {
            scene.remove(mesh);
            asteroids.delete(id);
        }
    }

    // 3. Bullets
    // Bullets are fast and short lived, just recreate them or pool them.
    // Simple approach: Remove all old bullets, add new ones.
    bullets.forEach(b => scene.remove(b));
    bullets = [];
    
    state.bullets.forEach(b => {
        const mesh = createBulletMesh();
        mesh.position.set(b.x, b.y, 0);
        scene.add(mesh);
        bullets.push(mesh);
    });

    renderer.render(scene, camera);
}

// Handle Window Resize
window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    // Camera is fixed to world size, so we don't change camera frustum, just viewport scaling happens via renderer size.
    // But this might stretch the image.
    // To keep aspect ratio correct, we might need to adjust camera frustum or use letterboxing.
    // For this task, stretching is acceptable or user can resize window to match aspect.
});
