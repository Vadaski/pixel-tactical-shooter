<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tactical Shooter 3D</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
    body {
      overflow: hidden;
      background: #11151c;
      font-family: system-ui, -apple-system, sans-serif;
      color: #f0f4f8;
    }
    canvas { display: block; }

    #hud {
      position: fixed;
      inset: 0;
      pointer-events: none;
    }

    #crosshair {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 24px;
      height: 24px;
      pointer-events: none;
    }
    .ch-line {
      position: absolute;
      background: rgba(80, 255, 160, 0.9);
      box-shadow: 0 0 4px rgba(0, 0, 0, 0.8);
    }
    .ch-top { width: 2px; height: 7px; top: 0; left: 11px; }
    .ch-bottom { width: 2px; height: 7px; bottom: 0; left: 11px; }
    .ch-left { width: 7px; height: 2px; left: 0; top: 11px; }
    .ch-right { width: 7px; height: 2px; right: 0; top: 11px; }

    #hitmarker {
      position: fixed;
      top: 50%;
      left: 50%;
      width: 18px;
      height: 18px;
      transform: translate(-50%, -50%) rotate(45deg);
      opacity: 0;
      transition: opacity 0.08s ease-out;
      pointer-events: none;
    }
    #hitmarker::before, #hitmarker::after {
      content: "";
      position: absolute;
      background: #ff4d4d;
    }
    #hitmarker::before { width: 18px; height: 2px; top: 8px; left: 0; }
    #hitmarker::after { width: 2px; height: 18px; left: 8px; top: 0; }

    #radar {
      position: fixed;
      top: 16px;
      left: 16px;
      width: 148px;
      height: 148px;
      border-radius: 50%;
      background: rgba(12, 18, 24, 0.78);
      border: 2px solid rgba(110, 231, 183, 0.45);
      overflow: hidden;
    }
    #radar-sweep {
      position: absolute;
      inset: 0;
      background: conic-gradient(from 0deg, rgba(52, 211, 153, 0.25), transparent 65deg);
    }
    .radar-dot {
      position: absolute;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
    }
    .dot-enemy { background: #ff4d4d; }
    .dot-a { background: #fbbf24; border-radius: 2px; }
    .dot-b { background: #38bdf8; border-radius: 2px; }
    .dot-player {
      width: 0;
      height: 0;
      border-left: 5px solid transparent;
      border-right: 5px solid transparent;
      border-bottom: 10px solid #34d399;
      background: none;
      border-radius: 0;
    }

    #top-info {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(15, 23, 32, 0.75);
      padding: 8px 18px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      font-size: 14px;
      display: flex;
      gap: 18px;
    }

    #bottom-hud {
      position: fixed;
      bottom: 20px;
      left: 20px;
      right: 20px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }

    .stat-box {
      background: rgba(15, 23, 32, 0.8);
      border: 1px solid rgba(255, 255, 255, 0.12);
      padding: 12px 16px;
      border-radius: 10px;
    }
    .stat-label { font-size: 11px; text-transform: uppercase; opacity: 0.7; }
    .stat-value { font-size: 24px; font-weight: 700; }

    #overlay {
      position: fixed;
      inset: 0;
      background: rgba(9, 13, 18, 0.86);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      pointer-events: auto;
      z-index: 10;
    }
    #overlay h1 { font-size: 34px; letter-spacing: 1px; }
    #overlay p { max-width: 520px; text-align: center; line-height: 1.5; color: #cbd5e1; font-size: 14px; }

    .controls-panel {
      display: flex;
      gap: 16px;
      background: rgba(255, 255, 255, 0.05);
      padding: 12px 18px;
      border-radius: 10px;
      font-size: 13px;
    }
    .controls-panel label { display: flex; align-items: center; gap: 6px; }

    button {
      background: #10b981;
      color: #06120e;
      border: none;
      padding: 12px 26px;
      font-size: 16px;
      font-weight: 700;
      border-radius: 8px;
      cursor: pointer;
    }
    button:hover { background: #34d399; }

    #toast {
      position: fixed;
      top: 64px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(16, 185, 129, 0.9);
      color: #05130d;
      font-weight: 700;
      padding: 6px 14px;
      border-radius: 6px;
      opacity: 0;
      transition: opacity 0.25s;
      font-size: 13px;
    }
  </style>
