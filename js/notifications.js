/* BCA notifications (Android): turn on notification access, then review what
 * the listener caught and add it. The queue and parsing live in js/app.js. */
'use strict';

const nt = {
    state: 'loading',   // loading | web | update | off | on
    readable: [],       // review cards: parsed items + { on, open, note, raw, rawLabel }
    unreadable: [],     // { id, reason, raw, date }
    error: null,        // { kind: 'load' | 'save', message }
};

const REASON = {
    'no-amount': "There's no amount in it.",
    promo: 'It looks like a promotion, not a payment.',
    unclear: "It names an amount but doesn't say a payment happened.",
};

const heading = (text) => `<h2 class="font-serif font-normal text-[26px] leading-[30px] md:text-[30px] md:leading-[34px]">${esc(text)}</h2>`;

function bannerHTML(kind, iconName, title, body, extra = '') {
    return `<div role="alert" class="banner banner--${kind}">${icon(iconName)}<span class="flex-1 flex flex-col gap-1"><strong>${esc(title)}</strong><span>${esc(body)}</span>${extra}</span></div>`;
}

function webHTML() {
    return `<div class="empty">
        ${icon('notifications')}
        <h2>${nt.state === 'update' ? 'Update the app first.' : 'Android app only.'}</h2>
        <p>${nt.state === 'update'
            ? 'This version of the app can’t read notifications yet. Install the latest release, then come back here.'
            : 'Reading BCA notifications needs the Android app on the phone that gets them. Here, you can import bank emails instead.'}</p>
        <div class="empty-actions"><a href="import.html" class="btn btn-primary">${icon('move_to_inbox', 'text-[20px]')}Import bank emails</a></div>
    </div>`;
}

function offHTML() {
    return `<div class="flex flex-col gap-1">
            ${heading('Read BCA notifications')}
            <p class="text-[15px] leading-[22px] text-text-2">Every time you pay with QRIS, transfer or get money in, the BCA app sends a notification. We can read those and add the payment for you, so you don’t need to wait for emails.</p>
        </div>
        <ul class="card-m !rounded-[14px] px-4 py-3.5 m-0 list-none flex flex-col gap-2.5 text-body-s text-text-2">
            <li class="flex gap-2.5">${icon('check_circle', 'text-[20px] text-positive shrink-0')}<span>Only notifications from <strong class="font-semibold text-text">myBCA</strong> and <strong class="font-semibold text-text">BCA mobile</strong> that show an amount. Other apps are ignored.</span></li>
            <li class="flex gap-2.5">${icon('lock', 'text-[20px] text-muted shrink-0')}<span>Codes and OTPs are never kept. Notifications stay on this phone until you open the app.</span></li>
            <li class="flex gap-2.5">${icon('info', 'text-[20px] text-muted shrink-0')}<span>The BCA app’s own notifications must be on (in BCA mobile: m-Admin → Atur Notifikasi Transaksi).</span></li>
        </ul>
        <button type="button" class="btn btn-primary btn-lg" data-act="settings">${icon('notifications', 'text-[20px]')}Turn on notification access</button>
        <p class="text-body-s text-text-2 -mt-1">Android opens its settings. Switch on <strong class="font-semibold text-text">Tabitha's Misery</strong>, allow it, then come back.</p>
        <details class="card-m !rounded-[14px] px-4 py-3.5">
            <summary class="text-body-s font-semibold cursor-pointer">The switch is greyed out</summary>
            <p class="mt-2.5 text-body-s text-text-2">Android 13 and later block this for apps installed from an APK file, until you allow it once:</p>
            <ol class="mt-2.5 pl-5 list-decimal text-body-s text-text-2 flex flex-col gap-2">
                <li>Open App info for this app (button below).</li>
                <li>Tap <strong class="font-semibold text-text">⋮</strong> in the top corner, then <strong class="font-semibold text-text">Allow restricted settings</strong>, and confirm.</li>
                <li>Come back here and tap <strong class="font-semibold text-text">Turn on notification access</strong> again.</li>
            </ol>
            <button type="button" class="btn btn-secondary mt-3 w-full" data-act="app-info">Open App info</button>
        </details>`;
}

