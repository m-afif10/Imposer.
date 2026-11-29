
const panel = document.getElementById("screen");
const app = document.getElementById("app");

let db = {};
let ar = false;
let stage = "loading";
let selected = null;
let names = ["", "", ""];
let players = [];
let scores = [];
let secret = "";
let spy = 0;
let i = 0;
let turn = 0;
let round = 1;
let votes = [];
let accused = -1;
let choices = [];
let won = false;
let used = new Map();
let error = "";

// LANGUAGE

const t = (en, arabic) => ar ? arabic : en;

// SAFE TEXT

const esc = s => String(s).replace(
    /[&<>"']/g,
    c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]
);

// RANDOMIZATION

function shuffle(array) {
    const result = [...array];

    for (let j = result.length - 1; j > 0; j--) {
        const k = Math.floor(Math.random() * (j + 1));

        [result[j], result[k]] =
        [result[k], result[j]];
    }

    return result;
}

// BUTTON GENERATOR

function btn(
    text,
    action,
    secondary = false,
    disabled = false
) {
    return `
        <button
            class="wide ${secondary ? "secondary" : ""}"
            data-action="${action}"
            ${disabled ? "disabled" : ""}>
            ${text}
        </button>
    `;
}

function back(action) {
    return `
        <button
            class="mini back"
            data-action="${action}">
            ${t("← Back", "رجوع")}
        </button>
    `;
}

// LOAD ADMIN DATABASE

async function load() {
    try {
        const response = await fetch(
            "./categories.json",
            { cache: "no-store" }
        );

        if (!response.ok) {
            throw Error("Cannot find categories.json");
        }

        const data = await response.json();

        if (
            !data ||
            typeof data !== "object" ||
            Array.isArray(data)
        ) {
            throw Error("Invalid category format");
        }

        db = Object.fromEntries(
            Object.entries(data)
                .filter(([key, value]) =>
                    key.trim() && Array.isArray(value)
                )
                .map(([key, value]) => [
                    key,
                    [...new Set(
                        value
                            .filter(x => typeof x === "string")
                            .map(x => x.trim())
                            .filter(Boolean)
                    )]
                ])
                .filter(([key, value]) => value.length >= 5)
        );

        if (!Object.keys(db).length) {
            throw Error(
                "Add a category with at least five unique answers."
            );
        }

        stage = "home";

    } catch (e) {
        error = e.message;
        stage = "error";
    }

    render();
}

// START ROUND

function start() {
    players = names.map((name, j) =>
        name.trim() ||
        t("Player ", "لاعب ") + (j + 1)
    );

    if (scores.length !== players.length) {
        scores = players.map(() => 0);
    }

    let seen = used.get(selected) || [];

    let pool = db[selected].filter(
        word => !seen.includes(word)
    );

    if (!pool.length) {
        seen = [];
        pool = db[selected];
    }

    secret = shuffle(pool)[0];

    used.set(selected, [...seen, secret]);

    spy = Math.floor(Math.random() * players.length);

    i = 0;
    turn = 0;
    votes = [];

    stage = "pass";

    render();
}

// FINISH ROUND

function finish(imposerWon) {
    won = imposerWon;

    if (won) {
        scores[spy] += 2;
    } else {
        votes.forEach((vote, j) => {
            if (j !== spy && vote === spy) {
                scores[j]++;
            }
        });
    }

    stage = "result";

    render();
}

// RENDER GAME

