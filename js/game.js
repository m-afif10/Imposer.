import {
    initializeWordIndex,
    wordIndexMenu
} from "./word-index.js?v=4.6";

import { createLocalGame } from '../gamemodes/local.js?v=4.5';
import { createOnlineGame } from '../gamemodes/online.js?v=4.5';

import {
    preferences,
    initializeSettings,
    translateSettings
} from './settings.js?v=4.5';

import {
    initializeAudio,
    playSound
} from './audio.js?v=4.5';

const $ = id => document.getElementById(id);
const screen = $('screen');
const app = $('app');
const leaveDialog = $('leaveDialog');

const game = {
    language: localStorage.getItem('imposerLanguage') === 'ar'
        ? 'ar' : 'en',
    page: 'home',
    categories: {},
    dictionary: {},
    selected: null,
    busy: true,
    error: ''
};

const t = (en, ar) => game.language === 'ar' ? ar : en;

const esc = v => String(v ?? '').replace(
    /[&<>"']/g,
    c => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[c])
);

function shuffle(items) {
    const a = [...items];

    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }

    return a;
}

function button(text, action, cls = '', disabled = false) {
    return `
        <button class="wide ${cls}"
                data-action="${esc(action)}"
                ${disabled ? 'disabled' : ''}>
            ${text}
        </button>
    `;
}

const back = action => button(
    t('Back', 'رجوع'), action, 'secondary'
);

/* Visual effects */

function effect(kind) {
    const el = $('vignette');

    if (
        !preferences.vfxEnabled ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
    ) return;

    el.className = '';
    void el.offsetWidth;
    el.className = kind;
}

function flash(imposer) {
    effect(imposer ? 'red-flash' : 'green');
}

function notifySubmission(kind) {
    playSound(kind);

    effect(
        kind === 'question'
            ? 'question-flash'
            : 'answer-flash'
    );
}

/* Categories and dictionary */

async function loadCategories() {
    const base = new URL('../categories/', import.meta.url);

    const [r, d] = await Promise.all([
        fetch(
            new URL(`categories-${game.language}.json`, base),
            { cache: 'no-store' }
        ),

        fetch(
            new URL(`dictionary-${game.language}.json`, base),
            { cache: 'no-store' }
        )
            .then(r => r.ok ? r.json() : {})
            .catch(() => ({}))
    ]);

    if (!r.ok) {
        throw Error(t(
            'Category file not found.',
            'ملف التصنيفات غير موجود.'
        ));
    }

    const raw = await r.json();

    const categories = Object.fromEntries(
        Object.entries(raw)
            .filter(([k, v]) => k.trim() && Array.isArray(v))
            .map(([k, v]) => [
                k,
                [...new Set(
                    v.filter(x => typeof x === 'string')
                     .map(x => x.trim())
                     .filter(Boolean)
                )]
            ])
            .filter(([k, v]) => v.length >= 5)
    );

    if (!Object.keys(categories).length) {
        throw Error(t(
            'No valid categories.',
            'لا توجد تصنيفات صالحة.'
        ));
    }

    game.categories = categories;

    game.dictionary =
        d && typeof d === 'object' ? d : {};
}

function wordInformation(category, word) {
    const entry = game.dictionary?.[category]?.[word];

    if (!entry) return '';

    const meaning = typeof entry === 'string'
        ? entry
        : typeof entry.meaning === 'string'
            ? entry.meaning
            : '';

    let photo = '';

    if (
        typeof entry.image === 'string' &&
        entry.image.startsWith('images/words/')
    ) {
        const base = new URL(
            '../images/words/', import.meta.url
        );

        const url = new URL(
            `../${entry.image}`, import.meta.url
        );

        if (
            url.origin === base.origin &&
            url.pathname.startsWith(base.pathname)
        ) {
            photo = `
                <img class="word-photo"
                     src="${esc(url.href)}"
                     alt="${esc(word)}"
                     loading="lazy"
                     decoding="async">
            `;
        }
    }

    if (!meaning.trim() && !photo) return '';

    return `
        <div class="word-information">
            ${meaning.trim() ? `
                <div class="dictionary-heading">
                    📖 ${t('Dictionary meaning', 'معنى الكلمة')}
                </div>

                <p class="dictionary-meaning">
                    ${esc(meaning)}
                </p>
            ` : ''}

            ${photo}
        </div>
    `;
}

