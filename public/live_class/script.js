/**
 * SmartTute Live Class player
 * Runs one Class Organizer checkpoint at a time, rendering the selected
 * tuteModule question (title, latex, images, answer boxes).
 *
 * Session & class data is now fetched from the API (/api/sessions, /api/classes).
 * Students must enter their name (via name-gate modal) before joining.
 */

(function () {
  const STORE_KEY = 'smarttute_published_classes'; // localStorage fallback for classes

  /* ──────────────────────────────────────────────────────
   *  Shell UI (nav, theme, chat, help)
   * ────────────────────────────────────────────────────── */
  const menuButton = document.querySelector('#menuButton');
  const sideMenu = document.querySelector('#sideMenu');
  const menuBackdrop = document.querySelector('#menuBackdrop');

  function setMenu(open) {
    sideMenu.classList.toggle('open', open);
    menuBackdrop.classList.toggle('visible', open);
    menuButton.setAttribute('aria-expanded', open);
    menuButton.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  }
  if (menuButton) menuButton.onclick = () => setMenu(!sideMenu.classList.contains('open'));
  const closeMenu = document.querySelector('#closeMenu');
  if (closeMenu) closeMenu.onclick = () => setMenu(false);
  if (menuBackdrop) menuBackdrop.onclick = () => setMenu(false);

  const themeToggle = document.querySelector('#themeToggle');
  if (themeToggle) {
    const savedTheme = localStorage.getItem('smarttute_theme') || localStorage.getItem('theme');
    if (savedTheme === 'dark' || (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.body.classList.add('dark-mode');
      themeToggle.textContent = '☾';
      themeToggle.setAttribute('aria-label', 'Switch to light mode');
    }
    themeToggle.onclick = () => {
      const isDark = document.body.classList.toggle('dark-mode');
      themeToggle.textContent = isDark ? '☾' : '☼';
      themeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
      localStorage.setItem('smarttute_theme', isDark ? 'dark' : 'light');
      localStorage.setItem('theme', isDark ? 'dark' : 'light');
    };
  }

  const flagQuestionButton = document.querySelector('#flagQuestionButton');
  const helpMessage = document.querySelector('#helpMessage');
  if (flagQuestionButton && helpMessage) {
    flagQuestionButton.onclick = () => {
      const isActive = flagQuestionButton.classList.toggle('active');
      flagQuestionButton.setAttribute('aria-pressed', isActive);
      flagQuestionButton.setAttribute('aria-label', isActive ? 'Cancel help request' : 'Ask for help with this question');
      flagQuestionButton.title = isActive ? 'Cancel help request' : 'Ask for help';
      helpMessage.textContent = isActive ? 'You asked for help' : 'Help request cancelled';
      helpMessage.classList.remove('hidden');
      if (!isActive) setTimeout(() => helpMessage.classList.add('hidden'), 1800);
    };
  }

  const chatToggles = document.querySelectorAll('.chat-toggle');
  const chatPanel = document.querySelector('#chatPanel');

  function setChat(open) {
    if (!chatPanel) return;
    chatPanel.classList.toggle('open', open);
    chatToggles.forEach((btn) => {
      btn.setAttribute('aria-expanded', open);
      btn.setAttribute('aria-label', open ? 'Close lesson chat' : 'Open lesson chat');
      btn.classList.toggle('active', open);
    });
    if (open) {
      const ci = document.getElementById('chatInput');
      if (ci) ci.focus();
    }
  }
  chatToggles.forEach((btn) => { btn.onclick = () => setChat(!chatPanel.classList.contains('open')); });
  const closeChat = document.querySelector('#closeChat');
  if (closeChat) closeChat.onclick = () => setChat(false);

  /* Chat globals — set after student joins so chat.js can start */
  function initChatContext(sessionId, studentId, studentName) {
    window._chatSessionId = sessionId;
    window._chatStudentId = studentId;
    window._chatStudentName = studentName;
  }

  /* ──────────────────────────────────────────────────────
   *  DOM refs
   * ────────────────────────────────────────────────────── */
  // Name gate (new)
  const nameGate = document.querySelector('#nameGate');
  const nameGateForm = document.querySelector('#nameGateForm');
  const nameGateTitle = document.querySelector('#nameGateTitle');
  const nameGateDesc = document.querySelector('#nameGateDesc');
  const nameGateSessionLabel = document.querySelector('#nameGateSessionLabel');
  const studentNameInput = document.querySelector('#studentNameInput');
  const nameGateError = document.querySelector('#nameGateError');
  const btnJoinSession = document.querySelector('#btnJoinSession');

  // Code gate (fallback)
  const classCodeGate = document.querySelector('#classCodeGate');
  const classCodeForm = document.querySelector('#classCodeForm');
  const classCodeInput = document.querySelector('#classCodeInput');
  const classCodeError = document.querySelector('#classCodeError');

  // Main lesson
  const liveClassPage = document.querySelector('#liveClassPage');
  const liveClassTitle = document.querySelector('#liveClassTitle');
  const liveClassMeta = document.querySelector('#liveClassMeta');
  const classMissing = document.querySelector('#classMissing');
  const classMissingCopy = document.querySelector('#classMissingCopy');
  const btnReenterCode = document.querySelector('#btnReenterCode');
  const videoLoader = document.querySelector('#videoLoader');
  const videoLoaderText = document.querySelector('#videoLoaderText');
  const videoLoaderSubstatus = document.querySelector('#videoLoaderSubstatus');
  const videoLoaderProgress = document.querySelector('#videoLoaderProgress');
  const connectAudioButton = document.querySelector('#connectAudioButton');
  const questionBox = document.querySelector('#questionBox');
  const waiting = document.querySelector('#waitingQuestion');
  const waitingHeading = document.querySelector('#waitingHeading');
  const waitingCopy = document.querySelector('#waitingCopy');
  const activeBox = document.querySelector('#activeQuestion');
  const questionTimerEl = document.querySelector('#questionTimer');
  const questionTimerAnnouncement = document.querySelector('#questionTimerAnnouncement');
  const questionCount = document.querySelector('#questionCount');
  const liveQBadge = document.querySelector('#liveQBadge');
  const questionTitle = document.querySelector('#questionTitle');
  const questionMarks = document.querySelector('#questionMarks');
  const questionBody = document.querySelector('#questionBody');
  const liveTuteQuestion = document.querySelector('#liveTuteQuestion');
  const answers = document.querySelector('#answers');
  const feedback = document.querySelector('#feedback');
  const continueButton = document.querySelector('#continueButton');
  const answerWaiting = document.querySelector('#answerWaiting');
  const editAnswerButton = document.querySelector('#editAnswerButton');
  const correctResultCard = document.querySelector('#correctResultCard');
  const wrongResultCard = document.querySelector('#wrongResultCard');
  const wrongReviewContainer = document.querySelector('#wrongReviewContainer');
  const correctProgressBar = document.querySelector('#correctProgressBar');
  const wrongProgressBar = document.querySelector('#wrongProgressBar');
  const celebrationCanvas = document.querySelector('#celebrationConfettiCanvas');

  /* ──────────────────────────────────────────────────────
   *  Confetti & Animated Results (Correct / Wrong)
   * ────────────────────────────────────────────────────── */
  const CORRECT_DURATION_MS = 5000; // Duration to show big animated checkmark before resuming video
  const WRONG_DURATION_MS = 8500; // Duration to show review of incorrect answer before resuming video

  let confettiAnimId = null;
  let progressAnimFrame = null;

  function runProgressBar(barEl, durationMs, card) {
    if (progressAnimFrame) cancelAnimationFrame(progressAnimFrame);
    if (barEl) barEl.style.width = '0%';
    let previousTime = performance.now();
    let elapsed = 0;
    let speed = 1;
    function tick(now) {
      const delta = Math.max(0, now - previousTime);
      previousTime = now;
      const hovered = card && window.matchMedia('(hover: hover)').matches && card.matches(':hover');
      const targetSpeed = hovered ? 0.2 : 1;
      const nextSpeed = targetSpeed + (speed - targetSpeed) * Math.exp(-delta / 350);
      elapsed += delta * (speed + nextSpeed) / 2;
      speed = nextSpeed;
      const progress = Math.min(elapsed / durationMs, 1);
      if (barEl) barEl.style.width = (progress * 100) + '%';
      if (progress < 1) {
        progressAnimFrame = requestAnimationFrame(tick);
      } else {
        progressAnimFrame = null;
        dismissQuestionBoxAnimated();
      }
    }
    progressAnimFrame = requestAnimationFrame(tick);
  }

  function showCorrectCelebration() {
    // Hide active question card immediately to reveal big animated checkmark
    if (activeBox) activeBox.classList.add('hidden');
    if (wrongResultCard) wrongResultCard.classList.add('hidden');

    if (correctResultCard) {
      correctResultCard.classList.remove('hidden');
      runProgressBar(correctProgressBar, CORRECT_DURATION_MS, correctResultCard);
    }

    if (celebrationCanvas) {
      runConfetti(celebrationCanvas, CORRECT_DURATION_MS);
    }
  }

  function showWrongAnswerReview(details) {
    // Hide active question card immediately to reveal wrong answer review
    if (activeBox) activeBox.classList.add('hidden');
    if (correctResultCard) correctResultCard.classList.add('hidden');

    if (wrongReviewContainer) {
      wrongReviewContainer.innerHTML = '';
      const items = (details && details.items) ? details.items : [];

      if (items.length > 0) {
        items.forEach((item) => {
          const card = document.createElement('div');
          card.className = 'review-item-card';
          card.innerHTML =
            (item.questionTitle ? '<div class="review-question-label"><i class="fa-solid fa-circle-question"></i> ' + escapeHtml(item.questionTitle) + '</div>' : '') +
            '<div class="review-answers-row">' +
            '<div class="review-badge-box user-answer">' +
            '<span class="review-badge-title"><i class="fa-solid fa-xmark"></i> Your Answer</span>' +
            '<span class="review-badge-value">' + escapeHtml(item.studentAnswer || '(No answer provided)') + '</span>' +
            '</div>' +
            '<div class="review-badge-box correct-answer">' +
            '<span class="review-badge-title"><i class="fa-solid fa-check"></i> Correct Answer</span>' +
            '<span class="review-badge-value">' + escapeHtml(item.correctAnswer || '-') + '</span>' +
            '</div>' +
            '</div>';
          wrongReviewContainer.appendChild(card);
        });
      } else {
        const card = document.createElement('div');
        card.className = 'review-item-card';
        card.innerHTML =
          '<div class="review-question-label"><i class="fa-solid fa-circle-question"></i> ' + escapeHtml(details.questionTitle || 'Checkpoint Question') + '</div>' +
          '<div class="review-answers-row">' +
          '<div class="review-badge-box user-answer">' +
          '<span class="review-badge-title"><i class="fa-solid fa-xmark"></i> Your Answer</span>' +
          '<span class="review-badge-value">' + escapeHtml(details.studentAnswer || '(Incorrect)') + '</span>' +
          '</div>' +
          '<div class="review-badge-box correct-answer">' +
          '<span class="review-badge-title"><i class="fa-solid fa-check"></i> Correct Answer</span>' +
          '<span class="review-badge-value">' + escapeHtml(details.correctAnswer || '-') + '</span>' +
          '</div>' +
          '</div>';
        wrongReviewContainer.appendChild(card);
      }
      renderKatex(wrongReviewContainer);
    }

    if (wrongResultCard) {
      wrongResultCard.classList.remove('hidden');
      runProgressBar(wrongProgressBar, WRONG_DURATION_MS, wrongResultCard);
    }
  }

  function resetCelebrationUI() {
    if (activeBox) activeBox.classList.remove('answered-correct-card');
    if (correctResultCard) correctResultCard.classList.add('hidden');
    if (wrongResultCard) wrongResultCard.classList.add('hidden');
    if (progressAnimFrame) {
      cancelAnimationFrame(progressAnimFrame);
      progressAnimFrame = null;
    }
    if (correctProgressBar) correctProgressBar.style.width = '0%';
    if (wrongProgressBar) wrongProgressBar.style.width = '0%';
    if (confettiAnimId) {
      cancelAnimationFrame(confettiAnimId);
      confettiAnimId = null;
    }
    if (celebrationCanvas) {
      const ctx = celebrationCanvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, celebrationCanvas.width, celebrationCanvas.height);
    }
  }

  function runConfetti(canvas, durationMs) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || canvas.offsetWidth || 800;
    canvas.height = rect.height || canvas.offsetHeight || 400;

    const colors = ['#22c55e', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#10b981'];
    const particles = [];
    const particleCount = 70;

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: canvas.width * (0.35 + Math.random() * 0.3),
        y: canvas.height * 0.4 + (Math.random() * 40 - 20),
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() * -12) - 3,
        size: Math.random() * 7 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 12,
        alpha: 1,
        gravity: 0.32,
        shape: Math.random() > 0.4 ? 'rect' : 'circle'
      });
    }

    const start = performance.now();
    if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

    function frame(now) {
      const elapsed = now - start;
      const progress = Math.min(elapsed / durationMs, 1);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.rotation += p.rotSpeed;
        p.alpha = Math.max(0, 1 - progress);

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);

        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      if (progress < 1) {
        confettiAnimId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        confettiAnimId = null;
      }
    }
    confettiAnimId = requestAnimationFrame(frame);
  }

  /* ──────────────────────────────────────────────────────
   *  Helpers
   * ────────────────────────────────────────────────────── */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeAnswer(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function checkAnswerMatchMulti(userVal, expectedStr) {
    if (!userVal && !expectedStr) return true;
    if (!userVal || !expectedStr) return false;
    const u = normalizeAnswer(userVal);
    const variants = String(expectedStr).split(/,|\/|\bor\b/i).map(v => normalizeAnswer(v)).filter(Boolean);
    if (variants.length === 0) return u === normalizeAnswer(expectedStr);
    return variants.some(v => v === u);
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.ceil(sec || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  window.toggleLiveHotspotPopover = function (e, popoverId) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const targetPopover = document.getElementById(popoverId);
    if (!targetPopover) return;

    const isCurrentlyOpen = targetPopover.classList.contains('open');

    document.querySelectorAll('.hs-answer-popover.open').forEach(pop => {
      pop.classList.remove('open');
    });

    if (!isCurrentlyOpen) {
      targetPopover.classList.add('open');
      const inputField = targetPopover.querySelector('.hs-popover-input');
      if (inputField) {
        setTimeout(() => inputField.focus(), 50);
      }
    }
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.hs-answer-popover') && !e.target.closest('.hotspot-dot-wrap') && !e.target.closest('.hs-display-dot')) {
      document.querySelectorAll('.hs-answer-popover.open').forEach(pop => {
        pop.classList.remove('open');
      });
    }
  });

  function getClassIdFromUrl() { return new URLSearchParams(window.location.search).get('classId') || ''; }
  function getSessionIdFromUrl() { return new URLSearchParams(window.location.search).get('sessionId') || ''; }

  /* ──────────────────────────────────────────────────────
   *  API helpers
   * ────────────────────────────────────────────────────── */
  async function apiFetch(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const error = new Error(data.error || 'Request failed (' + res.status + ')'); error.status = res.status; throw error; }
    return data;
  }

  /* ──────────────────────────────────────────────────────
   *  Legacy localStorage helpers (fallback only)
   * ────────────────────────────────────────────────────── */
  function loadPublishedClassLocal(classId) {
    if (!classId) return null;
    try {
      const store = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
      // store may be object keyed by classId or array
      if (Array.isArray(store)) return store.find(c => c.classId === classId) || null;
      return store[classId] || null;
    } catch (err) {
      return null;
    }
  }

  /* ──────────────────────────────────────────────────────
   *  Session join window evaluation (for sync mode offset)
   * ────────────────────────────────────────────────────── */
  function getElapsedSec(session) {
    if (!session || session.mode === 'open_anytime') return 0;
    const start = new Date(session.startAt).getTime();
    if (isNaN(start)) return 0;
    return Math.max(0, Math.floor((Date.now() - start) / 1000));
  }

  /* ──────────────────────────────────────────────────────
   *  Gate helpers
   * ────────────────────────────────────────────────────── */
  function hideAll() {
    if (nameGate) nameGate.classList.add('hidden');
    if (classCodeGate) classCodeGate.classList.add('hidden');
    if (liveClassPage) liveClassPage.classList.add('hidden');
    if (classMissing) classMissing.classList.add('hidden');
  }

  function showNameGate(session) {
    hideAll();
    if (nameGateSessionLabel) nameGateSessionLabel.textContent = session.title || 'Live Class';
    if (nameGateTitle) nameGateTitle.textContent = 'Join Class';
    if (nameGateDesc) {
      if (session.mode === 'open_anytime') {
        nameGateDesc.textContent = 'Enter your name to join this open class.';
      } else {
        nameGateDesc.textContent = 'Enter your name to join the live session.';
      }
    }
    if (nameGateError) nameGateError.classList.add('hidden');
    if (studentNameInput) { studentNameInput.value = ''; studentNameInput.focus(); }
    if (nameGate) nameGate.classList.remove('hidden');
  }

  function showCodeGate(errorMsg) {
    hideAll();
    if (classCodeGate) classCodeGate.classList.remove('hidden');
    if (classCodeError) {
      if (errorMsg) {
        classCodeError.textContent = errorMsg;
        classCodeError.classList.remove('hidden');
      } else {
        classCodeError.classList.add('hidden');
      }
    }
    if (classCodeInput) { classCodeInput.focus(); classCodeInput.select(); }
  }

  function showNotFound(code) {
    hideAll();
    if (liveClassPage) liveClassPage.classList.remove('hidden');
    if (questionBox) questionBox.classList.add('hidden');
    if (videoLoader) videoLoader.classList.add('hidden');
    if (classMissing) classMissing.classList.remove('hidden');
    if (liveClassTitle) liveClassTitle.textContent = 'Not found';
    if (liveClassMeta) liveClassMeta.textContent = code || '';
    if (classMissingCopy) {
      classMissingCopy.textContent = 'No session found for "' + code + '". Ask your teacher for the correct Session ID.';
    }
  }

  function showJoinBlocked(message, session) {
    hideAll();
    if (liveClassPage) liveClassPage.classList.remove('hidden');
    if (questionBox) questionBox.classList.add('hidden');
    if (videoLoader) videoLoader.classList.add('hidden');
    if (classMissing) classMissing.classList.remove('hidden');
    if (liveClassTitle) liveClassTitle.textContent = 'Cannot join';
    if (liveClassMeta) liveClassMeta.textContent = session ? session.sessionId : '';
    if (classMissingCopy) classMissingCopy.textContent = message || 'Joining is not allowed right now.';
  }

  /* ──────────────────────────────────────────────────────
   *  Tute question renderer (unchanged from original)
   * ────────────────────────────────────────────────────── */
  function processLatexForLive(latexStr, answersMap, imagesMap) {
    if (!latexStr) return '';

    const placeholders = [];
    function createPlaceholder(content) {
      const token = '___LIVE_PH_' + placeholders.length + '___';
      placeholders.push({ token, content });
      return token;
    }

    let processed = String(latexStr)
      .replace(/(?:\\\[\s*)?\\\begin\{tikzpicture\}([\s\S]*?)\\\end\{tikzpicture\}(?:\s*\\\])?/g, () =>
        createPlaceholder('<div class="live-diagram-note"><i class="fa-solid fa-draw-polygon"></i> Diagram</div>'))
      .replace(/\\diagram\{[^}]+\}/g, () =>
        createPlaceholder('<div class="live-diagram-note"><i class="fa-solid fa-draw-polygon"></i> Diagram</div>'));

    processed = processed.replace(/\{image(?:_([a-zA-Z0-9_\-]+))?\}/g, (fullMatch, imgKey) => {
      const key = imgKey || 'image_1';
      const imgData = (imagesMap && (imagesMap[key] || imagesMap.image || imagesMap.image_1)) || null;

      if (!imgData || !imgData.dataUrl) {
        return createPlaceholder(
          '<div class="tute-figure-box align-center size-medium">' +
          '<div class="live-image-missing"><i class="fa-solid fa-image"></i><div>Image not available</div></div>' +
          '</div>'
        );
      }

      const alignClass = 'align-' + (imgData.align || 'center');
      const sizeClass = 'size-' + (imgData.size || 'medium');
      const captionHtml = imgData.caption ? '<div class="tute-figure-caption">' + escapeHtml(imgData.caption) + '</div>' : '';

      let hotspotsHtml = '';
      if (Array.isArray(imgData.hotspots)) {
        imgData.hotspots.forEach((hs, hsIdx) => {
          const ansConfig = (answersMap && answersMap[hs.tagId]) ? answersMap[hs.tagId] : {};
          const displayStyle = ansConfig.displayStyle || 'input';
          const customText = ansConfig.labelText || hs.label || ('Label ' + (hsIdx + 1));
          const tagId = escapeHtml(hs.tagId);
          const left = Number(hs.x) || 0;
          const top = Number(hs.y) || 0;

          if (displayStyle === 'label') {
            const ansCfg = (answersMap && answersMap[hs.tagId]) || {};
            const isSel = ansCfg.inputType === 'select' || (Array.isArray(ansCfg.options) && ansCfg.options.length > 0);
            let inputHtml = '<input type="text" class="tute-answer-input hs-live-input" data-ans-id="' + tagId + '" placeholder="Answer…" autocomplete="off" spellcheck="false">';
            if (isSel) {
              const opts = (Array.isArray(ansCfg.options) && ansCfg.options.length) ? ansCfg.options : ['Yes', 'No'];
              inputHtml = '<select class="tute-answer-input tute-answer-select hs-live-input" data-ans-id="' + tagId + '"><option value="">Select…</option>' + opts.map(o => '<option value="' + escapeHtml(o) + '">' + escapeHtml(o) + '</option>').join('') + '</select>';
            }
            hotspotsHtml += '<div class="hotspot-badge-wrap" style="left:' + left + '%;top:' + top + '%;"><span class="hs-display-badge"><i class="fa-solid fa-tag"></i> ' + escapeHtml(customText) + '</span>' + inputHtml + '</div>';
          } else if (displayStyle === 'dot') {
            const popoverId = 'popover_' + tagId + '_' + hsIdx;
            const ansCfg = (answersMap && answersMap[hs.tagId]) || {};
            const isSel = ansCfg.inputType === 'select' || (Array.isArray(ansCfg.options) && ansCfg.options.length > 0);
            let inputHtml = '<input type="text" class="tute-answer-input hs-popover-input" data-ans-id="' + tagId + '" placeholder="Answer…" autocomplete="off" spellcheck="false">';
            if (isSel) {
              const opts = (Array.isArray(ansCfg.options) && ansCfg.options.length) ? ansCfg.options : ['Yes', 'No'];
              inputHtml = '<select class="tute-answer-input tute-answer-select hs-popover-input" data-ans-id="' + tagId + '"><option value="">Select option…</option>' + opts.map(o => '<option value="' + escapeHtml(o) + '">' + escapeHtml(o) + '</option>').join('') + '</select>';
            }
            hotspotsHtml += '<div class="hotspot-dot-wrap" style="left:' + left + '%;top:' + top + '%;">' +
              '<span class="hs-display-dot" onclick="window.toggleLiveHotspotPopover(event, \'' + popoverId + '\')">' + (hsIdx + 1) + '</span>' +
              '<div class="hs-answer-popover" id="' + popoverId + '">' +
              '<div class="popover-arrow"></div>' +
              '<div class="popover-title"><i class="fa-solid fa-bullseye"></i> ' + escapeHtml(customText) + '</div>' +
              inputHtml +
              '</div>' +
              '</div>';
          } else if (displayStyle === 'checkbox') {
            hotspotsHtml += '<div class="hotspot-checkbox-wrap" style="left:' + left + '%;top:' + top + '%;"><label class="hs-checkbox-label"><input type="checkbox" class="tute-hs-checkbox" data-ans-id="' + tagId + '"><span>' + escapeHtml(customText) + '</span></label></div>';
          } else {
            const ansCfg = (answersMap && answersMap[hs.tagId]) || {};
            const isSel = ansCfg.inputType === 'select' || (Array.isArray(ansCfg.options) && ansCfg.options.length > 0);
            let inputHtml = '<input type="text" class="tute-answer-input" data-ans-id="' + tagId + '" placeholder="' + escapeHtml(customText) + '" autocomplete="off" spellcheck="false">';
            if (isSel) {
              const opts = (Array.isArray(ansCfg.options) && ansCfg.options.length) ? ansCfg.options : ['Yes', 'No'];
              inputHtml = '<select class="tute-answer-input tute-answer-select" data-ans-id="' + tagId + '"><option value="">Select…</option>' + opts.map(o => '<option value="' + escapeHtml(o) + '">' + escapeHtml(o) + '</option>').join('') + '</select>';
            }
            hotspotsHtml += '<div class="hotspot-input-wrap" style="left:' + left + '%;top:' + top + '%;">' + inputHtml + '</div>';
          }
        });
      }

      return createPlaceholder(
        '<div class="tute-figure-box ' + alignClass + ' ' + sizeClass + '" data-img-key="' + escapeHtml(key) + '">' +
        '<div style="position:relative;display:inline-block;max-width:100%;">' +
        '<img src="' + imgData.dataUrl + '" alt="' + escapeHtml(imgData.caption || 'Figure') + '" class="tute-figure-img">' +
        hotspotsHtml + '</div>' + captionHtml + '</div>'
      );
    });

    processed = processed.replace(/\{\{([a-zA-Z0-9_\-]+)\}\}/g, (fullMatch, tagId) => {
      const ansCfg = (answersMap && answersMap[tagId]) || {};
      const isSel = ansCfg.inputType === 'select' || ansCfg.inputType === 'multi' || (Array.isArray(ansCfg.options) && ansCfg.options.length > 0);
      if (isSel) {
        const opts = (Array.isArray(ansCfg.options) ? ansCfg.options : ['Yes', 'No']).filter(o => String(o).trim());
        const optionsHtml = opts.map((o, oIdx) => {
          const idAttr = 'live_mcq_' + tagId + '_' + oIdx;
          return '<label class="mcq-option-pill" for="' + idAttr + '">' +
            '<input type="' + (ansCfg.inputType === 'multi' ? 'checkbox' : 'radio') + '" id="' + idAttr + '" name="live_mcq_' + tagId + '" value="' + escapeHtml(o) + '" class="tute-answer-radio" data-ans-id="' + escapeHtml(tagId) + '">' +
            (ansCfg.inputType === 'multi' ? '' : '<span class="mcq-radio-custom"></span>') +
            '<span class="mcq-option-text">' + escapeHtml(o) + '</span>' +
            '</label>';
        }).join('');
        return createPlaceholder('<div class="mcq-options-container" data-ans-id="' + escapeHtml(tagId) + '"><div class="mcq-options-grid">' + optionsHtml + '</div></div>');
      }
      return '<span class="answer-box-container"><input type="text" class="tute-answer-input" data-ans-id="' + escapeHtml(tagId) + '" placeholder="Answer" aria-label="Answer" autocomplete="off" spellcheck="false"></span>';
    });

    processed = processed.replace(/(\\[[\\s\\S]*?\\]|\$\$[\\s\\S]*?\$\$)/g, (mathMatch) => createPlaceholder(mathMatch));

    processed = processed.split(/\n\s*\n/).map((p) => {
      const trimmed = p.trim();
      if (!trimmed) return '';
      return '<p style="margin-bottom:0.8rem;">' + trimmed.replace(/\n/g, '<br>') + '</p>';
    }).filter(Boolean).join('');

    placeholders.forEach((item) => {
      const paragraphWrapper = '<p style="margin-bottom:0.8rem;">' + item.token + '</p>';
      if (processed.includes(paragraphWrapper)) {
        processed = processed.replace(paragraphWrapper, item.content);
      } else {
        processed = processed.split(item.token).join(item.content);
      }
    });

    return processed;
  }

  function renderKatex(container) {
    if (!container || !window.renderMathInElement) return;
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option', 'input', 'select', 'svg'],
        ignoredClasses: ['tute-answer-input', 'answer-box-container', 'diagram-visual-box', 'tute-figure-box'],
        throwOnError: false
      });
    } catch (err) { console.error('KaTeX error:', err); }
  }

  function collectRenderedAnswerIds() {
    const ids = new Set();
    if (questionBody) {
      questionBody.querySelectorAll('[data-ans-id]').forEach((el) => {
        const id = el.getAttribute('data-ans-id');
        if (id) ids.add(id);
      });
    }
    return Array.from(ids);
  }

  /* ──────────────────────────────────────────────────────
   *  Class session state
   * ────────────────────────────────────────────────────── */
  let player = null;
  let ytApiLoading = false;
  let checkpoints = [];
  let activeIndex = -1;
  let activeQuestionIndex = 0;
  let answered = false;
  let savedAnswer = false;
  let selectedChoice = null;
  let lastGradeResult = null;
  let timerInterval = null;
  let timeLeft = 0;
  const completed = new Set();
  let pollInterval = null;
  let rewinding = false;
  let rewindInterval = null;

  function stopRewind(restoreAudio = true) {
    if (rewindInterval) clearInterval(rewindInterval);
    rewindInterval = null;
    if (rewinding && restoreAudio && player && !rewinding.wasMuted && player.unMute) {
      player.unMute();
      if (connectAudioButton) connectAudioButton.classList.add('hidden');
    }
    rewinding = false;
    document.getElementById('rewindOverlay').classList.add('hidden');
  }

  function startRewind(target) {
    if (!player || !player.seekTo || !player.getCurrentTime) return;
    stopRewind();
    const start = Math.max(0, target - 5);
    const originalPosition = player.getCurrentTime();
    rewinding = { wasMuted: player.isMuted ? player.isMuted() : true, reachedStart: false, start, originalPosition, lastPosition: null, played: 0 };
    document.getElementById('rewindOverlay').classList.remove('hidden');
    player.mute();
    player.seekTo(start, true);
    player.playVideo();
    rewindInterval = setInterval(() => {
      if (!rewinding || !player || !player.getCurrentTime) return;
      const position = player.getCurrentTime();
      if (!rewinding.reachedStart) {
        if (position >= rewinding.originalPosition - .25 || position > rewinding.start + 2) return;
        rewinding.reachedStart = true;
        rewinding.lastPosition = position;
        return;
      }
      const delta = position - rewinding.lastPosition;
      if (delta > 0 && delta < 1.5 && (!player.getPlayerState || player.getPlayerState() === 1)) rewinding.played += delta;
      rewinding.lastPosition = position;
      if (rewinding.played >= 5) stopRewind();
    }, 200);
  }

  function clearTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  }

  function updateTimerDisplay() {
    if (!questionTimerEl) return;
    questionTimerEl.textContent = '⏱ ' + formatTime(timeLeft);
    questionTimerEl.classList.toggle('urgent', timeLeft <= 10);
  }

  function startTimer(seconds) {
    clearTimer();
    timeLeft = Math.max(5, Number(seconds) || 60);
    const deadline = Date.now() + timeLeft * 1000;
    if (questionTimerAnnouncement) questionTimerAnnouncement.textContent = '';
    updateTimerDisplay();
    timerInterval = setInterval(() => {
      timeLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      updateTimerDisplay();
      if (questionTimerAnnouncement && (timeLeft === 30 || timeLeft === 10 || timeLeft === 0)) {
        questionTimerAnnouncement.textContent = timeLeft === 0 ? 'Time is up.' : timeLeft + ' seconds remaining.';
      }
      if (timeLeft <= 0) { clearTimer(); finishCheckpoint(true); }
    }, 1000);
  }

  function checkVideoTime() {
    if (rewinding) return;
    if (!player || !player.getCurrentTime) return;
    const cur = player.getCurrentTime();
    if (activeIndex > -1) {
      const current = checkpoints[activeIndex];
      if (current && current.type === 'understanding') {
        const duration = Math.max(5, Number(current.duration) || 60);
        const remaining = Math.max(0, Math.min(100, ((Number(current.time) || 0) + duration - cur) / duration * 100));
        document.getElementById('understandingProgressFill').style.width = remaining + '%';
        document.getElementById('understandingProgress').setAttribute('aria-valuenow', String(Math.round(remaining)));
      }
      if (!current || current.type !== 'understanding' || cur < (Number(current.time) || 0) + Math.max(5, Number(current.duration) || 60)) return;
      completed.add(activeIndex);
      document.getElementById('understandingOverlay').classList.add('hidden');
      activeIndex = -1;
    }
    const next = checkpoints.findIndex((cp, i) => !completed.has(i) && cur >= (Number(cp.time) || 0));
    if (next > -1) showCheckpoint(next);
  }

  // Developer helper to test question box presentation
  window.__showCheckpointTest = function (idx) {
    showCheckpoint(idx != null ? idx : (checkpoints.length ? 0 : -1));
  };

  function getCheckpointQuestions(checkpoint) {
    if (Array.isArray(checkpoint && checkpoint.questions) && checkpoint.questions.length) return checkpoint.questions;
    return checkpoint && checkpoint.question ? [checkpoint.question] : [];
  }

  function hasNextBatchQuestion() {
    const checkpoint = checkpoints[activeIndex];
    return activeQuestionIndex + 1 < getCheckpointQuestions(checkpoint).length;
  }

  function showCheckpoint(index, questionIndex) {
    const checkpoint = checkpoints[index];
    if (checkpoint && checkpoint.type === 'understanding') {
      activeIndex = index;
      const overlay = document.getElementById('understandingOverlay');
      const prompt = document.getElementById('understandingPrompt');
      const options = document.getElementById('understandingOptions');
      const duration = Math.max(5, Number(checkpoint.duration) || 60);
      const remaining = Math.max(0, Math.min(100, ((Number(checkpoint.time) || 0) + duration - player.getCurrentTime()) / duration * 100));
      document.getElementById('understandingProgressFill').style.width = remaining + '%';
      document.getElementById('understandingProgress').setAttribute('aria-valuenow', String(Math.round(remaining)));
      prompt.textContent = checkpoint.displayText || 'Did you understand?';
      options.replaceChildren();
      (Array.isArray(checkpoint.options) ? checkpoint.options : []).forEach(option => {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = option.label || 'Continue';
        button.onclick = () => {
          completed.add(index); overlay.classList.add('hidden'); activeIndex = -1;
          if (option.rewindTo != null && Number.isFinite(Number(option.rewindTo)) && Number(option.rewindTo) >= 0 && Number(option.rewindTo) < Number(checkpoint.time) && player && player.seekTo) {
            startRewind(Number(option.rewindTo));
          }
        };
        options.appendChild(button);
      });
      overlay.classList.remove('hidden');
      if (options.firstElementChild) options.firstElementChild.focus();
      return;
    }
    activeIndex = index;
    activeQuestionIndex = Number.isInteger(questionIndex) ? questionIndex : 0;
    answered = false;
    savedAnswer = false;
    selectedChoice = null;
    if (answerWaiting) answerWaiting.classList.add('hidden');
    if (liveTuteQuestion) liveTuteQuestion.inert = false;
    if (answers) answers.inert = false;
    lastGradeResult = null;
    resetCelebrationUI();
    cpStartTime = Date.now();
    const cp = checkpoints[index];
    const batchQuestions = getCheckpointQuestions(cp);
    const q = batchQuestions[activeQuestionIndex] || {};
    sendHeartbeat();

    if (cp.pauseVideo !== false && player && player.pauseVideo) player.pauseVideo();

    if (questionBox) {
      questionBox.classList.remove('hidden', 'question-box-collapsing');
    }
    if (waiting) waiting.classList.add('hidden');
    if (activeBox) activeBox.classList.remove('hidden');
    if (classMissing) classMissing.classList.add('hidden');

    questionCount.textContent = 'CHECKPOINT ' + (index + 1) + ' OF ' + checkpoints.length +
      (batchQuestions.length > 1 ? ' · QUESTION ' + (activeQuestionIndex + 1) + ' OF ' + batchQuestions.length : '');
    feedback.textContent = '';
    feedback.className = 'feedback';
    continueButton.disabled = false;
    continueButton.textContent = 'Submit answers';

    if (q.type === 'tute' || q.latex || q.images) {
      if (liveTuteQuestion) liveTuteQuestion.classList.remove('hidden');
      if (answers) { answers.classList.add('hidden'); answers.innerHTML = ''; }
      const sourceIndex = Array.isArray(cp.questionIndices) ? cp.questionIndices[activeQuestionIndex] : cp.questionIndex;
      if (liveQBadge) liveQBadge.textContent = 'Question ' + ((sourceIndex != null ? sourceIndex : index) + 1);
      if (questionTitle) questionTitle.textContent = q.title || 'Checkpoint question';
      if (questionMarks) questionMarks.textContent = q.marks != null ? '[' + q.marks + ' Marks]' : '';
      if (questionBody) {
        questionBody.innerHTML = processLatexForLive(q.latex || '', q.answers || {}, q.images || {});
        if (!q.latex && q.title) questionBody.innerHTML = '<p>' + escapeHtml(q.title) + '</p>' + questionBody.innerHTML;
        renderKatex(questionBody);
        if (window.SmartTuteInkFigure) window.SmartTuteInkFigure.enhanceTuteFigures(questionBody);
        const firstInput = questionBody.querySelector('input.tute-answer-input, input.live-text-input');
        if (firstInput) firstInput.focus();
      }
      if (continueButton) {
        continueButton.classList.remove('hidden');
        continueButton.disabled = false;
        continueButton.textContent = 'Submit Answer';
        if (collectRenderedAnswerIds().length === 1 && questionBody.querySelector('input.tute-answer-radio[type="radio"]') && !questionBody.querySelector('.tute-answer-input, .tute-hs-checkbox, input.tute-answer-radio[type="checkbox"]')) continueButton.classList.add('hidden');
      }
    } else {
      if (liveTuteQuestion) liveTuteQuestion.classList.add('hidden');
      if (answers) {
        answers.classList.remove('hidden');
        answers.classList.remove('answers-text');
        const options = Array.isArray(q.options) ? q.options : [];
        answers.innerHTML = options
          .map((option, i) => '<button type="button" class="answer" data-answer="' + i + '">' + escapeHtml(option) + '</button>')
          .join('');
      }
      if (liveQBadge) liveQBadge.textContent = 'Question';
      if (questionTitle) questionTitle.textContent = q.title || q.text || 'Quick check';
      if (questionMarks) questionMarks.textContent = '';
      if (questionBody) questionBody.innerHTML = q.text && q.title !== q.text ? '<p>' + escapeHtml(q.text) + '</p>' : '';
      if (continueButton) {
        continueButton.classList.add('hidden');
        continueButton.textContent = 'Submit Answer';
      }
    }

    startTimer(cp.duration || 60);
    questionBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  let lastGradeDetails = null;

  function gradeTuteQuestion(timedOut) {
    const cp = checkpoints[activeIndex];
    const q = getCheckpointQuestions(cp)[activeQuestionIndex] || {};
    const answersMap = q.answers || {};
    const ids = collectRenderedAnswerIds();
    let allCorrect = true;
    const missed = [];
    const reviewItems = [];
    const selectionDetails = [];
    let anyResponse = false;

    ids.forEach((id) => {
      const expected = answersMap[id] ? String(answersMap[id].correctAnswer || '').trim() : '';
      const checkbox = (questionBody || document).querySelector('input.tute-hs-checkbox[data-ans-id="' + id + '"]');
      const checkedRadio = (questionBody || document).querySelector('input.tute-answer-radio[data-ans-id="' + id + '"]:checked');
      const allRadios = (questionBody || document).querySelectorAll('input.tute-answer-radio[data-ans-id="' + id + '"]');
      const input = (questionBody || document).querySelector('.tute-answer-input[data-ans-id="' + id + '"], .tute-answer-select[data-ans-id="' + id + '"], input.live-text-input[data-ans-id="' + id + '"]');

      if (allRadios && allRadios.length > 0) {
        allRadios.forEach(r => r.disabled = true);
        const multi = answersMap[id] && answersMap[id].inputType === 'multi';
        const selected = Array.from(allRadios).filter(r => r.checked).map(r => normalizeAnswer(r.value));
        const targets = expected.split(',').map(normalizeAnswer).filter(Boolean);
        if (selected.length) anyResponse = true;
        if (multi) {
          selectionDetails.push({ answerId: id, selected: Array.from(allRadios).filter(r => r.checked).map(r => r.value), correct: expected.split(',').map(v => v.trim()).filter(Boolean) });
        }
        const val = multi ? selected.join(', ') : (checkedRadio ? checkedRadio.value : '');
        const ok = multi ? targets.length > 0 && selected.length === targets.length && targets.every(v => selected.includes(v)) : (expected ? checkAnswerMatchMulti(val, expected) : Boolean(val.trim()));
        allRadios.forEach(r => {
          const pill = r.closest('.mcq-option-pill');
          if (pill) {
            if (expected && (multi ? targets.includes(normalizeAnswer(r.value)) : checkAnswerMatchMulti(r.value, expected))) pill.classList.add('correct-target');
            if (r.checked) pill.classList.add(ok ? 'status-correct' : 'status-incorrect');
          }
        });
        reviewItems.push({
          questionTitle: q.title || 'Question item',
          studentAnswer: val || '(None selected)',
          correctAnswer: expected || '-'
        });
        if (!ok) { allCorrect = false; if (expected) missed.push(expected); }
        return;
      }

      if (checkbox && !input) {
        anyResponse = true; // An unchecked checkbox can itself be the intended answer.
        checkbox.disabled = true;
        const expectedBool = /^(true|yes|1|checked)$/i.test(expected);
        const ok = expected ? (checkbox.checked === expectedBool) : checkbox.checked;
        checkbox.parentElement && checkbox.parentElement.classList.add(ok ? 'correct' : 'wrong');
        reviewItems.push({
          questionTitle: q.title || 'Checkbox item',
          studentAnswer: checkbox.checked ? 'Checked' : 'Unchecked',
          correctAnswer: expectedBool ? 'Checked' : 'Unchecked'
        });
        if (!ok) { allCorrect = false; if (expected) missed.push(expected); }
        return;
      }
      if (!input) return;
      input.disabled = true;
      const userVal = input.value || '';
      if (userVal.trim()) anyResponse = true;
      const ok = expected ? checkAnswerMatchMulti(userVal, expected) : Boolean(userVal.trim());
      input.classList.add(ok ? 'correct' : 'wrong');
      reviewItems.push({
        questionTitle: q.title || 'Question answer',
        studentAnswer: userVal || '(Blank)',
        correctAnswer: expected || '-'
      });
      if (!ok) { allCorrect = false; if (expected) missed.push(expected); }
    });

    const isOk = (!ids.length || allCorrect);
    lastGradeResult = isOk;
    lastGradeDetails = {
      questionTitle: q.title || 'Question',
      items: reviewItems
    };

    if (!ids.length) { feedback.textContent = 'Answer recorded.'; feedback.className = 'feedback ok'; }
    else {
      feedback.textContent = allCorrect
        ? 'Correct — well done!'
        : (missed.length ? 'Not quite. Expected: "' + missed.join('", "') + '".' : 'Not quite — check your answers.');
      feedback.className = 'feedback ' + (allCorrect ? 'ok' : 'bad');
    }

    const timeTaken = (Date.now() - (cpStartTime || Date.now())) / 1000;
    const status = timedOut && !anyResponse && ids.length ? 'not_answered' : 'answered';
    reportResponse((cp.id || ('cp_' + activeIndex)) + ':' + activeQuestionIndex, status, isOk, timeTaken, selectionDetails.length ? selectionDetails : undefined);
    return isOk;
  }

  function gradeMcq(choice) {
    const cp = checkpoints[activeIndex];
    const q = getCheckpointQuestions(cp)[activeQuestionIndex] || {};
    const correct = typeof q.correct === 'number' ? q.correct : 0;
    const buttons = answers.querySelectorAll('button.answer');
    buttons.forEach((item, i) => { item.disabled = true; if (i === correct) item.classList.add('correct'); });
    const chosenBtn = answers.querySelector('[data-answer="' + choice + '"]');
    const isCorrect = choice === correct;
    lastGradeResult = isCorrect;
    if (!isCorrect && chosenBtn) chosenBtn.classList.add('wrong');
    feedback.textContent = isCorrect ? 'Correct — well done!' : 'Not quite. The correct answer is "' + ((q.options && q.options[correct]) || '') + '".';
    feedback.className = 'feedback ' + (isCorrect ? 'ok' : 'bad');

    const options = Array.isArray(q.options) ? q.options : [];
    lastGradeDetails = {
      questionTitle: q.title || q.text || 'Multiple Choice Question',
      studentAnswer: options[choice] != null ? options[choice] : '(No selection)',
      correctAnswer: options[correct] != null ? options[correct] : '-'
    };

    const timeTaken = (Date.now() - (cpStartTime || Date.now())) / 1000;
    reportResponse((cp.id || ('cp_' + activeIndex)) + ':' + activeQuestionIndex, 'answered', isCorrect, timeTaken);
    return isCorrect;
  }

  function finishCheckpoint(timedOut) {
    if (answered || activeIndex < 0) return;
    answered = true;
    clearTimer();
    sendHeartbeat();

    const cp = checkpoints[activeIndex];
    const q = getCheckpointQuestions(cp)[activeQuestionIndex] || {};

    if (q.type === 'tute' || q.latex || q.images) {
      lastGradeResult = gradeTuteQuestion(timedOut);
      if (timedOut) feedback.textContent = 'Time is up. ' + feedback.textContent;
    } else if (timedOut && selectedChoice !== null) {
      lastGradeResult = gradeMcq(selectedChoice);
    } else if (timedOut) {
      lastGradeResult = false;
      const buttons = answers.querySelectorAll('button.answer');
      if (buttons.length && !answers.querySelector('.answer.correct, .answer.wrong')) {
        const correct = typeof q.correct === 'number' ? q.correct : 0;
        buttons.forEach((item, i) => { item.disabled = true; if (i === correct) item.classList.add('correct'); });
      }
      feedback.textContent = 'Time is up. Moving on when you continue.';
      feedback.className = 'feedback bad';

      const timeTaken = (Date.now() - (cpStartTime || Date.now())) / 1000;
      reportResponse((cp.id || ('cp_' + activeIndex)) + ':' + activeQuestionIndex, 'not_answered', false, timeTaken);
    }

    if (!hasNextBatchQuestion()) completed.add(activeIndex);

    // Hide the continue button during results/auto-continue flow
    if (continueButton) {
      continueButton.classList.add('hidden');
    }
    if (answerWaiting) answerWaiting.classList.add('hidden');
    if (liveTuteQuestion) liveTuteQuestion.inert = false;
    if (answers) answers.inert = false;

    if (questionTimerEl) {
      questionTimerEl.textContent = timedOut ? 'Time up' : 'Done';
      questionTimerEl.classList.remove('urgent');
    }

    // Auto-continue animations
    if (lastGradeResult === true) {
      // Big animated checkmark
      showCorrectCelebration();
    } else {
      // Wrong answer review showing question, student answer, correct answer
      showWrongAnswerReview(lastGradeDetails || {
        questionTitle: q.title || 'Checkpoint question',
        studentAnswer: timedOut ? '(Timed out - no answer)' : '(Incorrect answer)',
        correctAnswer: (typeof q.correct === 'number' && q.options) ? q.options[q.correct] : 'See solution'
      });
    }
  }

  function dismissQuestionBoxAnimated() {
    if (!questionBox) return;

    // A batch stays in the question flow until every selected question is attempted.
    if (hasNextBatchQuestion()) {
      resetCelebrationUI();
      showCheckpoint(activeIndex, activeQuestionIndex + 1);
      return;
    }

    questionBox.classList.add('question-box-collapsing');
    setTimeout(() => {
      activeBox.classList.add('hidden');
      waiting.classList.remove('hidden');
      questionBox.classList.add('hidden');
      questionBox.classList.remove('question-box-collapsing');
      resetCelebrationUI();

      const videoCard = document.querySelector('.video-card');
      if (videoCard) videoCard.scrollIntoView({ behavior: 'smooth', block: 'start' });

      const moreLeft = completed.size < checkpoints.length;
      if (moreLeft && player && player.playVideo) {
        player.playVideo();
      } else if (!moreLeft && waitingHeading) {
        waitingHeading.textContent = 'Lesson complete';
        waitingCopy.textContent = 'You finished all checkpoints for this class.';
      }
      activeIndex = -1;
    }, 450);
  }

  if (answers) {
    answers.onclick = (event) => {
      const button = event.target.closest('.answer');
      if (!button || activeIndex < 0 || answered) return;
      selectedChoice = Number(button.dataset.answer);
      answers.querySelectorAll('.answer').forEach(item => item.classList.toggle('selected', item === button));
      if (!savedAnswer && continueButton) continueButton.click();
    };
  }

  if (questionBody) questionBody.addEventListener('change', event => {
    const target = event.target;
    if (answered || savedAnswer || !target.matches('input.tute-answer-radio[type="radio"]')) return;
    const ids = collectRenderedAnswerIds();
    if (ids.length !== 1 || questionBody.querySelector('.tute-answer-input, .tute-hs-checkbox, input.tute-answer-radio[type="checkbox"]')) return;
    if (continueButton) continueButton.click();
  });

  if (continueButton) {
    continueButton.onclick = () => {
      if (activeIndex < 0) return;
      const cp = checkpoints[activeIndex];
      const q = getCheckpointQuestions(cp)[activeQuestionIndex] || {};
      if (answered) return;
      const isTute = q.type === 'tute' || q.latex || q.images;
      if (!savedAnswer && !isTute && selectedChoice === null) {
        feedback.textContent = 'Choose an answer first.';
        return;
      }
      savedAnswer = !savedAnswer;
      if (answerWaiting) answerWaiting.classList.toggle('hidden', !savedAnswer);
      if (liveTuteQuestion) liveTuteQuestion.inert = savedAnswer;
      if (answers) answers.inert = savedAnswer;
      const autoSubmit = !isTute || (collectRenderedAnswerIds().length === 1 && questionBody.querySelector('input.tute-answer-radio[type="radio"]') && !questionBody.querySelector('.tute-answer-input, .tute-hs-checkbox, input.tute-answer-radio[type="checkbox"]'));
      continueButton.classList.toggle('hidden', savedAnswer || Boolean(autoSubmit));
      continueButton.textContent = savedAnswer ? 'Edit answer' : 'Save answer';
      feedback.textContent = '';
      if (savedAnswer && editAnswerButton) editAnswerButton.focus();
    };
  }
  if (editAnswerButton) editAnswerButton.onclick = () => {
    if (!savedAnswer || answered) return;
    continueButton.onclick();
    const choice = (questionBody && questionBody.querySelector('input.tute-answer-radio:checked')) || (answers && answers.querySelector('.answer.selected'));
    if (choice) choice.focus(); else continueButton.focus();
  };

  /* ──────────────────────────────────────────────────────
   *  YouTube API
   * ────────────────────────────────────────────────────── */
  function ensureYouTubeApi(callback) {
    if (window.YT && window.YT.Player) { callback(); return; }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (typeof prev === 'function') prev(); callback(); };
    if (!ytApiLoading) {
      ytApiLoading = true;
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.append(tag);
    }
  }

  /* ──────────────────────────────────────────────────────
   *  Start class
   * ────────────────────────────────────────────────────── */
  function startClass(classData, session, elapsedSecOverride) {
    stopRewind();
    document.getElementById('understandingOverlay').classList.add('hidden');
    hideAll();
    const videoComplete = document.querySelector('#videoComplete');
    if (videoComplete) videoComplete.classList.add('hidden');
    if (liveClassPage) liveClassPage.classList.remove('hidden');
    if (classMissing) classMissing.classList.add('hidden');
    if (questionBox) {
      questionBox.classList.add('hidden');
      questionBox.classList.remove('question-box-collapsing');
    }

    let sessionSeekSec = 0;
    if (session && session.playbackMode === 'sync') {
      sessionSeekSec = elapsedSecOverride != null ? elapsedSecOverride : getElapsedSec(session);
    }

    checkpoints = (classData.checkpoints || []).slice().sort((a, b) => (a.time || 0) - (b.time || 0));
    completed.clear();
    activeIndex = -1;
    activeQuestionIndex = 0;
    answered = false;
    clearTimer();
    resetCelebrationUI();
    if (pollInterval) { clearInterval(pollInterval); pollInterval = null; }

    if (liveClassTitle) liveClassTitle.textContent = (session && session.title) || classData.title || 'Interactive Lesson';
    if (liveClassMeta) {
      const bits = [];
      if (session && session.sessionId) bits.push(session.sessionId);
      else if (classData.classId) bits.push(classData.classId);
      bits.push(checkpoints.length + ' checkpoint' + (checkpoints.length === 1 ? '' : 's'));
      if (session) bits.push(session.playbackMode === 'sync' ? 'Synced playback' : 'From beginning');
      if (classData.tuteTitle) bits.push(classData.tuteTitle);
      liveClassMeta.textContent = bits.join(' · ');
    }
    if (waitingHeading) waitingHeading.textContent = checkpoints.length ? 'Watch for checkpoints' : 'No checkpoints in this class';
    if (waitingCopy) {
      waitingCopy.textContent = checkpoints.length
        ? (session && session.playbackMode === 'sync'
          ? 'Your video is synced to the main class clock. Checkpoints appear at the scheduled times.'
          : 'Continue watching. Only the question selected for each checkpoint will appear — one at a time.')
        : 'This class has a video but no question checkpoints yet.';
    }
    if (questionBox) questionBox.classList.add('hidden');
    if (waiting) waiting.classList.add('hidden');
    if (activeBox) activeBox.classList.add('hidden');
    if (videoLoader) {
      videoLoader.classList.remove('hidden');
      videoLoader.classList.remove('fading');
    }
    const lessonTitle = ((session && session.title) || classData.title || 'lesson');
    if (videoLoaderText) videoLoaderText.textContent = 'Loading "' + lessonTitle + '"…';
    if (videoLoaderSubstatus) videoLoaderSubstatus.textContent = 'Connecting to video stream…';
    if (videoLoaderProgress) videoLoaderProgress.style.width = '0%';
    if (connectAudioButton) connectAudioButton.classList.add('hidden');

    // Reveal the video only after five uninterrupted seconds of playback.
    const OVERLAY_HOLD_MS = 5000;
    let loaderDismissed = false;
    let revealTimer = null;
    let startPromptTimer = null;
    let playerReady = false;
    const bufferingOverlay = document.querySelector('#videoBuffering');
    const bufferingHint = document.querySelector('#videoBufferingHint');
    let bufferingWarning = null;

    function cancelReveal() {
      clearTimeout(revealTimer);
      revealTimer = null;
    }

    function clearBuffering() {
      clearTimeout(bufferingWarning);
      bufferingWarning = null;
      if (bufferingOverlay) bufferingOverlay.classList.add('hidden');
    }

    function showBuffering() {
      cancelReveal();
      clearBuffering();
      if (bufferingOverlay) bufferingOverlay.querySelector('p').textContent = 'Buffering… Please wait.';
      if (bufferingHint) bufferingHint.textContent = 'Your lesson will resume automatically.';
      if (bufferingOverlay) bufferingOverlay.classList.remove('hidden');
      bufferingWarning = setTimeout(() => {
        if (bufferingHint) bufferingHint.textContent = 'Taking longer than usual. Check your connection.';
      }, 10000);
    }

    function revealAfterPlayback() {
      if (loaderDismissed) {
        clearBuffering();
        return;
      }
      // Duplicate PLAYING events must not restart an existing countdown.
      if (revealTimer !== null) return;
      clearTimeout(startPromptTimer);
      clearTimeout(bufferingWarning);
      bufferingWarning = null;
      if (bufferingOverlay && !bufferingOverlay.classList.contains('hidden')) {
        bufferingOverlay.querySelector('p').textContent = 'Resuming lesson…';
        if (bufferingHint) bufferingHint.textContent = 'Preparing video playback…';
      }
      if (!loaderDismissed && videoLoaderSubstatus) {
        videoLoaderSubstatus.textContent = 'Preparing lesson playback…';
      }
      revealTimer = setTimeout(() => {
        revealTimer = null;
        loaderDismissed = true;
        if (videoLoaderProgress) videoLoaderProgress.style.width = '100%';
        if (videoLoader) {
          videoLoader.classList.add('hidden');
          videoLoader.classList.remove('fading');
        }
        if (connectAudioButton && player && player.isMuted()) connectAudioButton.classList.remove('hidden');
        clearBuffering();
      }, OVERLAY_HOLD_MS);
    }

    clearBuffering();

    function showAutoplayBlocked() {
      if (loaderDismissed) return;
      clearTimeout(startPromptTimer);
      if (videoLoaderSubstatus) videoLoaderSubstatus.textContent = 'Tap Connect audio to start the lesson.';
      if (connectAudioButton) connectAudioButton.classList.remove('hidden');
    }
    if (connectAudioButton) connectAudioButton.onclick = () => {
      if (!player || !playerReady) return;
      player.unMute();
      player.playVideo();
      connectAudioButton.classList.add('hidden');
    };
    startPromptTimer = setTimeout(() => {
      if (playerReady && videoLoaderSubstatus) videoLoaderSubstatus.textContent = 'Video is taking longer than expected to start. Please check your connection.';
      else if (videoLoaderSubstatus) videoLoaderSubstatus.textContent = 'Unable to load the video player. Check your connection and refresh the page.';
    }, 10000);

    const videoId = classData.videoId || 'M7lc1UVf-VE';

    ensureYouTubeApi(() => {
      if (player && player.destroy) { try { player.destroy(); } catch (e) { } player = null; }
      const mount = document.querySelector('#youtubePlayer');
      if (mount && mount.tagName !== 'DIV') {
        const fresh = document.createElement('div');
        fresh.id = 'youtubePlayer';
        fresh.title = 'Lesson video';
        mount.replaceWith(fresh);
      }
      player = new YT.Player('youtubePlayer', {
        videoId,
        playerVars: {
          autoplay: 1,
          cc_lang_pref: 'en',
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          start: Math.floor(sessionSeekSec) || 0
        },
        events: {
          onReady: (event) => {
            playerReady = true;
            event.target.mute();
            if (sessionSeekSec > 0) event.target.seekTo(sessionSeekSec, true);
            event.target.playVideo();
            clearTimeout(startPromptTimer);
            startPromptTimer = setTimeout(() => {
              if (!loaderDismissed && videoLoaderSubstatus) videoLoaderSubstatus.textContent = 'Video is taking longer than expected to start. Please check your connection.';
            }, 10000);
            pollInterval = setInterval(checkVideoTime, 250);


          },
          onAutoplayBlocked: showAutoplayBlocked,
          onStateChange: (event) => {
            if (event.data === YT.PlayerState.BUFFERING) {
              showBuffering();
            } else if (event.data === YT.PlayerState.PLAYING) {
              revealAfterPlayback();
            } else {
              cancelReveal();
            }
            if (event.data === YT.PlayerState.ENDED) {
              stopRewind();
              if (activeIndex >= 0 && checkpoints[activeIndex] && checkpoints[activeIndex].type === 'understanding') {
                completed.add(activeIndex); activeIndex = -1;
                document.getElementById('understandingOverlay').classList.add('hidden');
              }
              if (connectAudioButton) connectAudioButton.classList.add('hidden');
              clearBuffering();
              loaderDismissed = true;
              if (pollInterval) {
                clearInterval(pollInterval);
                pollInterval = null;
              }
              if (videoLoader) videoLoader.classList.add('hidden');
              // Hide the actual iframe as well as covering it with the completion panel.
              event.target.getIframe().style.visibility = 'hidden';
              if (videoComplete) videoComplete.classList.remove('hidden');
            } else if (event.data === YT.PlayerState.PLAYING) {
              event.target.getIframe().style.visibility = '';
              if (videoComplete) videoComplete.classList.add('hidden');
              if (!pollInterval) pollInterval = setInterval(checkVideoTime, 250);
            }
          },
          onError: () => {
            stopRewind();
            if (connectAudioButton) connectAudioButton.classList.add('hidden');
            clearTimeout(startPromptTimer);
            clearBuffering();
            loaderDismissed = true;
            cancelReveal();
            if (videoLoader) videoLoader.classList.add('hidden');
            if (bufferingHint) bufferingHint.textContent = 'The video could not play. Refresh the page to try again.';
            if (bufferingOverlay) {
              bufferingOverlay.querySelector('p').textContent = 'Unable to play lesson';
              bufferingOverlay.classList.remove('hidden');
            }
          }
        }
      });
    });
  }

  /* ──────────────────────────────────────────────────────
   *  Name gate form — called when sessionId is in the URL
   * ────────────────────────────────────────────────────── */
  let currentStudentId = null;
  let activeSessionObj = null;
  let cpStartTime = 0;
  let heartbeatInterval = null;

  function startHeartbeat(sessionId, studentId) {
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (!sessionId || !studentId) return;
    heartbeatInterval = setInterval(sendHeartbeat, 10000);
  }

  function sendHeartbeat() {
    if (!activeSessionObj || !currentStudentId) return;
    const cp = activeIndex >= 0 && !answered ? checkpoints[activeIndex] : null;
    const currentQuestion = cp ? (cp.id || ('cp_' + activeIndex)) + ':' + activeQuestionIndex : null;
    apiFetch('/api/sessions/' + encodeURIComponent(activeSessionObj.sessionId) + '/ping', {
      method: 'POST', body: { studentId: currentStudentId, currentQuestion }
    }).catch(() => {});
  }

  function reportResponse(cpId, status, isCorrect, timeTaken, selectionDetails) {
    if (!activeSessionObj || !currentStudentId || !cpId) return;
    apiFetch('/api/sessions/' + activeSessionObj.sessionId + '/response', {
      method: 'POST',
      body: {
        studentId: currentStudentId,
        cpId,
        status,
        isCorrect: Boolean(isCorrect),
        timeTaken: Math.round(timeTaken || 0),
        selectionDetails
      }
    }).catch(() => { });
  }

  let currentAccountPromise;
  function getCurrentAccount() {
    if (!currentAccountPromise) {
      currentAccountPromise = (window.AgraaSession || apiFetch('/api/auth/me')).then(data => data.user);
    }
    return currentAccountPromise;
  }

  async function joinAndStart(session, name, account) {
    const result = await apiFetch('/api/sessions/' + encodeURIComponent(session.sessionId) + '/join', {
      method: 'POST', body: { name }
    });
    currentStudentId = result.studentId;
    activeSessionObj = result.session || session;
    const actualName = account ? account.name : name;
    try {
      sessionStorage.setItem('st_join_' + session.sessionId, JSON.stringify({
        name: actualName, accountId: account ? account.id : 'guest'
      }));
    } catch (_) { }
    initChatContext(session.sessionId, currentStudentId, actualName);
    startHeartbeat(session.sessionId, currentStudentId);
    let classData = null;
    try { classData = await apiFetch('/api/classes/' + encodeURIComponent(activeSessionObj.classId)); } catch (_) { }
    if (!classData) classData = loadPublishedClassLocal(activeSessionObj.classId);
    if (classData) startClass(classData, activeSessionObj, result.elapsedSec || 0);
    else showNotFound(activeSessionObj.classId);
  }

  async function prepareJoin(session) {
    pendingSession = session;
    try {
      const account = await getCurrentAccount();
      if (account) {
        // Signed-in students never see the name-entry gate, even if joining is blocked.
        await joinAndStart(session, account.name, account);
        return;
      }
      let cached = null;
      try { cached = JSON.parse(sessionStorage.getItem('st_join_' + session.sessionId)); } catch (_) { }
      if (cached && cached.accountId === 'guest' && cached.name) {
        try { await joinAndStart(session, cached.name, null); return; }
        catch (err) { showNameGate(session); showNameGateError(err.message); return; }
      }
      showNameGate(session);
    } catch (err) { showJoinBlocked(err.message || 'Unable to join. Please try again.', session); }
  }

  if (nameGateForm) {
    nameGateForm.addEventListener('submit', async e => {
      e.preventDefault();
      if (!pendingSession) { showNameGateError('Session data missing. Please refresh.'); return; }
      if (btnJoinSession) btnJoinSession.disabled = true;
      try {
        const account = await getCurrentAccount();
        const name = account ? account.name : ((studentNameInput && studentNameInput.value.trim()) || '');
        if (!name) { showNameGateError('Please enter your name.'); return; }
        await joinAndStart(pendingSession, name, account);
      } catch (err) { showNameGateError(err.message || 'Failed to join. Please try again.'); }
      finally { if (btnJoinSession) btnJoinSession.disabled = false; }
    });
  }

  function showNameGateError(msg) {
    if (nameGateError) { nameGateError.textContent = msg; nameGateError.classList.remove('hidden'); }
  }

  /* ──────────────────────────────────────────────────────
   *  Code gate (manual code entry fallback)
   * ────────────────────────────────────────────────────── */
  if (classCodeForm) {
    classCodeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = String(classCodeInput ? classCodeInput.value : '').trim();
      if (!code) { showCodeGate('Please enter a Session ID or Class ID.'); return; }
      const submit = classCodeForm.querySelector('button[type="submit"]');
      if (submit && submit.disabled) return;
      const label = submit ? submit.textContent : '';
      if (submit) { submit.disabled = true; submit.textContent = 'Checking code…'; }
      if (classCodeError) classCodeError.classList.add('hidden');
      try {
      try {
        const session = await apiFetch('/api/sessions/' + encodeURIComponent(code));
        pendingSession = session;
        const url = new URL(window.location.href);
        url.searchParams.set('sessionId', code);
        url.searchParams.delete('classId');
        window.history.replaceState({}, '', url);
        await prepareJoin(session);
        return;
      } catch (err) {
        if (err.status !== 404) {
          showCodeGate('Unable to check the code. Check your connection and try again.');
          return;
        }
      }

      try {
        const classData = await apiFetch('/api/classes/' + encodeURIComponent(code));
        const url = new URL(window.location.href);
        url.searchParams.set('classId', code);
        url.searchParams.delete('sessionId');
        window.history.replaceState({}, '', url);
        startClass(classData, null, 0);
        return;
      } catch (err) {
        if (err.status !== 404) {
          showCodeGate('Unable to check the code. Check your connection and try again.');
          return;
        }
      }

      // localStorage fallback for direct class
      const localClass = loadPublishedClassLocal(code);
      if (localClass) {
        const url = new URL(window.location.href);
        url.searchParams.set('classId', code);
        url.searchParams.delete('sessionId');
        window.history.replaceState({}, '', url);
        startClass(localClass, null, 0);
        return;
      }

      showCodeGate('No session or class found for "' + code + '". Check the ID and try again.');
      } finally {
        if (submit) { submit.disabled = false; submit.textContent = label; }
      }
    });
  }

  if (btnReenterCode) {
    btnReenterCode.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('classId');
      url.searchParams.delete('sessionId');
      window.history.replaceState({}, '', url);
      pendingSession = null;
      showCodeGate('');
    });
  }

  /* ──────────────────────────────────────────────────────
   *  Boot
   * ────────────────────────────────────────────────────── */
  const urlSessionId = getSessionIdFromUrl();
  const urlClassId = getClassIdFromUrl();

  if (urlSessionId) {
    (async () => {
      try {
        const session = await apiFetch('/api/sessions/' + encodeURIComponent(urlSessionId));
        await prepareJoin(session);
      } catch (_) {
        // Fallback: Check if the ID given was actually a class ID (direct link to class)
        try {
          const classData = await apiFetch('/api/classes/' + urlSessionId);
          if (classData) { startClass(classData, null, 0); return; }
        } catch (_) { }
        const localClass = loadPublishedClassLocal(urlSessionId);
        if (localClass) { startClass(localClass, null, 0); return; }

        showNotFound(urlSessionId);
      }
    })();

  } else if (urlClassId) {
    (async () => {
      let classData = null;
      try { classData = await apiFetch('/api/classes/' + urlClassId); } catch (_) { }
      if (!classData) classData = loadPublishedClassLocal(urlClassId);
      if (classData) startClass(classData, null, 0);
      else showNotFound(urlClassId);
    })();

  } else {
    showCodeGate('');
  }
})();
