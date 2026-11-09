import anime from 'animejs';

function initLandingAnimations() {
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
        await new Promise(r => setTimeout(r, 38));
      }
      if (cursorEl) cursorEl.style.display = 'none';
    };

    try {
      // Line 1: Command 1 (taskair add...)
      const line1 = lines[0];
      line1.style.display = 'block';
      const type1 = line1.querySelector('.term-type');
      const cursor1 = line1.querySelector('.term-cursor');
      await new Promise(r => setTimeout(r, 400));
      await typeLine(type1, cursor1, type1.getAttribute('data-text') || '');

      // Line 2 & 3: Outputs
      await new Promise(r => setTimeout(r, 120));
      lines[1].style.display = 'block';
      lines[2].style.display = 'block';

      // Line 4: Spacer
      await new Promise(r => setTimeout(r, 800));
      lines[3].style.display = 'block';

      // Line 5: Command 2 (taskair list)
      const line5 = lines[4];
      line5.style.display = 'block';
      const type5 = line5.querySelector('.term-type');
      const cursor5 = line5.querySelector('.term-cursor');
      await typeLine(type5, cursor5, type5.getAttribute('data-text') || '');

      // Line 6, 7 & 8: Outputs
      await new Promise(r => setTimeout(r, 120));
      lines[5].style.display = 'block';
      lines[6].style.display = 'block';
      lines[7].style.display = 'block';
    } catch (err) {
      console.error('Terminal animation failed:', err);
      // Fallback: reveal all lines if interrupted
      lines.forEach(l => l.style.display = 'block');
    }
  };

  // ─── Hero Load Animations ───────────────────────────────────────────────────
  try {
    anime.timeline({
      easing: 'easeOutCubic',
      complete: () => {
        runTerminalAnimation();
      }
    })
    .add({
      targets: '.mesh-gradient .anim-fade-up',
      translateY: [20, 0],
      opacity: [0, 1],
      duration: 700,
      delay: anime.stagger(120),
    })
    .add({
      targets: '.mesh-gradient .code-mockup',
      translateY: [30, 0],
      opacity: [0, 1],
      scale: [0.98, 1],
      duration: 800,
      easing: 'easeOutCubic',
    }, '-=350');
  } catch (e) {
    runTerminalAnimation();
  }

  // ─── Scroll-Driven Animation Engine with Return-to-Home Reloading ───────────
  let socialAnimated = false;
  let cardsAnimated = false;
  let darkAnimated = false;
  let toolsAnimated = false;
  let pricingAnimated = false;

  // 1. Social Proof icons
  const socialSection = document.querySelector('.social-proof-strip');
  if (socialSection) {
    const proofItems = socialSection.querySelectorAll('.proof-item');
    const socialObserver = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !socialAnimated) {
        socialAnimated = true;
        anime({
          targets: proofItems,
          translateY: [15, 0],
          opacity: [0, 1],
          delay: anime.stagger(80),
          duration: 500,
          easing: 'easeOutBack'
        });
      }
    }, { threshold: 0.1 });
    socialObserver.observe(socialSection);
  }

  // 2. Feature Cards (staggered reveal)
  const featureSection = document.querySelector('#features');
  if (featureSection) {
    const cards = featureSection.querySelectorAll('.card-marketing');
    const resetCards = () => {
      cards.forEach(el => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(24px) scale(0.98)';
      });
    };
    resetCards();

    const featureObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry.isIntersecting && !cardsAnimated) {
        cardsAnimated = true;
        anime({
          targets: cards,
          translateY: [24, 0],
          scale: [0.98, 1],
          opacity: [0, 1],
          delay: anime.stagger(120),
          duration: 700,
          easing: 'easeOutCubic'
        });
      }
    }, { threshold: 0.1 });
    featureObserver.observe(featureSection);
  }

  // 3. Dark Encryption Showcase
  const darkBand = document.querySelector('.dark-band-grid');
  if (darkBand) {
    const leftText = darkBand.children[0];
    const rightMockup = darkBand.children[1];
    const resetDark = () => {
      if (leftText && rightMockup) {
        leftText.style.opacity = '0';
        leftText.style.transform = 'translateX(-24px)';
        rightMockup.style.opacity = '0';
        rightMockup.style.transform = 'translateX(24px)';
      }
    };
    resetDark();

    const darkObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry.isIntersecting && !darkAnimated) {
        darkAnimated = true;
        anime({
          targets: leftText,
          translateX: [-24, 0],
          opacity: [0, 1],
          duration: 750,
          easing: 'easeOutCubic'
        });
        anime({
          targets: rightMockup,
          translateX: [24, 0],
          opacity: [0, 1],
          duration: 850,
          easing: 'easeOutCubic',
          delay: 120
        });
      }
    }, { threshold: 0.1 });
    darkObserver.observe(darkBand);
  }

  // 4. Tools Grid (MCP Tools stagger fade)
  const toolsGrid = document.querySelector('.tools-grid');
  if (toolsGrid) {
    const tools = toolsGrid.querySelectorAll('.card-marketing');
    const resetTools = () => {
      tools.forEach(t => {
        t.style.opacity = '0';
        t.style.transform = 'scale(0.92)';
      });
    };
    resetTools();

    const toolsObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry.isIntersecting && !toolsAnimated) {
        toolsAnimated = true;
        anime({
          targets: tools,
          scale: [0.92, 1],
          opacity: [0, 1],
          delay: anime.stagger(80),
          duration: 550,
          easing: 'easeOutElastic(1, 0.8)'
        });
      }
    }, { threshold: 0.15 });
    toolsObserver.observe(toolsGrid);
  }

  // 5. Pricing Card
  const pricingSection = document.querySelector('#pricing');
  if (pricingSection) {
    const pricingCard = pricingSection.querySelector('.pricing-card');
    const resetPricing = () => {
      if (pricingCard) {
        pricingCard.style.opacity = '0';
        pricingCard.style.transform = 'translateY(32px) scale(0.97)';
      }
    };
    resetPricing();

    const pricingObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry.isIntersecting && !pricingAnimated) {
        pricingAnimated = true;
        anime({
          targets: pricingCard,
          translateY: [32, 0],
          scale: [0.97, 1],
          opacity: [0, 1],
          duration: 700,
          easing: 'easeOutBack'
        });
      }
    }, { threshold: 0.1 });
    pricingObserver.observe(pricingSection);
  }

  // ─── Return-to-Home Scroll Listener: Reloads All Animations on Top ───────────
  let scrollResetTicking = false;
  window.addEventListener('scroll', () => {
    if (!scrollResetTicking) {
      window.requestAnimationFrame(() => {
        if (window.scrollY < 80) {
          socialAnimated = false;
          cardsAnimated = false;
          darkAnimated = false;
          toolsAnimated = false;
          pricingAnimated = false;

          // Softly reset element transforms for fresh scroll entrance
          const featureSection = document.querySelector('#features');
          if (featureSection) {
            featureSection.querySelectorAll('.card-marketing').forEach(el => {
              el.style.opacity = '0';
              el.style.transform = 'translateY(24px) scale(0.98)';
            });
          }
          const darkBand = document.querySelector('.dark-band-grid');
          if (darkBand && darkBand.children.length >= 2) {
            darkBand.children[0].style.opacity = '0';
            darkBand.children[0].style.transform = 'translateX(-24px)';
            darkBand.children[1].style.opacity = '0';
            darkBand.children[1].style.transform = 'translateX(24px)';
          }
          const toolsGrid = document.querySelector('.tools-grid');
          if (toolsGrid) {
            toolsGrid.querySelectorAll('.card-marketing').forEach(t => {
              t.style.opacity = '0';
              t.style.transform = 'scale(0.92)';
            });
          }
          const pricingCard = document.querySelector('#pricing .pricing-card');
          if (pricingCard) {
            pricingCard.style.opacity = '0';
            pricingCard.style.transform = 'translateY(32px) scale(0.97)';
          }
        }
        scrollResetTicking = false;
      });
      scrollResetTicking = true;
    }
  }, { passive: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLandingAnimations);
} else {
  initLandingAnimations();
}
