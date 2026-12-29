(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Advance a 1D critically-damped spring toward target with zero overshoot.
   */
  function stepSpring(current, velocity, target, stiffness, dt) {
    const omega = Math.sqrt(stiffness);
    const f = 1 + 2 * dt * omega;
    const oo = omega * omega;
    const hoo = dt * oo;
    const hhoo = dt * hoo;
    const detInv = 1 / (f + hhoo);
    const detX = f * current + dt * velocity + hhoo * target;
    const detV = velocity + hoo * (target - current);
    return {
      value: detX * detInv,
      velocity: detV * detInv,
    };
  }

  /**
   * Tungsten-glow precision Vernier Caliper with smooth 2-axis adjustment:
   *  - Horizontal: Independently movable Main Jaw (A/D or drag) and Secondary Vernier Jaw
   *    (ArrowLeft/ArrowRight or drag), plus symmetric aperture (ArrowUp/ArrowDown).
   *  - Vertical: Smooth elevation carriage riding on twin vertical height-gauge guide columns
   *    (W/S, drag beam/jaws/elevation collars, or Alt+Wheel).
   *  - Precision: Hold Shift for 0.25x vernier micro-speed; press G to toggle 1.00 mm grid snap.
   */
  class Caliper {
    constructor(config, input) {
      this.config = config.caliper;
      this.palette = config.render;
      this.input = input || null;

      this.hoveredTarget = null; // 'main' | 'secondary' | 'span' | 'vertical' | null
      this.dragTarget = null; // 'main' | 'secondary' | 'span' | 'vertical' | null
      this.lastActiveJaw = 'secondary';
      this.prevDragX = 0;
      this.prevDragY = 0;
      this.measurement = null;

      this.reset();
    }

    reset() {
      this.mainX = this.config.initialMainX;
      this.prevMainX = this.mainX;
      this.targetMainX = this.mainX;
      this.mainVelX = 0;

      this.secondaryX = this.config.initialSecondaryX;
      this.prevSecondaryX = this.secondaryX;
      this.targetSecondaryX = this.secondaryX;
      this.secVelX = 0;

      this.beamY = this.config.initialBeamY;
      this.prevBeamY = this.beamY;
      this.targetBeamY = this.beamY;
      this.beamVelY = 0;

      this.rollerAngle = 0;
      this.prevRollerAngle = 0;

      this.hoveredTarget = null;
      this.dragTarget = null;
      this.lastActiveJaw = 'secondary';
      this.prevDragX = 0;
      this.prevDragY = 0;
    }

    get gap() {
      return this.secondaryX - this.mainX;
    }

    get targetGap() {
      return this.targetSecondaryX - this.targetMainX;
    }

    getMillimeters(pxValue) {
      const v = pxValue !== undefined ? pxValue : this.gap;
      return v * this.config.pxToMm;
    }

    getMainMm() {
      return (this.mainX - this.config.railMinX) * this.config.pxToMm;
    }

    getSecondaryMm() {
      return (this.secondaryX - this.config.railMinX) * this.config.pxToMm;
    }

    getElevationMm(beamYValue) {
      const y = beamYValue !== undefined ? beamYValue : this.beamY;
      return (this.config.maxBeamY - y) * this.config.pxToMm;
    }

    _clampMain(x) {
      const maxX = Math.min(
        this.config.railMaxX - this.config.minGap,
        this.targetSecondaryX - this.config.minGap
      );
      const minX = Math.max(this.config.railMinX, this.targetSecondaryX - this.config.maxGap);
      return Math.max(minX, Math.min(maxX, x));
    }

    _clampSecondary(x) {
      const minX = Math.max(
        this.config.railMinX + this.config.minGap,
        this.targetMainX + this.config.minGap
      );
      const maxX = Math.min(this.config.railMaxX, this.targetMainX + this.config.maxGap);
      return Math.max(minX, Math.min(maxX, x));
    }

    _clampBeamY(y) {
      return Math.max(this.config.minBeamY, Math.min(this.config.maxBeamY, y));
    }

    _translateSpan(deltaX) {
      const span = this.targetSecondaryX - this.targetMainX;
      const minMain = this.config.railMinX;
      const maxMain = this.config.railMaxX - span;
      const nextMain = Math.max(minMain, Math.min(maxMain, this.targetMainX + deltaX));
      this.targetMainX = nextMain;
      this.targetSecondaryX = nextMain + span;
    }

    _snapToGrid(value, origin, step) {
      return origin + Math.round((value - origin) / step) * step;
    }

    /**
     * Hit-test logical pointer position against vertical rails, jaws, and beam.
     * Returns 'main' | 'secondary' | 'span' | 'vertical' | null.
     */
    hitTest(lx, ly) {
      const beamY = this.beamY;
      const beamTop = beamY - this.config.beamHeight * 0.5;
      const beamBot = beamY + this.config.beamHeight * 0.5;

      // Dedicated vertical elevation guide collars (left & right of beam ends)
      const inRailY = ly >= this.config.minBeamY - 26 && ly <= this.config.maxBeamY + 26;
      if (inRailY) {
        const onLeftCollar = lx >= this.config.beamLeft - 24 && lx <= this.config.beamLeft + 2;
        const onRightCollar = lx >= this.config.beamRight - 2 && lx <= this.config.beamRight + 24;
        if (onLeftCollar || onRightCollar) {
          return 'vertical';
        }
      }

      // Main & Secondary jaw carriages and sweeping upper/lower blades
      const inJawY = ly >= beamTop - 210 && ly <= beamBot + 52;
      if (inJawY) {
        if (lx >= this.mainX - 42 && lx <= this.mainX + 10) {
          return 'main';
        }
        if (lx >= this.secondaryX - 10 && lx <= this.secondaryX + 78) {
          return 'secondary';
        }
      }

      // Main beam body between jaws -> translate X/Y together
      if (ly >= beamTop - 6 && ly <= beamBot + 6) {
        if (lx > this.mainX + 10 && lx < this.secondaryX - 10) {
          return 'span';
        }
      }

      return null;
    }

    update(dt) {
      this.prevMainX = this.mainX;
      this.prevSecondaryX = this.secondaryX;
      this.prevBeamY = this.beamY;
      this.prevRollerAngle = this.rollerAngle;

      if (this.input) {
        this.input.tick(dt);

        const precision = this.input.isPrecision();
        const snap = this.input.isSnapEnabled();
        const scale = precision ? this.config.fineMultiplier : 1;
        const ptr = this.input.pointer;

        // 1. Pointer drag control (2-axis smooth tracking + dedicated vertical collars)
        if (ptr.dragging) {
          if (this.input.consumeDragJustStarted()) {
            const hit = this.hitTest(ptr.x, ptr.y);
            if (hit) {
              this.dragTarget = hit;
            } else {
              // Clicking outside moves the closer jaw smoothly toward the pointer
              const dMain = Math.abs(ptr.x - this.targetMainX);
              const dSec = Math.abs(ptr.x - this.targetSecondaryX);
              if (dMain <= dSec) {
                this.dragTarget = 'main';
                this.targetMainX = this._clampMain(ptr.x);
              } else {
                this.dragTarget = 'secondary';
                this.targetSecondaryX = this._clampSecondary(ptr.x);
              }
            }
            if (this.dragTarget === 'main' || this.dragTarget === 'secondary') {
              this.lastActiveJaw = this.dragTarget;
            }
            this.prevDragX = ptr.x;
            this.prevDragY = ptr.y;
          } else if (this.dragTarget) {
            const deltaX = (ptr.x - this.prevDragX) * scale;
            const deltaY = (ptr.y - this.prevDragY) * scale;
            this.prevDragX = ptr.x;
            this.prevDragY = ptr.y;

            if (this.dragTarget === 'vertical') {
              this.targetBeamY = this._clampBeamY(this.targetBeamY + deltaY);
            } else if (this.dragTarget === 'main') {
              this.targetMainX = this._clampMain(this.targetMainX + deltaX);
              this.targetBeamY = this._clampBeamY(this.targetBeamY + deltaY);
            } else if (this.dragTarget === 'secondary') {
              this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + deltaX);
              this.targetBeamY = this._clampBeamY(this.targetBeamY + deltaY);
            } else if (this.dragTarget === 'span') {
              this._translateSpan(deltaX);
              this.targetBeamY = this._clampBeamY(this.targetBeamY + deltaY);
            }
          }
        } else {
          this.dragTarget = null;
        }

        // 2. Mouse wheel (horizontal on hovered/active jaw; Alt+Wheel or collar hover = vertical)
        const wheel = this.input.consumeWheel();
        if (wheel.delta !== 0) {
          const step = wheel.delta * this.config.wheelStep * scale;
          if (wheel.alt || this.hoveredTarget === 'vertical') {
            this.targetBeamY = this._clampBeamY(this.targetBeamY - step);
          } else {
            const target =
              this.hoveredTarget === 'main' || this.hoveredTarget === 'secondary'
                ? this.hoveredTarget
                : this.lastActiveJaw;
            if (target === 'main') {
              this.targetMainX = this._clampMain(this.targetMainX - step);
              this.lastActiveJaw = 'main';
            } else {
              this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + step);
              this.lastActiveJaw = 'secondary';
            }
          }
        }

        // 3. Independent keyboard controls (Horizontal X + Vertical Y)
        const mainDir = this.input.getMainDirection();
        const secDir = this.input.getSecondaryDirection();
        const spanDir = this.input.getApertureDirection();
        const vertDir = this.input.getVerticalDirection();

        const kbX = this.config.keyboardSpeed * scale * dt;
        const kbY = this.config.verticalSpeed * scale * dt;

        if (mainDir !== 0) {
          this.targetMainX = this._clampMain(this.targetMainX + mainDir * kbX);
          this.lastActiveJaw = 'main';
        }
        if (secDir !== 0) {
          this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + secDir * kbX);
          this.lastActiveJaw = 'secondary';
        }
        if (spanDir !== 0) {
          const half = spanDir * kbX * 0.5;
          this.targetMainX = this._clampMain(this.targetMainX - half);
          this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + half);
        }
        if (vertDir !== 0) {
          this.targetBeamY = this._clampBeamY(this.targetBeamY + vertDir * kbY);
        }

        // Update hover highlight and canvas cursor hint
        this.hoveredTarget = ptr.inside && !ptr.dragging ? this.hitTest(ptr.x, ptr.y) : null;
        if (this.dragTarget === 'vertical') {
          this.input.setCursor('ns-resize');
        } else if (this.dragTarget) {
          this.input.setCursor('grabbing');
        } else if (this.hoveredTarget === 'vertical') {
          this.input.setCursor('ns-resize');
        } else if (this.hoveredTarget === 'main' || this.hoveredTarget === 'secondary') {
          this.input.setCursor('move');
        } else if (this.hoveredTarget === 'span') {
          this.input.setCursor('grab');
        } else {
          this.input.setCursor('default');
        }

        // Resolve magnetic 1.00 mm snap targets when Snap mode is enabled
        const stepPx = this.config.snapStepPx;
        const goalMainX = snap
          ? this._clampMain(this._snapToGrid(this.targetMainX, this.config.railMinX, stepPx))
          : this.targetMainX;
        const goalSecX = snap
          ? this._clampSecondary(this._snapToGrid(this.targetSecondaryX, this.config.railMinX, stepPx))
          : this.targetSecondaryX;
        const goalBeamY = snap
          ? this._clampBeamY(this._snapToGrid(this.targetBeamY, this.config.maxBeamY, stepPx))
          : this.targetBeamY;

        const stiffness = this.dragTarget ? this.config.dragStiffness : this.config.springStiffness;

        const m = stepSpring(this.mainX, this.mainVelX, goalMainX, stiffness, dt);
        this.mainX = m.value;
        this.mainVelX = m.velocity;

        const s = stepSpring(this.secondaryX, this.secVelX, goalSecX, stiffness, dt);
        this.secondaryX = s.value;
        this.secVelX = s.velocity;

        const b = stepSpring(this.beamY, this.beamVelY, goalBeamY, stiffness, dt);
        this.beamY = b.value;
        this.beamVelY = b.velocity;
      }

      // Snap cleanly when effectively at rest
      if (Math.abs(this.mainVelX) < 0.08 && Math.abs(this.targetMainX - this.mainX) < 0.05) {
        this.mainVelX = 0;
      }
      if (Math.abs(this.secVelX) < 0.08 && Math.abs(this.targetSecondaryX - this.secondaryX) < 0.05) {
        this.secVelX = 0;
      }
      if (Math.abs(this.beamVelY) < 0.08 && Math.abs(this.targetBeamY - this.beamY) < 0.05) {
        this.beamVelY = 0;
      }

      // Rotate brass thumb roller proportionally to secondary jaw travel
      this.rollerAngle += (this.secondaryX - this.prevSecondaryX) * 0.14;
    }

    render(ctx, alpha) {
      const mX = this.prevMainX + (this.mainX - this.prevMainX) * alpha;
      const sX = this.prevSecondaryX + (this.secondaryX - this.prevSecondaryX) * alpha;
      const bY = this.prevBeamY + (this.beamY - this.prevBeamY) * alpha;
      const roller = this.prevRollerAngle + (this.rollerAngle - this.prevRollerAngle) * alpha;

      const beamH = this.config.beamHeight;
      const beamTop = bY - beamH * 0.5;
      const spanPx = sX - mX;
      const isPrecision = this.input ? this.input.isPrecision() : false;
      const isSnap = this.input ? this.input.isSnapEnabled() : false;
      const heat = Math.max(
        0,
        Math.min(1, 1 - (spanPx - this.config.minGap) / (this.config.maxGap - this.config.minGap))
      );

      // Layer order: Vertical rails -> Depth rod -> Main beam -> Elevation collars -> Guides -> Jaws
      this._drawVerticalGuideRails(ctx, bY, isPrecision, isSnap);
      this._drawDepthRod(ctx, bY, spanPx);
      this._drawMainBeam(ctx, beamTop, beamH, mX, sX, isPrecision, isSnap);
      this._drawElevationCollars(ctx, bY, isPrecision, isSnap);
      this._drawMeasurementGuides(ctx, mX, sX, beamTop, heat, isPrecision, isSnap);
      this._drawMainJaw(ctx, mX, beamTop, beamH, heat);
      this._drawSecondaryJaw(ctx, sX, beamTop, beamH, heat, isPrecision, roller, spanPx);
    }

    _drawVerticalGuideRails(ctx, bY, isPrecision, isSnap) {
      const top = this.config.minBeamY - 24;
      const bot = this.config.maxBeamY + 24;
      const h = bot - top;
      const leftRailX = this.config.beamLeft - 16;
      const rightRailX = this.config.beamRight + 4;
      const railW = 12;

      for (const rx of [leftRailX, rightRailX]) {
        // Mounting brackets bolted at top and bottom of guide column
        ctx.fillStyle = '#253042';
        ctx.fillRect(rx - 4, top - 6, railW + 8, 8);
        ctx.fillRect(rx - 4, bot - 2, railW + 8, 8);
        ctx.fillStyle = '#b87a38';
        ctx.fillRect(rx - 3, top - 6, railW + 6, 1.5);
        ctx.fillRect(rx - 3, bot + 4.5, railW + 6, 1.5);

        // Recessed guide track body
        const grad = ctx.createLinearGradient(rx, 0, rx + railW, 0);
        grad.addColorStop(0, '#090d14');
        grad.addColorStop(0.35, '#1d2635');
        grad.addColorStop(0.7, '#2d394c');
        grad.addColorStop(1, '#080c12');
        ctx.fillStyle = grad;
        ctx.fillRect(rx, top, railW, h);
        ctx.strokeStyle = isSnap
          ? 'rgba(34, 229, 255, 0.55)'
          : 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx + 0.5, top + 0.5, railW - 1, h - 1);
      }

      // Graduated vertical mm ruler ticks etched along the left guide rail
      for (let y = this.config.maxBeamY; y >= this.config.minBeamY; y -= 4) {
        const mm = (this.config.maxBeamY - y) * this.config.pxToMm;
        const isMajor = Math.abs(mm % 5) < 0.01;
        const active = Math.abs(y - bY) < 4;
        ctx.strokeStyle = active
          ? isPrecision ? '#22e5ff' : '#ffd485'
          : isMajor
            ? 'rgba(255, 195, 120, 0.62)'
            : 'rgba(148, 163, 184, 0.34)';
        ctx.lineWidth = isMajor || active ? 1.2 : 0.8;
        ctx.beginPath();
        ctx.moveTo(leftRailX + railW - (isMajor ? 9 : 5), y);
        ctx.lineTo(leftRailX + railW - 1, y);
        ctx.stroke();
      }

      // Subtle dashed horizontal elevation datum line across the chamber waist
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = isPrecision
        ? 'rgba(34, 229, 255, 0.28)'
        : 'rgba(255, 148, 36, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftRailX + railW, bY);
      ctx.lineTo(rightRailX, bY);
      ctx.stroke();
      ctx.restore();
    }

    _drawElevationCollars(ctx, bY, isPrecision, isSnap) {
      const active = this.hoveredTarget === 'vertical' || this.dragTarget === 'vertical';
      const leftX = this.config.beamLeft - 19;
      const rightX = this.config.beamRight + 1;
      const collarW = 18;
      const collarH = 22;
      const topY = bY - collarH * 0.5;

      for (const cx of [leftX, rightX]) {
        ctx.fillStyle = '#1b2432';
        ctx.fillRect(cx, topY, collarW, collarH);
        ctx.strokeStyle = active
          ? '#22e5ff'
          : isPrecision
            ? 'rgba(34, 229, 255, 0.65)'
            : '#c88b45';
        ctx.lineWidth = active ? 1.6 : 1.1;
        ctx.strokeRect(cx + 0.5, topY + 0.5, collarW - 1, collarH - 1);

        // Knurled vertical grip bars
        ctx.fillStyle = active ? '#67efff' : '#d49a52';
        ctx.fillRect(cx + 3, bY - 4, collarW - 6, 1.5);
        ctx.fillRect(cx + 3, bY, collarW - 6, 1.5);
        ctx.fillRect(cx + 3, bY + 4, collarW - 6, 1.5);
      }

      // Live vertical elevation readout pill tucked beside the left guide collar
      const pillW = 68;
      const pillH = 20;
      const pillX = leftX - pillW - 6;
      const pillY = bY - pillH * 0.5;
      ctx.fillStyle = 'rgba(6, 9, 14, 0.88)';
      ctx.strokeStyle = active || isPrecision
        ? 'rgba(34, 229, 255, 0.72)'
        : isSnap
          ? 'rgba(61, 255, 158, 0.7)'
          : 'rgba(255, 140, 26, 0.52)';
      ctx.lineWidth = 1;
      ctx.fillRect(pillX, pillY, pillW, pillH);
      ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = active || isPrecision ? '#67efff' : '#ffd88f';
      ctx.fillText(`Y ${this.getElevationMm(bY).toFixed(2)}`, pillX + pillW * 0.5, pillY + pillH * 0.5 + 0.5);
    }

    _drawDepthRod(ctx, beamY, spanPx) {
      const startX = this.config.beamRight + 16;
      const ext = Math.max(12, spanPx * 0.32);
      const rodY = beamY - 2;

      const grad = ctx.createLinearGradient(0, rodY, 0, rodY + 4);
      grad.addColorStop(0, '#ffd79a');
      grad.addColorStop(0.35, '#8c9cb2');
      grad.addColorStop(1, '#253042');
      ctx.fillStyle = grad;
      ctx.fillRect(startX, rodY, ext, 4);

      ctx.fillStyle = '#22e5ff';
      ctx.fillRect(startX + ext - 2, rodY, 2, 4);
    }

    _drawMainBeam(ctx, beamTop, beamH, mX, sX, isPrecision, isSnap) {
      const left = this.config.beamLeft;
      const right = this.config.beamRight;
      const w = right - left;
      const activeSpan = this.hoveredTarget === 'span' || this.dragTarget === 'span';

      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      ctx.fillRect(left + 2, beamTop + 5, w, beamH + 2);

      const bodyGrad = ctx.createLinearGradient(0, beamTop, 0, beamTop + beamH);
      bodyGrad.addColorStop(0, '#3a4658');
      bodyGrad.addColorStop(0.18, '#1e2531');
      bodyGrad.addColorStop(0.55, '#11161f');
      bodyGrad.addColorStop(0.88, '#1d2531');
      bodyGrad.addColorStop(1, '#090c12');
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(left, beamTop, w, beamH);

      ctx.strokeStyle = activeSpan ? '#ffbe5c' : isSnap ? 'rgba(61, 255, 158, 0.55)' : '#536278';
      ctx.lineWidth = activeSpan ? 1.8 : 1.2;
      ctx.strokeRect(left + 0.5, beamTop + 0.5, w - 1, beamH - 1);

      ctx.fillStyle = 'rgba(255, 168, 72, 0.55)';
      ctx.fillRect(left + 2, beamTop + 1, w - 4, 1.5);

      ctx.fillStyle = '#070a0f';
      ctx.fillRect(
        this.config.railMinX - 8,
        beamTop + 6,
        this.config.railMaxX - this.config.railMinX + 16,
        beamH - 12
      );

      ctx.fillStyle = isPrecision
        ? 'rgba(34, 229, 255, 0.24)'
        : isSnap
          ? 'rgba(61, 255, 158, 0.16)'
          : 'rgba(255, 140, 26, 0.22)';
      ctx.fillRect(mX, beamTop + 6, Math.max(0, sX - mX), beamH - 12);

      const zeroX = this.config.railMinX;
      const maxPx = this.config.railMaxX - zeroX;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = '600 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

      for (let d = 0; d <= maxPx; d += 4) {
        const tx = zeroX + d;
        const mm = d * this.config.pxToMm;
        const isMajor = Math.abs(mm % 10) < 0.01;
        const isMid = !isMajor && Math.abs(mm % 5) < 0.01;
        const tickH = isMajor ? 10 : isMid ? 6.5 : 3.5;

        const insideSpan = tx >= mX && tx <= sX;
        ctx.strokeStyle = isMajor
          ? insideSpan ? '#ffd98a' : 'rgba(255, 195, 120, 0.72)'
          : insideSpan ? 'rgba(255, 220, 160, 0.65)' : 'rgba(148, 163, 184, 0.42)';
        ctx.lineWidth = isMajor ? 1.2 : 0.8;

        ctx.beginPath();
        ctx.moveTo(tx, beamTop + beamH - 6);
        ctx.lineTo(tx, beamTop + beamH - 6 - tickH);
        ctx.stroke();

        if (isMajor && mm % 20 === 0) {
          ctx.fillStyle = insideSpan ? '#ffe2a6' : 'rgba(203, 213, 225, 0.62)';
          ctx.fillText(`${Math.round(mm)}`, tx, beamTop + 7);
        }
      }

      this._drawEndCap(ctx, left - 4, beamTop - 1, 8, beamH + 2);
      this._drawEndCap(ctx, right - 4, beamTop - 1, 8, beamH + 2);
    }

    _drawEndCap(ctx, x, y, w, h) {
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#c88b45');
      grad.addColorStop(0.5, '#7c4c1f');
      grad.addColorStop(1, '#331d0b');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#e5b26e';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }

    _drawMeasurementGuides(ctx, mX, sX, beamTop, heat, isPrecision, isSnap) {
      const tipTop = beamTop - 208;
      const dimY = Math.max(198, tipTop - 20);
      const guideTopY = dimY - 8;
      const span = sX - mX;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Soft ambient tungsten heat shimmer captured between closing jaws
      const midX = (mX + sX) * 0.5;
      const heatAlpha = 0.08 + heat * 0.22;
      const shimmer = ctx.createLinearGradient(mX, 0, sX, 0);
      shimmer.addColorStop(0, `rgba(255, 130, 24, ${heatAlpha.toFixed(3)})`);
      shimmer.addColorStop(0.5, `rgba(255, 200, 90, ${(heatAlpha * 0.5).toFixed(3)})`);
      shimmer.addColorStop(1, `rgba(255, 130, 24, ${heatAlpha.toFixed(3)})`);
      ctx.fillStyle = shimmer;
      ctx.fillRect(mX, Math.max(228, tipTop + 16), Math.max(0, span), beamTop - Math.max(228, tipTop + 16));

      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.1;
      const lineColor = isPrecision
        ? 'rgba(34, 229, 255, 0.58)'
        : isSnap
          ? 'rgba(61, 255, 158, 0.58)'
          : heat > 0.65
            ? 'rgba(255, 128, 28, 0.68)'
            : 'rgba(255, 180, 90, 0.46)';
      ctx.strokeStyle = lineColor;
      ctx.beginPath();
      ctx.moveTo(mX, guideTopY);
      ctx.lineTo(mX, beamTop);
      ctx.moveTo(sX, guideTopY);
      ctx.lineTo(sX, beamTop);
      ctx.stroke();

      ctx.setLineDash([]);
      const accent = isPrecision ? '#22e5ff' : isSnap ? '#3dff9e' : '#ff9c2a';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(mX + 1, dimY);
      ctx.lineTo(sX - 1, dimY);
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(mX + 1, dimY);
      ctx.lineTo(mX + 8, dimY - 3.5);
      ctx.lineTo(mX + 8, dimY + 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sX - 1, dimY);
      ctx.lineTo(sX - 8, dimY - 3.5);
      ctx.lineTo(sX - 8, dimY + 3.5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Dimension span readout pill (+ subtle SNAP/FINE tag)
      const mmText = `${this.getMillimeters(span).toFixed(2)} mm`;
      const tag = isPrecision ? 'FINE' : isSnap ? 'SNAP' : '';
      const pillW = tag ? 116 : 84;
      const pillH = 20;
      ctx.fillStyle = 'rgba(6, 9, 14, 0.9)';
      ctx.strokeStyle = isPrecision
        ? 'rgba(34, 229, 255, 0.8)'
        : isSnap
          ? 'rgba(61, 255, 158, 0.78)'
          : 'rgba(255, 140, 26, 0.72)';
      ctx.lineWidth = 1.1;
      ctx.fillRect(midX - pillW * 0.5, dimY - pillH * 0.5, pillW, pillH);
      ctx.strokeRect(midX - pillW * 0.5 + 0.5, dimY - pillH * 0.5 + 0.5, pillW - 1, pillH - 1);

      ctx.textBaseline = 'middle';
      if (tag) {
        ctx.textAlign = 'left';
        ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = isPrecision ? '#67efff' : '#ffd88f';
        ctx.fillText(mmText, midX - pillW * 0.5 + 8, dimY + 0.5);

        ctx.textAlign = 'right';
        ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = isPrecision ? '#22e5ff' : '#3dff9e';
        ctx.fillText(tag, midX + pillW * 0.5 - 7, dimY + 0.5);
      } else {
        ctx.textAlign = 'center';
        ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = '#ffd88f';
        ctx.fillText(mmText, midX, dimY + 0.5);
      }
    }

    _drawMainJaw(ctx, innerX, beamTop, beamH, heat) {
      const beamBot = beamTop + beamH;
      const tipTop = beamTop - 208;
      const nibBot = beamBot + 46;
      const isHighlighted = this.hoveredTarget === 'main' || this.dragTarget === 'main';

      if (isHighlighted || heat > 0.65) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(innerX - 10, beamTop - 70, 6, innerX - 10, beamTop - 70, 62);
        g.addColorStop(
          0,
          isHighlighted
            ? 'rgba(255, 178, 56, 0.34)'
            : `rgba(255, 118, 22, ${(0.12 + heat * 0.14).toFixed(3)})`
        );
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(innerX - 10, beamTop - 70, 62, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const jawGrad = ctx.createLinearGradient(innerX - 38, 0, innerX, 0);
      jawGrad.addColorStop(0, '#141a24');
      jawGrad.addColorStop(0.55, '#252f3f');
      jawGrad.addColorStop(0.88, '#3f4c60');
      jawGrad.addColorStop(1, '#5d4a3a');

      ctx.fillStyle = jawGrad;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop);
      ctx.lineTo(innerX - 4, tipTop + 12);
      ctx.lineTo(innerX - 24, beamTop - 130);
      ctx.lineTo(innerX - 36, beamTop - 52);
      ctx.lineTo(innerX - 40, beamTop - 6);
      ctx.lineTo(innerX - 40, beamBot + 6);
      ctx.lineTo(innerX - 18, nibBot - 10);
      ctx.lineTo(innerX - 3, nibBot);
      ctx.lineTo(innerX, nibBot - 6);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = isHighlighted ? '#ffb547' : '#526278';
      ctx.lineWidth = isHighlighted ? 1.9 : 1.3;
      ctx.stroke();

      const liveMain = this.measurement ? this.measurement.live : null;
      const leftColor =
        liveMain && liveMain.leftContact === 'flush'
          ? '#3dff9e'
          : liveMain && liveMain.leftContact === 'clip'
            ? '#ff5238'
            : `rgba(255, ${(188 - heat * 62).toFixed(0)}, ${(100 - heat * 56).toFixed(0)}, ${(0.72 + heat * 0.28).toFixed(2)})`;
      ctx.strokeStyle = leftColor;
      ctx.lineWidth = liveMain && liveMain.leftContact !== 'open' ? 3.2 : 2.6;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop + 2);
      ctx.lineTo(innerX, nibBot - 7);
      ctx.stroke();

      ctx.fillStyle = 'rgba(10, 12, 18, 0.86)';
      ctx.fillRect(innerX - 35, beamTop + 3, 29, beamH - 6);
      ctx.strokeStyle = isHighlighted ? '#ffb547' : 'rgba(255, 140, 26, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(innerX - 34.5, beamTop + 3.5, 28, beamH - 7);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = isHighlighted ? '#ffe2a6' : '#ff9c2a';
      ctx.fillText('M', innerX - 20.5, beamTop + beamH * 0.5 + 0.5);

      ctx.fillStyle = '#ff9c2a';
      ctx.beginPath();
      ctx.moveTo(innerX, beamBot - 2);
      ctx.lineTo(innerX - 5, beamBot + 6);
      ctx.lineTo(innerX + 2, beamBot + 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = isHighlighted ? '#ffd485' : '#b87634';
      for (let gy = beamTop - 102; gy <= beamTop - 54; gy += 7) {
        ctx.fillRect(innerX - 34, gy, 8, 3);
      }

      this._drawLockScrew(ctx, innerX - 20, beamTop - 6, '#c88b45', '#ffbe5c');
    }

    _drawSecondaryJaw(ctx, innerX, beamTop, beamH, heat, isPrecision, rollerAngle, spanPx) {
      const beamBot = beamTop + beamH;
      const tipTop = beamTop - 208;
      const nibBot = beamBot + 46;
      const carriageRight = innerX + 76;
      const isHighlighted = this.hoveredTarget === 'secondary' || this.dragTarget === 'secondary';

      if (isHighlighted || heat > 0.65) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(innerX + 14, beamTop - 70, 6, innerX + 14, beamTop - 70, 66);
        g.addColorStop(
          0,
          isHighlighted
            ? 'rgba(34, 229, 255, 0.34)'
            : `rgba(255, 118, 22, ${(0.12 + heat * 0.14).toFixed(3)})`
        );
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(innerX + 14, beamTop - 70, 66, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const jawGrad = ctx.createLinearGradient(innerX, 0, innerX + 40, 0);
      jawGrad.addColorStop(0, '#5d4a3a');
      jawGrad.addColorStop(0.14, '#3f4c60');
      jawGrad.addColorStop(0.55, '#252f3f');
      jawGrad.addColorStop(1, '#141a24');

      ctx.fillStyle = jawGrad;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop);
      ctx.lineTo(innerX + 4, tipTop + 12);
      ctx.lineTo(innerX + 24, beamTop - 130);
      ctx.lineTo(innerX + 36, beamTop - 52);
      ctx.lineTo(innerX + 42, beamTop - 6);
      ctx.lineTo(carriageRight, beamTop - 6);
      ctx.lineTo(carriageRight, beamBot + 16);
      ctx.lineTo(innerX + 32, beamBot + 16);
      ctx.lineTo(innerX + 18, nibBot - 10);
      ctx.lineTo(innerX + 3, nibBot);
      ctx.lineTo(innerX, nibBot - 6);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = isHighlighted ? '#22e5ff' : '#526278';
      ctx.lineWidth = isHighlighted ? 1.9 : 1.3;
      ctx.stroke();

      const live = this.measurement ? this.measurement.live : null;
      const rightColor =
        live && live.rightContact === 'flush'
          ? '#3dff9e'
          : live && live.rightContact === 'clip'
            ? '#ff5238'
            : `rgba(255, ${(188 - heat * 62).toFixed(0)}, ${(100 - heat * 56).toFixed(0)}, ${(0.72 + heat * 0.28).toFixed(2)})`;
      ctx.strokeStyle = rightColor;
      ctx.lineWidth = live && live.rightContact !== 'open' ? 3.2 : 2.6;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop + 2);
      ctx.lineTo(innerX, nibBot - 7);
      ctx.stroke();

      ctx.fillStyle = isHighlighted ? '#67efff' : '#b87634';
      for (let gy = beamTop - 102; gy <= beamTop - 54; gy += 7) {
        ctx.fillRect(innerX + 26, gy, 8, 3);
      }

      this._drawLockScrew(ctx, innerX + 56, beamTop - 6, '#3b4a5e', '#22e5ff');

      const lcdX = innerX + 10;
      const lcdY = beamTop + 2;
      const lcdW = 60;
      const lcdH = 22;
      ctx.fillStyle = '#05080d';
      ctx.fillRect(lcdX, lcdY, lcdW, lcdH);
      ctx.strokeStyle = isPrecision
        ? '#22e5ff'
        : isHighlighted
          ? 'rgba(34, 229, 255, 0.8)'
          : 'rgba(255, 140, 26, 0.65)';
      ctx.lineWidth = 1;
      ctx.strokeRect(lcdX + 0.5, lcdY + 0.5, lcdW - 1, lcdH - 1);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = isPrecision ? '#67efff' : '#ffd88f';
      ctx.fillText(this.getMillimeters(spanPx).toFixed(2), lcdX + lcdW * 0.5, lcdY + lcdH * 0.5 + 0.5);

      const vnX = innerX + 8;
      const vnY = beamBot - 1;
      const vnW = 62;
      ctx.fillStyle = '#070b12';
      ctx.fillRect(vnX, vnY, vnW, 13);
      ctx.strokeStyle = 'rgba(34, 229, 255, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(vnX + 0.5, vnY + 0.5, vnW - 1, 12);

      const activeVsr = live ? live.vsrDivision : -1;
      for (let i = 0; i <= 10; i++) {
        const tx = vnX + 3 + (i / 10) * (vnW - 6);
        const major = i === 0 || i === 5 || i === 10;
        const coincident = i === activeVsr;
        ctx.strokeStyle = coincident
          ? '#ffffff'
          : major
            ? '#22e5ff'
            : 'rgba(103, 239, 255, 0.55)';
        ctx.lineWidth = coincident ? 2.0 : major ? 1.1 : 0.7;
        ctx.beginPath();
        ctx.moveTo(tx, vnY + 1);
        ctx.lineTo(tx, vnY + (coincident ? 11 : major ? 9 : 6));
        ctx.stroke();
      }

      this._drawThumbRoller(ctx, innerX + 54, beamBot + 22, 11, rollerAngle, isHighlighted);
    }

    _drawLockScrew(ctx, cx, baseY, bodyColor, highlightColor) {
      ctx.fillStyle = '#252f3f';
      ctx.fillRect(cx - 3, baseY - 6, 6, 7);
      ctx.fillStyle = bodyColor;
      ctx.fillRect(cx - 7, baseY - 14, 14, 9);
      ctx.fillStyle = highlightColor;
      ctx.fillRect(cx - 6, baseY - 14, 12, 1.5);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      for (let kx = cx - 4; kx <= cx + 4; kx += 4) {
        ctx.fillRect(kx, baseY - 12, 1.2, 6);
      }
    }

    _drawThumbRoller(ctx, cx, cy, r, angle, highlighted) {
      ctx.save();
      ctx.fillStyle = '#2b1b0e';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = highlighted ? '#22e5ff' : '#d49446';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.strokeStyle = highlighted ? '#67efff' : '#f2c179';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const a = angle + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 3.5, cy + Math.sin(a) * 3.5);
        ctx.lineTo(cx + Math.cos(a) * (r - 1.8), cy + Math.sin(a) * (r - 1.8));
        ctx.stroke();
      }

      ctx.fillStyle = '#141923';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  App.Caliper = Caliper;
})(window);