function autoToggleHTML() {
    return `<div class="card-m px-4 py-1">
        <label class="flex items-center justify-between gap-4 min-h-[64px] cursor-pointer">
            <span class="flex flex-col gap-0.5"><span class="text-[15px] font-medium">Add automatically</span><span class="text-label text-muted">Add payments when you open the app. Anything unclear still waits here.</span></span>
            <input type="checkbox" class="sr-only" id="auto-toggle" role="switch" ${notifAutoOn() ? 'checked' : ''}>
            <span class="toggle" aria-hidden="true"></span>
        </label>
    </div>`;
}

function unreadableHTML(r) {
    return `<article class="bg-sunken border border-dashed border-line-strong rounded-m p-3.5 flex flex-col gap-2.5">
        <span class="flex flex-col gap-0.5">
            <span class="text-label text-muted">${esc(TM.dateShort(r.date))} · ${esc(REASON[r.reason] || "Couldn't read it.")}</span>
            <span class="font-mono text-label text-text-2 whitespace-pre-wrap select-text" style="overflow-wrap:anywhere">${esc(r.raw)}</span>
        </span>
        <span class="grid grid-cols-2 gap-2">
            <a href="add-transaction.html" class="btn btn-secondary !h-10 text-body-s">${icon('add', 'text-[18px]')}Add by hand</a>
            <button type="button" class="btn btn-secondary !h-10 text-body-s" data-dismiss="${esc(r.id)}">${icon('close', 'text-[18px]')}Dismiss</button>
        </span>
    </article>`;
}

function onHTML() {
    const chosen = nt.readable.filter(r => r.on).length;
    const left = nt.readable.length - chosen;
    let body;
    if (nt.error && nt.error.kind === 'load') {
        body = bannerHTML('error', navigator.onLine === false ? 'wifi_off' : 'error', "Couldn't check notifications", nt.error.message, '<button type="button" class="banner-link text-left" data-act="reload">Try again</button>');
    } else if (!nt.readable.length && !nt.unreadable.length) {
        body = `<div class="empty">
            ${icon('check_circle')}
            <h2>Nothing waiting.</h2>
            <p>Pay with QRIS or transfer with BCA and it shows up here, or straight in Activity with “Add automatically” on.</p>
        </div>`;
    } else {
        body = `${nt.readable.length ? `<div class="flex flex-col gap-0.5">
                ${heading(`${nt.readable.length} to add`)}
                <span class="text-body-s text-text-2">Check them, fix anything that’s off, then add. Tap Edit details to see the notification.</span>
            </div>
            <div class="flex justify-between items-center">
                <span class="text-label font-semibold text-text-2">${chosen} of ${nt.readable.length} selected</span>
                <button type="button" class="link text-body-s h-10" data-all>${chosen ? 'Deselect all' : 'Select all'}</button>
            </div>
            ${nt.error && nt.error.kind === 'save' ? bannerHTML('error', navigator.onLine === false ? 'wifi_off' : 'error', 'Nothing was added', 'Your selection is kept, so you can try again.') : ''}
            ${nt.readable.map(reviewCardHTML).join('')}
            <button type="button" class="btn btn-primary btn-lg mt-1" data-act="add" ${chosen ? '' : 'disabled'}>${icon('download', 'text-[20px]')}Add ${chosen} selected</button>
            ${left ? `<button type="button" class="btn-text text-text-2 text-body-s" data-act="dismiss-rest">Dismiss the ${left} not selected</button>` : ''}` : ''}
            ${nt.unreadable.length ? `<div class="flex flex-col gap-0.5 mt-2">
                <h3 class="text-title font-semibold">Couldn’t read ${nt.unreadable.length === 1 ? 'this one' : `these ${nt.unreadable.length}`}</h3>
                <span class="text-body-s text-text-2">Add it by hand if it was a payment, or dismiss it.</span>
            </div>
            ${nt.unreadable.map(unreadableHTML).join('')}` : ''}`;
    }
    return `${autoToggleHTML()}${body}
        <button type="button" class="btn-text link text-body-s self-center" data-act="settings">Notification access settings</button>`;
}

