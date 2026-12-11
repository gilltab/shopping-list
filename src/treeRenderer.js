import { createRng } from './lifecycle.js';

/**
 * Handcrafted generative SVG Apple Tree renderer.
 *
 * Each task gets a unique organic tree silhouette seeded by `task.id`,
 * rendered cleanly across all 11 lifecycle stages with stage-matched
 * foliage, blossoms, apples (green -> blushing -> crimson -> bruised -> rotted),
 * fallen fruit, tiny buzzing flies, curling falling leaves, and woven harvest baskets.
 */

const PALETTES = {
  harvested: {
    auraTop: '#FFF6D8',
    auraBottom: '#E6F1D5',
    soil: '#8A6F4E',
    soilDark: '#6B5237',
    grass: '#7BAE58',
    grassLight: '#9AC66F',
    trunk: '#6F4E37',
    trunkLight: '#8C674B',
    trunkDark: '#4D3524',
    canopyBack: '#467C3E',
    canopyMid: '#639E4D',
    canopyFront: '#7EC05D',
    canopyHighlight: '#A4D87B',
  },
  perennial: {
    auraTop: '#EEF6EE',
    auraBottom: '#DCEBD9',
    soil: '#856B4E',
    soilDark: '#664F38',
    grass: '#6FA355',
    grassLight: '#90BE72',
    trunk: '#6E503B',
    trunkLight: '#8A6950',
    trunkDark: '#4C3627',
    canopyBack: '#3A6E45',
    canopyMid: '#518D56',
    canopyFront: '#6BAB68',
    canopyHighlight: '#8FC886',
  },
  sapling: {
    auraTop: '#F3FAEC',
    auraBottom: '#E1F1D6',
    soil: '#8B7052',
    soilDark: '#6D543B',
    grass: '#7AB357',
    grassLight: '#9BD074',
    trunk: '#7C5D42',
    trunkLight: '#9B7A5A',
    trunkDark: '#5A412D',
    canopyBack: '#559143',
    canopyMid: '#74B453',
    canopyFront: '#94CE6A',
    canopyHighlight: '#B9E48E',
  },
  blossoming: {
    auraTop: '#FDF3F5',
    auraBottom: '#E6F2DA',
    soil: '#886D4F',
    soilDark: '#695139',
    grass: '#74AD54',
    grassLight: '#96C972',
    trunk: '#71513A',
    trunkLight: '#8F6C50',
    trunkDark: '#4F3726',
    canopyBack: '#46823F',
    canopyMid: '#64A34E',
    canopyFront: '#83C062',
    canopyHighlight: '#A9DA84',
  },
  bearing: {
    auraTop: '#F4F9E8',
    auraBottom: '#E1EED0',
    soil: '#83674A',
    soilDark: '#644C35',
    grass: '#6DA44D',
    grassLight: '#8EC16A',
    trunk: '#6C4C35',
    trunkLight: '#8A664A',
    trunkDark: '#4B3322',
    canopyBack: '#3C7537',
    canopyMid: '#559445',
    canopyFront: '#72B256',
    canopyHighlight: '#96CE73',
  },
  ripening: {
    auraTop: '#FFF6E6',
    auraBottom: '#EAEFD4',
    soil: '#856747',
    soilDark: '#654C33',
    grass: '#74A34B',
    grassLight: '#97BF68',
    trunk: '#694933',
    trunkLight: '#876348',
    trunkDark: '#483020',
    canopyBack: '#3B7034',
    canopyMid: '#548E40',
    canopyFront: '#6FA94E',
    canopyHighlight: '#9BC464',
  },
  ripe: {
    auraTop: '#FFF3D4',
    auraBottom: '#F5E5C6',
    soil: '#826342',
    soilDark: '#60462D',
    grass: '#73A047',
    grassLight: '#98BE62',
    trunk: '#64442E',
    trunkLight: '#835E42',
    trunkDark: '#442C1D',
    canopyBack: '#346930',
    canopyMid: '#4C863B',
    canopyFront: '#66A349',
    canopyHighlight: '#96C461',
  },
  overripe: {
    auraTop: '#F7EFE0',
    auraBottom: '#E8DFC8',
    soil: '#7E654B',
    soilDark: '#5E4934',
    grass: '#8A9648',
    grassLight: '#A8B164',
    trunk: '#634A38',
    trunkLight: '#7D614C',
    trunkDark: '#443124',
    canopyBack: '#5D6C34',
    canopyMid: '#7C873E',
    canopyFront: '#9BA04B',
    canopyHighlight: '#C0BA62',
  },
  rotting: {
    auraTop: '#EFE8DC',
    auraBottom: '#DFD5C3',
    soil: '#75614C',
    soilDark: '#564535',
    grass: '#8B8449',
    grassLight: '#A49B61',
    trunk: '#5D4B3E',
    trunkLight: '#735F50',
    trunkDark: '#3E3128',
    canopyBack: '#695C33',
    canopyMid: '#86733D',
    canopyFront: '#A08749',
    canopyHighlight: '#B89D5F',
  },
  withering: {
    auraTop: '#EAE4DB',
    auraBottom: '#DAD2C6',
    soil: '#756657',
    soilDark: '#574A3E',
    grass: '#8E8062',
    grassLight: '#A49678',
    trunk: '#5F554C',
    trunkLight: '#74695E',
    trunkDark: '#413932',
    canopyBack: '#72583B',
    canopyMid: '#8C6C49',
    canopyFront: '#A48058',
    canopyHighlight: '#B9976F',
  },
  dead: {
    auraTop: '#E5E1DC',
    auraBottom: '#D6D0C8',
    soil: '#7C7268',
    soilDark: '#5D544C',
    grass: '#8C8479',
    grassLight: '#9F978B',
    trunk: '#635D57',
    trunkLight: '#79726B',
    trunkDark: '#433E39',
    canopyBack: '#6E665E',
    canopyMid: '#6E665E',
    canopyFront: '#6E665E',
    canopyHighlight: '#6E665E',
  },
};