function render() {

    app.dir = ar ? "rtl" : "ltr";

    document.documentElement.lang =
        ar ? "ar" : "en";

    document.getElementById("lang").textContent =
        ar ? "EN" : "عربي";

    let h = "";

    const name = j => esc(players[j]);

    // MAIN MENU

    if (stage === "home") {

        h = `
            <div class="hero center">
                <div>

                    <div class="mascot">
                        👀
                    </div>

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

            ${btn(
                t("Play →", "العب"),
                "categories"
            )}

            <p class="center label">
                ${t(
                    "3–20 players · One device",
                    "٣–٢٠ لاعب · جهاز واحد"
                )}
            </p>
        `;
    }

    // CATEGORY SELECTION

    else if (stage === "categories") {

        h = back("home") + `

            <div class="label">
                ${t("STEP 1 OF 2", "الخطوة ١ من ٢")}
            </div>

            <h1>
                ${t("Pick a category", "اختر التصنيف")}
            </h1>

            <p>
                ${t(
                    "Choose one to continue.",
                    "اختر تصنيفاً للمتابعة."
                )}
            </p>

            <div class="grid">

                ${Object.keys(db).map((key, j) => `

                    <button
                        class="tile ${selected === key ? "selected" : ""}"
                        aria-pressed="${selected === key}"
                        data-action="cat:${j}">

                        <span class="mark">
                            ${selected === key ? "✓" : "✦"}
                        </span>

                        ${esc(key)}

                        <small>
                            ${db[key].length}
                            ${t("words", "كلمات")}
                        </small>

                    </button>

                `).join("")}

            </div>

            ${btn(
                t("Confirm category", "تأكيد التصنيف"),
                "confirm",
                false,
                selected === null
            )}
        `;
    }

    // PLAYER SETUP

    else if (stage === "setup") {

        h = back("categories") + `

            <div class="label">
                ${t("STEP 2 OF 2", "الخطوة ٢ من ٢")}
                · ${esc(selected)}
            </div>

            <h1>
                ${t("Who is playing?", "مين يلعب؟")}
            </h1>

            ${names.map((player, j) => `

                <div class="row">

                    <input
                        data-name="${j}"
                        maxlength="24"
                        value="${esc(player)}"
                        placeholder="${t("Player", "لاعب")} ${j + 1}"
                        aria-label="${t("Player", "لاعب")} ${j + 1}"
                    >

                    ${names.length > 3 ? `

                        <button
                            class="mini"
                            data-action="remove:${j}"
                            aria-label="${t("Remove player", "حذف لاعب")}">
                            ×
                        </button>

                    ` : ""}

                </div>

            `).join("")}

            ${btn(
                t("+ Add player", "+ إضافة لاعب"),
                "add",
                true,
                names.length >= 20
            )}

            ${btn(
                t("Start game", "ابدأ اللعبة"),
                "start"
            )}
        `;
    }

    // PRIVATE ROLE REVEAL

    else if (stage === "pass" || stage === "reveal") {

        h = `
            <div class="progress">
                <div style="width:${(i + 1) / players.length * 100}%"></div>
            </div>

            <div class="center">

                <p class="label">
                    ${t("ROUND", "الجولة")} ${round}
                    · ${i + 1}/${players.length}
                </p>

                <h1>${name(i)}</h1>

                ${stage === "pass" ? `

                    <div class="secret">🔒</div>

                    <p>
                        ${t(
                            "Make sure nobody can see the screen.",
                            "تأكد أن لا أحد يرى الشاشة."
                        )}
                    </p>

                    ${btn(
                        t("Reveal role", "اكشف دورك"),
                        "reveal"
                    )}

                ` : `

                    <div class="secret ${i === spy ? "danger" : ""}">

                        <div class="label">
                            ${esc(selected)}
                        </div>

                        ${i === spy
                            ? t(
                                "You are the Imposer!",
                                "أنت برا السالفة!"
                            )
                            : esc(secret)}

                    </div>

                    ${btn(
                        t("Hide and pass", "إخفاء وتسليم الجهاز"),
                        "next"
                    )}

                `}

            </div>
        `;
    }

    // QUESTION ROUND

    else if (stage === "questions") {

        h = `
            <div class="center">

                <div class="label">
                    ${t("QUESTION ROUND", "مرحلة الأسئلة")}
                    · ${turn + 1}
                </div>

                <h1>
                    ${name(turn % players.length)}
                </h1>

                <p>
                    ${t(
                        "Ask this player a question about the word.",
                        "اسأل هذا اللاعب عن الكلمة."
                    )}
                </p>

                <div class="secret">
                    ${name((turn + 1) % players.length)}
                </div>

                ${btn(
                    t("Next question", "السؤال التالي"),
                    "question"
                )}

                ${btn(
                    t("Start voting", "ابدأ التصويت"),
                    "voting",
                    true
                )}

            </div>
        `;
    }

    // PASS DEVICE FOR VOTING

    else if (stage === "passvote") {

        h = `
            <div class="center">

                <h1>${name(i)}</h1>

                <div class="secret">🔒</div>

                <p>
                    ${t(
                        "Pass the device to this player.",
                        "سلم الجهاز لهذا اللاعب."
                    )}
                </p>

                ${btn(
                    t("Vote now", "صوت الآن"),
                    "vote"
                )}

            </div>
        `;
    }

    // PRIVATE VOTE

    else if (stage === "vote") {

        h = `
            <div class="label">
                ${t("PRIVATE VOTE", "تصويت سري")}
                ${i + 1}/${players.length}
            </div>

            <h1>${name(i)}</h1>

            <p>
                ${t(
                    "Who is the Imposer?",
                    "مين برا السالفة؟"
                )}
            </p>
        `;

        h += players.map((player, j) =>
            j === i
                ? ""
                : btn(esc(player), "pick:" + j, true)
        ).join("");
    }

    // TIED VOTE

    else if (stage === "tie") {

        h = `
            <h1>
                ${t("It is a tie!", "تعادل!")}
            </h1>

            <p>
                ${t(
                    "Discuss and vote again.",
                    "ناقشوا وصوتوا مرة أخرى."
                )}
            </p>

            ${btn(
                t("Vote again", "إعادة التصويت"),
                "voting"
            )}
        `;
    }

    // VOTE RESULT

    else if (stage === "accused") {

        h = `
            <div class="center">

                <h1>${name(accused)}</h1>

                <div class="secret">

                    ${accused === spy
                        ? t(
                            "You caught the Imposer!",
                            "كشفتوا برا السالفة!"
                        )
                        : t(
                            "Wrong player!",
                            "اللاعب الخطأ!"
                        )}

                </div>

                ${btn(
                    t("Continue", "متابعة"),
                    "accusednext"
                )}

            </div>
        `;
    }

    // FINAL GUESS

    else if (stage === "guess") {

        h = `
            <h1>${name(spy)}</h1>

            <p>
                ${t(
                    "Final chance: guess the secret word.",
                    "فرصتك الأخيرة: خمن الكلمة."
                )}
            </p>
        `;

        h += choices.map((word, j) =>
            btn(esc(word), "guess:" + j, true)
        ).join("");
    }

    // LEADERBOARD

    else if (stage === "result") {

        h = `
            <div class="center">

                <h1>
                    ${won
                        ? t(
                            "Imposer wins!",
                            "برا السالفة فاز!"
                        )
                        : t(
                            "Group wins!",
                            "المجموعة فازت!"
                        )}
                </h1>

                <p>
                    ${t("Imposer", "برا السالفة")}:
                    ${name(spy)}
                </p>

                <div class="secret">
                    ${esc(secret)}
                </div>

            </div>

            <h2>
                ${t("Leaderboard", "الترتيب")}
            </h2>
        `;

        h += players
            .map((player, j) => ({
                player,
                score: scores[j]
            }))
            .sort((a, b) => b.score - a.score)
            .map(item => `

                <div class="score">
                    <span>${esc(item.player)}</span>
                    <b>${item.score}</b>
                </div>

            `).join("");

        h += btn(
            t("Next round", "جولة جديدة"),
            "round"
        );

        h += btn(
            t("Main menu", "القائمة الرئيسية"),
            "reset",
            true
        );
    }

    // ERROR SCREEN

    else if (stage === "error") {

        h = `
            <h1>
                ${t(
                    "Unable to load game",
                    "تعذر تحميل اللعبة"
                )}
            </h1>

            <p>${esc(error)}</p>

            ${btn(
                t("Try again", "حاول مرة أخرى"),
                "reload"
            )}
        `;
    }

    else {
        h = "<p>Loading...</p>";
    }

    panel.innerHTML = h;

    // Restart the screen animation.

    panel.style.animation = "none";
    void panel.offsetWidth;
    panel.style.animation = "";
}

