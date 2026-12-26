/* ============================================================
   v11 — fixed home stage + scroll feed, slide-in panels,
   work showcase (hover previews), video grid, compact cycle
   dock, note sheet, intro glass, GitHub + LeetCode, code rain.
   No dependencies.
   ============================================================ */
(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');

  const I18N = window.SITE_I18N || {};
  const LANGS = window.SITE_LANGS || {};
  const VIDEOS = Array.isArray(window.SITE_VIDEOS) ? window.SITE_VIDEOS : [];
  const CONFIG = window.SITE_CONFIG || {};
  const FALLBACK = I18N.en || {};
  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => Array.from(context.querySelectorAll(selector));
  const reducedMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  const normalizeLang = (value) =>
    value === 'ar' || value === 'de' || value === 'es' || value === 'en' ? value : 'en';

  let currentLang = normalizeLang(root.getAttribute('lang') || root.getAttribute('data-lang'));
  let dict = I18N[currentLang] || FALLBACK;
  let noteHintState = 'idle';

  /* ---------- theme ---------- */

  const themeBtn = $('[data-theme-toggle]');
  const metaTheme = $('meta[name="theme-color"]');

  const paintTheme = (theme) => {
    const next = theme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', next);
    if (metaTheme) {
      const colors = CONFIG.themeColors || {};
      metaTheme.setAttribute('content', colors[next] || (next === 'dark' ? '#2a1418' : '#f2e9e8'));
    }
    if (themeBtn) {
      const key = next === 'dark' ? 'ui.themeLight' : 'ui.themeDark';
      const label = dict[key] || FALLBACK[key] || 'Switch theme';
      themeBtn.setAttribute('aria-label', label);
      themeBtn.setAttribute('title', label);
      themeBtn.setAttribute('aria-pressed', String(next === 'dark'));
    }
  };

  const setTheme = (theme, persist) => {
    paintTheme(theme);
    if (persist) {
      try {
        localStorage.setItem('site-theme', root.getAttribute('data-theme'));
      } catch (error) {
        /* storage can be blocked */
      }
    }
  };

  /* ---------- language ---------- */

  const langButton = $('.dock-lang');
  const LANG_ORDER = ['en', 'ar', 'de', 'es'];
  const LANG_NAMES = { en: 'English', ar: 'العربية', de: 'Deutsch', es: 'Español' };
  let videoStateReady = false;

  const applyLanguage = (lang, options = {}) => {
    const next = normalizeLang(lang);
    currentLang = next;
    dict = I18N[next] || FALLBACK;
    root.setAttribute('lang', next);
    root.setAttribute('data-lang', next);
    root.setAttribute('dir', next === 'ar' ? 'rtl' : 'ltr');

    if (langButton) {
      const nextLang = LANG_ORDER[(LANG_ORDER.indexOf(next) + 1) % LANG_ORDER.length];
      const nextName = LANG_NAMES[nextLang] || nextLang;
      const label = `${dict['lang.label'] || FALLBACK['lang.label'] || 'Language'}: ${nextName}`;
      langButton.setAttribute('data-lang', next);
      langButton.setAttribute('aria-label', label);
      langButton.setAttribute('title', label);
    }

    $$('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      const value = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : FALLBACK[key];
      if (typeof value === 'string') el.innerHTML = value;
    });

    $$('[data-i18n-attr]').forEach((el) => {
      (el.getAttribute('data-i18n-attr') || '').split(';').forEach((pair) => {
        const split = pair.indexOf(':');
        if (split < 1) return;
        const attr = pair.slice(0, split).trim();
        const key = pair.slice(split + 1).trim();
        const value = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : FALLBACK[key];
        if (typeof value === 'string') el.setAttribute(attr, value);
      });
    });

    document.title = dict['meta.title'] || FALLBACK['meta.title'] || document.title;
    const setMeta = (selector, key) => {
      const node = $(selector);
      if (node && dict[key]) node.setAttribute('content', dict[key]);
    };
    setMeta('meta[name="description"]', 'meta.desc');
    setMeta('meta[property="og:title"]', 'meta.ogTitle');
    setMeta('meta[property="og:description"]', 'meta.ogDesc');

    paintTheme(root.getAttribute('data-theme'));

    const hint = $('#note-hint');
    if (hint && noteHintState !== 'sending') hint.textContent = dict['note.hint'] || '';

    const vidList = $('#vid-list');
    if (vidList) vidList.setAttribute('aria-label', dict['vm.metaCount'] || dict['vid.meta'] || '');

    if (videoStateReady) renderVideoPicks();
    if (ghState.ready) renderGitHub();
    if (lcState.ready) renderLeetCode();

    if (options.persist) {
      try {
        localStorage.setItem('site-lang', next);
      } catch (error) {
        /* storage can be blocked */
      }
    }
  };

  if (langButton) {
    langButton.addEventListener('click', () => {
      const index = LANG_ORDER.indexOf(currentLang);
      const next = LANG_ORDER[(index + 1) % LANG_ORDER.length];
      applyLanguage(next, { persist: true });
    });
  }

  /* ---------- videos: shuffled picks, localized gloss ---------- */

  const vidList = $('#vid-list');
  const shuffleBtn = $('[data-shuffle-videos]');
  let picks = [];
  const dateFormatters = {};

  const shuffleCopy = (list) => {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const pickIds = (previous) => {
    const pool = VIDEOS.map((video) => video.id);
    const perPage = Math.min(CONFIG.perPage || 6, pool.length);
    let ids = [];
    let attempts = 0;
    do {
      ids = shuffleCopy(pool).slice(0, perPage);
      attempts += 1;
    } while (
      previous &&
      previous.length === ids.length &&
      ids.every((id, index) => id === previous[index]) &&
      pool.length > perPage &&
      attempts < 8
    );
    return ids;
  };

  const formatDate = (iso) => {
    const meta = LANGS[currentLang] || LANGS.en || {};
    const locale = meta.locale || 'en-US';
    try {
      if (!dateFormatters[locale]) {
        dateFormatters[locale] = new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        });
      }
      return dateFormatters[locale].format(new Date(`${iso}T12:00:00Z`));
    } catch (error) {
      return iso;
    }
  };

  const videoCard = (video, index) => {
    const gloss = (video.gloss && (video.gloss[currentLang] || video.gloss.en)) || '';
    const tagKey = `vm.tag.${video.kind}`;
    const tag = dict[tagKey] || FALLBACK[tagKey] || '';
    const titleLang = video.lang === 'en' ? 'en' : 'ar';
    const titleDir = titleLang === 'ar' ? 'rtl' : 'ltr';
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;
    const thumb = `assets/img/videos/${encodeURIComponent(video.id)}.jpg`;
    return `<a class="vid-card" href="${watchUrl}" target="_blank" rel="noopener" style="--i:${index}" data-video-id="${video.id}">
        <span class="vid-card__thumb">
          <img src="${thumb}" width="1280" height="720" loading="lazy" decoding="async" alt="">
          <span class="vid-card__tag">${tag}</span>
          <span class="vid-card__play" aria-hidden="true"><svg viewBox="0 0 12 14" width="12" height="14" fill="currentColor"><path d="M1 1.2 11.3 7 1 12.8V1.2Z"/></svg></span>
        </span>
        <span class="vid-card__body">
          <strong class="vid-card__title" lang="${titleLang}" dir="${titleDir}">${video.title}</strong>
          <span class="vid-card__gloss">${gloss}</span>
          <span class="vid-card__meta"><span>${formatDate(video.date)}</span><i aria-hidden="true">↗</i></span>
        </span>
      </a>`;
  };

  function renderVideoPicks() {
    if (!vidList) return;
    const byId = new Map(VIDEOS.map((video) => [video.id, video]));
    vidList.innerHTML = picks
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((video, index) => videoCard(video, index))
      .join('');
    vidList.setAttribute('aria-label', dict['vm.metaCount'] || dict['vid.meta'] || '');
  }

  const initVideos = () => {
    if (!vidList) return;
    vidList.setAttribute('role', 'region');
    picks = pickIds(null);
    videoStateReady = true;
    if (!shuffleBtn) return;
    shuffleBtn.addEventListener('click', () => {
      picks = pickIds(picks);
      renderVideoPicks();
      shuffleBtn.classList.remove('is-spinning');
      void shuffleBtn.offsetWidth;
      shuffleBtn.classList.add('is-spinning');
      window.setTimeout(() => shuffleBtn.classList.remove('is-spinning'), 640);
    });
  };

  /* ---------- note dialog ---------- */

  const dialog = $('#note-dialog');
  const noteForm = $('#note-form');
  let noteTrigger = null;

  const closeNoteDialog = () => {
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  };

  const initNote = () => {
    const hint = $('#note-hint');
    if (!dialog || !noteForm) return;

    const openNote = (trigger) => {
      noteTrigger = trigger || null;
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      window.setTimeout(() => {
        const first = $('#note-from');
        if (first) first.focus();
      }, 80);
    };

    $$('[data-open-note]').forEach((btn) => {
      btn.addEventListener('click', () => openNote(btn));
    });

    $$('[data-close-note]', dialog).forEach((btn) => {
      btn.addEventListener('click', closeNoteDialog);
    });

    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeNoteDialog();
    });

    dialog.addEventListener('close', () => {
      noteHintState = 'idle';
      if (hint) hint.textContent = dict['note.hint'] || '';
      if (noteTrigger && document.contains(noteTrigger)) noteTrigger.focus({ preventScroll: true });
      noteTrigger = null;
    });

    noteForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const from = noteForm.elements.from ? noteForm.elements.from.value.trim() : '';
      const subject =
        (noteForm.elements.subject && noteForm.elements.subject.value.trim()) ||
        dict['note.defaultSubject'] ||
        FALLBACK['note.defaultSubject'] ||
        'A note from your site';
      const message = noteForm.elements.message ? noteForm.elements.message.value.trim() : '';
      const signature =
        currentLang === 'ar'
          ? 'زائر من موقعك'
          : currentLang === 'de'
            ? 'Jemand von deiner Seite'
            : currentLang === 'es'
              ? 'Alguien de tu web'
              : 'Someone on your site';
      const body = `${message}\n\n— ${from || signature}`;
      const href = `mailto:ziad.assahi.contact@gmail.com?subject=${encodeURIComponent(
        subject
      )}&body=${encodeURIComponent(body)}`;

      noteHintState = 'sending';
      if (hint) hint.textContent = dict['note.sending'] || '';
      window.location.href = href;
      window.setTimeout(() => {
        noteHintState = 'idle';
        if (hint) hint.textContent = dict['note.hint'] || '';
        closeNoteDialog();
      }, 1100);
    });
  };

  /* ---------- pointer modality (mouse hover vs touch tap) ---------- */

  let lastPointerType = 'mouse';
  document.addEventListener(
    'pointerdown',
    (event) => {
      lastPointerType = event.pointerType || 'mouse';
    },
    true
  );

  /* ---------- panels + hash router ---------- */

  const panels = $$('.panel[data-panel]');
  const stage = $('#home');
  const panelState = { open: null, trigger: null };
  let closeWorkPop = null;
  let suppressWorkPopFocus = 0;

  const HASH_ROUTES = {
    work: { panel: 'work', target: 'work' },
    align: { panel: 'work', target: 'align' },
    'dental-palace': { panel: 'work', target: 'dental-palace' },
    anyfix: { panel: 'work', target: 'anyfix' },
    experience: { panel: 'experience', target: 'experience' },
    certifications: { panel: 'experience', target: 'certifications' },
    videos: { panel: 'videos', target: 'videos' },
    about: { panel: 'about', target: 'about' },
    doors: { panel: 'about', target: 'doors' },
    contact: { panel: 'contact', target: 'contact' }
  };

  const CLOSE_HASHES = new Set(['', 'home', 'main', 'top', 'panels', 'home-work', 'home-github', 'home-leetcode']);

  const resolveHash = (rawHash) => {
    let key = String(rawHash || '').replace(/^#/, '');
    try {
      key = decodeURIComponent(key);
    } catch (error) {
      /* keep raw */
    }
    key = key.trim();
    if (!key || CLOSE_HASHES.has(key)) return { panel: null, target: null, hash: key, unknown: false };
    if (HASH_ROUTES[key]) return { ...HASH_ROUTES[key], hash: key, unknown: false };
    const panelId = /^panel-(work|experience|videos|about|contact)$/.exec(key);
    if (panelId) return { panel: panelId[1], target: panelId[1], hash: key, unknown: false };
    const el = document.getElementById(key);
    const host = el && el.closest('.panel[data-panel]');
    if (host) return { panel: host.getAttribute('data-panel'), target: key, hash: key, unknown: false };
    return { panel: null, target: null, hash: key, unknown: true };
  };

  const panelByName = (name) => panels.find((panel) => panel.getAttribute('data-panel') === name) || null;

  const setPanelInert = (panel, hidden) => {
    if (!panel) return;
    panel.inert = hidden;
    if (hidden) panel.setAttribute('aria-hidden', 'true');
    else panel.setAttribute('aria-hidden', 'false');
  };

  const flashTarget = (target) => {
    if (!target) return;
    target.classList.remove('is-target-ping');
    void target.offsetWidth;
    target.classList.add('is-target-ping');
    window.setTimeout(() => target.classList.remove('is-target-ping'), 1500);
  };

  const PANEL_ORDER = ['work', 'experience', 'videos', 'about', 'contact'];

  const panelTargetOffset = (panel, targetId) => {
    const content = panel.querySelector('.panel__content');
    if (!content) return 0;
    const target =
      targetId && targetId !== panel.getAttribute('data-panel') ? document.getElementById(targetId) : null;
    if (!target || !panel.contains(target)) return 0;
    const sectionRoot = target.closest('.work, .experience, .videos, .about, .contact');
    if (target === sectionRoot) return 0;
    const contentRect = content.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    return Math.max(0, targetRect.top - contentRect.top + content.scrollTop - 18);
  };

  const scrollPanelTo = (panel, targetId, options = {}) => {
    const content = panel.querySelector('.panel__content');
    if (!content) return;
    const target =
      targetId && targetId !== panel.getAttribute('data-panel') ? document.getElementById(targetId) : null;
    const valid = Boolean(target && panel.contains(target));
    const top = valid ? panelTargetOffset(panel, targetId) : 0;
    const sectionRoot = valid ? target.closest('.work, .experience, .videos, .about, .contact') : null;
    const smooth = Boolean(options.smooth) && !reducedMotion.matches;
    const run = () => {
      if (smooth) content.scrollTo({ top, behavior: 'smooth' });
      else content.scrollTop = top;
      if (valid && target !== sectionRoot && options.flash !== false) flashTarget(target);
    };
    if (options.delay) window.setTimeout(run, options.delay);
    else run();
  };

  const openPanel = (name, options = {}) => {
    const panel = panelByName(name);
    if (!panel) return;
    const previous = panelState.open;
    const target = options.target || name;
    const trigger = options.trigger || null;
    const samePanel = previous === name;
    const switching = Boolean(previous && previous !== name);

    /* Direction-aware push: moving to a later section slides in from the end side,
       moving back slides in from the opposite side. */
    let direction = 'fwd';
    if (switching) {
      const fromIndex = PANEL_ORDER.indexOf(previous);
      const toIndex = PANEL_ORDER.indexOf(name);
      direction = toIndex >= 0 && fromIndex >= 0 && toIndex < fromIndex ? 'back' : 'fwd';
    }

    if (switching) {
      const old = panelByName(previous);
      if (old) {
        old.classList.remove('is-open', 'is-target-ping', 'is-enter-back');
        old.classList.add('is-leaving', direction === 'back' ? 'dir-back' : 'dir-fwd');
        setPanelInert(old, true);
        window.clearTimeout(old._leaveTimer);
        old._leaveTimer = window.setTimeout(() => {
          old.classList.remove('is-leaving', 'dir-fwd', 'dir-back');
        }, 560);
      }
    }

    /* clear anything left over from an older transition on the incoming panel */
    window.clearTimeout(panel._leaveTimer);
    panel.classList.remove('is-leaving', 'dir-fwd', 'dir-back', 'is-enter-back', 'is-target-ping');

    const content = panel.querySelector('.panel__content');
    const wantsSubTarget = Boolean(target && target !== name);

    /* Snap to the deep-linked section BEFORE the panel becomes visible, so the
       user never sees it open at the top and then scroll down to the target. */
    if (content && !samePanel) {
      content.scrollTop = wantsSubTarget ? panelTargetOffset(panel, target) : 0;
    }

    /* set the starting transform without animating, then open with the real transition */
    if (!samePanel) {
      panel.style.transition = 'none';
      panel.classList.toggle('is-enter-back', direction === 'back' && (switching || Boolean(previous)));
      void panel.offsetWidth;
      panel.style.transition = '';
    } else if (direction === 'back') {
      /* unreachable for same panel; kept for safety */
      panel.classList.remove('is-enter-back');
    }

    panel.classList.add('is-open');
    panel.classList.remove('is-enter-back');
    setPanelInert(panel, false);
    if (stage) {
      stage.inert = true;
      stage.setAttribute('aria-hidden', 'true');
    }
    root.classList.add('has-panel');
    root.setAttribute('data-panel-open', name);
    panelState.open = name;

    if (trigger && !trigger.closest('.panel')) panelState.trigger = trigger;
    if (!panelState.trigger) {
      panelState.trigger = $(`.hero-jump [data-panel-link="${name}"]`);
    }

    if (samePanel) {
      if (wantsSubTarget) scrollPanelTo(panel, target, { smooth: true });
      else scrollPanelTo(panel, name, { smooth: true });
    } else if (wantsSubTarget) {
      /* already positioned above; just ping the target once the panel is in */
      window.setTimeout(() => {
        const el = document.getElementById(target);
        if (el && panel.contains(el) && panel.classList.contains('is-open')) flashTarget(el);
      }, reducedMotion.matches ? 0 : 240);
    }

    const activeTab = panel.querySelector('.panel-tabs a[aria-current="page"]');
    if (activeTab && activeTab.scrollIntoView) {
      try {
        activeTab.scrollIntoView({ block: 'nearest', inline: 'center' });
      } catch (error) {
        /* older browsers */
      }
    }

    if (options.push) {
      const hash = options.hash || target || name;
      if (location.hash !== `#${hash}`) {
        try {
          history.pushState({ panel: name, target }, '', `#${hash}`);
        } catch (error) {
          location.hash = hash;
        }
      }
    }

    if (options.focus !== false) {
      window.requestAnimationFrame(() => {
        panel.focus({ preventScroll: true });
      });
    }
  };

  const closePanel = (options = {}) => {
    const name = panelState.open;
    if (!name) return;
    const panel = panelByName(name);
    if (panel) {
      panel.classList.remove('is-open', 'is-leaving', 'is-target-ping');
      setPanelInert(panel, true);
    }
    panelState.open = null;
    if (stage) {
      stage.inert = false;
      stage.removeAttribute('aria-hidden');
    }
    root.classList.remove('has-panel');
    root.removeAttribute('data-panel-open');

    if (options.push) {
      if (location.hash) {
        try {
          history.pushState({ panel: null }, '', location.pathname + location.search);
        } catch (error) {
          /* ignore */
        }
      }
    }

    if (options.restoreFocus !== false) {
      window.requestAnimationFrame(() => {
        const trigger = panelState.trigger;
        const fallback = $(`.hero-jump [data-panel-link="${name}"]`);
        const validTrigger =
          trigger &&
          document.contains(trigger) &&
          !trigger.closest('.panel') &&
          !trigger.closest('[hidden]') &&
          trigger.offsetParent !== null;
        const target = validTrigger ? trigger : fallback;
        if (target && !validTrigger) {
          /* the old trigger may be a hidden deck item — fall back to the hero link */
          const usable = !target.closest('.panel') && !target.closest('[hidden]');
          if (!usable) return;
        }
        if (target) {
          /* returning from a panel should not pop the Work list open on its own */
          suppressWorkPopFocus = Date.now() + 450;
          target.focus({ preventScroll: true });
        }
      });
    }
    panelState.trigger = null;
  };

  const routeFromLocation = (options = {}) => {
    const info = resolveHash(location.hash);
    if (info.panel) {
      if (closeWorkPop) closeWorkPop();
      const previous = panelState.open;
      openPanel(info.panel, {
        target: info.target,
        hash: info.hash,
        push: false,
        focus: options.initial ? false : previous !== info.panel
      });
    } else if (panelState.open) {
      closePanel({ push: false, restoreFocus: !options.initial });
    }
  };

  const handleInternalLink = (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (href.charAt(0) !== '#') return;

    if (link.classList.contains('skip-link')) {
      event.preventDefault();
      if (panelState.open) {
        const panel = panelByName(panelState.open);
        if (panel) panel.focus({ preventScroll: true });
      } else if (stage) {
        stage.setAttribute('tabindex', '-1');
        stage.focus({ preventScroll: true });
      }
      return;
    }

    const info = resolveHash(href);
    if (info.unknown) return;

    event.preventDefault();
    if (!info.panel) {
      if (closeWorkPop) closeWorkPop();
      closePanel({ push: true, restoreFocus: true });
      return;
    }
    if (closeWorkPop) closeWorkPop();
    openPanel(info.panel, {
      target: info.target,
      hash: info.hash,
      push: true,
      trigger: link,
      focus: true
    });
  };

  /* ---------- Work pop-out: Samouly-style list + 6-card fanned preview deck ---------- */

  const initWorkPop = () => {
    const trigger = $('[data-work-pop]');
    const pop = $('#work-pop');
    if (!trigger || !pop) return;
    const items = $$('.hw-item', pop);
    const previews = $$('.wm-preview', pop);
    const stageEl = $('#hw-stage');
    const closeBtn = $('[data-work-pop-close]', pop);
    const clip = $('.wp-clip', pop) || pop;
    const fan = $('#work-fan');
    const fanStack = fan ? $('.preview-stack', fan) : null;
    const fanImgs = fan ? $$('.preview-card img', fan) : [];
    const FAN_IMAGES = {
      align: [1, 2, 3, 4, 5, 6].map((n) => `assets/img/work/align-${n}.jpg`),
      dp: [1, 2, 3, 4, 5, 6].map((n) => `assets/img/work/dp-${n}.jpg`),
      anyfix: [1, 2, 3, 4, 5, 6].map((n) => `assets/img/work/anyfix-soon-${n}.svg`)
    };
    let fanKey = '';
    let open = false;
    let pinned = false;
    let openTimer = 0;
    let closeTimer = 0;
    let hideTimer = 0;
    let suppressFocus = 0;
    pop.inert = true;
    if (fan) fan.hidden = true;

    const updateFan = (key, animate) => {
      if (!fan || !FAN_IMAGES[key] || key === fanKey) return;
      const changed = fanKey !== '';
      fanKey = key;
      const set = FAN_IMAGES[key];
      fanImgs.forEach((img, index) => {
        img.src = set[index] || set[0];
      });
      fan.dataset.project = key;
      if (animate && changed && fanStack && !reducedMotion.matches) {
        fan.classList.remove('is-dealing');
        void fan.offsetWidth;
        fan.classList.add('is-dealing');
      }
    };

    const setPreview = (key) => {
      items.forEach((item) => {
        item.classList.toggle('is-active', item.getAttribute('data-hw-item') === key);
      });
      previews.forEach((preview) => {
        preview.classList.toggle('is-active', preview.getAttribute('data-hw-preview') === key);
      });
      updateFan(key, true);
      if (open && pop.dataset.place !== 'sheet' && key) showFan();
    };

    /* the fan stays hidden until the visitor actually hovers a project row */
    const showFan = () => {
      if (!fan || !fanKey || pop.dataset.place === 'sheet') return;
      fan.hidden = false;
      fan.classList.remove('is-dealing');
      void fan.offsetWidth;
      window.requestAnimationFrame(() => {
        if (!fanKey || pop.dataset.place === 'sheet' || !open) return;
        fan.classList.add('is-open');
        if (!reducedMotion.matches) fan.classList.add('is-dealing');
      });
    };

    const hideFan = (immediate) => {
      if (!fan) return;
      fan.classList.remove('is-open', 'is-dealing');
      if (immediate) {
        fan.hidden = true;
        return;
      }
      window.setTimeout(() => {
        if (!fan.classList.contains('is-open')) fan.hidden = true;
      }, 240);
    };

    const clearPreview = () => {
      items.forEach((item) => item.classList.remove('is-active'));
      previews.forEach((preview) => preview.classList.remove('is-active'));
      fanKey = '';
      hideFan(true);
    };

    /* popover + fan geometry (desktop). The fan lives outside the green panel and is
       slotted on whichever side has room; the panel slides sideways if needed while
       the caret stays pointed at the Work tab. */
    const positionPop = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw <= 720) {
        pop.dataset.place = 'sheet';
        pop.dataset.fan = '';
        pop.style.left = '';
        pop.style.top = '';
        pop.style.width = '';
        pop.style.maxHeight = '';
        pop.style.transformOrigin = '';
        pop.style.removeProperty('--wp-arrow-x');
        if (fan) fan.hidden = true;
        return;
      }

      const rect = trigger.getBoundingClientRect();
      const margin = 14;
      const gap = 12;

      pop.style.maxHeight = '';
      pop.style.width = '';
      const panelW = Math.round(Math.max(356, Math.min(480, vw * 0.38)));
      pop.style.width = `${panelW}px`;
      const naturalH = pop.offsetHeight;
      const spaceAbove = rect.top - gap - margin;
      const spaceBelow = vh - rect.bottom - gap - margin;
      let place = 'above';
      let top;
      let maxHeight;
      if (naturalH <= spaceAbove) {
        place = 'above';
        top = rect.top - gap - naturalH;
        maxHeight = spaceAbove;
      } else if (naturalH <= spaceBelow) {
        place = 'below';
        top = rect.bottom + gap;
        maxHeight = spaceBelow;
      } else if (spaceAbove >= spaceBelow) {
        place = 'above';
        top = margin;
        maxHeight = spaceAbove;
      } else {
        place = 'below';
        top = rect.bottom + gap;
        maxHeight = spaceBelow;
      }

      const fanW = Math.round(Math.max(218, Math.min(352, vw * 0.245)));
      const overhang = fanW * 0.334; /* rotated outer cards reach past the core box */
      const fanNeed = fanW + overhang * 2 + 14;
      const totalCluster = panelW + 10 + fanNeed;
      const center = rect.left + rect.width / 2;
      /* the vertical Work tab sticks 36px out of the inline-start edge of the panel */
      const rtl = root.getAttribute('dir') === 'rtl';
      const tabRoom = 34;
      const tabEdge = 36;
      const tabOnLeft = !rtl;
      const fanNeedRight = fanNeed + (tabOnLeft ? 0 : tabRoom);
      const fanNeedLeft = fanNeed + (tabOnLeft ? tabRoom : 0);
      const minLeft = rtl ? margin : margin + tabEdge;
      const maxLeft = vw - (rtl ? margin + tabEdge : margin) - panelW;

      let left = Math.round(center - panelW / 2);
      left = Math.max(minLeft, Math.min(left, maxLeft));

      let roomRight = vw - margin - (left + panelW);
      let roomLeft = left - margin;
      let side;

      if (roomRight >= fanNeedRight || roomLeft >= fanNeedLeft) {
        const fitsRight = roomRight >= fanNeedRight;
        const fitsLeft = roomLeft >= fanNeedLeft;
        if (fitsRight && fitsLeft) side = roomRight >= roomLeft ? 'right' : 'left';
        else side = fitsRight ? 'right' : 'left';
      } else if (roomRight >= roomLeft) {
        side = 'right';
        const targetLeft = vw - margin - fanNeedRight - 10 - panelW;
        left = Math.min(left, Math.max(minLeft, targetLeft));
      } else {
        side = 'left';
        const targetLeft = minLeft + fanNeedLeft + 10;
        left = Math.max(left, Math.min(maxLeft, targetLeft));
      }

      const sideExtra = (side === 'left' && tabOnLeft) || (side === 'right' && !tabOnLeft) ? tabRoom : 0;
      const room = (side === 'right' ? vw - margin - (left + panelW) : left - margin) - sideExtra;
      let wFinal = fanW;
      if (totalCluster + sideExtra > vw - margin * 2) {
        wFinal = Math.max(160, Math.floor((Math.max(0, room) - 10) / 1.67));
      }
      const spread = wFinal * 0.217;
      const fanDy = spread * 0.15625;
      const visualOff = wFinal * 0.334 + 10 + sideExtra;
      let fanLeft = side === 'right' ? left + panelW + visualOff : left - visualOff - wFinal;
      fanLeft = Math.max(4, Math.min(fanLeft, vw - wFinal - 4));

      const fanH = wFinal * 0.625;
      let fanTop = Math.round(top + Math.min(22, Math.max(8, (naturalH - fanH) / 2)));
      fanTop = Math.max(150, Math.min(fanTop, vh - fanH - margin));

      const anchorX = Math.max(24, Math.min(panelW - 24, center - left));
      pop.dataset.place = place;
      pop.dataset.fan = side;
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
      pop.style.maxHeight = `${Math.max(200, Math.floor(maxHeight))}px`;
      pop.style.setProperty('--wp-arrow-x', `${Math.round(anchorX)}px`);
      pop.style.transformOrigin = `${Math.round(anchorX)}px ${place === 'above' ? '100%' : '0%'}`;

      if (fan) {
        fan.style.width = `${Math.round(wFinal)}px`;
        fan.style.left = `${Math.round(fanLeft)}px`;
        fan.style.top = `${Math.round(fanTop)}px`;
        fan.style.setProperty('--pv-shift', `${spread.toFixed(1)}px`);
        fan.style.setProperty('--pv-dy', `${fanDy.toFixed(1)}px`);
      }
    };

    const openPop = (options = {}) => {
      window.clearTimeout(openTimer);
      window.clearTimeout(closeTimer);
      window.clearTimeout(hideTimer);
      if (options.pin) pinned = true;
      if (open) return;
      open = true;
      pop.hidden = false;
      pop.inert = false;
      pop.classList.remove('is-open');
      clip.scrollTop = 0;
      positionPop();
      const sheet = pop.dataset.place === 'sheet';
      /* desktop: no project is previewed until the visitor hovers a row */
      if (sheet) {
        const initial = items.find((item) => item.classList.contains('is-active')) || items[0];
        if (initial) setPreview(initial.getAttribute('data-hw-item'));
      } else {
        clearPreview();
      }
      trigger.setAttribute('aria-expanded', 'true');
      root.classList.add('has-work-pop');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          pop.classList.add('is-open');
        });
      });
    };

    const closePop = (options = {}) => {
      window.clearTimeout(openTimer);
      window.clearTimeout(closeTimer);
      if (!open) return;
      if (pinned && !options.force) return;
      open = false;
      pinned = false;
      pop.classList.remove('is-open');
      pop.inert = true;
      trigger.setAttribute('aria-expanded', 'false');
      root.classList.remove('has-work-pop');
      hideFan(false);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (!open) {
          pop.hidden = true;
          hideFan(true);
          items.forEach((item) => item.classList.remove('is-active'));
          fanKey = '';
        }
      }, 340);
    };

    closeWorkPop = (options = {}) => {
      closePop({ force: true });
      if (options.focusTrigger) {
        suppressFocus = Date.now() + 350;
        trigger.focus({ preventScroll: true });
      }
    };

    const scheduleOpen = () => {
      window.clearTimeout(openTimer);
      window.clearTimeout(closeTimer);
      openTimer = window.setTimeout(() => openPop(), 70);
    };

    const scheduleClose = (delay = 220) => {
      window.clearTimeout(openTimer);
      window.clearTimeout(closeTimer);
      if (pinned) return;
      closeTimer = window.setTimeout(() => closePop(), delay);
    };

    trigger.addEventListener('pointerenter', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      scheduleOpen();
    });
    trigger.addEventListener('pointerleave', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      scheduleClose();
    });
    pop.addEventListener('pointerenter', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      window.clearTimeout(closeTimer);
      window.clearTimeout(openTimer);
    });
    pop.addEventListener('pointerleave', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      scheduleClose(240);
    });

    trigger.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (open && pinned) {
        closePop({ force: true });
        return;
      }
      openPop({ pin: true });
    });

    trigger.addEventListener('focus', () => {
      if (Date.now() < suppressFocus || Date.now() < suppressWorkPopFocus) return;
      if (!open) openPop();
    });

    const onFocusOut = () => {
      window.setTimeout(() => {
        if (!open || pinned) return;
        const active = document.activeElement;
        if (active === trigger || pop.contains(active)) return;
        closePop({ force: true });
      }, 0);
    };
    trigger.addEventListener('focusout', onFocusOut);
    pop.addEventListener('focusout', onFocusOut);

    const focusRow = (index) => {
      if (!items.length) return;
      const target = items[(index + items.length) % items.length];
      if (target) target.focus({ preventScroll: false });
    };

    trigger.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)) {
        if (!open) openPop();
        const activeIndex = Math.max(0, items.findIndex((item) => item.classList.contains('is-active')));
        event.preventDefault();
        focusRow(activeIndex);
      } else if (event.key === 'ArrowUp') {
        if (!open) openPop();
        event.preventDefault();
        const all = $('.hw-all', pop);
        if (all) all.focus({ preventScroll: false });
      }
    });

    pop.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const current = items.indexOf(document.activeElement);
      if (current === -1) return;
      event.preventDefault();
      focusRow(current + (event.key === 'ArrowDown' ? 1 : -1));
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        closeWorkPop({ focusTrigger: true });
      });
    }

    pop.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const link = event.target.closest('a[href]');
      if (link) closePop({ force: true });
    });

    document.addEventListener(
      'pointerdown',
      (event) => {
        if (!open) return;
        if (pop.contains(event.target) || trigger.contains(event.target)) return;
        closePop({ force: true });
      },
      true
    );

    const onViewportChange = () => {
      if (!open) return;
      positionPop();
      if (pop.dataset.place === 'sheet') {
        hideFan(true);
        const active = items.find((item) => item.classList.contains('is-active')) || items[0];
        if (active) setPreview(active.getAttribute('data-hw-item'));
      } else if (fanKey) {
        showFan();
      }
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, { passive: true });

    let rowLeaveTimer = 0;
    items.forEach((item) => {
      const key = item.getAttribute('data-hw-item');
      item.addEventListener('pointerenter', (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        window.clearTimeout(rowLeaveTimer);
        setPreview(key);
      });
      item.addEventListener('pointerleave', (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        window.clearTimeout(rowLeaveTimer);
        rowLeaveTimer = window.setTimeout(() => {
          if (!open || pop.dataset.place === 'sheet') return;
          if (items.some((row) => row.matches(':hover'))) return;
          clearPreview();
        }, 60);
      });
      item.addEventListener('focus', () => {
        if (lastPointerType === 'mouse' || lastPointerType === 'touch') return;
        window.clearTimeout(rowLeaveTimer);
        setPreview(key);
      });
      item.addEventListener('click', (event) => {
        if (lastPointerType === 'mouse' || event.detail === 0) return;
        if (!item.classList.contains('is-active')) {
          /* touch: first tap only previews the project, second tap opens it */
          event.preventDefault();
          setPreview(key);
          if (stageEl && clip.scrollHeight > clip.clientHeight + 4) {
            const top = Math.max(0, stageEl.offsetTop - 8);
            if (clip.scrollTo) clip.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
            else clip.scrollTop = top;
          }
        }
      });
    });

    if (pop.dataset.place === 'sheet') {
      const initial = items.find((item) => item.classList.contains('is-active')) || items[0];
      if (initial) updateFan(initial.getAttribute('data-hw-item'), false);
    }
  };

  /* ---------- hero photo: hover wakes the corner badges, tap toggles them ---------- */

  const initPhotoWake = () => {
    const photo = $('.hero-photo');
    if (!photo) return;
    photo.addEventListener('click', (event) => {
      if (event.target.closest('.corner')) return;
      photo.classList.toggle('is-awake');
    });
    document.addEventListener('click', (event) => {
      if (!photo.contains(event.target)) photo.classList.remove('is-awake');
    });
  };

  /* ---------- mini character: pupils follow the pointer wherever it goes ---------- */

  const initMiniEyes = () => {
    const mini = $('.hero-mini');
    const art = mini ? $('.hero-mini__art', mini) : null;
    const eyes = mini ? $$('.zm-eye', mini) : [];
    if (!art || !eyes.length) return;
    let raf = 0;
    let px = 0;
    let py = 0;
    const apply = () => {
      raf = 0;
      const r = art.getBoundingClientRect();
      if (!r.width) return;
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.255;
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, dist / 150);
      const tx = (dx / dist) * 3.1 * reach;
      const ty = (dy / dist) * 2.1 * reach;
      const tr = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`;
      for (let i = 0; i < eyes.length; i += 1) eyes[i].style.transform = tr;
    };
    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        px = event.clientX;
        py = event.clientY;
        if (!raf) raf = window.requestAnimationFrame(apply);
      },
      { passive: true }
    );
  };

  /* ---------- background: falling code / 0-1 rain ---------- */

  const rainCanvas = $('#fx-rain');
  const initRain = () => {
    if (!rainCanvas || !rainCanvas.getContext) return;
    const ctx = rainCanvas.getContext('2d');
    if (!ctx) return;
    const still = reducedMotion.matches;
    const GLYPHS = ['0', '1', '0', '1', '0', '1', '{ }', '=>', '</>', '01', '10', 'const', 'let', 'if', 'fn', '++', '&&', '0x1', '();', '#', '::', '!=', '==', '0', '1'];
    let W = 0;
    let H = 0;
    let colW = 30;
    let rowH = 21;
    let cols = 0;
    let rows = 0;
    let drops = [];
    let last = 0;
    let seed = 20261225;
    let resizeTimer = 0;

    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const palette = () => {
      const dark = root.getAttribute('data-theme') !== 'light';
      return dark
        ? ['200, 242, 74', '126, 166, 255', '233, 238, 251', '224, 138, 123']
        : ['44, 90, 224', '31, 68, 180', '42, 20, 24', '43, 166, 115'];
    };

    const makeDrop = (col, startY) => {
      const bitsOnly = rnd() < 0.58;
      const len = 3 + Math.floor(rnd() * 7);
      const speed = 0.019 + rnd() * 0.043;
      const glyphs = [];
      for (let i = 0; i < len; i += 1) {
        if (bitsOnly || rnd() < 0.55) glyphs.push(rnd() < 0.5 ? '0' : '1');
        else glyphs.push(GLYPHS[Math.floor(rnd() * GLYPHS.length)]);
      }
      return {
        col,
        y: startY,
        len,
        speed,
        glyphs,
        color: Math.floor(rnd() * 4),
        alpha: 0.45 + rnd() * 0.45
      };
    };

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth;
      H = window.innerHeight;
      rainCanvas.width = Math.round(W * dpr);
      rainCanvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      colW = W < 720 ? 27 : 31;
      rowH = 21;
      cols = Math.ceil(W / colW) + 1;
      rows = Math.ceil(H / rowH) + 1;
      const old = drops;
      drops = [];
      for (let c = 0; c < cols; c += 1) {
        if (c % 3 === 1) continue; /* a little air between columns */
        const prev = old.find((d) => d.col === c);
        if (prev) {
          prev.y = prev.y > rows ? -rnd() * rows : prev.y;
          drops.push(prev);
        } else {
          drops.push(makeDrop(c, -rnd() * rows));
        }
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      const pal = palette();
      ctx.textBaseline = 'top';
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      for (let i = 0; i < drops.length; i += 1) {
        const d = drops[i];
        const x = d.col * colW + 6;
        for (let j = 0; j < d.len; j += 1) {
          const row = Math.floor(d.y) - j;
          if (row < 0 || row >= rows) continue;
          const glyph = d.glyphs[j % d.glyphs.length];
          const fade = 1 - j / d.len;
          const isHead = j === 0;
          const a = (isHead ? 0.22 : 0.026 + 0.092 * fade * fade) * d.alpha;
          ctx.fillStyle = 'rgba(' + pal[d.color] + ',' + a.toFixed(3) + ')';
          ctx.fillText(glyph, x, row * rowH);
        }
      }
    };

    const step = (mult) => {
      for (let i = 0; i < drops.length; i += 1) {
        const d = drops[i];
        d.y += d.speed * mult;
        if (d.y - d.len > rows) drops[i] = makeDrop(d.col, -rnd() * 5);
      }
    };

    const tick = (now) => {
      window.requestAnimationFrame(tick);
      if (!last) last = now;
      const delta = Math.min(96, now - last);
      last = now;
      if (document.hidden || root.classList.contains('has-panel')) return;
      step(delta / 16.667);
      draw();
    };

    resize();
    if (still) {
      draw();
      return;
    }
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resize();
        draw();
      }, 160);
    });
    window.requestAnimationFrame(tick);
  };

  /* ---------- GitHub activity: live counts if online, snapshot if not ---------- */

  const GH_USER = 'ziadassahii';
  const GH_FALLBACK = {
    total: 10,
    repos: 2,
    followers: 1,
    from: '2025-12-21',
    to: '2026-12-25',
    active: {
      '2026-10-05': { count: 2, level: 3 },
      '2026-10-06': { count: 3, level: 4 },
      '2026-10-08': { count: 1, level: 2 },
      '2026-10-09': { count: 2, level: 3 },
      '2026-11-25': { count: 2, level: 3 }
    }
  };
  const GH_DAY = 86400000;
  const GH_LOCALES = { en: 'en-GB', ar: 'ar-EG', de: 'de-DE', es: 'es-ES' };
  const ghState = {
    ready: false,
    days: [],
    total: GH_FALLBACK.total,
    repos: GH_FALLBACK.repos,
    followers: GH_FALLBACK.followers
  };

  const ghParse = (iso) => {
    const parts = String(iso).split('-').map(Number);
    return new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
  };
  const ghIso = (date) => date.toISOString().slice(0, 10);

  const ghSnapshotDays = () => {
    const days = [];
    const start = ghParse(GH_FALLBACK.from).getTime();
    const end = ghParse(GH_FALLBACK.to).getTime();
    for (let t = start; t <= end; t += GH_DAY) {
      const iso = ghIso(new Date(t));
      const hit = GH_FALLBACK.active[iso];
      days.push({ date: iso, count: hit ? hit.count : 0, level: hit ? hit.level : 0 });
    }
    return days;
  };

  const ghTemplate = (key, fallback) => dict[key] || FALLBACK[key] || fallback || '';

  const renderGitHub = () => {
    if (!ghState.days.length) return;
    const locale = GH_LOCALES[currentLang] || 'en-GB';
    const cells = new Array(ghParse(ghState.days[0].date).getUTCDay()).fill(null).concat(ghState.days);
    while (cells.length % 7 !== 0) cells.push(null);

    let monthFmt = null;
    let dayFmt = null;
    try {
      monthFmt = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
      dayFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    } catch (error) {
      /* Intl fallback below */
    }

    const dayTpl = ghTemplate('gh.day', '{n} contributions · {date}');
    let weeksHtml = '';
    for (let w = 0; w < cells.length; w += 7) {
      weeksHtml += '<span class="gh-week">';
      for (let d = 0; d < 7; d += 1) {
        const cell = cells[w + d];
        if (!cell) {
          weeksHtml += '<span class="gh-day is-empty" aria-hidden="true"></span>';
          continue;
        }
        const lvl = Math.max(0, Math.min(4, Number(cell.level) || 0));
        const dateLabel = dayFmt ? dayFmt.format(ghParse(cell.date)) : cell.date;
        const title = dayTpl.replace('{n}', String(cell.count)).replace('{date}', dateLabel);
        weeksHtml += `<span class="gh-day" data-level="${lvl}" data-count="${cell.count}" title="${title.replace(/"/g, '&quot;')}"></span>`;
      }
      weeksHtml += '</span>';
    }

    const aria = ghTemplate('gh.aria', '{n} contributions in the last year').replace('{n}', String(ghState.total));

    $$('[data-gh]').forEach((scope) => {
      const weeksEl = scope.querySelector('[data-gh-weeks]');
      const monthsEl = scope.querySelector('[data-gh-months]');
      const board = scope.querySelector('[data-gh-board]');
      if (!weeksEl || !monthsEl || !board) return;

      const totalEl = scope.querySelector('[data-gh-total]');
      const reposEl = scope.querySelector('[data-gh-repos]');
      const followersEl = scope.querySelector('[data-gh-followers]');
      if (totalEl) totalEl.textContent = String(ghState.total);
      if (reposEl) reposEl.textContent = String(ghState.repos);
      if (followersEl) followersEl.textContent = String(ghState.followers);

      weeksEl.innerHTML = weeksHtml;

      let monthsHtml = '';
      let lastMonth = -1;
      const weekNodes = weeksEl.children;
      const weekCount = weekNodes.length;
      for (let w = 0; w < weekCount; w += 1) {
        for (let d = 0; d < 7; d += 1) {
          const cell = cells[w * 7 + d];
          if (!cell) continue;
          const date = ghParse(cell.date);
          const month = date.getUTCMonth();
          if (month !== lastMonth) {
            lastMonth = month;
            const label = monthFmt ? monthFmt.format(date) : '';
            if (label && w < weekCount - 1) {
              monthsHtml += `<span class="gh-month" style="left:${weekNodes[w].offsetLeft}px">${label}</span>`;
            }
          }
          break;
        }
      }
      monthsEl.innerHTML = monthsHtml;
      board.setAttribute('aria-label', aria);
      weeksEl.setAttribute('aria-label', aria);

      /* narrow screens: start at the most recent weeks */
      board.scrollLeft = board.scrollWidth;
    });
  };

  const ghFetchJson = (url, ms) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), ms);
    return fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .finally(() => window.clearTimeout(timer));
  };

  const initGitHub = () => {
    if (!$('[data-gh]')) return;
    ghState.days = ghSnapshotDays();
    ghState.ready = true;
    renderGitHub();

    if (typeof fetch !== 'function') return;
    const sources = [
      ghFetchJson(`https://github-contributions-api.jogruber.de/v4/${GH_USER}?y=last`, 7000),
      ghFetchJson(`https://api.github.com/users/${GH_USER}`, 7000)
    ];
    Promise.allSettled(sources).then(([cal, user]) => {
      let changed = false;
      if (cal.status === 'fulfilled' && cal.value && Array.isArray(cal.value.contributions)) {
        const list = cal.value.contributions
          .filter((item) => item && typeof item.date === 'string')
          .map((item) => ({
            date: item.date,
            count: Math.max(0, Number(item.count) || 0),
            level: Math.max(0, Math.min(4, Number(item.level) || 0))
          }))
          .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        if (list.length) {
          ghState.days = list;
          const total = cal.value.total && Number(cal.value.total.lastYear);
          ghState.total = Number.isFinite(total) && total >= 0 ? total : list.reduce((sum, day) => sum + day.count, 0);
          changed = true;
        }
      }
      if (user.status === 'fulfilled' && user.value && typeof user.value === 'object') {
        if (Number.isFinite(Number(user.value.public_repos))) {
          ghState.repos = Number(user.value.public_repos);
          changed = true;
        }
        if (Number.isFinite(Number(user.value.followers))) {
          ghState.followers = Number(user.value.followers);
          changed = true;
        }
      }
      if (changed) renderGitHub();
    }).catch(() => {});
  };

  /* ---------- LeetCode: live stats if online, snapshot if not ---------- */

  const LC_USER = 'ziadassahi';
  const LC_FALLBACK = {
    totalSolved: 0,
    easySolved: 0,
    mediumSolved: 0,
    hardSolved: 0,
    totalEasy: 982,
    totalMedium: 2166,
    totalHard: 1004,
    totalQuestions: 4152,
    ranking: 5000001,
    contributionPoint: 62
  };
  const lcState = { ready: false, data: Object.assign({}, LC_FALLBACK), live: false };

  const lcNumber = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  };

  const renderLeetCode = () => {
    const scope = $('[data-lc-card]');
    if (!scope || !lcState.ready) return;
    const d = lcState.data;
    const put = (selector, value) => {
      const el = $(selector, scope);
      if (el) el.textContent = String(value);
    };
    put('[data-lc-total]', lcNumber(d.totalSolved));
    put('[data-lc-total-q]', lcNumber(d.totalQuestions));
    put('[data-lc-easy]', lcNumber(d.easySolved));
    put('[data-lc-medium]', lcNumber(d.mediumSolved));
    put('[data-lc-hard]', lcNumber(d.hardSolved));
    put('[data-lc-easy-total]', lcNumber(d.totalEasy));
    put('[data-lc-medium-total]', lcNumber(d.totalMedium));
    put('[data-lc-hard-total]', lcNumber(d.totalHard));
    put('[data-lc-points]', lcNumber(d.contributionPoint));

    const bars = [
      ['[data-lc-easy-bar]', d.easySolved, d.totalEasy],
      ['[data-lc-medium-bar]', d.mediumSolved, d.totalMedium],
      ['[data-lc-hard-bar]', d.hardSolved, d.totalHard]
    ];
    bars.forEach(([selector, part, total]) => {
      const el = $(selector, scope);
      if (!el) return;
      const solved = lcNumber(part);
      const all = lcNumber(total);
      const pct = all > 0 ? Math.min(100, (solved / all) * 100) : 0;
      el.style.width = (solved > 0 ? Math.max(4, pct) : 0).toFixed(1) + '%';
    });

    const rankWrap = $('[data-lc-rank-wrap]', scope);
    const rank = lcNumber(d.ranking);
    const showRank = lcNumber(d.totalSolved) > 0 && rank > 0 && rank < 5000000;
    if (rankWrap) rankWrap.hidden = !showRank;
    if (showRank) {
      const meta = LANGS[currentLang] || LANGS.en || {};
      try {
        put('[data-lc-rank]', rank.toLocaleString(meta.locale || 'en-US'));
      } catch (error) {
        put('[data-lc-rank]', String(rank));
      }
    }
  };

  const initLeetCode = () => {
    const scope = $('[data-lc-card]');
    if (!scope) return;
    lcState.ready = true;
    const sync = $('[data-lc-sync]', scope);
    if (sync) sync.textContent = '@' + LC_USER;
    renderLeetCode();

    if (typeof fetch !== 'function') return;
    ghFetchJson(`https://leetcode-api-faisalshohag.vercel.app/${LC_USER}`, 7000)
      .then((data) => {
        if (!data || typeof data !== 'object' || data.errors) return;
        const next = Object.assign({}, LC_FALLBACK);
        Object.keys(LC_FALLBACK).forEach((key) => {
          if (Number.isFinite(Number(data[key]))) next[key] = Number(data[key]);
        });
        lcState.data = next;
        lcState.live = true;
        renderLeetCode();
      })
      .catch(() => {});
  };

  /* ---------- escape ---------- */

  const handleEscape = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (dialog && (dialog.open || dialog.hasAttribute('open'))) return;
    if (root.classList.contains('has-work-pop') && closeWorkPop) {
      event.preventDefault();
      closeWorkPop({ focusTrigger: true });
      return;
    }
    if (panelState.open) {
      event.preventDefault();
      closePanel({ push: true, restoreFocus: true });
    }
  };

  /* ---------- intro overlay: lift, skip ---------- */

  const initIntro = () => {
    const fxIntro = $('#fx-intro');
    if (!fxIntro || !root.classList.contains('fx-boot')) return;
    if (reducedMotion.matches) {
      root.classList.remove('fx-boot', 'fx-out');
      root.classList.add('hero-in');
      return;
    }

    const fxShowHero = () => root.classList.add('hero-in');
    let fxOut = false;
    let fxFinished = false;
    let fxBackup = 0;
    let fxEarly = 0;

    const fxSkip = (event) => {
      if (fxOut || fxFinished) return;
      if (event.type === 'keydown' && (event.metaKey || event.ctrlKey || event.altKey)) return;
      fxOut = true;
      root.classList.add('fx-out');
      fxShowHero();
      window.clearTimeout(fxBackup);
      fxEarly = window.setTimeout(fxFinish, 320);
    };

    function fxFinish() {
      if (fxFinished) return;
      fxFinished = true;
      root.classList.remove('fx-boot', 'fx-out');
      root.classList.add('fx-done', 'hero-in');
      window.clearTimeout(fxBackup);
      window.clearTimeout(fxEarly);
      window.removeEventListener('click', fxSkip, true);
      window.removeEventListener('keydown', fxSkip, true);
      window.removeEventListener('wheel', fxSkip, true);
      window.removeEventListener('touchmove', fxSkip, true);
    }

    fxIntro.addEventListener('animationstart', (event) => {
      /* start the hero choreography as the glass starts lifting, so the
         right-to-left entrance is already in motion when it reveals */
      if (event.target === fxIntro && event.animationName === 'fx-lift') fxShowHero();
    });
    fxIntro.addEventListener('animationend', (event) => {
      if (event.animationName === 'fx-lift') fxFinish();
    });
    window.addEventListener('click', fxSkip, true);
    window.addEventListener('keydown', fxSkip, true);
    window.addEventListener('wheel', fxSkip, true);
    window.addEventListener('touchmove', fxSkip, true);
    fxBackup = window.setTimeout(fxFinish, 2350);
  };

  /* ---------- boot ---------- */

  const initThemeSync = () => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event) => {
      let saved = null;
      try {
        saved = localStorage.getItem('site-theme');
      } catch (error) {
        /* ignore */
      }
      if (saved !== 'light' && saved !== 'dark') paintTheme(event.matches ? 'dark' : 'light');
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  };

  const init = () => {
    paintTheme(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
      });
    }
    initThemeSync();

    panels.forEach((panel) => {
      panel.classList.remove('is-open');
      setPanelInert(panel, true);
    });
    if (stage) {
      stage.inert = false;
      stage.removeAttribute('aria-hidden');
    }

    initVideos();
    initNote();
    initMiniEyes();
    initPhotoWake();
    initWorkPop();
    initRain();
    initIntro();
    if (!root.classList.contains('fx-boot')) root.classList.add('hero-in');
    initGitHub();
    initLeetCode();

    $$('[data-panel-close]').forEach((btn) => {
      btn.addEventListener('click', () => closePanel({ push: true, restoreFocus: true }));
    });

    routeFromLocation({ initial: true });
    applyLanguage(currentLang, { persist: false });

    window.addEventListener('popstate', () => routeFromLocation({ initial: false }));
    window.addEventListener('hashchange', () => routeFromLocation({ initial: false }));
    document.addEventListener('click', handleInternalLink);
    document.addEventListener('keydown', handleEscape);
  };

  init();
})();
