(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const dialog = $('accountDialog');
    if (!dialog) return;
    let mode = 'register';
    let destination = '/dashboard/';

    function setMessage(text, success) {
        $('accountMessage').textContent = text || '';
        $('accountMessage').classList.toggle('success', Boolean(success));
    }
    function setMode(next, updateUrl) {
        mode = next === 'login' ? 'login' : 'register';
        const login = mode === 'login';
        $('accountRegisterTab').setAttribute('aria-selected', String(!login));
        $('accountLoginTab').setAttribute('aria-selected', String(login));
        $('accountTitle').textContent = login ? 'Welcome back' : 'Create your account';
        $('accountDescription').textContent = login ? 'Sign in and pick up where you left off.' : 'Start your AGRAA journey as a student.';
        $('accountNameField').hidden = login;
        $('accountName').required = !login;
        $('accountPassword').autocomplete = login ? 'current-password' : 'new-password';
        if (login) $('accountPassword').removeAttribute('minlength'); else $('accountPassword').minLength = 10;
        $('accountPasswordHint').textContent = login ? 'Enter your account password.' : 'Use at least 10 characters.';
        $('accountSubmit').textContent = login ? 'Sign in ↗' : 'Create student account ↗';
        $('accountForgot').hidden = !login;
        setMessage('');
        const panel = dialog.querySelector('.account-panel');
        panel.classList.remove('is-switching');
        void panel.offsetWidth;
        panel.classList.add('is-switching');
        if (updateUrl) history.replaceState({}, '', '/?auth=' + mode);
    }
    function open(next, nextDestination) {
        destination = nextDestination || '/dashboard/';
        setMode(next, true);
        if (!dialog.open) dialog.showModal();
        requestAnimationFrame(() => (mode === 'login' ? $('accountEmail') : $('accountName')).focus());
    }
    function close() {
        if (dialog.open) dialog.close();
        if (location.search.includes('auth=')) history.replaceState({}, '', location.pathname + location.hash);
    }
    async function request(path, method, body) {
        const res = await fetch('/api/auth/' + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to complete request. Please try again.');
        return data;
    }
    $('accountRegisterTab').addEventListener('click', () => setMode('register', true));
    $('accountLoginTab').addEventListener('click', () => setMode('login', true));
    $('accountShowPassword').addEventListener('click', () => {
        const show = $('accountPassword').type === 'password';
        $('accountPassword').type = show ? 'text' : 'password';
        $('accountShowPassword').textContent = show ? 'Hide' : 'Show';
        $('accountShowPassword').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        $('accountShowPassword').setAttribute('aria-pressed', String(show));
    });
    $('accountForm').addEventListener('submit', async event => {
        event.preventDefault();
        const submit = $('accountSubmit'); submit.disabled = true; setMessage('');
        try {
            await request(mode, 'POST', mode === 'login'
                ? { email: $('accountEmail').value, password: $('accountPassword').value }
                : { name: $('accountName').value, email: $('accountEmail').value, password: $('accountPassword').value });
            location.assign(destination);
        } catch (error) { setMessage(error.message); }
        finally { submit.disabled = false; }
    });
    $('accountDialog').querySelector('.account-close').addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('click', event => {
        if (event.target === dialog) close();
    });
    document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || link.target || event.defaultPrevented) return;
        const url = new URL(link.href, location.origin);
        if (url.origin !== location.origin) return;
        const next = url.pathname === '/auth/' ? url.searchParams.get('mode') : url.pathname === '/' ? url.searchParams.get('auth') : null;
        if (!['login', 'register'].includes(next)) return;
        event.preventDefault(); open(next, url.searchParams.get('next') || '/dashboard/');
    });
    const params = new URLSearchParams(location.search);
    if (['login', 'register'].includes(params.get('auth'))) open(params.get('auth'));
    window.addEventListener('popstate', () => {
        const next = new URLSearchParams(location.search).get('auth');
        if (['login', 'register'].includes(next)) open(next); else if (dialog.open) dialog.close();
    });
    window.AgraaAccountPanel = { open };
})();
