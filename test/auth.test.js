const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { once } = require('node:events');
const app = require('../server');
const User = require('../models/User');
const AuthSession = require('../models/AuthSession');
const LessonSession = require('../models/Session');
const { COOKIE, tokenHash } = require('../middleware/auth');
let server, origin;
before(async () => {
    // Tests always use their own local disposable database, never CONNECTION_STRING.
    await mongoose.connect(`mongodb://127.0.0.1:27017/SmartTute_auth_test_${process.pid}`);
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});
async function request(path, { method = 'GET', cookie, body, requestOrigin = origin } = {}) {
    const response = await fetch(origin + path, { method, redirect: 'manual', headers: {
        ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}),
        ...(!['GET', 'HEAD'].includes(method) ? { origin: requestOrigin } : {})
    }, body: body ? JSON.stringify(body) : undefined });
    const text = await response.text(); let data; try { data = JSON.parse(text); } catch (_) { data = text; }
    return { status: response.status, data, headers: response.headers, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
const credentials = { name: 'Ayesha Student', email: 'ayesha@example.test', password: 'a-long-test-password' };
let studentCookie, adminCookie, studentId;
test('registration ignores supplied roles and hashes credentials; returns a secure session', async () => {
    const response = await request('/api/auth/register', { method: 'POST', body: { ...credentials, role: 'admin', passwordHash: 'forged' } });
    assert.equal(response.status, 201); assert.equal(response.data.user.role, 'student'); assert(!('passwordHash' in response.data.user));
    assert.match(response.headers.get('set-cookie'), /HttpOnly/); assert.match(response.headers.get('set-cookie'), /SameSite=Lax/);
    studentCookie = response.cookie; studentId = response.data.user.id;
    const user = await User.findById(studentId).select('+passwordHash'); assert.notEqual(user.passwordHash, credentials.password);
    const token = studentCookie.slice(COOKIE.length + 1); const session = await AuthSession.findOne({ user: studentId });
    assert.notEqual(session.tokenHash, token); assert.equal(session.tokenHash, tokenHash(token));
});
test('invalid passwords, duplicate accounts, wrong login and cross-origin writes are rejected', async () => {
    assert.equal((await request('/api/auth/register', { method: 'POST', body: { ...credentials, email: 'short@example.test', password: 'short' } })).status, 400);
    assert.equal((await request('/api/auth/register', { method: 'POST', body: credentials })).status, 409);
    assert.equal((await request('/api/auth/login', { method: 'POST', body: { email: credentials.email, password: 'incorrect' } })).status, 401);
    assert.equal((await request('/api/auth/register', { method: 'POST', requestOrigin: 'https://other.example', body: credentials })).status, 403);
});
test('students are denied staff management but retain their profile', async () => {
    assert.equal((await request('/tute_library/')).status, 302);
    assert.equal((await request('/tute_library/', { cookie: studentCookie })).status, 403);
    assert.equal((await request('/api/classes', { method: 'POST', cookie: studentCookie, body: { classId: 'bad' } })).status, 403);
    assert.equal((await request('/api/admin/users?email=' + credentials.email, { cookie: studentCookie })).status, 403);
    assert.equal((await request('/api/admin/users/' + studentId + '/role', { method: 'PATCH', cookie: studentCookie, body: { role: 'teacher' } })).status, 403);
    const profile = await request('/api/auth/profile', { method: 'PATCH', cookie: studentCookie, body: { name: 'Ayesha', role: 'admin' } });
    assert.equal(profile.status, 200); assert.equal(profile.data.user.role, 'student');
});
test('every workspace page and encoded URL requires sign-in, while admin remains restricted', async () => {
    const { teacherSections } = require('../services/pageAccess');
    for (const section of [...teacherSections, 'admin']) {
        for (const path of [`/${section}/`, `/${section}/index.html`, `/%${section.charCodeAt(0).toString(16)}${section.slice(1)}/index.html`]) {
            const denied = await request(path, { cookie: studentCookie });
            assert.equal(denied.status, 403, path);
            assert.equal((await request(path)).status, 302, `anonymous ${path}`);
        }
    }
    for (const path of ['/', '/dashboard/', '/auth/?mode=profile', '/live_class/']) {
        assert.equal((await request(path, { cookie: studentCookie })).status, 200, path);
    }
    for (const path of ['/api/tutes', '/api/classes', '/api/sessions']) assert.equal((await request(path, { cookie: studentCookie })).status, 403, path);
    assert.equal((await request('/api/admin/users?email=test@example.test', { cookie: studentCookie })).status, 403);
    const me = await request('/api/auth/me', { cookie: studentCookie });
    assert.deepEqual(me.data.allowedSections, ['', 'index.html', 'auth', 'live_class', 'dashboard']);
    assert(!me.data.navigation.some(item => item.section === 'class_organizer'));
    assert(me.data.navigation.some(item => item.section === 'dashboard'));
    const { navigationFor } = require('../services/pageAccess');
    const teacherNavigation = navigationFor({ role: 'teacher' });
    assert(teacherNavigation.some(item => item.section === 'class_organizer'));
    assert(navigationFor({ role: 'admin' }).some(item => item.section === 'admin'));
});
test('profile photos are validated and persisted without allowing script-based images', async () => {
    assert.equal((await request('/api/auth/profile', { method: 'PATCH', cookie: studentCookie, body: { name: 'Ayesha', avatar: 'data:image/svg+xml,<svg onload="alert(1)"/>' } })).status, 400);
    const avatar = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=';
    const updated = await request('/api/auth/profile', { method: 'PATCH', cookie: studentCookie, body: { name: 'Ayesha', avatar } });
    assert.equal(updated.status, 200); assert.equal(updated.data.user.avatar, avatar);
    assert.equal((await request('/api/auth/me', { cookie: studentCookie })).data.user.avatar, avatar);
});
test('only admins promote students; changes take effect in an existing session; demotion revokes access', async () => {
    const registered = await request('/api/auth/register', { method: 'POST', body: { ...credentials, email: 'admin@example.test' } });
    await User.updateOne({ _id: registered.data.user.id }, { $set: { role: 'admin' } }); adminCookie = registered.cookie;
    const found = await request('/api/admin/users?email=' + credentials.email, { cookie: adminCookie });
    assert.equal(found.status, 200); assert.equal(found.data.users[0].id, studentId);
    assert.equal((await request('/api/admin/users/recent')).status, 401);
    assert.equal((await request('/api/admin/users/recent', { cookie: studentCookie })).status, 403);
    const recent = await request('/api/admin/users/recent', { cookie: adminCookie });
    assert.equal(recent.status, 200); assert(recent.data.emails.includes(credentials.email));
    assert(recent.data.emails.includes('admin@example.test')); assert(recent.data.emails.length <= 10);
    const promoted = await request('/api/admin/users/' + studentId + '/role', { method: 'PATCH', cookie: adminCookie, body: { role: 'teacher' } });
    assert.equal(promoted.status, 200); assert.equal(promoted.data.user.role, 'teacher');
    assert.equal((await request('/tute_library/', { cookie: studentCookie })).status, 200);
    assert.equal((await request('/api/classes', { cookie: studentCookie })).status, 200);
    assert.equal((await request('/api/admin/users?email=' + credentials.email, { cookie: studentCookie })).status, 403);
    assert.equal((await request('/api/admin/users/' + studentId + '/role', { method: 'PATCH', cookie: adminCookie, body: { role: 'admin' } })).status, 400);
    assert.equal((await request('/api/admin/users/' + registered.data.user.id + '/role', { method: 'PATCH', cookie: adminCookie, body: { role: 'student' } })).status, 404);
    await request('/api/admin/users/' + studentId + '/role', { method: 'PATCH', cookie: adminCookie, body: { role: 'student' } });
    assert.equal((await request('/tute_library/', { cookie: studentCookie })).status, 403);
    assert.equal((await request('/api/classes', { cookie: studentCookie })).status, 403);
});
test('class checkpoints preserve ordered question batches for the live class', async () => {
    const payload = {
        classId: 'BATCH-TEST',
        title: 'Batch checkpoint test',
        checkpoints: [{
            id: 'batch-1', time: 30, duration: 45,
            questionIndex: 1,
            questionIndices: [1, 3],
            questions: [
                { type: 'mcq', title: 'First batch question', options: ['A', 'B'], correct: 0 },
                { type: 'mcq', title: 'Second batch question', options: ['C', 'D'], correct: 1 }
            ]
        }, { id: 'understanding-1', type: 'understanding', time: 300, displayText: 'Was that clear?', options: [{ label: 'Yes', rewindTo: null }, { label: 'No', rewindTo: 245 }] }]
    };
    const saved = await request('/api/classes', { method: 'POST', cookie: adminCookie, body: payload });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.data.checkpoints[0].questionIndices, [1, 3]);
    assert.equal(saved.data.checkpoints[0].questions.length, 2);
    const publicClass = await request('/api/classes/BATCH-TEST');
    assert.equal(publicClass.status, 200);
    assert.deepEqual(publicClass.data.checkpoints[0].questions.map(question => question.title), ['First batch question', 'Second batch question']);
    assert.equal(publicClass.data.checkpoints[1].type, 'understanding');
    assert.equal(publicClass.data.checkpoints[1].options[1].rewindTo, 245);
});
test('teacher and admin management is restricted across page and API routes', async () => {
    const registered = await request('/api/auth/register', { method: 'POST', body: { ...credentials, email: 'teacher@example.test' } });
    await User.updateOne({ _id: registered.data.user.id }, { $set: { role: 'teacher' } });
    const teacherCookie = registered.cookie;
    const { teacherSections } = require('../services/pageAccess');
    for (const section of teacherSections) {
        assert.equal((await request('/' + section + '/', { cookie: studentCookie })).status, 403, section);
        for (const cookie of [teacherCookie, adminCookie]) assert.equal((await request('/' + section + '/', { cookie })).status, 200, section);
    }
    const management = [
        ['/api/tutes', 'GET'], ['/api/tutes', 'POST'],
        ['/api/tutes/000000000000000000000000', 'GET'], ['/api/tutes/000000000000000000000000', 'PUT'], ['/api/tutes/000000000000000000000000', 'DELETE'],
        ['/api/classes', 'GET'], ['/api/classes', 'POST'],
        ['/api/sessions', 'GET'], ['/api/sessions', 'POST'],
        ['/api/sessions/NONEXISTENT', 'PUT'], ['/api/sessions/NONEXISTENT', 'DELETE']
    ];
    for (const [path, method] of management) {
        const body = method === 'POST' || method === 'PUT' ? {} : undefined;
        assert.equal((await request(path, { method, body, cookie: studentCookie })).status, 403, `${method} ${path}`);
        assert.equal((await request(path, { method, body })).status, 401, `anonymous ${method} ${path}`);
        for (const cookie of [teacherCookie, adminCookie]) {
            const response = await request(path, { method, body, cookie });
            assert.notEqual(response.status, 403, `${method} ${path}`);
            assert.notEqual(response.status, 401, `${method} ${path}`);
        }
    }
    assert.equal((await request('/api/classes/BATCH-TEST', { cookie: studentCookie })).status, 200);
    assert.equal((await request('/api/classes/BATCH-TEST')).status, 200);
});
test('student attendance uses account identity and does not expose the participant list', async () => {
    await LessonSession.create({ sessionId: 'AUTH-TEST', classId: 'TEST-CLASS', mode: 'open_anytime', isOpen: true });
    const joined = await request('/api/sessions/AUTH-TEST/join', { method: 'POST', cookie: studentCookie, body: { studentId: 'someone-else', name: 'Forged name' } });
    assert.equal(joined.status, 200); assert.equal(joined.data.studentId, studentId);
    const session = await LessonSession.findOne({ sessionId: 'AUTH-TEST' }); assert.equal(session.participants[0].name, 'Ayesha');
    const fetched = await request('/api/sessions/AUTH-TEST', { cookie: studentCookie }); assert.equal(fetched.status, 200); assert(!('participants' in fetched.data));
    const ping = await request('/api/sessions/AUTH-TEST/ping', { method: 'POST', cookie: studentCookie, body: { studentId: 'someone-else' } }); assert.equal(ping.status, 200);
});
test('chat identity cannot be forged and students cannot moderate or export chat', async () => {
    const sent = await request('/api/chat/AUTH-TEST', { method: 'POST', cookie: studentCookie, body: { studentId: 'forged', studentName: 'Admin', senderRole: 'admin', type: 'text', text: 'Hello' } });
    assert.equal(sent.status, 201); assert.equal(sent.data.message.studentId, studentId); assert.equal(sent.data.message.studentName, 'Ayesha'); assert.equal(sent.data.message.senderRole, 'student');
    assert.equal((await request('/api/chat/AUTH-TEST/export', { cookie: studentCookie })).status, 403);
    assert.equal((await request('/api/chat/AUTH-TEST/' + sent.data.message._id, { method: 'DELETE', cookie: studentCookie })).status, 403);
});
test('staff can broadcast authenticated messages to session participants', async () => {
    const sent = await request('/api/chat/AUTH-TEST', { method: 'POST', cookie: adminCookie, body: { studentName: 'Forged', senderRole: 'student', text: 'Hello class' } });
    assert.equal(sent.status, 201);
    assert.equal(sent.data.message.senderRole, 'admin');
    assert.notEqual(sent.data.message.studentName, 'Forged');
    const feed = await request('/api/chat/AUTH-TEST', { cookie: studentCookie });
    assert(feed.data.messages.some(message => message._id === sent.data.message._id && message.text === 'Hello class' && message.senderRole === 'admin'));
    const image = await request('/api/chat/AUTH-TEST', { method: 'POST', cookie: adminCookie, body: { type: 'image', imageData: 'data:image/jpeg;base64,YWJj', imageCaption: 'Diagram' } });
    const voice = await request('/api/chat/AUTH-TEST', { method: 'POST', cookie: adminCookie, body: { type: 'voice', audioData: 'data:audio/webm;base64,YWJj', audioDuration: 3 } });
    assert.equal(image.status, 201); assert.equal(image.data.message.senderRole, 'admin');
    assert.equal(voice.status, 201); assert.equal(voice.data.message.senderRole, 'admin');
    const updatedFeed = await request('/api/chat/AUTH-TEST', { cookie: studentCookie });
    assert(updatedFeed.data.messages.some(message => message._id === image.data.message._id && message.imageCaption === 'Diagram'));
    assert(updatedFeed.data.messages.some(message => message._id === voice.data.message._id && message.audioDuration === 3));
    assert.equal((await request('/api/chat/AUTH-TEST', { method: 'POST', cookie: adminCookie, body: { text: ' ' } })).status, 400);
});
test('guests can load class pages and session metadata without exposing attendance', async () => {
    assert.equal((await request('/live_class/')).status, 200);
    const session = await request('/api/sessions/AUTH-TEST');
    assert.equal(session.status, 200); assert(!('participants' in session.data));
    assert.equal((await request('/api/sessions')).status, 401);
    assert.equal((await request('/api/classes')).status, 401);
    assert.equal((await request('/api/classes', { method: 'POST', body: { classId: 'FORGED' } })).status, 401);
});
test('guests join by name with a cookie-bound ID and cannot forge attendance or chat identity', async () => {
    assert.equal((await request('/api/sessions/AUTH-TEST/join', { method: 'POST', body: {} })).status, 400);
    const joined = await request('/api/sessions/AUTH-TEST/join', { method: 'POST', body: { name: 'Guest Learner', studentId } });
    assert.equal(joined.status, 200); assert.match(joined.data.studentId, /^guest_/); assert.notEqual(joined.data.studentId, studentId);
    const cookie = joined.cookie; assert.match(joined.headers.get('set-cookie'), /HttpOnly/);
    const again = await request('/api/sessions/AUTH-TEST/join', { method: 'POST', cookie, body: { name: 'Guest Learner', studentId } });
    assert.equal(again.data.studentId, joined.data.studentId);
    const chat = await request('/api/chat/AUTH-TEST', { method: 'POST', cookie, body: { studentId, studentName: 'Admin', type: 'text', text: 'A guest question' } });
    assert.equal(chat.status, 201); assert.equal(chat.data.message.studentId, joined.data.studentId); assert.equal(chat.data.message.studentName, 'Guest Learner');
    assert.equal((await request('/api/sessions/AUTH-TEST/ping', { method: 'POST', cookie, body: { studentId, currentQuestion: 'guest-check:0' } })).status, 200);
    const monitoring = await request('/api/sessions/AUTH-TEST', { cookie: adminCookie });
    assert.equal(monitoring.data.participants.find(p => p.studentId === joined.data.studentId).currentQuestion, 'guest-check:0');
    const answer = await request('/api/sessions/AUTH-TEST/response', { method: 'POST', cookie, body: { studentId, cpId: 'guest-check:0', status: 'answered', isCorrect: true, selectionDetails: [{ answerId: 'answer1', selected: ['A', 'C'], correct: ['A', 'C'] }] } });
    assert.equal(answer.status, 200);
    const session = await LessonSession.findOne({ sessionId: 'AUTH-TEST' });
    assert.equal(session.participants.find(p => p.studentId === joined.data.studentId).checkpoints.get('guest-check:0').isCorrect, true);
    assert(!session.participants.find(p => p.studentId === studentId).checkpoints.has('guest-check:0'));
    assert.equal((await request('/api/sessions/AUTH-TEST/ping', { method: 'POST', cookie, body: { currentQuestion: null } })).status, 200);
    const afterAnswer = await request('/api/sessions/AUTH-TEST', { cookie: adminCookie });
    assert.equal(afterAnswer.data.participants.find(p => p.studentId === joined.data.studentId).currentQuestion, null);
    assert.equal(afterAnswer.data.participants.find(p => p.studentId === joined.data.studentId).checkpoints['guest-check:0'].isCorrect, true);
    assert.deepEqual(afterAnswer.data.participants.find(p => p.studentId === joined.data.studentId).checkpoints['guest-check:0'].selectionDetails[0].selected, ['A', 'C']);
    assert.equal((await request('/api/sessions/AUTH-TEST/response', { method: 'POST', cookie, body: { cpId: 'guest-check:0', selectionDetails: [{ answerId: 'answer1', selected: 'invalid', correct: [] }] } })).status, 400);
    assert.equal((await request('/api/chat/AUTH-TEST', { method: 'POST', body: { studentId: joined.data.studentId, studentName: 'Guest Learner', text: 'forged' } })).status, 401);
    assert.equal((await request('/api/chat/AUTH-TEST/export', { cookie })).status, 401);
    assert.equal((await request('/api/chat/AUTH-TEST/' + chat.data.message._id, { method: 'DELETE', cookie })).status, 401);
});
test('signed-in users join without supplying a name', async () => {
    const joined = await request('/api/sessions/AUTH-TEST/join', { method: 'POST', cookie: studentCookie, body: {} });
    assert.equal(joined.status, 200); assert.equal(joined.data.studentId, studentId);
});
test('login rotates the session, logout revokes it, and expired tokens cannot authenticate', async () => {
    const loggedIn = await request('/api/auth/login', { method: 'POST', cookie: studentCookie, body: { email: ' AYESHA@example.test ', password: credentials.password } });
    assert.equal(loggedIn.status, 200); assert.notEqual(loggedIn.cookie, studentCookie);
    assert.equal((await request('/api/auth/me', { cookie: studentCookie })).data.user, null);
    studentCookie = loggedIn.cookie;
    assert.equal((await request('/api/auth/logout', { method: 'POST', cookie: studentCookie })).status, 200);
    assert.equal((await request('/api/auth/me', { cookie: studentCookie })).data.user, null);
    const again = await request('/api/auth/login', { method: 'POST', body: { email: credentials.email, password: credentials.password } });
    await AuthSession.updateMany({ user: studentId }, { $set: { expiresAt: new Date(0) } });
    assert.equal((await request('/api/auth/me', { cookie: again.cookie })).data.user, null);
});
test('repeated login attempts are throttled', async () => {
    for (let i = 0; i < 15; i++) {
        assert.equal((await request('/api/auth/login', { method: 'POST', body: { email: 'rate@example.test', password: 'bad-password' } })).status, 401);
    }
    const limited = await request('/api/auth/login', { method: 'POST', body: { email: 'rate@example.test', password: 'bad-password' } });
    assert.equal(limited.status, 429); assert(limited.headers.get('retry-after'));
});
