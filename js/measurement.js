(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Real-time Vernier Measurement System.
   * Computes exact Main Scale Reading (MSR), Vernier Scale Reading (VSR), coincidence division,
   * jaw-to-part geometric contact state, signed error against ground-truth specimen width,
   * tolerance grading, scoring, and history logging.
   */
  class MeasurementSystem {
    constructor(config, caliper, partManager) {
      this.config = config.measurement;
      this.caliper = caliper;
      this.parts = partManager;
      this.reset();
    }

    reset() {
      this.score = 0;
      this.streak = 0;
      this.bestStreak = 0;
      this.totalCount = 0;
      this.passCount = 0;
      this.totalAbsErrorMm = 0;
      this.history = [];
      this.feedback = null; // { grade, label, measuredMm, trueMm, errorMm, points, timer, color }

      // Live frame telemetry
      this.live = {
        measuredMm: 0,
        msrMm: 0,
        vsrDivision: 0,
        trueWidthMm: 0,
        errorMm: 0,
        absErrorMm: 0,
        leftGapPx: 0,
        rightGapPx: 0,
        leftContact: 'open', // 'open' | 'flush' | 'clip'
        rightContact: 'open',
        verticalAligned: true,
        status: 'OPEN', // 'OPEN' | 'CONTACT' | 'CLIP' | 'ALIGN' | 'INCOMING'
      };
    }

    /**
     * Evaluate exact vernier readings and geometric contact against the incoming part.
     */
    update(dt) {
      if (this.feedback) {
        this.feedback.timer -= dt;
        if (this.feedback.timer <= 0) {
          this.feedback = null;
        }
      }

      if (!this.caliper || !this.parts || !this.parts.current) {
        return;
      }

      const part = this.parts.current;
      const bounds = this.parts.getBounds(part);
      const beamTop = this.caliper.beamY - this.caliper.config.beamHeight * 0.5;
      const bladeTop = beamTop - 208;
      const bladeBot = beamTop;

      // Real vernier breakdown of caliper jaw separation
      const measuredMm = this.caliper.getMillimeters();
      const msrMm = Math.floor(measuredMm + 1e-6);
      const frac = Math.max(0, measuredMm - msrMm);
      const vsrDivision = Math.min(9, Math.round(frac * 10) % 10);

      // Vertical blade overlap check
      const verticalAligned = bladeTop <= bounds.bottom - 12 && bladeBot >= bounds.top + 12;

      // Signed clearances on left & right faces (+ = daylight gap, - = jaw clipping into part)
      const leftGapPx = bounds.left - this.caliper.mainX;
      const rightGapPx = this.caliper.secondaryX - bounds.right;

      const flushTol = this.config.contactTolerancePx;
      const classifySide = (gapPx) => {
        if (gapPx < -flushTol) return 'clip';
        if (Math.abs(gapPx) <= flushTol) return 'flush';
        return 'open';
      };

      const leftContact = verticalAligned ? classifySide(leftGapPx) : 'open';
      const rightContact = verticalAligned ? classifySide(rightGapPx) : 'open';

      const errorMm = measuredMm - part.trueWidthMm;
      const absErrorMm = Math.abs(errorMm);

      let status = 'OPEN';
      if (part.state === 'entering') {
        status = 'INCOMING';
      } else if (!verticalAligned) {
        status = 'ALIGN';
      } else if (leftContact === 'clip' || rightContact === 'clip') {
        status = 'CLIP';
      } else if (leftContact === 'flush' && rightContact === 'flush') {
        status = 'CONTACT';
      } else if (absErrorMm <= this.config.passToleranceMm) {
        status = 'NEAR';
      }

      this.live = {
        measuredMm,
        msrMm,
        vsrDivision,
        trueWidthMm: part.trueWidthMm,
        errorMm,
        absErrorMm,
        leftGapPx,
        rightGapPx,
        leftContact,
        rightContact,
        verticalAligned,
        status,
      };
    }

    /**
     * Commit / log the current vernier measurement for the active incoming part.
     * Grades exact accuracy, updates score/streak/metrics, and releases the next part.
     */
    commitMeasurement() {
      if (!this.parts || !this.parts.current) {
        return null;
      }

      const part = this.parts.current;
      const { measuredMm, msrMm, vsrDivision, errorMm, absErrorMm, verticalAligned, leftContact, rightContact } =
        this.live;

      let grade = 'OUT OF SPEC';
      let color = '#ff5d3d';
      let points = 0;

      const clipping = leftContact === 'clip' || rightContact === 'clip';
      if (!verticalAligned) {
        grade = 'MISALIGNED';
        color = '#ff5d3d';
        this.streak = 0;
      } else if (clipping && absErrorMm > this.config.passToleranceMm) {
        grade = 'JAW CLIP';
        color = '#ff5d3d';
        this.streak = 0;
      } else if (absErrorMm <= this.config.perfectToleranceMm) {
        grade = 'PERFECT';
        color = '#3dff9e';
        this.streak += 1;
        this.passCount += 1;
        points = 100 + Math.min(100, (this.streak - 1) * 15);
      } else if (absErrorMm <= this.config.passToleranceMm) {
        grade = 'PASS';
        color = '#22e5ff';
        this.streak += 1;
        this.passCount += 1;
        points = 60 + Math.min(60, (this.streak - 1) * 10);
      } else if (absErrorMm <= this.config.marginalToleranceMm) {
        grade = 'MARGINAL';
        color = '#ff9c2a';
        this.streak = 0;
        this.passCount += 1;
        points = 30;
      } else {
        grade = errorMm > 0 ? 'TOO WIDE' : 'TOO TIGHT';
        color = '#ff5d3d';
        this.streak = 0;
      }

      this.score += points;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.totalCount += 1;
      this.totalAbsErrorMm += absErrorMm;

      const record = {
        id: part.id,
        label: part.label,
        trueWidthMm: part.trueWidthMm,
        measuredMm: Number(measuredMm.toFixed(2)),
        msrMm,
        vsrDivision,
        errorMm: Number(errorMm.toFixed(2)),
        absErrorMm: Number(absErrorMm.toFixed(2)),
        grade,
        points,
        color,
      };

      this.history.unshift(record);
      if (this.history.length > 6) {
        this.history.pop();
      }

      this.feedback = {
        ...record,
        timer: 1.85,
        duration: 1.85,
      };

      this.parts.releaseCurrent(grade);
      return record;
    }

    getAverageErrorMm() {
      if (this.totalCount === 0) return 0;
      return this.totalAbsErrorMm / this.totalCount;
    }

    /**
     * Draw compact tungsten-glow inspection card (top-left), bottom-center metrology dock
     * with clickable LOG button, and transient measurement result toast.
     */
    renderHUD(ctx, logicalWidth, logButtonHovered) {
      this._drawPartCard(ctx, 26, 24);
      this._drawBottomDock(ctx, logicalWidth * 0.5, 632, logButtonHovered);
      if (this.feedback) {
        this._drawFeedbackToast(ctx, logicalWidth * 0.5, 198, this.feedback);
      }
    }

    /**
     * Returns logical rect of the interactive LOG [ENTER] button in the bottom dock.
     */
    getLogButtonRect(logicalWidth) {
      const dockW = 540;
      const dockX = logicalWidth * 0.5 - dockW * 0.5;
      const dockY = 632;
      return {
        x: dockX + dockW - 118,
        y: dockY + 10,
        w: 106,
        h: 36,
      };
    }

    _drawPartCard(ctx, x, y) {
      const part = this.parts ? this.parts.current : null;
      const w = 238;
      const h = 92;

      ctx.fillStyle = 'rgba(6, 9, 14, 0.84)';
      ctx.strokeStyle = 'rgba(255, 140, 26, 0.45)';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.fillStyle = '#ff8c1a';
      ctx.fillRect(x, y, w, 2);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = '#ffd485';
      ctx.fillText(part ? `SPECIMEN ${part.id}` : 'NO SPECIMEN', x + 10, y + 9);

      // Status pill top-right
      const statusColors = {
        OPEN: '#8a94a6',
        INCOMING: '#22e5ff',
        NEAR: '#ffbe5c',
        CONTACT: '#3dff9e',
        CLIP: '#ff5d3d',
        ALIGN: '#ff9c2a',
      };
      ctx.textAlign = 'right';
      ctx.fillStyle = statusColors[this.live.status] || '#ffd485';
      ctx.fillText(this.live.status, x + w - 10, y + 9);

      ctx.textAlign = 'left';
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#f5ede0';
      ctx.fillText(part ? part.label : 'STANDBY', x + 10, y + 26);

      // Main & Vernier live breakdown
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('MSR', x + 10, y + 48);
      ctx.fillStyle = '#ffd88f';
      ctx.fillText(`${this.live.msrMm}.0 mm`, x + 44, y + 48);

      ctx.fillStyle = '#94a3b8';
      ctx.fillText('VSR', x + 126, y + 48);
      ctx.fillStyle = '#22e5ff';
      ctx.fillText(`0.${this.live.vsrDivision} mm`, x + 160, y + 48);

      // Contact indicators for Main (L) and Secondary (R) jaws
      const sideColor = (s) =>
        s === 'flush' ? '#3dff9e' : s === 'clip' ? '#ff5d3d' : '#475569';
      ctx.fillStyle = sideColor(this.live.leftContact);
      ctx.fillRect(x + 10, y + 71, 8, 8);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText('MAIN JAW', x + 23, y + 70);

      ctx.fillStyle = sideColor(this.live.rightContact);
      ctx.fillRect(x + 114, y + 71, 8, 8);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('SEC JAW', x + 127, y + 70);
    }

    _drawBottomDock(ctx, cx, y, hovered) {
      const dockW = 540;
      const dockH = 56;
      const x = cx - dockW * 0.5;

      ctx.fillStyle = 'rgba(6, 9, 14, 0.9)';
      ctx.strokeStyle = 'rgba(255, 140, 26, 0.42)';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, dockW, dockH);
      ctx.strokeRect(x + 0.5, y + 0.5, dockW - 1, dockH - 1);

      const cols = [
        ['WIDTH', `${this.live.measuredMm.toFixed(2)} mm`, '#ffd88f', x + 16],
        ['SCORE', `${this.score}`, '#22e5ff', x + 142],
        ['STREAK', `${this.streak}`, this.streak > 0 ? '#3dff9e' : '#94a3b8', x + 228],
        ['LOGGED', `${this.totalCount}`, '#f5ede0', x + 312],
      ];

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (let i = 0; i < cols.length; i++) {
        const [label, val, color, colX] = cols[i];
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.fillText(label, colX, y + 11);

        ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = color;
        ctx.fillText(val, colX, y + 26);
      }

      // Interactive LOG [ENTER] button
      const btn = {
        x: x + dockW - 118,
        y: y + 10,
        w: 106,
        h: 36,
      };
      const readyGlow = this.live.status === 'CONTACT';
      ctx.fillStyle = hovered
        ? 'rgba(255, 148, 36, 0.38)'
        : readyGlow
          ? 'rgba(61, 255, 158, 0.22)'
          : 'rgba(255, 140, 26, 0.16)';
      ctx.strokeStyle = hovered
        ? '#ffd485'
        : readyGlow
          ? '#3dff9e'
          : '#ff8c1a';
      ctx.lineWidth = hovered || readyGlow ? 1.6 : 1.1;
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeRect(btn.x + 0.5, btn.y + 0.5, btn.w - 1, btn.h - 1);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = hovered ? '#fff3d1' : readyGlow ? '#6dffb7' : '#ffd485';
      ctx.fillText('LOG [↵]', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 0.5);
    }

    _drawFeedbackToast(ctx, cx, y, fb) {
      const progress = Math.max(0, Math.min(1, fb.timer / fb.duration));
      const alpha = progress < 0.25 ? progress / 0.25 : 1;
      const lift = (1 - progress) * 14;
      const sign = fb.errorMm >= 0 ? '+' : '';
      const msg = `${fb.grade}  •  ${fb.measuredMm.toFixed(2)} / ${fb.trueWidthMm.toFixed(2)} mm (${sign}${fb.errorMm.toFixed(2)})`;

      const w = 360;
      const h = 30;
      const x = cx - w * 0.5;
      const ty = y - lift;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(6, 9, 14, 0.92)';
      ctx.strokeStyle = fb.color;
      ctx.lineWidth = 1.4;
      ctx.fillRect(x, ty, w, h);
      ctx.strokeRect(x + 0.5, ty + 0.5, w - 1, h - 1);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = fb.color;
      ctx.fillText(msg, cx, ty + h * 0.5 + 0.5);
      ctx.restore();
    }
  }

  App.MeasurementSystem = MeasurementSystem;
})(window);
