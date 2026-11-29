
import {
    createLocalGame
} from "../gamemodes/local.js?v=4.4";

import {
    createOnlineGame
} from "../gamemodes/online.js?v=4.4";

import {
    preferences,
    initializeSettings,
    translateSettings
} from "./settings.js?v=4.4";

import {
    initializeAudio,
    playSound
} from "./audio.js?v=4.4";

const $ = id => document.getElementById(id);

const screen = $("screen");
const app = $("app");
const leaveDialog = $("leaveDialog");

const game = {
    language: localStorage.getItem("imposerLanguage") === "ar"
        ? "ar" : "en",
    page: "home",
    categories: {},
    dictionary: {},
    selected: null,
    busy: true,
    error: ""
};

const t = (en, ar) =>
    game.language === "ar" ? ar : en;

const esc = value => String(value ?? "").replace(
    /[&<>"']/g,
    c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]
);

function shuffle(items) {
    const a = [...items];

    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }

    return a;
}

function button(text, action, cls = "", disabled = false) {
    return `
        <button class="wide ${cls}"
                data-action="${action}"
                ${disabled ? "disabled" : ""}>
            ${text}
        </button>
    `;
}

function back(action) {
    return button(t("Back", "رجوع"), action, "secondary");
}

function flash(imposer) {
    const element = $("vignette");

    element.className = "";

    if (
        !preferences.vfxEnabled ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
    ) return;

    void element.offsetWidth;

    element.className = imposer
        ? "red-flash"
        : "green";
}

/* Category and dictionary loading */

async function loadCategories() {
    const categoryURL = new URL(
        `../categories/categories-${game.language}.json`,
        import.meta.url
    );

    const dictionaryURL = new URL(
        `../categories/dictionary-${game.language}.json`,
        import.meta.url
    );

    const [response, dictionary] = await Promise.all([
        fetch(categoryURL, { cache: "no-store" }),

        fetch(dictionaryURL, { cache: "no-store" })
            .then(r => r.ok ? r.json() : {})
            .catch(() => ({}))
    ]);

    if (!response.ok) {
        throw Error(t(
            "Category file not found.",
            "ملف التصنيفات غير موجود."
        ));
    }

    const data = await response.json();

    const categories = Object.fromEntries(
        Object.entries(data)
            .filter(([key, words]) =>
                key.trim() && Array.isArray(words)
            )
            .map(([key, words]) => [
                key,
                [...new Set(
                    words.filter(w => typeof w === "string")
                         .map(w => w.trim())
                         .filter(Boolean)
                )]
            ])
            .filter(([key, words]) => words.length >= 5)
    );

    if (!Object.keys(categories).length) {
        throw Error(t(
            "No valid categories.",
            "لا توجد تصنيفات صالحة."
        ));
    }

    game.categories = categories;

    game.dictionary =
        dictionary && typeof dictionary === "object"
            ? dictionary : {};
}

/* Dictionary and optional photo */

