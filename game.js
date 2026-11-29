
const screen = document.getElementById("screen");
const app = document.getElementById("app");

let database = {};
let arabic = false;
let stage = "loading";

let names = ["", "", ""];
let players = [];
let scores = [];
let selectedCategory = "random";
let activeCategory = "";
let secret = "";
let imposer = 0;
let current = 0;
let revealed = false;
let questionTurn = 0;
let votes = [];
let accused = -1;
let choices = [];
let round = 1;
let imposerWins = false;
let usedWords = {};

function t(ar, en) {
    return arabic ? ar : en;
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]);
}

function shuffle(array) {
    const result = [...array];

    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [result[i], result[j]] =
        [result[j], result[i]];
    }

    return result;
}

function button(text, action, secondary = false) {
    return `
        <button
            data-action="${action}"
            class="${secondary ? "secondary" : ""}">
            ${text}
        </button>
    `;
}

// Load the administrator's database.

async function loadCategories() {
    try {
        const response = await fetch(
            "./categories.json",
            { cache: "no-store" }
        );

        if (!response.ok) {
            throw new Error("Database not found.");
        }

        const data = await response.json();

        if (!data || typeof data !== "object" || Array.isArray(data)) {
            throw new Error("Invalid database format.");
        }

        database = Object.fromEntries(
            Object.entries(data)
                .filter(([name, words]) =>
                    name.trim() &&
                    name !== "random" &&
                    Array.isArray(words)
                )
                .map(([name, words]) => [
                    name,
                    [...new Set(
                        words
                            .filter(word => typeof word === "string")
                            .map(word => word.trim())
                            .filter(Boolean)
                    )]
                ])
                .filter(([name, words]) => words.length >= 5)
        );

        if (Object.keys(database).length === 0) {
            throw new Error(
                "Add at least one category with five unique words."
            );
        }

        stage = "setup";
        render();

    } catch (error) {
        stage = "error";

        screen.innerHTML = `
            <h1>Unable to load Imposer</h1>
            <p>${escapeHTML(error.message)}</p>
            <p>Check your categories.json file.</p>
            ${button("Try again", "reload")}
        `;
    }
}

// Start a new round.

function startRound() {
    players = names.map((name, index) =>
        name.trim() || t("لاعب ", "Player ") + (index + 1)
    );

    if (scores.length !== players.length) {
        scores = players.map(() => 0);
    }

    activeCategory = selectedCategory === "random"
        ? shuffle(Object.keys(database))[0]
        : selectedCategory;

    const allWords = database[activeCategory];

    if (!Object.hasOwn(usedWords, activeCategory)) {
        Object.defineProperty(usedWords, activeCategory, {
            value: [],
            writable: true,
            enumerable: true
        });
    }

    let availableWords = allWords.filter(
        word => !usedWords[activeCategory].includes(word)
    );

    if (availableWords.length === 0) {
        usedWords[activeCategory] = [];
        availableWords = allWords;
    }

    secret = shuffle(availableWords)[0];
    usedWords[activeCategory].push(secret);

    imposer = Math.floor(Math.random() * players.length);

    current = 0;
    revealed = false;
    questionTurn = 0;
    votes = [];
    accused = -1;
    stage = "reveal";

    render();
}

// Start private voting.

function startVoting() {
    current = 0;
    votes = [];
    stage = "passvote";
    render();
}

// Calculate the result and award points.

function finish(won) {
    imposerWins = won;

    if (won) {
        scores[imposer] += 2;
    } else {
        players.forEach((player, index) => {
            if (
                index !== imposer &&
                votes[index] === imposer
            ) {
                scores[index]++;
            }
        });
    }

    stage = "result";
    render();
}

// Full-screen controls.