function renderApple({ x, y, r, variant, rotAngle = 0 }) {
  // Variants: 'fruitlet' | 'green' | 'blush' | 'ripe' | 'bruised' | 'rotten' | 'shriveled'
  const styles = {
    fruitlet: { fill: '#97C95C', shade: '#6FA33A', shine: '#D7F1AD', stem: '#4F3B27', bruised: false, spots: 0 },
    green: { fill: '#88C043', shade: '#5E922A', shine: '#CEF095', stem: '#543A24', bruised: false, spots: 0 },
    blush: { fill: '#E89242', shade: '#C95D32', shine: '#FFD99E', stem: '#543A24', bruised: false, spots: 0 },
    ripe: { fill: '#D43B32', shade: '#9B211B', shine: '#FFA69A', stem: '#4E331F', bruised: false, spots: 0 },
    bruised: { fill: '#A85532', shade: '#6F3620', shine: '#CFA07A', stem: '#4B3627', bruised: true, spots: 1 },
    rotten: { fill: '#745A35', shade: '#4B381E', shine: null, stem: '#3D2F23', bruised: true, spots: 2 },
    shriveled: { fill: '#574333', shade: '#35271D', shine: null, stem: '#3A312A', bruised: true, spots: 2 },
  };
  const s = styles[variant] || styles.ripe;
  const rx = variant === 'shriveled' ? r * 0.82 : r;
  const ry = variant === 'shriveled' ? r * 0.96 : r * 0.93;

  return `
    <g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rotAngle.toFixed(1)})" class="apple-fruit apple-${variant}">
      <path d="M 0 ${(-ry * 0.72).toFixed(1)}
               C ${(rx * 0.55).toFixed(1)} ${(-ry * 1.15).toFixed(1)}, ${(rx * 1.15).toFixed(1)} ${(-ry * 0.45).toFixed(1)}, ${(rx * 0.92).toFixed(1)} ${(ry * 0.35).toFixed(1)}
               C ${(rx * 0.75).toFixed(1)} ${(ry * 0.98).toFixed(1)}, ${(rx * 0.25).toFixed(1)} ${(ry * 1.05).toFixed(1)}, 0 ${(ry * 0.82).toFixed(1)}
               C ${(-rx * 0.25).toFixed(1)} ${(ry * 1.05).toFixed(1)}, ${(-rx * 0.75).toFixed(1)} ${(ry * 0.98).toFixed(1)}, ${(-rx * 0.92).toFixed(1)} ${(ry * 0.35).toFixed(1)}
               C ${(-rx * 1.15).toFixed(1)} ${(-ry * 0.45).toFixed(1)}, ${(-rx * 0.55).toFixed(1)} ${(-ry * 1.15).toFixed(1)}, 0 ${(-ry * 0.72).toFixed(1)} Z"
            fill="${s.fill}" stroke="${s.shade}" stroke-width="0.9" />
      <path d="M ${(rx * 0.15).toFixed(1)} ${(ry * 0.8).toFixed(1)}
               C ${(rx * 0.7).toFixed(1)} ${(ry * 0.85).toFixed(1)}, ${(rx * 0.95).toFixed(1)} ${(ry * 0.2).toFixed(1)}, ${(rx * 0.72).toFixed(1)} ${(-ry * 0.38).toFixed(1)}"
            fill="none" stroke="${s.shade}" stroke-width="${(r * 0.22).toFixed(1)}" stroke-linecap="round" opacity="0.35" />
      ${s.shine ? `<ellipse cx="${(-rx * 0.36).toFixed(1)}" cy="${(-ry * 0.24).toFixed(1)}" rx="${(rx * 0.2).toFixed(1)}" ry="${(ry * 0.32).toFixed(1)}" transform="rotate(-18 ${(-rx * 0.36).toFixed(1)} ${(-ry * 0.24).toFixed(1)})" fill="${s.shine}" opacity="0.72" />` : ''}
      ${s.bruised ? `<circle cx="${(rx * 0.24).toFixed(1)}" cy="${(ry * 0.15).toFixed(1)}" r="${(r * 0.34).toFixed(1)}" fill="#3E2B1C" opacity="0.58" />` : ''}
      ${s.spots >= 2 ? `<circle cx="${(-rx * 0.28).toFixed(1)}" cy="${(ry * 0.28).toFixed(1)}" r="${(r * 0.24).toFixed(1)}" fill="#2C2014" opacity="0.65" />` : ''}
      <path d="M 0 ${(-ry * 0.72).toFixed(1)} Q ${(r * 0.12).toFixed(1)} ${(-ry * 1.25).toFixed(1)} ${(r * 0.34).toFixed(1)} ${(-ry * 1.38).toFixed(1)}"
            fill="none" stroke="${s.stem}" stroke-width="1.4" stroke-linecap="round" />
      ${variant === 'ripe' || variant === 'green' || variant === 'blush'
        ? `<path d="M ${(r * 0.14).toFixed(1)} ${(-ry * 1.06).toFixed(1)} Q ${(r * 0.65).toFixed(1)} ${(-ry * 1.38).toFixed(1)} ${(r * 0.78).toFixed(1)} ${(-ry * 0.92).toFixed(1)} Q ${(r * 0.44).toFixed(1)} ${(-ry * 0.85).toFixed(1)} ${(r * 0.14).toFixed(1)} ${(-ry * 1.06).toFixed(1)} Z" fill="#5B9B3F" />`
        : ''}
    </g>
  `;
}

