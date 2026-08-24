import { useEffect, useRef } from "react";

export default function BackgroundCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Theme-aware palette. isDark is re-read on every frame's cheap check,
    // plus refreshed instantly on toggle via the resqnet-theme-change event.
    let isDark = document.documentElement.classList.contains("dark");
    const handleThemeChange = (e) => {
      isDark = e.detail?.theme === "dark";
    };
    window.addEventListener("resqnet-theme-change", handleThemeChange);

    const palette = () =>
      isDark
        ? {
            base: "#0b1120",
            baseFadeOut: "rgba(11, 17, 32, 0)",
            grid: "rgba(148, 163, 184, 0.10)",
            cross: "rgba(228, 118, 58, 0.28)",
            radarRing: "rgba(228, 118, 58, 0.10)",
            radarSweepStart: "rgba(228, 118, 58, 0.10)",
            radarSweepMid: "rgba(228, 118, 58, 0)",
            hubNode: (a) => `rgba(228, 118, 58, ${a})`,
            regularNode: (a) => `rgba(148, 163, 184, ${a})`,
            hubLine: (a) => `rgba(228, 118, 58, ${a})`,
            regularLine: (a) => `rgba(100, 116, 139, ${a})`,
            mouseRing: "rgba(228, 118, 58, 0.45)",
            orbs: [
              { color: "rgba(228, 118, 58, 0.07)" },
              { color: "rgba(37, 99, 235, 0.06)" },
              { color: "rgba(16, 185, 129, 0.05)" },
            ],
          }
        : {
            base: "#f8fafc",
            baseFadeOut: "rgba(248, 250, 252, 0)",
            grid: "rgba(148, 163, 184, 0.14)",
            cross: "rgba(228, 118, 58, 0.22)",
            radarRing: "rgba(228, 118, 58, 0.07)",
            radarSweepStart: "rgba(228, 118, 58, 0.06)",
            radarSweepMid: "rgba(228, 118, 58, 0)",
            hubNode: (a) => `rgba(228, 118, 58, ${a})`,
            regularNode: (a) => `rgba(100, 116, 139, ${a})`,
            hubLine: (a) => `rgba(228, 118, 58, ${a})`,
            regularLine: (a) => `rgba(148, 163, 184, ${a})`,
            mouseRing: "rgba(228, 118, 58, 0.35)",
            orbs: [
              { color: "rgba(228, 118, 58, 0.045)" },
              { color: "rgba(37, 99, 235, 0.04)" },
              { color: "rgba(16, 185, 129, 0.035)" },
            ],
          };

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      initNodes();
    };
    window.addEventListener("resize", handleResize);

    // Mouse tracking for interactive repulsion/illumination
    const mouse = {
      x: width * 0.5,
      y: height * 0.4,
      radius: 180,
      active: false,
    };

    const handleMouseMove = (e) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    };

    const handleMouseLeave = () => {
      mouse.active = false;
      mouse.x = width * 0.5;
      mouse.y = height * 0.4;
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseleave", handleMouseLeave);

    // Dynamic Nodes / Particles
    let nodes = [];

    function initNodes() {
      nodes = [];
      const count = Math.min(Math.floor((width * height) / 14000), 75);
      for (let i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.45,
          vy: (Math.random() - 0.5) * 0.45,
          radius: Math.random() * 2 + 1.2,
          baseAlpha: Math.random() * 0.4 + 0.2,
          pulseSpeed: 0.02 + Math.random() * 0.03,
          pulsePhase: Math.random() * Math.PI * 2,
          isHub: Math.random() > 0.85,
        });
      }
    }
    initNodes();

    // Radar scan angle
    let radarAngle = 0;

    // Ambient floating glow orbs; each carries position/motion, color comes
    // from the live palette so it flips instantly with the theme.
    const orbs = [
      { x: width * 0.15, y: height * 0.25, vx: 0.2, vy: 0.15, r: 280 },
      { x: width * 0.85, y: height * 0.65, vx: -0.15, vy: -0.2, r: 320 },
      { x: width * 0.5, y: height * 0.85, vx: 0.1, vy: -0.1, r: 240 },
    ];

    const render = () => {
      const p = palette();

      // Base background
      ctx.fillStyle = p.base;
      ctx.fillRect(0, 0, width, height);

      // 1. Draw glowing ambient orbs
      orbs.forEach((orb, idx) => {
        orb.x += orb.vx;
        orb.y += orb.vy;
        if (orb.x < -100 || orb.x > width + 100) orb.vx *= -1;
        if (orb.y < -100 || orb.y > height + 100) orb.vy *= -1;

        const grad = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
        grad.addColorStop(0, p.orbs[idx].color);
        grad.addColorStop(1, p.baseFadeOut);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // 2. Draw subtle tactical grid & crosshairs
      ctx.strokeStyle = p.grid;
      ctx.lineWidth = 1;
      const gridSize = 64;
      const startX = 0;
      const startY = 0;

      ctx.beginPath();
      for (let x = startX; x < width; x += gridSize) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = startY; y < height; y += gridSize) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Crosshairs at grid intersections (selective)
      ctx.strokeStyle = p.cross;
      const crossStep = gridSize * 4;
      for (let x = crossStep; x < width; x += crossStep) {
        for (let y = crossStep; y < height; y += crossStep) {
          ctx.beginPath();
          ctx.moveTo(x - 4, y);
          ctx.lineTo(x + 4, y);
          ctx.moveTo(x, y - 4);
          ctx.lineTo(x, y + 4);
          ctx.stroke();
        }
      }

      // 3. Draw Radar Sweep rings around center
      radarAngle += 0.008;
      const centerX = width * 0.5;
      const centerY = height * 0.45;
      const maxRadarRadius = Math.min(width, height) * 0.48;

      ctx.save();
      ctx.strokeStyle = p.radarRing;
      ctx.lineWidth = 1.2;
      [0.3, 0.6, 0.9].forEach((scale) => {
        ctx.beginPath();
        ctx.arc(centerX, centerY, maxRadarRadius * scale, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Radar rotating beam sweep
      const sweepGrad = ctx.createConicGradient(radarAngle, centerX, centerY);
      sweepGrad.addColorStop(0, p.radarSweepStart);
      sweepGrad.addColorStop(0.12, p.radarSweepMid);
      sweepGrad.addColorStop(1, p.radarSweepMid);
      ctx.fillStyle = sweepGrad;
      ctx.beginPath();
      ctx.arc(centerX, centerY, maxRadarRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4. Update and connect node particles (Mesh Network)
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];

        // Move
        node.x += node.vx;
        node.y += node.vy;

        // Bounce from walls
        if (node.x < 0 || node.x > width) node.vx *= -1;
        if (node.y < 0 || node.y > height) node.vy *= -1;

        // Mouse repulsion / attraction
        const dx = mouse.x - node.x;
        const dy = mouse.y - node.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < mouse.radius) {
          const force = (1 - dist / mouse.radius) * 1.5;
          node.x -= (dx / dist) * force;
          node.y -= (dy / dist) * force;
        }

        // Draw node
        node.pulsePhase += node.pulseSpeed;
        const alphaPulse = node.baseAlpha + Math.sin(node.pulsePhase) * 0.15;

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.isHub ? node.radius * 1.6 : node.radius, 0, Math.PI * 2);

        if (node.isHub) {
          ctx.fillStyle = p.hubNode(Math.min(1, alphaPulse + 0.4));
          ctx.shadowColor = "rgba(228, 118, 58, 0.4)";
          ctx.shadowBlur = 6;
        } else {
          ctx.fillStyle = p.regularNode(Math.max(0.2, alphaPulse * 0.7));
          ctx.shadowBlur = 0;
        }
        ctx.fill();
        ctx.shadowBlur = 0;

        // Draw connections
        for (let j = i + 1; j < nodes.length; j++) {
          const nodeB = nodes[j];
          const ndx = node.x - nodeB.x;
          const ndy = node.y - nodeB.y;
          const nDist = Math.sqrt(ndx * ndx + ndy * ndy);

          const maxDist = node.isHub || nodeB.isHub ? 140 : 100;
          if (nDist < maxDist) {
            const lineAlpha = (1 - nDist / maxDist) * 0.25;
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(nodeB.x, nodeB.y);

            if (node.isHub || nodeB.isHub) {
              ctx.strokeStyle = p.hubLine(lineAlpha * 1.5);
              ctx.lineWidth = 1.1;
            } else {
              ctx.strokeStyle = p.regularLine(lineAlpha);
              ctx.lineWidth = 0.7;
            }
            ctx.stroke();
          }
        }
      }

      // 5. Draw mouse proximity highlight ring
      if (mouse.active) {
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 42, 0, Math.PI * 2);
        ctx.strokeStyle = p.mouseRing;
        ctx.setLineDash([3, 5]);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseleave", handleMouseLeave);
      window.removeEventListener("resqnet-theme-change", handleThemeChange);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-0"
      style={{ opacity: 0.95 }}
    />
  );
}