function roleCard(imposer, word, category) {
    return imposer
        ? `
            <div class="secret imposer">
                ${t(
                    'You are the Imposer!',
                    'أنت برا السالفة!'
                )}
            </div>
        `
        : `
            <div class="secret innocent">
                ${esc(word)}
            </div>

            ${wordInformation(category, word)}
        `;
}

/* Complete question rotations */

function questionSchedule(players) {
    const pairs = [];

    for (let offset = 1; offset < players.length; offset++) {
        for (let i = 0; i < players.length; i++) {
            pairs.push({
                asker: players[i],
                answerer:
                    players[(i + offset) % players.length]
            });
        }
    }

    return pairs;
}

/* Colored player panels */

function turnPanel(label, name, danger = false) {
    const type = danger
        ? 'danger'
        : /VOT|تصويت/.test(label)
            ? 'voter'
            : /PASS|سلم/.test(label)
                ? 'handover'
                : 'neutral';

    return `
        <div class="turn-panel turn-${type}">
            <div class="turn-label">
                ${esc(label)}
            </div>

            <div class="turn-name ${danger ? 'danger' : ''}">
                ${esc(name)}
            </div>
        </div>
    `;
}

function questionPanel(
    asker, answerer, index, total, status = {}
) {
    const n = Math.min(index + 1, total);
    const p = total ? n / total * 100 : 0;

    return `
        <div class="progress-caption">
            <span>
                ${t('Question round', 'مرحلة الأسئلة')}
            </span>
            <span>${n}/${total}</span>
        </div>

        <div class="progress-track">
            <div class="progress-fill"
                 style="width:${p}%"></div>
        </div>

        <div class="turn-panel turn-asker">

            <div class="turn-label">
                ${t(
                    'ASKING PLAYER',
                    'اللاعب الذي يسأل'
                )}
            </div>

            <div class="turn-name">
                ${esc(asker)}
            </div>

            ${status.asker ? `
                <div class="turn-status">
                    ${esc(status.asker)}
                </div>
            ` : ''}

        </div>

        <div class="question-arrow center">↓</div>

        <div class="turn-panel turn-answerer">

            <div class="turn-label">
                ${t(
                    'ANSWERING PLAYER',
                    'اللاعب الذي يجيب'
                )}
            </div>

            <div class="answer-name">
                ${esc(answerer)}
            </div>

            ${status.answerer ? `
                <div class="turn-status">
                    ${esc(status.answerer)}
                </div>
            ` : ''}

        </div>
    `;
}

function confirmEarly(i, total) {
    return i >= total - 1 || confirm(t(
        'Some question turns remain. Start voting anyway?',
        'بعض الأسئلة لم تكتمل. هل تريد بدء التصويت؟'
    ));
}

function voteOption(name, action, selected = false) {
    const cls = /Guess/.test(action)
        ? 'guess-option'
        : 'gold-option';

    return `
        <button class="vote-option ${cls}
                       ${selected ? 'selected' : ''}"
                data-action="${esc(action)}"
                aria-pressed="${selected}">

            <span>${esc(name)}</span>

            <span class="vote-circle">
                ${selected ? '✓' : ''}
            </span>

        </button>
    `;
}

/* Category designs */

const colors = [
    ['#d4f4e5','#a6dfc4','#216a4a','#203e32','#365a48','#a5e4bb'],
    ['#ffe3a8','#f1ca77','#87571d','#44371e','#6d552d','#ffdb91'],
    ['#e8ddff','#cbb5f8','#6040a8','#3b2c59','#5b447d','#cfbaff'],
    ['#d9edff','#b2d6f8','#275b8e','#233b51','#395e7c','#afd7ff'],
    ['#ffdce9','#f4b9d1','#a23f65','#492839','#76415c','#ffbdd8'],
    ['#ffdfcb','#f4bda0','#9c4b24','#4a3026','#78513b','#ffc5a3'],
    ['#d9f5f4','#a9dfdc','#226b69','#193d3b','#32615e','#9ce5df'],
    ['#eee4dc','#d8c5b5','#795940','#41332a','#695346','#e9c9ae']
];

