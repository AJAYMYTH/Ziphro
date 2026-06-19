import anime from 'animejs';

document.addEventListener('DOMContentLoaded', () => {
  const runTerminalAnimation = async () => {
    const pre = document.getElementById('terminal-pre');
    if (!pre) return;

    const lines = pre.querySelectorAll('.term-line');
    if (lines.length < 8) return;

    const typeLine = async (typeEl, cursorEl, text) => {
      typeEl.textContent = '';
      if (cursorEl) cursorEl.style.display = 'inline';
      
      for (let i = 0; i <= text.length; i++) {
        typeEl.textContent = text.slice(0, i);
        await new Promise(r => setTimeout(r, 45));
      }
      if (cursorEl) cursorEl.style.display = 'none';
    };

    try {
      // Line 1: Command 1 (taskair add...)
      const line1 = lines[0];
      line1.style.display = 'block';
      const type1 = line1.querySelector('.term-type');
      const cursor1 = line1.querySelector('.term-cursor');
      await new Promise(r => setTimeout(r, 500));
      await typeLine(type1, cursor1, type1.getAttribute('data-text') || '');

      // Line 2 & 3: Outputs
      await new Promise(r => setTimeout(r, 150));
      lines[1].style.display = 'block';
      lines[2].style.display = 'block';

      // Line 4: Spacer
      await new Promise(r => setTimeout(r, 1000));
      lines[3].style.display = 'block';

      // Line 5: Command 2 (taskair list)
      const line5 = lines[4];
      line5.style.display = 'block';
      const type5 = line5.querySelector('.term-type');
      const cursor5 = line5.querySelector('.term-cursor');
      await typeLine(type5, cursor5, type5.getAttribute('data-text') || '');

      // Line 6, 7 & 8: Outputs
      await new Promise(r => setTimeout(r, 150));
      lines[5].style.display = 'block';
      lines[6].style.display = 'block';
      lines[7].style.display = 'block';
    } catch (err) {
      console.error('Terminal animation failed:', err);
    }
  };

  // ─── Hero Load Animations ───────────────────────────────────────────────────
  // We want to smoothly reveal hero elements on first load
  anime.timeline({
    easing: 'easeOutCubic',
    complete: () => {
      runTerminalAnimation();
    }
  })
  .add({
    targets: '.mesh-gradient .anim-fade-up',
    translateY: [24, 0],
    opacity: [0, 1],
    duration: 800,
    delay: anime.stagger(150),
  })
  .add({
    targets: '.mesh-gradient .code-mockup',
    translateY: [40, 0],
    opacity: [0, 1],
    scale: [0.95, 1],
    duration: 1000,
    easing: 'easeOutElastic(1, 0.8)',
  }, '-=400');

  // ─── Intersection Observer for Scroll Animations ───────────────────────────
  
  const setupScrollAnimation = (selector, animationOpts, threshold = 0.1) => {
    const elements = document.querySelectorAll(selector);
    if (!elements.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          // Trigger animation
          anime({
            targets: entry.target,
            ...animationOpts,
          });
          observer.unobserve(entry.target);
        }
      });
    }, {
      threshold,
      rootMargin: '0px 0px -50px 0px'
    });

    elements.forEach(el => {
      // Set initial state via style to prevent sudden flashes
      if (animationOpts.opacity) el.style.opacity = 0;
      observer.observe(el);
    });
  };

  // 1. Social Proof icons
  setupScrollAnimation('.container span', {
    translateY: [15, 0],
    opacity: [0, 1],
    delay: anime.stagger(100),
    duration: 600,
    easing: 'easeOutBack'
  });

  // 2. Feature Cards (staggered reveal)
  const featureSection = document.querySelector('#features');
  if (featureSection) {
    const cards = featureSection.querySelectorAll('.card-marketing');
    cards.forEach(el => {
      el.style.opacity = 0;
      el.style.transform = 'translateY(30px) scale(0.97)';
    });

    const featureObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry.isIntersecting) {
        anime({
          targets: cards,
          translateY: [30, 0],
          scale: [0.97, 1],
          opacity: [0, 1],
          delay: anime.stagger(150),
          duration: 800,
          easing: 'easeOutCubic'
        });
        featureObserver.disconnect();
      }
    }, { threshold: 0.1 });
    featureObserver.observe(featureSection);
  }

  // 3. Dark Encryption Showcase (slide from sides)
  const darkBand = document.querySelector('.dark-band-grid');
  if (darkBand) {
    const leftText = darkBand.children[0];
    const rightMockup = darkBand.children[1];
    if (leftText && rightMockup) {
      leftText.style.opacity = 0;
      leftText.style.transform = 'translateX(-30px)';
      rightMockup.style.opacity = 0;
      rightMockup.style.transform = 'translateX(30px)';

      const darkObserver = new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (entry.isIntersecting) {
          anime({
            targets: leftText,
            translateX: [-30, 0],
            opacity: [0, 1],
            duration: 800,
            easing: 'easeOutCubic'
          });
          anime({
            targets: rightMockup,
            translateX: [30, 0],
            opacity: [0, 1],
            duration: 1000,
            easing: 'easeOutCubic',
            delay: 150
          });
          darkObserver.disconnect();
        }
      }, { threshold: 0.1 });
      darkObserver.observe(darkBand);
    }
  }

  // 4. Tools Grid (MCP Tools stagger fade)
  const toolsGrid = document.querySelector('.tools-grid');
  if (toolsGrid) {
    const tools = toolsGrid.querySelectorAll('.card-marketing');
    tools.forEach(t => {
      t.style.opacity = 0;
      t.style.transform = 'scale(0.9)';
    });

    const toolsObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry.isIntersecting) {
        anime({
          targets: tools,
          scale: [0.9, 1],
          opacity: [0, 1],
          delay: anime.stagger(100),
          duration: 600,
          easing: 'easeOutElastic(1, 0.8)'
        });
        toolsObserver.disconnect();
      }
    }, { threshold: 0.15 });
    toolsObserver.observe(toolsGrid);
  }

  // 5. Pricing Card (scale up & subtle bounce)
  const pricingSection = document.querySelector('#pricing');
  if (pricingSection) {
    const pricingCard = pricingSection.querySelector('.container > div');
    if (pricingCard) {
      pricingCard.style.opacity = 0;
      pricingCard.style.transform = 'translateY(40px) scale(0.95)';

      const pricingObserver = new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (entry.isIntersecting) {
          anime({
            targets: pricingCard,
            translateY: [40, 0],
            scale: [0.95, 1],
            opacity: [0, 1],
            duration: 800,
            easing: 'easeOutBack'
          });
          pricingObserver.disconnect();
        }
      }, { threshold: 0.1 });
      pricingObserver.observe(pricingSection);
    }
  }
});