function renderBlossom({ x, y, scale = 1, rot = 0 }) {
  const petals = [0, 72, 144, 216, 288]
    .map(
      (deg) =>
        `<ellipse cx="0" cy="-4.2" rx="2.7" ry="3.8" fill="#FFF7F8" stroke="#EBB3BF" stroke-width="0.6" transform="rotate(${deg})" />`
    )
    .join('');
  return `
    <g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)}) scale(${scale.toFixed(2)})" class="apple-blossom">
      ${petals}
      <circle cx="0" cy="0" r="2.1" fill="#F4C753" />
    </g>
  `;
}

function renderHarvestBasket(x, y) {
  return `
    <g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" class="harvest-basket">
      <!-- Pile of shiny harvested apples -->
      ${renderApple({ x: -12, y: -11, r: 6.4, variant: 'ripe', rotAngle: -14 })}
      ${renderApple({ x: 0, y: -14, r: 6.8, variant: 'ripe', rotAngle: 6 })}
      ${renderApple({ x: 12, y: -10.5, r: 6.3, variant: 'ripe', rotAngle: 16 })}
      ${renderApple({ x: -6, y: -7.5, r: 6.2, variant: 'blush', rotAngle: -6 })}
      ${renderApple({ x: 7, y: -7, r: 6.2, variant: 'ripe', rotAngle: 10 })}
      <!-- Woven wicker basket body -->
      <path d="M -21 -6 L 21 -6 L 16 10 Q 0 13 -16 10 Z" fill="#C49253" stroke="#855A29" stroke-width="1.3" stroke-linejoin="round" />
      <rect x="-22.5" y="-8.5" width="45" height="4.8" rx="2.4" fill="#D5A669" stroke="#855A29" stroke-width="1.2" />
      <!-- Weave lines -->
      <path d="M -18.5 0 L 18.5 0 M -17 5.5 L 17 5.5" stroke="#8D612D" stroke-width="1.1" opacity="0.7" />
      <path d="M -10 -4 L -8 10 M 0 -4 L 0 11 M 10 -4 L 8 10" stroke="#8D612D" stroke-width="1.1" opacity="0.65" />
    </g>
  `;
}

function renderFlies(rng, anchors) {
  return anchors
    .map((pt, i) => {
      const dx = (rng() - 0.5) * 14;
      const dy = -8 - rng() * 14;
      return `
        <g transform="translate(${(pt.x + dx).toFixed(1)} ${(pt.y + dy).toFixed(1)})">
          <g class="fruit-fly fruit-fly-${(i % 3) + 1}">
            <ellipse cx="-1.8" cy="-1.2" rx="1.8" ry="1.1" fill="#F3EFEA" opacity="0.75" transform="rotate(-22)" />
            <ellipse cx="1.8" cy="-1.2" rx="1.8" ry="1.1" fill="#F3EFEA" opacity="0.75" transform="rotate(22)" />
            <circle cx="0" cy="0" r="1.45" fill="#2A2420" />
          </g>
        </g>
      `;
    })
    .join('');
}

function renderFallingLeaves(rng, palette, count = 4) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = 68 + rng() * 104;
    const y = 112 + rng() * 58;
    const rot = rng() * 360;
    const color = i % 2 === 0 ? palette.canopyFront : palette.canopyMid;
    out += `
      <g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)})">
        <g class="drifting-leaf leaf-delay-${i % 4}">
          <path d="M 0 -4.5 Q 4.5 -1 0 4.5 Q -4.5 -1 0 -4.5 Z" fill="${color}" stroke="#59432B" stroke-width="0.6" />
        </g>
      </g>
    `;
  }
  return out;
}

