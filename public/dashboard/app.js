(async function () {
    'use strict';
    try {
        const data = await window.AgraaSession;
        if (!data.user) { location.replace('/auth/?mode=login&next=%2Fdashboard%2F'); return; }
        const user = data.user;
        document.querySelector('#welcomeTitle').textContent = 'Welcome back, ' + user.name.split(/\s+/)[0] + '.';
        document.querySelector('#accountSummary').textContent = user.email + ' · ' + user.role.charAt(0).toUpperCase() + user.role.slice(1);
        document.querySelector('#teacherWorkspace').hidden = !['teacher', 'admin'].includes(user.role);
        document.querySelector('#adminSection').hidden = user.role !== 'admin';
    } catch (_) {
        document.querySelector('#accountSummary').textContent = 'Unable to load your account details. Please refresh to try again.';
    }
})();
