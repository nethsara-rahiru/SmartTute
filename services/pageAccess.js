// Keep page authorization and the navigation exposed to each account in sync.
// These are workspace pages: any signed-in account can open them.  Keep the
// name for backwards compatibility with callers that use this exported list.
const teacherSections = ['dashboard', 'tute_library', 'tute_lab', 'class_library', 'class_organizer', 'session_scheduler', 'session_dashboard', 'schedules', 'live_chatbox'];
const studentSections = ['', 'index.html', 'auth', 'live_class'];
function allowedSections(user) {
    // Live Class links are public; the rest of the workspace requires an account.
    if (!user) return [...studentSections];
    const sections = [...studentSections, ...teacherSections];
    if (user.role === 'admin') sections.push('admin');
    return sections;
}
function requiredRoles(section) {
    if (section === 'admin') return ['admin'];
    if (teacherSections.includes(section)) return ['student', 'teacher', 'admin'];
    return null;
}
const navigationItems = [
    { label: 'Home', href: '/', section: '', icon: '⌂' },
    { label: 'Dashboard', href: '/dashboard/', section: 'dashboard', icon: '▦' },
    { label: 'Tute Library', href: '/tute_library/', section: 'tute_library', icon: '▤' },
    { label: 'Tute Lab', href: '/tute_lab/', section: 'tute_lab', icon: '✎' },
    { label: 'Class Library', href: '/class_library/', section: 'class_library', icon: '▦' },
    { label: 'Class Organizer', href: '/class_organizer/', section: 'class_organizer', icon: '✦' },
    { label: 'Session Scheduler', href: '/session_scheduler/', section: 'session_scheduler', icon: '◷' },
    { label: 'Class Schedules & Calendar', href: '/schedules/', section: 'schedules', icon: '▦' },
    { label: 'Session Dashboard', href: '/session_dashboard/', section: 'session_dashboard', icon: '▥' },
    { label: 'Live Chatbox', href: '/live_chatbox/', section: 'live_chatbox', icon: '◇' },
    { label: 'Live Class', href: '/live_class/', section: 'live_class', icon: '◉' },
    { label: 'Your profile', href: '/auth/?mode=profile', section: 'auth', icon: '○' },
    { label: 'Manage accounts', href: '/admin/', section: 'admin', icon: '⚙' }
];
function navigationFor(user) {
    if (!user) return [navigationItems[0],
        { label: 'Sign up', href: '/auth/?mode=register', icon: '+' },
        { label: 'Sign in', href: '/auth/?mode=login', icon: '→' }];
    const allowed = allowedSections(user);
    return navigationItems.filter(item => allowed.includes(item.section));
}
module.exports = { allowedSections, requiredRoles, teacherSections, navigationFor };
