(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * 2D Vacuum Tube Laboratory background renderer — Tungsten-Glow Industrial edition.
   * Pre-renders dark industrial architecture (walls, metal platforms, glass chambers,
   * neon trim strips, cables, and equipment) onto an offscreen HiDPI canvas, then composites
   * live incandescent orange filaments, neon plasma glows, CRT bloom, gauges, and energy trails.
   */
  class LabBackground {
    constructor(config) {
      this.config = config;
      this.width = config.canvas.width;
      this.height = config.canvas.height;
      this.dpr = 1;

      this.cacheCanvas = null;
      this.cacheCtx = null;

      // Deterministic dust motes catching warm tungsten & cool neon light
      this.motes = this._createMotes(44);

      // Animated analog pressure gauge definitions
      this.gauges = [
        { x: 506, y: 569, r: 16, base: -Math.PI * 0.68, speed: 1.9, amp: 0.14, phase: 0.2 },
        { x: 774, y: 569, r: 16, base: -Math.PI * 0.34, speed: 2.3, amp: 0.11, phase: 1.4 },
        { x: 1094, y: 492, r: 18, base: -Math.PI * 0.56, speed: 1.5, amp: 0.18, phase: 2.8 },
        { x: 1144, y: 492, r: 18, base: -Math.PI * 0.38, speed: 2.7, amp: 0.12, phase: 0.9 },
        { x: 1002, y: 312, r: 14, base: -Math.PI * 0.62, speed: 1.4, amp: 0.1, phase: 3.1 },
        { x: 1042, y: 312, r: 14, base: -Math.PI * 0.44, speed: 2.1, amp: 0.14, phase: 4.0 },
      ];

      // Blinking status LEDs across racks and consoles
      this.leds = [
        { x: 120, y: 584, r: 2.6, color: '#3dff9e', rate: 1.8, phase: 0.1 },
        { x: 132, y: 584, r: 2.6, color: '#ff9c2a', rate: 0.9, phase: 1.2 },
        { x: 144, y: 584, r: 2.6, color: '#22e5ff', rate: 2.5, phase: 2.4 },
        { x: 288, y: 552, r: 2.8, color: '#3dff9e', rate: 1.3, phase: 0.7 },
        { x: 300, y: 552, r: 2.8, color: '#ff5d3d', rate: 3.1, phase: 1.9 },
        { x: 312, y: 552, r: 2.8, color: '#ff9c2a', rate: 0.7, phase: 3.5 },
        { x: 560, y: 586, r: 2.5, color: '#ff8c1a', rate: 1.2, phase: 0.5 },
        { x: 720, y: 586, r: 2.5, color: '#ff8c1a', rate: 1.2, phase: 2.1 },
        { x: 966, y: 365, r: 2.4, color: '#3dff9e', rate: 2.2, phase: 0.4 },
        { x: 980, y: 365, r: 2.4, color: '#22e5ff', rate: 1.1, phase: 1.7 },
        { x: 994, y: 365, r: 2.4, color: '#ff8c1a', rate: 2.8, phase: 2.9 },
        { x: 1094, y: 360, r: 2.5, color: '#3dff9e', rate: 1.6, phase: 0.8 },
        { x: 1110, y: 360, r: 2.5, color: '#ff5d3d', rate: 0.8, phase: 2.2 },
        { x: 1126, y: 360, r: 2.5, color: '#22e5ff', rate: 3.4, phase: 3.6 },
        { x: 1142, y: 360, r: 2.5, color: '#3dff9e', rate: 1.9, phase: 1.1 },
        { x: 86, y: 400, r: 2.6, color: '#ff8c1a', rate: 1.4, phase: 0.3 },
        { x: 102, y: 400, r: 2.6, color: '#22e5ff', rate: 0.6, phase: 1.5 },
      ];

      // Overhead catenary cables carrying luminous comet-trail energy pulses
      this.pulseCables = [
        { p0: [240, 108], p1: [425, 250], p2: [575, 198], color: '#ff7b14', core: '#ffe8b5', speed: 0.25, offset: 0.1 },
        { p0: [1040, 108], p1: [855, 255], p2: [705, 198], color: '#22e5ff', core: '#d8fbff', speed: 0.2, offset: 0.55 },
        { p0: [220, 412], p1: [370, 500], p2: [518, 540], color: '#ff6a00', core: '#ffd596', speed: 0.3, offset: 0.32 },
        { p0: [1040, 386], p1: [915, 495], p2: [762, 540], color: '#2dd4bf', core: '#ccfbf1', speed: 0.23, offset: 0.78 },
      ];

      // Rising ionization & incandescent spark motes inside chambers
      this.ions = this._createIons();

      // Secondary bench / rack mini glass vacuum tubes with glowing U-filaments
      this.miniTubes = [
        { x: 1168, y: 324, w: 14, h: 30, phase: 0.0 },
        { x: 1190, y: 324, w: 14, h: 30, phase: 1.3 },
        { x: 1212, y: 324, w: 14, h: 30, phase: 2.6 },
        { x: 264, y: 500, w: 14, h: 30, phase: 0.7 },
        { x: 288, y: 500, w: 14, h: 30, phase: 2.1 },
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
          r: 0.9 + rand() * 2.0,
          speedY: -5 - rand() * 10,
          driftAmp: 4 + rand() * 11,
          driftSpeed: 0.4 + rand() * 0.7,
          phase: rand() * Math.PI * 2,
          alpha: 0.16 + rand() * 0.36,
          warm: rand() > 0.38,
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
      // Left tall cyan ionization chamber
      for (let i = 0; i < 16; i++) {
        list.push({
          cx: 204,
          top: 218,
          bottom: 388,
          xOffset: (rand() * 2 - 1) * 18,
          yNorm: rand(),
          speed: 0.15 + rand() * 0.24,
          size: 1.2 + rand() * 1.9,
          color: '#5cf0ff',
          phase: rand() * Math.PI * 2,
        });
      }
      // Right upper teal chamber
      for (let i = 0; i < 12; i++) {
        list.push({
          cx: 1188,
          top: 174,
          bottom: 244,
          xOffset: (rand() * 2 - 1) * 15,
          yNorm: rand(),
          speed: 0.18 + rand() * 0.25,
          size: 1.1 + rand() * 1.6,
          color: '#4ef2d8',
          phase: rand() * Math.PI * 2,
        });
      }
      // Center warm tungsten chamber rising ember sparks
      for (let i = 0; i < 24; i++) {
        list.push({
          cx: 640,
          top: 238,
          bottom: 512,
          xOffset: (rand() * 2 - 1) * 52,
          yNorm: rand(),
          speed: 0.13 + rand() * 0.22,
          size: 1.1 + rand() * 2.1,
          color: rand() > 0.35 ? '#ffb347' : '#ffe8a8',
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

    render(ctx, time, dpr) {
      if (this.ensureCache(dpr)) {
        ctx.drawImage(this.cacheCanvas, 0, 0, this.width, this.height);
      } else {
        this.drawStaticScene(ctx);
      }

      this.drawDynamicElements(ctx, time);
    }

    // =========================================================================
    // Static Dark Industrial Layers (cached once per DPR)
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

      // Deep dark soot-obsidian industrial gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#05070b');
      bg.addColorStop(0.28, '#0b0f16');
      bg.addColorStop(0.75, '#0e131b');
      bg.addColorStop(1, '#07090e');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Large recessed dark steel wall panels
      const panelW = 160;
      const panelH = 148;
      for (let row = 0; row < 5; row++) {
        const y = 76 + row * panelH;
        for (let col = 0; col < 8; col++) {
          const x = col * panelW;
          ctx.fillStyle = (row + col) % 2 === 0 ? '#10151e' : '#0d1219';
          ctx.fillRect(x + 2, y + 2, panelW - 4, panelH - 4);

          ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 3, y + 3, panelW - 6, panelH - 6);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.04)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 4, y + panelH - 4);
          ctx.lineTo(x + panelW - 4, y + panelH - 4);
          ctx.moveTo(x + panelW - 4, y + 4);
          ctx.lineTo(x + panelW - 4, y + panelH - 4);
          ctx.stroke();

          this._drawRivet(ctx, x + 12, y + 12, 2);
          this._drawRivet(ctx, x + panelW - 12, y + 12, 2);
          this._drawRivet(ctx, x + 12, y + panelH - 12, 2);
          this._drawRivet(ctx, x + panelW - 12, y + panelH - 12, 2);
        }
      }

      // Heavy vertical structural I-beam pilasters
      const beamXs = [148, 430, 826, 1108];
      for (let i = 0; i < beamXs.length; i++) {
        const bx = beamXs[i];
        const bGrad = ctx.createLinearGradient(bx, 0, bx + 26, 0);
        bGrad.addColorStop(0, '#070a0f');
        bGrad.addColorStop(0.2, '#1a212c');
        bGrad.addColorStop(0.55, '#11161f');
        bGrad.addColorStop(0.85, '#1f2734');
        bGrad.addColorStop(1, '#06080c');
        ctx.fillStyle = bGrad;
        ctx.fillRect(bx, 72, 26, 540);

        for (let ry = 138; ry < 600; ry += 74) {
          ctx.fillStyle = '#070a0f';
          ctx.fillRect(bx - 2, ry, 30, 5);
          ctx.fillStyle = 'rgba(255, 160, 72, 0.09)';
          ctx.fillRect(bx - 2, ry, 30, 1);
        }
      }

      // Dark ceiling shadow recess
      ctx.fillStyle = '#040609';
      ctx.fillRect(0, 0, w, 74);

      // Horizontal steel wall wainscoting dado band
      ctx.fillStyle = '#111721';
      ctx.fillRect(0, 514, w, 98);
      ctx.fillStyle = '#1d2635';
      ctx.fillRect(0, 514, w, 4);
      ctx.fillStyle = '#05070b';
      ctx.fillRect(0, 518, w, 2);

      // Recessed louver vent slats in mid wall
      this._drawWallVent(ctx, 456, 424, 52, 72);
      this._drawWallVent(ctx, 772, 424, 52, 72);
    }

    _drawWallVent(ctx, x, y, w, h) {
      ctx.fillStyle = '#070a0f';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#253042';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);

      for (let sy = y + 8; sy < y + h - 4; sy += 8) {
        ctx.fillStyle = '#17202c';
        ctx.fillRect(x + 5, sy, w - 10, 4);
        ctx.fillStyle = '#040609';
        ctx.fillRect(x + 5, sy + 4, w - 10, 3);
      }
    }

    _drawBackgroundPipes(ctx) {
      this._drawPipe(ctx, 0, 152, this.width, 152, 11, 'copper');
      this._drawPipe(ctx, 0, 174, this.width, 174, 8, 'steel');
      this._drawPipe(ctx, 0, 488, this.width, 488, 12, 'steel');

      // Vertical copper risers flanking the central chamber
      this._drawPipe(ctx, 496, 152, 496, 540, 10, 'copper');
      this._drawPipe(ctx, 784, 152, 784, 540, 10, 'copper');
      this._drawPipe(ctx, 496, 198, 560, 198, 10, 'copper');
      this._drawPipe(ctx, 720, 198, 784, 198, 10, 'copper');

      const clampPositions = [
        [240, 152], [380, 152], [496, 152], [640, 152], [784, 152], [930, 152], [1160, 152],
        [496, 286], [496, 396], [784, 286], [784, 396],
      ];
      for (let i = 0; i < clampPositions.length; i++) {
        const [cx, cy] = clampPositions[i];
        ctx.fillStyle = '#252f3d';
        ctx.fillRect(cx - 5, cy - 8, 10, 16);
        ctx.fillStyle = 'rgba(255, 190, 115, 0.16)';
        ctx.fillRect(cx - 5, cy - 8, 10, 2);
      }

      this._drawValveWheel(ctx, 784, 342, 16, '#a33c2a');
      this._drawValveWheel(ctx, 496, 342, 14, '#9a5f26');
    }

    _drawPipe(ctx, x1, y1, x2, y2, thickness, material) {
      const horizontal = Math.abs(y1 - y2) < 1;
      const half = thickness * 0.5;
      const colors =
        material === 'copper'
          ? ['#2c150a', '#7f4420', '#df8c42', '#5c2f14', '#1d0d06']
          : ['#0d1218', '#2a3544', '#4e6078', '#1f2835', '#070a0f'];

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

      if (!horizontal) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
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

      ctx.strokeStyle = 'rgba(255, 200, 120, 0.28)';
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
      ctx.fillStyle = '#283242';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawCeilingGantry(ctx) {
      const w = this.width;
      const top = 74;
      const bot = 104;

      ctx.strokeStyle = '#1e2736';
      ctx.lineWidth = 3;
      for (let x = 0; x < w; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + 24, bot);
        ctx.lineTo(x + 48, top);
        ctx.stroke();
      }

      ctx.fillStyle = '#161c26';
      ctx.fillRect(0, top - 6, w, 10);
      ctx.fillStyle = '#212a38';
      ctx.fillRect(0, bot - 4, w, 10);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(0, bot - 4, w, 1.5);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(0, bot + 6, w, 4);

      // Neon & tungsten under-gantry accent bars
      ctx.fillStyle = 'rgba(34, 229, 255, 0.78)';
      ctx.fillRect(48, bot + 4, 260, 2);
      ctx.fillRect(972, bot + 4, 260, 2);
      ctx.fillStyle = 'rgba(255, 140, 26, 0.88)';
      ctx.fillRect(496, bot + 4, 288, 2);

      // Soft downward spill from neon gantry bars
      const sideGlowL = ctx.createLinearGradient(0, bot + 6, 0, bot + 32);
      sideGlowL.addColorStop(0, 'rgba(34, 229, 255, 0.18)');
      sideGlowL.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sideGlowL;
      ctx.fillRect(48, bot + 6, 260, 26);
      ctx.fillRect(972, bot + 6, 260, 26);

      const midGlow = ctx.createLinearGradient(0, bot + 6, 0, bot + 34);
      midGlow.addColorStop(0, 'rgba(255, 140, 26, 0.22)');
      midGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = midGlow;
      ctx.fillRect(496, bot + 6, 288, 28);

      const lamps = [
        { x: 245, len: 28, coneColor: 'rgba(34, 229, 255, 0.11)', bulb: '#a5f3fc' },
        { x: 640, len: 22, coneColor: 'rgba(255, 148, 36, 0.16)', bulb: '#ffe2aa' },
        { x: 1035, len: 28, coneColor: 'rgba(45, 212, 191, 0.11)', bulb: '#99f6e4' },
      ];
      for (let i = 0; i < lamps.length; i++) {
        const lamp = lamps[i];
        const lx = lamp.x;
        const ly = bot + 6 + lamp.len;

        const cone = ctx.createLinearGradient(lx, ly + 8, lx, ly + 310);
        cone.addColorStop(0, lamp.coneColor);
        cone.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(lx - 18, ly + 8);
        ctx.lineTo(lx + 18, ly + 8);
        ctx.lineTo(lx + 158, ly + 310);
        ctx.lineTo(lx - 158, ly + 310);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#141923';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(lx, bot + 6);
        ctx.lineTo(lx, ly);
        ctx.stroke();

        ctx.fillStyle = '#202836';
        ctx.beginPath();
        ctx.moveTo(lx - 8, ly);
        ctx.lineTo(lx + 8, ly);
        ctx.lineTo(lx + 24, ly + 12);
        ctx.lineTo(lx - 24, ly + 12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#3b485e';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = lamp.bulb;
        ctx.beginPath();
        ctx.ellipse(lx, ly + 12, 14, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawWallCables(ctx) {
      this._drawCable(ctx, 0, 210, 92, 276, 170, 202, 6, '#10141c', 'rgba(34,229,255,0.22)');
      this._drawCable(ctx, 240, 108, 425, 250, 575, 198, 5, '#121720', 'rgba(255,140,26,0.32)');
      this._drawCable(ctx, 1040, 108, 855, 255, 705, 198, 5, '#121720', 'rgba(34,229,255,0.32)');

      this._drawCable(ctx, 310, 108, 445, 212, 560, 206, 3.2, '#0c1017', 'rgba(255,175,90,0.18)');
      this._drawCable(ctx, 970, 108, 835, 216, 720, 206, 3.2, '#0c1017', 'rgba(34,229,255,0.18)');
      this._drawCable(ctx, 380, 108, 392, 310, 318, 440, 3.5, '#10151d', 'rgba(148,163,184,0.14)');
      this._drawCable(ctx, 895, 108, 882, 290, 955, 412, 3.5, '#10151d', 'rgba(148,163,184,0.14)');

      this._drawCable(ctx, 220, 412, 370, 500, 518, 540, 6.5, '#10151d', 'rgba(255,140,26,0.3)');
      this._drawCable(ctx, 1040, 386, 915, 495, 762, 540, 6.5, '#10151d', 'rgba(45,212,191,0.3)');
    }

    _drawForegroundCables(ctx) {
      this._drawCable(ctx, 322, 594, 398, 626, 476, 592, 7.5, '#0e1219', 'rgba(255,160,72,0.22)');
      this._drawCable(ctx, 322, 578, 398, 608, 480, 574, 4.2, '#3d210e', 'rgba(255,140,26,0.42)');

      this._drawCable(ctx, 952, 592, 876, 624, 804, 590, 7.5, '#0e1219', 'rgba(45,212,191,0.22)');
      this._drawCable(ctx, 952, 574, 876, 604, 800, 572, 4.2, '#10313a', 'rgba(34,229,255,0.38)');
    }

    _drawCable(ctx, x0, y0, cx, cy, x1, y1, width, baseColor, rimColor) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.lineWidth = width + 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + 3);
      ctx.quadraticCurveTo(cx, cy + 3, x1, y1 + 3);
      ctx.stroke();

      ctx.strokeStyle = baseColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();

      ctx.strokeStyle = rimColor;
      ctx.lineWidth = Math.max(1, width * 0.28);
      ctx.beginPath();
      ctx.moveTo(x0, y0 - width * 0.18);
      ctx.quadraticCurveTo(cx, cy - width * 0.18, x1, y1 - width * 0.18);
      ctx.stroke();
      ctx.restore();
    }

    _drawPlatforms(ctx) {
      this._drawElevatedPlatform(ctx, 0, 422, 372, 22, true);
      this._drawElevatedPlatform(ctx, 908, 396, 372, 22, false);
    }

    _drawElevatedPlatform(ctx, x, y, w, h, alignLeft) {
      ctx.strokeStyle = '#1d2635';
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

      const underShadow = ctx.createLinearGradient(0, y + h, 0, y + h + 30);
      underShadow.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
      underShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = underShadow;
      ctx.fillRect(x, y + h, w, 30);

      const deckGrad = ctx.createLinearGradient(0, y, 0, y + h);
      deckGrad.addColorStop(0, '#364152');
      deckGrad.addColorStop(0.2, '#202836');
      deckGrad.addColorStop(0.85, '#131923');
      deckGrad.addColorStop(1, '#090d13');
      ctx.fillStyle = deckGrad;
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = '#5c6e85';
      ctx.fillRect(x, y, w, 3);

      // Worn tungsten-amber hazard strip along fascia
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y + 6, w, 8);
      ctx.clip();
      ctx.fillStyle = '#12161d';
      ctx.fillRect(x, y + 6, w, 8);
      ctx.fillStyle = 'rgba(225, 130, 28, 0.62)';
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

      for (let rx = x + 16; rx < x + w - 12; rx += 32) {
        this._drawRivet(ctx, rx, y + h - 4, 1.8);
      }

      // Neon under-lip strip casting soft industrial glow downward
      const neonColor = alignLeft ? '#22e5ff' : '#2dd4bf';
      const neonSpill = ctx.createLinearGradient(0, y + h, 0, y + h + 24);
      neonSpill.addColorStop(0, alignLeft ? 'rgba(34, 229, 255, 0.28)' : 'rgba(45, 212, 191, 0.28)');
      neonSpill.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neonSpill;
      ctx.fillRect(x + 8, y + h, w - 16, 24);

      ctx.fillStyle = neonColor;
      ctx.fillRect(x + 12, y + h - 1, w - 24, 2);

      // Warm tungsten bounce rim on the edge facing the hero chamber
      ctx.fillStyle = 'rgba(255, 140, 26, 0.72)';
      ctx.fillRect(alignLeft ? x + w - 2 : x, y, 2, h);

      const railTop = y - 34;
      const railStart = alignLeft ? x + 8 : x + 56;
      const railEnd = alignLeft ? x + w - 56 : x + w - 8;

      ctx.strokeStyle = '#313d4f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(railStart, railTop);
      ctx.lineTo(railEnd, railTop);
      ctx.moveTo(railStart, railTop + 15);
      ctx.lineTo(railEnd, railTop + 15);
      ctx.stroke();

      ctx.strokeStyle = alignLeft ? 'rgba(34, 229, 255, 0.26)' : 'rgba(45, 212, 191, 0.26)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(railStart, railTop - 1);
      ctx.lineTo(railEnd, railTop - 1);
      ctx.stroke();

      ctx.fillStyle = '#232d3c';
      for (let px = railStart; px <= railEnd; px += 60) {
        ctx.fillRect(px - 2, railTop - 2, 4, 36);
      }
      ctx.fillRect(railEnd - 2, railTop - 2, 4, 36);
    }

    _drawLadders(ctx) {
      this._drawLadder(ctx, 336, 422, 612);
      this._drawLadder(ctx, 916, 396, 612);
    }

    _drawLadder(ctx, x, topY, bottomY) {
      const w = 28;
      ctx.fillStyle = '#222b38';
      ctx.fillRect(x, topY - 12, 4, bottomY - topY + 12);
      ctx.fillRect(x + w - 4, topY - 12, 4, bottomY - topY + 12);
      ctx.fillStyle = '#475870';
      ctx.fillRect(x, topY - 12, 1.5, bottomY - topY + 12);
      ctx.fillRect(x + w - 4, topY - 12, 1.5, bottomY - topY + 12);

      for (let ry = topY + 10; ry < bottomY - 8; ry += 22) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + 2, ry, w - 4, 4);
        ctx.fillStyle = 'rgba(255, 190, 120, 0.2)';
        ctx.fillRect(x + 2, ry, w - 4, 1);
      }
    }

    _drawLeftUpperEquipment(ctx) {
      const base = 422;
      ctx.fillStyle = '#141a24';
      ctx.fillRect(36, base - 108, 108, 108);
      ctx.strokeStyle = '#2e3a4d';
      ctx.lineWidth = 2;
      ctx.strokeRect(36, base - 108, 108, 108);

      ctx.fillStyle = '#222b3a';
      ctx.fillRect(32, base - 114, 116, 8);

      for (const ix of [66, 114]) {
        for (let r = 0; r < 4; r++) {
          const iy = base - 120 - r * 11;
          ctx.fillStyle = r % 2 === 0 ? '#506072' : '#2d3744';
          ctx.fillRect(ix - 9, iy - 6, 18, 6);
          ctx.fillStyle = 'rgba(34,229,255,0.22)';
          ctx.fillRect(ix - 9, iy - 6, 18, 1.2);
        }
        ctx.fillStyle = '#b47432';
        ctx.fillRect(ix - 4, base - 168, 8, 8);
      }

      // Recessed transformer coil housing (warm ember glow layered dynamically)
      ctx.fillStyle = '#0c0806';
      ctx.fillRect(48, base - 92, 84, 52);
      for (let cy = base - 86; cy < base - 44; cy += 7) {
        ctx.fillStyle = '#7a3b14';
        ctx.fillRect(54, cy, 72, 3.5);
        ctx.fillStyle = '#eb8c34';
        ctx.fillRect(54, cy, 72, 1.2);
      }

      ctx.fillStyle = '#1d2532';
      ctx.fillRect(48, base - 32, 84, 22);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(64, base - 27);
      ctx.lineTo(72, base - 14);
      ctx.lineTo(56, base - 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.fillRect(63.2, base - 22, 1.6, 5);

      // Stand base supporting the left tall cyan glass chamber
      ctx.fillStyle = '#1a222e';
      ctx.fillRect(156, base - 24, 96, 24);
      ctx.fillStyle = '#324155';
      ctx.fillRect(152, base - 28, 104, 6);
      ctx.fillStyle = 'rgba(34, 229, 255, 0.5)';
      ctx.fillRect(156, base - 28, 96, 1.5);
      for (let bx = 162; bx <= 246; bx += 21) {
        this._drawRivet(ctx, bx, base - 12, 2.2);
      }

      ctx.fillStyle = '#161d28';
      ctx.fillRect(262, base - 64, 46, 64);
      ctx.strokeStyle = '#2d394b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(262, base - 64, 46, 64);
      ctx.fillStyle = '#090d14';
      ctx.fillRect(270, base - 54, 30, 18);
      ctx.fillStyle = '#8b4f22';
      ctx.fillRect(275, base - 28, 20, 8);
    }

    _drawRightUpperEquipment(ctx) {
      const base = 396;
      const rx = 960;
      const rw = 186;
      const rh = 132;

      ctx.fillStyle = '#141a24';
      ctx.fillRect(rx, base - rh, rw, rh);
      ctx.strokeStyle = '#2d394c';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, base - rh, rw, rh);

      ctx.strokeStyle = '#070a0f';
      ctx.lineWidth = 2;
      for (let dy = base - 44; dy > base - rh; dy -= 44) {
        ctx.beginPath();
        ctx.moveTo(rx, dy);
        ctx.lineTo(rx + rw, dy);
        ctx.stroke();
      }

      this._drawGaugeHousing(ctx, 1002, 312, 14);
      this._drawGaugeHousing(ctx, 1042, 312, 14);

      // Segmented neon meter display window (animated bars drawn dynamically)
      ctx.fillStyle = '#070b10';
      ctx.fillRect(1072, 290, 62, 24);
      ctx.strokeStyle = '#2b3d4f';
      ctx.lineWidth = 1;
      ctx.strokeRect(1072, 290, 62, 24);

      for (let kx = 980; kx <= 1052; kx += 24) {
        ctx.fillStyle = '#222b3a';
        ctx.beginPath();
        ctx.arc(kx, 336, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#53657d';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(kx, 336);
        ctx.lineTo(kx + 4, 331);
        ctx.stroke();
      }

      for (let vy = 372; vy <= 386; vy += 5) {
        ctx.fillStyle = '#06080c';
        ctx.fillRect(1080, vy, 54, 2.5);
      }

      // Elevated tube amplifier chassis beside rack
      ctx.fillStyle = '#1b2432';
      ctx.fillRect(1154, base - 72, 82, 72);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(1154, base - 72, 82, 72);
      for (let tx = 1168; tx <= 1212; tx += 22) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(tx - 8, base - 76, 16, 6);
      }

      // Rear mounting plate anchoring the upper teal chamber cleanly to the wall
      ctx.fillStyle = '#121822';
      ctx.fillRect(1152, 152, 72, 174);
      ctx.strokeStyle = '#2c394b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(1152, 152, 72, 174);

      ctx.fillStyle = '#222e3f';
      ctx.fillRect(1158, 250, 62, 10);
      ctx.fillStyle = '#334155';
      ctx.fillRect(1162, 158, 54, 10);
      ctx.fillStyle = 'rgba(45, 212, 191, 0.52)';
      ctx.fillRect(1162, 249, 54, 1.5);
    }

    _drawLeftLowerBench(ctx) {
      const floorY = 612;
      ctx.fillStyle = '#131923';
      ctx.fillRect(62, floorY - 76, 262, 76);
      ctx.strokeStyle = '#2c3749';
      ctx.lineWidth = 2;
      ctx.strokeRect(62, floorY - 76, 262, 76);

      ctx.fillStyle = '#253040';
      ctx.fillRect(54, floorY - 84, 276, 10);
      ctx.fillStyle = 'rgba(255, 160, 70, 0.35)';
      ctx.fillRect(54, floorY - 84, 276, 2);

      for (let i = 0; i < 3; i++) {
        const dy = floorY - 66 + i * 20;
        ctx.fillStyle = '#1b2330';
        ctx.fillRect(74, dy, 104, 15);
        ctx.fillStyle = '#475569';
        ctx.fillRect(114, dy + 6, 24, 3);
      }

      ctx.fillStyle = '#0b0f16';
      ctx.fillRect(192, floorY - 66, 122, 54);
      ctx.strokeStyle = '#253244';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(192, floorY - 66, 122, 54);
      for (let px = 206; px <= 300; px += 18) {
        for (let py = floorY - 52; py <= floorY - 26; py += 16) {
          ctx.fillStyle = '#2e3c50';
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#040609';
          ctx.beginPath();
          ctx.arc(px, py, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const ox = 78;
      const oy = 460;
      const ow = 158;
      const oh = 68;
      ctx.fillStyle = '#1b2432';
      ctx.fillRect(ox, oy, ow, oh);
      ctx.strokeStyle = '#38465a';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox, oy, ow, oh);

      ctx.fillStyle = '#040b0a';
      ctx.fillRect(ox + 10, oy + 9, 98, 50);
      ctx.strokeStyle = '#19352e';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 10, oy + 9, 98, 50);

      ctx.strokeStyle = 'rgba(61, 255, 158, 0.16)';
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

      for (const [kx, ky] of [
        [ox + 124, oy + 20],
        [ox + 144, oy + 20],
        [ox + 124, oy + 40],
        [ox + 144, oy + 40],
      ]) {
        ctx.fillStyle = '#0f141c';
        ctx.beginPath();
        ctx.arc(kx, ky, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#536680';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.fillStyle = '#202a38';
      ctx.fillRect(250, 500, 52, 28);
      ctx.strokeStyle = '#3b4a5e';
      ctx.lineWidth = 1;
      ctx.strokeRect(250, 500, 52, 28);

      ctx.fillStyle = '#19212e';
      ctx.fillRect(306, 496, 20, 32);
      ctx.fillStyle = '#0a0e14';
      ctx.fillRect(310, 502, 12, 10);
    }

    _drawRightLowerPump(ctx) {
      const floorY = 612;
      ctx.fillStyle = '#151b26';
      ctx.fillRect(952, floorY - 22, 268, 22);
      ctx.fillStyle = '#313f52';
      ctx.fillRect(948, floorY - 26, 276, 6);

      const px = 954;
      const py = floorY - 94;
      const pw = 104;
      const ph = 68;
      const mGrad = ctx.createLinearGradient(0, py, 0, py + ph);
      mGrad.addColorStop(0, '#2e3a4c');
      mGrad.addColorStop(0.5, '#1b2432');
      mGrad.addColorStop(1, '#0e131b');
      ctx.fillStyle = mGrad;
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = '#404e63';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px, py, pw, ph);

      for (let fy = py + 8; fy < py + ph - 6; fy += 8) {
        ctx.fillStyle = '#0b1017';
        ctx.fillRect(px + 10, fy, 62, 3.5);
        ctx.fillStyle = 'rgba(255,175,90,0.14)';
        ctx.fillRect(px + 10, fy + 3.5, 62, 1);
      }

      ctx.fillStyle = '#0e131b';
      ctx.beginPath();
      ctx.arc(px + pw - 14, py + ph * 0.5, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3f4f66';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#253142';
      ctx.beginPath();
      ctx.arc(px + pw - 14, py + ph * 0.5, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2b1908';
      ctx.beginPath();
      ctx.arc(px + 82, py + 52, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0892a';
      ctx.beginPath();
      ctx.arc(px + 82, py + 53, 4.2, 0, Math.PI);
      ctx.fill();

      ctx.fillStyle = '#192230';
      ctx.fillRect(1070, 470, 98, 116);
      ctx.strokeStyle = '#313f52';
      ctx.lineWidth = 2;
      ctx.strokeRect(1070, 470, 98, 116);

      this._drawPipe(ctx, 1119, 418, 1119, 470, 12, 'steel');
      this._drawPipe(ctx, 1196, 444, 1196, 586, 18, 'copper');
      ctx.fillStyle = '#313f52';
      ctx.fillRect(1182, 438, 28, 10);

      this._drawGaugeHousing(ctx, 1094, 492, 18);
      this._drawGaugeHousing(ctx, 1144, 492, 18);

      this._drawValveWheel(ctx, 1119, 548, 14, '#9a402e');
    }

    _drawCentralPedestal(ctx) {
      const cx = 640;
      const floorY = 612;

      ctx.fillStyle = '#131922';
      ctx.fillRect(cx - 178, floorY - 34, 356, 34);
      ctx.fillStyle = '#202937';
      ctx.fillRect(cx - 166, floorY - 58, 332, 26);

      const ringGrad = ctx.createLinearGradient(cx - 104, 0, cx + 104, 0);
      ringGrad.addColorStop(0, '#2a180c');
      ringGrad.addColorStop(0.25, '#8c5326');
      ringGrad.addColorStop(0.5, '#df9346');
      ringGrad.addColorStop(0.75, '#7a451e');
      ringGrad.addColorStop(1, '#201208');
      ctx.fillStyle = ringGrad;
      ctx.fillRect(cx - 104, 524, 208, 24);
      ctx.fillStyle = '#141a24';
      ctx.fillRect(cx - 114, 544, 228, 14);

      for (let bx = cx - 94; bx <= cx + 94; bx += 23.5) {
        this._drawRivet(ctx, bx, 536, 2.5);
      }

      ctx.fillStyle = ringGrad;
      ctx.fillRect(cx - 102, 204, 204, 24);
      ctx.fillStyle = '#141a24';
      ctx.fillRect(cx - 114, 190, 228, 18);
      for (let bx = cx - 94; bx <= cx + 94; bx += 23.5) {
        this._drawRivet(ctx, bx, 216, 2.5);
      }

      this._drawPipe(ctx, cx, 104, cx, 190, 22, 'steel');
      ctx.fillStyle = '#2a3546';
      ctx.fillRect(cx - 20, 144, 40, 10);

      ctx.fillStyle = '#090d14';
      ctx.fillRect(cx - 64, floorY - 46, 128, 28);
      for (let vx = cx - 56; vx < cx + 56; vx += 14) {
        ctx.fillStyle = '#1f2836';
        ctx.fillRect(vx, floorY - 42, 8, 20);
      }

      this._drawGaugeHousing(ctx, 506, 569, 16);
      this._drawGaugeHousing(ctx, 774, 569, 16);
      this._drawValveWheel(ctx, 818, 578, 13, '#b86d28');

      // Glowing tungsten accent strip along pedestal base
      ctx.fillStyle = 'rgba(255, 140, 26, 0.85)';
      ctx.fillRect(cx - 164, floorY - 3, 328, 2);

      ctx.fillStyle = 'rgba(255, 180, 95, 0.42)';
      ctx.fillRect(cx - 166, floorY - 58, 332, 2);
      ctx.fillStyle = 'rgba(255, 140, 26, 0.24)';
      ctx.fillRect(cx - 178, floorY - 34, 356, 2);
    }

    _drawGaugeHousing(ctx, cx, cy, r) {
      ctx.fillStyle = '#604324';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d49a52';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2.5, -Math.PI * 0.8, -Math.PI * 0.1);
      ctx.stroke();

      const face = ctx.createRadialGradient(cx, cy - r * 0.2, 1, cx, cy, r);
      face.addColorStop(0, '#e5d9c3');
      face.addColorStop(1, '#9c8e78');
      ctx.fillStyle = face;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(210, 58, 28, 0.88)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 3.5, -Math.PI * 0.36, Math.PI * 0.12);
      ctx.stroke();

      ctx.strokeStyle = '#1e2024';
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
      this._drawGlassChamberTube(ctx, 172, 210, 64, 184, 'cyan');
      this._drawHeroVacuumChamber(ctx, 558, 228, 164, 296);
      this._drawGlassChamberTube(ctx, 1164, 168, 48, 82, 'teal');

      for (let i = 0; i < this.miniTubes.length; i++) {
        const t = this.miniTubes[i];
        this._drawMiniTubeShell(ctx, t.x, t.y, t.w, t.h);
      }
    }

    _drawHeroVacuumChamber(ctx, x, y, w, h) {
      const cx = x + w * 0.5;

      const inner = ctx.createLinearGradient(x, 0, x + w, 0);
      inner.addColorStop(0, '#060609');
      inner.addColorStop(0.2, '#100e10');
      inner.addColorStop(0.5, '#19120e');
      inner.addColorStop(0.8, '#100e10');
      inner.addColorStop(1, '#060609');
      ctx.fillStyle = inner;
      ctx.fillRect(x, y, w, h);

      const getter = ctx.createLinearGradient(0, y, 0, y + 48);
      getter.addColorStop(0, 'rgba(145, 130, 120, 0.34)');
      getter.addColorStop(1, 'rgba(145, 130, 120, 0)');
      ctx.fillStyle = getter;
      ctx.fillRect(x, y, w, 48);

      ctx.fillStyle = '#363a42';
      ctx.fillRect(cx - 30, y + h - 42, 60, 42);
      ctx.fillStyle = '#4e525c';
      ctx.fillRect(cx - 36, y + h - 48, 72, 10);

      // Anode plates catching warm orange inner reflection
      ctx.fillStyle = '#202229';
      ctx.fillRect(x + 28, y + 52, 14, h - 108);
      ctx.fillRect(x + w - 42, y + 52, 14, h - 108);
      ctx.fillStyle = 'rgba(255, 145, 45, 0.55)';
      ctx.fillRect(x + 40, y + 52, 2, h - 108);
      ctx.fillRect(x + w - 42, y + 52, 2, h - 108);

      ctx.fillStyle = '#31353e';
      ctx.fillRect(x + 24, y + 52, w - 48, 6);
      ctx.fillRect(x + 24, y + h - 62, w - 48, 6);

      ctx.strokeStyle = 'rgba(255, 190, 120, 0.28)';
      ctx.lineWidth = 1;
      for (let gy = y + 72; gy < y + h - 68; gy += 14) {
        ctx.beginPath();
        ctx.moveTo(cx - 36, gy);
        ctx.lineTo(cx + 36, gy);
        ctx.stroke();
      }

      ctx.fillStyle = '#5d6370';
      ctx.fillRect(cx - 36, y + 58, 3, h - 118);
      ctx.fillRect(cx + 33, y + 58, 3, h - 118);

      // Thick borosilicate glass rim highlights (warm inner / cool neon outer edge)
      const glassWall = ctx.createLinearGradient(x, 0, x + w, 0);
      glassWall.addColorStop(0, 'rgba(34, 229, 255, 0.28)');
      glassWall.addColorStop(0.05, 'rgba(255, 160, 75, 0.1)');
      glassWall.addColorStop(0.14, 'rgba(255, 232, 200, 0.26)');
      glassWall.addColorStop(0.19, 'rgba(255, 255, 255, 0)');
      glassWall.addColorStop(0.84, 'rgba(255, 255, 255, 0)');
      glassWall.addColorStop(0.9, 'rgba(255, 175, 95, 0.18)');
      glassWall.addColorStop(0.96, 'rgba(255, 160, 75, 0.08)');
      glassWall.addColorStop(1, 'rgba(34, 229, 255, 0.28)');
      ctx.fillStyle = glassWall;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = 'rgba(255, 176, 98, 0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y, w - 2, h);

      ctx.fillStyle = 'rgba(255, 230, 195, 0.05)';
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
      const capGrad = ctx.createLinearGradient(x, 0, x + w, 0);
      capGrad.addColorStop(0, '#141a24');
      capGrad.addColorStop(0.35, '#3b4a5e');
      capGrad.addColorStop(0.6, '#576b85');
      capGrad.addColorStop(1, '#10161e');
      ctx.fillStyle = capGrad;
      ctx.fillRect(x - 6, y - 14, w + 12, 16);
      ctx.fillRect(x - 6, y + h - 2, w + 12, 14);

      ctx.fillStyle = tone === 'cyan' ? '#041018' : '#041213';
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = '#253948';
      for (let ry = y + 26; ry < y + h - 18; ry += 32) {
        ctx.fillRect(x + 10, ry, w - 20, 4);
      }
      ctx.fillStyle = '#405d72';
      ctx.fillRect(cx - 2.5, y + 12, 5, h - 24);

      const edge = tone === 'cyan' ? 'rgba(34, 229, 255,' : 'rgba(45, 212, 191,';
      const glass = ctx.createLinearGradient(x, 0, x + w, 0);
      glass.addColorStop(0, `${edge} 0.42)`);
      glass.addColorStop(0.18, 'rgba(255, 255, 255, 0.25)');
      glass.addColorStop(0.28, 'rgba(255, 255, 255, 0)');
      glass.addColorStop(0.84, 'rgba(255, 255, 255, 0)');
      glass.addColorStop(0.92, `${edge} 0.28)`);
      glass.addColorStop(1, `${edge} 0.42)`);
      ctx.fillStyle = glass;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = `${edge} 0.6)`;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 0.5, y, w - 1, h);
    }

    _drawMiniTubeShell(ctx, x, y, w, h) {
      ctx.fillStyle = 'rgba(10, 8, 8, 0.9)';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, y);
      ctx.lineTo(x - w * 0.5, y - h + w * 0.5);
      ctx.arc(x, y - h + w * 0.5, w * 0.5, Math.PI, 0);
      ctx.lineTo(x + w * 0.5, y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 190, 120, 0.46)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,235,205,0.28)';
      ctx.fillRect(x - w * 0.28, y - h + 6, 2, h - 10);
    }

    _drawFloorDeck(ctx) {
      const w = this.width;
      const floorY = 612;

      ctx.fillStyle = '#384456';
      ctx.fillRect(0, floorY, w, 6);
      ctx.fillStyle = '#62738a';
      ctx.fillRect(0, floorY, w, 2);

      // Base warm tungsten floor pool directly beneath the hero chamber
      const refWarm = ctx.createRadialGradient(640, floorY + 2, 18, 640, floorY + 2, 230);
      refWarm.addColorStop(0, 'rgba(255, 145, 32, 0.36)');
      refWarm.addColorStop(1, 'rgba(255, 95, 10, 0)');
      ctx.fillStyle = refWarm;
      ctx.fillRect(400, floorY, 480, 30);

      const subGrad = ctx.createLinearGradient(0, floorY + 6, 0, this.height);
      subGrad.addColorStop(0, '#141a24');
      subGrad.addColorStop(0.35, '#0b0f16');
      subGrad.addColorStop(1, '#040609');
      ctx.fillStyle = subGrad;
      ctx.fillRect(0, floorY + 6, w, this.height - floorY - 6);

      // Subtle dual-tone neon strips along lower girder truss edge
      ctx.fillStyle = 'rgba(34, 229, 255, 0.38)';
      ctx.fillRect(24, floorY + 14, 380, 1.5);
      ctx.fillStyle = 'rgba(45, 212, 191, 0.38)';
      ctx.fillRect(876, floorY + 14, 380, 1.5);
      ctx.fillStyle = 'rgba(255, 140, 26, 0.65)';
      ctx.fillRect(460, floorY + 14, 360, 1.5);

      ctx.strokeStyle = '#1c2432';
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

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, floorY + 6, w, 7);
      ctx.clip();
      ctx.fillStyle = '#11161e';
      ctx.fillRect(0, floorY + 6, w, 7);
      ctx.fillStyle = 'rgba(225, 130, 28, 0.48)';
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
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, h * 0.2, w * 0.5, h * 0.5, w * 0.64);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(2, 4, 8, 0.66)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    _drawRivet(ctx, x, y, r) {
      ctx.fillStyle = '#070a0f';
      ctx.beginPath();
      ctx.arc(x + 0.6, y + 0.7, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b485e';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // =========================================================================
    // Live Dynamic Tungsten & Neon Layer (animated smoothly each frame)
    // =========================================================================

    drawDynamicElements(ctx, time) {
      this._drawHeroFilamentGlow(ctx, time);
      this._drawTransformerEmberGlow(ctx, time);
      this._drawPlasmaChamberGlow(ctx, 172, 210, 64, 184, time, 'rgba(34, 229, 255,', 0.0);
      this._drawPlasmaChamberGlow(ctx, 1164, 168, 48, 82, time, 'rgba(45, 212, 191,', 1.7);
      this._drawMiniTubeGlows(ctx, time);
      this._drawRisingIons(ctx, time);
      this._drawOscilloscopeWave(ctx, time);
      this._drawNeonBarMeter(ctx, time);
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

      // Multi-frequency organic incandescent flicker
      const pulse =
        0.88 +
        0.08 * Math.sin(time * 2.5) +
        0.025 * Math.sin(time * 13.7) +
        0.015 * Math.sin(time * 23.1);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Wide ambient tungsten laboratory wash
      const outer = ctx.createRadialGradient(cx, cy, 18, cx, cy, 340);
      outer.addColorStop(0, `rgba(255, 132, 24, ${(0.34 * pulse).toFixed(3)})`);
      outer.addColorStop(0.35, `rgba(255, 88, 12, ${(0.16 * pulse).toFixed(3)})`);
      outer.addColorStop(0.7, `rgba(180, 48, 0, ${(0.05 * pulse).toFixed(3)})`);
      outer.addColorStop(1, 'rgba(180, 40, 0, 0)');
      ctx.fillStyle = outer;
      ctx.fillRect(cx - 340, cy - 340, 680, 680);

      // Pulsing rim bounce against flanking structural pilasters
      ctx.fillStyle = `rgba(255, 128, 22, ${(0.22 * pulse).toFixed(3)})`;
      ctx.fillRect(454, 190, 3, 350);
      ctx.fillRect(825, 190, 3, 350);

      // Pulsing warm light reflection across the main deck lip directly below
      const deckBounce = ctx.createRadialGradient(cx, 612, 10, cx, 612, 180);
      deckBounce.addColorStop(0, `rgba(255, 148, 36, ${(0.3 * pulse).toFixed(3)})`);
      deckBounce.addColorStop(1, 'rgba(255, 100, 10, 0)');
      ctx.fillStyle = deckBounce;
      ctx.fillRect(460, 594, 360, 32);

      // Hot inner chamber cavity bloom
      const core = ctx.createRadialGradient(cx, cy, 6, cx, cy, 126);
      core.addColorStop(0, `rgba(255, 226, 150, ${(0.52 * pulse).toFixed(3)})`);
      core.addColorStop(0.45, `rgba(255, 120, 20, ${(0.26 * pulse).toFixed(3)})`);
      core.addColorStop(1, 'rgba(255, 68, 0, 0)');
      ctx.fillStyle = core;
      ctx.fillRect(558, top + 4, 164, h - 8);

      // Glowing coiled tungsten filament (4-pass additive bloom)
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

      ctx.strokeStyle = `rgba(255, 72, 0, ${(0.38 * pulse).toFixed(3)})`;
      ctx.lineWidth = 18;
      drawCoil();

      ctx.strokeStyle = `rgba(255, 126, 22, ${(0.68 * pulse).toFixed(3)})`;
      ctx.lineWidth = 9;
      drawCoil();

      ctx.strokeStyle = `rgba(255, 208, 105, ${(0.94 * pulse).toFixed(3)})`;
      ctx.lineWidth = 3.8;
      drawCoil();

      ctx.strokeStyle = `rgba(255, 250, 232, ${(0.98 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      drawCoil();

      ctx.restore();
    }

    _drawTransformerEmberGlow(ctx, time) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 2.2 + 0.8);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(90, 356, 6, 90, 356, 56);
      g.addColorStop(0, `rgba(255, 130, 28, ${(0.34 * pulse).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 80, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(34, 300, 112, 112);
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

      const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(w, h) * 1.05);
      aura.addColorStop(0, `${rgbaPrefix}${(0.32 * pulse).toFixed(3)})`);
      aura.addColorStop(0.5, `${rgbaPrefix}${(0.12 * pulse).toFixed(3)})`);
      aura.addColorStop(1, `${rgbaPrefix}0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(w, h) * 1.05, 0, Math.PI * 2);
      ctx.fill();

      const sway = Math.sin(time * 3.8 + phaseOffset) * 2.4;
      ctx.strokeStyle = `${rgbaPrefix}${(0.52 * pulse).toFixed(3)})`;
      ctx.lineWidth = w * 0.34;
      ctx.beginPath();
      ctx.moveTo(cx, y + 10);
      ctx.quadraticCurveTo(cx + sway, cy, cx, y + h - 10);
      ctx.stroke();

      ctx.strokeStyle = `rgba(225, 252, 255, ${(0.72 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.6;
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
        const p = 0.78 + 0.22 * Math.sin(time * 2.6 + t.phase);

        // Ambient tungsten halo around miniature tube
        const g = ctx.createRadialGradient(t.x, t.y - 12, 1, t.x, t.y - 12, 28);
        g.addColorStop(0, `rgba(255, 148, 36, ${(0.64 * p).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(255, 86, 12, ${(0.22 * p).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 70, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(t.x, t.y - 12, 28, 0, Math.PI * 2);
        ctx.fill();

        // Warm pool reflected onto ceramic socket below
        ctx.fillStyle = `rgba(255, 140, 26, ${(0.28 * p).toFixed(3)})`;
        ctx.fillRect(t.x - 10, t.y - 1, 20, 4);

        // Glowing miniature U-filament core
        ctx.strokeStyle = `rgba(255, 224, 150, ${(0.95 * p).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(t.x - 2.4, t.y - 6);
        ctx.lineTo(t.x - 2.4, t.y - 17);
        ctx.arc(t.x, t.y - 17, 2.4, Math.PI, 0);
        ctx.lineTo(t.x + 2.4, t.y - 6);
        ctx.stroke();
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

        ctx.globalAlpha = fade * 0.78;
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
      ctx.globalCompositeOperation = 'lighter';

      const traceWave = (offsetY, freq, speed, amp) => {
        ctx.beginPath();
        for (let i = 0; i <= sw; i += 2) {
          const norm = i / sw;
          const wy = midY + offsetY + Math.sin(norm * Math.PI * freq + time * speed) * amp;
          if (i === 0) ctx.moveTo(sx + i, wy);
          else ctx.lineTo(sx + i, wy);
        }
        ctx.stroke();
      };

      const ampMod = 11 * (0.78 + 0.22 * Math.sin(time * 1.4));
      // Phosphor bloom + crisp neon mint trace
      ctx.strokeStyle = 'rgba(61, 255, 158, 0.32)';
      ctx.lineWidth = 4.6;
      traceWave(-4, 4.5, 5.2, ampMod);
      ctx.strokeStyle = '#6dffb7';
      ctx.lineWidth = 1.6;
      traceWave(-4, 4.5, 5.2, ampMod);

      // Phosphor bloom + crisp neon cyan harmonic trace
      ctx.strokeStyle = 'rgba(34, 229, 255, 0.28)';
      ctx.lineWidth = 3.8;
      traceWave(8, 6.5, -3.4, 5.5);
      ctx.strokeStyle = '#67efff';
      ctx.lineWidth = 1.2;
      traceWave(8, 6.5, -3.4, 5.5);

      ctx.restore();
    }

    _drawNeonBarMeter(ctx, time) {
      const baseX = 1076;
      const baseY = 310;
      const bars = 8;
      const barW = 5;
      const gap = 2;

      ctx.save();
      for (let i = 0; i < bars; i++) {
        const level =
          0.35 +
          0.65 * Math.abs(Math.sin(time * (1.8 + i * 0.27) + i * 0.9));
        const maxH = 16;
        const barH = Math.max(3, Math.round(level * maxH));
        const bx = baseX + i * (barW + gap);
        const by = baseY - barH;
        const color = i >= 6 ? '#ff8c1a' : i >= 4 ? '#ffd052' : '#22e5ff';

        ctx.fillStyle = color;
        ctx.fillRect(bx, by, barW, barH);
      }
      ctx.restore();
    }

    _drawGaugeNeedles(ctx, time) {
      for (let i = 0; i < this.gauges.length; i++) {
        const g = this.gauges[i];
        const angle =
          g.base +
          Math.sin(time * g.speed + g.phase) * g.amp +
          Math.sin(time * 9.5 + g.phase) * 0.025;

        ctx.strokeStyle = '#d9381e';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(g.x, g.y);
        ctx.lineTo(g.x + Math.cos(angle) * (g.r - 3), g.y + Math.sin(angle) * (g.r - 3));
        ctx.stroke();

        ctx.fillStyle = '#141923';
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
          ctx.globalAlpha = 0.2;
          ctx.fillStyle = led.color;
          ctx.beginPath();
          ctx.arc(led.x, led.y, led.r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.48;
        ctx.fillStyle = led.color;
        ctx.beginPath();
        ctx.arc(led.x, led.y, led.r * 3.0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'source-over';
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
        const headT = (time * c.speed + c.offset) % 1;

        // Draw 5 trailing glowing beads forming a sleek energy comet
        for (let s = 0; s < 5; s++) {
          const t = headT - s * 0.022;
          if (t < 0 || t > 1) continue;
          const u = 1 - t;
          const x = u * u * c.p0[0] + 2 * u * t * c.p1[0] + t * t * c.p2[0];
          const y = u * u * c.p0[1] + 2 * u * t * c.p1[1] + t * t * c.p2[1];
          const fade = Math.sin(t * Math.PI) * (1 - s * 0.18);
          const radius = 15 - s * 2;

          const glow = ctx.createRadialGradient(x, y, 0.5, x, y, radius);
          glow.addColorStop(0, s === 0 ? c.core : c.color);
          glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.globalAlpha = fade * 0.85;
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawAmbientMotes(ctx, time) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        const span = 500;
        const rawY = m.y + time * m.speedY;
        const y = 110 + ((((rawY - 110) % span) + span) % span);
        const x = m.x + Math.sin(time * m.driftSpeed + m.phase) * m.driftAmp;
        const twinkle = 0.55 + 0.45 * Math.sin(time * 1.9 + m.phase);

        ctx.globalAlpha = m.alpha * twinkle;
        ctx.fillStyle = m.warm ? '#ffb668' : '#7ef3ff';
        ctx.beginPath();
        ctx.arc(x, y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  App.LabBackground = LabBackground;
})(window);
