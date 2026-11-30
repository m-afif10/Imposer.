
import {
    recordDiscovery,
    discoveryNotice
} from "../js/word-index.js?v=4.6";

export function createLocalGame(ctx) {
    const {
        game, t, esc, shuffle, button, back, grid,
        flash, playSound, roleCard, wordInformation,
        turnPanel, questionSchedule, questionPanel,
        confirmEarly, voteOption
    } = ctx;

    let names = ["", "", ""];
    let local = {};

    function reset() {
        names = ["", "", ""];
        local = {};
    }

    function startLocal() {
        const words = game.categories[game.selected];

        if (!words || words.length < 5) {
            throw Error(t(
                "Select a valid category.",
                "اختر تصنيفاً صالحاً."
            ));
        }

        const players = names.map((name, i) =>
            name.trim() || t("Player ", "لاعب ") + (i + 1)
        );

        local = {
            players,
            category: game.selected,
            secret: shuffle(words)[0],
            spy: Math.floor(Math.random() * players.length),
            index: 0,
            turn: 0,
            questions: questionSchedule(
                players.map((_, i) => i)
            ),
            votes: [],
            pendingVote: null,
            phase: "pass",
            tie: false
        };

        game.page = "localGame";
    }


function finish(won) {
    local.won = won;
    local.phase = "result";

    recordDiscovery(
        local.category,
        local.secret,
        local
    );

    playSound("victory");
}

    function categoryScreen() {
        return `
            <h1>${t("Pick a category", "اختر التصنيف")}</h1>

            ${grid(
                Object.keys(game.categories),
                game.selected,
                "select"
            )}

            ${button(
                t("Confirm category", "تأكيد التصنيف"),
                "setup", "", !game.selected
            )}

            ${back("home")}
        `;
    }

    function setupScreen() {
        return `
            <h1>${t("Who is playing?", "مين يلعب؟")}</h1>

            ${names.map((name, i) => `
                <div class="row">
                    <input data-name="${i}"
                           maxlength="24"
                           value="${esc(name)}"
                           placeholder="${t("Player", "لاعب")} ${i + 1}">

                    ${names.length > 3 ? `
                        <button class="mini"
                                data-action="remove:${i}">×</button>
                    ` : ""}
                </div>
            `).join("")}

            ${button(
                t("+ Add player", "+ إضافة لاعب"),
                "add", "secondary", names.length >= 20
            )}

            ${button(
                t("Start game", "ابدأ اللعبة"),
                "localStart"
            )}

            ${back("localCategories")}
        `;
    }

    function startVoting(tie = false) {
        local.index = 0;
        local.votes = [];
        local.pendingVote = null;
        local.tie = tie;
        local.phase = "passvote";
    }

    function questionScreen() {
        const l = local;
        const pair = l.questions[l.turn];
        const last = l.turn === l.questions.length - 1;

        return `
            ${questionPanel(
                l.players[pair.asker],
                l.players[pair.answerer],
                l.turn,
                l.questions.length
            )}

            <p class="center">
                ${t(
                    "Ask a question without revealing the secret word.",
                    "اسأل سؤالاً دون كشف الكلمة السرية."
                )}
            </p>

            ${!last ? button(
                t("Next question", "السؤال التالي"),
                "localQuestion"
            ) : ""}

            ${button(
                last
                    ? t("Start voting", "ابدأ التصويت")
                    : t("Start voting early", "ابدأ التصويت مبكراً"),
                "localVoting",
                last ? "" : "secondary"
            )}
        `;
    }

    function localScreen() {
        const l = local;

        switch (l.phase) {
            case "pass":
                return `
                    ${turnPanel(
                        t("PASS THE DEVICE TO", "سلم الجهاز إلى"),
                        l.players[l.index]
                    )}

                    <div class="secret">🔒</div>

                    ${button(
                        t("Reveal role", "اكشف دورك"),
                        "localReveal"
                    )}
                `;

            case "reveal":
                return `
                    ${turnPanel(
                        t("YOUR ROLE", "دورك"),
                        l.players[l.index]
                    )}

                    ${roleCard(
                        l.index === l.spy,
                        l.secret,
                        l.category
                    )}

                    ${button(
                        t("Hide and pass", "إخفاء وتسليم"),
                        "localNext"
                    )}
                `;

            case "questions":
                return questionScreen();

            case "passvote":
                return `
                    ${l.tie ? `
                        <div class="mode-notice">
                            ${t(
                                "Voting tie. Vote again.",
                                "تعادل في التصويت. صوتوا مجدداً."
                            )}
                        </div>
                    ` : ""}

                    ${turnPanel(
                        t("PASS THE DEVICE TO", "سلم الجهاز إلى"),
                        l.players[l.index]
                    )}

                    <div class="secret">🔒</div>

                    ${button(
                        t("Vote now", "صوت الآن"),
                        "localReady"
                    )}
                `;

            case "vote":
                return `
                    ${turnPanel(
                        t("CURRENT VOTER", "دور التصويت"),
                        l.players[l.index]
                    )}

                    <h2>${t(
                        "Who is the Imposer?",
                        "مين برا السالفة؟"
                    )}</h2>

                    ${l.players.map((name, i) =>
                        i === l.index ? "" : voteOption(
                            name,
                            `localPick:${i}`,
                            l.pendingVote === i
                        )
                    ).join("")}

                    ${button(
                        t("Confirm vote", "تأكيد التصويت"),
                        "localConfirm",
                        "",
                        l.pendingVote === null
                    )}
                `;

            case "guess":
                return `
                    ${turnPanel(
                        t("FINAL GUESS", "التخمين الأخير"),
                        l.players[l.spy],
                        true
                    )}

                    <p>${t(
                        "Guess the secret word.",
                        "خمن الكلمة السرية."
                    )}</p>

                    ${l.choices.map((word, i) =>
                        voteOption(word, `localGuess:${i}`)
                    ).join("")}
                `;

            case "result":
                return `
                    <div class="center">

                        <h1>${l.won
                            ? t(
                                "Imposer wins!",
                                "برا السالفة فاز!"
                            )
                            : t(
                                "Group wins!",
                                "المجموعة فازت!"
                            )
                        }</h1>

                        ${turnPanel(
                            t("THE IMPOSER", "برا السالفة"),
                            l.players[l.spy],
                            true
                        )}

                        <div class="secret innocent">
                            ${esc(l.secret)}
                        </div>

                        
                        ${wordInformation(l.category, l.secret)}

                        ${discoveryNotice(
                            l.category,
                            l.secret,
                            l
                        )}


                        ${button(
                            t("Next round", "جولة جديدة"),
                            "localStart"
                        )}

                        ${button(
                            t("Main menu", "القائمة الرئيسية"),
                            "exit", "secondary"
                        )}

                    </div>
                `;

            default:
                return "";
        }
    }

    function resolveLocalVotes() {
        const counts = local.players.map((_, i) =>
            local.votes.filter(v => v === i).length
        );

        const maximum = Math.max(...counts);

        const winners = counts.map((n, i) =>
            n === maximum ? i : -1
        ).filter(i => i >= 0);

        if (winners.length !== 1) {
            startVoting(true);
            return;
        }

        if (winners[0] !== local.spy) {
            finish(true);
            return;
        }

        local.choices = shuffle([
            local.secret,

            ...shuffle(
                game.categories[local.category]
                    .filter(word => word !== local.secret)
            ).slice(0, 4)
        ]);

        local.phase = "guess";
    }

    function input(element) {
        if (element.dataset.name !== undefined) {
            names[Number(element.dataset.name)] =
                element.value;
        }
    }

    async function action(command, index) {
        switch (command) {
            case "select":
                game.selected =
                    Object.keys(game.categories)[index];
                break;

            case "setup":
                if (game.selected) game.page = "setup";
                break;

            case "add":
                if (names.length < 20) names.push("");
                break;

            case "remove":
                if (
                    names.length > 3 &&
                    Number.isInteger(index) &&
                    index >= 0 &&
                    index < names.length
                ) {
                    names.splice(index, 1);
                }
                break;

            case "localStart":
                startLocal();
                break;

            case "localReveal":
                if (local.phase === "pass") {
                    local.phase = "reveal";
                    flash(local.index === local.spy);
                }
                break;

            case "localNext":
                if (local.phase === "reveal") {
                    local.index++;

                    local.phase =
                        local.index < local.players.length
                            ? "pass"
                            : "questions";
                }
                break;

            case "localQuestion":
                if (
                    local.phase === "questions" &&
                    local.turn < local.questions.length - 1
                ) {
                    local.turn++;
                }
                break;

            case "localVoting":
                if (
                    local.phase === "questions" &&
                    confirmEarly(
                        local.turn, local.questions.length
                    )
                ) {
                    startVoting();
                }
                break;

            case "localReady":
                if (local.phase === "passvote") {
                    local.pendingVote = null;
                    local.phase = "vote";
                }
                break;

            case "localPick":
                if (
                    local.phase === "vote" &&
                    Number.isInteger(index) &&
                    index >= 0 &&
                    index < local.players.length &&
                    index !== local.index
                ) {
                    local.pendingVote = index;
                }
                break;

            case "localConfirm":
                if (
                    local.phase !== "vote" ||
                    local.pendingVote === null
                ) break;

                local.votes.push(local.pendingVote);

                local.pendingVote = null;
                local.index++;

                if (local.index < local.players.length) {
                    local.phase = "passvote";
                } else {
                    resolveLocalVotes();
                }
                break;

            case "localGuess":
                if (
                    local.phase === "guess" &&
                    local.choices[index] !== undefined
                ) {
                    finish(local.choices[index] === local.secret);
                }
                break;
        }
    }

    function render() {
        switch (game.page) {
            case "localCategories":
                return categoryScreen();
            case "setup":
                return setupScreen();
            case "localGame":
                return localScreen();
            default:
                return "";
        }
    }

    return {
        render, action, input, reset
    };
}
