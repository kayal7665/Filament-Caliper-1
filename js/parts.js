(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  const PART_TYPES = Object.freeze([
    { id: 'tungsten_core', label: 'TUNGSTEN CORE', accent: '#ff9c2a', bodyA: '#3d2412', bodyB: '#1c120d' },
    { id: 'anode_plate', label: 'ANODE PLATE', accent: '#94a3b8', bodyA: '#344154', bodyB: '#18202c' },
    { id: 'quartz_spacer', label: 'QUARTZ SPACER', accent: '#22e5ff', bodyA: '#133a47', bodyB: '#081b24' },
    { id: 'ceramic_sleeve', label: 'CERAMIC SLEEVE', accent: '#e5a95d', bodyA: '#453b31', bodyB: '#211c17' },
    { id: 'triode_grid', label: 'TRIODE GRID', accent: '#2dd4bf', bodyA: '#163b38', bodyB: '#0a1f1d' },
  ]);

  /**
   * Manages incoming vacuum-tube laboratory parts gliding into the central inspection zone.
   * Each part has an exact ground-truth width in pixels and millimeters for vernier measurement.
   */
  class PartManager {
    constructor(config) {
      this.config = config.parts;
      this.pxToMm = config.caliper.pxToMm;
      this.centerX = config.caliper.centerX;
      this.partCounter = 0;
      this.current = null;
      this.exiting = [];

      // Deterministic-feeling seeded variation mixed with fresh runs
      this.reset();
    }

    reset() {
      this.partCounter = 0;
      this.current = null;
      this.exiting = [];
      this.spawnNext();
    }

    /**
     * Spawn the next incoming machined specimen with an exact width in mm.
     */
    spawnNext() {
      this.partCounter += 1;
      const type = PART_TYPES[(this.partCounter - 1) % PART_TYPES.length];

      const minMm = this.config.minWidthMm;
      const maxMm = this.config.maxWidthMm;
      const stepMm = this.config.widthStepMm;
      const steps = Math.floor((maxMm - minMm) / stepMm);
      const chosenStep = Math.floor(Math.random() * (steps + 1));
      const trueWidthMm = Number((minMm + chosenStep * stepMm).toFixed(2));
      const widthPx = trueWidthMm / this.pxToMm;

      const heightPx = 56 + ((this.partCounter * 17) % 34); // 56..89 px tall
      const xOffset = ((this.partCounter % 3) - 1) * 18; // Subtle horizontal variation (-18, 0, +18)
      const targetX = this.centerX + xOffset;
      const targetY = this.config.inspectY;

      this.current = {
        id: `FC-${String(this.partCounter).padStart(3, '0')}`,
        type: type.id,
        label: type.label,
        accent: type.accent,
        bodyA: type.bodyA,
        bodyB: type.bodyB,
        trueWidthMm,
        widthPx,
        heightPx,
        x: targetX,
        y: this.config.spawnY,
        prevY: this.config.spawnY,
        targetX,
        targetY,
        velY: 0,
        bobPhase: this.partCounter * 1.1,
        state: 'entering', // 'entering' | 'ready' | 'exiting'
        alpha: 0,
        prevAlpha: 0,
        age: 0,
      };

      return this.current;
    }

    /**
     * Eject the active part downward and immediately bring in the next specimen.
     */
    releaseCurrent(resultGrade) {
      if (this.current) {
        const ejected = this.current;
        ejected.state = 'exiting';
        ejected.velY = 95;
        ejected.grade = resultGrade || 'PASS';
        ejected.exitTimer = 0;
        this.exiting.push(ejected);
        this.current = null;
      }
      return this.spawnNext();
    }

    getBounds(part) {
      const p = part || this.current;
      if (!p) return null;
      const halfW = p.widthPx * 0.5;
      const halfH = p.heightPx * 0.5;
      return {
        left: p.x - halfW,
        right: p.x + halfW,
        top: p.y - halfH,
        bottom: p.y + halfH,
      };
    }

    update(dt) {
      const p = this.current;
      if (p) {
        p.prevY = p.y;
        p.prevAlpha = p.alpha;
        p.age += dt;

        if (p.state === 'entering') {
          const blend = 1 - Math.exp(-5.4 * dt);
          p.y += (p.targetY - p.y) * blend;
          p.alpha = Math.min(1, p.alpha + dt * 3.0);
          if (Math.abs(p.targetY - p.y) < 1.8 && p.alpha >= 0.99) {
            p.y = p.targetY;
            p.alpha = 1;
            p.state = 'ready';
          }
        } else if (p.state === 'ready') {
          // Gentle suspension micro-float around the inspection point
          p.y = p.targetY + Math.sin(p.age * 2.2 + p.bobPhase) * 2.2;
          p.alpha = 1;
        }
      }

      // Animate ejected parts dropping out smoothly
      for (let i = this.exiting.length - 1; i >= 0; i--) {
        const ex = this.exiting[i];
        ex.prevY = ex.y;
        ex.prevAlpha = ex.alpha;
        ex.exitTimer += dt;
        ex.velY += 460 * dt;
        ex.y += ex.velY * dt;
        ex.alpha = Math.max(0, 1 - ex.exitTimer * 1.9);
        if (ex.alpha <= 0 || ex.y > 680) {
          this.exiting.splice(i, 1);
        }
      }
    }

    render(ctx, alpha) {
      // Draw exiting parts first (fading downward)
      for (let i = 0; i < this.exiting.length; i++) {
        this._drawPart(ctx, this.exiting[i], alpha);
      }

      if (this.current) {
        this._drawPart(ctx, this.current, alpha);
      }
    }

    _drawPart(ctx, p, alpha) {
      const y = p.prevY + (p.y - p.prevY) * alpha;
      const a = p.prevAlpha + (p.alpha - p.prevAlpha) * alpha;
      const halfW = p.widthPx * 0.5;
      const halfH = p.heightPx * 0.5;
      const left = p.x - halfW;
      const top = y - halfH;

      ctx.save();
      ctx.globalAlpha = a;

      // Subtle vertical suspension cable from crown manifold down to the part
      if (p.state !== 'exiting') {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x, 224);
        ctx.lineTo(p.x, top);
        ctx.stroke();

        // Tiny magnetic chuck clamping the top edge
        ctx.fillStyle = '#334155';
        ctx.fillRect(p.x - 10, top - 6, 20, 6);
        ctx.fillStyle = p.accent;
        ctx.fillRect(p.x - 6, top - 2, 12, 1.5);
      }

      // Soft ambient rim glow around specimen
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(p.x, y, 6, p.x, y, Math.max(halfW, halfH) + 24);
      glow.addColorStop(0, this._hexToRgba(p.accent, 0.22));
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(left - 24, top - 24, p.widthPx + 48, p.heightPx + 48);
      ctx.restore();

      // Main machined body gradient
      const bodyGrad = ctx.createLinearGradient(left, top, left + p.widthPx, top);
      bodyGrad.addColorStop(0, p.bodyA);
      bodyGrad.addColorStop(0.28, p.bodyB);
      bodyGrad.addColorStop(0.7, p.bodyA);
      bodyGrad.addColorStop(1, p.bodyB);
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(left, top, p.widthPx, p.heightPx);

      // Type-specific internal machined detail
      if (p.type === 'tungsten_core') {
        // Vertical incandescent coiled rings
        ctx.strokeStyle = 'rgba(255, 195, 100, 0.72)';
        ctx.lineWidth = 1.8;
        for (let ry = top + 12; ry < top + p.heightPx - 10; ry += 10) {
          ctx.beginPath();
          ctx.moveTo(left + 6, ry);
          ctx.lineTo(left + p.widthPx - 6, ry);
          ctx.stroke();
        }
      } else if (p.type === 'anode_plate') {
        // Horizontal slotted cooling fins
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        for (let ry = top + 10; ry < top + p.heightPx - 8; ry += 11) {
          ctx.fillRect(left + 8, ry, Math.max(8, p.widthPx - 16), 4);
        }
      } else if (p.type === 'quartz_spacer') {
        // Diagonal translucent crystal specular sheen
        ctx.fillStyle = 'rgba(103, 239, 255, 0.16)';
        ctx.beginPath();
        ctx.moveTo(left + 4, top);
        ctx.lineTo(left + Math.min(24, p.widthPx * 0.5), top);
        ctx.lineTo(left + 8, top + p.heightPx);
        ctx.lineTo(left, top + p.heightPx);
        ctx.closePath();
        ctx.fill();
      } else if (p.type === 'ceramic_sleeve') {
        // Twin ribbed copper bands
        ctx.fillStyle = 'rgba(210, 138, 66, 0.72)';
        ctx.fillRect(left, top + 8, p.widthPx, 6);
        ctx.fillRect(left, top + p.heightPx - 14, p.widthPx, 6);
      } else if (p.type === 'triode_grid') {
        // Fine cross-hatch control grid
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.42)';
        ctx.lineWidth = 0.9;
        for (let gy = top + 8; gy < top + p.heightPx - 6; gy += 8) {
          ctx.beginPath();
          ctx.moveTo(left + 2, gy);
          ctx.lineTo(left + p.widthPx - 2, gy);
          ctx.stroke();
        }
        for (let gx = left + 8; gx < left + p.widthPx - 6; gx += 10) {
          ctx.beginPath();
          ctx.moveTo(gx, top + 2);
          ctx.lineTo(gx, top + p.heightPx - 2);
          ctx.stroke();
        }
      }

      // Precision outer measurement edge highlights (left & right faces measured by caliper!)
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(left + 0.5, top + 0.5, p.widthPx - 1, p.heightPx - 1);

      ctx.fillStyle = '#fff5e0';
      ctx.fillRect(left, top + 4, 1.5, p.heightPx - 8);
      ctx.fillRect(left + p.widthPx - 1.5, top + 4, 1.5, p.heightPx - 8);

      // Tiny etched specimen code label
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = 'rgba(245, 237, 224, 0.78)';
      if (p.widthPx >= 56) {
        ctx.fillText(p.id, p.x, y);
      }

      ctx.restore();
    }

    _hexToRgba(hex, alpha) {
      const clean = hex.replace('#', '');
      const num = parseInt(clean, 16);
      const r = (num >> 16) & 255;
      const g = (num >> 8) & 255;
      const b = num & 255;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }

  App.PartManager = PartManager;
})(window);