async function fullscreen() {
    try {
        if (document.fullscreenElement) {
            await document.exitFullscreen();
        } else if (document.documentElement.requestFullscreen) {
            await document.documentElement.requestFullscreen();
        } else {
            alert(t(
                "أضف اللعبة إلى الشاشة الرئيسية.",
                "Add Imposer to your Home Screen for a standalone display."
            ));
        }
    } catch {
        alert(t(
            "ملء الشاشة غير متاح.",
            "Full-screen mode is unavailable."
        ));
    }
}

// Display the current game screen.

function render() {
    app.dir = arabic ? "rtl" : "ltr";

    document.documentElement.lang =
        arabic ? "ar" : "en";

    document.getElementById("language").textContent =
        arabic ? "EN" : "عربي";

    let html = "";

    // SETUP

    if (stage === "setup") {
        html += `
            <div class="label">
                ${t("لعبة جماعية", "Social deduction")}
            </div>

            <h1>
                ${t("مين برا السالفة؟", "Trust no one.")}
            </h1>

            <p>
                ${t(
                    "اكتشف اللاعب الذي لا يعرف الكلمة السرية.",
                    "Find the player who does not know the secret word."
                )}
            </p>

            <h2>
                ${t("اللاعبون", "Players")}
                (${names.length}/20)
            </h2>
        `;

        names.forEach((name, index) => {
            html += `
                <input
                    data-name="${index}"
                    maxlength="24"
                    value="${escapeHTML(name)}"
                    placeholder="${t("لاعب", "Player")} ${index + 1}"
                    aria-label="${t("لاعب", "Player")} ${index + 1}"
                >
            `;
        });

        html += `<div class="row">`;

        if (names.length < 20) {
            html += button(
                t("+ إضافة لاعب", "+ Add player"),
                "add",
                true
            );
        }

        if (names.length > 3) {
            html += button(
                t("حذف لاعب", "Remove player"),
                "remove",
                true
            );
        }

        html += `
            </div>

            <h2>${t("التصنيف", "Category")}</h2>

            <select id="category" aria-label="Category">
                <option value="random"
                    ${selectedCategory === "random" ? "selected" : ""}>
                    ${t("عشوائي", "Random")}
                </option>
        `;

        Object.keys(database).forEach(category => {
            html += `
                <option
                    value="${escapeHTML(category)}"
                    ${selectedCategory === category ? "selected" : ""}>
                    ${escapeHTML(category)}
                </option>
            `;
        });

        html += `</select>`;

        html += button(
            t("ابدأ اللعبة", "Start game"),
            "start"
        );
    }

    // PRIVATE ROLE REVEAL

    else if (stage === "reveal") {
        html += `
            <div class="center">

                <div class="label">
                    ${t("الجولة", "Round")} ${round}
                    · ${current + 1}/${players.length}
                </div>

                <h1>${escapeHTML(players[current])}</h1>
        `;

        if (!revealed) {
            html += `
                <p>${t(
                    "تأكد أن لا أحد يرى الشاشة.",
                    "Make sure nobody can see the screen."
                )}</p>

                <div class="secret">
                    <div class="word">🔒</div>
                </div>

                ${button(
                    t("اكشف دورك", "Reveal role"),
                    "reveal"
                )}
            `;
        } else {
            const isImposer = current === imposer;

            html += `
                <div class="secret">

                    <div class="label">
                        ${escapeHTML(activeCategory)}
                    </div>

                    <div class="word ${isImposer ? "danger" : ""}">
                        ${isImposer
                            ? t("أنت برا السالفة", "YOU ARE THE IMPOSER")
                            : escapeHTML(secret)}
                    </div>

                    <p>${isImposer
                        ? t(
                            "حاول اكتشاف الكلمة بدون ما تنكشف.",
                            "Discover the word without getting caught."
                        )
                        : t(
                            "لا تكشف الكلمة لأحد.",
                            "Keep the word secret."
                        )}
                    </p>

                </div>

                ${button(
                    t("إخفاء وتسليم الجهاز", "Hide and pass"),
                    "next"
                )}
            `;
        }

        html += `</div>`;
    }

    // QUESTION ROUND

    else if (stage === "questions") {
        html += `
            <div class="center">

                <div class="label">
                    ${t("مرحلة الأسئلة", "Question round")}
                </div>

                <h1>
                    ${escapeHTML(players[questionTurn])}
                </h1>

                <p>${t("اسأل هذا اللاعب", "Ask this player")}</p>

                <div class="secret">
                    <div class="word">
                        ${escapeHTML(
                            players[(questionTurn + 1) % players.length]
                        )}
                    </div>
                </div>

                <p>${t(
                    "اسأل سؤالاً عن الكلمة دون ذكرها.",
                    "Ask a question about the word without saying it."
                )}</p>

                ${button(
                    t("السؤال التالي", "Next question"),
                    "question"
                )}

                ${button(
                    t("ابدأ التصويت", "Start voting"),
                    "voting",
                    true
                )}

            </div>
        `;
    }

    // PASS DEVICE BEFORE VOTING

    else if (stage === "passvote") {
        html += `
            <div class="center">

                <div class="label">
                    ${t("تصويت سري", "Private voting")}
                </div>

                <h1>${escapeHTML(players[current])}</h1>

                <div class="secret">
                    <div class="word">🔒</div>
                </div>

                <p>${t(
                    "سلم الجهاز لهذا اللاعب.",
                    "Pass the device to this player."
                )}</p>

                ${button(
                    t("صوت الآن", "Vote now"),
                    "readyvote"
                )}

            </div>
        `;
    }

    // VOTING

    else if (stage === "vote") {
        html += `
            <div class="label">
                ${t("التصويت", "Voting")}
                ${current + 1}/${players.length}
            </div>

            <h1>${escapeHTML(players[current])}</h1>

            <p>${t(
                "مين برا السالفة؟",
                "Who is the Imposer?"
            )}</p>
        `;

        players.forEach((player, index) => {
            if (index !== current) {
                html += button(
                    escapeHTML(player),
                    "vote-" + index,
                    true
                );
            }
        });
    }

    // TIED VOTE

    else if (stage === "tie") {
        html += `
            <h1>${t("تعادل!", "It's a tie!")}</h1>

            <p>${t(
                "ناقشوا اختياراتكم وصوتوا مرة أخرى.",
                "Discuss your choices and vote again."
            )}</p>

            ${button(
                t("إعادة التصويت", "Vote again"),
                "voting"
            )}
        `;
    }

    // VOTING RESULT

    else if (stage === "accused") {
        html += `
            <div class="center">

                <div class="label">
                    ${t("نتيجة التصويت", "Vote result")}
                </div>

                <h1>${escapeHTML(players[accused])}</h1>

                <p>${accused === imposer
                    ? t(
                        "كشفتوا اللاعب الصحيح!",
                        "You caught the Imposer!"
                    )
                    : t(
                        "اتهمتوا اللاعب الخطأ!",
                        "You accused the wrong player!"
                    )}
                </p>

                ${button(
                    t("متابعة", "Continue"),
                    "accusednext"
                )}

            </div>
        `;
    }

    // IMPOSER'S FINAL GUESS

    else if (stage === "guess") {
        html += `
            <div class="label">
                ${t("الفرصة الأخيرة", "Final chance")}
            </div>

            <h1>${escapeHTML(players[imposer])}</h1>

            <p>${t(
                "ما هي الكلمة السرية؟",
                "What was the secret word?"
            )}</p>
        `;

        choices.forEach((word, index) => {
            html += button(
                escapeHTML(word),
                "guess-" + index,
                true
            );
        });
    }

    // FINAL RESULTS AND LEADERBOARD

    else if (stage === "result") {
        html += `
            <div class="center">

                <div class="label">
                    ${t("انتهت الجولة", "Round complete")}
                </div>

                <h1>${imposerWins
                    ? t("برا السالفة فاز!", "IMPOSER WINS.")
                    : t("المجموعة فازت!", "GROUP WINS.")}
                </h1>

                <p>
                    ${t("برا السالفة", "Imposer")}:
                    ${escapeHTML(players[imposer])}
                </p>

                <div class="secret">

                    <div class="label">
                        ${t("الكلمة السرية", "Secret word")}
                    </div>

                    <div class="word">
                        ${escapeHTML(secret)}
                    </div>

                </div>

            </div>

            <h2>${t("الترتيب", "Leaderboard")}</h2>
        `;

        players
            .map((player, index) => ({
                player,
                score: scores[index]
            }))
            .sort((a, b) => b.score - a.score)
            .forEach((item, index) => {
                html += `
                    <div class="score">
                        <span>
                            ${index + 1}.
                            ${escapeHTML(item.player)}
                        </span>

                        <strong>${item.score}</strong>
                    </div>
                `;
            });

        html += button(
            t("جولة جديدة", "Next round"),
            "round"
        );

        html += button(
            t("لعبة جديدة", "New game"),
            "reset",
            true
        );
    }

    screen.innerHTML = html;
}