function wordInformation(category, word) {
    const entry = game.dictionary?.[category]?.[word];

    if (!entry) return "";

    const meaning = typeof entry === "string"
        ? entry
        : typeof entry.meaning === "string"
            ? entry.meaning
            : "";

    let photo = "";

    if (
        typeof entry.image === "string" &&
        entry.image.startsWith("images/words/")
    ) {
        const base = new URL("../images/words/", import.meta.url);
        const url = new URL(`../${entry.image}`, import.meta.url);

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

    if (!meaning.trim() && !photo) return "";

    return `
        <div class="word-information">
            ${meaning.trim() ? `
                <div class="dictionary-heading">
                    📖 ${t("Dictionary meaning", "معنى الكلمة")}
                </div>
                <p class="dictionary-meaning">
                    ${esc(meaning)}
                </p>
            ` : ""}
            ${photo}
        </div>
    `;
}

function roleCard(imposer, word, category) {
    if (imposer) {
        return `
            <div class="secret imposer">
                ${t(
                    "You are the Imposer!",
                    "أنت برا السالفة!"
                )}
            </div>
        `;
    }

    return `
        <div class="secret innocent">${esc(word)}</div>
        ${wordInformation(category, word)}
    `;
}

/* Every ordered pair appears exactly once */

function questionSchedule(players) {
    const pairs = [];

    for (let offset = 1; offset < players.length; offset++) {
        for (let i = 0; i < players.length; i++) {
            pairs.push({
                asker: players[i],
                answerer: players[(i + offset) % players.length]
            });
        }
    }

    return pairs;
}

function turnPanel(label, name, danger = false) {
    return `
        <div class="turn-panel">
            <div class="turn-label">${esc(label)}</div>
            <div class="turn-name ${danger ? "danger" : ""}">
                ${esc(name)}
            </div>
        </div>
    `;
}

function questionPanel(asker, answerer, index, total) {
    const current = Math.min(index + 1, total);
    const percentage = total ? current / total * 100 : 0;

    return `
        <div class="progress-caption">
            <span>${t("Question round", "مرحلة الأسئلة")}</span>
            <span>${current}/${total}</span>
        </div>

        <div class="progress-track">
            <div class="progress-fill"
                 style="width:${percentage}%"></div>
        </div>

        <div class="turn-panel">

            <div class="turn-label">
                ${t("ASKING PLAYER", "اللاعب الذي يسأل")}
            </div>

            <div class="turn-name">${esc(asker)}</div>

            <div class="question-arrow">↓</div>

            <div class="turn-label">
                ${t("ANSWERING PLAYER", "اللاعب الذي يجيب")}
            </div>

            <div class="answer-name">${esc(answerer)}</div>

        </div>
    `;
}

function confirmEarly(index, total) {
    if (index >= total - 1) return true;

    return window.confirm(t(
        "Some question turns remain. Start voting anyway?",
        "بعض الأسئلة لم تكتمل. هل تريد بدء التصويت؟"
    ));
}

function voteOption(name, action, selected = false) {
    return `
        <button class="vote-option ${selected ? "selected" : ""}"
                data-action="${action}"
                aria-pressed="${selected}">
            <span>${esc(name)}</span>
            <span class="vote-circle">
                ${selected ? "✓" : ""}
            </span>
        </button>
    `;
}

/* Category colors */

const categoryColors = [
    ["#d4f4e5","#a6dfc4","#216a4a","#203e32","#365a48","#a5e4bb"],
    ["#ffe3a8","#f1ca77","#87571d","#44371e","#6d552d","#ffdb91"],
    ["#e8ddff","#cbb5f8","#6040a8","#3b2c59","#5b447d","#cfbaff"],
    ["#d9edff","#b2d6f8","#275b8e","#233b51","#395e7c","#afd7ff"],
    ["#ffdce9","#f4b9d1","#a23f65","#492839","#76415c","#ffbdd8"],
    ["#ffdfcb","#f4bda0","#9c4b24","#4a3026","#78513b","#ffc5a3"],
    ["#d9f5f4","#a9dfdc","#226b69","#193d3b","#32615e","#9ce5df"],
    ["#eee4dc","#d8c5b5","#795940","#41332a","#695346","#e9c9ae"]
];

function categoryIcon(category) {
    const name = category.toLowerCase();

    const icons = [
        [["football","soccer","كرة القدم"],"⚽"],
        [["food","meal","أكلات","اكلات","طعام"],"🍔"],
        [["video game","gaming","ألعاب","العاب"],"🎮"],
        [["animal","حيوانات"],"🐼"],
        [["countr","دول","بلدان"],"🌍"],
        [["car","vehicle","سيارات"],"🚗"],
        [["technology","تقنية","تكنولوجيا"],"💻"],
        [["history","تاريخ"],"🏛️"],
        [["movie","film","أفلام","افلام"],"🎬"],
        [["sport","رياضة"],"🏆"],
        [["fruit","فواكه"],"🍎"],
        [["science","علوم"],"🔬"],
        [["school","مدرسة"],"📚"],
        [["music","موسيقى"],"🎵"],
        [["brand","ماركات"],"🛍️"],
        [["city","cities","مدن"],"🏙️"],
        [["job","profession","مهن"],"💼"],
        [["drink","مشروبات"],"🥤"]
    ];

    return icons.find(item =>
        item[0].some(word => name.includes(word))
    )?.[1] || "✦";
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
                const originalIndex = allKeys.indexOf(key);
                const c = categoryColors[
                    (originalIndex >= 0 ? originalIndex : i)
                    % categoryColors.length
                ];

                const active = choice === key;

                return `
                    <button class="tile ${active ? "selected" : ""}"
                            data-action="${action}:${i}"
                            aria-pressed="${active}"
                            style="
                                --tile-bg:${c[0]};
                                --tile-border:${c[1]};
                                --tile-text:${c[2]};
                                --tile-dark-bg:${c[3]};
                                --tile-dark-border:${c[4]};
                                --tile-dark-text:${c[5]};
                            ">
                        <span class="tile-icon">
                            ${categoryIcon(key)}
                        </span>
                        ${active ? `
                            <span class="tile-check">✓</span>
                        ` : ""}
                        <span class="tile-name">
                            ${esc(key)}
                        </span>
                    </button>
                `;
            }).join("")}
        </div>
    `;
}

/* Shared game context */

const context = {
    game, t, esc, shuffle, button, back, grid,
    flash, playSound, render, requestRender,
    loadCategories, openLeave,
    roleCard, wordInformation, turnPanel,
    questionSchedule, questionPanel,
    confirmEarly, voteOption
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
    `;
}