function render() {
    const host = qs('#notif-content');
    host.innerHTML = nt.state === 'off' ? offHTML() : nt.state === 'on' ? onHTML() : webHTML();
    const auto = qs('#auto-toggle');
    if (auto) auto.addEventListener('change', () => {
        setNotifAutoOn(auto.checked);
        ui.toast(auto.checked ? 'Payments will be added when you open the app' : 'New payments will wait here for you');
    });
}

function dupNote(r) {
    if (!r.dupOf) return '';
    return r.dupOf.batch ? 'Same as another notification. Possibly sent twice' : `You may have this already: ${TM.splitDescription(r.dupOf.description).title || 'same day and amount'}`;
}

async function refresh() {
    const plugin = bcaNotifications();
    if (!plugin) { nt.state = 'web'; render(); return; }
    let status;
    try { status = await plugin.status(); } catch (_) { nt.state = 'update'; render(); return; }
    nt.state = status.enabled || status.pending ? 'on' : 'off';
    if (nt.state === 'on') {
        nt.error = null;
        try {
            const items = await readCapturedNotifications();
            const keep = new Map(nt.readable.map(r => [r.id, r])); // keep edits across a refresh
            nt.readable = items.filter(r => r.ok).map(r => keep.get(r.id) || { ...r, on: !r.dupOf, open: false, note: dupNote(r), rawLabel: 'Notification' });
            nt.unreadable = items.filter(r => !r.ok);
        } catch (e) {
            nt.error = { kind: 'load', message: errorMessage(e, 'read them') };
        }
    }
    qs('#main').removeAttribute('aria-busy');
    render();
}

async function addSelected(btn) {
    const chosen = nt.readable.filter(r => r.on);
    if (!chosen.length) return;
    setBusy(btn, 'Adding…');
    nt.error = null;
    try {
        const data = await importCapturedNotifications(chosen);
        nt.readable = nt.readable.filter(r => !r.on);
        render();
        const n = data.imported != null ? data.imported : chosen.length;
        const months = [...new Set(chosen.map(r => txMonth({ transaction_date: r.date })))].sort();
        ui.toast(`Added ${TM.plural(n, 'transaction')}`, { icon: 'check_circle', action: 'See them', onAction: () => { Month.set(months[months.length - 1]); location.href = 'activity.html'; } });
        Promise.all([loadBudgets(), loadTransactions()]).then(checkSpendingAlerts).catch(() => {});
    } catch (e) {
        nt.error = { kind: 'save', message: e.message };
        render();
    }
}

async function dismiss(items) {
    try {
        await dismissCapturedNotifications(items);
        const ids = new Set(items.map(r => r.id));
        nt.readable = nt.readable.filter(r => !ids.has(r.id));
        nt.unreadable = nt.unreadable.filter(r => !ids.has(r.id));
        render();
        ui.toast(items.length === 1 ? 'Dismissed' : `Dismissed ${items.length}`);
    } catch (e) { ui.error(errorMessage(e, 'dismiss it')); }
}

App.start({
    pushed: { title: 'BCA notifications', back: 'index.html', narrow: true },
    async init() {
        await Promise.all([loadCategories(), loadRules()]);
        await refresh();

        const host = qs('#notif-content');
        bindReviewCards(host, () => nt.readable, render);
        host.addEventListener('click', (e) => {
            const act = e.target.closest('[data-act]');
            const plugin = bcaNotifications();
            if (act && act.dataset.act === 'settings' && plugin) { plugin.openSettings(); return; }
            if (act && act.dataset.act === 'app-info' && plugin) { plugin.openAppInfo(); return; }
            if (act && act.dataset.act === 'reload') { refresh(); return; }
            if (act && act.dataset.act === 'add') { addSelected(act); return; }
            if (act && act.dataset.act === 'dismiss-rest') { dismiss(nt.readable.filter(r => !r.on)); return; }
            const dm = e.target.closest('[data-dismiss]');
            if (dm) { dismiss(nt.unreadable.filter(r => r.id === dm.dataset.dismiss)); return; }
            if (e.target.closest('[data-all]')) {
                const target = !nt.readable.some(r => r.on);
                nt.readable.forEach(r => { r.on = target; });
                render();
            }
        });

        // Coming back from Android settings, or with new notifications.
        if (isNative() && Capacitor.Plugins.App) Capacitor.Plugins.App.addListener('resume', refresh);
    },
});
