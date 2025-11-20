# Asteroids Multiplayer

A real-time multiplayer arcade game based on "Asteroids", built with [Bun](https://bun.sh), native WebSockets, and [Three.js](https://threejs.org/).

## Features

- **Real-time Multiplayer**: Play with friends in the same arena.
- **Physics-based Movement**: Inertia, thrust, and rotation.
- **Toroidal World**: Wrap around the screen edges.
- **Asteroid Splitting**: Destroy asteroids to split them into smaller pieces.
- **Retro Aesthetic**: Vector-style graphics using Three.js.

## Prerequisites

- [Bun](https://bun.sh) runtime installed.

## Getting Started

1.  **Install dependencies:**

    ```bash
    bun install
    ```

2.  **Start the server:**

    ```bash
    bun run server.ts
    ```

3.  **Play:**

    Open your browser and navigate to `http://localhost:3000`.
