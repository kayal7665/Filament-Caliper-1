(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Symmetric precision caliper jaws mounted across the central vacuum chamber.
   * Controlled by keyboard (Arrow / WASD), mouse drag, and mouse wheel with Shift fine mode.
   */
  class Caliper {
    constructor(config, input) {
      this.config = config.caliper;
      this.palette = config.render;
      this.input = input || null;

      this.prevDragHalfDist = 0;
      this.hovered = false;
      this.active = false;

      this.reset();
    }

    reset() {
      this.gap = this.config.initialGap;
      this.prevGap = this.config.initialGap;
      this.targetGap = this.config.initialGap;
      this.hovered = false;
      this.active = false;
      this.prevDragHalfDist = 0;
    }

    clampGap(value) {
      return Math.max(this.config.minGap, Math.min(this.config.maxGap, value));
    }

    getMillimeters(gapValue) {
      const g = gapValue !== undefined ? gapValue : this.gap;
      return g * this.config.pxToMm;
    }

    /**
     * Check whether a logical pointer coordinate sits near the caliper jaw assembly.
     */
    isPointerOverJaws(lx, ly) {
      const cy = this.config.centerY;
      const half = this.gap * 0.5;
      const leftJawX = this.config.centerX - half;
      const rightJawX = this.config.centerX + half;
      const withinY = Math.abs(ly - cy) <= 78;
      if (!withinY) {
        return false;
      }
      const nearLeft = lx >= leftJawX - 36 && lx <= leftJawX + 16;
      const nearRight = lx >= rightJawX - 16 && lx <= rightJawX + 36;
      return nearLeft || nearRight;
    }

    update(dt) {
      this.prevGap = this.gap;

      if (this.input) {
        this.input.tick(dt);

        const precision = this.input.isPrecision();
        const scale = precision ? this.config.fineMultiplier : 1;
        const ptr = this.input.pointer;

        // 1. Mouse / pointer drag control (incremental symmetric drag around center)
        if (ptr.dragging) {
          const halfDist = Math.abs(ptr.x - this.config.centerX);
          if (this.input.consumeDragJustStarted()) {
            // If clicking away from the jaw grips, snap target smoothly toward click position
            if (!this.isPointerOverJaws(ptr.x, ptr.y)) {
              this.targetGap = this.clampGap(halfDist * 2);
            }
            this.prevDragHalfDist = halfDist;
          } else {
            const deltaHalf = halfDist - this.prevDragHalfDist;
            this.prevDragHalfDist = halfDist;
            this.targetGap = this.clampGap(this.targetGap + deltaHalf * 2 * scale);
          }
          this.active = true;
        } else {
          this.active = false;
        }

        // 2. Mouse wheel incremental adjustment
        const wheel = this.input.consumeWheelDelta();
        if (wheel !== 0) {
          this.targetGap = this.clampGap(
            this.targetGap + wheel * this.config.wheelStep * scale
          );
        }

        // 3. Keyboard hold adjustment (Arrow / WASD)
        const dir = this.input.getApertureDirection();
        if (dir !== 0) {
          this.targetGap = this.clampGap(
            this.targetGap + dir * this.config.keyboardSpeed * scale * dt
          );
          this.active = true;
        }

        // Update hover state and canvas cursor hint
        this.hovered = ptr.inside && this.isPointerOverJaws(ptr.x, ptr.y);
        if (ptr.dragging) {
          this.input.setCursor('grabbing');
        } else if (this.hovered) {
          this.input.setCursor('ew-resize');
        } else {
          this.input.setCursor('default');
        }
      }

      // Smooth damped response (fast during direct drag, crisp settle on release)
      const smoothing = this.input && this.input.pointer.dragging
        ? this.config.dragResponsiveness
        : this.config.smoothResponsiveness;
      const blend = 1 - Math.exp(-smoothing * dt);
      this.gap += (this.targetGap - this.gap) * blend;

      if (Math.abs(this.targetGap - this.gap) < 0.05) {
        this.gap = this.targetGap;
      }
    }

    render(ctx, alpha) {
      const cx = this.config.centerX;
      const cy = this.config.centerY;
      const smoothGap = this.prevGap + (this.gap - this.prevGap) * alpha;
      const half = smoothGap * 0.5;
      const leftX = cx - half;
      const rightX = cx + half;

      const isPrecision = this.input ? this.input.isPrecision() : false;
      const heat = 1 - (smoothGap - this.config.minGap) / (this.config.maxGap - this.config.minGap);

      this._drawVernierRail(ctx, cx, cy, leftX, rightX, isPrecision);
      this._drawMeasurementLasers(ctx, leftX, rightX, cy, heat);
      this._drawJaw(ctx, leftX, cy, -1, heat);
      this._drawJaw(ctx, rightX, cy, 1, heat);
      this._drawReadoutBadge(ctx, cx, cy + 74, smoothGap, isPrecision, heat);
    }

    _drawVernierRail(ctx, cx, cy, leftX, rightX, isPrecision) {
      const railHalfW = this.config.maxGap * 0.5 + 34;
      const railY = cy - 4;

      // Recessed dark steel measurement rail spanning behind the jaws
      ctx.fillStyle = 'rgba(7, 10, 16, 0.72)';
      ctx.fillRect(cx - railHalfW, railY - 6, railHalfW * 2, 12);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - railHalfW + 0.5, railY - 5.5, railHalfW * 2 - 1, 11);

      // Highlighted active span between jaws
      ctx.fillStyle = isPrecision
        ? 'rgba(34, 229, 255, 0.22)'
        : 'rgba(255, 140, 26, 0.2)';
      ctx.fillRect(leftX, railY - 4, rightX - leftX, 8);

      // Graduated millimeter scale ticks symmetric from center
      const step = 8;
      for (let d = 0; d <= this.config.maxGap * 0.5 + 16; d += step) {
        const isMajor = d % 32 === 0;
        const tickH = isMajor ? 8 : 4;
        ctx.strokeStyle = isMajor
          ? 'rgba(255, 200, 130, 0.65)'
          : 'rgba(148, 163, 184, 0.34)';
        ctx.lineWidth = isMajor ? 1.2 : 0.8;

        ctx.beginPath();
        ctx.moveTo(cx + d, railY - tickH * 0.5);
        ctx.lineTo(cx + d, railY + tickH * 0.5);
        if (d > 0) {
          ctx.moveTo(cx - d, railY - tickH * 0.5);
          ctx.lineTo(cx - d, railY + tickH * 0.5);
        }
        ctx.stroke();
      }
    }

    _drawMeasurementLasers(ctx, leftX, rightX, cy, heat) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.2;

      const beamColor =
        heat > 0.72
          ? 'rgba(255, 128, 28, 0.58)'
          : 'rgba(34, 229, 255, 0.44)';
      ctx.strokeStyle = beamColor;

      ctx.beginPath();
      ctx.moveTo(leftX, cy - 110);
      ctx.lineTo(leftX, cy + 110);
      ctx.moveTo(rightX, cy - 110);
      ctx.lineTo(rightX, cy + 110);
      ctx.stroke();
      ctx.restore();
    }

    _drawJaw(ctx, innerX, cy, side, heat) {
      // side: -1 = left jaw (extends leftward), +1 = right jaw (extends rightward)
      const armW = 26;
      const jawH = 128;
      const topY = cy - jawH * 0.5;
      const outerX = innerX + side * armW;
      const tipYTop = topY + 26;
      const tipYBot = topY + jawH - 26;

      // Soft ambient glow behind active/hovered jaw
      if (this.hovered || this.active || heat > 0.65) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gx = innerX + side * 8;
        const glowColor =
          heat > 0.72 && !this.hovered
            ? `rgba(255, 120, 20, ${(0.14 + heat * 0.16).toFixed(3)})`
            : this.active
              ? 'rgba(34, 229, 255, 0.24)'
              : 'rgba(34, 229, 255, 0.14)';
        const glow = ctx.createRadialGradient(gx, cy, 4, gx, cy, 46);
        glow.addColorStop(0, glowColor);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(gx, cy, 46, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Machined gunmetal jaw body with beveled inner measurement edge
      const bodyGrad = ctx.createLinearGradient(innerX, 0, outerX, 0);
      bodyGrad.addColorStop(0, '#3a4658');
      bodyGrad.addColorStop(0.25, '#202835');
      bodyGrad.addColorStop(0.75, '#131922');
      bodyGrad.addColorStop(1, '#2c3747');

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(innerX, tipYTop);
      ctx.lineTo(innerX + side * 8, topY);
      ctx.lineTo(outerX, topY + 6);
      ctx.lineTo(outerX, topY + jawH - 6);
      ctx.lineTo(innerX + side * 8, topY + jawH);
      ctx.lineTo(innerX, tipYBot);
      ctx.closePath();
      ctx.fill();

      // Outer structural bevel border
      ctx.strokeStyle = this.hovered || this.active ? '#22e5ff' : '#4a5a70';
      ctx.lineWidth = this.hovered || this.active ? 1.8 : 1.4;
      ctx.stroke();

      // Inner incandescent heat-lit measurement edge facing the tungsten filament
      ctx.strokeStyle = `rgba(255, ${(175 - heat * 55).toFixed(0)}, ${(90 - heat * 50).toFixed(0)}, ${(0.62 + heat * 0.36).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(innerX, tipYTop + 2);
      ctx.lineTo(innerX, tipYBot - 2);
      ctx.stroke();

      // Brass/knurled thumb grip ridges on outer side inviting mouse drag
      const gripX = innerX + side * 14;
      ctx.fillStyle = this.active || this.hovered ? '#22e5ff' : '#b87a38';
      for (let gy = cy - 18; gy <= cy + 18; gy += 6) {
        ctx.fillRect(side === -1 ? gripX - 6 : gripX, gy - 1.5, 6, 3);
      }

      // Corner mounting rivets
      ctx.fillStyle = '#090d14';
      ctx.beginPath();
      ctx.arc(innerX + side * 16, topY + 20, 2.2, 0, Math.PI * 2);
      ctx.arc(innerX + side * 16, topY + jawH - 20, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(innerX + side * 16, topY + 20, 1.4, 0, Math.PI * 2);
      ctx.arc(innerX + side * 16, topY + jawH - 20, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawReadoutBadge(ctx, cx, y, smoothGap, isPrecision, heat) {
      const mm = this.getMillimeters(smoothGap).toFixed(2);
      const source = this.input ? this.input.activeSource.toUpperCase() : 'IDLE';
      const w = 166;
      const h = 30;
      const x = cx - w * 0.5;

      ctx.fillStyle = 'rgba(6, 9, 14, 0.86)';
      ctx.strokeStyle = isPrecision
        ? 'rgba(34, 229, 255, 0.65)'
        : heat > 0.72
          ? 'rgba(255, 110, 20, 0.75)'
          : 'rgba(255, 140, 26, 0.48)';
      ctx.lineWidth = 1.2;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      // Value readout
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = isPrecision ? '#67efff' : '#ffd485';
      ctx.fillText(`${mm} mm`, x + 10, y + h * 0.5 + 0.5);

      // Mode / source pill on right side
      ctx.textAlign = 'right';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = isPrecision ? '#22e5ff' : 'rgba(148, 163, 184, 0.78)';
      const badge = isPrecision ? 'FINE' : source === 'IDLE' ? 'READY' : source;
      ctx.fillText(badge, x + w - 10, y + h * 0.5 + 0.5);
    }
  }

  App.Caliper = Caliper;
})(window);