function categoryIcon(k) {
    const n = k.toLowerCase();

    return [
        [/football|soccer|كرة القدم/, '⚽'],
        [/food|meal|أكلات|اكلات|طعام/, '🍔'],
        [/video game|gaming|ألعاب|العاب/, '🎮'],
        [/animal|حيوانات/, '🐼'],
        [/countr|دول|بلدان/, '🌍'],
        [/car|vehicle|سيارات/, '🚗'],
        [/technology|تقنية|تكنولوجيا/, '💻'],
        [/history|تاريخ/, '🏛️'],
        [/movie|film|أفلام|افلام/, '🎬'],
        [/sport|رياضة/, '🏆'],
        [/fruit|فواكه/, '🍎'],
        [/science|علوم/, '🔬'],
        [/school|مدرسة/, '📚'],
        [/music|موسيقى/, '🎵'],
        [/brand|ماركات/, '🛍️'],
        [/city|cities|مدن/, '🏙️'],
        [/job|profession|مهن/, '💼'],
        [/drink|مشروبات/, '🥤']
    ].find(([r]) => r.test(n))?.[1] || '✦';
}

function grid(
    keys,
    choice,
    action,
    allKeys = Object.keys(game.categories)
) {
    return `
        <div class="grid">
            ${keys.map((key, i) => {
                const original = allKeys.indexOf(key);

                const c = colors[
                    (original >= 0 ? original : i)
                    % colors.length
                ];

                const active = choice === key;

                return `
                    <button class="tile ${active ? 'selected' : ''}"
                            data-action="${esc(action)}:${i}"
                            aria-pressed="${active}"
                            style="
                                --tile-bg:${c[0]};
                                --tile-border:${c[1]};
                                --tile-text:${c[2]};
                                --tile-dark-bg:${c[3]};
                                --tile-dark-border:${c[4]};
                                --tile-dark-text:${c[5]}
                            ">

                        <span class="tile-icon">
                            ${categoryIcon(key)}
                        </span>

                        ${active
                            ? '<span class="tile-check">✓</span>'
                            : ''
                        }

                        <span class="tile-name">
                            ${esc(key)}
                        </span>

                    </button>
                `;
            }).join('')}
        </div>
    `;
}

/* Shared game functions */

const context = {
    game,
    t,
    esc,
    shuffle,
    button,
    back,
    grid,
    flash,
    playSound,
    notifySubmission,
    render,
    requestRender,
    loadCategories,
    openLeave,
    roleCard,
    wordInformation,
    turnPanel,
    questionSchedule,
    questionPanel,
    confirmEarly,
    voteOption
};

const local = createLocalGame(context);
const online = createOnlineGame(context);


function homeScreen() {
    return `
        <div class="hero center">
            <div>
                <div class="mascot">👀</div>

                <h1>${t(
                    "Who is the Imposer?",
                    "مين برا السالفة؟"
                )}</h1>

                <p>${t(
                    "One secret. One Imposer.",
                    "كلمة سرية ولاعب برا السالفة."
                )}</p>
            </div>
        </div>

        ${button(
            t("🌐 Play Online", "🌐 العب أونلاين"),
            "online"
        )}

        ${button(
            t("👥 Play Locally", "👥 العب محلياً"),
            "localCategories",
            "local"
        )}

        ${wordIndexMenu()}
    `;
}


/* Screen performance */

let lastHTML = '';
let renderQueued = false;

function requestRender() {
    if (renderQueued) return;

    renderQueued = true;

    requestAnimationFrame(() => {
        renderQueued = false;
        render();
    });
}

function render() {
    app.dir = game.language === 'ar' ? 'rtl' : 'ltr';

    document.documentElement.lang = game.language;

    $('language').textContent = t('عربي', 'EN');
    $('language').disabled = online.inRoom();
    $('exit').hidden = game.page === 'home';

    translateSettings(game.language);
    online.updateSettingsUI();

    let html = game.page === 'home'
        ? homeScreen()
        : [
            'localCategories',
            'setup',
            'localGame'
        ].includes(game.page)
            ? local.render()
            : online.render();

    if (game.error) {
        html += `
            <p class="settings-error" role="alert">
                ${esc(game.error)}
            </p>
        `;
    }

    if (html === lastHTML) return;

    const active = document.activeElement;
    const inside = screen.contains(active);

    const id = inside ? active.id : '';

    const nameIndex = inside
        ? active.dataset.name
        : undefined;

    let selection = null;

    if (inside) {
        try {
            selection = [
                active.selectionStart,
                active.selectionEnd
            ];
        } catch {}
    }

    lastHTML = html;
    screen.innerHTML = html;

    const replacement = id
        ? $(id)
        : nameIndex !== undefined
            ? screen.querySelector(
                `[data-name="${nameIndex}"]`
            )
            : null;

    if (replacement) {
        replacement.focus({ preventScroll: true });

        if (selection && selection[0] !== null) {
            try {
                replacement.setSelectionRange(...selection);
            } catch {}
        }
    }
}