</head>
<body>
  <div id="hud">
    <div id="radar">
      <div id="radar-sweep"></div>
      <div id="dot-a" class="radar-dot dot-a" title="Точка A"></div>
      <div id="dot-b" class="radar-dot dot-b" title="Точка B"></div>
      <div id="dot-player" class="radar-dot dot-player" style="left:74px;top:74px;"></div>
    </div>

    <div id="top-info">
      <span>ВОЛНА: <strong id="wave-val">1</strong></span>
      <span>УБИЙСТВА: <strong id="kills-val">0</strong></span>
      <span>ТОЧКИ: <strong>A / B</strong></span>
    </div>

    <div id="toast"></div>

    <div id="crosshair">
      <div class="ch-line ch-top"></div>
      <div class="ch-line ch-bottom"></div>
      <div class="ch-line ch-left"></div>
      <div class="ch-line ch-right"></div>
    </div>
    <div id="hitmarker"></div>

    <div id="bottom-hud">
      <div class="stat-box">
        <div class="stat-label">Здоровье</div>
        <div class="stat-value" id="hp-val">100</div>
      </div>
      <div class="stat-box" style="text-align:right;">
        <div class="stat-label">ПП-19 Бизон • [G] Зажигательная</div>
        <div class="stat-value"><span id="ammo-val">64</span> / <span id="reserve-val">192</span></div>
      </div>
    </div>
  </div>

  <div id="overlay">
    <h1>TACTICAL SHOOTER 3D</h1>
    <p>
      WASD — движение, Shift — бег, Пробел — прыжок, ЛКМ — огонь, ПКМ — прицел, R — перезарядка, G — зажигательная граната.
      Зачищай волны врагов у точек A и B.
    </p>
    <div class="controls-panel">
      <label>Сенса <input id="sens-input" type="range" min="0.001" max="0.006" step="0.0005" value="0.0022" /></label>
      <label>Прицел <input id="ch-size-input" type="range" min="14" max="42" step="2" value="24" /></label>
    </div>
    <button id="start-btn">ИГРАТЬ</button>
  </div>

  <script src="https://unpkg.com"></script>
  <script>
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x18222f);
    scene.fog = new THREE.Fog(0x18222f, 22, 85);

    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 140);
    camera.position.set(0, 1.7, 18);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    document.body.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
    dirLight.position.set(18, 30, 14);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ color: 0x2b3542, roughness: 0.9 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(90, 45, 0x475569, 0x334155);
    grid.position.y = 0.01;
    scene.add(grid);

    const obstacles = [];
    function addCover(x, z, w, h, d, color = 0x4b5563) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.75 })
      );
      mesh.position.set(x, h / 2, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      obstacles.push({ x, z, w, d, mesh });
    }

    addCover(0, 0, 6, 2.2, 3, 0x64748b);
    addCover(-14, -8, 5, 2.5, 5, 0x475569);
    addCover(14, -8, 5, 2.5, 5, 0x475569);
    addCover(-10, 8, 4, 1.6, 2, 0x6b7280);
    addCover(10, 8, 4, 1.6, 2, 0x6b7280);
    addCover(0, -24, 12, 3, 2, 0x374151);
    addCover(0, 28, 14, 3, 2, 0x374151);
    addCover(-28, 0, 2, 3, 24, 0x374151);
    addCover(28, 0, 2, 3, 24, 0x374151);

    const siteA = new THREE.Vector3(-14, 0.05, -8);
    const siteB = new THREE.Vector3(14, 0.05, -8);

    function createSiteZone(pos, hexColor) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.6, 3.1, 32),
        new THREE.MeshBasicMaterial({ color: hexColor, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(pos);
      scene.add(ring);
    }
    createSiteZone(siteA, 0xfbbf24);
    createSiteZone(siteB, 0x38bdf8);

    const gunGroup = new THREE.Group();
    const receiver = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.14, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.7, roughness: 0.35 })
    );
    const drumMag = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.11, 18),
      new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.6, roughness: 0.4 })
    );
    drumMag.rotation.x = Math.PI / 2;
    drumMag.position.set(0, -0.07, -0.05);
    gunGroup.add(receiver, drumMag);
    gunGroup.position.set(0.28, -0.26, -0.45);
    camera.add(gunGroup);
    scene.add(camera);

    const state = {
      hp: 100,
      ammo: 64,
      magSize: 64,
      reserve: 192,
      kills: 0,
      wave: 1,
      reloading: false,
      lastShot: 0,
      fireDelay: 95,
      yaw: 0,
      pitch: 0,
      vy: 0,
      grounded: true,
      sensitivity: 0.0022
    };

    const keys = {};
    let mouseDown = false;
    let ads = false;

    const overlay = document.getElementById('overlay');
    const startBtn = document.getElementById('start-btn');
    const sensInput = document.getElementById('sens-input');
    const chSizeInput = document.getElementById('ch-size-input');
    const crosshair = document.getElementById('crosshair');
    const hitmarker = document.getElementById('hitmarker');
    const toast = document.getElementById('toast');

    function showToast(msg) {
      toast.textContent = msg;
      toast.style.opacity = 1;
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => { toast.style.opacity = 0; }, 1600);
    }

    sensInput.addEventListener('input', () => {
      state.sensitivity = parseFloat(sensInput.value);
    });
    chSizeInput.addEventListener('input', () => {
      const s = chSizeInput.value + 'px';
      crosshair.style.width = s;
      crosshair.style.height = s;
    });

    startBtn.addEventListener('click', () => {
      if (state.hp <= 0) {
        state.hp = 100;
        state.ammo = state.magSize;
        state.reserve = 192;
        state.kills = 0;
        state.wave = 1;
        camera.position.set(0, 1.7, 18);
        clearEnemies();
        spawnWave(state.wave);
      }
      renderer.domElement.requestPointerLock();
    });

    document.addEventListener('pointerlockchange', () => {
      overlay.style.display = document.pointerLockElement === renderer.domElement ? 'none' : 'flex';
    });

    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      state.yaw -= e.movementX * state.sensitivity;
      state.pitch -= e.movementY * state.sensitivity;
      state.pitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, state.pitch));
    });

    document.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      if (e.button === 0) mouseDown = true;
      if (e.button === 2) ads = true;
    });

    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) mouseDown = false;
      if (e.button === 2) ads = false;
    });

    document.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      if (e.code === 'KeyR' && !state.reloading && state.ammo < state.magSize && state.reserve > 0) {
        reloadWeapon();
      }
      if (e.code === 'Space' && state.grounded && document.pointerLockElement === renderer.domElement) {
        state.vy = 6.8;
        state.grounded = false;
      }
      if (e.code === 'KeyG' && document.pointerLockElement === renderer.domElement) {
        throwIncendiary();
      }
    });

    document.addEventListener('keyup', (e) => {
      keys[e.code] = false;
    });

    function reloadWeapon() {
      state.reloading = true;
      showToast('Перезарядка...');
      gunGroup.rotation.x = -0.6;
      setTimeout(() => {
        const needed = state.magSize - state.ammo;
        const load = Math.min(needed, state.reserve);
        state.ammo += load;
        state.reserve -= load;
        state.reloading = false;
        gunGroup.rotation.x = 0;
        updateHud();
      }, 950);
    }

    const enemies = [];
    const fireZones = [];

    function clearEnemies() {
      enemies.forEach((en) => scene.remove(en.mesh));
      enemies.length = 0;
    }

    function spawnEnemy() {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 1.35, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xdc2626 })
      );
      body.position.y = 0.675;
      body.castShadow = true;

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.45, 0.45),
        new THREE.MeshStandardMaterial({ color: 0xfca5a5 })
      );
      head.position.y = 1.58;
      head.castShadow = true;

      group.add(body, head);
      const targetSite = Math.random() < 0.5 ? siteA : siteB;
      const angle = Math.random() * Math.PI * 2;
      const dist = 6 + Math.random() * 14;
      group.position.set(
        Math.max(-25, Math.min(25, targetSite.x + Math.cos(angle) * dist)),
        0,
        Math.max(-22, Math.min(22, targetSite.z + Math.sin(angle) * dist))
      );
      scene.add(group);
      enemies.push({
        mesh: group,
        body,
        head,
        hp: 75 + state.wave * 15,
        speed: 2.6 + Math.min(2.2, state.wave * 0.15),
        attackCd: 0
      });
    }

    function spawnWave(waveNum) {
      const count = 4 + waveNum * 2;
      for (let i = 0; i < count; i++) spawnEnemy();
      showToast(`Волна ${waveNum} — врагов: ${count}`);
    }

    function throwIncendiary() {
      const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation).normalize();
      const landing = camera.position.clone().addScaledVector(dir, 10);
      landing.y = 0.04;

      const zoneMesh = new THREE.Mesh(
        new THREE.CircleGeometry(3.2, 24),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.48, side: THREE.DoubleSide })
      );
      zoneMesh.rotation.x = -Math.PI / 2;
      zoneMesh.position.copy(landing);
      scene.add(zoneMesh);
      fireZones.push({ mesh: zoneMesh, pos: landing, expires: performance.now() + 4500 });
      showToast('Зажигательная граната');
    }

    function triggerHitmarker() {
      hitmarker.style.opacity = 1;
      clearTimeout(triggerHitmarker._t);
      triggerHitmarker._t = setTimeout(() => { hitmarker.style.opacity = 0; }, 90);
    }

    function shoot() {
      const now = performance.now();
      if (state.reloading || state.ammo <= 0 || now - state.lastShot < state.fireDelay) return;
      state.lastShot = now;
      state.ammo--;
      updateHud();

      gunGroup.position.z = -0.37;
      setTimeout(() => { gunGroup.position.z = ads ? -0.32 : -0.45; }, 50);

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);

      const targets = [];
      enemies.forEach((en) => {
        targets.push({ obj: en.head, enemy: en, mult: 2.0 });
        targets.push({ obj: en.body, enemy: en, mult: 1.0 });
      });
      obstacles.forEach((ob) => targets.push({ obj: ob.mesh, enemy: null, mult: 0 }));

      const hits = raycaster.intersectObjects(targets.map((t) => t.obj), false);
      if (hits.length > 0) {
        const hitInfo = targets.find((t) => t.obj === hits[0].object);
        if (hitInfo && hitInfo.enemy) {
          const dmg = 26 * hitInfo.mult;
          hitInfo.enemy.hp -= dmg;
          triggerHitmarker();

          if (hitInfo.enemy.hp <= 0) {
            scene.remove(hitInfo.enemy.mesh);
            const idx = enemies.indexOf(hitInfo.enemy);
            if (idx !== -1) enemies.splice(idx, 1);
            state.kills++;
            state.reserve += 24;
            updateHud();
            if (enemies.length === 0) {
              state.wave++;
              updateHud();
              spawnWave(state.wave);
            }
          }
        }
      }

      if (state.ammo === 0 && state.reserve > 0) reloadWeapon();
    }

    function collides(x, z) {
      for (const ob of obstacles) {
        const halfW = ob.w / 2 + 0.55;
        const halfD = ob.d / 2 + 0.55;
        if (Math.abs(x - ob.x) < halfW && Math.abs(z - ob.z) < halfD) return true;
      }
      return false;
    }

    function updateHud() {
      document.getElementById('hp-val').textContent = Math.max(0, Math.round(state.hp));
      document.getElementById('ammo-val').textContent = state.ammo;
      document.getElementById('reserve-val').textContent = state.reserve;
      document.getElementById('kills-val').textContent = state.kills;
      document.getElementById('wave-val').textContent = state.wave;
    }

    const dotA = document.getElementById('dot-a');
    const dotB = document.getElementById('dot-b');
    const radarDots = [];

    function updateRadar() {
      const scale = 2.2;
      const px = camera.position.x;
      const pz = camera.position.z;

      function placeOnRadar(el, wx, wz) {
        const dx = (wx - px) * scale;
        const dz = (wz - pz) * scale;
        const cos = Math.cos(state.yaw);
        const sin = Math.sin(state.yaw);
        const rx = dx * cos - dz * sin;
        const rz = dx * sin + dz * cos;
        const r = Math.hypot(rx, rz);
        const maxR = 64;
        const clamp = r > maxR ? maxR / r : 1;
        el.style.left = 74 + rx * clamp + 'px';
        el.style.top = 74 + rz * clamp + 'px';
      }

      placeOnRadar(dotA, siteA.x, siteA.z);
      placeOnRadar(dotB, siteB.x, siteB.z);

      while (radarDots.length < enemies.length) {
        const d = document.createElement('div');
        d.className = 'radar-dot dot-enemy';
        document.getElementById('radar').appendChild(d);
        radarDots.push(d);
      }
      while (radarDots.length > enemies.length) {
        const d = radarDots.pop();
        d.remove();
      }
      enemies.forEach((en, i) => placeOnRadar(radarDots[i], en.mesh.position.x, en.mesh.position.z));
    }

    let lastTime = performance.now();
    spawnWave(state.wave);
    updateHud();

    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      camera.rotation.order = 'YXZ';
      camera.rotation.y = state.yaw;
      camera.rotation.x = state.pitch;

      const targetFov = ads ? 50 : 75;
      camera.fov += (targetFov - camera.fov) * 14 * dt;
      camera.updateProjectionMatrix();

      const targetGunX = ads ? 0 : 0.28;
      const targetGunY = ads ? -0.18 : -0.26;
      const targetGunZ = ads ? -0.32 : -0.45;
      gunGroup.position.x += (targetGunX - gunGroup.position.x) * 14 * dt;
      gunGroup.position.y += (targetGunY - gunGroup.position.y) * 14 * dt;
      gunGroup.position.z += (targetGunZ - gunGroup.position.z) * 14 * dt;

      if (document.pointerLockElement === renderer.domElement && state.hp > 0) {
        const speed = (keys['ShiftLeft'] ? 9.5 : 6.2) * (ads ? 0.72 : 1);
 # Pixel Tactical Shooter (Browser, TypeScript, Three.js)

Browser-playable pixel-style 3D tactical shooter inspired by round-based tactical FPS gameplay.

## Stack

- Vite
- TypeScript
- Three.js
- Vitest
- pnpm scripts

## Quick Start

```bash
pnpm install
pnpm dev
```

Open the URL printed by Vite (default `http://localhost:5173`).

## Controls

- `W/A/S/D` or Arrow Keys: Move
- `Mouse`: Aim
- `Left Click`: Fire + pointer lock
- `R`: Reload
- `1/2/3`: Switch weapon (`pistol` / `rifle` / `shotgun`)

## Gameplay Features

- Main menu, tutorial/help page, settings page
- 2 playable maps (`Training Yard`, `Crossfire Depot`)
- Single-player bots with difficulty presets (`easy` / `normal` / `hard`)
- Bot strafe cadence now scales by difficulty for cleaner tactical movement reads
- Bots use peek/cover combat phases with difficulty-scaled timing
- Bot count setting auto-clamps to the selected map's spawn capacity
- 3 differentiated weapons with unique fire rate/damage/spread/recoil
- Upgraded collision handling (sub-step movement, wall sliding, dynamic body blocking, anti-overlap body separation)
- Regression coverage for thin-wall anti-tunneling on large frame deltas
- Hit detection, health, death
- Round win/loss with end-of-round screen
- In-match HUD with momentum meter, style rank, score, streak, and contract progress
- Persistent career profile stats (matches, win rate, total kills, best score, best rank)
- Damage vignette overlay that intensifies as health drops
- Combat-feedback HUD polish (dynamic crosshair bloom, hit-confirm X, kill-confirm X)
- Placeholder SFX hooks (`fire`, `hit`, `death`, `round-end`) via generated tones
- Enhanced 3D presentation (tone mapping, fog, stylized lighting palette, first-person weapon model, environment set dressing, impact/muzzle effects, camera motion)
- Runtime fail-safe handling (global error traps + guarded frame loop)
- Productization planning script powered by `va-ultimate-amplifier` decomposition workflow

## Quality Scripts

- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
- `pnpm test:gameplay`
- `pnpm test:ui`
- `pnpm test:audio`
- `pnpm perf:ci`
- `pnpm test:stability`
- `pnpm deploy:dry-run`
- `pnpm vision:autopilot`

## Project Layout

- `src/app`: menu/help/settings flow and UI controller
- `src/game`: core simulation, Three runtime, audio hooks, map, weapons
- `tests`: deterministic gameplay/ui/audio/perf/stability tests
- `docs`: deployment/runbook/qa docs
- `scripts/deploy-dry-run.mjs`: deploy simulation manifest generator
- `scripts/vision-autopilot.mjs`: generates a decomposed wish graph + roadmap via local `va-ultimate-amplifier`
