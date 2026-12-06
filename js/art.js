/**
 * =========================================================================
 * 宣纸纹理与纯离线水墨山水画卷生成器 (js/art.js)
 * 暴露 window.GameArt，无 ES Module 依赖，支持 file:// 离线运行
 * =========================================================================
 */
window.GameArt = (() => {
  function buildXuanPaperTextures() {
    if (typeof document === 'undefined' || !document.createElement) return;
    const makeTile = (isNight) => {
      const size = 460;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext && c.getContext('2d');
      if (!ctx) return '';

      // 1. 基底颜色
      ctx.fillStyle = isNight ? '#141816' : '#F1EEE6';
      ctx.fillRect(0, 0, size, size);

      // 2. 湿墨水彩云纹斑块（多层可无缝拼接云斑）
      let seed = 1337;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      for (let i = 0; i < 42; i++) {
        const x = rnd() * size;
        const y = rnd() * size;
        const r = 34 + rnd() * 75;
        const warm = rnd() > 0.45;
        const alpha = isNight ? (0.03 + rnd() * 0.04) : (0.035 + rnd() * 0.055);
        const col = isNight
          ? (warm ? `rgba(52,64,56,${alpha})` : `rgba(10,12,11,${alpha})`)
          : (warm ? `rgba(198,186,162,${alpha})` : `rgba(255,253,248,${alpha * 1.4})`);
        const drawBlob = (bx, by) => {
          const g = ctx.createRadialGradient(bx, by, 2, bx, by, r);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fill();
        };
        drawBlob(x, y);
        if (x < r) drawBlob(x + size, y);
        if (x > size - r) drawBlob(x - size, y);
        if (y < r) drawBlob(x, y + size);
        if (y > size - r) drawBlob(x, y - size);
      }

      // 3. 精细像素宣纸颗粒噪点（清晰可见的手工纸纹理）
      const img = ctx.getImageData(0, 0, size, size);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const n = (rnd() - 0.5) * (isNight ? 16 : 22);
        d[i] = Math.max(0, Math.min(255, d[i] + n));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n * 0.96));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.88));
      }
      ctx.putImageData(img, 0, 0);

      // 4. 宣纸细桑麻植物纤维短丝（1100 根微观纤丝，模拟真实生宣质感）
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 1100; i++) {
        const fx = rnd() * size;
        const fy = rnd() * size;
        const len = 4 + rnd() * 14;
        const ang = rnd() * Math.PI * 2;
        const dark = rnd() > 0.4;
        ctx.strokeStyle = isNight
          ? (dark ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)')
          : (dark ? 'rgba(130,118,96,0.13)' : 'rgba(255,253,245,0.22)');
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo(
          fx + Math.cos(ang + 0.3) * len * 0.5,
          fy + Math.sin(ang + 0.3) * len * 0.5,
          fx + Math.cos(ang) * len,
          fy + Math.sin(ang) * len
        );
        ctx.stroke();
      }
      return c.toDataURL('image/png');
    };
    return { dayUrl: makeTile(false), nightUrl: makeTile(true) };
  }

  /* =========================================================================
     纯离线水墨山水画卷生成器：一次性在离屏 Canvas 绘制 1600×900 国画长卷
     融合：青绿烟雨峰峦、中腰云海、淡淡红日与飞雁、镜面水影、山亭渔舟与柳竹前枝
     ========================================================================= */
  function buildShanshuiBackdrop() {
    if (typeof document === 'undefined' || !document.createElement) return { dayUrl: '', nightUrl: '' };
    const W = 1600, H = 900;

    const makeScene = (isNight) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext && c.getContext('2d');
      if (!ctx) return '';

      const waterY = 586;
      const crestAt = (lobes, x) => {
        let h = 0;
        for (let i = 0; i < lobes.length; i++) {
          const dx = (x - lobes[i].cx) / lobes[i].w;
          h += lobes[i].h * Math.exp(-dx * dx);
        }
        if (h > 6) {
          h += Math.sin(x * 0.032) * 4.2 + Math.cos(x * 0.075) * 2.0;
        }
        return Math.max(0, h);
      };

      const drawRange = (lobes, baseY, rgb, topA, midA, opt = {}) => {
        const pts = [];
        let minY = baseY;
        for (let x = -10; x <= W + 10; x += 4) {
          const y = baseY - crestAt(lobes, x);
          if (y < minY) minY = y;
          pts.push([x, y]);
        }
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-10, baseY);
        for (let i = 0; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.lineTo(W + 10, baseY);
        ctx.closePath();

        const g = ctx.createLinearGradient(0, minY, 0, baseY);
        g.addColorStop(0, `rgba(${rgb}, ${topA})`);
        g.addColorStop(0.56, `rgba(${rgb}, ${midA})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.fill();

        // 山脊淡墨勾边 + 披麻/烟雨竖笔
        if (opt.contour) {
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
            else ctx.lineTo(pts[i][0], pts[i][1]);
          }
          ctx.strokeStyle = `rgba(${opt.contourRgb || rgb}, ${opt.contour})`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        if (opt.rainStrokes) {
          ctx.clip();
          for (let i = 0; i < opt.rainStrokes; i++) {
            const sx = (i * 173 + 47) % W;
            const sy = minY + ((i * 89) % Math.max(40, (baseY - minY) * 0.65));
            const sl = 42 + (i % 5) * 24;
            const sg = ctx.createLinearGradient(sx, sy, sx, sy + sl);
            sg.addColorStop(0, `rgba(${opt.contourRgb || rgb}, ${opt.rainAlpha || 0.12})`);
            sg.addColorStop(1, `rgba(${opt.contourRgb || rgb}, 0)`);
            ctx.strokeStyle = sg;
            ctx.lineWidth = 1 + (i % 3) * 0.45;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - 1.5, sy + sl);
            ctx.stroke();
          }
        }
        ctx.restore();

        // 水中倒影（呼应极简水墨画倒影与烟波）
        if (opt.reflect) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(-10, waterY);
          for (let i = 0; i < pts.length; i++) {
            const h = Math.max(0, baseY - pts[i][1]);
            ctx.lineTo(pts[i][0], waterY + h * 0.56);
          }
          ctx.lineTo(W + 10, waterY);
          ctx.closePath();
          const rg = ctx.createLinearGradient(0, waterY, 0, waterY + 195);
          rg.addColorStop(0, `rgba(${rgb}, ${opt.reflect})`);
          rg.addColorStop(0.62, `rgba(${rgb}, ${(opt.reflect * 0.45).toFixed(3)})`);
          rg.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = rg;
          ctx.fill();
          ctx.restore();
        }
      };

      // 1. 远天晓日 / 孤月（呼应团扇图4）
      if (!isNight) {
        const sunG = ctx.createRadialGradient(418, 254, 4, 418, 254, 62);
        sunG.addColorStop(0, 'rgba(198, 72, 54, 0.34)');
        sunG.addColorStop(0.55, 'rgba(198, 72, 54, 0.24)');
        sunG.addColorStop(0.72, 'rgba(198, 72, 54, 0.08)');
        sunG.addColorStop(1, 'rgba(198, 72, 54, 0)');
        ctx.fillStyle = sunG;
        ctx.beginPath();
        ctx.arc(418, 254, 62, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const moonG = ctx.createRadialGradient(1235, 168, 4, 1235, 168, 76);
        moonG.addColorStop(0, 'rgba(228, 238, 226, 0.28)');
        moonG.addColorStop(0.45, 'rgba(216, 230, 218, 0.14)');
        moonG.addColorStop(1, 'rgba(216, 230, 218, 0)');
        ctx.fillStyle = moonG;
        ctx.beginPath();
        ctx.arc(1235, 168, 76, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. 远山淡墨连绵（非对称构图：左侧低远疏淡留天光，右侧重峦渐起显主势）
      drawRange(
        [
          { cx: 95, w: 155, h: 118 },
          { cx: 295, w: 165, h: 168 },
          { cx: 525, w: 155, h: 95 },
          { cx: 790, w: 185, h: 72 },
          { cx: 1090, w: 170, h: 145 },
          { cx: 1320, w: 160, h: 258 },
          { cx: 1525, w: 145, h: 205 }
        ],
        548,
        isNight ? '154, 166, 158' : '53, 62, 58',
        isNight ? 0.22 : 0.24,
        isNight ? 0.09 : 0.11,
        { reflect: isNight ? 0.07 : 0.08 }
      );

      // 3. 中景没骨石绿微赭主山（严格左低右高非对称：左岸仅余缓坡矮丘，右侧崇山拔起）
      drawRange(
        [
          { cx: 135, w: 118, h: 116 },
          { cx: 290, w: 92, h: 68 },
          { cx: 1215, w: 76, h: 205 },
          { cx: 1378, w: 108, h: 392 },
          { cx: 1538, w: 92, h: 274 }
        ],
        568,
        isNight ? '106, 134, 120' : '72, 107, 94',
        isNight ? 0.30 : 0.30,
        isNight ? 0.14 : 0.14,
        {
          contour: isNight ? 0.15 : 0.19,
          contourRgb: isNight ? '186, 202, 192' : '43, 51, 47',
          rainStrokes: 48,
          rainAlpha: isNight ? 0.08 : 0.11,
          reflect: isNight ? 0.10 : 0.12
        }
      );

      // 4. 近景焦墨山腰与右岸崖壁（呼应前版青墨淡赭基调）
      drawRange(
        [
          { cx: 56, w: 98, h: 94 },
          { cx: 1420, w: 90, h: 178 },
          { cx: 1568, w: 102, h: 238 }
        ],
        586,
        isNight ? '24, 32, 28' : '28, 36, 32',
        isNight ? 0.44 : 0.32,
        isNight ? 0.20 : 0.14,
        {
          contour: isNight ? 0.16 : 0.20,
          rainStrokes: 20,
          rainAlpha: 0.09,
          reflect: isNight ? 0.09 : 0.10
        }
      );

      // 5. 山腰云海缭绕（白柔光云雾切断山脚，形成悬山飘渺感）
      const mistRgb = isNight ? '20, 25, 22' : '247, 245, 238';
      for (let i = 0; i < 24; i++) {
        const mx = (i / 23) * (W + 160) - 80;
        const my = 472 + Math.sin(i * 1.35) * 34 + (i % 3) * 14;
        const rx = 145 + (i % 4) * 55;
        const ry = 36 + (i % 3) * 14;
        ctx.save();
        ctx.translate(mx, my);
        ctx.scale(1, ry / rx);
        const cg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
        cg.addColorStop(0, `rgba(${mistRgb}, ${isNight ? 0.72 : 0.78})`);
        cg.addColorStop(0.55, `rgba(${mistRgb}, ${isNight ? 0.36 : 0.40})`);
        cg.addColorStop(1, `rgba(${mistRgb}, 0)`);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6. 开阔江面银灰水波（回归前版银墨江水色，干净留白不泛青刺眼）
      const riverG = ctx.createLinearGradient(0, waterY, 0, H);
      riverG.addColorStop(0, `rgba(${isNight ? '160, 174, 166' : '201, 205, 196'}, 0)`);
      riverG.addColorStop(0.45, `rgba(${isNight ? '130, 144, 136' : '201, 205, 196'}, ${isNight ? 0.07 : 0.16})`);
      riverG.addColorStop(1, `rgba(${isNight ? '106, 120, 112' : '166, 172, 162'}, ${isNight ? 0.12 : 0.24})`);
      ctx.fillStyle = riverG;
      ctx.fillRect(0, waterY, W, H - waterY);

      // 水波横向细纹
      ctx.strokeStyle = isNight ? 'rgba(204, 218, 208, 0.14)' : 'rgba(77, 85, 80, 0.18)';
      ctx.lineWidth = 1.1;
      for (let w = 0; w < 22; w++) {
        const wx = 120 + ((w * 241) % 1360);
        const wy = waterY + 26 + ((w * 37) % 250);
        const len = 36 + (w % 4) * 28;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + len * 0.5, wy - 1.8, wx + len, wy);
        ctx.stroke();
      }

      // 7. 远崖飞檐古亭（右岸峰肩，极简水墨轮廓）
      ctx.save();
      ctx.translate(1418, 396);
      ctx.fillStyle = isNight ? 'rgba(210, 222, 212, 0.34)' : 'rgba(26, 32, 29, 0.46)';
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-22, 0); ctx.quadraticCurveTo(0, -10, 22, 0);
      ctx.lineTo(14, 5); ctx.lineTo(-14, 5); ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-10, 5); ctx.lineTo(-10, 20);
      ctx.moveTo(10, 5); ctx.lineTo(10, 20);
      ctx.moveTo(-16, 20); ctx.lineTo(16, 20);
      ctx.stroke();
      ctx.restore();

      // 8. 天际飞雁（呼应图4）
      ctx.strokeStyle = isNight ? 'rgba(220, 232, 222, 0.34)' : 'rgba(32, 40, 36, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      [[1120, 148, 1], [1152, 134, 0.85], [1182, 152, 0.78], [1212, 166, 0.7], [1086, 168, 0.72]].forEach(([bx, by, sc]) => {
        ctx.beginPath();
        ctx.moveTo(bx - 8 * sc, by + 2 * sc);
        ctx.quadraticCurveTo(bx - 3 * sc, by - 4 * sc, bx, by + 1 * sc);
        ctx.quadraticCurveTo(bx + 3 * sc, by - 4 * sc, bx + 8 * sc, by + 2 * sc);
        ctx.stroke();
      });

      // 10. 前景右下苍柳疏枝（呼应图1 烟雨柳枝）
      ctx.save();
      ctx.strokeStyle = isNight ? 'rgba(202, 218, 206, 0.24)' : 'rgba(34, 48, 40, 0.36)';
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(1615, 868); ctx.quadraticCurveTo(1485, 795, 1368, 728);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      [[1495, 804, 1420, 742], [1455, 778, 1378, 772], [1422, 760, 1342, 712], [1545, 828, 1475, 765]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo((x1 + x2) * 0.5, y1 - 18, x2, y2);
        ctx.stroke();
      });
      ctx.restore();

      // 11. 中心阅读区柔化留白（使主界面文字与五×五舆图清晰透亮，山水自然环绕四周）
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.translate(W * 0.5, H * 0.48);
      ctx.scale(1, 0.58);
      const veil = ctx.createRadialGradient(0, 0, 110, 0, 0, 620);
      veil.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
      veil.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
      veil.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = veil;
      ctx.beginPath();
      ctx.arc(0, 0, 620, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      return c.toDataURL('image/png');
    };

    return { dayUrl: makeScene(false), nightUrl: makeScene(true) };
  }

  return { buildXuanPaperTextures, buildShanshuiBackdrop };
})();
