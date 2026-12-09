(function () {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Keep footer year current
  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // 1. Live rotating highlight across ethnic wear collection pills
  const pillList = document.getElementById('collection-pills');
  if (pillList) {
    const pills = Array.from(pillList.querySelectorAll('.pill'));
    let activeIndex = 0;
    let cycleTimer = null;

    const setActive = (idx) => {
      pills.forEach((p, i) => p.classList.toggle('is-active', i === idx));
      activeIndex = idx;
    };

    const startCycle = () => {
      if (prefersReducedMotion || pills.length === 0) return;
      clearInterval(cycleTimer);
      cycleTimer = setInterval(() => {
        setActive((activeIndex + 1) % pills.length);
      }, 2400);
    };

    pills.forEach((pill, idx) => {
      pill.addEventListener('mouseenter', () => {
        clearInterval(cycleTimer);
        setActive(idx);
      });
      pill.addEventListener('mouseleave', startCycle);
      pill.addEventListener('click', () => {
        setActive(idx);
        startCycle();
      });
    });

    startCycle();
  }

  // 2. Subtle interactive sunbeam & gentle card tilt on pointer devices
  const sunbeam = document.getElementById('sunbeam');
  const heroCard = document.getElementById('hero-card');
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (!prefersReducedMotion && canHover && sunbeam && heroCard) {
    window.addEventListener('pointermove', (e) => {
      const rx = (e.clientX / window.innerWidth) * 100;
      const ry = (e.clientY / window.innerHeight) * 100;
      sunbeam.style.setProperty('--mx', `${rx.toFixed(1)}%`);
      sunbeam.style.setProperty('--my', `${ry.toFixed(1)}%`);

      const tiltX = ((e.clientY / window.innerHeight) - 0.5) * -4.5;
      const tiltY = ((e.clientX / window.innerWidth) - 0.5) * 4.5;
      heroCard.style.transform = `perspective(1100px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
      sunbeam.style.setProperty('--mx', '50%');
      sunbeam.style.setProperty('--my', '42%');
      heroCard.style.transform = 'perspective(1100px) rotateX(0deg) rotateY(0deg)';
    });
  }

  // 3. Floating Golden Zari Sparkle Canvas
  const canvas = document.getElementById('zari-canvas');
  if (!canvas || prefersReducedMotion) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let particles = [];
  let rafId = null;

  function createParticle(randomY) {
    const isBright = Math.random() > 0.65;
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + Math.random() * 40,
      radius: isBright ? Math.random() * 2.1 + 1.1 : Math.random() * 1.4 + 0.6,
      vy: -(Math.random() * 0.42 + 0.16),
      vx: (Math.random() - 0.5) * 0.24,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleSpeed: Math.random() * 0.02 + 0.008,
      alpha: Math.random() * 0.55 + 0.25,
      twinkleSpeed: Math.random() * 0.03 + 0.015,
      hue: isBright ? '255, 236, 178' : '240, 192, 98'
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = width < 600 ? 28 : 54;
    particles = [];
    for (let i = 0; i < targetCount; i++) {
      particles.push(createParticle(true));
    }
  }

  function tick() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.wobblePhase += p.wobbleSpeed;
      p.x += p.vx + Math.sin(p.wobblePhase) * 0.18;
      p.y += p.vy;

      const twinkle = 0.65 + 0.35 * Math.sin(p.wobblePhase * 1.8);
      const a = p.alpha * twinkle;

      // Soft golden halo
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 2.6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.hue}, ${(a * 0.22).toFixed(3)})`;
      ctx.fill();

      // Core zari sparkle
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.hue}, ${a.toFixed(3)})`;
      ctx.fill();

      if (p.y < -20 || p.x < -20 || p.x > width + 20) {
        particles[i] = createParticle(false);
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!rafId) {
      rafId = requestAnimationFrame(tick);
    }
  });

  window.addEventListener('resize', resize, { passive: true });
  resize();
  tick();
})();