/**
 * Generates an inline SVG string for an apple tree at a given lifecycle stage.
 */
export function renderTreeSVG(taskId, stageId, options = {}) {
  const rng = createRng(taskId || 'default-tree');
  const p = PALETTES[stageId] || PALETTES.perennial;
  const uid = `t${Math.floor(rng() * 1e7).toString(36)}`;
  const sizeClass = options.compact ? 'tree-svg-compact' : 'tree-svg';

  const isSapling = stageId === 'sapling';
  const isDead = stageId === 'dead';
  const isWithering = stageId === 'withering';
  const isRotting = stageId === 'rotting';
  const isOverripe = stageId === 'overripe';
  const isRipe = stageId === 'ripe';
  const isHarvested = stageId === 'harvested';

  // Organic tree variation parameters
  const lean = (rng() - 0.5) * 10; // slight trunk lean
  const trunkTopY = isSapling ? 126 : 108 + (rng() - 0.5) * 6;
  const trunkW = isSapling ? 9 : 15 + rng() * 3.5;
  const baseX = 120;
  const baseY = 198;
  const topX = baseX + lean;

  // Canopy center & lobes
  const cx = topX;
  const cy = isSapling ? 105 : 88 + (rng() - 0.5) * 6;
  const scaleCanopy = isSapling ? 0.68 : isWithering ? 0.78 : isRotting ? 0.88 : 1.0;

  // Deterministic lobe offsets
  const lobes = [
    { dx: -44, dy: 12, rx: 32, ry: 27 },
    { dx: 44, dy: 10, rx: 33, ry: 26 },
    { dx: -26, dy: -22, rx: 35, ry: 29 },
    { dx: 27, dy: -20, rx: 34, ry: 28 },
    { dx: 0, dy: -32, rx: 36, ry: 28 },
    { dx: 0, dy: 4, rx: 42, ry: 31 },
  ].map((l) => ({
    x: cx + (l.dx + (rng() - 0.5) * 8) * scaleCanopy,
    y: cy + (l.dy + (rng() - 0.5) * 7) * scaleCanopy,
    rx: l.rx * scaleCanopy * (0.94 + rng() * 0.12),
    ry: l.ry * scaleCanopy * (0.94 + rng() * 0.12),
  }));

  // 1. Background sky/sunlight aura
  const auraMarkup = `
    <defs>
      <radialGradient id="aura-${uid}" cx="50%" cy="42%" r="54%">
        <stop offset="0%" stop-color="${p.auraTop}" stop-opacity="0.95" />
        <stop offset="72%" stop-color="${p.auraBottom}" stop-opacity="0.52" />
        <stop offset="100%" stop-color="${p.auraBottom}" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="trunk-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${p.trunkLight}" />
        <stop offset="55%" stop-color="${p.trunk}" />
        <stop offset="100%" stop-color="${p.trunkDark}" />
      </linearGradient>
    </defs>
    <circle cx="120" cy="112" r="102" fill="url(#aura-${uid})" />
    ${isRipe || isHarvested
      ? `<circle cx="120" cy="96" r="76" fill="none" stroke="#F0C65B" stroke-width="1.2" stroke-dasharray="3 6" opacity="0.45" class="sun-halo" />`
      : ''}
  `;

  // 2. Soil mound, grass tufts, cracks (for dead tree)
  let groundMarkup = `
    <ellipse cx="120" cy="204" rx="78" ry="16" fill="${p.soil}" opacity="0.28" />
    <path d="M 52 204 Q 120 186 188 204 Q 120 218 52 204 Z" fill="${p.soil}" />
    <path d="M 62 205 Q 120 193 178 205 Q 120 215 62 205 Z" fill="${p.soilDark}" opacity="0.32" />
  `;

  if (isDead) {
    // Cracked dry soil lines
    groundMarkup += `
      <path d="M 78 201 L 91 206 L 86 211 M 148 200 L 160 205 L 154 209 M 108 208 L 122 204 L 131 209"
            fill="none" stroke="#423A34" stroke-width="1.2" stroke-linecap="round" opacity="0.7" />
    `;
  } else {
    // Grass blades & tiny clover/wildflowers for healthy stages
    const tuftPositions = [64, 79, 95, 146, 162, 174];
    const grassBlades = tuftPositions
      .map((gx, idx) => {
        const gy = 199 + (idx % 2) * 3;
        const h = isWithering || isRotting ? 6 : 10 + (idx % 3) * 2;
        const col = idx % 2 === 0 ? p.grass : p.grassLight;
        return `
          <path d="M ${gx} ${gy} Q ${gx - 4} ${gy - h} ${gx - 6} ${gy - h - 2}
                   M ${gx} ${gy} Q ${gx + 1} ${gy - h - 2} ${gx + 3} ${gy - h - 4}
                   M ${gx} ${gy} Q ${gx + 5} ${gy - h + 2} ${gx + 7} ${gy - h}"
                fill="none" stroke="${col}" stroke-width="1.6" stroke-linecap="round" />
        `;
      })
      .join('');
    groundMarkup += grassBlades;

    // Tiny meadow wildflowers on healthy living trees
    if (!isOverripe && !isRotting && !isWithering) {
      groundMarkup += `
        <circle cx="75" cy="197" r="2.1" fill="#FFF8E3" />
        <circle cx="75" cy="197" r="0.9" fill="#EBB444" />
        <circle cx="166" cy="198" r="2" fill="#FCE2E6" />
        <circle cx="166" cy="198" r="0.85" fill="#EBB444" />
      `;
    }
  }

  // 3. Organic trunk, roots & visible boughs
  const midX = baseX + lean * 0.45;
  const midY = (baseY + trunkTopY) / 2;
  const leftBoughEnd = { x: topX - (isSapling ? 24 : 44), y: trunkTopY - (isSapling ? 18 : 28) };
  const rightBoughEnd = { x: topX + (isSapling ? 25 : 46), y: trunkTopY - (isSapling ? 20 : 30) };
  const centerBoughEnd = { x: topX + lean * 0.35, y: trunkTopY - (isSapling ? 28 : 44) };

  let trunkMarkup = `
    <g class="tree-trunk">
      <!-- Main trunk with root flare -->
      <path d="M ${(baseX - trunkW * 1.15).toFixed(1)} ${(baseY + 2).toFixed(1)}
               Q ${(baseX - trunkW * 0.65).toFixed(1)} ${(baseY - 12).toFixed(1)} ${(midX - trunkW * 0.48).toFixed(1)} ${midY.toFixed(1)}
               Q ${(topX - trunkW * 0.42).toFixed(1)} ${(trunkTopY + 14).toFixed(1)} ${(topX - trunkW * 0.32).toFixed(1)} ${trunkTopY.toFixed(1)}
               L ${(topX + trunkW * 0.32).toFixed(1)} ${trunkTopY.toFixed(1)}
               Q ${(topX + trunkW * 0.44).toFixed(1)} ${(trunkTopY + 16).toFixed(1)} ${(midX + trunkW * 0.5).toFixed(1)} ${midY.toFixed(1)}
               Q ${(baseX + trunkW * 0.68).toFixed(1)} ${(baseY - 12).toFixed(1)} ${(baseX + trunkW * 1.18).toFixed(1)} ${(baseY + 2).toFixed(1)}
               Q ${baseX} ${(baseY + 6).toFixed(1)} ${(baseX - trunkW * 1.15).toFixed(1)} ${(baseY + 2).toFixed(1)} Z"
            fill="url(#trunk-${uid})" stroke="${p.trunkDark}" stroke-width="1.2" stroke-linejoin="round" />
      <!-- Bark texture lines -->
      <path d="M ${(baseX - 3).toFixed(1)} ${(baseY - 10).toFixed(1)} Q ${(midX - 2).toFixed(1)} ${(midY + 6).toFixed(1)} ${(topX - 1).toFixed(1)} ${(trunkTopY + 16).toFixed(1)}"
            fill="none" stroke="${p.trunkDark}" stroke-width="1.1" stroke-linecap="round" opacity="0.35" />
      <path d="M ${(baseX + 4).toFixed(1)} ${(baseY - 18).toFixed(1)} Q ${(midX + 3).toFixed(1)} ${(midY - 2).toFixed(1)} ${(topX + 2).toFixed(1)} ${(trunkTopY + 22).toFixed(1)}"
            fill="none" stroke="${p.trunkLight}" stroke-width="1" stroke-linecap="round" opacity="0.4" />
      <!-- Primary boughs -->
      <path d="M ${(topX - 2).toFixed(1)} ${(trunkTopY + 6).toFixed(1)} Q ${(topX - 18).toFixed(1)} ${(trunkTopY - 8).toFixed(1)} ${leftBoughEnd.x.toFixed(1)} ${leftBoughEnd.y.toFixed(1)}"
            fill="none" stroke="${p.trunk}" stroke-width="${isSapling ? 4.2 : 6.8}" stroke-linecap="round" />
      <path d="M ${(topX + 2).toFixed(1)} ${(trunkTopY + 4).toFixed(1)} Q ${(topX + 20).toFixed(1)} ${(trunkTopY - 9).toFixed(1)} ${rightBoughEnd.x.toFixed(1)} ${rightBoughEnd.y.toFixed(1)}"
            fill="none" stroke="${p.trunk}" stroke-width="${isSapling ? 4.2 : 6.4}" stroke-linecap="round" />
      <path d="M ${topX.toFixed(1)} ${(trunkTopY + 2).toFixed(1)} Q ${(topX + 2).toFixed(1)} ${(trunkTopY - 20).toFixed(1)} ${centerBoughEnd.x.toFixed(1)} ${centerBoughEnd.y.toFixed(1)}"
            fill="none" stroke="${p.trunk}" stroke-width="${isSapling ? 3.5 : 5.4}" stroke-linecap="round" />
    </g>
  `;

  // Extra gnarled dead/withering twigs
  if (isDead || isWithering) {
    trunkMarkup += `
      <g class="dead-twigs" fill="none" stroke="${p.trunk}" stroke-linecap="round">
        <!-- Left crooked sub-branches -->
        <path d="M ${leftBoughEnd.x.toFixed(1)} ${leftBoughEnd.y.toFixed(1)} L ${(leftBoughEnd.x - 18).toFixed(1)} ${(leftBoughEnd.y - 16).toFixed(1)} L ${(leftBoughEnd.x - 24).toFixed(1)} ${(leftBoughEnd.y - 26).toFixed(1)}" stroke-width="3.2" />
        <path d="M ${(leftBoughEnd.x + 8).toFixed(1)} ${(leftBoughEnd.y + 6).toFixed(1)} L ${(leftBoughEnd.x - 14).toFixed(1)} ${(leftBoughEnd.y + 8).toFixed(1)}" stroke-width="2.4" />
        <path d="M ${(leftBoughEnd.x - 10).toFixed(1)} ${(leftBoughEnd.y - 9).toFixed(1)} L ${(leftBoughEnd.x - 2).toFixed(1)} ${(leftBoughEnd.y - 24).toFixed(1)}" stroke-width="2.2" />
        <!-- Right crooked sub-branches -->
        <path d="M ${rightBoughEnd.x.toFixed(1)} ${rightBoughEnd.y.toFixed(1)} L ${(rightBoughEnd.x + 17).toFixed(1)} ${(rightBoughEnd.y - 14).toFixed(1)} L ${(rightBoughEnd.x + 25).toFixed(1)} ${(rightBoughEnd.y - 22).toFixed(1)}" stroke-width="3.2" />
        <path d="M ${(rightBoughEnd.x - 6).toFixed(1)} ${(rightBoughEnd.y + 4).toFixed(1)} L ${(rightBoughEnd.x + 16).toFixed(1)} ${(rightBoughEnd.y + 10).toFixed(1)}" stroke-width="2.3" />
        <path d="M ${(rightBoughEnd.x + 8).toFixed(1)} ${(rightBoughEnd.y - 7).toFixed(1)} L ${(rightBoughEnd.x + 4).toFixed(1)} ${(rightBoughEnd.y - 25).toFixed(1)}" stroke-width="2.1" />
        <!-- Crown twigs -->
        <path d="M ${centerBoughEnd.x.toFixed(1)} ${centerBoughEnd.y.toFixed(1)} L ${(centerBoughEnd.x - 16).toFixed(1)} ${(centerBoughEnd.y - 20).toFixed(1)}" stroke-width="2.7" />
        <path d="M ${centerBoughEnd.x.toFixed(1)} ${centerBoughEnd.y.toFixed(1)} L ${(centerBoughEnd.x + 15).toFixed(1)} ${(centerBoughEnd.y - 18).toFixed(1)} L ${(centerBoughEnd.x + 21).toFixed(1)} ${(centerBoughEnd.y - 27).toFixed(1)}" stroke-width="2.4" />
        <path d="M ${(centerBoughEnd.x - 7).toFixed(1)} ${(centerBoughEnd.y - 9).toFixed(1)} L ${(centerBoughEnd.x + 3).toFixed(1)} ${(centerBoughEnd.y - 26).toFixed(1)}" stroke-width="1.9" />
      </g>
    `;
  }

  // 4. Canopy foliage (varies from full lush clouds -> thinning -> sparse -> none for dead)
  let canopyMarkup = '';
  if (!isDead) {
    if (isWithering) {
      // Sparse brittle autumn leaf tufts clinging to outer twigs
      const sparseTufts = [
        { x: leftBoughEnd.x - 10, y: leftBoughEnd.y - 10, rx: 14, ry: 10 },
        { x: rightBoughEnd.x + 8, y: rightBoughEnd.y - 8, rx: 15, ry: 11 },
        { x: centerBoughEnd.x - 6, y: centerBoughEnd.y - 12, rx: 13, ry: 9 },
        { x: centerBoughEnd.x + 12, y: centerBoughEnd.y - 4, rx: 11, ry: 8 },
      ];
      canopyMarkup = `
        <g class="tree-canopy canopy-sway-slow">
          ${sparseTufts
            .map(
              (t, i) => `
                <ellipse cx="${t.x.toFixed(1)}" cy="${t.y.toFixed(1)}" rx="${t.rx}" ry="${t.ry}"
                         fill="${i % 2 === 0 ? p.canopyMid : p.canopyFront}" opacity="0.88" />
                <ellipse cx="${(t.x - 3).toFixed(1)}" cy="${(t.y - 2).toFixed(1)}" rx="${(t.rx * 0.55).toFixed(1)}" ry="${(t.ry * 0.55).toFixed(1)}"
                         fill="${p.canopyHighlight}" opacity="0.55" />
              `
            )
            .join('')}
        </g>
      `;
    } else {
      const canopyOpacity = isRotting ? 0.84 : 1;
      const backLobes = lobes
        .map(
          (l) =>
            `<ellipse cx="${l.x.toFixed(1)}" cy="${(l.y + 4).toFixed(1)}" rx="${(l.rx * 1.04).toFixed(1)}" ry="${(l.ry * 1.02).toFixed(1)}" fill="${p.canopyBack}" />`
        )
        .join('');
      const midLobes = lobes
        .map(
          (l) =>
            `<ellipse cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" rx="${(l.rx * 0.94).toFixed(1)}" ry="${(l.ry * 0.92).toFixed(1)}" fill="${p.canopyMid}" />`
        )
        .join('');
      const frontLobes = lobes
        .slice(0, 5)
        .map(
          (l) =>
            `<ellipse cx="${(l.x - 2).toFixed(1)}" cy="${(l.y - 5).toFixed(1)}" rx="${(l.rx * 0.72).toFixed(1)}" ry="${(l.ry * 0.68).toFixed(1)}" fill="${p.canopyFront}" />`
        )
        .join('');
      const highlights = lobes
        .slice(2, 5)
        .map(
          (l) =>
            `<ellipse cx="${(l.x - 5).toFixed(1)}" cy="${(l.y - 10).toFixed(1)}" rx="${(l.rx * 0.42).toFixed(1)}" ry="${(l.ry * 0.34).toFixed(1)}" fill="${p.canopyHighlight}" opacity="0.62" />`
        )
        .join('');

      canopyMarkup = `
        <g class="tree-canopy canopy-sway" opacity="${canopyOpacity}">
          ${backLobes}
          ${midLobes}
          ${frontLobes}
          ${highlights}
        </g>
      `;
    }
  }

  // 5. Stage-specific blossoms, apples on branches, fallen apples, flies, basket
  // Anchor positions inside the canopy
  const fruitAnchors = [
    { x: cx - 38 * scaleCanopy, y: cy + 8 * scaleCanopy },
    { x: cx + 36 * scaleCanopy, y: cy + 6 * scaleCanopy },
    { x: cx - 18 * scaleCanopy, y: cy - 16 * scaleCanopy },
    { x: cx + 19 * scaleCanopy, y: cy - 18 * scaleCanopy },
    { x: cx + 1 * scaleCanopy, y: cy + 12 * scaleCanopy },
    { x: cx - 30 * scaleCanopy, y: cy - 14 * scaleCanopy },
    { x: cx + 28 * scaleCanopy, y: cy - 2 * scaleCanopy },
    { x: cx - 2 * scaleCanopy, y: cy - 28 * scaleCanopy },
  ].map((pt) => ({
    x: pt.x + (rng() - 0.5) * 8,
    y: pt.y + (rng() - 0.5) * 7,
  }));

  let canopyDetails = '';
  let groundDetails = '';

  switch (stageId) {
    case 'sapling': {
      // 3 tender pink buds/blossoms
      canopyDetails = fruitAnchors
        .slice(0, 3)
        .map((pt) => renderBlossom({ x: pt.x, y: pt.y, scale: 0.78, rot: rng() * 60 }))
        .join('');
      break;
    }
    case 'perennial': {
      // Gentle evergreen with 2 serene white blossoms
      canopyDetails = fruitAnchors
        .slice(2, 4)
        .map((pt) => renderBlossom({ x: pt.x, y: pt.y, scale: 0.85, rot: rng() * 50 }))
        .join('');
      break;
    }
    case 'blossoming': {
      // 6 open apple blossoms + 2 tiny green fruitlets
      canopyDetails =
        fruitAnchors
          .slice(0, 6)
          .map((pt) => renderBlossom({ x: pt.x, y: pt.y, scale: 0.96 + rng() * 0.18, rot: rng() * 72 }))
          .join('') +
        fruitAnchors
          .slice(6, 8)
          .map((pt) => renderApple({ x: pt.x, y: pt.y, r: 4.5, variant: 'fruitlet', rotAngle: (rng() - 0.5) * 16 }))
          .join('');
      break;
    }
    case 'bearing': {
      // 6 crisp growing green apples
      canopyDetails = fruitAnchors
        .slice(0, 6)
        .map((pt) => renderApple({ x: pt.x, y: pt.y, r: 6.4 + rng() * 1.1, variant: 'green', rotAngle: (rng() - 0.5) * 18 }))
        .join('');
      break;
    }
    case 'ripening': {
      // 7 swelling apples transitioning from green-gold to warm coral blush
      canopyDetails = fruitAnchors
        .slice(0, 7)
        .map((pt, i) =>
          renderApple({
            x: pt.x,
            y: pt.y,
            r: 7.4 + rng() * 1.1,
            variant: i % 3 === 0 ? 'ripe' : 'blush',
            rotAngle: (rng() - 0.5) * 16,
          })
        )
        .join('');
      break;
    }
    case 'ripe': {
      // 8 plump, glossy crimson apples — peak harvest!
      canopyDetails = fruitAnchors
        .map((pt) => renderApple({ x: pt.x, y: pt.y, r: 8.2 + rng() * 1.1, variant: 'ripe', rotAngle: (rng() - 0.5) * 14 }))
        .join('');
      break;
    }
    case 'overripe': {
      // 5 bruised apples still clinging, 2 fallen bruised apples on grass + 2 flies
      canopyDetails = fruitAnchors
        .slice(0, 5)
        .map((pt, i) =>
          renderApple({
            x: pt.x,
            y: pt.y,
            r: 7.5 + rng() * 0.9,
            variant: i < 2 ? 'ripe' : 'bruised',
            rotAngle: (rng() - 0.5) * 24,
          })
        )
        .join('');
      const fallen = [
        { x: 84 + rng() * 10, y: 196 },
        { x: 148 + rng() * 12, y: 198 },
      ];
      groundDetails =
        fallen.map((pt, i) => renderApple({ x: pt.x, y: pt.y, r: 7.1, variant: 'bruised', rotAngle: i === 0 ? -38 : 42 })).join('') +
        renderFlies(rng, fallen);
      break;
    }
    case 'rotting': {
      // 3 rotted apples clinging + 4 rotted apples on ground + flies + drifting leaves
      canopyDetails =
        fruitAnchors
          .slice(0, 3)
          .map((pt) => renderApple({ x: pt.x, y: pt.y, r: 6.8, variant: 'rotten', rotAngle: (rng() - 0.5) * 32 }))
          .join('') + renderFallingLeaves(rng, p, 3);
      const fallen = [
        { x: 76, y: 197 },
        { x: 96, y: 202 },
        { x: 146, y: 200 },
        { x: 164, y: 196 },
      ];
      groundDetails =
        fallen.map((pt, i) => renderApple({ x: pt.x, y: pt.y, r: 6.7, variant: 'rotten', rotAngle: (i - 1.5) * 34 })).join('') +
        renderFlies(rng, [fallen[0], fallen[2], { x: cx - 12, y: cy + 6 }]);
      break;
    }
    case 'withering': {
      // 1 shriveled apple clinging, 2 shriveled on ground + falling dry leaves + 1 fly
      canopyDetails =
        renderApple({ x: leftBoughEnd.x - 4, y: leftBoughEnd.y + 8, r: 5.8, variant: 'shriveled', rotAngle: 18 }) +
        renderFallingLeaves(rng, p, 5);
      const fallen = [
        { x: 88, y: 200 },
        { x: 152, y: 199 },
      ];
      groundDetails =
        fallen.map((pt, i) => renderApple({ x: pt.x, y: pt.y, r: 5.6, variant: 'shriveled', rotAngle: i === 0 ? -55 : 62 })).join('') +
        renderFlies(rng, [fallen[1]]);
      break;
    }
    case 'dead': {
      // Dry shriveled core on cracked earth & fallen twigs
      groundDetails = `
        <path d="M 78 202 L 96 198 M 148 201 L 166 204" stroke="${p.trunkDark}" stroke-width="1.8" stroke-linecap="round" opacity="0.7" />
        ${renderApple({ x: 142, y: 200, r: 4.9, variant: 'shriveled', rotAngle: 78 })}
      `;
      break;
    }
    case 'harvested': {
      // Warm sparkles in sunlit canopy + full woven harvest basket at tree roots
      canopyDetails = `
        <g class="harvest-sparkles" fill="#FFF7CC">
          <path d="M ${(cx - 28).toFixed(1)} ${(cy - 22).toFixed(1)} l 2 -5 l 2 5 l 5 2 l -5 2 l -2 5 l -2 -5 l -5 -2 z" opacity="0.85" />
          <path d="M ${(cx + 30).toFixed(1)} ${(cy - 12).toFixed(1)} l 1.5 -3.8 l 1.5 3.8 l 3.8 1.5 l -3.8 1.5 l -1.5 3.8 l -1.5 -3.8 l -3.8 -1.5 z" opacity="0.78" />
        </g>
      `;
      groundDetails = renderHarvestBasket(152, 194);
      break;
    }
    default:
      break;
  }

  return `
    <svg viewBox="0 0 240 226" class="${sizeClass} stage-${stageId}" role="img" aria-label="Apple tree in ${stageId} stage" xmlns="http://www.w3.org/2000/svg">
      ${auraMarkup}
      ${groundMarkup}
      ${trunkMarkup}
      <g class="canopy-group">
        ${canopyMarkup}
        ${canopyDetails}
      </g>
      ${groundDetails}
    </svg>
  `;
}
