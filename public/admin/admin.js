(function () {
    'use strict';
    const status = document.querySelector('#status'), result = document.querySelector('#result');
    async function api(path, options) {
        const res = await fetch('/api/admin/' + path, { cache: 'no-store', ...options }); const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to complete request.'); return data;
    }
    (() => {
        const target = document.querySelector('#systemMetrics'), label = document.querySelector('#systemStatus');
        label.setAttribute('aria-live', 'off');
        const history = new Map();
        const maxSamples = 60;
        function metricCard(name, value, display) {
            const samples = history.get(name) || [];
            samples.push(Number(value));
            if (samples.length > maxSamples) samples.shift();
            history.set(name, samples);
            const card = document.createElement('div'); card.className = 'system-metric';
            const number = document.createElement('strong'); number.textContent = display;
            const text = document.createElement('span'); text.textContent = name;
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 100 32'); svg.setAttribute('preserveAspectRatio', 'none');
            svg.setAttribute('aria-hidden', 'true'); svg.classList.add('metric-graph');
            const min = Math.min(...samples), max = Math.max(...samples), range = max - min;
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
            const points = samples.length === 1 ? `0,16 100,16` : samples.map((sample, index) => {
                const x = index * 100 / (samples.length - 1);
                const y = range ? 28 - (sample - min) * 24 / range : 16;
                return `${x.toFixed(1)},${y.toFixed(1)}`;
            }).join(' ');
            line.setAttribute('points', points); svg.append(line);
            const rangeLabel = document.createElement('small'); rangeLabel.className = 'metric-range';
            rangeLabel.textContent = samples.length === 1 ? 'Collecting history…' : `Recent range: ${min}–${max}`;
            card.append(number, text, svg, rangeLabel); return card;
        }
        const refresh = document.createElement('button');
        refresh.type = 'button'; refresh.className = 'secondary health-refresh'; refresh.textContent = 'Refresh';
        document.querySelector('#healthTitle').insertAdjacentElement('afterend', refresh);
        let loading = false;
        async function loadHealth() {
            if (loading) return;
            loading = true; refresh.disabled = true; refresh.textContent = 'Refreshing…';
            target.setAttribute('aria-busy', 'true');
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);
            try {
                const data = await api('system-status', { signal: controller.signal });
                const updated = new Date(data.generatedAt);
                label.textContent = `System ${data.status} · Database ${data.database} · Updated ${Number.isNaN(updated.getTime()) ? 'just now' : updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}`;
                const items = [
                    ['Registered users', data.metrics.users, data.metrics.users], ['Verified emails', data.metrics.verifiedUsers, data.metrics.verifiedUsers], ['Active sessions', data.metrics.activeSessions, data.metrics.activeSessions],
                    ['Published classes', data.metrics.classes, data.metrics.classes], ['Live / recent sessions', data.metrics.liveSessions, data.metrics.liveSessions], ['Messages (24h)', data.metrics.messages24h, data.metrics.messages24h],
                    ['Memory usage (MB)', data.metrics.memoryMb, data.metrics.memoryMb + ' MB'], ['Uptime (seconds)', data.uptimeSeconds, Math.floor(data.uptimeSeconds / 3600) + 'h ' + Math.floor(data.uptimeSeconds % 3600 / 60) + 'm ' + data.uptimeSeconds % 60 + 's']
                ];
                const cards = items.map(([name, value, display]) => metricCard(name, value, display));
                target.replaceChildren(...cards);
            } catch (_) { label.textContent = 'Unable to refresh system health. Please try again.'; }
            finally { clearTimeout(timeout); target.removeAttribute('aria-busy'); loading = false; refresh.disabled = false; refresh.textContent = 'Refresh'; }
        }
        refresh.addEventListener('click', loadHealth);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) { history.clear(); loadHealth(); } });
        setInterval(() => { if (!document.hidden) loadHealth(); }, 1000);
        loadHealth();
    })();
    (async () => {
        const list = document.querySelector('#recentAccounts'), label = document.querySelector('#recentStatus');
        try {
            const { emails } = await api('users/recent');
            label.textContent = emails.length ? '' : 'No accounts found.';
            emails.forEach(email => {
                const item = document.createElement('li');
                const button = document.createElement('button');
                button.type = 'button'; button.textContent = email;
                button.addEventListener('click', () => {
                    document.querySelector('#email').value = email;
                    document.querySelector('#search').requestSubmit();
                });
                item.append(button); list.append(item);
            });
        } catch (_) { label.textContent = 'Unable to load recent accounts. Please refresh to try again.'; }
    })();
    document.querySelector('#search').addEventListener('submit', async e => {
        e.preventDefault(); const submit = document.querySelector('#searchButton'); submit.disabled = true; result.replaceChildren(); status.textContent = 'Finding account…';
        try {
            const { users } = await api('users?email=' + encodeURIComponent(document.querySelector('#email').value.trim()));
            status.textContent = users.length ? '' : 'No account found. Ask this person to register first.';
            users.forEach(user => {
                const box = document.createElement('div'); box.className = 'user-result';
                const name = document.createElement('h2'); name.textContent = user.name;
                const email = document.createElement('small'); email.textContent = user.email + ' · ' + user.role;
                box.append(name, email); result.append(box);
                if (user.role === 'admin') { const p = document.createElement('p'); p.textContent = 'Admin accounts cannot be changed here.'; box.append(p); return; }
                const form = document.createElement('form'); const label = document.createElement('label'); label.textContent = 'Account role'; label.htmlFor = 'accountRole';
                const select = document.createElement('select'); select.id = 'accountRole';
                ['student', 'teacher'].forEach(role => { const option = document.createElement('option'); option.value = role; option.textContent = role[0].toUpperCase() + role.slice(1); select.append(option); }); select.value = user.role;
                const save = document.createElement('button'); save.className = 'primary'; save.textContent = 'Save role';
                form.append(label, select, save); box.append(form);
                form.addEventListener('submit', async event => {
                    event.preventDefault(); save.disabled = true; status.textContent = 'Saving…';
                    try { const data = await api('users/' + user.id + '/role', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: select.value }) }); email.textContent = user.email + ' · ' + data.user.role; status.textContent = 'Role updated. The new access applies immediately.'; }
                    catch (err) { status.textContent = err.message; } finally { save.disabled = false; }
                });
            });
        } catch (err) { status.textContent = err.message; } finally { submit.disabled = false; }
    });
})();
