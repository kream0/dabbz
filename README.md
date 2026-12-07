# DABBZ // HYPER STACK

A Dragon Ball Z–inspired 2D anime arena fighting game built on **Excalibur.js v1.0.1**, featuring a **real-time Parametric Sprite-Stacking Engine**, **3 progressively unlockable abilities per fighter**, **interactive Beam Clashes**, **destructible voxel arena props**, and an embedded **Forge Parametric Sprite Studio**.

## Highlights

- **Excalibur.js v1.0.1 Core**: Fighters (`FighterActor`), projectiles (`ProjectileActor`), destructible arena props (`PropActor`), camera zoom/shake, hitstop, and multi-layer VFX all run inside Excalibur's `Engine` and `BattleScene`.
- **Real-Time Parametric Sprite Stacking**: Adapts the Forge Parametric Sprite Stacking technique into a live fake-3D rotatable voxel renderer with stepped directional shading (`150°`, `0.85`), crisp `#1D1726` pixel outlines, cast ground shadows, articulated limbs/spin-kicks, and live Tier III Awakening morphs.
- **Embedded Forge Sprite Studio**: Inspect any fighter on an interactive **360° Turntable** or **8-Direction Sprite Sheet**, preview poses & Tier III Super Forms, and customize palette swatches, shading, light angle, hair spike scale, outline width, voxel scale, and gear (`Weighted Cape`, `Power Scouter Visor`, `Otherworld Halo`, `Articulated Tail`, `Battle-Damaged Gi`) — all persisted to your Dojo profile and rendered live in battle.
- **4 Fighters × 3 Progressively Unlockable Abilities (12 Unique Moves)**:
  - **KAIRO**: *Solar Ki Volley* (100 XP) → *Instant Transmission Spike* (280 XP) → *Super Kame-Wave + Super Ascendant* (500 XP)
  - **VEXOR**: *Royal Ki Barrage* (100 XP) → *Galick Breaker* (280 XP) → *Final Nova Flash + Royal Super Prince* (500 XP)
  - **ZELOS**: *Hellzone Orbs* (100 XP) → *Demon Wave Pulse* (280 XP) → *Spiral Beam Cannon + Awakened Elder* (500 XP)
  - **KRYOS**: *Tyrant Finger Laser* (100 XP) → *Razor Ki Saucer* (280 XP) → *Supernova Star Core + Golden Emperor* (500 XP)
- **Interactive Beam Clashes**: Opposing beam abilities collide mid-arena in a blazing plasma tug-of-war — mash Attack to overpower your rival.
- **4 Game Modes & 3 Arenas**: `Z-Escalation (1P)`, `Arcade Gauntlet`, `2P Local Versus`, and `Training Lab` across **Planet Namek**, **World Tournament**, and **Hyperbolic Chamber**.

## Running Locally

```bash
npm install
npm run dev
```

## Controls (Player 1)

| Action | Keys |
|---|---|
| Move / Z-Flight | `W A S D` (or Arrow keys in 1P) |
| Light 4-Hit Auto-Combo | `J` or `F` |
| Heavy Guard-Break / Launch / Spike | `K` or `G` (`+ W` to launch) |
| Charge Ki & Mastery XP | Hold `L` or `H` |
| Guard / Perfect Deflect | `Space` or `Q` |
| Z-Vanish Teleport | `Left Shift` or `E` |
| Unlockable Abilities I / II / III | `U` / `I` / `O` or `1` / `2` / `3` |
| Pause / Controls | `Esc` |