screen.addEventListener('error', e => {
    if (e.target.matches?.('.word-photo')) {
        e.target.hidden = true;
    }
}, true);

screen.addEventListener('input', e => {
    local.input(e.target);
    online.input(e.target);
});

screen.addEventListener('click', async e => {
    const target = e.target.closest('button');

    if (
        !target ||
        target.disabled ||
        game.busy ||
        !target.dataset.action
    ) return;

    const [command, arg] = target.dataset.action.split(':');
    const index = Number(arg);
    const previous = game.page;

    game.busy = true;
    game.error = '';

    try {
        if (command === 'home') {
            game.page = 'home';
            game.selected = null;

        } else if (command === 'online') {
            game.page = 'online';

        } else if (command === 'localCategories') {
            game.page = 'localCategories';

        } else if (command === 'exit') {
            openLeave();

        } else if ([
            'localCategories',
            'setup',
            'localGame'
        ].includes(game.page)) {
            await local.action(command, index);

        } else {
            await online.action(command, index);
        }

    } catch (err) {
        game.error = err.message;

    } finally {
        game.busy = false;
        render();
    }

    if (
        previous !== game.page &&
        preferences.vfxEnabled
    ) {
        screen.classList.remove('enter');

        requestAnimationFrame(() => {
            screen.classList.add('enter');
        });
    }
});

/* Leaving a game */

function openLeave() {
    leaveDialog.dir = t('ltr', 'rtl');

    $('leaveTitle').textContent = t(
        'Leave game?', 'مغادرة اللعبة؟'
    );

    $('leaveText').textContent =
        online.inRoom() && online.isHost()
            ? t(
                'Leaving will close the party.',
                'مغادرتك ستغلق الغرفة.'
            )
            : t(
                'Your progress may be lost.',
                'قد تفقد تقدمك.'
            );

    $('confirmLeave').textContent = t(
        'Leave game', 'مغادرة اللعبة'
    );

    $('cancelLeave').textContent = t(
        'Cancel', 'إلغاء'
    );

    if (!leaveDialog.open) {
        leaveDialog.showModal();
    }
}

$('exit').onclick = () => {
    if (!game.busy) openLeave();
};

$('cancelLeave').onclick = () => {
    leaveDialog.close();
};

$('confirmLeave').onclick = async () => {
    if (game.busy) return;

    game.busy = true;
    leaveDialog.close();

    try {
        await online.leave();
        local.reset();

        game.selected = null;
        game.error = '';
        game.page = 'home';

    } catch (e) {
        game.error = e.message;

    } finally {
        game.busy = false;
        render();
    }
};

/* Language */

$('language').onclick = async () => {
    if (online.inRoom() || game.busy) return;

    if (game.page === 'localGame') {
        openLeave();
        return;
    }

    game.busy = true;

    const previous = game.language;

    game.language = t('ar', 'en');

    try {
        await loadCategories();

        localStorage.setItem(
            'imposerLanguage',
            game.language
        );

        game.selected = null;
        game.page = 'home';
        game.error = '';

    } catch (error) {
        game.language = previous;
        game.error = error.message;

    } finally {
        game.busy = false;
        render();
    }
};

/* Full screen */

$('fullscreen').onclick = async () => {
    try {
        if (document.fullscreenElement) {
            await document.exitFullscreen();

        } else {
            await document.documentElement.requestFullscreen();
        }

    } catch {
        alert(t(
            'Add Imposer to your Home Screen for full-screen use.',
            'أضف اللعبة إلى الشاشة الرئيسية.'
        ));
    }
};

/* Initialization */


initializeWordIndex({
    game,
    t,
    esc,
    categoryIcon,
    wordInformation,
    render
});

initializeSettings();

initializeAudio();

loadCategories()
    .catch(e => game.error = e.message)
    .finally(() => {
        game.busy = false;
        render();
    });
