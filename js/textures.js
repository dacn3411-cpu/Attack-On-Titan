import * as THREE from 'three';

/**
 * Procedural 16x16 Minecraft-style Pixel Art Texture Generator
 * Uses NearestFilter for razor-sharp blocky voxels with zero external image assets.
 */

function makePixelTexture(size, drawFn, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;

  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

function seededNoise(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createVoxelTextures() {
  // 1. Minecraft Grass Top
  const grass = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(101);
    const greens = ['#5d9b3b', '#67a941', '#538d34', '#71b348', '#4d8230'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }, 90, 110);

  // 2. Minecraft Cobblestone Avenue
  const cobble = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(202);
    const grays = ['#7d7d7d', '#8c8c8c', '#6e6e6e', '#999999', '#616161'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = grays[Math.floor(rand() * grays.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Mortar lines
    ctx.fillStyle = '#4c4c4c';
    ctx.fillRect(0, 4, 16, 1);
    ctx.fillRect(0, 10, 16, 1);
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(5, 0, 1, 5);
    ctx.fillRect(11, 5, 1, 6);
    ctx.fillRect(3, 10, 1, 6);
    ctx.fillRect(12, 10, 1, 6);
  }, 10, 150);

  // 3. Minecraft Stone Bricks (Wall Maria 150m Outer Walls)
  const stoneBrick = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(303);
    const tones = ['#858585', '#7b7b7b', '#8f8f8f', '#727272'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Classic stone brick mortar
    ctx.fillStyle = '#575757';
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 8, 16, 1);
    ctx.fillRect(0, 0, 1, 8);
    ctx.fillRect(8, 8, 1, 8);
    // Subtle highlight edge
    ctx.fillStyle = '#9c9c9c';
    ctx.fillRect(1, 1, 14, 1);
    ctx.fillRect(1, 9, 14, 1);
  }, 42, 16);

  // 4. Shiganshina Half-Timbered House Wall (White plaster + Oak beams + Pixel Windows)
  const houseWall = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(404);
    const plaster = ['#e8e2d5', '#dfd8c8', '#efeae0', '#d8d0be'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = plaster[Math.floor(rand() * plaster.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Dark oak timber frame border & crossbeam
    ctx.fillStyle = '#5c3f28';
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(0, 7, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillRect(15, 0, 1, 16);
    // Pixelated glass windows (2 panes)
    const drawWin = (wx, wy) => {
      ctx.fillStyle = '#4a3320';
      ctx.fillRect(wx - 1, wy - 1, 5, 5);
      ctx.fillStyle = '#6ec3e8';
      ctx.fillRect(wx, wy, 3, 3);
      ctx.fillStyle = '#b4e7fb';
      ctx.fillRect(wx, wy, 1, 1);
    };
    drawWin(3, 2);
    drawWin(10, 2);
    drawWin(3, 10);
    drawWin(10, 10);
  }, 2, 2);

  // 5. Orange Terracotta Shingle Roof (Voxel Brick Tiles)
  const roofTile = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(505);
    const oranges = ['#c65d35', '#b8502b', '#d46b42', '#a84725'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = oranges[Math.floor(rand() * oranges.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#8b3a1d';
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(0, y, 16, 1);
      const offset = (y / 4) % 2 === 0 ? 4 : 8;
      ctx.fillRect(offset, y, 1, 4);
      ctx.fillRect((offset + 8) % 16, y, 1, 4);
    }
  }, 2, 2);

  // 6. Oak Log Bark
  const oakLog = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(606);
    const barks = ['#6b4f2e', '#5d4224', '#785a36', '#4f381e'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = barks[Math.floor(rand() * barks.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  // 7. Oak Leaves
  const oakLeaves = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(707);
    const greens = ['#3b7a28', '#488c31', '#2f631f', '#529c39', '#254f18'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  // 8. Pixelated Titan Skin
  const titanSkin = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(808);
    const skins = ['#dca88e', '#d39d82', '#e4b39a', '#c99176'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = skins[Math.floor(rand() * skins.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  // 9. Pixelated Titan Face (Minecraft Zombie/Giant style fierce grin & eyes)
  const titanFace = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(909);
    const skins = ['#dca88e', '#d39d82', '#e4b39a'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = skins[Math.floor(rand() * skins.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Hairline at top
    ctx.fillStyle = '#3b2b20';
    ctx.fillRect(0, 0, 16, 3);
    ctx.fillRect(0, 3, 2, 3);
    ctx.fillRect(14, 3, 2, 3);
    // Fierce blocky eyes
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(3, 6, 3, 2);
    ctx.fillRect(10, 6, 3, 2);
    ctx.fillStyle = '#1e1b18';
    ctx.fillRect(4, 6, 2, 2);
    ctx.fillRect(10, 6, 2, 2);
    // Wide Titan grin
    ctx.fillStyle = '#6b2020';
    ctx.fillRect(3, 11, 10, 3);
    ctx.fillStyle = '#f8f5ec';
    for (let x = 4; x < 12; x += 2) {
      ctx.fillRect(x, 11, 1, 1);
      ctx.fillRect(x + 1, 13, 1, 1);
    }
  });

  // 10. VMI Ore Block Texture (recolored via material tint)
  const oreBlock = makePixelTexture(16, (ctx) => {
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(0, 0, 16, 16);
    // Pixel border bevel
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 16, 2);
    ctx.fillRect(0, 0, 2, 16);
    ctx.fillStyle = '#71717a';
    ctx.fillRect(0, 14, 16, 2);
    ctx.fillRect(14, 0, 2, 16);
    // Glowing inner crystal pixels
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(4, 4, 3, 3);
    ctx.fillRect(9, 5, 3, 2);
    ctx.fillRect(5, 9, 4, 3);
    ctx.fillRect(10, 10, 2, 2);
  });

  // 11. Shiganshina Fortified Wall Gate (Heavy timber + dark iron bands & double-door seam)
  const wallGate = makePixelTexture(16, (ctx) => {
    const rand = seededNoise(1111);
    const woods = ['#4b3523', '#573d28', '#3e2b1c', '#503824'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = woods[Math.floor(rand() * woods.length)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Vertical plank grooves
    ctx.fillStyle = '#2b1d12';
    for (let x = 2; x < 16; x += 2) {
      ctx.fillRect(x, 0, 1, 16);
    }
    // Heavy iron horizontal reinforcement bands
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 2, 16, 2);
    ctx.fillRect(0, 7, 16, 2);
    ctx.fillRect(0, 12, 16, 2);
    // Iron rivets
    ctx.fillStyle = '#94a3b8';
    for (const y of [2, 7, 12]) {
      for (const x of [1, 5, 10, 14]) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Center double-gate vertical seam
    ctx.fillStyle = '#111827';
    ctx.fillRect(7, 0, 2, 16);
  }, 2, 2);

  return {
    grass,
    cobble,
    stoneBrick,
    houseWall,
    roofTile,
    oakLog,
    oakLeaves,
    titanSkin,
    titanFace,
    oreBlock,
    wallGate,
  };
}
