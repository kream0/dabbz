# DABBZ // HYPER STACK

**Play Live on GitHub Pages:** https://kream0.github.io/dabbz/

A Dragon Ball Z–inspired 2D console-style arena fighting game built on **Excalibur.js v1.0.1** — **100% pure-canvas rendered** with zero HTML web menus, featuring a **real-time Parametric Sprite-Stacking Engine**, **3 progressively unlockable abilities per fighter**, **interactive Beam Clashes**, **CC0 Kenney UI sprite bars & metallic plates**, and **CC0 open-source arcade music & SFX**.

## Highlights

- **100% Pure-Canvas Console Arcade UI**: Title Screen, Character-First Fighter Select, Parametric Voxel Forge, Battle HUD, Pause Menu, and Victory Screen all render natively inside Excalibur.js (`1280×720`) using DBZ-familiar `Bangers` & `Russo One` anime lettering and **CC0 Kenney Sci-Fi UI** 3-slice bars, 9-slice metallic plates, pointers, and glowing Dragon Spheres.
- **Real-Time Parametric Sprite Stacking**: Adapts the Forge Parametric Sprite Stacking technique into a live fake-3D rotatable voxel renderer with stepped directional shading (`150°`, `0.85`), crisp `#1D1726` pixel outlines, cast ground shadows, articulated combat poses, 360° spin-kicks, and live Tier III Awakening morphs.
- **In-Canvas Voxel Forge**: Spin any fighter 360° or switch to an **8-Direction Sprite Sheet**, test poses & Super Forms, and customize palette swatches, shading, light angle, hair spike scale, voxel scale, and gear (`Weighted Cape`, `Power Scouter`, `Otherworld Halo`, `Saiyan/Emperor Tail`, `Battle-Damaged Gi`).
- **4 Fighters × 3 Progressively Unlockable Abilities (12 Unique Moves)**:
  - **KAIRO**: *Solar Ki Volley* (100 XP) → *Instant Transmission Spike* (280 XP) → *Super Kame-Wave + Super Ascendant* (500 XP)
  - **VEXOR**: *Royal Ki Barrage* (100 XP) → *Galick Breaker* (280 XP) → *Final Nova Flash + Royal Super Prince* (500 XP)
  - **ZELOS**: *Hellzone Orbs* (100 XP) → *Demon Wave Pulse* (280 XP) → *Spiral Beam Cannon + Awakened Elder* (500 XP)
  - **KRYOS**: *Tyrant Finger Laser* (100 XP) → *Razor Ki Saucer* (280 XP) → *Supernova Star Core + Golden Emperor* (500 XP)
- **Open-Source CC0 Music & SFX**: Loops Juhani Junkala's CC0 *Chiptune Adventures* tracks (`Title`, `Battle`, and `Boss` escalating automatically on Tier III Awakening) with 16 CC0 Kenney / Freesound / OpenGameArt combat and UI sound effects (see [CREDITS.md](CREDITS.md)).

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
| Toggle Sound / Pause | `M` / `Esc` |

## Local Development

```bash
npm install
npm run dev
```