// Save player names as they are entered.

screen.addEventListener("input", event => {
    if (event.target.dataset.name !== undefined) {
        names[Number(event.target.dataset.name)] =
            event.target.value;
    }
});

// Save the selected category.

screen.addEventListener("change", event => {
    if (event.target.id === "category") {
        selectedCategory = event.target.value;
    }
});

// Language and full-screen buttons.

document.getElementById("language")
    .addEventListener("click", () => {
        arabic = !arabic;

        if (stage !== "loading" && stage !== "error") {
            render();
        }
    });

document.getElementById("fullscreen")
    .addEventListener("click", fullscreen);

// Process game buttons.

screen.addEventListener("click", event => {
    const action = event.target
        .closest("button")?.dataset.action;

    if (!action) return;

    if (action === "reload") {
        loadCategories();
        return;
    }

    if (action === "add") {
        if (names.length < 20) names.push("");
    }

    else if (action === "remove") {
        if (names.length > 3) names.pop();
    }

    else if (action === "start") {
        startRound();
        return;
    }

    else if (action === "reveal") {
        revealed = true;
    }

    else if (action === "next") {
        current++;
        revealed = false;

        if (current >= players.length) {
            stage = "questions";
        }
    }

    else if (action === "question") {
        questionTurn =
            (questionTurn + 1) % players.length;
    }

    else if (action === "voting") {
        startVoting();
        return;
    }

    else if (action === "readyvote") {
        stage = "vote";
    }

    else if (action.startsWith("vote-")) {
        votes.push(Number(action.split("-")[1]));

        current++;

        if (current < players.length) {
            stage = "passvote";
        } else {
            const counts = players.map((_, index) =>
                votes.filter(vote => vote === index).length
            );

            const highest = Math.max(...counts);

            const leaders = counts
                .map((count, index) =>
                    count === highest ? index : -1
                )
                .filter(index => index !== -1);

            if (leaders.length > 1) {
                stage = "tie";
            } else {
                accused = leaders[0];
                stage = "accused";
            }
        }
    }

    else if (action === "accusednext") {
        if (accused !== imposer) {
            finish(true);
            return;
        }

        choices = shuffle([
            secret,
            ...shuffle(
                database[activeCategory]
                    .filter(word => word !== secret)
            ).slice(0, 4)
        ]);

        stage = "guess";
    }

    else if (action.startsWith("guess-")) {
        const guess = Number(action.split("-")[1]);

        finish(choices[guess] === secret);
        return;
    }

    else if (action === "round") {
        round++;
        startRound();
        return;
    }

    else if (action === "reset") {
        round = 1;
        scores = [];
        usedWords = {};
        stage = "setup";
    }

    render();
});

// Load the database when the website opens.

loadCategories();
