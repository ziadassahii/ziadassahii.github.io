/* ANYFIX /tech interactions — dependency-free. */
(() => {
  const root = document.documentElement;
  root.classList.add('js');

  /* ---------- light / dark theme ---------- */
  const themeBtn = document.querySelector('[data-theme-toggle]');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  const isAr = root.lang === 'ar';
  const themeLabel = (theme) =>
    theme === 'dark'
      ? isAr ? 'التبديل للوضع الفاتح' : 'Switch to light theme'
      : isAr ? 'التبديل للوضع الداكن' : 'Switch to dark theme';
  const paintTheme = (theme) => {
    root.setAttribute('data-theme', theme);
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0b111c' : '#eef3fb');
    if (themeBtn) {
      const label = themeLabel(theme);
      themeBtn.setAttribute('aria-label', label);
      themeBtn.setAttribute('title', label);
      themeBtn.setAttribute('aria-pressed', String(theme === 'dark'));
    }
  };
  const setTheme = (theme, persist) => {
    paintTheme(theme);
    if (persist) {
      try { localStorage.setItem('site-theme', theme); } catch (e) {}
    }
  };
  paintTheme(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
    });
  }
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = (event) => {
      let saved = null;
      try { saved = localStorage.getItem('site-theme'); } catch (e) {}
      if (saved !== 'light' && saved !== 'dark') paintTheme(event.matches ? 'dark' : 'light');
    };
    if (mq.addEventListener) mq.addEventListener('change', onSchemeChange);
    else if (mq.addListener) mq.addListener(onSchemeChange);
  }

  /* ---------- menu sheet (slim top bar, no inline nav) ---------- */
  const menuBtn = document.querySelector('[data-menu-toggle]');
  const menu = document.getElementById('site-menu');
  if (menuBtn && menu) {
    const menuLabel = menuBtn.querySelector('[data-menu-label]');
    const menuOpenLabel = menuBtn.getAttribute('data-label-open') || 'Menu';
    const menuCloseLabel = menuBtn.getAttribute('data-label-close') || 'Close';
    let menuTimer = 0;
    const menuIsOpen = () => menuBtn.getAttribute('aria-expanded') === 'true';
    const paintMenu = (open) => {
      const label = open ? menuCloseLabel : menuOpenLabel;
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', label);
      if (menuLabel) menuLabel.textContent = label;
    };
    const closeMenu = (refocus) => {
      if (!menuIsOpen()) return;
      paintMenu(false);
      menu.classList.remove('is-open');
      root.classList.remove('menu-open');
      window.clearTimeout(menuTimer);
      menuTimer = window.setTimeout(() => { menu.hidden = true; }, 260);
      if (refocus) menuBtn.focus({ preventScroll: true });
    };
    const openMenu = () => {
      paintMenu(true);
      window.clearTimeout(menuTimer);
      menu.hidden = false;
      window.requestAnimationFrame(() => menu.classList.add('is-open'));
      root.classList.add('menu-open');
      const first = menu.querySelector('a, button');
      if (first) first.focus({ preventScroll: true });
    };
    paintMenu(false);
    menuBtn.addEventListener('click', () => {
      if (menuIsOpen()) closeMenu(false);
      else openMenu();
    });
    menu.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeMenu(false);
    });
    document.addEventListener('click', (event) => {
      if (!menuIsOpen()) return;
      if (event.target.closest('#site-menu') || event.target.closest('[data-menu-toggle]')) return;
      closeMenu(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menuIsOpen()) {
        event.preventDefault();
        closeMenu(true);
      }
    });
  }

  /* ---------- entrance overlay: lift, then let the page in ---------- */
  const fxIntro = document.getElementById('fx-intro');
  if (fxIntro && root.classList.contains('fx-boot')) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.classList.remove('fx-boot', 'fx-out');
    } else {
      let fxOut = false;
      let fxFinished = false;
      let fxBackup = 0;
      let fxEarly = 0;
      const fxFinish = () => {
        if (fxFinished) return;
        fxFinished = true;
        root.classList.remove('fx-boot', 'fx-out');
        root.classList.add('fx-done');
        window.clearTimeout(fxBackup);
        window.clearTimeout(fxEarly);
        window.removeEventListener('click', fxSkip, true);
        window.removeEventListener('keydown', fxSkip, true);
        window.removeEventListener('wheel', fxSkip, true);
        window.removeEventListener('touchmove', fxSkip, true);
      };
      const fxSkip = (event) => {
        if (fxOut || fxFinished) return;
        if (event.type === 'keydown' && (event.metaKey || event.ctrlKey || event.altKey)) return;
        fxOut = true;
        root.classList.add('fx-out');
        window.clearTimeout(fxBackup);
        fxEarly = window.setTimeout(fxFinish, 320);
      };
      fxIntro.addEventListener('animationend', (event) => {
        if (event.animationName === 'fx-lift') fxFinish();
      });
      window.addEventListener('click', fxSkip, true);
      window.addEventListener('keydown', fxSkip, true);
      window.addEventListener('wheel', fxSkip, true);
      window.addEventListener('touchmove', fxSkip, true);
      fxBackup = window.setTimeout(fxFinish, 2350);
    }
  }

  const WA_NUMBER = '201016432697';

  /* ---------- sticky bar shadow ---------- */
  const topbar = document.getElementById('topbar');
  if (topbar) {
    const onScroll = () => topbar.classList.toggle('is-stuck', window.scrollY > 6);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ---------- gentle scroll reveal ---------- */
  const revealEls = [...document.querySelectorAll('.reveal')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.05 }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- visit slip → WhatsApp message ---------- */
  const form = document.getElementById('slip-form');
  if (!form) return;

  const nameEl = document.getElementById('s-name');
  const deviceEl = document.getElementById('s-device');
  const areaEl = document.getElementById('s-area');
  const problemEl = document.getElementById('s-problem');
  const problemField = document.getElementById('problem-field');
  const out = document.getElementById('msg-out');
  const preview = document.getElementById('wa-preview');
  const sendLink = document.getElementById('wa-send');
  const copyBtn = document.getElementById('wa-copy');
  const feedback = document.getElementById('wa-feedback');

  let currentMessage = '';

  const buildMessage = () => {
    const name = nameEl.value.trim();
    const problem = problemEl.value.trim().replace(/\r\n/g, '\n');
    const lines = [
      'أهلًا ANYFIX،',
      'عايز أحجز زيارة صيانة.',
      '',
      `الجهاز: ${deviceEl.value}`,
      `المشكلة: ${problem}`,
      `المنطقة: ${areaEl.value}`,
    ];
    if (name) lines.push(`الاسم: ${name}`);
    lines.push('', '— الرسالة دي اتبعتت من صفحة ANYFIX');
    return lines.join('\n');
  };

  const render = () => {
    currentMessage = buildMessage();
    preview.textContent = currentMessage;
    sendLink.href = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(currentMessage)}`;
  };

  const setFeedback = (text, warn = false) => {
    feedback.textContent = text;
    feedback.classList.toggle('is-warn', warn);
  };

  const clearError = () => problemField.classList.remove('has-error');

  problemEl.addEventListener('input', clearError);

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    if (!problemEl.value.trim()) {
      problemField.classList.add('has-error');
      problemEl.focus();
      return;
    }

    clearError();
    render();
    const wasHidden = out.hidden;
    out.hidden = false;
    setFeedback('الرسالة جاهزة — راجعها، وبعدين ابعتها على واتساب أو انسخها.');

    if (wasHidden) {
      window.setTimeout(() => {
        out.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
        preview.focus({ preventScroll: true });
      }, 60);
    }
  });

  // keep the draft in sync once it has been generated
  form.addEventListener('input', () => {
    if (!out.hidden) {
      render();
      setFeedback('الرسالة اتحدّثت — راجعها وبعدين ابعتها.');
    }
  });
  form.addEventListener('change', () => {
    if (!out.hidden) {
      render();
      setFeedback('الرسالة اتحدّثت — راجعها وبعدين ابعتها.');
    }
  });

  const fallbackCopy = () => {
    const ta = document.createElement('textarea');
    ta.value = currentMessage;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  };

  copyBtn.addEventListener('click', async () => {
    if (!currentMessage) return;
    let copied = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(currentMessage);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) copied = fallbackCopy();

    if (copied) {
      setFeedback('اتنسخت ✓ — الصقها في واتساب.');
      const original = copyBtn.textContent;
      copyBtn.textContent = 'اتنسخت ✓';
      window.setTimeout(() => {
        copyBtn.textContent = original;
      }, 1800);
    } else {
      setFeedback('النسخ التلقائي مش متاح هنا — حدّد نص الرسالة وانسخه بنفسك.', true);
      preview.focus();
    }
  });
})();
