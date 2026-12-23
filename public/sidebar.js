
(function () {
    'use strict';

    // Reuse the shared session request across page components.
    function session() {
        return fetch('/api/auth/me', { cache: 'no-store' }).then(res => {
            if (!res.ok) {
                throw new Error('Unable to load your menu.');
            }

            return res.json();
        });
    }

    window.AgraaSession = session();

    // Create sidebar dialog.
    const dialog = document.createElement('dialog');

    dialog.className = 'st-sidebar';
    dialog.id = 'stSidebar';

    dialog.setAttribute('aria-labelledby', 'stSidebarTitle');

    dialog.innerHTML = `
        <div class="st-sidebar-heading">
            <a href="/" class="st-sidebar-brand">
                <img
                    src="/Assets/Logos/Agraa-Logo-White.svg"
                    alt="AGRAA"
                    class="st-sidebar-logo"
                    id="stSidebarTitle"
                >
            </a>

            <span class="st-sidebar-caption">Your learning space</span>
            <button
                type="button"
                class="st-sidebar-close"
                aria-label="Close sidebar"
            >×</button>
        </div>

        <nav
            class="st-sidebar-links"
            aria-label="Main navigation"
        >
            <p role="status">Loading navigation…</p>
        </nav>

        <div class="st-sidebar-footer"></div>
    `;

    document.body.append(dialog);

    // Find existing sidebar trigger.
    let trigger = document.querySelector('[data-sidebar-trigger]');

    // Create trigger if one does not exist.
    if (!trigger) {
        trigger = document.createElement('button');

        trigger.type = 'button';
        trigger.className = 'st-nav-trigger';
        trigger.textContent = '☰';

        const header =
            document.querySelector('header .nav') ||
            document.querySelector('header');

        if (header) {
            header.classList.add('st-header-with-sidebar');
            header.prepend(trigger);
        } else {
            trigger.classList.add('st-nav-floating');
            document.body.append(trigger);
        }
    }

    // Configure hamburger icon.
    trigger.classList.add('st-nav-trigger');

    trigger.replaceChildren(
        ...Array.from({ length: 3 }, () => {
            const line = document.createElement('i');
            line.setAttribute('aria-hidden', 'true');
            return line;
        })
    );

    trigger.setAttribute('aria-label', 'Open sidebar');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', dialog.id);

    // Open sidebar.
    trigger.addEventListener('click', () => {
        dialog.showModal();
        trigger.setAttribute('aria-expanded', 'true');
    });

    // Close sidebar.
    dialog
        .querySelector('.st-sidebar-close')
        .addEventListener('click', () => dialog.close());

    dialog.addEventListener('close', () => {
        trigger.setAttribute('aria-expanded', 'false');
        trigger.focus();
    });

    // Close when clicking outside the dialog.
    dialog.addEventListener('click', e => {
        if (e.target !== dialog) return;

        const rect = dialog.getBoundingClientRect();

        if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
        ) {
            dialog.close();
        }
    });

    const links = dialog.querySelector('.st-sidebar-links');

    // Render navigation and account information.
    async function render() {
        try {
            const { user, navigation } = await window.AgraaSession;

            // The logo returns signed-in users to their workspace; guests keep the public homepage.
            document.querySelectorAll('.st-sidebar-brand, .rail-brand, .cb-brand, .dashboard-brand, a.brand:has(img.brand-logo), footer a.brand:has(img)').forEach(brand => {
                brand.href = user ? '/dashboard/' : '/';
                brand.setAttribute('aria-label', user ? 'Agraa dashboard' : 'Agraa home');
                if (brand.hasAttribute('title')) brand.title = user ? 'Agraa dashboard' : 'Agraa home';
            });

            links.replaceChildren();
            const groups = [
                { label: 'Getting started', items: navigation.filter(item => ['', 'dashboard', 'live_class'].includes(item.section)) },
                { label: 'Workspace', items: navigation.filter(item => ['tute_library', 'tute_lab', 'class_library', 'class_organizer', 'session_scheduler', 'session_dashboard', 'schedules', 'live_chatbox'].includes(item.section)) },
                { label: 'Account', items: navigation.filter(item => ['auth', 'admin'].includes(item.section) || (!item.section && item.href.startsWith('/auth/'))) }
            ];

            for (const group of groups) {
              if (!group.items.length) continue;
              const section = document.createElement('section');
              section.className = 'st-nav-group';
              const heading = document.createElement('h2');
              heading.className = 'st-nav-group-title';
              heading.textContent = group.label;
              section.append(heading);
              for (const item of group.items) {
                const a = document.createElement('a');
                a.href = item.href;

                const icon = document.createElement('span');

                icon.className = 'st-sidebar-icon';
                icon.setAttribute('aria-hidden', 'true');
                icon.textContent = item.icon;

                const text = document.createElement('span');
                text.textContent = item.label;

                a.append(icon, text);

                // Detect the current page.
                const target = new URL(item.href, location.origin);

                const here = location.pathname
                    .replace(/\/index\.html$/, '/')
                    .replace(/\/$/, '') || '/';

                const there = target.pathname
                    .replace(/\/$/, '') || '/';

                const matchesMode = target.pathname.startsWith('/auth/')
                    ? new URLSearchParams(location.search).get('mode') ===
                      target.searchParams.get('mode')
                    : true;

                if (here === there && matchesMode) {
                    a.setAttribute('aria-current', 'page');
                }

                section.append(a);
              }
              links.append(section);
            }

            // Account footer.
            const footer = dialog.querySelector('.st-sidebar-footer');

            footer.replaceChildren();

            const name = document.createElement('strong');

            name.textContent = user
                ? user.name
                : 'Welcome to Agraa';

            const role = document.createElement('small');

            role.textContent = user
                ? user.role[0].toUpperCase() + user.role.slice(1)
                : 'Sign in to see your workspace';

            const avatar = document.createElement('span');
            avatar.className = 'st-sidebar-avatar';
            avatar.setAttribute('aria-hidden', 'true');
            avatar.textContent = user ? (Array.from(user.name.trim())[0] || '•').toUpperCase() : '✦';
            const identity = document.createElement('div');
            identity.className = 'st-sidebar-identity';
            identity.append(name, role);
            footer.append(avatar, identity);

        } catch (_) {
            // Show error and retry option.
            links.replaceChildren();

            const message = document.createElement('p');
            message.textContent = 'Unable to load navigation.';

            const retry = document.createElement('button');

            retry.type = 'button';
            retry.textContent = 'Try again';

            retry.addEventListener('click', () => {
                window.AgraaSession = session();
                render();
            });

            links.append(message, retry);
        }
    }

    // Initial rendering.
    render();

})();