/* Optimized screen rendering */

let lastHTML = "";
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
    app.dir = game.language === "ar" ? "rtl" : "ltr";

    document.documentElement.lang = game.language;

    $("language").textContent =
        game.language === "ar" ? "EN" : "عربي";

    $("language").disabled = online.inRoom();
    $("exit").hidden = game.page === "home";

    translateSettings(game.language);
    online.updateSettingsUI();

    let html;

    if (game.page === "home") {
        html = homeScreen();
    } else if ([
        "localCategories", "setup", "localGame"
    ].includes(game.page)) {
        html = local.render();
    } else {
        html = online.render();
    }

    if (game.error) {
        html += `
            <p class="settings-error">${esc(game.error)}</p>
        `;
    }

    if (html === lastHTML) return;

    const active = document.activeElement;
    const inside = screen.contains(active);
    const id = inside ? active.id : "";
    const nameIndex = inside ? active.dataset.name : undefined;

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
        ? document.getElementById(id)
        : nameIndex !== undefined
            ? screen.querySelector(`[data-name="${nameIndex}"]`)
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

screen.addEventListener("error", event => {
    if (event.target.matches?.(".word-photo")) {
        event.target.hidden = true;
    }
}, true);

screen.addEventListener("input", event => {
    local.input(event.target);
    online.input(event.target);
});

screen.addEventListener("click", async event => {
    const target = event.target.closest("button");

    if (!target || target.disabled || game.busy) return;

    const action = target.dataset.action;

    if (!action) return;

    const [command, argument] = action.split(":");
    const index = Number(argument);
    const previousPage = game.page;

    game.busy = true;
    game.error = "";

    try {
        if (command === "home") {
            game.page = "home";
            game.selected = null;
        } else if (command === "online") {
            game.page = "online";
        } else if (command === "localCategories") {
            game.page = "localCategories";
        } else if (command === "exit") {
            openLeave();
        } else if ([
            "localCategories", "setup", "localGame"
        ].includes(game.page)) {
            await local.action(command, index);
        } else {
            await online.action(command, index);
        }
    } catch (error) {
        game.error = error.message;
    } finally {
        game.busy = false;
        render();
    }

    if (
        previousPage !== game.page &&
        preferences.vfxEnabled
    ) {
        screen.classList.remove("enter");
        requestAnimationFrame(() => {
            screen.classList.add("enter");
        });
    }
});

/* Leave confirmation */

function openLeave() {
    leaveDialog.dir = game.language === "ar" ? "rtl" : "ltr";

    $("leaveTitle").textContent =
        t("Leave game?", "مغادرة اللعبة؟");

    $("leaveText").textContent =
        online.inRoom() && online.isHost()
            ? t(
                "Leaving will close the party.",
                "مغادرتك ستغلق الغرفة."
            )
            : t(
                "Your progress may be lost.",
                "قد تفقد تقدمك."
            );

    $("confirmLeave").textContent =
        t("Leave game", "مغادرة اللعبة");

    $("cancelLeave").textContent =
        t("Cancel", "إلغاء");

    if (!leaveDialog.open) leaveDialog.showModal();
}

$("exit").onclick = () => {
    if (!game.busy) openLeave();
};

$("cancelLeave").onclick = () => leaveDialog.close();

$("confirmLeave").onclick = async () => {
    if (game.busy) return;

    game.busy = true;
    leaveDialog.close();

    try {
        await online.leave();
        local.reset();

        game.selected = null;
        game.error = "";
        game.page = "home";
    } catch (error) {
        game.error = error.message;
    } finally {
        game.busy = false;
        render();
    }
};

/* Language and full screen */

$("language").onclick = async () => {
    if (online.inRoom() || game.busy) return;

    if (game.page === "localGame") {
        openLeave();
        return;
    }

    game.busy = true;

    const previous = game.language;

    game.language = previous === "en" ? "ar" : "en";

    try {
        await loadCategories();

        localStorage.setItem(
            "imposerLanguage", game.language
        );

        game.selected = null;
        game.page = "home";
        game.error = "";
    } catch (error) {
        game.language = previous;
        game.error = error.message;
    } finally {
        game.busy = false;
        render();
    }
};

$("fullscreen").onclick = async () => {
    try {
        if (document.fullscreenElement) {
            await document.exitFullscreen();
        } else {
            await document.documentElement.requestFullscreen();
        }
    } catch {
        alert(t(
            "Add Imposer to your Home Screen for full-screen use.",
            "أضف اللعبة إلى الشاشة الرئيسية."
        ));
    }
};

initializeSettings();
initializeAudio();

loadCategories()
    .catch(error => {
        game.error = error.message;
    })
    .finally(() => {
        game.busy = false;
        render();
    });
