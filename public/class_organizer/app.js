/**
 * SmartTute - Class Organizer Studio Engine
 * v2 -- Timeline drag-and-drop, fixed playhead origin
 */

document.addEventListener('DOMContentLoaded', () => {
    /* STATE */
    let player           = null;
    let isPlayerReady    = false;
    let videoDuration    = 300;
    let checkpoints      = [];
    let activeCheckpointId = null;
    let tutes            = [];
    let selectedTute     = null;
    let playheadInterval = null;
    let draggingCpId     = null;
    let dragStartX       = 0;
    let dragStartTime    = 0;
    let isScrubbing      = false;
    let scrubTime        = 0; // seconds — pointer position; play starts from here
    let activeTriggeredCpId = null;
    let selectedBulkQuestionIndices = new Set();
    let editingClassId   = null; // set when opening a saved class from Class Library
    const TRACK_LABEL_W  = 100; // must match .track-label width in CSS
    const STORE_KEY      = 'smarttute_published_classes';
    const LATEST_KEY     = 'smarttute_latest_class_id';

    /* DOM REFS */
    const ytUrlInput            = document.getElementById('ytUrlInput');
    const btnLoadYt             = document.getElementById('btnLoadYt');
    const tuteSelect            = document.getElementById('tuteSelect');
    const questionsDragList     = document.getElementById('questionsDragList');
    const bulkQuestionCount     = document.getElementById('bulkQuestionCount');
    const btnAddQuestionBatch   = document.getElementById('btnAddQuestionBatch');
    const inspectorEmpty        = document.getElementById('inspectorEmpty');
    const inspectorForm         = document.getElementById('inspectorForm');
    const activeItemBadge       = document.getElementById('activeItemBadge');
    const cpQuestionSelect      = document.getElementById('cpQuestionSelect');
    const cpTimeInput           = document.getElementById('cpTimeInput');
    const cpDurationInput       = document.getElementById('cpDurationInput');
    const cpPauseToggle         = document.getElementById('cpPauseToggle');
    const btnDeleteCheckpoint   = document.getElementById('btnDeleteCheckpoint');
    const previewQOverlay       = document.getElementById('previewQOverlay');
    const previewQBadge         = document.getElementById('previewQBadge');
    const previewQTitle         = document.getElementById('previewQTitle');
    const previewQOptions       = document.getElementById('previewQOptions');
    const btnResumePreview      = document.getElementById('btnResumePreview');
    const timelineViewport      = document.getElementById('timelineViewport');
    const timelineRuler         = document.getElementById('timelineRuler');
    const timelinePlayhead      = document.getElementById('timelinePlayhead');
    const questionsTrackContent = document.getElementById('questionsTrackContent');
    const understandingTrackContent = document.getElementById('understandingTrackContent');
    const timeDisplay           = document.getElementById('timeDisplay');
    const btnTlPlay             = document.getElementById('btnTlPlay');
    const btnTlPause            = document.getElementById('btnTlPause');
    const btnPublishClass       = document.getElementById('btnPublishClass');
    const publishModal          = document.getElementById('publishModal');
    const btnClosePublishModal  = document.getElementById('btnClosePublishModal');
    const shareClassId          = document.getElementById('shareClassId');
    const btnCopyId             = document.getElementById('btnCopyId');
    const btnOpenStudentView    = document.getElementById('btnOpenStudentView');
    const btnScheduleSession    = document.getElementById('btnScheduleSession');
    const menuButton            = document.getElementById('menuButton');
    const sideMenu              = document.getElementById('sideMenu');
    const closeMenu             = document.getElementById('closeMenu');
    const menuBackdrop          = document.getElementById('menuBackdrop');
    const themeToggle           = document.getElementById('themeToggle');

    /* THEME */
    const savedTheme = localStorage.getItem('smarttute_theme') || 'light';
    if (savedTheme === 'dark') {
        document.body.classList.add('dark-mode', 'dark-theme');
        if (themeToggle) themeToggle.textContent = '\u{1F319}';
    }
    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            const isDark = document.body.classList.toggle('dark-mode');
            document.body.classList.toggle('dark-theme', isDark);
            themeToggle.textContent = isDark ? '\u{1F319}' : '\u{2600}';
            localStorage.setItem('smarttute_theme', isDark ? 'dark' : 'light');
        });
    }

    /* NAV MENU */
    if (menuButton && sideMenu && menuBackdrop) {
        const toggleMenu = (open) => {
            sideMenu.classList.toggle('open', open);
            menuBackdrop.classList.toggle('visible', open);
        };
        menuButton.addEventListener('click', () => toggleMenu(!sideMenu.classList.contains('open')));
        if (closeMenu) closeMenu.addEventListener('click', () => toggleMenu(false));
        menuBackdrop.addEventListener('click', () => toggleMenu(false));
    }

    /* YOUTUBE PLAYER */
    window.onYouTubeIframeAPIReady = () => {
        loadYouTubePlayer(extractVideoId(ytUrlInput.value) || 'M7lc1UVf-VE');
    };

    function loadYouTubePlayer(videoId) {
        if (player) { player.loadVideoById(videoId); return; }
        player = new YT.Player('previewYoutubePlayer', {
            videoId,
            playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
            events: {
                onReady: () => {
                    isPlayerReady = true;
                    videoDuration = player.getDuration() || 300;
                    renderRuler();
                    renderTimelineMarkers();
                    startPlayheadScrubber();
                },
                onStateChange: (e) => {
                    if (e.data === YT.PlayerState.PLAYING) {
                        videoDuration = player.getDuration() || 300;
                        renderRuler();
                        renderTimelineMarkers();
                    }
                }
            }
        });
    }

    function extractVideoId(url) {
        try {
            const parsed = new URL(url);
            if (!['http:', 'https:'].includes(parsed.protocol)) return null;
            const host = parsed.hostname.toLowerCase();
            let id = null;
            if (host === 'youtu.be') id = parsed.pathname.split('/')[1];
            else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
                id = parsed.pathname === '/watch' ? parsed.searchParams.get('v') : parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/)?.[1];
            }
            return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
        } catch (_) { return null; }
    }

    if (btnLoadYt) {
        btnLoadYt.addEventListener('click', () => {
            const vid = extractVideoId(ytUrlInput.value);
            vid ? loadYouTubePlayer(vid) : alert('Please enter a valid YouTube URL');
        });
    }

    /* TUTES API */
    async function fetchTutes() {
        try {
            const res = await fetch('/api/tutes');
            const result = await res.json();
            if (result.success && Array.isArray(result.data)) {
                tutes = result.data;
                populateTuteDropdown();
                return true;
            }
        } catch (err) { console.error('Error fetching tutes:', err); }
        return false;
    }

    function populateTuteDropdown() {
        tuteSelect.innerHTML = '<option value="">-- Choose a Tute from Library --</option>';
        tutes.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t._id;
            opt.textContent = t.title || 'Untitled' + ' (' + (t.questions || []).length + ' Qs)';
            tuteSelect.appendChild(opt);
        });
    }

    function selectTuteById(tuteId) {
        if (!tuteId || !tuteSelect) return false;
        const match = tutes.find(t => String(t._id) === String(tuteId));
        if (!match) return false;
        tuteSelect.value = match._id;
        selectedTute = match;
        renderQuestionsToolbox();
        updateInspectorQuestionDropdown();
        return true;
    }

    function loadPublishedClassFromStore(classId) {
        if (!classId) return null;
        try {
            const store = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
            return store[classId] || null;
        } catch (err) {
            console.error('Failed to read published class', err);
            return null;
        }
    }

    function applyClassForEdit(classData) {
        if (!classData) return false;

        editingClassId = classData.classId || null;

        if (btnScheduleSession && editingClassId) {
            btnScheduleSession.href = '/session_scheduler/index.html?classId=' + encodeURIComponent(editingClassId);
        }

        const titleInput = document.getElementById('classTitleInput');
        if (titleInput) titleInput.value = classData.title || 'Untitled Interactive Class';

        if (ytUrlInput) {
            ytUrlInput.value = classData.youtubeUrl
                || (classData.videoId ? ('https://www.youtube.com/watch?v=' + classData.videoId) : ytUrlInput.value);
        }

        if (classData.videoDuration) {
            videoDuration = Number(classData.videoDuration) || videoDuration;
        }

        checkpoints = (classData.checkpoints || []).map((cp, idx) => ({
            ...cp,
            id: cp.id || ('cp_' + Date.now() + '_' + idx),
            questionIndex: Number(cp.questionIndex) || 0,
            questionIndices: Array.isArray(cp.questionIndices) && cp.questionIndices.length
                ? cp.questionIndices.map(Number).filter(Number.isInteger)
                : [Number(cp.questionIndex) || 0],
            time: Math.max(0, Number(cp.time) || 0),
            duration: Math.max(5, Number(cp.duration) || 60),
            pauseVideo: cp.pauseVideo !== false
        }));

        selectTuteById(classData.tuteId);

        const videoId = classData.videoId || extractVideoId(ytUrlInput ? ytUrlInput.value : '');
        if (videoId) {
            if (player && isPlayerReady) {
                player.loadVideoById(videoId);
            } else if (window.YT && window.YT.Player) {
                loadYouTubePlayer(videoId);
            }
            // else: onYouTubeIframeAPIReady will load from ytUrlInput
        }

        renderRuler();
        renderTimelineMarkers();
        selectCheckpoint(null);
        showToast('Editing class ' + (classData.classId || ''));
        return true;
    }

    async function loadClassFromUrl() {
        const params = new URLSearchParams(window.location.search);
        const classId = params.get('classId') || params.get('id') || '';
        if (!classId) return false;

        const classData = loadPublishedClassFromStore(classId);
        if (!classData) {
            alert('Could not find saved class “' + classId + '” in this browser.\nOpen Class Library and try again after publishing.');
            return false;
        }

        applyClassForEdit(classData);
        return true;
    }

    if (tuteSelect) {
        tuteSelect.addEventListener('change', (e) => {
            selectedTute = tutes.find(t => t._id === e.target.value);
            renderQuestionsToolbox();
            updateInspectorQuestionDropdown();
        });
    }

    /* TOOLBOX QUESTIONS */
    function renderQuestionsToolbox() {
        if (!selectedTute || !Array.isArray(selectedTute.questions) || !selectedTute.questions.length) {
            selectedBulkQuestionIndices.clear();
            questionsDragList.innerHTML = '<div class="drag-hint">No questions found in selected Tute</div>';
            updateBulkQuestionControls();
            return;
        }
        questionsDragList.innerHTML = '';
        selectedBulkQuestionIndices = new Set([...selectedBulkQuestionIndices]
            .filter(index => index >= 0 && index < selectedTute.questions.length));
        selectedTute.questions.forEach((q, idx) => {
            const item = document.createElement('div');
            item.className = 'question-drag-item';
            item.setAttribute('draggable', 'true');
            item.dataset.questionIndex = idx;
            item.innerHTML =
                '<label class="bulk-question-check"><input type="checkbox" data-bulk-question="' + idx + '"' + (selectedBulkQuestionIndices.has(idx) ? ' checked' : '') + ' aria-label="Add question ' + (idx + 1) + ' to a batch"> </label>' +
                '<div class="q-drag-title"><i class="fa-solid fa-grip-vertical"></i> Q' + (idx + 1) + ': ' + escapeHtml(q.promptText || q.title || 'Question ' + (idx + 1)) + '</div>' +
                '<button class="btn-add-cp" title="Add to timeline at current playhead time"><i class="fa-solid fa-plus"></i></button>';

            item.addEventListener('dragstart', (e) => {
                if (e.target.closest('.bulk-question-check')) {
                    e.preventDefault();
                    return;
                }
                e.dataTransfer.setData('questionIndex', String(idx));
                e.dataTransfer.effectAllowed = 'copy';
            });

            item.querySelector('.btn-add-cp').addEventListener('click', () => {
                const curTime = player && isPlayerReady ? Math.floor(player.getCurrentTime()) : 30;
                addCheckpoint(idx, curTime);
            });
            item.querySelector('[data-bulk-question]').addEventListener('change', (event) => {
                if (event.target.checked) selectedBulkQuestionIndices.add(idx);
                else selectedBulkQuestionIndices.delete(idx);
                updateBulkQuestionControls();
            });
            item.querySelector('[data-bulk-question]').addEventListener('click', (event) => event.stopPropagation());
            questionsDragList.appendChild(item);
        });
        updateBulkQuestionControls();
    }

    function updateBulkQuestionControls() {
        const count = selectedBulkQuestionIndices.size;
        if (bulkQuestionCount) bulkQuestionCount.textContent = count + ' selected';
        if (btnAddQuestionBatch) btnAddQuestionBatch.disabled = count < 2;
    }

    if (btnAddQuestionBatch) {
        btnAddQuestionBatch.addEventListener('click', () => {
            const indices = [...selectedBulkQuestionIndices].sort((a, b) => a - b);
            if (indices.length < 2) return;
            const curTime = player && isPlayerReady ? Math.floor(player.getCurrentTime()) : 30;
            addCheckpoint(indices, curTime);
            selectedBulkQuestionIndices.clear();
            renderQuestionsToolbox();
        });
    }

    /* Drop toolbox item onto track */
    [questionsTrackContent, understandingTrackContent].filter(Boolean).forEach(track => {
        track.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        track.addEventListener('drop', (e) => {
            e.preventDefault();
            if (e.dataTransfer.getData('checkpointType') === 'understanding') {
                const rect = track.getBoundingClientRect();
                addUnderstandingCheckpoint(Math.round(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * videoDuration));
                return;
            }
            const qIndex = parseInt(e.dataTransfer.getData('questionIndex'), 10);
            if (isNaN(qIndex)) return;
            const rect = track.getBoundingClientRect();
            const pct  = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const time = Math.round(pct * videoDuration);
            addCheckpoint(qIndex, time);
        });
    });

    /* CHECKPOINTS */
    const understandingTool = document.getElementById('understandingTool');
    const understandingFields = document.getElementById('understandingFields');
    const cpQuestionField = document.getElementById('cpQuestionField');
    const understandingText = document.getElementById('understandingText');
    const understandingOptionRows = document.getElementById('understandingOptionRows');
    const addUnderstandingOption = document.getElementById('addUnderstandingOption');
    function addUnderstandingCheckpoint(time) {
        const cp = { id: 'cp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), type: 'understanding', time: Math.max(0, Math.min(time, videoDuration)), displayText: 'Did you understand?', options: [{ label: 'Yes', rewindTo: null }, { label: 'No', rewindTo: null }], pauseVideo: false, duration: 60 };
        checkpoints.push(cp); renderTimelineMarkers(); selectCheckpoint(cp.id);
    }
    understandingTool.addEventListener('dragstart', e => { e.dataTransfer.setData('checkpointType', 'understanding'); e.dataTransfer.effectAllowed = 'copy'; });
    understandingTool.addEventListener('click', () => addUnderstandingCheckpoint(player && isPlayerReady ? Math.floor(player.getCurrentTime()) : 30));
    function formatRewind(seconds) { return seconds == null ? '' : Math.floor(seconds / 60) + '.' + String(seconds % 60).padStart(2, '0'); }
    function parseRewind(value) {
        if (!value.trim()) return null;
        const match = value.trim().match(/^(\d+)[.:]([0-5]\d)$/);
        return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
    }
    understandingText.addEventListener('input', () => {
        const cp = checkpoints.find(item => item.id === activeCheckpointId);
        if (!cp || cp.type !== 'understanding') return;
        cp.displayText = understandingText.value;
    });
    function renderUnderstandingOptions(cp) {
        understandingOptionRows.replaceChildren();
        cp.options.forEach((option, index) => {
            const row = document.createElement('div'); row.className = 'understanding-option-row';
            const label = document.createElement('input'); label.type = 'text'; label.maxLength = 80; label.value = option.label || ''; label.placeholder = 'Option'; label.setAttribute('aria-label', 'Option ' + (index + 1) + ' text');
            const time = document.createElement('input'); time.type = 'text'; time.inputMode = 'decimal'; time.value = formatRewind(option.rewindTo); time.placeholder = '4.05'; time.setAttribute('aria-label', 'Option ' + (index + 1) + ' rewind time');
            const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'understanding-remove'; remove.textContent = '×'; remove.setAttribute('aria-label', 'Remove option ' + (index + 1)); remove.disabled = cp.options.length <= 2;
            label.addEventListener('input', () => { option.label = label.value; });
            time.addEventListener('input', () => { const value = parseRewind(time.value); time.setCustomValidity(Number.isNaN(value) ? 'Use minutes.seconds, for example 4.05.' : ''); option.rewindTo = value; });
            remove.addEventListener('click', () => { cp.options.splice(index, 1); renderUnderstandingOptions(cp); });
            row.append(label, time, remove); understandingOptionRows.appendChild(row);
        });
    }
    addUnderstandingOption.addEventListener('click', () => {
        const cp = checkpoints.find(item => item.id === activeCheckpointId);
        if (!cp || cp.type !== 'understanding') return;
        cp.options.push({ label: '', rewindTo: null }); renderUnderstandingOptions(cp);
        understandingOptionRows.lastElementChild.querySelector('input').focus();
    });
    function addCheckpoint(questionIndices, triggerTime) {
        triggerTime = triggerTime || 30;
        const indices = (Array.isArray(questionIndices) ? questionIndices : [questionIndices])
            .map(Number).filter(Number.isInteger);
        if (!indices.length) return;
        const newCp = {
            id: 'cp_' + Date.now(),
            questionIndex: indices[0],
            questionIndices: indices,
            time: Math.max(0, Math.min(triggerTime, videoDuration)),
            duration: 60,
            pauseVideo: true
        };
        checkpoints.push(newCp);
        renderTimelineMarkers();
        selectCheckpoint(newCp.id);
    }

    function renderTimelineMarkers() {
        questionsTrackContent.innerHTML = '';
        understandingTrackContent.innerHTML = '';
        checkpoints.forEach((cp) => {
            const pct  = Math.min(100, Math.max(0, (cp.time / videoDuration) * 100));
            const qNums = (cp.questionIndices || [cp.questionIndex]).map(i => i + 1);
            const qLabel = cp.type === 'understanding' ? 'Check' : (qNums.length === 1 ? 'Q' + qNums[0] : 'Q' + qNums[0] + '–Q' + qNums[qNums.length - 1]);

            const marker = document.createElement('div');
            marker.className = 'checkpoint-marker' + (activeCheckpointId === cp.id ? ' active' : '');
            marker.style.left = pct + '%';
            if (cp.type === 'understanding') marker.classList.add('checkpoint-understanding');
            marker.classList.add('checkpoint-duration');
            const seconds = (Number(cp.duration) || 60) * (cp.type === 'understanding' ? 1 : Math.max(1, qNums.length));
            marker.style.width = Math.max(0, Math.min(seconds, videoDuration - cp.time) / videoDuration * 100) + '%';
            marker.dataset.cpId = cp.id;
            marker.title = cp.type === 'understanding' ? 'Understanding check - drag to change trigger time' : qLabel + ' (' + qNums.length + ' question' + (qNums.length === 1 ? '' : 's') + ') - drag to change trigger time';

            marker.innerHTML =
                '<div class="marker-pill">' +
                '  <i class="fa-solid fa-circle-dot"></i> ' + qLabel +
                '  <span class="marker-time">(' + formatTime(cp.time) + ')</span>' +
                '</div>' +
                '<div class="marker-line"></div>';

            marker.addEventListener('pointerdown', onMarkerPointerDown);
            marker.addEventListener('click', (e) => {
                if (marker.dataset.wasDragged === 'true') {
                    marker.dataset.wasDragged = 'false';
                    return;
                }
                selectCheckpoint(cp.id);
            });

            (cp.type === 'understanding' ? understandingTrackContent : questionsTrackContent).appendChild(marker);
        });
    }

    /* Pointer drag for markers */
    function onMarkerPointerDown(e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;

        const marker  = e.currentTarget;
        const cpId    = marker.dataset.cpId;
        const cp      = checkpoints.find(c => c.id === cpId);
        if (!cp) return;

        draggingCpId  = cpId;
        dragStartX    = e.clientX;
        dragStartTime = cp.time;
        marker.dataset.wasDragged = 'false';

        marker.setPointerCapture(e.pointerId);
        marker.classList.add('dragging');

        const trackRect = marker.parentElement.getBoundingClientRect();

        function onMove(ev) {
            const dx   = ev.clientX - dragStartX;
            const pct  = dx / trackRect.width;
            const dt   = pct * videoDuration;
            const newT = Math.round(Math.max(0, Math.min(videoDuration, dragStartTime + dt)));

            cp.time = newT;
            marker.style.left = ((newT / videoDuration) * 100) + '%';
            marker.style.width = (Math.max(0, Math.min((Number(cp.duration) || 60) * (cp.type === 'understanding' ? 1 : Math.max(1, (cp.questionIndices || [cp.questionIndex]).length)), videoDuration - newT)) / videoDuration * 100) + '%';
            const timeSpan = marker.querySelector('.marker-time');
            if (timeSpan) timeSpan.textContent = '(' + formatTime(newT) + ')';

            if (activeCheckpointId === cpId && cpTimeInput) { cpTimeInput.value = formatTime(newT); cp.timeInvalid = false; cpTimeInput.setCustomValidity(''); }
            if (Math.abs(dx) > 3) marker.dataset.wasDragged = 'true';
        }

        function onUp() {
            marker.classList.remove('dragging');
            marker.releasePointerCapture(e.pointerId);
            marker.removeEventListener('pointermove', onMove);
            marker.removeEventListener('pointerup',   onUp);
            draggingCpId = null;
        }

        marker.addEventListener('pointermove', onMove);
        marker.addEventListener('pointerup',   onUp);
        selectCheckpoint(cpId);
        e.preventDefault();
    }

    /* SELECT / INSPECT */
    function selectCheckpoint(id) {
        activeCheckpointId = id;
        const cp = checkpoints.find(c => c.id === id);

        document.querySelectorAll('.checkpoint-marker').forEach(m => {
            m.classList.toggle('active', m.dataset.cpId === id);
        });

        if (!cp) {
            if (inspectorEmpty) inspectorEmpty.classList.remove('hidden');
            if (inspectorForm)  inspectorForm.classList.add('hidden');
            if (activeItemBadge) activeItemBadge.textContent = 'No item selected';
            return;
        }

        if (inspectorEmpty) inspectorEmpty.classList.add('hidden');
        if (inspectorForm)  inspectorForm.classList.remove('hidden');
        const isUnderstanding = cp.type === 'understanding';
        understandingFields.hidden = !isUnderstanding; cpQuestionField.hidden = isUnderstanding;
        cpDurationInput.closest('.form-field').hidden = false;
        cpPauseToggle.closest('.form-field').hidden = isUnderstanding;
        if (isUnderstanding) {
            if (!Array.isArray(cp.options) || cp.options.length < 2) cp.options = [{ label: 'Yes', rewindTo: null }, { label: 'No', rewindTo: null }];
            understandingText.value = cp.displayText || ''; renderUnderstandingOptions(cp);
        }
        const questionCount = (cp.questionIndices || [cp.questionIndex]).length;
        if (activeItemBadge) activeItemBadge.textContent = isUnderstanding ? 'Understanding check' : 'Checkpoint · ' + questionCount + ' question' + (questionCount === 1 ? '' : 's');

        updateInspectorQuestionDropdown();
        if (cpQuestionSelect) {
            const selected = new Set(cp.questionIndices || [cp.questionIndex]);
            [...cpQuestionSelect.options].forEach(option => { option.selected = selected.has(Number(option.value)); });
        }
        if (cpTimeInput) { cpTimeInput.value = formatTime(cp.time); cpTimeInput.setCustomValidity(cp.timeInvalid ? 'Enter a valid time.' : ''); }
        if (cpDurationInput) { cpDurationInput.value = formatTime(cp.duration); cpDurationInput.setCustomValidity(cp.durationInvalid ? 'Enter a valid time.' : ''); }
        if (cpPauseToggle)    cpPauseToggle.checked   = cp.pauseVideo;
    }

    function updateInspectorQuestionDropdown() {
        if (!cpQuestionSelect) return;
        cpQuestionSelect.innerHTML = '';
        if (selectedTute && Array.isArray(selectedTute.questions)) {
            selectedTute.questions.forEach((q, idx) => {
                const opt = document.createElement('option');
                opt.value = idx;
                const labelSrc = q.promptText || q.title || '';
                const label = labelSrc ? labelSrc.substring(0, 35) + (labelSrc.length > 35 ? '...' : '') : 'Question ' + (idx + 1);
                opt.textContent = 'Q' + (idx + 1) + ': ' + label;
                cpQuestionSelect.appendChild(opt);
            });
        }
    }

    /* INSPECTOR FORM BINDINGS */
    if (cpQuestionSelect) {
        cpQuestionSelect.addEventListener('change', (e) => {
            const cp = checkpoints.find(c => c.id === activeCheckpointId);
            const indices = [...e.target.selectedOptions].map(option => Number(option.value)).filter(Number.isInteger);
            if (cp && indices.length) {
                cp.questionIndices = indices;
                cp.questionIndex = indices[0]; // legacy compatibility for existing class data
                renderTimelineMarkers();
                selectCheckpoint(cp.id);
            }
        });
    }

    if (cpTimeInput) {
        cpTimeInput.addEventListener('input', (e) => {
            const cp = checkpoints.find(c => c.id === activeCheckpointId);
            if (cp) {
                const time = parseRewind(e.target.value);
                cp.timeInvalid = time === null || !Number.isFinite(time) || time > videoDuration;
                e.target.setCustomValidity(cp.timeInvalid ? 'Use minutes.seconds within the video, for example 5.23.' : '');
                if (!cp.timeInvalid) { cp.time = time; renderTimelineMarkers(); }
            }
        });
    }

    if (cpDurationInput) {
        cpDurationInput.addEventListener('input', (e) => {
            const cp = checkpoints.find(c => c.id === activeCheckpointId);
            if (cp) {
                const duration = parseRewind(e.target.value);
                cp.durationInvalid = duration === null || !Number.isFinite(duration) || duration < 5;
                e.target.setCustomValidity(cp.durationInvalid ? 'Use minutes.seconds with a minimum of 0.05.' : '');
                if (!cp.durationInvalid) { cp.duration = duration; renderTimelineMarkers(); }
            }
        });
    }

    if (cpPauseToggle) {
        cpPauseToggle.addEventListener('change', (e) => {
            const cp = checkpoints.find(c => c.id === activeCheckpointId);
            if (cp) cp.pauseVideo = e.target.checked;
        });
    }

    if (btnDeleteCheckpoint) {
        btnDeleteCheckpoint.addEventListener('click', () => {
            if (activeCheckpointId) {
                checkpoints = checkpoints.filter(c => c.id !== activeCheckpointId);
                selectCheckpoint(null);
                renderTimelineMarkers();
            }
        });
    }

    /* TIMELINE RULER */
    function renderRuler() {
        if (!timelineRuler) return;
        timelineRuler.innerHTML = '';
        const steps = 10;
        for (let i = 0; i <= steps; i++) {
            const t    = Math.floor((videoDuration / steps) * i);
            const tick = document.createElement('span');
            tick.className   = 'ruler-tick';
            tick.textContent = formatTime(t);
            timelineRuler.appendChild(tick);
        }
    }

    /* ---- Playhead ↔ video sync ---- */
    function getTrackWidth() {
        if (!timelineViewport) return 1;
        return Math.max(1, timelineViewport.clientWidth - TRACK_LABEL_W);
    }

    function timeFromClientX(clientX) {
        if (!timelineViewport) return 0;
        const rect = timelineViewport.getBoundingClientRect();
        const x = clientX - rect.left - TRACK_LABEL_W;
        const pct = Math.max(0, Math.min(1, x / getTrackWidth()));
        const dur = (player && isPlayerReady && player.getDuration && player.getDuration()) || videoDuration || 1;
        return pct * dur;
    }

    function setPlayheadTime(time, opts) {
        const seek = !opts || opts.seek !== false;
        const dur = (player && isPlayerReady && player.getDuration && player.getDuration()) || videoDuration || 1;
        scrubTime = Math.max(0, Math.min(dur, time || 0));
        const pct = (scrubTime / dur) * 100;
        const leftPx = TRACK_LABEL_W + (scrubTime / dur) * getTrackWidth();

        if (timelinePlayhead) {
            // Prefer pixel left so it aligns with track-content (after label)
            timelinePlayhead.style.left = leftPx + 'px';
        }
        if (timeDisplay) {
            timeDisplay.textContent = formatTime(scrubTime) + ' / ' + formatTime(dur);
        }
        if (seek && player && isPlayerReady && player.seekTo) {
            player.seekTo(scrubTime, true);
        }
        if (seek) { syncUnderstandingPreview(scrubTime); syncWorksheetPreview(scrubTime); }
        return scrubTime;
    }

    function syncPlayheadFromVideo() {
        if (isScrubbing || !player || !isPlayerReady || !player.getCurrentTime) return;
        const cur = player.getCurrentTime();
        const dur = player.getDuration() || videoDuration;
        scrubTime = cur;
        const leftPx = TRACK_LABEL_W + (cur / Math.max(dur, 0.001)) * getTrackWidth();
        if (timelinePlayhead) timelinePlayhead.style.left = leftPx + 'px';
        if (timeDisplay) timeDisplay.textContent = formatTime(cur) + ' / ' + formatTime(dur);
        checkPreviewTrigger(cur);
    }

    /* Click ruler / empty timeline to seek */
    function seekFromPointerEvent(e) {
        if (!isPlayerReady) return;
        // Ignore clicks that start on a checkpoint marker
        if (e.target.closest && e.target.closest('.checkpoint-marker')) return;
        setPlayheadTime(timeFromClientX(e.clientX), { seek: true });
    }

    if (timelineRuler) {
        timelineRuler.addEventListener('click', seekFromPointerEvent);
    }

    if (timelineViewport) {
        timelineViewport.addEventListener('click', (e) => {
            if (e.target.closest && (e.target.closest('.checkpoint-marker') || e.target.closest('.timeline-playhead'))) return;
            // Only seek when clicking track areas / ruler, not labels
            seekFromPointerEvent(e);
        });
    }

    /* Drag the red playhead to scrub video */
    function onPlayheadPointerDown(e) {
        if (!isPlayerReady || !timelinePlayhead) return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        e.stopPropagation();

        isScrubbing = true;
        timelinePlayhead.classList.add('scrubbing');
        timelinePlayhead.setPointerCapture(e.pointerId);

        const wasPlaying = player && player.getPlayerState && player.getPlayerState() === YT.PlayerState.PLAYING;
        if (wasPlaying && player.pauseVideo) player.pauseVideo();

        function onMove(ev) {
            setPlayheadTime(timeFromClientX(ev.clientX), { seek: true });
        }

        function onUp(ev) {
            timelinePlayhead.classList.remove('scrubbing');
            try { timelinePlayhead.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            timelinePlayhead.removeEventListener('pointermove', onMove);
            timelinePlayhead.removeEventListener('pointerup', onUp);
            timelinePlayhead.removeEventListener('pointercancel', onUp);

            setPlayheadTime(timeFromClientX(ev.clientX), { seek: true });
            isScrubbing = false;

            // Keep paused after scrub; play button resumes from pointer
            if (wasPlaying && player && player.playVideo) {
                // optional: don't auto-resume — user asked play button to start from pointer
            }
        }

        timelinePlayhead.addEventListener('pointermove', onMove);
        timelinePlayhead.addEventListener('pointerup', onUp);
        timelinePlayhead.addEventListener('pointercancel', onUp);
        onMove(e);
    }

    if (timelinePlayhead) {
        timelinePlayhead.addEventListener('pointerdown', onPlayheadPointerDown);
    }

    /* PLAYHEAD sync loop */
    function startPlayheadScrubber() {
        if (playheadInterval) clearInterval(playheadInterval);

        scrubTime = 0;
        setPlayheadTime(0, { seek: false });

        playheadInterval = setInterval(() => {
            syncPlayheadFromVideo();
        }, 100);

        // Keep alignment on resize
        window.addEventListener('resize', () => {
            setPlayheadTime(scrubTime, { seek: false });
        });
    }

    /* Play / Pause — play starts from current pointer position */
    if (btnTlPlay) {
        btnTlPlay.addEventListener('click', () => {
            if (!player || !isPlayerReady) return;
            // Seek to pointer, then play from there
            player.seekTo(scrubTime, true);
            activeTriggeredCpId = null;
            if (player.playVideo) player.playVideo();
        });
    }
    if (btnTlPause) {
        btnTlPause.addEventListener('click', () => {
            if (player && player.pauseVideo) player.pauseVideo();
        });
    }

    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
        if (![' ', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        if (event.target.closest('input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [role="dialog"]') || document.querySelector('dialog[open], .modal-backdrop:not(.hidden)')) return;
        if (!player || !isPlayerReady || !player.getPlayerState || (previewQOverlay && !previewQOverlay.classList.contains('hidden'))) return;
        const state = player.getPlayerState();
        if (typeof state !== 'number' || state === -1) return;
        event.preventDefault();
        if (event.key === ' ') {
            if (state === 1) player.pauseVideo(); else player.playVideo();
        } else {
            const duration = player.getDuration() || videoDuration;
            const target = Math.max(0, Math.min(duration, player.getCurrentTime() + (event.key === 'ArrowRight' ? 5 : -5)));
            player.seekTo(target, true);
            activeTriggeredCpId = null;
            setPlayheadTime(target, { seek: false });
        }
    });

    /* QUESTION SERIALIZATION (full tuteModule shape → live class) */
    function answersToObject(answers) {
        if (!answers) return {};
        if (answers instanceof Map) return Object.fromEntries(answers);
        if (typeof answers === 'object') return { ...answers };
        return {};
    }

    function imagesToObject(images) {
        if (!images) return {};
        const src = images instanceof Map ? Object.fromEntries(images) : images;
        if (typeof src !== 'object') return {};
        const out = {};
        Object.keys(src).forEach((key) => {
            const img = src[key];
            if (!img) return;
            out[key] = {
                dataUrl: img.dataUrl || '',
                originalDataUrl: img.originalDataUrl || '',
                caption: img.caption || '',
                size: img.size || 'medium',
                align: img.align || 'center',
                hotspots: Array.isArray(img.hotspots) ? img.hotspots.map((hs) => ({
                    tagId: hs.tagId,
                    x: hs.x,
                    y: hs.y,
                    label: hs.label || ''
                })) : []
            };
        });
        return out;
    }

    function serializeQuestion(raw, index) {
        const fallbackTitle = 'Question ' + (index + 1);
        if (!raw) {
            return {
                type: 'mcq',
                title: fallbackTitle,
                text: fallbackTitle,
                options: ['A', 'B', 'C', 'D'],
                correct: 0
            };
        }

        if (Array.isArray(raw.options) && raw.options.length) {
            const options = raw.options.map((opt) => (
                typeof opt === 'string' ? opt : (opt && opt.text ? opt.text : String(opt))
            ));
            return {
                type: 'mcq',
                title: raw.promptText || raw.title || fallbackTitle,
                text: raw.promptText || raw.text || raw.title || fallbackTitle,
                options,
                correct: typeof raw.correct === 'number' ? raw.correct : 0
            };
        }

        // Full tuteModule QuestionSchema payload (one selected question only)
        return {
            type: 'tute',
            id: raw.id || ('q_' + (index + 1)),
            title: raw.title || fallbackTitle,
            marks: Number(raw.marks) || 10,
            latex: raw.latex || '',
            answers: answersToObject(raw.answers),
            images: imagesToObject(raw.images)
        };
    }

    // Keep alias used by preview overlay
    function normalizeQuestion(raw, index) {
        const q = serializeQuestion(raw, index);
        if (q.type === 'tute') {
            return {
                type: 'tute',
                text: q.title,
                title: q.title,
                marks: q.marks,
                latex: q.latex,
                answers: q.answers,
                images: q.images
            };
        }
        return q;
    }

    function buildPublishedClass(classId) {
        const titleInput = document.getElementById('classTitleInput');
        const videoId = extractVideoId(ytUrlInput ? ytUrlInput.value.trim() : '');
        const sorted = checkpoints.slice().sort((a, b) => a.time - b.time);

        return {
            classId,
            title: (titleInput && titleInput.value.trim()) || 'Untitled Interactive Class',
            videoId,
            youtubeUrl: ytUrlInput ? ytUrlInput.value : '',
            tuteId: selectedTute ? selectedTute._id : null,
            tuteTitle: selectedTute ? (selectedTute.title || '') : '',
            publishedAt: new Date().toISOString(),
            videoDuration: videoDuration,
            checkpoints: sorted.map((cp) => {
                if (cp.type === 'understanding') return { id: cp.id, type: cp.type, time: cp.time, duration: Math.max(5, Number(cp.duration) || 60), displayText: cp.displayText.trim(), options: cp.options.map(option => ({ label: option.label.trim(), rewindTo: option.rewindTo })) };
                const questionIndices = (cp.questionIndices || [cp.questionIndex]).filter(Number.isInteger);
                const questions = selectedTute && Array.isArray(selectedTute.questions)
                    ? questionIndices.map(index => serializeQuestion(selectedTute.questions[index], index))
                    : [];
                return {
                    id: cp.id,
                    time: Number(cp.time) || 0,
                    duration: Math.max(5, Number(cp.duration) || 60),
                    pauseVideo: cp.pauseVideo !== false,
                    questionIndex: questionIndices[0],
                    questionIndices,
                    // question stays for older Live Class versions; questions is the batch payload.
                    question: questions[0] || serializeQuestion(null, questionIndices[0] || 0),
                    questions
                };
            })
        };
    }

    function savePublishedClass(classData) {
        let store = {};
        try { store = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { store = {}; }
        store[classData.classId] = classData;
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
        localStorage.setItem(LATEST_KEY, classData.classId);
        editingClassId = classData.classId;

        // Post to backend database so other clients / browsers can access it
        fetch('/api/classes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(classData)
        }).catch((err) => console.warn('Failed to publish class to database:', err.message));

        return classData;
    }

    /* PREVIEW TRIGGERS */

    function checkPreviewTrigger(curTime) {
        syncUnderstandingPreview(curTime);
        syncWorksheetPreview(curTime);
    }

    function syncUnderstandingPreview(time) {
        const cp = checkpoints.find(item => item.type === 'understanding' && time >= item.time && time < item.time + Math.max(5, Number(item.duration) || 60));
        if (!cp) {
            if (previewQOverlay && previewQOverlay.classList.contains('preview-understanding')) previewQOverlay.classList.add('hidden');
            if (activeTriggeredCpId && checkpoints.some(item => item.id === activeTriggeredCpId && item.type === 'understanding')) activeTriggeredCpId = null;
            return;
        }
        if (activeTriggeredCpId !== cp.id || (previewQOverlay && previewQOverlay.classList.contains('hidden'))) { activeTriggeredCpId = cp.id; triggerPreviewCheckpoint(cp); }
    }

    function syncWorksheetPreview(time) {
        const cp = checkpoints.find(item => {
            if (item.type === 'understanding') return false;
            const count = (item.questionIndices || [item.questionIndex]).length;
            const duration = Math.max(5, Number(item.duration) || 60) * Math.max(1, count);
            return time >= item.time && time < item.time + duration;
        });
        if (!cp) {
            if (previewQOverlay && previewQOverlay.classList.contains('preview-worksheet')) previewQOverlay.classList.add('hidden');
            if (activeTriggeredCpId && checkpoints.some(item => item.id === activeTriggeredCpId && item.type !== 'understanding')) activeTriggeredCpId = null;
            return;
        }
        if (previewQOverlay && previewQOverlay.classList.contains('preview-understanding') && !previewQOverlay.classList.contains('hidden')) return;
        if (activeTriggeredCpId !== cp.id || (previewQOverlay && previewQOverlay.classList.contains('hidden'))) {
            activeTriggeredCpId = cp.id;
            triggerPreviewCheckpoint(cp);
        }
        const timerLabel = document.getElementById('previewQuestionTimer');
        const count = (cp.questionIndices || [cp.questionIndex]).length;
        if (timerLabel) timerLabel.textContent = 'Remaining on timeline: ' + formatTime(Math.max(0, cp.time + Math.max(5, Number(cp.duration) || 60) * Math.max(1, count) - time));
    }

    function triggerPreviewCheckpoint(cp) {
        const timerLabel = document.getElementById('previewQuestionTimer');
        if (timerLabel) timerLabel.textContent = '';
        const previewParent = cp.type === 'understanding' ? document.querySelector('.preview-player-wrap') : document.getElementById('previewWorksheetArea');
        if (previewParent && previewQOverlay) previewParent.appendChild(previewQOverlay);
        if (previewQOverlay) previewQOverlay.classList.toggle('preview-understanding', cp.type === 'understanding');
        if (previewQOverlay) previewQOverlay.classList.toggle('preview-worksheet', cp.type !== 'understanding');
        if (cp.type === 'understanding') {
            if (previewQBadge) previewQBadge.textContent = 'Understanding check';
            if (previewQTitle) previewQTitle.textContent = cp.displayText || 'Did you understand?';
            if (previewQOptions) {
                previewQOptions.replaceChildren();
                cp.options.forEach(option => {
                    const button = document.createElement('button'); button.type = 'button'; button.className = 'answer'; button.textContent = option.label;
                    button.onclick = () => {
                        previewQOverlay.classList.add('hidden');
                        if (option.rewindTo != null && Number.isFinite(option.rewindTo) && option.rewindTo < cp.time && player && player.seekTo) {
                            player.seekTo(option.rewindTo, true);
                            if (player.getPlayerState && player.getPlayerState() === 0 && player.playVideo) player.playVideo();
                        }
                        activeTriggeredCpId = cp.id;
                    };
                    previewQOptions.appendChild(button);
                });
            }
            if (previewQOverlay) previewQOverlay.classList.remove('hidden');
            return;
        }
        const questionIndices = cp.questionIndices || [cp.questionIndex];
        if (!selectedTute || !selectedTute.questions || !selectedTute.questions[questionIndices[0]]) return;

        const q = serializeQuestion(selectedTute.questions[questionIndices[0]], questionIndices[0]);
        if (previewQBadge) previewQBadge.textContent = 'Checkpoint · Question 1 of ' + questionIndices.length + ' · ' + formatTime(cp.duration || 60) + ' each';
        if (previewQTitle) previewQTitle.textContent = q.title || q.text || 'Interactive Question';

        if (previewQOptions) {
            previewQOptions.innerHTML = '';
            if (q.type === 'mcq' && Array.isArray(q.options)) {
                q.options.forEach((opt) => {
                    const b = document.createElement('button');
                    b.className = 'answer';
                    b.textContent = opt;
                    previewQOptions.appendChild(b);
                });
            } else if (q.type === 'tute') {
                const body = document.createElement('div');
                body.className = 'organizer-question-content';
                const source = String(q.latex || q.text || '');
                source.split(/(\{\{[a-zA-Z0-9_-]+\}\}|\{image(?:_[a-zA-Z0-9_-]+)?\})/g).forEach(part => {
                    const tag = part.match(/^\{\{([a-zA-Z0-9_-]+)\}\}$/);
                    const imageTag = part.match(/^\{image(?:_([a-zA-Z0-9_-]+))?\}$/);
                    if (tag) {
                        const config = (q.answers && q.answers[tag[1]]) || {};
                        if (Array.isArray(config.options) && config.options.length) {
                            const group = document.createElement('div'); group.className = 'mcq-options-grid';
                            config.options.filter(option => String(option).trim()).forEach(option => {
                                const label = document.createElement('label'); label.className = 'mcq-option-pill';
                                const input = document.createElement('input'); input.type = config.inputType === 'multi' ? 'checkbox' : 'radio'; input.className = 'tute-answer-radio'; input.name = 'organizer_' + tag[1];
                                const text = document.createElement('span'); text.className = 'mcq-option-text'; text.textContent = option;
                                label.append(input, text); group.appendChild(label);
                            });
                            body.appendChild(group);
                        } else {
                            const input = document.createElement('input'); input.type = 'text'; input.className = 'tute-answer-input'; input.placeholder = 'Answer'; input.setAttribute('aria-label', 'Answer'); body.appendChild(input);
                        }
                    } else if (imageTag) {
                        const key = imageTag[1] || 'image_1'; const image = q.images && (q.images[key] || q.images.image || q.images.image_1);
                        if (image && image.dataUrl) { const img = document.createElement('img'); img.src = image.dataUrl; img.alt = image.caption || 'Question figure'; img.className = 'organizer-question-image'; body.appendChild(img); }
                    } else body.appendChild(document.createTextNode(part));
                });
                previewQOptions.appendChild(body);
                if (window.renderMathInElement) window.renderMathInElement(body, { delimiters: [{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false},{left:'\\(',right:'\\)',display:false},{left:'\\[',right:'\\]',display:true}], ignoredTags: ['input','option','select'], throwOnError: false });
            }
            if (questionIndices.length > 1) {
                const more = document.createElement('p');
                more.className = 'preview-tute-hint';
                more.textContent = (questionIndices.length - 1) + ' more question' + (questionIndices.length === 2 ? '' : 's') + ' follow in this batch.';
                previewQOptions.appendChild(more);
            }
        }
        if (previewQOverlay) previewQOverlay.classList.remove('hidden');
    }

    if (btnResumePreview) {
        btnResumePreview.addEventListener('click', () => {
            if (previewQOverlay) previewQOverlay.classList.add('hidden');
            if (player && player.playVideo) player.playVideo();
            activeTriggeredCpId = null;
        });
    }

    /* SAVE CLASS (publish/share moved to Session Scheduler) */
    function validateClass() {
        if (!extractVideoId(ytUrlInput ? ytUrlInput.value.trim() : '')) {
            alert('Add a valid YouTube video link before continuing.');
            if (ytUrlInput) ytUrlInput.focus();
            return false;
        }
        if (checkpoints.some(cp => cp.timeInvalid || cp.durationInvalid)) { alert('Enter valid trigger times and time limits in minutes.seconds, for example 5.23.'); return false; }
        if (checkpoints.some(cp => cp.type === 'understanding' && (!cp.displayText.trim() || !Array.isArray(cp.options) || cp.options.length < 2 || cp.options.some(option => !option.label.trim() || (option.rewindTo !== null && (!Number.isFinite(option.rewindTo) || option.rewindTo >= cp.time)))))) {
            alert('Enter the check text and at least two option labels. Rewind times must use minutes.seconds and be before the checkpoint.'); return false;
        }
        const questionCheckpoints = checkpoints.filter(cp => cp.type !== 'understanding');
        if (questionCheckpoints.length && (!selectedTute || !Array.isArray(selectedTute.questions) || questionCheckpoints.some(cp => {
            const indices = cp.questionIndices || [cp.questionIndex];
            return !indices.length || indices.some(index => !Number.isInteger(index) || !selectedTute.questions[index]);
        }))) {
            alert('Select the worksheet and valid questions for every checkpoint, or remove the checkpoints.');
            return false;
        }
        return true;
    }
    if (btnPublishClass) {
        btnPublishClass.addEventListener('click', () => {
            if (!validateClass()) return;

            const classId  = editingClassId || ('ST-CLASS-' + Math.floor(1000 + Math.random() * 9000));
            const classData = savePublishedClass(buildPublishedClass(classId));

            // Keep organizer URL tied to this class for further edits
            const orgUrl = new URL(window.location.href);
            orgUrl.searchParams.set('classId', classId);
            window.history.replaceState({}, '', orgUrl);

            if (shareClassId) shareClassId.value = classId;
            if (btnOpenStudentView) {
                btnOpenStudentView.href = '/session_scheduler/index.html?classId=' + encodeURIComponent(classId);
            }
            if (btnScheduleSession) {
                btnScheduleSession.href = '/session_scheduler/index.html?classId=' + encodeURIComponent(classId);
            }
            if (publishModal) publishModal.classList.remove('hidden');
            showToast('Class "' + classData.title + '" saved · ' + classData.checkpoints.length + ' checkpoint(s)');
        });
    }

    const btnPreviewToggle = document.getElementById('btnPreviewToggle');

    if (btnPreviewToggle) {
        btnPreviewToggle.addEventListener('click', () => {
            if (!validateClass()) return;
            const draftId = 'ST-TEST-' + Date.now();
            savePublishedClass(buildPublishedClass(draftId));
            window.open('/live_class/index.html?classId=' + encodeURIComponent(draftId), '_blank');
        });
    }

    if (btnClosePublishModal) btnClosePublishModal.addEventListener('click', () => { if (publishModal) publishModal.classList.add('hidden'); });

    if (btnCopyId)  btnCopyId.addEventListener('click',  () => { navigator.clipboard.writeText(shareClassId.value);  showToast('Class ID copied!'); });
    // btnCopyUrl removed — sharing lives in Session Scheduler

    /* HELPERS */
    function formatTime(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return m + '.' + (s < 10 ? '0' : '') + s;
    }

    function escapeHtml(str) {
        return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function showToast(msg) {
        const t = document.createElement('div');
        t.className   = 'studio-toast';
        t.textContent = msg;
        document.body.appendChild(t);
        requestAnimationFrame(() => t.classList.add('show'));
        setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2000);
    }

    /* INIT */
    renderRuler();
    (async () => {
        await fetchTutes();
        await loadClassFromUrl();
    })();
});
