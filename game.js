
const screen = document.getElementById("screen");
const app = document.getElementById("app");
const dialog = document.getElementById("leaveDialog");
const settingsDialog = document.getElementById("settingsDialog");
const settingsGear = document.getElementById("partySettings");

let language = localStorage.getItem("imposerLanguage") || "en";
let page = "home";
let categories = {};
let selected = null;
let names = ["", "", ""];
let playerName = "";
let joinCode = "";

let F;
let uid;
let room = "";
let state = {};
let members = {};
let categoryVotes = {};
let votes = {};
let role = null;
let listeners = [];
let hostSecret = null;
let busy = false;
let revealed = false;
let pendingCategory = null;
let pendingVote = null;
let local = {};
let errorMessage = "";

const t = (en, ar) => language === "ar" ? ar : en;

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
    const element = document.getElementById("vignette");

    element.className = "";
    void element.offsetWidth;

    element.className = imposer
        ? "red-flash"
        : "green";
}

async function loadCategories() {
    const response = await fetch(
        `categories-${language}.json`,
        { cache: "no-store" }
    );

    if (!response.ok) {
        throw Error("Category file not found.");
    }

    const data = await response.json();

    categories = Object.fromEntries(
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
        throw Error("No valid categories.");
    }
}

// CATEGORY DESIGN

