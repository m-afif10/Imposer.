
import {
    createLocalGame
} from "../gamemodes/local.js?v=4.3";

import {
    createOnlineGame
} from "../gamemodes/online.js?v=4.3";

import {
    preferences,
    initializeSettings,
    translateSettings
} from "./settings.js?v=4.3";

import {
    initializeAudio,
    playSound
} from "./audio.js?v=4.3";

const $ = id => document.getElementById(id);

const screen = $("screen");
const app = $("app");
const leaveDialog = $("leaveDialog");

const game = {
    language: localStorage.getItem(
        "imposerLanguage"
    ) === "ar" ? "ar" : "en",

    page: "home",
    categories: {},
    selected: null,
    busy: false,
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

        const j = Math.floor(
            Math.random() * (i + 1)
        );

        [a[i], a[j]] = [a[j], a[i]];

    }

    return a;
}

function button(
    text,
    action,
    cls = "",
    disabled = false
) {

    return `
        <button class="wide ${cls}"
                data-action="${action}"
                ${disabled ? "disabled" : ""}>
            ${text}
        </button>
    `;
}

function back(action) {

    return button(
        t("Back", "رجوع"),
        action,
        "secondary"
    );
}

function flash(imposer) {

    // Private roles must not be announced to nearby
    // players through different sound effects.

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

async function loadCategories() {

    const url = new URL(
        `../categories/categories-${game.language}.json`,
        import.meta.url
    );

    const response = await fetch(url, {
        cache: "no-store"
    });

    if (!response.ok) {

        throw Error(t(
            "Category file not found.",
            "ملف التصنيفات غير موجود."
        ));

    }

    const data = await response.json();

    game.categories = Object.fromEntries(

        Object.entries(data)

            .filter(([key, words]) =>
                key.trim() && Array.isArray(words)
            )

            .map(([key, words]) => [

                key,

                [...new Set(
                    words
                        .filter(w => typeof w === "string")
                        .map(w => w.trim())
                        .filter(Boolean)
                )]

            ])

            .filter(([key, words]) =>
                words.length >= 5
            )
    );

    if (!Object.keys(game.categories).length) {

        throw Error(t(
            "No valid categories.",
            "لا توجد تصنيفات صالحة."
        ));

    }
}

const categoryColors = [

    [
        "#d4f4e5", "#a6dfc4", "#216a4a",
        "#203e32", "#365a48", "#a5e4bb"
    ],

    [
        "#ffe3a8", "#f1ca77", "#87571d",
        "#44371e", "#6d552d", "#ffdb91"
    ],

    [
        "#e8ddff", "#cbb5f8", "#6040a8",
        "#3b2c59", "#5b447d", "#cfbaff"
    ],

    [
        "#d9edff", "#b2d6f8", "#275b8e",
        "#233b51", "#395e7c", "#afd7ff"
    ],

    [
        "#ffdce9", "#f4b9d1", "#a23f65",
        "#492839", "#76415c", "#ffbdd8"
    ],

    [
        "#ffdfcb", "#f4bda0", "#9c4b24",
        "#4a3026", "#78513b", "#ffc5a3"
    ],

    [
        "#d9f5f4", "#a9dfdc", "#226b69",
        "#193d3b", "#32615e", "#9ce5df"
    ],

    [
        "#eee4dc", "#d8c5b5", "#795940",
        "#41332a", "#695346", "#e9c9ae"
    ]

];

function categoryIcon(category) {

    const name = category.toLowerCase();

    const icons = [

        [["football", "soccer", "كرة القدم"], "⚽"],

        [["food", "meal", "أكلات", "اكلات", "طعام"], "🍔"],

        [["video game", "gaming", "ألعاب", "العاب"], "🎮"],

        [["animal", "حيوانات"], "🐼"],

        [["countr", "دول", "بلدان"], "🌍"],

        [["car", "vehicle", "سيارات"], "🚗"],

        [["technology", "تقنية", "تكنولوجيا"], "💻"],

        [["history", "تاريخ"], "🏛️"],

        [["movie", "film", "أفلام", "افلام"], "🎬"],

        [["sport", "رياضة"], "🏆"],

        [["fruit", "فواكه"], "🍎"],

        [["science", "علوم"], "🔬"],

        [["school", "مدرسة"], "📚"],

        [["music", "موسيقى"], "🎵"],

        [["brand", "ماركات"], "🛍️"],

        [["city", "cities", "مدن"], "🏙️"],

        [["job", "profession", "مهن"], "💼"],

        [["drink", "مشروبات"], "🥤"]

    ];

    const match = icons.find(item =>

        item[0].some(word => name.includes(word))

    );

    return match ? match[1] : "✦";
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

                const originalIndex =
                    allKeys.indexOf(key);

                const colors = categoryColors[

                    (originalIndex >= 0
                        ? originalIndex
                        : i) % categoryColors.length

                ];

                const active = choice === key;

                return `

                    <button
                        class="tile ${active ? "selected" : ""}"
                        data-action="${action}:${i}"
                        aria-pressed="${active}"

                        style="
                            --tile-bg:${colors[0]};
                            --tile-border:${colors[1]};
                            --tile-text:${colors[2]};

                            --tile-dark-bg:${colors[3]};
                            --tile-dark-border:${colors[4]};
                            --tile-dark-text:${colors[5]};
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
    render,
    loadCategories,
    openLeave
};

const local = createLocalGame(context);
const online = createOnlineGame(context);

function homeScreen() {

    return `

        <div class="hero center">

            <div>

                <div class="mascot">👀</div>

                <h1>
                    ${t(
                        "Who is the Imposer?",
                        "مين برا السالفة؟"
                    )}
                </h1>

                <p>
                    ${t(
                        "One secret. One Imposer.",
                        "كلمة سرية ولاعب برا السالفة."
                    )}
                </p>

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

function render() {

    app.dir = game.language === "ar"
        ? "rtl"
        : "ltr";

    document.documentElement.lang = game.language;

    $("language").textContent =
        game.language === "ar" ? "EN" : "عربي";

    $("language").disabled = online.inRoom();

    $("exit").hidden = game.page === "home";

    translateSettings(game.language);
    online.updateSettingsUI();

    let html = "";

    if (game.page === "home") {

        html = homeScreen();

    } else if ([
        "localCategories",
        "setup",
        "localGame"
    ].includes(game.page)) {

        html = local.render();

    } else {

        html = online.render();

    }

    if (game.error) {

        html += `
            <p class="settings-error">
                ${esc(game.error)}
            </p>
        `;

    }

    screen.innerHTML = html;
}

screen.addEventListener("input", event => {

    local.input(event.target);
    online.input(event.target);

});

screen.addEventListener("click", async event => {

    const target = event.target.closest("button");

    if (!target || target.disabled || game.busy) {
        return;
    }

    const action = target.dataset.action;

    if (!action) return;

    const [command, argument] = action.split(":");
    const index = Number(argument);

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
            "localCategories",
            "setup",
            "localGame"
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

    if (preferences.vfxEnabled) {

        screen.classList.remove("enter");
        void screen.offsetWidth;
        screen.classList.add("enter");

    }
});

function openLeave() {

    leaveDialog.dir =
        game.language === "ar" ? "rtl" : "ltr";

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

    if (!leaveDialog.open) {

        leaveDialog.showModal();

    }
}

$("exit").onclick = () => {

    if (!game.busy) openLeave();

};

$("cancelLeave").onclick = () => {

    leaveDialog.close();

};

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

$("language").onclick = async () => {

    if (online.inRoom() || game.busy) return;

    if (game.page === "localGame") {

        openLeave();
        return;

    }

    game.busy = true;

    game.language = game.language === "en"
        ? "ar"
        : "en";

    localStorage.setItem(
        "imposerLanguage",
        game.language
    );

    game.selected = null;
    game.page = "home";

    try {

        await loadCategories();
        game.error = "";

    } catch (error) {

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

            await document.documentElement
                .requestFullscreen();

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

    .then(render)

    .catch(error => {

        game.error = error.message;
        render();

    });