// SAVE PLAYER NAMES

panel.addEventListener("input", event => {

    if (event.target.dataset.name !== undefined) {
        names[Number(event.target.dataset.name)] =
            event.target.value;
    }

});

// HANDLE BUTTONS

panel.addEventListener("click", event => {

    const action = event.target
        .closest("button")?.dataset.action;

    if (!action) return;

    if (action === "reload") {
        load();
        return;
    }

    if (
        action === "home" ||
        action === "categories"
    ) {
        stage = action;
    }

    else if (action.startsWith("cat:")) {

        selected = Object.keys(db)[
            Number(action.split(":")[1])
        ];
    }

    else if (
        action === "confirm" &&
        selected !== null
    ) {
        stage = "setup";
    }

    else if (
        action === "add" &&
        names.length < 20
    ) {
        names.push("");
    }

    else if (
        action.startsWith("remove:") &&
        names.length > 3
    ) {
        names.splice(
            Number(action.split(":")[1]),
            1
        );
    }

    else if (action === "start") {
        scores = [];
        round = 1;
        start();
        return;
    }

    else if (action === "reveal") {
        stage = "reveal";
    }

    else if (action === "next") {
        i++;

        stage = i < players.length
            ? "pass"
            : "questions";
    }

    else if (action === "question") {
        turn++;
    }

    else if (action === "voting") {
        i = 0;
        votes = [];
        stage = "passvote";
    }

    else if (action === "vote") {
        stage = "vote";
    }

    else if (action.startsWith("pick:")) {

        votes.push(
            Number(action.split(":")[1])
        );

        i++;

        if (i < players.length) {

            stage = "passvote";

        } else {

            const counts = players.map((_, j) =>
                votes.filter(vote => vote === j).length
            );

            const highest = Math.max(...counts);

            const top = counts
                .map((count, j) =>
                    count === highest ? j : -1
                )
                .filter(j => j >= 0);

            if (top.length !== 1) {
                stage = "tie";
            } else {
                accused = top[0];
                stage = "accused";
            }
        }
    }

    else if (action === "accusednext") {

        if (accused !== spy) {
            finish(true);
            return;
        }

        choices = shuffle([
            secret,
            ...shuffle(
                db[selected].filter(
                    word => word !== secret
                )
            ).slice(0, 4)
        ]);

        stage = "guess";
    }

    else if (action.startsWith("guess:")) {

        const guess = Number(
            action.split(":")[1]
        );

        finish(choices[guess] === secret);
        return;
    }

    else if (action === "round") {
        round++;
        start();
        return;
    }

    else if (action === "reset") {
        scores = [];
        round = 1;
        used.clear();
        selected = null;
        stage = "home";
    }

    render();
});

// LANGUAGE BUTTON

document.getElementById("lang").onclick = () => {
    ar = !ar;
    render();
};

// FULL-SCREEN BUTTON

document.getElementById("full").onclick = async () => {

    try {

        if (document.fullscreenElement) {

            await document.exitFullscreen();

        } else if (
            document.documentElement.requestFullscreen
        ) {

            await document.documentElement.requestFullscreen();

        } else {

            throw Error();

        }

    } catch {

        alert(t(
            "On iOS, add Imposer to your Home Screen for a standalone display.",
            "أضف اللعبة إلى الشاشة الرئيسية."
        ));

    }
};

// INITIALIZE GAME

load();