const categoryColors = [
    ["#d4f4e5", "#a6dfc4", "#216a4a"],
    ["#ffe3a8", "#f1ca77", "#87571d"],
    ["#e8ddff", "#cbb5f8", "#6040a8"],
    ["#d9edff", "#b2d6f8", "#275b8e"],
    ["#ffdce9", "#f4b9d1", "#a23f65"],
    ["#ffdfcb", "#f4bda0", "#9c4b24"],
    ["#d9f5f4", "#a9dfdc", "#226b69"],
    ["#eee4dc", "#d8c5b5", "#795940"]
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

function grid(keys, choice, action) {
    const allKeys = page === "party"
        ? (state.categories || keys)
        : Object.keys(categories);

    return `
        <div class="grid">

            ${keys.map((key, i) => {
                const originalIndex = allKeys.indexOf(key);

                const colors = categoryColors[
                    (originalIndex >= 0 ? originalIndex : i)
                    % categoryColors.length
                ];

                const active = choice === key;

                return `
                    <button
                        class="tile ${active ? "selected" : ""}"
                        data-action="${action}:${i}"
                        aria-pressed="${active}"
                        style="
                            --tile-bg: ${colors[0]};
                            --tile-border: ${colors[1]};
                            --tile-text: ${colors[2]};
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

// ONLINE CONNECTION

function isHost() {
    return !!uid && state.host === uid;
}

function ids() {
    return Object.keys(members);
}

function pname(id) {
    return esc(members[id]?.name || "Player");
}

function path(part = "") {
    return F.ref(
        F.database,
        `rooms/${room}${part ? "/" + part : ""}`
    );
}

async function connectOnline() {
    F = await import("./firebase.js");
    uid = await F.connect();
}

function listen(part, callback) {
    listeners.push(
        F.onValue(path(part), snap => {
            callback(snap.val());
        }, error => {
            errorMessage = error.message;
            render();
        })
    );
}

function stopListeners() {
    listeners.forEach(fn => fn());
    listeners = [];
}

function watchRoom() {
    stopListeners();

    listen("state", value => {
        if (!value) {
            stopListeners();
            room = "";
            state = {};
            members = {};
            role = null;
            selected = null;
            page = "home";
            render();
            return;
        }

        if (state.phase !== value.phase ||
            state.round !== value.round) {
            revealed = false;
            pendingVote = null;
            pendingCategory = null;
        }

        state = value;
        render();
    });

    listen("players", value => {
        members = value || {};
        render();
    });

    listen("categoryVotes", value => {
        categoryVotes = value || {};
        render();
    });

    listen("votes", value => {
        votes = value || {};
        render();
    });

    listen(`roles/${uid}`, value => {
        role = value;
        render();
    });
}

async function createRoom() {
    await connectOnline();

    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    let created = false;

    for (let attempt = 0; attempt < 5; attempt++) {
        room = Array.from(
            crypto.getRandomValues(new Uint8Array(6)),
            n => alphabet[n % alphabet.length]
        ).join("");

        const result = await F.runTransaction(
            path("state"),
            old => old ? undefined : {
                host: uid,
                language,
                phase: "lobby",
                categoryVoting: false,
                round: 1,
                categories: Object.keys(categories)
            }
        );

        if (result.committed) {
            created = true;
            break;
        }
    }

    if (!created) {
        room = "";
        throw Error("Could not create room.");
    }

    await F.set(path(`players/${uid}`), {
        name: playerName.trim().slice(0, 24)
    });

    await F.onDisconnect(
        path(`players/${uid}`)
    ).remove();

    selected = null;
    page = "party";
    watchRoom();
}

async function joinRoom() {
    await connectOnline();

    room = joinCode.trim().toUpperCase();

    if (!/^[A-Z0-9]{6}$/.test(room)) {
        room = "";
        throw Error("Invalid party code.");
    }

    const snap = await F.get(path("state"));
    const info = snap.val();

    if (!info || info.phase !== "lobby") {
        room = "";
        throw Error("Room not found or game already started.");
    }

    if (info.language !== language) {
        language = info.language;
        await loadCategories();
    }

    await F.set(path(`players/${uid}`), {
        name: playerName.trim().slice(0, 24)
    });

    const players = (
        await F.get(path("players"))
    ).val() || {};

    if (Object.keys(players).length > 20) {
        await F.remove(path(`players/${uid}`));
        room = "";
        throw Error("Party is full.");
    }

    await F.onDisconnect(
        path(`players/${uid}`)
    ).remove();

    selected = null;
    page = "party";
    watchRoom();
}

async function changeState(values) {
    await F.update(path("state"), values);
}

async function clearEntries(part) {
    const snapshot = await F.get(path(part));

    await Promise.all(
        Object.keys(snapshot.val() || {}).map(id =>
            F.remove(path(`${part}/${id}`))
        )
    );
}

// PARTY SETTINGS

function canOpenSettings() {
    return page === "party" &&
           !!room &&
           state.phase === "lobby" &&
           isHost();
}

function updateSettingsLanguage() {
    settingsDialog.dir =
        language === "ar" ? "rtl" : "ltr";

    const labels = {
        settingsTitle: t(
            "Party settings",
            "إعدادات الغرفة"
        ),

        categorySettingsTitle: t(
            "Category selection",
            "اختيار التصنيف"
        ),

        hostModeTitle: t(
            "Leader chooses",
            "المضيف يختار"
        ),

        hostModeDescription: t(
            "The party leader selects the category.",
            "يختار المضيف التصنيف."
        ),

        voteModeTitle: t(
            "Players vote",
            "تصويت اللاعبين"
        ),

        voteModeDescription: t(
            "Players vote for their preferred category.",
            "يصوت اللاعبون للتصنيف المفضل لديهم."
        ),

        tieTitle: t(
            "👑 Leader breaks ties",
            "👑 المضيف يحسم التعادل"
        ),

        tieDescription: t(
            "The leader only votes to break category ties.",
            "المضيف يصوت فقط عند تعادل التصنيفات."
        ),

        saveSettings: t(
            "Save settings",
            "حفظ الإعدادات"
        )
    };

    Object.entries(labels).forEach(([id, text]) => {
        document.getElementById(id).textContent = text;
    });
}

function updateTieNotice() {
    const choice = settingsDialog.querySelector(
        'input[name="categoryMode"]:checked'
    );

    document.getElementById("tieNotice").hidden =
        choice?.value !== "vote";
}

function openSettings() {
    if (!canOpenSettings() || busy) return;

    updateSettingsLanguage();

    const mode = state.categoryVoting
        ? "vote"
        : "host";

    settingsDialog.querySelectorAll(
        'input[name="categoryMode"]'
    ).forEach(input => {
        input.checked = input.value === mode;
    });

    document.getElementById("settingsError").textContent = "";

    updateTieNotice();

    if (!settingsDialog.open) {
        settingsDialog.showModal();
    }
}

settingsGear.onclick = openSettings;

settingsDialog.querySelectorAll(
    'input[name="categoryMode"]'
).forEach(input => {
    input.addEventListener("change", updateTieNotice);
});

document.getElementById("closeSettings").onclick = () => {
    settingsDialog.close();
};

settingsDialog.addEventListener("click", event => {
    if (event.target !== settingsDialog) return;

    const rect = settingsDialog.getBoundingClientRect();

    if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
    ) {
        settingsDialog.close();
    }
});

document.getElementById("saveSettings").onclick = async () => {
    if (!canOpenSettings() || busy) return;

    const choice = settingsDialog.querySelector(
        'input[name="categoryMode"]:checked'
    );

    if (!choice) return;

    const saveButton =
        document.getElementById("saveSettings");

    const errorBox =
        document.getElementById("settingsError");

    busy = true;
    saveButton.disabled = true;
    errorBox.textContent = "";

    try {
        await changeState({
            categoryVoting: choice.value === "vote"
        });

        settingsDialog.close();

    } catch (error) {
        errorBox.textContent = error.message;

    } finally {
        busy = false;
        saveButton.disabled = false;
        render();
    }
};

// ONLINE GAME ENGINE

async function beginOnline(category) {
    const players = ids();

    if (players.length < 3) {
        throw Error("At least three players required.");
    }

    const words = categories[category];

    if (!words || words.length < 5) {
        throw Error("Invalid category.");
    }

    const secret = shuffle(words)[0];
    const spy = shuffle(players)[0];

    hostSecret = {
        secret,
        spy,
        category,
        players
    };

    await clearEntries("votes");

    await Promise.all(
        players.map(id =>
            F.set(path(`roles/${id}`), {
                imposer: id === spy,
                word: id === spy ? "" : secret,
                category,
                round: state.round || 1
            })
        )
    );

    await changeState({
        phase: "roles",
        category,
        tied: null,
        choices: null,
        result: null
    });
}

function categoryWinners() {
    const keys = state.categories || [];
    const eligible = ids().filter(id => id !== state.host);

    const counts = keys.map(key =>
        eligible.filter(id => categoryVotes[id] === key).length
    );

    const max = Math.max(...counts);

    return keys.filter((key, i) => counts[i] === max);
}

async function resolveCategory() {
    const eligible = ids().filter(id => id !== state.host);

    if (!eligible.every(id =>
        (state.categories || []).includes(categoryVotes[id])
    )) {
        throw Error("Waiting for category votes.");
    }

    const winners = categoryWinners();

    if (winners.length === 1) {
        await beginOnline(winners[0]);
    } else {
        await changeState({
            phase: "categoryTie",
            tied: winners
        });
    }
}

async function finishOnline(won) {
    if (!hostSecret) {
        throw Error("Host round information unavailable.");
    }

    await changeState({
        phase: "result",
        result: {
            won,
            secret: hostSecret.secret,
            spy: hostSecret.spy
        }
    });
}

async function resolveVotes() {
    if (!hostSecret) {
        throw Error("Host round information unavailable.");
    }

    const players = ids();

    if (!players.every(id =>
        players.includes(votes[id]) && votes[id] !== id
    )) {
        throw Error("Waiting for votes.");
    }

    const counts = players.map(id =>
        players.filter(voter => votes[voter] === id).length
    );

    const max = Math.max(...counts);

    const winners = players.filter(
        (id, i) => counts[i] === max
    );

    if (winners.length !== 1) {
        pendingVote = null;
        await clearEntries("votes");
        await changeState({ phase: "vote" });
        return;
    }

    if (winners[0] !== hostSecret.spy) {
        await finishOnline(true);
        return;
    }

    const choices = shuffle([
        hostSecret.secret,
        ...shuffle(
            categories[hostSecret.category]
                .filter(w => w !== hostSecret.secret)
        ).slice(0, 4)
    ]);

    await F.remove(
        path(`guesses/${hostSecret.spy}`)
    );

    await changeState({
        phase: "guess",
        choices,
        accused: hostSecret.spy
    });
}

async function leave() {
    const oldRoom = room;
    const host = isHost();

    stopListeners();

    if (oldRoom && F && uid) {
        try {
            await F.onDisconnect(
                path(`players/${uid}`)
            ).cancel();

            if (host) {
                await F.remove(path("state"));
            }

            await F.remove(path(`players/${uid}`));
        } catch (e) {
            console.error(e);
        }
    }

    room = "";
    state = {};
    members = {};
    votes = {};
    categoryVotes = {};
    role = null;
    hostSecret = null;
    selected = null;
    pendingCategory = null;
    pendingVote = null;
    local = {};
    revealed = false;
    errorMessage = "";
    page = "home";

    render();
}

// LOCAL GAME ENGINE

function startLocal() {
    if (!categories[selected]) {
        throw Error("Select a category first.");
    }

    const players = names.map(
        (name, i) => name.trim() ||
            t("Player ", "لاعب ") + (i + 1)
    );

    local = {
        players,
        secret: shuffle(categories[selected])[0],
        spy: Math.floor(Math.random() * players.length),
        index: 0,
        turn: 0,
        votes: [],
        phase: "pass"
    };

    revealed = false;
    page = "localGame";
}

function localScreen() {
    const l = local;
    const name = i => esc(l.players[i]);

    if (l.phase === "pass") {
        return `
            <div class="center">
                <h1>${name(l.index)}</h1>
                <div class="secret">🔒</div>
                ${button(t("Reveal role", "اكشف دورك"), "localReveal")}
            </div>
        `;
    }

    if (l.phase === "reveal") {
        const spy = l.index === l.spy;

        return `
            <div class="center">
                <h1>${name(l.index)}</h1>

                <div class="secret ${spy ? "imposer" : "innocent"}">
                    ${spy
                        ? t("You are the Imposer!", "أنت برا السالفة!")
                        : esc(l.secret)}
                </div>

                ${button(t("Hide and pass", "إخفاء وتسليم"), "localNext")}
            </div>
        `;
    }

    if (l.phase === "questions") {
        return `
            <h1>${name(l.turn % l.players.length)}</h1>

            <p>${t("Ask this player", "اسأل هذا اللاعب")}</p>

            <div class="secret">
                ${name((l.turn + 1) % l.players.length)}
            </div>

            ${button(t("Next question", "السؤال التالي"), "localQuestion")}

            ${button(t("Start voting", "ابدأ التصويت"), "localVoting", "secondary")}
        `;
    }

    if (l.phase === "passvote") {
        return `
            <h1>${name(l.index)}</h1>
            <div class="secret">🔒</div>
            ${button(t("Vote now", "صوت الآن"), "localReady")}
        `;
    }

    if (l.phase === "vote") {
        return `
            <h1>${name(l.index)}</h1>

            <p>${t("Who is the Imposer?", "مين برا السالفة؟")}</p>

            ${l.players.map((p, i) =>
                i === l.index ? "" :
                    button(esc(p), `localVote:${i}`, "secondary")
            ).join("")}
        `;
    }

    if (l.phase === "guess") {
        return `
            <h1>${name(l.spy)}</h1>

            <p>${t("Guess the secret word", "خمن الكلمة")}</p>

            ${l.choices.map((w, i) =>
                button(esc(w), `localGuess:${i}`, "secondary")
            ).join("")}
        `;
    }

    return `
        <div class="center">

            <h1>${l.won
                ? t("Imposer wins!", "برا السالفة فاز!")
                : t("Group wins!", "المجموعة فازت!")}</h1>

            <p>${t("Imposer", "برا السالفة")}: ${name(l.spy)}</p>

            <div class="secret innocent">
                ${esc(l.secret)}
            </div>

            ${button(t("Next round", "جولة جديدة"), "localStart")}

            ${button(t("Main menu", "القائمة الرئيسية"), "exit", "secondary")}

        </div>
    `;
}

// ONLINE PARTY SCREENS

function partyScreen() {
    const host = isHost();
    const keys = state.categories || [];

    if (state.phase === "lobby") {
        return `
            <div class="room-code">

                <div class="label">
                    ${t("Party code", "رمز الغرفة")}
                </div>

                <div class="code">
                    ${esc(room)}
                </div>

                ${button(t("Copy code", "نسخ الرمز"), "copy", "secondary")}

            </div>

            <h2>
                ${t("Players", "اللاعبون")} · ${ids().length}/20
            </h2>

            ${ids().map(id => `
                <div class="player">
                    <span>${pname(id)}</span>
                    ${id === state.host ? "👑" : ""}
                </div>
            `).join("")}

            <div class="mode-notice">
                ${state.categoryVoting
                    ? t("Category selection: Player voting", "اختيار التصنيف: تصويت اللاعبين")
                    : t("Category selection: Leader chooses", "اختيار التصنيف: المضيف يختار")}
            </div>

            ${host ? `

                ${!state.categoryVoting
                    ? grid(keys, selected, "select")
                    : ""}

                ${button(
                    state.categoryVoting
                        ? t("Start category vote", "ابدأ تصويت التصنيف")
                        : t("Start game", "ابدأ اللعبة"),
                    "onlineStart",
                    "",
                    ids().length < 3 ||
                    (!state.categoryVoting && !keys.includes(selected))
                )}

            ` : `

                <p>
                    ${t("Waiting for leader...", "بانتظار المضيف...")}
                </p>

            `}
        `;
    }

    if (state.phase === "categoryVote") {
        const eligible = ids().filter(id => id !== state.host);

        const submitted = eligible.filter(
            id => keys.includes(categoryVotes[id])
        ).length;

        return `
            <h1>${t("Vote for a category", "صوت للتصنيف")}</h1>

            <p>
                ${submitted}/${eligible.length}
                ${t("votes submitted", "صوت")}
            </p>

            ${host
                ? `<p>${t(
                    "You can only vote if there is a tie.",
                    "يمكنك التصويت فقط عند التعادل."
                )}</p>`
                : categoryVotes[uid]
                    ? `<div class="secret innocent">✓</div>`
                    : grid(keys, pendingCategory, "categoryPick") +
                      button(
                          t("Confirm vote", "تأكيد التصويت"),
                          "categoryConfirm",
                          "",
                          !pendingCategory
                      )
            }

            ${host ? button(
                t("Finish voting", "إنهاء التصويت"),
                "resolveCategory",
                "",
                submitted !== eligible.length
            ) : ""}
        `;
    }

    if (state.phase === "categoryTie") {
        return `
            <h1>${t("Category tie!", "تعادل التصنيفات!")}</h1>

            ${host
                ? grid(state.tied || [], pendingCategory, "tiePick") +
                  button(
                      t("Confirm winner", "تأكيد الفائز"),
                      "tieConfirm",
                      "",
                      !pendingCategory
                  )
                : `<p>${t(
                    "Waiting for the leader to break the tie.",
                    "بانتظار المضيف لحسم التعادل."
                )}</p>`
            }
        `;
    }

    if (state.phase === "roles") {
        const currentRole =
            role && role.round === state.round ? role : null;

        return `
            <div class="center">

                <h1>${t("Your role", "دورك")}</h1>

                ${revealed && currentRole
                    ? `<div class="secret ${currentRole.imposer ? "imposer" : "innocent"}">
                        ${currentRole.imposer
                            ? t("You are the Imposer!", "أنت برا السالفة!")
                            : esc(currentRole.word)}
                       </div>`
                    : `<div class="secret">🔒</div>` +
                      button(
                          t("Reveal role", "اكشف دورك"),
                          "onlineReveal",
                          "",
                          !currentRole
                      )
                }

                ${host ? button(
                    t("Start questions", "ابدأ الأسئلة"),
                    "questions"
                ) : ""}

            </div>
        `;
    }

    if (state.phase === "questions") {
        return `
            <h1>${t("Question round", "مرحلة الأسئلة")}</h1>

            <p>${t(
                "Ask each other questions without revealing the word.",
                "اسألوا بعضكم دون كشف الكلمة."
            )}</p>

            ${button(
                revealed
                    ? t("Hide my role", "إخفاء دوري")
                    : t("View my role", "عرض دوري"),
                "showRole",
                "secondary"
            )}

            ${revealed && role && role.round === state.round ? `
                <div class="secret ${role.imposer ? "imposer" : "innocent"}">
                    ${role.imposer
                        ? t("Imposer", "برا السالفة")
                        : esc(role.word)}
                </div>
            ` : ""}

            ${host ? button(
                t("Start voting", "ابدأ التصويت"),
                "onlineVoting"
            ) : ""}
        `;
    }

    if (state.phase === "vote") {
        const eligible = ids().filter(id => id !== uid);

        return `
            <h1>${t("Who is the Imposer?", "مين برا السالفة؟")}</h1>

            ${votes[uid]
                ? `<div class="secret innocent">✓</div>`
                : eligible.map((id, i) =>
                    button(
                        (pendingVote === id ? "✓ " : "") + pname(id),
                        `suspect:${i}`,
                        "secondary"
                    )
                  ).join("") +
                  button(
                      t("Confirm vote", "تأكيد التصويت"),
                      "voteConfirm",
                      "",
                      !pendingVote
                  )
            }

            <p>
                ${Object.keys(votes).length}/${ids().length}
                ${t("votes", "أصوات")}
            </p>

            ${host ? button(
                t("Reveal results", "عرض النتائج"),
                "resolveVotes",
                "",
                !ids().every(id => votes[id])
            ) : ""}
        `;
    }

    if (state.phase === "guess") {
        return `
            <h1>${t("Final chance", "الفرصة الأخيرة")}</h1>

            ${role?.imposer
                ? (state.choices || []).map((w, i) =>
                    button(esc(w), `onlineGuess:${i}`, "secondary")
                  ).join("")
                : `<p>${t(
                    "Waiting for the Imposer's guess.",
                    "بانتظار تخمين برا السالفة."
                )}</p>`
            }

            ${host ? button(
                t("Check guess", "تحقق من التخمين"),
                "checkGuess"
            ) : ""}
        `;
    }

    if (state.phase === "result") {
        const r = state.result || {};

        return `
            <div class="center">

                <h1>${r.won
                    ? t("Imposer wins!", "برا السالفة فاز!")
                    : t("Group wins!", "المجموعة فازت!")}</h1>

                <p>
                    ${t("Imposer", "برا السالفة")}: ${pname(r.spy)}
                </p>

                <div class="secret innocent">
                    ${esc(r.secret)}
                </div>

                ${host ? button(
                    t("Return to lobby", "العودة للغرفة"),
                    "lobby"
                ) : ""}

            </div>
        `;
    }

    return "<p>Loading party...</p>";
}

// MAIN INTERFACE

function render() {
    app.dir = language === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = language;

    document.getElementById("language").textContent =
        language === "ar" ? "EN" : "عربي";

    document.getElementById("language").disabled = !!room;
    document.getElementById("exit").hidden = page === "home";

    settingsGear.hidden = !canOpenSettings();

    document.getElementById("settingsLabel").textContent =
        t("Settings", "الإعدادات");

    settingsGear.setAttribute(
        "aria-label",
        t("Party settings", "إعدادات الغرفة")
    );

    if (!canOpenSettings() && settingsDialog.open) {
        settingsDialog.close();
    }

    let h = "";

    if (page === "home") {
        h = `
            <div class="hero center">
                <div>

                    <div class="mascot">👀</div>

                    <h1>${t("Who is the Imposer?", "مين برا السالفة؟")}</h1>

                    <p>${t(
                        "One secret. One Imposer.",
                        "كلمة سرية ولاعب برا السالفة."
                    )}</p>

                </div>
            </div>

            ${button(t("🌐 Play Online", "🌐 العب أونلاين"), "online")}

            ${button(t("👥 Play Locally", "👥 العب محلياً"), "localCategories", "local")}
        `;
    }

    else if (page === "online") {
        h = `
            <h1>${t("Play Online", "العب أونلاين")}</h1>

            ${button(t("Create game", "إنشاء لعبة"), "create")}

            ${button(t("Join game", "انضم إلى لعبة"), "join", "secondary")}

            ${back("home")}
        `;
    }

    else if (page === "create" || page === "join") {
        h = `
            <h1>${page === "create"
                ? t("Create game", "إنشاء لعبة")
                : t("Join game", "انضم إلى لعبة")}</h1>

            <input id="playerName"
                   maxlength="24"
                   placeholder="${t("Your name", "اسمك")}"
                   value="${esc(playerName)}">

            ${page === "join" ? `
                <input id="joinCode"
                       maxlength="6"
                       placeholder="${t("Party code", "رمز الغرفة")}"
                       value="${esc(joinCode)}">
            ` : ""}

            ${button(
                t("Continue", "متابعة"),
                page === "create" ? "createRoom" : "joinRoom"
            )}

            ${back("online")}
        `;
    }

    else if (page === "localCategories") {
        h = `
            <h1>${t("Pick a category", "اختر التصنيف")}</h1>

            ${grid(Object.keys(categories), selected, "select")}

            ${button(
                t("Confirm category", "تأكيد التصنيف"),
                "setup",
                "",
                !selected
            )}

            ${back("home")}
        `;
    }

    else if (page === "setup") {
        h = `
            <h1>${t("Who is playing?", "مين يلعب؟")}</h1>

            ${names.map((name, i) => `
                <div class="row">

                    <input data-name="${i}"
                           maxlength="24"
                           value="${esc(name)}"
                           placeholder="${t("Player", "لاعب")} ${i + 1}">

                    ${names.length > 3
                        ? `<button class="mini" data-action="remove:${i}">×</button>`
                        : ""}

                </div>
            `).join("")}

            ${button(
                t("+ Add player", "+ إضافة لاعب"),
                "add",
                "secondary",
                names.length >= 20
            )}

            ${button(t("Start game", "ابدأ اللعبة"), "localStart")}

            ${back("localCategories")}
        `;
    }

    else if (page === "localGame") {
        h = localScreen();
    }

    else if (page === "party") {
        h = partyScreen();
    }

    if (errorMessage) {
        h += `<p style="color:#dc2626">${esc(errorMessage)}</p>`;
    }

    screen.innerHTML = h;
}

// INPUT EVENTS

screen.addEventListener("input", event => {
    const el = event.target;

    if (el.dataset.name !== undefined) {
        names[Number(el.dataset.name)] = el.value;
    }

    if (el.id === "playerName") {
        playerName = el.value;
    }

    if (el.id === "joinCode") {
        joinCode = el.value.toUpperCase();
        el.value = joinCode;
    }
});

// BUTTON EVENTS

screen.addEventListener("click", async event => {
    const action = event.target.closest("button")?.dataset.action;

    if (!action || busy) return;

    busy = true;
    errorMessage = "";

    const [command, argument] = action.split(":");
    const index = Number(argument);

    try {

        if (["home", "online", "create", "join",
             "localCategories", "setup"].includes(command)) {

            page = command;
        }

        else if (command === "select") {
            selected = (
                page === "party"
                    ? state.categories
                    : Object.keys(categories)
            )[index];
        }

        else if (command === "add") {
            if (names.length < 20) names.push("");
        }

        else if (command === "remove") {
            if (names.length > 3) names.splice(index, 1);
        }

        else if (command === "localStart") {
            startLocal();
        }

        else if (command === "localReveal") {
            local.phase = "reveal";
            flash(local.index === local.spy);
        }

        else if (command === "localNext") {
            local.index++;

            local.phase = local.index < local.players.length
                ? "pass" : "questions";
        }

        else if (command === "localQuestion") {
            local.turn++;
        }

        else if (command === "localVoting") {
            local.index = 0;
            local.votes = [];
            local.phase = "passvote";
        }

        else if (command === "localReady") {
            local.phase = "vote";
        }

        else if (command === "localVote") {
            local.votes.push(index);
            local.index++;

            if (local.index < local.players.length) {
                local.phase = "passvote";
            } else {
                const counts = local.players.map((_, i) =>
                    local.votes.filter(v => v === i).length
                );

                const max = Math.max(...counts);

                const top = counts.map((n, i) =>
                    n === max ? i : -1
                ).filter(i => i >= 0);

                if (top.length !== 1) {
                    local.index = 0;
                    local.votes = [];
                    local.phase = "passvote";

                } else if (top[0] !== local.spy) {
                    local.won = true;
                    local.phase = "result";

                } else {
                    local.choices = shuffle([
                        local.secret,
                        ...shuffle(
                            categories[selected].filter(
                                w => w !== local.secret
                            )
                        ).slice(0, 4)
                    ]);

                    local.phase = "guess";
                }
            }
        }

        else if (command === "localGuess") {
            local.won = local.choices[index] === local.secret;
            local.phase = "result";
        }

        else if (command === "createRoom" || command === "joinRoom") {
            if (!playerName.trim()) {
                throw Error(t("Enter your name.", "أدخل اسمك."));
            }

            if (command === "createRoom") {
                await createRoom();
            } else {
                await joinRoom();
            }
        }

        else if (command === "copy") {
            await navigator.clipboard.writeText(room);
        }

        else if (command === "onlineStart" && isHost()) {
            if (ids().length < 3) {
                throw Error("At least three players required.");
            }

            pendingCategory = null;

            if (state.categoryVoting) {
                await clearEntries("categoryVotes");

                await changeState({
                    phase: "categoryVote"
                });
            } else {
                await beginOnline(selected);
            }
        }

        else if (command === "categoryPick" && !isHost()) {
            pendingCategory = state.categories[index];
        }

        else if (command === "categoryConfirm" && !isHost()) {
            if (pendingCategory) {
                await F.set(
                    path(`categoryVotes/${uid}`),
                    pendingCategory
                );
            }
        }

        else if (command === "resolveCategory" && isHost()) {
            pendingCategory = null;
            await resolveCategory();
        }

        else if (command === "tiePick" && isHost()) {
            pendingCategory = state.tied[index];
        }

        else if (command === "tieConfirm" && isHost()) {
            if ((state.tied || []).includes(pendingCategory)) {
                await beginOnline(pendingCategory);
            }
        }

        else if (
            command === "onlineReveal" &&
            role &&
            role.round === state.round
        ) {
            revealed = true;
            flash(role.imposer);
        }

        else if (command === "questions" && isHost()) {
            await changeState({ phase: "questions" });
        }

        else if (command === "showRole") {
            revealed = !revealed;
        }

        else if (command === "onlineVoting" && isHost()) {
            await clearEntries("votes");
            await changeState({ phase: "vote" });
        }

        else if (command === "suspect") {
            pendingVote = ids().filter(id => id !== uid)[index];
        }

        else if (command === "voteConfirm" && pendingVote) {
            await F.set(path(`votes/${uid}`), pendingVote);
        }

        else if (command === "resolveVotes" && isHost()) {
            await resolveVotes();
        }

        else if (command === "onlineGuess" && role?.imposer) {
            await F.set(
                path(`guesses/${uid}`),
                state.choices[index]
            );
        }

        else if (command === "checkGuess" && isHost()) {
            if (!hostSecret) {
                throw Error("Host information unavailable.");
            }

            const guess = (
                await F.get(path(`guesses/${hostSecret.spy}`))
            ).val();

            if (guess === null) {
                throw Error("Waiting for guess.");
            }

            await finishOnline(guess === hostSecret.secret);
        }

        else if (command === "lobby" && isHost()) {
            hostSecret = null;
            pendingCategory = null;

            await changeState({
                phase: "lobby",
                round: (state.round || 1) + 1,
                result: null,
                choices: null,
                accused: null,
                tied: null
            });
        }

        else if (command === "exit") {
            openLeave();
        }

    } catch (error) {
        errorMessage = error.message;
    }

    busy = false;
    render();

    screen.classList.remove("enter");
    void screen.offsetWidth;
    screen.classList.add("enter");
});

// LEAVE GAME

function openLeave() {
    dialog.dir = language === "ar" ? "rtl" : "ltr";

    document.getElementById("leaveTitle").textContent =
        t("Leave game?", "مغادرة اللعبة؟");

    document.getElementById("leaveText").textContent =
        room && isHost()
            ? t("Leaving will close the party.", "مغادرتك ستغلق الغرفة.")
            : t("Your progress may be lost.", "قد تفقد تقدمك.");

    document.getElementById("confirmLeave").textContent =
        t("Leave game", "مغادرة اللعبة");

    document.getElementById("cancelLeave").textContent =
        t("Cancel", "إلغاء");

    if (!dialog.open) {
        dialog.showModal();
    }
}

document.getElementById("exit").onclick = openLeave;

document.getElementById("cancelLeave").onclick = () => {
    dialog.close();
};

document.getElementById("confirmLeave").onclick = async () => {
    dialog.close();
    await leave();
};

// LANGUAGE

document.getElementById("language").onclick = async () => {
    if (room) return;

    if (page === "localGame") {
        openLeave();
        return;
    }

    language = language === "en" ? "ar" : "en";

    localStorage.setItem("imposerLanguage", language);

    selected = null;
    page = "home";

    try {
        await loadCategories();
        errorMessage = "";
    } catch (error) {
        errorMessage = error.message;
    }

    render();
};

// FULL SCREEN

document.getElementById("fullscreen").onclick = async () => {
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

// START APPLICATION

loadCategories()
    .then(render)
    .catch(error => {
        errorMessage = error.message;
        render();
    });
