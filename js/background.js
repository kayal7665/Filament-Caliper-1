(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * 2D Vacuum Tube Laboratory background renderer.
   * Pre-renders static architectural layers (walls, metal platforms, glass chamber housings,
   * cables, and equipment) onto an offscreen HiDPI canvas, then composites live animated
   * effects (filament glow, ionized plasma, oscilloscope waves, gauge needles, LEDs, motes).
   */
  class LabBackground {
    constructor(config) {
      this.config = config;
      this.width = config.canvas.width;
      this.height = config.canvas.height;
      this.dpr = 1;

      this.cacheCanvas = null;
      this.cacheCtx = null;

      // Deterministic dust motes drifting softly in lab light cones
      this.motes = this._createMotes(38);

      // Animated gauge definitions (x, y, radius, baseAngle, wobbleSpeed, wobbleAmp, phase)
      this.gauges = [
        { x: 506, y: 569, r: 16, base: -Math.PI * 0.68, speed: 1.9, amp: 0.14, phase: 0.2 },
        { x: 774, y: 569, r: 16, base: -Math.PI * 0.34, speed: 2.3, amp: 0.11, phase: 1.4 },
        { x: 1094, y: 492, r: 18, base: -Math.PI * 0.56, speed: 1.5, amp: 0.18, phase: 2.8 },
        { x: 1144, y: 492, r: 18, base: -Math.PI * 0.38, speed: 2.7, amp: 0.12, phase: 0.9 },
        { x: 1002, y: 312, r: 14, base: -Math.PI * 0.62, speed: 1.4, amp: 0.1, phase: 3.1 },
        { x: 1042, y: 312, r: 14, base: -Math.PI * 0.44, speed: 2.1, amp: 0.14, phase: 4.0 },
      ];

      // Blinking indicator LEDs across racks and consoles
      this.leds = [
        { x: 120, y: 584, r: 2.6, color: '#4ade80', rate: 1.8, phase: 0.1 },
        { x: 132, y: 584, r: 2.6, color: '#fbbf24', rate: 0.9, phase: 1.2 },
        { x: 144, y: 584, r: 2.6, color: '#38bdf8', rate: 2.5, phase: 2.4 },
        { x: 294, y: 552, r: 2.8, color: '#4ade80', rate: 1.3, phase: 0.7 },
        { x: 308, y: 552, r: 2.8, color: '#f87171', rate: 3.1, phase: 1.9 },
        { x: 322, y: 552, r: 2.8, color: '#fbbf24', rate: 0.7, phase: 3.5 },
        { x: 560, y: 586, r: 2.5, color: '#ff9c38', rate: 1.2, phase: 0.5 },
        { x: 720, y: 586, r: 2.5, color: '#ff9c38', rate: 1.2, phase: 2.1 },
        { x: 966, y: 365, r: 2.4, color: '#4ade80', rate: 2.2, phase: 0.4 },
        { x: 980, y: 365, r: 2.4, color: '#38bdf8', rate: 1.1, phase: 1.7 },
        { x: 994, y: 365, r: 2.4, color: '#f59e0b', rate: 2.8, phase: 2.9 },
        { x: 1094, y: 360, r: 2.5, color: '#4ade80', rate: 1.6, phase: 0.8 },
        { x: 1110, y: 360, r: 2.5, color: '#f87171', rate: 0.8, phase: 2.2 },
        { x: 1126, y: 360, r: 2.5, color: '#38bdf8', rate: 3.4, phase: 3.6 },
        { x: 1142, y: 360, r: 2.5, color: '#4ade80', rate: 1.9, phase: 1.1 },
        { x: 86, y: 400, r: 2.6, color: '#f59e0b', rate: 1.4, phase: 0.3 },
        { x: 102, y: 400, r: 2.6, color: '#4ade80', rate: 0.6, phase: 1.5 },
      ];

      // Overhead catenary cables that also carry subtle live energy pulses
      this.pulseCables = [
        { p0: [240, 108], p1: [425, 250], p2: [575, 198], color: '#ffae42', speed: 0.24, offset: 0.1 },
        { p0: [1040, 108], p1: [855, 255], p2: [705, 198], color: '#38bdf8', speed: 0.19, offset: 0.55 },
        { p0: [220, 412], p1: [370, 500], p2: [518, 540], color: '#ff9c38', speed: 0.29, offset: 0.32 },
        { p0: [1040, 386], p1: [915, 495], p2: [762, 540], color: '#5eead4', speed: 0.22, offset: 0.78 },
      ];

      // Rising ionization particles inside left & right plasma chambers
      this.ions = this._createIons();

      // Secondary bench / rack mini vacuum tubes
      this.miniTubes = [
        { x: 1168, y: 294, w: 14, h: 30, color: '#ff9c38', phase: 0.0 },
        { x: 1190, y: 294, w: 14, h: 30, color: '#ff8a2a', phase: 1.3 },
        { x: 1212, y: 294, w: 14, h: 30, color: '#ffaa44', phase: 2.6 },
        { x: 262, y: 500, w: 14, h: 32, color: '#ff9c38', phase: 0.7 },
        { x: 286, y: 500, w: 14, h: 32, color: '#ffb347', phase: 2.1 },
      ];

      this._initCache();
    }

    _createMotes(count) {
      const motes = [];
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < count; i++) {
        motes.push({
          x: 60 + rand() * (this.width - 120),
          y: 110 + rand() * 490,
          r: 0.9 + rand() * 1.9,
          speedY: -5 - rand() * 9,
          driftAmp: 4 + rand() * 10,
          driftSpeed: 0.4 + rand() * 0.7,
          phase: rand() * Math.PI * 2,
          alpha: 0.14 + rand() * 0.34,
          warm: rand() > 0.42,
        });
      }
      return motes;
    }

    _createIons() {
      const list = [];
      let seed = 4242;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      // Left tall cyan chamber: x ~ 170..238, y ~ 214..414
      for (let i = 0; i < 14; i++) {
        list.push({
          cx: 204,
          halfW: 22,
          top: 222,
          bottom: 408,
          xOffset: (rand() * 2 - 1) * 18,
          yNorm: rand(),
          speed: 0.14 + rand() * 0.22,
          size: 1.2 + rand() * 1.8,
          color: '#67e8f9',
          phase: rand() * Math.PI * 2,
        });
      }
      // Right upper teal chamber: x ~ 1044..1098, y ~ 164..332
      for (let i = 0; i < 10; i++) {
        list.push({
          cx: 1188,
          halfW: 26,
          top: 172,
          bottom: 248,
          xOffset: (rand() * 2 - 1) * 18,
          yNorm: rand(),
          speed: 0.18 + rand() * 0.24,
          size: 1.1 + rand() * 1.5,
          color: '#5eead4',
          phase: rand() * Math.PI * 2,
        });
      }
      // Center warm chamber sparks/dust: x ~ 560..720, y ~ 228..518
      for (let i = 0; i < 18; i++) {
        list.push({
          cx: 640,
          halfW: 54,
          top: 236,
          bottom: 514,
          xOffset: (rand() * 2 - 1) * 48,
          yNorm: rand(),
          speed: 0.11 + rand() * 0.2,
          size: 1.2 + rand() * 2.0,
          color: '#ffd08a',
          phase: rand() * Math.PI * 2,
        });
      }
      return list;
    }

    _initCache() {
      if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        this.cacheCanvas = document.createElement('canvas');
        this.cacheCtx = this.cacheCanvas.getContext('2d');
      }
    }

    /**
     * Rebuild the static offscreen layer if DPR changes or on first render.
     */
    ensureCache(dpr) {
      if (!this.cacheCanvas || !this.cacheCtx) {
        return false;
      }
      const targetW = Math.round(this.width * dpr);
      const targetH = Math.round(this.height * dpr);
      if (
        this.dpr !== dpr ||
        this.cacheCanvas.width !== targetW ||
        this.cacheCanvas.height !== targetH
      ) {
        this.dpr = dpr;
        this.cacheCanvas.width = targetW;
        this.cacheCanvas.height = targetH;
        const c = this.cacheCtx;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.drawStaticScene(c);
      }
      return true;
    }

    /**
     * Draw complete background (static scene + live animated elements).
     */
    render(ctx, time, dpr) {
      if (this.ensureCache(dpr)) {
        // Draw cached HiDPI buffer at logical size
        ctx.drawImage(this.cacheCanvas, 0, 0, this.width, this.height);
      } else {
        // Fallback when running in environments without offscreen canvas support
        this.drawStaticScene(ctx);
      }

      this.drawDynamicElements(ctx, time);
    }

    // =========================================================================
    // Static Scene Layers (cached once per DPR)
    // =========================================================================

    drawStaticScene(ctx) {
      this._drawBackWall(ctx);
      this._drawBackgroundPipes(ctx);
      this._drawCeilingGantry(ctx);
      this._drawWallCables(ctx);
      this._drawPlatforms(ctx);
      this._drawLadders(ctx);
      this._drawLeftUpperEquipment(ctx);
      this._drawRightUpperEquipment(ctx);
      this._drawLeftLowerBench(ctx);
      this._drawRightLowerPump(ctx);
      this._drawCentralPedestal(ctx);
      this._drawGlassChambers(ctx);
      this._drawForegroundCables(ctx);
      this._drawFloorDeck(ctx);
      this._drawVignette(ctx);
    }

    _drawBackWall(ctx) {
      const w = this.width;
      const h = this.height;

      // Base slate-steel ambient gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0a0f16');
      bg.addColorStop(0.28, '#131b26');
      bg.addColorStop(0.75, '#16202d');
      bg.addColorStop(1, '#0e131b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Large recessed steel wall panels
      const panelW = 160;
      const panelH = 148;
      for (let row = 0; row < 5; row++) {
        const y = 76 + row * panelH;
        for (let col = 0; col < 8; col++) {
          const x = col * panelW;
          const shade = (row + col) % 2 === 0 ? '#182230' : '#151e2a';

          ctx.fillStyle = shade;
          ctx.fillRect(x + 2, y + 2, panelW - 4, panelH - 4);

          // Recessed top bevel shadow & bottom highlight
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 3, y + 3, panelW - 6, panelH - 6);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 4, y + panelH - 4);
          ctx.lineTo(x + panelW - 4, y + panelH - 4);
          ctx.moveTo(x + panelW - 4, y + 4);
          ctx.lineTo(x + panelW - 4, y + panelH - 4);
          ctx.stroke();

          // Subtle corner rivets
          this._drawRivet(ctx, x + 12, y + 12, 2);
          this._drawRivet(ctx, x + panelW - 12, y + 12, 2);
          this._drawRivet(ctx, x + 12, y + panelH - 12, 2);
          this._drawRivet(ctx, x + panelW - 12, y + panelH - 12, 2);
        }
      }

      // Vertical heavy structural I-beam pilasters
      const beamXs = [148, 430, 826, 1108];
      for (let i = 0; i < beamXs.length; i++) {
        const bx = beamXs[i];
        const bGrad = ctx.createLinearGradient(bx, 0, bx + 26, 0);
        bGrad.addColorStop(0, '#0f141c');
        bGrad.addColorStop(0.2, '#242e3c');
        bGrad.addColorStop(0.55, '#19212c');
        bGrad.addColorStop(0.85, '#2a3545');
        bGrad.addColorStop(1, '#0c1118');
        ctx.fillStyle = bGrad;
        ctx.fillRect(bx, 72, 26, 540);

        // Horizontal flange ribs
        ctx.fillStyle = '#0e131b';
        for (let ry = 138; ry < 600; ry += 74) {
          ctx.fillRect(bx - 2, ry, 30, 5);
          ctx.fillStyle = 'rgba(148, 163, 184, 0.1)';
          ctx.fillRect(bx - 2, ry, 30, 1);
          ctx.fillStyle = '#0e131b';
        }
      }

      // Dark ceiling shadow recess
      ctx.fillStyle = '#080c12';
      ctx.fillRect(0, 0, w, 74);

      // Horizontal steel wall wainscoting dado band behind main floor
      ctx.fillStyle = '#1b2430';
      ctx.fillRect(0, 514, w, 98);
      ctx.fillStyle = '#253142';
      ctx.fillRect(0, 514, w, 4);
      ctx.fillStyle = '#0b1017';
      ctx.fillRect(0, 518, w, 2);

      // Recessed louver vent slats in mid wall
      this._drawWallVent(ctx, 456, 424, 52, 72);
      this._drawWallVent(ctx, 772, 424, 52, 72);
    }

    _drawWallVent(ctx, x, y, w, h) {
      ctx.fillStyle = '#0c1118';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#2e3a4c';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);

      for (let sy = y + 8; sy < y + h - 4; sy += 8) {
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(x + 5, sy, w - 10, 4);
        ctx.fillStyle = '#070a0f';
        ctx.fillRect(x + 5, sy + 4, w - 10, 3);
      }
    }

    _drawBackgroundPipes(ctx) {
      // High horizontal copper steam/coolant pipe
      this._drawPipe(ctx, 0, 152, this.width, 152, 11, 'copper');
      // Secondary steel vacuum return pipe
      this._drawPipe(ctx, 0, 174, this.width, 174, 8, 'steel');
      // Lower horizontal manifold pipe across back wall
      this._drawPipe(ctx, 0, 488, this.width, 488, 12, 'steel');

      // Vertical pipe risers feeding the central crown manifold
      this._drawPipe(ctx, 496, 152, 496, 540, 10, 'copper');
      this._drawPipe(ctx, 784, 152, 784, 540, 10, 'copper');

      // Branch elbows connecting central chamber crown to upper pipes
      this._drawPipe(ctx, 496, 198, 560, 198, 10, 'copper');
      this._drawPipe(ctx, 720, 198, 784, 198, 10, 'copper');

      // Pipe collars / clamps
      const clampPositions = [
        [240, 152], [380, 152], [496, 152], [640, 152], [784, 152], [930, 152], [1160, 152],
        [496, 286], [496, 396], [784, 286], [784, 396],
      ];
      for (let i = 0; i < clampPositions.length; i++) {
        const [cx, cy] = clampPositions[i];
        ctx.fillStyle = '#2f3a4a';
        ctx.fillRect(cx - 5, cy - 8, 10, 16);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(cx - 5, cy - 8, 10, 2);
      }

      // Copper valve wheel on right riser
      this._drawValveWheel(ctx, 784, 342, 16, '#9c3d35');
      this._drawValveWheel(ctx, 496, 342, 14, '#8e5e2f');
    }

    _drawPipe(ctx, x1, y1, x2, y2, thickness, material) {
      const horizontal = Math.abs(y1 - y2) < 1;
      const half = thickness * 0.5;
      const colors =
        material === 'copper'
          ? ['#3f2314', '#9c5c32', '#d28b52', '#703d1f', '#2d170c']
          : ['#141a23', '#394658', '#60728b', '#2b3544', '#0e131a'];

      const grad = horizontal
        ? ctx.createLinearGradient(0, y1 - half, 0, y1 + half)
        : ctx.createLinearGradient(x1 - half, 0, x1 + half, 0);

      grad.addColorStop(0, colors[0]);
      grad.addColorStop(0.28, colors[1]);
      grad.addColorStop(0.42, colors[2]);
      grad.addColorStop(0.75, colors[3]);
      grad.addColorStop(1, colors[4]);

      ctx.fillStyle = grad;
      if (horizontal) {
        ctx.fillRect(Math.min(x1, x2), y1 - half, Math.abs(x2 - x1), thickness);
      } else {
        ctx.fillRect(x1 - half, Math.min(y1, y2), thickness, Math.abs(y2 - y1));
      }

      // Pipe collar joint shadow where pipe enters elbow
      if (!horizontal) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x1 - half - 2, y1 - 3, thickness + 4, 6);
      }
    }

    _drawValveWheel(ctx, cx, cy, r, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1.5, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawCeilingGantry(ctx) {
      const w = this.width;
      const top = 74;
      const bot = 104;

      // Cross-braced truss gantry
      ctx.strokeStyle = '#283344';
      ctx.lineWidth = 3;
      for (let x = 0; x < w; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + 24, bot);
        ctx.lineTo(x + 48, top);
        ctx.stroke();
      }

      // Top and bottom steel chords
      ctx.fillStyle = '#202937';
      ctx.fillRect(0, top - 6, w, 10);
      ctx.fillStyle = '#2c3749';
      ctx.fillRect(0, bot - 4, w, 10);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.fillRect(0, bot - 4, w, 1.5);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(0, bot + 6, w, 4);

      // Hanging industrial pendant lamps
      const lamps = [
        { x: 245, len: 28, coneColor: 'rgba(103, 232, 249, 0.08)' },
        { x: 640, len: 22, coneColor: 'rgba(255, 190, 100, 0.11)' },
        { x: 1035, len: 28, coneColor: 'rgba(103, 232, 249, 0.08)' },
      ];
      for (let i = 0; i < lamps.length; i++) {
        const lamp = lamps[i];
        const lx = lamp.x;
        const ly = bot + 6 + lamp.len;

        // Soft light cone
        const cone = ctx.createLinearGradient(lx, ly + 8, lx, ly + 290);
        cone.addColorStop(0, lamp.coneColor);
        cone.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(lx - 18, ly + 8);
        ctx.lineTo(lx + 18, ly + 8);
        ctx.lineTo(lx + 148, ly + 290);
        ctx.lineTo(lx - 148, ly + 290);
        ctx.closePath();
        ctx.fill();

        // Cord
        ctx.strokeStyle = '#1b222d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(lx, bot + 6);
        ctx.lineTo(lx, ly);
        ctx.stroke();

        // Shade
        ctx.fillStyle = '#2d3748';
        ctx.beginPath();
        ctx.moveTo(lx - 8, ly);
        ctx.lineTo(lx + 8, ly);
        ctx.lineTo(lx + 24, ly + 12);
        ctx.lineTo(lx - 24, ly + 12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Glowing underside diffuser bulb
        ctx.fillStyle = i === 1 ? '#ffe0a3' : '#ccf4ff';
        ctx.beginPath();
        ctx.ellipse(lx, ly + 12, 13, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawWallCables(ctx) {
      // Dark background sagging cable bundles
      this._drawCable(ctx, 0, 210, 148, 286, 290, 6, '#141922', 'rgba(148,163,184,0.12)');
      this._drawCable(ctx, 240, 108, 425, 250, 575, 198, 5, '#181e27', 'rgba(255,174,66,0.22)');
      this._drawCable(ctx, 1040, 108, 855, 255, 705, 198, 5, '#181e27', 'rgba(56,189,248,0.22)');

      // Secondary upper control harnesses
      this._drawCable(ctx, 310, 108, 445, 212, 560, 206, 3.2, '#10151d', 'rgba(148,163,184,0.16)');
      this._drawCable(ctx, 970, 108, 835, 216, 720, 206, 3.2, '#10151d', 'rgba(148,163,184,0.16)');
      this._drawCable(ctx, 380, 108, 392, 310, 318, 440, 3.5, '#171d26', 'rgba(148,163,184,0.14)');
      this._drawCable(ctx, 895, 108, 882, 290, 955, 412, 3.5, '#171d26', 'rgba(148,163,184,0.14)');

      // Lower mid-ground conduit loops feeding central pedestal
      this._drawCable(ctx, 220, 412, 370, 500, 518, 540, 6.5, '#171d26', 'rgba(255,156,56,0.22)');
      this._drawCable(ctx, 1040, 386, 915, 495, 762, 540, 6.5, '#171d26', 'rgba(94,234,212,0.22)');
    }

    _drawForegroundCables(ctx) {
      // Heavy ribbed floor-level hoses connecting side stations to central chamber
      this._drawCable(ctx, 342, 594, 415, 626, 476, 592, 7.5, '#141920', 'rgba(148,163,184,0.22)');
      this._drawCable(ctx, 346, 578, 410, 608, 480, 574, 4.2, '#47301b', 'rgba(234,154,68,0.26)');

      this._drawCable(ctx, 938, 592, 865, 624, 804, 590, 7.5, '#141920', 'rgba(148,163,184,0.22)');
      this._drawCable(ctx, 934, 574, 870, 604, 800, 572, 4.2, '#1c3b46', 'rgba(94,234,212,0.26)');
    }

    _drawCable(ctx, x0, y0, cx, cy, x1, y1, width, baseColor, rimColor) {
      // Soft drop shadow
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = width + 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + 3);
      ctx.quadraticCurveTo(cx, cy + 3, x1, y1 + 3);
      ctx.stroke();

      // Main insulation sheath
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();

      // Specular rim highlight
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = Math.max(1, width * 0.25);
      ctx.beginPath();
      ctx.moveTo(x0, y0 - width * 0.18);
      ctx.quadraticCurveTo(cx, cy - width * 0.18, x1, y1 - width * 0.18);
      ctx.stroke();
      ctx.restore();
    }

    _drawPlatforms(ctx) {
      // Left elevated metal platform
      this._drawElevatedPlatform(ctx, 0, 422, 372, 22, true);
      // Right elevated metal platform
      this._drawElevatedPlatform(ctx, 908, 396, 372, 22, false);
    }

    _drawElevatedPlatform(ctx, x, y, w, h, alignLeft) {
      // Support angled steel truss struts descending to wall pilasters / floor
      ctx.strokeStyle = '#253041';
      ctx.lineWidth = 8;
      if (alignLeft) {
        ctx.beginPath();
        ctx.moveTo(314, y + h);
        ctx.lineTo(314, 612);
        ctx.stroke();

        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(156, y + h);
        ctx.lineTo(156, 514);
        ctx.moveTo(156, y + h + 58);
        ctx.lineTo(242, y + h);
        ctx.moveTo(314, y + h + 70);
        ctx.lineTo(366, y + h);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(966, y + h);
        ctx.lineTo(966, 612);
        ctx.stroke();

        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(1124, y + h);
        ctx.lineTo(1124, 514);
        ctx.moveTo(1124, y + h + 58);
        ctx.lineTo(1038, y + h);
        ctx.moveTo(966, y + h + 70);
        ctx.lineTo(914, y + h);
        ctx.stroke();
      }

      // Platform shadow beneath fascia
      const underShadow = ctx.createLinearGradient(0, y + h, 0, y + h + 30);
      underShadow.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
      underShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = underShadow;
      ctx.fillRect(x, y + h, w, 30);

      // Steel girder deck body
      const deckGrad = ctx.createLinearGradient(0, y, 0, y + h);
      deckGrad.addColorStop(0, '#465468');
      deckGrad.addColorStop(0.2, '#2d3748');
      deckGrad.addColorStop(0.85, '#1c2430');
      deckGrad.addColorStop(1, '#10161e');
      ctx.fillStyle = deckGrad;
      ctx.fillRect(x, y, w, h);

      // Top metallic walking lip highlight
      ctx.fillStyle = '#6c7f99';
      ctx.fillRect(x, y, w, 3);

      // Worn hazard stripe strip along outer lip
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y + 6, w, 8);
      ctx.clip();
      ctx.fillStyle = '#1b2028';
      ctx.fillRect(x, y + 6, w, 8);
      ctx.fillStyle = 'rgba(191, 139, 44, 0.55)';
      for (let sx = x - 16; sx < x + w + 16; sx += 24) {
        ctx.beginPath();
        ctx.moveTo(sx, y + 14);
        ctx.lineTo(sx + 10, y + 14);
        ctx.lineTo(sx + 18, y + 6);
        ctx.lineTo(sx + 8, y + 6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Rivets along bottom flange
      for (let rx = x + 16; rx < x + w - 12; rx += 32) {
        this._drawRivet(ctx, rx, y + h - 4, 1.8);
      }

      // Safety handrail along back edge (leaving ladder opening clear)
      const railTop = y - 34;
      const railStart = alignLeft ? x + 8 : x + 56;
      const railEnd = alignLeft ? x + w - 56 : x + w - 8;

      ctx.strokeStyle = '#3b495e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(railStart, railTop);
      ctx.lineTo(railEnd, railTop);
      ctx.moveTo(railStart, railTop + 15);
      ctx.lineTo(railEnd, railTop + 15);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(railStart, railTop - 1);
      ctx.lineTo(railEnd, railTop - 1);
      ctx.stroke();

      // Vertical stanchion posts
      ctx.fillStyle = '#2d3748';
      for (let px = railStart; px <= railEnd; px += 60) {
        ctx.fillRect(px - 2, railTop - 2, 4, 36);
      }
      ctx.fillRect(railEnd - 2, railTop - 2, 4, 36);
    }

    _drawLadders(ctx) {
      this._drawLadder(ctx, 326, 422, 612);
      this._drawLadder(ctx, 922, 396, 612);
    }

    _drawLadder(ctx, x, topY, bottomY) {
      const w = 32;
      // Side rails
      ctx.fillStyle = '#2d3748';
      ctx.fillRect(x, topY - 12, 4, bottomY - topY + 12);
      ctx.fillRect(x + w - 4, topY - 12, 4, bottomY - topY + 12);
      ctx.fillStyle = '#53647c';
      ctx.fillRect(x, topY - 12, 1.5, bottomY - topY + 12);
      ctx.fillRect(x + w - 4, topY - 12, 1.5, bottomY - topY + 12);

      // Rungs
      for (let ry = topY + 10; ry < bottomY - 8; ry += 22) {
        ctx.fillStyle = '#3f4f66';
        ctx.fillRect(x + 2, ry, w - 4, 4);
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.fillRect(x + 2, ry, w - 4, 1);
      }
    }

    _drawLeftUpperEquipment(ctx) {
      // High-voltage transformer cabinet resting on left platform (y=422)
      const base = 422;
      ctx.fillStyle = '#1f2835';
      ctx.fillRect(36, base - 108, 108, 108);
      ctx.strokeStyle = '#394659';
      ctx.lineWidth = 2;
      ctx.strokeRect(36, base - 108, 108, 108);

      // Top bezel
      ctx.fillStyle = '#2c3747';
      ctx.fillRect(32, base - 114, 116, 8);

      // Dual ceramic high-voltage insulator stacks
      for (const ix of [66, 114]) {
        for (let r = 0; r < 4; r++) {
          const iy = base - 120 - r * 11;
          ctx.fillStyle = r % 2 === 0 ? '#5c6b7c' : '#3a4654';
          ctx.fillRect(ix - 9, iy - 6, 18, 6);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(ix - 9, iy - 6, 18, 1.5);
        }
        ctx.fillStyle = '#9c6e3b';
        ctx.fillRect(ix - 4, base - 168, 8, 8);
      }

      // Recessed cooling coil louvres
      ctx.fillStyle = '#11161f';
      ctx.fillRect(48, base - 92, 84, 52);
      for (let cy = base - 86; cy < base - 44; cy += 7) {
        ctx.fillStyle = '#8b5732';
        ctx.fillRect(54, cy, 72, 3.5);
        ctx.fillStyle = '#d38a52';
        ctx.fillRect(54, cy, 72, 1);
      }

      // Switch panel plate
      ctx.fillStyle = '#252f3e';
      ctx.fillRect(48, base - 32, 84, 22);
      // Warning triangle badge
      ctx.fillStyle = '#d99626';
      ctx.beginPath();
      ctx.moveTo(64, base - 27);
      ctx.lineTo(72, base - 14);
      ctx.lineTo(56, base - 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.fillRect(63.2, base - 22, 1.6, 5);

      // Stand base supporting the left tall cyan glass vacuum chamber (x=170..238)
      ctx.fillStyle = '#242e3c';
      ctx.fillRect(156, base - 24, 96, 24);
      ctx.fillStyle = '#3c4a5e';
      ctx.fillRect(152, base - 28, 104, 6);
      // Brass flange bolts
      for (let bx = 162; bx <= 246; bx += 21) {
        this._drawRivet(ctx, bx, base - 12, 2.2);
      }

      // Small adjacent power box on right of left platform
      ctx.fillStyle = '#1e2733';
      ctx.fillRect(262, base - 64, 46, 64);
      ctx.strokeStyle = '#354254';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(262, base - 64, 46, 64);
      ctx.fillStyle = '#0f141c';
      ctx.fillRect(270, base - 54, 30, 18);
      ctx.fillStyle = '#6b4226';
      ctx.fillRect(275, base - 28, 20, 8);
    }

    _drawRightUpperEquipment(ctx) {
      // Modular instrumentation rack resting on right platform (y=396)
      const base = 396;
      const rx = 960;
      const rw = 186;
      const rh = 132;

      ctx.fillStyle = '#1c2430';
      ctx.fillRect(rx, base - rh, rw, rh);
      ctx.strokeStyle = '#364357';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, base - rh, rw, rh);

      // Horizontal rack unit dividers
      ctx.strokeStyle = '#0e131b';
      ctx.lineWidth = 2;
      for (let dy = base - 44; dy > base - rh; dy -= 44) {
        ctx.beginPath();
        ctx.moveTo(rx, dy);
        ctx.lineTo(rx + rw, dy);
        ctx.stroke();
      }

      // Top rack module: twin analog meter faces (needles drawn dynamically)
      this._drawGaugeHousing(ctx, 1002, 312, 14);
      this._drawGaugeHousing(ctx, 1042, 312, 14);

      // Right side of upper rack module: glowing analog bar display panel
      ctx.fillStyle = '#0e141c';
      ctx.fillRect(1072, 290, 62, 24);
      ctx.strokeStyle = '#344155';
      ctx.lineWidth = 1;
      ctx.strokeRect(1072, 290, 62, 24);
      // Scale ticks
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      for (let tx = 1078; tx <= 1128; tx += 8) {
        ctx.beginPath();
        ctx.moveTo(tx, 306);
        ctx.lineTo(tx, 311);
        ctx.stroke();
      }

      // Middle rack module: toggle switch bank & rotary knobs
      for (let kx = 980; kx <= 1052; kx += 24) {
        ctx.fillStyle = '#2d3748';
        ctx.beginPath();
        ctx.arc(kx, 336, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5a6b82';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(kx, 336);
        ctx.lineTo(kx + 4, 331);
        ctx.stroke();
      }

      // Vent slots bottom right of rack
      for (let vy = 372; vy <= 386; vy += 5) {
        ctx.fillStyle = '#0b1016';
        ctx.fillRect(1080, vy, 54, 2.5);
      }

      // Elevated tube chassis beside rack (x=1154..1234)
      ctx.fillStyle = '#242f3f';
      ctx.fillRect(1154, base - 72, 82, 72);
      ctx.strokeStyle = '#3d4c61';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(1154, base - 72, 82, 72);
      // Ceramic sockets for 3 mini vacuum tubes
      for (let tx = 1168; tx <= 1212; tx += 22) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(tx - 8, base - 76, 16, 6);
      }
      // Upper bracket supporting small right plasma cylinder
      ctx.fillStyle = '#293546';
      ctx.fillRect(1158, 250, 62, 10);
      ctx.fillStyle = '#3f4f66';
      ctx.fillRect(1162, 158, 54, 10);
    }

    _drawLeftLowerBench(ctx) {
      const floorY = 612;
      // Heavy steel laboratory bench & cabinet
      ctx.fillStyle = '#1b232f';
      ctx.fillRect(62, floorY - 76, 286, 76);
      ctx.strokeStyle = '#334054';
      ctx.lineWidth = 2;
      ctx.strokeRect(62, floorY - 76, 286, 76);

      // Thick tabletop
      ctx.fillStyle = '#2f3b4d';
      ctx.fillRect(54, floorY - 84, 302, 10);
      ctx.fillStyle = '#53657d';
      ctx.fillRect(54, floorY - 84, 302, 2);

      // Drawers with handles
      for (let i = 0; i < 3; i++) {
        const dy = floorY - 66 + i * 20;
        ctx.fillStyle = '#222c3b';
        ctx.fillRect(74, dy, 104, 15);
        ctx.fillStyle = '#4c5c72';
        ctx.fillRect(114, dy + 6, 24, 3);
      }

      // Lower patch-bay cabinet right side
      ctx.fillStyle = '#111720';
      ctx.fillRect(198, floorY - 66, 138, 54);
      ctx.strokeStyle = '#2f3c4e';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(198, floorY - 66, 138, 54);
      for (let px = 212; px <= 320; px += 18) {
        for (let py = floorY - 52; py <= floorY - 26; py += 16) {
          ctx.fillStyle = '#38465a';
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#070a0e';
          ctx.beginPath();
          ctx.arc(px, py, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Dual-trace CRT Oscilloscope sitting on benchtop (x=76..238, y=458..528)
      const ox = 78;
      const oy = 460;
      const ow = 158;
      const oh = 68;
      ctx.fillStyle = '#263140';
      ctx.fillRect(ox, oy, ow, oh);
      ctx.strokeStyle = '#435369';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox, oy, ow, oh);

      // CRT bezel & recessed screen (live wave drawn in dynamic layer)
      ctx.fillStyle = '#0b1214';
      ctx.fillRect(ox + 10, oy + 9, 98, 50);
      ctx.strokeStyle = '#1d2d30';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 10, oy + 9, 98, 50);

      // Subtle CRT grid lines
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.14)';
      ctx.lineWidth = 0.8;
      for (let gx = ox + 26; gx < ox + 108; gx += 16) {
        ctx.beginPath();
        ctx.moveTo(gx, oy + 9);
        ctx.lineTo(gx, oy + 59);
        ctx.stroke();
      }
      for (let gy = oy + 19; gy < oy + 59; gy += 10) {
        ctx.beginPath();
        ctx.moveTo(ox + 10, gy);
        ctx.lineTo(ox + 108, gy);
        ctx.stroke();
      }

      // Oscilloscope dials
      for (const [kx, ky] of [
        [ox + 124, oy + 20],
        [ox + 144, oy + 20],
        [ox + 124, oy + 40],
        [ox + 144, oy + 40],
      ]) {
        ctx.fillStyle = '#141a24';
        ctx.beginPath();
        ctx.arc(kx, ky, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#60738b';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Ceramic tube socket base beside oscilloscope (2 mini warm vacuum tubes)
      ctx.fillStyle = '#2b3646';
      ctx.fillRect(250, 500, 52, 28);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(250, 500, 52, 28);

      // Bench lamp/power unit on right end
      ctx.fillStyle = '#232c3a';
      ctx.fillRect(310, 496, 36, 32);
      ctx.fillStyle = '#11161f';
      ctx.fillRect(316, 502, 24, 10);
    }

    _drawRightLowerPump(ctx) {
      const floorY = 612;
      // Steel skid frame supporting rotary vane vacuum pump
      ctx.fillStyle = '#1d2531';
      ctx.fillRect(934, floorY - 22, 286, 22);
      ctx.fillStyle = '#3c4a5f';
      ctx.fillRect(928, floorY - 26, 298, 6);

      // Pump motor body with horizontal cooling fins
      const px = 954;
      const py = floorY - 94;
      const pw = 104;
      const ph = 68;
      const mGrad = ctx.createLinearGradient(0, py, 0, py + ph);
      mGrad.addColorStop(0, '#3a475a');
      mGrad.addColorStop(0.5, '#252f3e');
      mGrad.addColorStop(1, '#141b24');
      ctx.fillStyle = mGrad;
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = '#4b5b72';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px, py, pw, ph);

      for (let fy = py + 8; fy < py + ph - 6; fy += 8) {
        ctx.fillStyle = '#121821';
        ctx.fillRect(px + 10, fy, 62, 3.5);
        ctx.fillStyle = 'rgba(148,163,184,0.18)';
        ctx.fillRect(px + 10, fy + 3.5, 62, 1);
      }

      // Flywheel pulley on right side of pump
      ctx.fillStyle = '#151c26';
      ctx.beginPath();
      ctx.arc(px + pw - 14, py + ph * 0.5, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4b5c73';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(px + pw - 14, py + ph * 0.5, 7, 0, Math.PI * 2);
      ctx.fill();

      // Oil sight glass indicator
      ctx.fillStyle = '#3d2814';
      ctx.beginPath();
      ctx.arc(px + 82, py + 52, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b46f2b';
      ctx.beginPath();
      ctx.arc(px + 82, py + 53, 4.2, 0, Math.PI);
      ctx.fill();

      // Heavy vertical manifold block with twin pressure gauges
      ctx.fillStyle = '#242e3d';
      ctx.fillRect(1070, 470, 98, 116);
      ctx.strokeStyle = '#3b4a5e';
      ctx.lineWidth = 2;
      ctx.strokeRect(1070, 470, 98, 116);

      // Manifold vertical pipe up to upper platform
      this._drawPipe(ctx, 1119, 418, 1119, 470, 12, 'steel');
      // Exhaust stack right side
      this._drawPipe(ctx, 1196, 444, 1196, 586, 18, 'copper');
      ctx.fillStyle = '#3b4a5e';
      ctx.fillRect(1182, 438, 28, 10);

      // Twin pressure gauge housings (needles drawn dynamically)
      this._drawGaugeHousing(ctx, 1094, 492, 18);
      this._drawGaugeHousing(ctx, 1144, 492, 18);

      // Handwheel on manifold
      this._drawValveWheel(ctx, 1119, 548, 14, '#8f4739');
    }

    _drawCentralPedestal(ctx) {
      const cx = 640;
      const floorY = 612;

      // Stepped heavy base plinth
      ctx.fillStyle = '#1b232e';
      ctx.fillRect(cx - 178, floorY - 34, 356, 34);
      ctx.fillStyle = '#2c3747';
      ctx.fillRect(cx - 166, floorY - 58, 332, 26);

      // Top chamfered bronze/steel mounting ring directly under main vacuum tube
      const ringGrad = ctx.createLinearGradient(cx - 104, 0, cx + 104, 0);
      ringGrad.addColorStop(0, '#3a291b');
      ringGrad.addColorStop(0.25, '#8a6239');
      ringGrad.addColorStop(0.5, '#ba8b54');
      ringGrad.addColorStop(0.75, '#7c5530');
      ringGrad.addColorStop(1, '#2d1f14');
      ctx.fillStyle = ringGrad;
      ctx.fillRect(cx - 104, 524, 208, 24);
      ctx.fillStyle = '#1b232e';
      ctx.fillRect(cx - 114, 544, 228, 14);

      // Steel collar bolts on pedestal flange
      for (let bx = cx - 94; bx <= cx + 94; bx += 23.5) {
        this._drawRivet(ctx, bx, 536, 2.5);
      }

      // Upper crown flange hanging from ceiling manifold pipe (top of hero tube)
      ctx.fillStyle = ringGrad;
      ctx.fillRect(cx - 102, 204, 204, 24);
      ctx.fillStyle = '#1b232e';
      ctx.fillRect(cx - 114, 190, 228, 18);
      for (let bx = cx - 94; bx <= cx + 94; bx += 23.5) {
        this._drawRivet(ctx, bx, 216, 2.5);
      }

      // Upper vertical feed pipe from ceiling gantry into hero chamber crown
      this._drawPipe(ctx, cx, 104, cx, 190, 22, 'steel');
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 20, 144, 40, 10);

      // Pedestal center vent louvers & gauges
      ctx.fillStyle = '#0e141c';
      ctx.fillRect(cx - 64, floorY - 46, 128, 28);
      for (let vx = cx - 56; vx < cx + 56; vx += 14) {
        ctx.fillStyle = '#253142';
        ctx.fillRect(vx, floorY - 42, 8, 20);
      }

      this._drawGaugeHousing(ctx, 506, 569, 16);
      this._drawGaugeHousing(ctx, 774, 569, 16);

      // Brass control valve on right flange of pedestal
      this._drawValveWheel(ctx, 818, 578, 13, '#a46b32');
      // Edge bevel highlight
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect(cx - 166, floorY - 58, 332, 2);
      ctx.fillRect(cx - 178, floorY - 34, 356, 2);
    }

    _drawGaugeHousing(ctx, cx, cy, r) {
      // Brass bezel ring
      ctx.fillStyle = '#6c5132';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c2985d';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2.5, -Math.PI * 0.8, -Math.PI * 0.1);
      ctx.stroke();

      // Cream/slate vintage dial face
      const face = ctx.createRadialGradient(cx, cy - r * 0.2, 1, cx, cy, r);
      face.addColorStop(0, '#dde4e8');
      face.addColorStop(1, '#98a6b3');
      ctx.fillStyle = face;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Danger arc tick zone
      ctx.strokeStyle = 'rgba(190, 48, 42, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 3.5, -Math.PI * 0.36, Math.PI * 0.12);
      ctx.stroke();

      // Dial tick marks
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.2;
      for (let i = 0; i <= 6; i++) {
        const a = -Math.PI * 1.15 + (i / 6) * Math.PI * 1.3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
        ctx.lineTo(cx + Math.cos(a) * (r - 1.5), cy + Math.sin(a) * (r - 1.5));
        ctx.stroke();
      }
    }

    _drawGlassChambers(ctx) {
      // 1. Left tall cyan ionization chamber (sitting on left platform stand)
      this._drawGlassChamberTube(ctx, 172, 210, 64, 184, 'cyan');

      // 2. Main centerpiece vacuum tube chamber (hero warm tungsten triode)
      this._drawHeroVacuumChamber(ctx, 558, 228, 164, 296);

      // 3. Right upper auxiliary teal vacuum cylinder
      this._drawGlassChamberTube(ctx, 1164, 168, 48, 82, 'teal');

      // 4. Mini bench/rack glass tube envelopes
      for (let i = 0; i < this.miniTubes.length; i++) {
        const t = this.miniTubes[i];
        this._drawMiniTubeShell(ctx, t.x, t.y, t.w, t.h);
      }
    }

    _drawHeroVacuumChamber(ctx, x, y, w, h) {
      const cx = x + w * 0.5;

      // Dark evacuated interior glass chamber cavity
      const inner = ctx.createLinearGradient(x, 0, x + w, 0);
      inner.addColorStop(0, '#070b11');
      inner.addColorStop(0.2, '#101822');
      inner.addColorStop(0.5, '#191a1c');
      inner.addColorStop(0.8, '#101822');
      inner.addColorStop(1, '#070b11');
      ctx.fillStyle = inner;
      ctx.fillRect(x, y, w, h);

      // Subtle darkened metallic getter deposit inside upper glass crown
      const getter = ctx.createLinearGradient(0, y, 0, y + 48);
      getter.addColorStop(0, 'rgba(130, 145, 165, 0.34)');
      getter.addColorStop(1, 'rgba(130, 145, 165, 0)');
      ctx.fillStyle = getter;
      ctx.fillRect(x, y, w, 48);

      // Ceramic stem base insulator inside bottom of tube
      ctx.fillStyle = '#3e4756';
      ctx.fillRect(cx - 30, y + h - 42, 60, 42);
      ctx.fillStyle = '#536073';
      ctx.fillRect(cx - 36, y + h - 48, 72, 10);

      // Internal curved steel anode plates (left & right wings)
      ctx.fillStyle = '#252e3a';
      ctx.fillRect(x + 28, y + 52, 14, h - 108);
      ctx.fillRect(x + w - 42, y + 52, 14, h - 108);
      ctx.fillStyle = '#404f63';
      ctx.fillRect(x + 40, y + 52, 2, h - 108);
      ctx.fillRect(x + w - 42, y + 52, 2, h - 108);

      // Horizontal mica spacer discs clamping electrodes
      ctx.fillStyle = '#38414e';
      ctx.fillRect(x + 24, y + 52, w - 48, 6);
      ctx.fillRect(x + 24, y + h - 62, w - 48, 6);

      // Control grid horizontal fine wire mesh
      ctx.strokeStyle = 'rgba(180, 195, 215, 0.35)';
      ctx.lineWidth = 1;
      for (let gy = y + 72; gy < y + h - 68; gy += 14) {
        ctx.beginPath();
        ctx.moveTo(cx - 36, gy);
        ctx.lineTo(cx + 36, gy);
        ctx.stroke();
      }

      // Twin vertical electrode support rods
      ctx.fillStyle = '#62738a';
      ctx.fillRect(cx - 36, y + 58, 3, h - 118);
      ctx.fillRect(cx + 33, y + 58, 3, h - 118);

      // Static unlit coiled tungsten filament silhouette (animated glow layered on top)
      ctx.strokeStyle = '#6b4928';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, y + 66);
      for (let i = 0; i < 12; i++) {
        const fy = y + 74 + i * 13;
        const fx = cx + (i % 2 === 0 ? -12 : 12);
        ctx.lineTo(fx, fy);
      }
      ctx.lineTo(cx, y + h - 54);
      ctx.stroke();

      // Thick borosilicate glass wall refraction edges & specular streaks
      const glassWall = ctx.createLinearGradient(x, 0, x + w, 0);
      glassWall.addColorStop(0, 'rgba(140, 210, 255, 0.34)');
      glassWall.addColorStop(0.05, 'rgba(180, 230, 255, 0.08)');
      glassWall.addColorStop(0.14, 'rgba(255, 255, 255, 0.22)');
      glassWall.addColorStop(0.19, 'rgba(255, 255, 255, 0)');
      glassWall.addColorStop(0.84, 'rgba(255, 255, 255, 0)');
      glassWall.addColorStop(0.9, 'rgba(190, 230, 255, 0.16)');
      glassWall.addColorStop(0.96, 'rgba(140, 210, 255, 0.08)');
      glassWall.addColorStop(1, 'rgba(140, 210, 255, 0.34)');
      ctx.fillStyle = glassWall;
      ctx.fillRect(x, y, w, h);

      // Glass outer crisp border
      ctx.strokeStyle = 'rgba(176, 224, 255, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y, w - 2, h);

      // Diagonal faint specular sheen band
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.beginPath();
      ctx.moveTo(x + 26, y);
      ctx.lineTo(x + 54, y);
      ctx.lineTo(x + 20, y + h);
      ctx.lineTo(x + 2, y + h);
      ctx.closePath();
      ctx.fill();
    }

    _drawGlassChamberTube(ctx, x, y, w, h, tone) {
      const cx = x + w * 0.5;
      // Top & bottom metallic caps
      const capGrad = ctx.createLinearGradient(x, 0, x + w, 0);
      capGrad.addColorStop(0, '#1e2733');
      capGrad.addColorStop(0.35, '#4c5c73');
      capGrad.addColorStop(0.6, '#64768f');
      capGrad.addColorStop(1, '#18202a');
      ctx.fillStyle = capGrad;
      ctx.fillRect(x - 6, y - 14, w + 12, 16);
      ctx.fillRect(x - 6, y + h - 2, w + 12, 14);

      // Interior evacuated tube space
      ctx.fillStyle = tone === 'cyan' ? '#07141d' : '#081718';
      ctx.fillRect(x, y, w, h);

      // Internal cathode discs / rings
      ctx.fillStyle = '#334656';
      for (let ry = y + 26; ry < y + h - 18; ry += 32) {
        ctx.fillRect(x + 10, ry, w - 20, 4);
      }
      // Central rod
      ctx.fillStyle = '#4e677a';
      ctx.fillRect(cx - 2.5, y + 12, 5, h - 24);

      // Glass wall specular streaks
      const glass = ctx.createLinearGradient(x, 0, x + w, 0);
      glass.addColorStop(0, 'rgba(125, 225, 255, 0.32)');
      glass.addColorStop(0.18, 'rgba(255, 255, 255, 0.22)');
      glass.addColorStop(0.28, 'rgba(255, 255, 255, 0)');
      glass.addColorStop(0.84, 'rgba(255, 255, 255, 0)');
      glass.addColorStop(0.92, 'rgba(125, 225, 255, 0.2)');
      glass.addColorStop(1, 'rgba(125, 225, 255, 0.32)');
      ctx.fillStyle = glass;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = 'rgba(155, 232, 255, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y, w - 1, h);
    }

    _drawMiniTubeShell(ctx, x, y, w, h) {
      // Rounded dome glass envelope
      ctx.fillStyle = 'rgba(10, 14, 20, 0.85)';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, y);
      ctx.lineTo(x - w * 0.5, y - h + w * 0.5);
      ctx.arc(x, y - h + w * 0.5, w * 0.5, Math.PI, 0);
      ctx.lineTo(x + w * 0.5, y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(190, 225, 255, 0.38)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tiny vertical specular highlight
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x - w * 0.28, y - h + 6, 2, h - 10);
    }

    _drawFloorDeck(ctx) {
      const w = this.width;
      const floorY = 612;

      // Floor top steel plate highlight lip
      ctx.fillStyle = '#47566b';
      ctx.fillRect(0, floorY, w, 6);
      ctx.fillStyle = '#71849e';
      ctx.fillRect(0, floorY, w, 2);

      // Subtle warm glow reflection pool directly beneath hero chamber
      const refWarm = ctx.createRadialGradient(640, floorY + 2, 18, 640, floorY + 2, 210);
      refWarm.addColorStop(0, 'rgba(255, 165, 60, 0.24)');
      refWarm.addColorStop(1, 'rgba(255, 165, 60, 0)');
      ctx.fillStyle = refWarm;
      ctx.fillRect(420, floorY, 440, 26);

      // Main floor substructure girder wall
      const subGrad = ctx.createLinearGradient(0, floorY + 6, 0, this.height);
      subGrad.addColorStop(0, '#1e2633');
      subGrad.addColorStop(0.35, '#121821');
      subGrad.addColorStop(1, '#080b10');
      ctx.fillStyle = subGrad;
      ctx.fillRect(0, floorY + 6, w, this.height - floorY - 6);

      // Cross-braced truss cutouts along lower edge
      ctx.strokeStyle = '#253042';
      ctx.lineWidth = 4;
      for (let x = 0; x < w; x += 80) {
        ctx.beginPath();
        ctx.moveTo(x, floorY + 18);
        ctx.lineTo(x + 40, floorY + 68);
        ctx.lineTo(x + 80, floorY + 18);
        ctx.stroke();
        this._drawRivet(ctx, x + 8, floorY + 14, 2);
        this._drawRivet(ctx, x + 40, floorY + 14, 2);
      }

      // Worn hazard band across floor fascia
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, floorY + 6, w, 7);
      ctx.clip();
      ctx.fillStyle = '#181e26';
      ctx.fillRect(0, floorY + 6, w, 7);
      ctx.fillStyle = 'rgba(191, 139, 44, 0.36)';
      for (let sx = -16; sx < w + 16; sx += 28) {
        ctx.beginPath();
        ctx.moveTo(sx, floorY + 13);
        ctx.lineTo(sx + 10, floorY + 13);
        ctx.lineTo(sx + 17, floorY + 6);
        ctx.lineTo(sx + 7, floorY + 6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawVignette(ctx) {
      const w = this.width;
      const h = this.height;
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, h * 0.25, w * 0.5, h * 0.5, w * 0.68);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(4, 7, 12, 0.5)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    _drawRivet(ctx, x, y, r) {
      ctx.fillStyle = '#0d1118';
      ctx.beginPath();
      ctx.arc(x + 0.6, y + 0.7, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // =========================================================================
    // Live Dynamic Layer (animated smoothly each frame)
    // =========================================================================

    drawDynamicElements(ctx, time) {
      this._drawHeroFilamentGlow(ctx, time);
      this._drawPlasmaChamberGlow(ctx, 172, 210, 64, 184, time, 'rgba(56, 210, 255,', 0.0);
      this._drawPlasmaChamberGlow(ctx, 1164, 168, 48, 82, time, 'rgba(94, 234, 212,', 1.7);
      this._drawMiniTubeGlows(ctx, time);
      this._drawRisingIons(ctx, time);
      this._drawOscilloscopeWave(ctx, time);
      this._drawGaugeNeedles(ctx, time);
      this._drawLEDs(ctx, time);
      this._drawCablePulses(ctx, time);
      this._drawAmbientMotes(ctx, time);
    }

    _drawHeroFilamentGlow(ctx, time) {
      const cx = 640;
      const top = 228;
      const h = 296;
      const cy = top + h * 0.5;

      // Subtle layered organic tungsten filament flicker
      const pulse =
        0.9 +
        0.07 * Math.sin(time * 2.4) +
        0.03 * Math.sin(time * 13.7);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Wide ambient warm laboratory glow radiating from centerpiece chamber
      const outer = ctx.createRadialGradient(cx, cy, 18, cx, cy, 290);
      outer.addColorStop(0, `rgba(255, 160, 56, ${(0.24 * pulse).toFixed(3)})`);
      outer.addColorStop(0.42, `rgba(255, 112, 28, ${(0.1 * pulse).toFixed(3)})`);
      outer.addColorStop(1, 'rgba(255, 90, 10, 0)');
      ctx.fillStyle = outer;
      ctx.fillRect(cx - 290, cy - 290, 580, 580);

      // Inner glass cylinder core illumination
      const core = ctx.createRadialGradient(cx, cy, 8, cx, cy, 118);
      core.addColorStop(0, `rgba(255, 224, 145, ${(0.42 * pulse).toFixed(3)})`);
      core.addColorStop(0.55, `rgba(255, 130, 32, ${(0.18 * pulse).toFixed(3)})`);
      core.addColorStop(1, 'rgba(255, 110, 20, 0)');
      ctx.fillStyle = core;
      ctx.fillRect(560, top + 6, 160, h - 12);

      // Glowing tungsten filament coil
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const drawCoil = () => {
        ctx.beginPath();
        ctx.moveTo(cx, top + 66);
        for (let i = 0; i < 12; i++) {
          const fy = top + 74 + i * 13;
          const fx = cx + (i % 2 === 0 ? -12 : 12);
          ctx.lineTo(fx, fy);
        }
        ctx.lineTo(cx, top + h - 54);
        ctx.stroke();
      };

      ctx.strokeStyle = `rgba(255, 120, 25, ${(0.55 * pulse).toFixed(3)})`;
      ctx.lineWidth = 10;
      drawCoil();

      ctx.strokeStyle = `rgba(255, 205, 95, ${(0.88 * pulse).toFixed(3)})`;
      ctx.lineWidth = 4;
      drawCoil();

      ctx.strokeStyle = `rgba(255, 248, 220, ${(0.95 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      drawCoil();

      ctx.restore();
    }

    _drawPlasmaChamberGlow(ctx, x, y, w, h, time, rgbaPrefix, phaseOffset) {
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const pulse =
        0.84 +
        0.11 * Math.sin(time * 2.1 + phaseOffset) +
        0.05 * Math.sin(time * 11.3 + phaseOffset);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Soft ambient aura around tube
      const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(w, h) * 0.9);
      aura.addColorStop(0, `${rgbaPrefix}${(0.22 * pulse).toFixed(3)})`);
      aura.addColorStop(1, `${rgbaPrefix}0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(w, h) * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Inner plasma column shimmering slightly horizontally
      const sway = Math.sin(time * 3.8 + phaseOffset) * 2.2;
      ctx.strokeStyle = `${rgbaPrefix}${(0.42 * pulse).toFixed(3)})`;
      ctx.lineWidth = w * 0.3;
      ctx.beginPath();
      ctx.moveTo(cx, y + 10);
      ctx.quadraticCurveTo(cx + sway, cy, cx, y + h - 10);
      ctx.stroke();

      ctx.strokeStyle = `rgba(215, 250, 255, ${(0.55 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, y + 10);
      ctx.quadraticCurveTo(cx + sway * 1.4, cy, cx, y + h - 10);
      ctx.stroke();

      ctx.restore();
    }

    _drawMiniTubeGlows(ctx, time) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.miniTubes.length; i++) {
        const t = this.miniTubes[i];
        const p = 0.72 + 0.28 * Math.sin(time * 2.6 + t.phase);
        const g = ctx.createRadialGradient(t.x, t.y - 12, 1, t.x, t.y - 12, 22);
        g.addColorStop(0, `rgba(255, 180, 75, ${(0.58 * p).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 120, 25, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(t.x, t.y - 12, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255, 228, 165, ${(0.9 * p).toFixed(3)})`;
        ctx.fillRect(t.x - 1.5, t.y - 18, 3, 12);
      }
      ctx.restore();
    }

    _drawRisingIons(ctx, time) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.ions.length; i++) {
        const ion = this.ions[i];
        const prog = (ion.yNorm + time * ion.speed) % 1;
        const y = ion.bottom - prog * (ion.bottom - ion.top);
        const x = ion.cx + ion.xOffset + Math.sin(time * 2.2 + ion.phase) * 4;
        const fade = Math.sin(prog * Math.PI);

        ctx.globalAlpha = fade * 0.65;
        ctx.fillStyle = ion.color;
        ctx.beginPath();
        ctx.arc(x, y, ion.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawOscilloscopeWave(ctx, time) {
      const sx = 88;
      const sy = 469;
      const sw = 98;
      const sh = 50;
      const midY = sy + sh * 0.5;

      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy, sw, sh);
      ctx.clip();

      // Primary phosphor green sine wave
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.92)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= sw; i += 2) {
        const norm = i / sw;
        const wy =
          midY -
          4 +
          Math.sin(norm * Math.PI * 4.5 + time * 5.2) * 11 * (0.78 + 0.22 * Math.sin(time * 1.4));
        if (i === 0) ctx.moveTo(sx + i, wy);
        else ctx.lineTo(sx + i, wy);
      }
      ctx.stroke();

      // Secondary dimmer cyan harmonic trace
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i <= sw; i += 2) {
        const norm = i / sw;
        const wy =
          midY +
          8 +
          Math.sin(norm * Math.PI * 6.5 - time * 3.4) * 5.5;
        if (i === 0) ctx.moveTo(sx + i, wy);
        else ctx.lineTo(sx + i, wy);
      }
      ctx.stroke();

      ctx.restore();
    }

    _drawGaugeNeedles(ctx, time) {
      for (let i = 0; i < this.gauges.length; i++) {
        const g = this.gauges[i];
        const angle =
          g.base +
          Math.sin(time * g.speed + g.phase) * g.amp +
          Math.sin(time * 9.5 + g.phase) * 0.025;

        ctx.strokeStyle = '#c8322b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(g.x, g.y);
        ctx.lineTo(g.x + Math.cos(angle) * (g.r - 3), g.y + Math.sin(angle) * (g.r - 3));
        ctx.stroke();

        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(g.x, g.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawLEDs(ctx, time) {
      ctx.save();
      for (let i = 0; i < this.leds.length; i++) {
        const led = this.leds[i];
        const on = Math.sin(time * led.rate * Math.PI + led.phase) > -0.15;
        if (!on) {
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = led.color;
          ctx.beginPath();
          ctx.arc(led.x, led.y, led.r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = led.color;
        ctx.beginPath();
        ctx.arc(led.x, led.y, led.r * 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(led.x, led.y, led.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawCablePulses(ctx, time) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.pulseCables.length; i++) {
        const c = this.pulseCables[i];
        const t = (time * c.speed + c.offset) % 1;
        const u = 1 - t;
        const x = u * u * c.p0[0] + 2 * u * t * c.p1[0] + t * t * c.p2[0];
        const y = u * u * c.p0[1] + 2 * u * t * c.p1[1] + t * t * c.p2[1];
        const fade = Math.sin(t * Math.PI);

        const glow = ctx.createRadialGradient(x, y, 0.5, x, y, 14);
        glow.addColorStop(0, c.color);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = fade * 0.72;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, 14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawAmbientMotes(ctx, time) {
      ctx.save();
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        const span = 500;
        const rawY = m.y + time * m.speedY;
        const y = 110 + ((((rawY - 110) % span) + span) % span);
        const x = m.x + Math.sin(time * m.driftSpeed + m.phase) * m.driftAmp;
        const twinkle = 0.55 + 0.45 * Math.sin(time * 1.9 + m.phase);

        ctx.globalAlpha = m.alpha * twinkle;
        ctx.fillStyle = m.warm ? '#ffd59a' : '#bceeff';
        ctx.beginPath();
        ctx.arc(x, y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  App.LabBackground = LabBackground;
})(window);

