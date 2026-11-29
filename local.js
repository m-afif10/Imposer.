
export function createLocalGame(ctx) {

    const {
        game,
        t,
        esc,
        shuffle,
        button,
        back,
        grid,
        flash
    } = ctx;

    let names = ["", "", ""];
    let local = {};

    function reset() {
        local = {};
        names = ["", "", ""];
    }

    function startLocal() {
        if (!game.categories[game.selected]) {
            throw Error(t(
                "Select a category first.",
                "اختر التصنيف أولاً."
            ));
        }

        const players = names.map(
            (name, i) => name.trim() ||
                t("Player ", "لاعب ") + (i + 1)
        );

        local = {
            players,

            secret: shuffle(
                game.categories[game.selected]
            )[0],

            spy: Math.floor(
                Math.random() * players.length
            ),

            index: 0,
            turn: 0,
            votes: [],
            phase: "pass"
        };

        game.page = "localGame";
    }

    // CATEGORY SELECTION

    function categoryScreen() {
        return `
            <h1>
                ${t("Pick a category", "اختر التصنيف")}
            </h1>

            ${grid(
                Object.keys(game.categories),
                game.selected,
                "select"
            )}

            ${button(
                t("Confirm category", "تأكيد التصنيف"),
                "setup",
                "",
                !game.selected
            )}

            ${back("home")}
        `;
    }

    // PLAYER SETUP

    function setupScreen() {
        return `
            <h1>
                ${t("Who is playing?", "مين يلعب؟")}
            </h1>

            ${names.map((name, i) => `
                <div class="row">

                    <input data-name="${i}"
                           maxlength="24"
                           value="${esc(name)}"
                           placeholder="${t("Player", "لاعب")} ${i + 1}">

                    ${names.length > 3
                        ? `<button class="mini"
                                   data-action="remove:${i}">×</button>`
                        : ""}

                </div>
            `).join("")}

            ${button(
                t("+ Add player", "+ إضافة لاعب"),
                "add",
                "secondary",
                names.length >= 20
            )}

            ${button(
                t("Start game", "ابدأ اللعبة"),
                "localStart"
            )}

            ${back("localCategories")}
        `;
    }

    // GAME SCREENS

    function localScreen() {
        const l = local;
        const name = i => esc(l.players[i]);

        if (l.phase === "pass") {
            return `
                <div class="center">

                    <h1>${name(l.index)}</h1>

                    <div class="secret">🔒</div>

                    ${button(
                        t("Reveal role", "اكشف دورك"),
                        "localReveal"
                    )}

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
                            ? t(
                                "You are the Imposer!",
                                "أنت برا السالفة!"
                            )
                            : esc(l.secret)}

                    </div>

                    ${button(
                        t("Hide and pass", "إخفاء وتسليم"),
                        "localNext"
                    )}

                </div>
            `;
        }

        if (l.phase === "questions") {
            return `
                <h1>
                    ${name(l.turn % l.players.length)}
                </h1>

                <p>
                    ${t("Ask this player", "اسأل هذا اللاعب")}
                </p>

                <div class="secret">
                    ${name((l.turn + 1) % l.players.length)}
                </div>

                ${button(
                    t("Next question", "السؤال التالي"),
                    "localQuestion"
                )}

                ${button(
                    t("Start voting", "ابدأ التصويت"),
                    "localVoting",
                    "secondary"
                )}
            `;
        }

        if (l.phase === "passvote") {
            return `
                <h1>${name(l.index)}</h1>

                <div class="secret">🔒</div>

                ${button(
                    t("Vote now", "صوت الآن"),
                    "localReady"
                )}
            `;
        }

        if (l.phase === "vote") {
            return `
                <h1>${name(l.index)}</h1>

                <p>
                    ${t(
                        "Who is the Imposer?",
                        "مين برا السالفة؟"
                    )}
                </p>

                ${l.players.map((p, i) =>
                    i === l.index ? "" :
                        button(
                            esc(p),
                            `localVote:${i}`,
                            "secondary"
                        )
                ).join("")}
            `;
        }

        if (l.phase === "guess") {
            return `
                <h1>${name(l.spy)}</h1>

                <p>
                    ${t(
                        "Guess the secret word",
                        "خمن الكلمة"
                    )}
                </p>

                ${l.choices.map((w, i) =>
                    button(
                        esc(w),
                        `localGuess:${i}`,
                        "secondary"
                    )
                ).join("")}
            `;
        }

        return `
            <div class="center">

                <h1>
                    ${l.won
                        ? t("Imposer wins!", "برا السالفة فاز!")
                        : t("Group wins!", "المجموعة فازت!")}
                </h1>

                <p>
                    ${t("Imposer", "برا السالفة")}:
                    ${name(l.spy)}
                </p>

                <div class="secret innocent">
                    ${esc(l.secret)}
                </div>

                ${button(
                    t("Next round", "جولة جديدة"),
                    "localStart"
                )}

                ${button(
                    t("Main menu", "القائمة الرئيسية"),
                    "exit",
                    "secondary"
                )}

            </div>
        `;
    }

    // VOTING LOGIC

    function resolveLocalVotes() {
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
        }

        else if (top[0] !== local.spy) {
            local.won = true;
            local.phase = "result";
        }

        else {
            local.choices = shuffle([
                local.secret,

                ...shuffle(
                    game.categories[game.selected]
                        .filter(w => w !== local.secret)
                ).slice(0, 4)
            ]);

            local.phase = "guess";
        }
    }

    // INPUT EVENTS

    function input(element) {
        if (element.dataset.name !== undefined) {
            names[Number(element.dataset.name)] =
                element.value;
        }
    }

    // BUTTON ACTIONS

    async function action(command, index) {

        if (command === "select") {
            game.selected =
                Object.keys(game.categories)[index];
        }

        else if (command === "setup") {
            if (game.selected) {
                game.page = "setup";
            }
        }

        else if (command === "add") {
            if (names.length < 20) {
                names.push("");
            }
        }

        else if (command === "remove") {
            if (names.length > 3) {
                names.splice(index, 1);
            }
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

            local.phase =
                local.index < local.players.length
                    ? "pass"
                    : "questions";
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
            if (
                index === local.index ||
                index < 0 ||
                index >= local.players.length
            ) {
                return;
            }

            local.votes.push(index);
            local.index++;

            if (local.index < local.players.length) {
                local.phase = "passvote";
            } else {
                resolveLocalVotes();
            }
        }

        else if (command === "localGuess") {
            local.won =
                local.choices[index] === local.secret;

            local.phase = "result";
        }
    }

    function render() {
        if (game.page === "localCategories") {
            return categoryScreen();
        }

        if (game.page === "setup") {
            return setupScreen();
        }

        if (game.page === "localGame") {
            return localScreen();
        }

        return "";
    }

    return {
        render,
        action,
        input,
        reset
    };
}
