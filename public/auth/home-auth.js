(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const dialog = $('accountDialog');
    if (!dialog) return;
    let mode = 'register'; let step = 1; let destination = '/dashboard/';
    const fields = { name: $('accountName'), email: $('accountEmail'), whatsapp: $('accountWhatsapp'), password: $('accountPassword') };
    function setMessage(text, success) { $('accountMessage').textContent = text || ''; $('accountMessage').classList.toggle('success', Boolean(success)); }
    function animatePanel() { const panel = dialog.querySelector('.account-panel'); panel.classList.remove('is-switching'); void panel.offsetWidth; panel.classList.add('is-switching'); }
    function setStep(next, animate) {
        step = Math.max(1, Math.min(3, next));
        if (mode === 'register') { fields.name.required = step === 1; fields.email.required = step === 2; fields.password.required = step === 3; }
        document.querySelectorAll('[data-account-step]').forEach(section => { section.hidden = Number(section.dataset.accountStep) !== step; });
        $('accountBack').hidden = step === 1; $('accountSubmit').textContent = step === 3 ? 'Create student account ↗' : 'Continue ↗';
        document.querySelectorAll('.account-step-dot').forEach((dot, index) => dot.classList.toggle('active', index < step));
        if (animate) animatePanel();
        requestAnimationFrame(() => (step === 1 ? fields.name : step === 2 ? fields.email : fields.password).focus());
    }
    function setMode(next, updateUrl) {
        mode = next === 'login' ? 'login' : 'register'; const login = mode === 'login';
        $('accountRegisterTab').setAttribute('aria-selected', String(!login)); $('accountLoginTab').setAttribute('aria-selected', String(login));
        $('accountTitle').textContent = login ? 'Welcome back' : 'Register your account';
        $('accountDescription').textContent = login ? 'Sign in and pick up where you left off.' : 'Start your AGRAA journey as a student.';
        $('accountSteps').hidden = login; $('accountNameField').hidden = login; $('accountWhatsappField').hidden = login; fields.name.required = !login; fields.email.required = true; fields.password.required = true;
        fields.password.autocomplete = login ? 'current-password' : 'new-password'; if (login) fields.password.removeAttribute('minlength'); else fields.password.minLength = 10;
        $('accountPasswordHint').textContent = login ? 'Enter your account password.' : 'Use at least 10 characters.'; $('accountForgot').hidden = !login; setMessage('');
        if (login) {
            document.querySelectorAll('[data-account-step]').forEach(section => { section.hidden = section.dataset.accountStep !== '2' && section.dataset.accountStep !== '3'; });
            $('accountBack').hidden = true; $('accountSubmit').textContent = 'Sign in ↗'; animatePanel(); requestAnimationFrame(() => fields.email.focus());
        } else setStep(1, true);
        if (updateUrl) history.replaceState({}, '', '/?auth=' + mode);
    }
    function open(next, nextDestination) { destination = nextDestination || '/dashboard/'; setMode(next, true); if (!dialog.open) dialog.showModal(); }
    function close() { if (dialog.open) dialog.close(); if (location.search.includes('auth=')) history.replaceState({}, '', location.pathname + location.hash); }
    function validStep() { const list = step === 1 ? [fields.name] : step === 2 ? [fields.email, fields.whatsapp] : [fields.password]; return list.every(field => field.reportValidity()); }
    async function request(path, body) { const res = await fetch('/api/auth/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Unable to complete request. Please try again.'); return data; }
    $('accountRegisterTab').addEventListener('click', () => setMode('register', true)); $('accountLoginTab').addEventListener('click', () => setMode('login', true));
    $('accountBack').addEventListener('click', () => { setMessage(''); setStep(step - 1, true); });
    $('accountShowPassword').addEventListener('click', () => { const show = fields.password.type === 'password'; fields.password.type = show ? 'text' : 'password'; $('accountShowPassword').textContent = show ? 'Hide' : 'Show'; $('accountShowPassword').setAttribute('aria-label', show ? 'Hide password' : 'Show password'); $('accountShowPassword').setAttribute('aria-pressed', String(show)); });
    $('accountForm').addEventListener('submit', async event => {
        event.preventDefault();
        if (mode === 'register' && step < 3) { if (validStep()) setStep(step + 1, true); return; }
        if (mode === 'login' && !fields.email.reportValidity()) return; if (!fields.password.reportValidity()) return;
        const submit = $('accountSubmit'); submit.disabled = true; setMessage('');
        try { await request(mode, mode === 'login' ? { email: fields.email.value, password: fields.password.value } : { name: fields.name.value, email: fields.email.value, whatsAppNumber: fields.whatsapp.value, password: fields.password.value }); location.assign(destination); }
        catch (error) { setMessage(error.message); } finally { submit.disabled = false; }
    });
    dialog.querySelector('.account-close').addEventListener('click', close); dialog.addEventListener('cancel', event => { event.preventDefault(); close(); }); dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
    document.addEventListener('click', event => { const link = event.target.closest('a[href]'); if (!link || link.target || event.defaultPrevented) return; const url = new URL(link.href, location.origin); if (url.origin !== location.origin) return; const next = url.pathname === '/auth/' ? url.searchParams.get('mode') : url.pathname === '/' ? url.searchParams.get('auth') : null; if (!['login', 'register'].includes(next)) return; event.preventDefault(); open(next, url.searchParams.get('next') || '/dashboard/'); });
    const params = new URLSearchParams(location.search); if (['login', 'register'].includes(params.get('auth'))) open(params.get('auth'));
    window.addEventListener('popstate', () => { const next = new URLSearchParams(location.search).get('auth'); if (['login', 'register'].includes(next)) open(next); else if (dialog.open) dialog.close(); });
    window.AgraaAccountPanel = { open };
})();
