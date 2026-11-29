
export function createOnlineGame(ctx) {
    const {
        game, t, esc, shuffle, button, back, grid,
        flash, playSound, render,
        requestRender: refresh,
        loadCategories, roleCard, wordInformation,
        turnPanel, questionSchedule, questionPanel,
        confirmEarly, voteOption
    } = ctx;

    const $ = id => document.getElementById(id);

    const settingsDialog = $("settingsDialog");
    const settingsGear = $("partySettings");

    let F, uid;

    let room = "";
    let state = {};
    let members = {};
    let categoryVotes = {};
    let votes = {};
    let role = null;
    let question = null;
    let listeners = [];

    let hostSecret = null;
    let revealed = false;
    let pendingCategory = null;
    let pendingVote = null;
    let guessSubmitted = false;

    let questionDraft = "";
    let playerName = "";
    let joinCode = "";

    function inRoom() {
        return !!room;
    }

    function isHost() {
        return !!uid && state.host === uid;
    }

    function ids() {
        return Object.keys(members);
    }

    function pname(id) {
        return members[id]?.name ||
            hostSecret?.names?.[id] ||
            t("Player", "لاعب");
    }

    function path(part = "") {
        return F.ref(
            F.database,
            `rooms/${room}${part ? "/" + part : ""}`
        );
    }

    async function connectOnline() {
        F = await import("../js/firebase.js");
        uid = await F.connect();
    }

    function listen(part, callback) {
        const currentRoom = room;

        listeners.push(
            F.onValue(
                path(part),
                snap => {
                    if (room === currentRoom) {
                        callback(snap.val());
                    }
                },
                error => {
                    if (room === currentRoom) {
                        game.error = error.message;
                        refresh();
                    }
                }
            )
        );
    }

    function stopListeners() {
        listeners.forEach(stop => stop());
        listeners = [];
    }

    function resetRoom() {
        room = "";
        state = {};
        members = {};
        categoryVotes = {};
        votes = {};
        role = null;
        question = null;
        hostSecret = null;
        revealed = false;
        pendingCategory = null;
        pendingVote = null;
        guessSubmitted = false;
        questionDraft = "";
        game.selected = null;
    }

    /* Synchronized room listeners */

    function watchRoom() {
        stopListeners();

        listen("state", value => {
            if (!value) {
                stopListeners();
                resetRoom();

                game.page = "home";
                game.error = t(
                    "The party has closed.",
                    "تم إغلاق الغرفة."
                );

                refresh();
                return;
            }

            if (
                value.phase === "result" &&
                state.phase !== "result"
            ) {
                playSound("victory");
            }

            if (
                state.phase !== value.phase ||
                state.round !== value.round
            ) {
                revealed = false;
                pendingVote = null;
                pendingCategory = null;
                guessSubmitted = false;
                questionDraft = "";
            }

            if (state.questionKey !== value.questionKey) {
                questionDraft = "";
            }

            state = value;
            refresh();
        });

        listen("players", value => {
            members = value || {};
            refresh();
        });

        listen("categoryVotes", value => {
            categoryVotes = value || {};
            refresh();
        });

        listen("votes", value => {
            if (votes[uid] && !value?.[uid]) {
                pendingVote = null;
            }

            votes = value || {};
            refresh();
        });

        listen(`roles/${uid}`, value => {
            role = value;
            refresh();
        });

        listen("question", value => {
            question = value;
            refresh();
        });
    }

    /* Create party */

    async function createRoom() {
        await connectOnline();

        const alphabet =
            "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

        let created = false;

        try {
            for (let attempt = 0; attempt < 5; attempt++) {
                room = Array.from(
                    crypto.getRandomValues(new Uint8Array(6)),
                    n => alphabet[n % alphabet.length]
                ).join("");

                const result = await F.runTransaction(
                    path("state"),
                    old => old ? undefined : {
                        version: "4.4",
                        host: uid,
                        language: game.language,
                        phase: "lobby",
                        categoryVoting: false,
                        writtenQuestions: false,
                        round: 1,
                        categories: Object.keys(game.categories)
                    }
                );

                if (result.committed) {
                    state = result.snapshot.val();
                    created = true;
                    break;
                }
            }

            if (!created) {
                throw Error(t(
                    "Could not create room.",
                    "تعذر إنشاء الغرفة."
                ));
            }

            await F.set(path(`players/${uid}`), {
                name: playerName.trim().slice(0, 24)
            });

            await F.onDisconnect(
                path(`players/${uid}`)
            ).remove();

            game.selected = null;
            game.page = "party";

            watchRoom();

        } catch (error) {
            if (created) {
                try {
                    await F.remove(path());
                } catch {}
            }

            resetRoom();
            throw error;
        }
    }

    /* Join party */

    async function joinRoom() {
        await connectOnline();

        room = joinCode.trim().toUpperCase();

        let joined = false;

        const previousLanguage = game.language;

        try {
            if (!/^[A-Z0-9]{6}$/.test(room)) {
                throw Error(t(
                    "Invalid party code.",
                    "رمز الغرفة غير صحيح."
                ));
            }

            const info = (
                await F.get(path("state"))
            ).val();

            if (!info || info.phase !== "lobby") {
                throw Error(t(
                    "Room not found or game already started.",
                    "الغرفة غير موجودة أو بدأت اللعبة."
                ));
            }

            if (info.version !== "4.4") {
                throw Error(t(
                    "All players must use Imposer 4.4.",
                    "يجب أن يستخدم الجميع الإصدار 4.4."
                ));
            }

            if (info.language !== game.language) {
                game.language = info.language;
                await loadCategories();
            }

            await F.set(path(`players/${uid}`), {
                name: playerName.trim().slice(0, 24)
            });

            joined = true;

            const players = (
                await F.get(path("players"))
            ).val() || {};

            if (Object.keys(players).length > 20) {
                throw Error(t(
                    "Party is full.",
                    "الغرفة ممتلئة."
                ));
            }

            await F.onDisconnect(
                path(`players/${uid}`)
            ).remove();

            state = info;
            game.selected = null;
            game.page = "party";

            watchRoom();

        } catch (error) {
            if (joined) {
                try {
                    await F.onDisconnect(
                        path(`players/${uid}`)
                    ).cancel();

                    await F.remove(
                        path(`players/${uid}`)
                    );
                } catch {}
            }

            resetRoom();

            if (game.language !== previousLanguage) {
                game.language = previousLanguage;

                try {
                    await loadCategories();
                } catch {}
            }

            throw error;
        }
    }

    async function changeState(values) {
        await F.update(path("state"), values);
    }

    async function clearEntries(part) {
        const snapshot = await F.get(path(part));

        const changes = Object.fromEntries(
            Object.keys(snapshot.val() || {}).map(
                id => [id, null]
            )
        );

        if (Object.keys(changes).length) {
            await F.update(path(part), changes);
        }
    }

    /* Party settings */

    function canOpenSettings() {
        return game.page === "party" &&
            inRoom() &&
            isHost() &&
            state.phase === "lobby";
    }

    function updateSettingsUI() {
        settingsGear.hidden = !canOpenSettings();

        $("settingsLabel").textContent =
            t("Party", "الغرفة");

        if (!canOpenSettings() && settingsDialog.open) {
            settingsDialog.close();
        }
    }

    function translatePartySettings() {
        settingsDialog.dir =
            game.language === "ar" ? "rtl" : "ltr";

        const labels = {
            settingsTitle:
                t("Party settings", "إعدادات الغرفة"),

            categorySettingsTitle:
                t("Category selection", "اختيار التصنيف"),

            hostModeTitle:
                t("Leader chooses", "المضيف يختار"),

            hostModeDescription:
                t(
                    "The party leader selects the category.",
                    "يختار المضيف التصنيف."
                ),

            voteModeTitle:
                t("Players vote", "تصويت اللاعبين"),

            voteModeDescription:
                t(
                    "Players vote for their preferred category.",
                    "يصوت اللاعبون للتصنيف المفضل لديهم."
                ),

            tieTitle:
                t("Leader breaks ties", "المضيف يحسم التعادل"),

            tieDescription:
                t(
                    "The leader only votes to break category ties.",
                    "المضيف يصوت فقط عند تعادل التصنيفات."
                ),

            writtenQuestionsTitle:
                t("Written questions", "الأسئلة المكتوبة"),

            writtenQuestionsDescription:
                t(
                    "Allow the asking player to type a question.",
                    "اسمح للاعب الذي يسأل بكتابة السؤال."
                ),

            saveSettings:
                t("Save settings", "حفظ الإعدادات")
        };

        Object.entries(labels).forEach(([id, text]) => {
            $(id).textContent = text;
        });
    }

    function updateTieNotice() {
        const choice = settingsDialog.querySelector(
            'input[name="categoryMode"]:checked'
        );

        $("tieNotice").hidden =
            choice?.value !== "vote";
    }

    settingsGear.onclick = () => {
        if (!canOpenSettings() || game.busy) return;

        translatePartySettings();

        const mode = state.categoryVoting
            ? "vote" : "host";

        settingsDialog.querySelectorAll(
            'input[name="categoryMode"]'
        ).forEach(input => {
            input.checked = input.value === mode;
        });

        $("writtenQuestions").checked =
            !!state.writtenQuestions;

        $("settingsError").textContent = "";

        updateTieNotice();

        if (!settingsDialog.open) {
            settingsDialog.showModal();
        }
    };

    settingsDialog.querySelectorAll(
        'input[name="categoryMode"]'
    ).forEach(input => {
        input.addEventListener("change", updateTieNotice);
    });

    $("closeSettings").onclick = () => {
        settingsDialog.close();
    };

    $("saveSettings").onclick = async () => {
        if (!canOpenSettings() || game.busy) return;

        const choice = settingsDialog.querySelector(
            'input[name="categoryMode"]:checked'
        );

        if (!choice) return;

        game.busy = true;
        $("saveSettings").disabled = true;
        $("settingsError").textContent = "";

        try {
            await changeState({
                categoryVoting: choice.value === "vote",
                writtenQuestions: $("writtenQuestions").checked
            });

            settingsDialog.close();
        } catch (error) {
            $("settingsError").textContent = error.message;
        } finally {
            game.busy = false;
            $("saveSettings").disabled = false;
            render();
        }
    };

    /* Start round */

    async function beginOnline(category) {
        const players = shuffle(ids());

        if (players.length < 3) {
            throw Error(t(
                "At least three players required.",
                "يجب وجود ثلاثة لاعبين على الأقل."
            ));
        }

        const words = game.categories[category];

        if (!words || words.length < 5) {
            throw Error(t(
                "Invalid category.",
                "التصنيف غير صالح."
            ));
        }

        const secret = shuffle(words)[0];
        const spy = shuffle(players)[0];

        hostSecret = {
            secret,
            spy,
            category,
            players,
            questions: questionSchedule(players),
            names: Object.fromEntries(
                players.map(id => [id, pname(id)])
            )
        };

        await clearEntries("votes");
        await F.remove(path("question"));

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
            result: null,
            accused: null,
            asker: null,
            answerer: null,
            questionIndex: null,
            questionTotal: null,
            questionKey: null,
            voteTie: false
        });
    }

    /* Category voting */

    async function resolveCategory() {
        const eligible = ids().filter(
            id => id !== state.host
        );

        const keys = state.categories || [];

        if (
            !eligible.length ||
            !keys.length ||
            !eligible.every(
                id => keys.includes(categoryVotes[id])
            )
        ) {
            throw Error(t(
                "Waiting for category votes.",
                "بانتظار تصويت اللاعبين."
            ));
        }

        const counts = keys.map(key =>
            eligible.filter(
                id => categoryVotes[id] === key
            ).length
        );

        const maximum = Math.max(...counts);

        const winners = keys.filter(
            (_, i) => counts[i] === maximum
        );

        if (winners.length === 1) {
            await beginOnline(winners[0]);
        } else {
            await changeState({
                phase: "categoryTie",
                tied: winners
            });
        }
    }

    /* Synchronized question turns */

    async function setQuestionTurn(index) {
        if (!hostSecret) {
            throw Error(t(
                "Host round information unavailable.",
                "معلومات الجولة غير متاحة."
            ));
        }

        const pair = hostSecret.questions[index];

        if (!pair) return;

        await changeState({
            phase: "questions",
            asker: pair.asker,
            answerer: pair.answerer,
            questionIndex: index,
            questionTotal: hostSecret.questions.length,
            questionKey: `${state.round}_${index}`
        });
    }

    function submittedQuestion() {
        if (question?.key !== state.questionKey) {
            return "";
        }

        return typeof question.text === "string"
            ? question.text : "";
    }

    async function submitQuestion() {
        if (
            state.phase !== "questions" ||
            !state.writtenQuestions ||
            state.asker !== uid ||
            submittedQuestion()
        ) return;

        const text = questionDraft.trim().slice(0, 240);

        if (!text) return;

        await F.set(path("question"), {
            key: state.questionKey,
            text
        });
    }

    async function startVoting() {
        await clearEntries("votes");

        await changeState({
            phase: "vote",
            voteTie: false
        });
    }

    /* Resolve votes */

    async function finishOnline(won) {
        if (!hostSecret) {
            throw Error("Host round information unavailable.");
        }

        await changeState({
            phase: "result",
            result: {
                won,
                secret: hostSecret.secret,
                spy: hostSecret.spy,
                spyName: hostSecret.names[hostSecret.spy]
            }
        });
    }

    async function resolveVotes() {
        if (!hostSecret) {
            throw Error("Host round information unavailable.");
        }

        const players = ids();

        if (players.length < 3) {
            throw Error(t(
                "Too few players remain.",
                "عدد اللاعبين المتبقين غير كافٍ."
            ));
        }

        if (!players.every(id =>
            players.includes(votes[id]) &&
            votes[id] !== id
        )) {
            throw Error(t(
                "Waiting for valid votes.",
                "بانتظار التصويت."
            ));
        }

        if (!players.includes(hostSecret.spy)) {
            await finishOnline(false);
            return;
        }

        const counts = players.map(id =>
            players.filter(voter =>
                votes[voter] === id
            ).length
        );

        const maximum = Math.max(...counts);

        const winners = players.filter(
            (_, i) => counts[i] === maximum
        );

        if (winners.length !== 1) {
            pendingVote = null;

            await clearEntries("votes");

            await changeState({ voteTie: true });
            return;
        }

        if (winners[0] !== hostSecret.spy) {
            await finishOnline(true);
            return;
        }

        const choices = shuffle([
            hostSecret.secret,

            ...shuffle(
                game.categories[hostSecret.category]
                    .filter(word => word !== hostSecret.secret)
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

    /* Return to lobby and leave */

    async function returnToLobby() {
        await F.remove(path("question"));

        await changeState({
            phase: "lobby",
            round: (state.round || 1) + 1,
            result: null,
            choices: null,
            accused: null,
            tied: null,
            asker: null,
            answerer: null,
            questionIndex: null,
            questionTotal: null,
            questionKey: null,
            voteTie: false
        });

        hostSecret = null;
        pendingCategory = null;
        pendingVote = null;
        questionDraft = "";
    }

    async function leave() {
        const host = isHost();

        if (room && F && uid) {
            await F.onDisconnect(
                path(`players/${uid}`)
            ).cancel();

            stopListeners();

            try {
                if (host) {
                    await F.remove(path());
                } else {
                    await F.remove(path(`players/${uid}`));
                }
            } catch (error) {
                watchRoom();
                throw error;
            }
        }

        stopListeners();
        resetRoom();

        if (settingsDialog.open) {
            settingsDialog.close();
        }
    }

    /* Online menus */

    function onlineMenu() {
        return `
            <h1>${t("Play Online", "العب أونلاين")}</h1>

            ${button(
                t("Create game", "إنشاء لعبة"),
                "create"
            )}

            ${button(
                t("Join game", "انضم إلى لعبة"),
                "join", "secondary"
            )}

            ${back("home")}
        `;
    }

    function connectionScreen() {
        return `
            <h1>${game.page === "create"
                ? t("Create game", "إنشاء لعبة")
                : t("Join game", "انضم إلى لعبة")
            }</h1>

            <input id="playerName" maxlength="24"
                   placeholder="${t("Your name", "اسمك")}"
                   value="${esc(playerName)}">

            ${game.page === "join" ? `
                <input id="joinCode" maxlength="6" dir="ltr"
                       placeholder="${t("Party code", "رمز الغرفة")}"
                       value="${esc(joinCode)}">
            ` : ""}

            ${button(
                t("Continue", "متابعة"),
                game.page === "create"
                    ? "createRoom" : "joinRoom"
            )}

            ${back("online")}
        `;
    }

    function lobbyScreen() {
        const host = isHost();
        const keys = state.categories || [];

        return `
            <div class="room-code">
                <div class="label">
                    ${t("Party code", "رمز الغرفة")}
                </div>

                <div class="code" dir="ltr">${esc(room)}</div>

                ${button(
                    t("Copy code", "نسخ الرمز"),
                    "copy", "secondary"
                )}
            </div>

            <h2>
                ${t("Players", "اللاعبون")} · ${ids().length}/20
            </h2>

            ${ids().map(id => `
                <div class="player">
                    <span>${esc(pname(id))}</span>
                    ${id === state.host ? "👑" : ""}
                </div>
            `).join("")}

            <div class="mode-notice">
                ${state.categoryVoting
                    ? t(
                        "Category selection: Player voting",
                        "اختيار التصنيف: تصويت اللاعبين"
                    )
                    : t(
                        "Category selection: Leader chooses",
                        "اختيار التصنيف: المضيف يختار"
                    )
                }

                <br>

                ${state.writtenQuestions
                    ? t(
                        "Written questions: On",
                        "الأسئلة المكتوبة: مفعلة"
                    )
                    : t(
                        "Written questions: Off",
                        "الأسئلة المكتوبة: متوقفة"
                    )
                }
            </div>

            ${host ? `
                ${!state.categoryVoting
                    ? grid(keys, game.selected, "select", keys)
                    : ""
                }

                ${button(
                    state.categoryVoting
                        ? t(
                            "Start category vote",
                            "ابدأ تصويت التصنيف"
                        )
                        : t("Start game", "ابدأ اللعبة"),

                    "onlineStart", "",

                    ids().length < 3 ||
                    (
                        !state.categoryVoting &&
                        !keys.includes(game.selected)
                    )
                )}
            ` : `
                <p>${t(
                    "Waiting for leader...",
                    "بانتظار المضيف..."
                )}</p>
            `}
        `;
    }

    function categoryVoteScreen() {
        const keys = state.categories || [];

        const eligible = ids().filter(
            id => id !== state.host
        );

        const submitted = eligible.filter(
            id => keys.includes(categoryVotes[id])
        ).length;

        return `
            <h1>${t(
                "Vote for a category",
                "صوت للتصنيف"
            )}</h1>

            <p>${submitted}/${eligible.length}
                ${t("votes submitted", "صوت")}
            </p>

            ${isHost()
                ? `<p>${t(
                    "You can only vote if there is a tie.",
                    "يمكنك التصويت فقط عند التعادل."
                )}</p>`

                : categoryVotes[uid]
                    ? `<div class="secret innocent">✓</div>`

                    : grid(
                        keys, pendingCategory,
                        "categoryPick", keys
                    ) + button(
                        t("Confirm vote", "تأكيد التصويت"),
                        "categoryConfirm",
                        "",
                        !pendingCategory
                    )
            }

            ${isHost() ? button(
                t("Finish voting", "إنهاء التصويت"),
                "resolveCategory",
                "",
                submitted !== eligible.length
            ) : ""}
        `;
    }

    function categoryTieScreen() {
        return `
            <h1>${t(
                "Category tie!",
                "تعادل التصنيفات!"
            )}</h1>

            ${isHost()
                ? grid(
                    state.tied || [],
                    pendingCategory,
                    "tiePick",
                    state.categories || []
                ) + button(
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

    function validRole() {
        return role && role.round === state.round
            ? role : null;
    }

    function roleScreen() {
        const r = validRole();

        return `
            ${turnPanel(
                t("YOUR ROLE", "دورك"),
                pname(uid)
            )}

            ${revealed && r
                ? roleCard(r.imposer, r.word, r.category)

                : `<div class="secret">🔒</div>` +
                    button(
                        t("Reveal role", "اكشف دورك"),
                        "onlineReveal", "", !r
                    )
            }

            ${isHost() ? button(
                t("Start questions", "ابدأ الأسئلة"),
                "questions"
            ) : ""}
        `;
    }

    /* Written and spoken questions */

    function questionScreen() {
        const r = validRole();
        const text = submittedQuestion();

        const last =
            state.questionIndex >= state.questionTotal - 1;

        const asking = state.asker === uid;
        const answering = state.answerer === uid;

        let written = "";

        if (state.writtenQuestions) {
            if (text) {
                written = `
                    <div class="question-card">
                        <div class="dictionary-heading">
                            ${t("Question", "السؤال")}
                        </div>
                        <p dir="auto">${esc(text)}</p>
                    </div>
                `;
            } else if (asking) {
                written = `
                    <div class="question-card">
                        <strong>${t(
                            "Write your question",
                            "اكتب سؤالك"
                        )}</strong>

                        <textarea id="questionInput"
                                  maxlength="240"
                                  dir="auto"
                                  placeholder="${t(
                                      "Type your question...",
                                      "اكتب سؤالك هنا..."
                                  )}">${esc(questionDraft)}</textarea>

                        <div class="label" id="questionCount">
                            ${questionDraft.length}/240
                        </div>

                        ${button(
                            t("Submit question", "إرسال السؤال"),
                            "submitQuestion",
                            "",
                            !questionDraft.trim()
                        )}
                    </div>
                `;
            } else {
                written = `
                    <div class="mode-notice">
                        ${t(
                            "Waiting for the written question...",
                            "بانتظار كتابة السؤال..."
                        )}
                    </div>
                `;
            }
        }

        return `
            ${questionPanel(
                pname(state.asker),
                pname(state.answerer),
                state.questionIndex || 0,
                state.questionTotal || 0
            )}

            ${asking || answering ? `
                <div class="mode-notice center">
                    ${asking
                        ? t(
                            "Your turn to ask.",
                            "دورك لتسأل."
                        )
                        : t(
                            "Your turn to answer.",
                            "دورك لتجيب."
                        )
                    }
                </div>
            ` : ""}

            ${written}

            ${button(
                revealed
                    ? t("Hide my role", "إخفاء دوري")
                    : t("View my role", "عرض دوري"),
                "showRole", "secondary", !r
            )}

            ${revealed && r
                ? roleCard(r.imposer, r.word, r.category)
                : ""
            }

            ${isHost() ? `
                ${!last ? button(
                    t("Next question", "السؤال التالي"),
                    "nextQuestion"
                ) : ""}

                ${button(
                    last
                        ? t("Start voting", "ابدأ التصويت")
                        : t(
                            "Start voting early",
                            "ابدأ التصويت مبكراً"
                        ),
                    "onlineVoting",
                    last ? "" : "secondary"
                )}
            ` : ""}
        `;
    }

    /* Voting and final guess */

    function voteScreen() {
        const eligible = ids().filter(id => id !== uid);

        const submitted = ids().filter(id =>
            ids().includes(votes[id]) && votes[id] !== id
        ).length;

        return `
            ${turnPanel(
                t("YOUR VOTE", "تصويتك"),
                pname(uid)
            )}

            <h2>${t(
                "Who is the Imposer?",
                "مين برا السالفة؟"
            )}</h2>

            ${state.voteTie ? `
                <div class="mode-notice">
                    ${t(
                        "Voting tie. Vote again.",
                        "تعادل في التصويت. صوتوا مجدداً."
                    )}
                </div>
            ` : ""}

            ${votes[uid]
                ? `<div class="secret innocent">✓</div>`

                : eligible.map((id, i) => voteOption(
                    pname(id),
                    `suspect:${i}`,
                    pendingVote === id
                )).join("") + button(
                    t("Confirm vote", "تأكيد التصويت"),
                    "voteConfirm", "",
                    !eligible.includes(pendingVote)
                )
            }

            <p>${submitted}/${ids().length}
                ${t("votes", "أصوات")}
            </p>

            ${isHost() ? button(
                t("Reveal results", "عرض النتائج"),
                "resolveVotes",
                "",
                submitted !== ids().length ||
                ids().length < 3
            ) : ""}
        `;
    }

    function guessScreen() {
        const r = validRole();

        return `
            ${turnPanel(
                t("FINAL GUESS", "التخمين الأخير"),
                pname(state.accused),
                true
            )}

            ${r?.imposer && !guessSubmitted
                ? (state.choices || []).map((word, i) =>
                    voteOption(word, `onlineGuess:${i}`)
                ).join("")

                : `<p>${t(
                    "Waiting for the final result...",
                    "بانتظار النتيجة النهائية..."
                )}</p>`
            }

            ${isHost() ? button(
                t("Check guess", "تحقق من التخمين"),
                "checkGuess"
            ) : ""}
        `;
    }

    function resultScreen() {
        const r = state.result || {};

        return `
            <div class="center">

                <h1>${r.won
                    ? t("Imposer wins!", "برا السالفة فاز!")
                    : t("Group wins!", "المجموعة فازت!")
                }</h1>

                ${turnPanel(
                    t("THE IMPOSER", "برا السالفة"),
                    r.spyName || pname(r.spy),
                    true
                )}

                <div class="secret innocent">
                    ${esc(r.secret)}
                </div>

                ${wordInformation(state.category, r.secret)}

                ${isHost() ? button(
                    t("Return to lobby", "العودة للغرفة"),
                    "lobby"
                ) : ""}

            </div>
        `;
    }

    /* Render current phase */

    function renderOnline() {
        if (game.page === "online") return onlineMenu();

        if (game.page === "create" || game.page === "join") {
            return connectionScreen();
        }

        if (game.page !== "party") return "";

        let html;

        switch (state.phase) {
            case "lobby":
                html = lobbyScreen();
                break;
            case "categoryVote":
                html = categoryVoteScreen();
                break;
            case "categoryTie":
                html = categoryTieScreen();
                break;
            case "roles":
                html = roleScreen();
                break;
            case "questions":
                html = questionScreen();
                break;
            case "vote":
                html = voteScreen();
                break;
            case "guess":
                html = guessScreen();
                break;
            case "result":
                html = resultScreen();
                break;
            default:
                html = `<p>${t(
                    "Loading party...",
                    "جاري تحميل الغرفة..."
                )}</p>`;
        }

        if (
            isHost() &&
            state.phase !== "lobby" &&
            state.phase !== "result"
        ) {
            html += button(
                t("Cancel round", "إلغاء الجولة"),
                "cancelRound",
                "secondary"
            );
        }

        return html;
    }

    function input(element) {
        if (element.id === "playerName") {
            playerName = element.value;
        }

        if (element.id === "joinCode") {
            joinCode = element.value.toUpperCase();
            element.value = joinCode;
        }

        if (element.id === "questionInput") {
            questionDraft = element.value.slice(0, 240);

            const counter = $("questionCount");

            if (counter) {
                counter.textContent =
                    `${questionDraft.length}/240`;
            }

            const submit = document.querySelector(
                '[data-action="submitQuestion"]'
            );

            if (submit) {
                submit.disabled = !questionDraft.trim();
            }
        }
    }

    /* Button actions */

    async function action(command, index) {
        if (command === "create" || command === "join") {
            game.page = command;
            return;
        }

        if (
            command === "createRoom" ||
            command === "joinRoom"
        ) {
            if (!playerName.trim()) {
                throw Error(t(
                    "Enter your name.",
                    "أدخل اسمك."
                ));
            }

            if (command === "createRoom") {
                await createRoom();
            } else {
                await joinRoom();
            }

            return;
        }

        if (!inRoom()) return;

        switch (command) {
            case "copy":
                await navigator.clipboard.writeText(room);
                break;

            case "select":
                if (isHost() && state.phase === "lobby") {
                    game.selected = state.categories[index];
                }
                break;

            case "onlineStart":
                if (!isHost() || state.phase !== "lobby") break;

                if (ids().length < 3) {
                    throw Error(t(
                        "At least three players required.",
                        "يجب وجود ثلاثة لاعبين على الأقل."
                    ));
                }

                if (state.categoryVoting) {
                    await clearEntries("categoryVotes");
                    await changeState({ phase: "categoryVote" });
                } else {
                    await beginOnline(game.selected);
                }
                break;

            case "categoryPick":
                if (!isHost() && state.phase === "categoryVote") {
                    pendingCategory = state.categories[index];
                }
                break;

            case "categoryConfirm":
                if (
                    !isHost() &&
                    state.phase === "categoryVote" &&
                    !categoryVotes[uid] &&
                    state.categories.includes(pendingCategory)
                ) {
                    await F.set(
                        path(`categoryVotes/${uid}`),
                        pendingCategory
                    );
                }
                break;

            case "resolveCategory":
                if (isHost() && state.phase === "categoryVote") {
                    pendingCategory = null;
                    await resolveCategory();
                }
                break;

            case "tiePick":
                if (isHost() && state.phase === "categoryTie") {
                    pendingCategory = state.tied[index];
                }
                break;

            case "tieConfirm":
                if (
                    isHost() &&
                    state.phase === "categoryTie" &&
                    (state.tied || []).includes(pendingCategory)
                ) {
                    await beginOnline(pendingCategory);
                }
                break;

            case "onlineReveal":
                if (state.phase === "roles" && validRole()) {
                    revealed = true;
                    flash(role.imposer);
                }
                break;

            case "questions":
                if (isHost() && state.phase === "roles") {
                    await setQuestionTurn(0);
                }
                break;

            case "nextQuestion":
                if (
                    isHost() &&
                    state.phase === "questions" &&
                    state.questionIndex < state.questionTotal - 1
                ) {
                    await setQuestionTurn(
                        state.questionIndex + 1
                    );
                }
                break;

            case "submitQuestion":
                await submitQuestion();
                break;

            case "showRole":
                if (state.phase === "questions" && validRole()) {
                    revealed = !revealed;
                }
                break;

            case "onlineVoting":
                if (
                    isHost() &&
                    state.phase === "questions" &&
                    confirmEarly(
                        state.questionIndex,
                        state.questionTotal
                    )
                ) {
                    await startVoting();
                }
                break;

            case "suspect":
                if (state.phase === "vote") {
                    pendingVote = ids().filter(
                        id => id !== uid
                    )[index];
                }
                break;

            case "voteConfirm":
                if (
                    state.phase === "vote" &&
                    pendingVote &&
                    pendingVote !== uid &&
                    !votes[uid] &&
                    ids().includes(pendingVote)
                ) {
                    await F.set(
                        path(`votes/${uid}`),
                        pendingVote
                    );
                }
                break;

            case "resolveVotes":
                if (isHost() && state.phase === "vote") {
                    await resolveVotes();
                }
                break;

            case "onlineGuess":
                if (
                    state.phase === "guess" &&
                    validRole()?.imposer &&
                    !guessSubmitted &&
                    state.choices?.[index] !== undefined
                ) {
                    await F.set(
                        path(`guesses/${uid}`),
                        state.choices[index]
                    );

                    guessSubmitted = true;
                }
                break;

            case "checkGuess":
                if (!isHost() || state.phase !== "guess") break;

                if (!hostSecret) {
                    throw Error("Host information unavailable.");
                }

                const guess = (
                    await F.get(
                        path(`guesses/${hostSecret.spy}`)
                    )
                ).val();

                if (guess === null) {
                    throw Error(t(
                        "Waiting for guess.",
                        "بانتظار التخمين."
                    ));
                }

                await finishOnline(
                    guess === hostSecret.secret
                );
                break;

            case "lobby":
                if (isHost() && state.phase === "result") {
                    await returnToLobby();
                }
                break;

            case "cancelRound":
                if (
                    isHost() &&
                    window.confirm(t(
                        "Cancel this round and return to the lobby?",
                        "إلغاء الجولة والعودة إلى الغرفة؟"
                    ))
                ) {
                    await returnToLobby();
                }
                break;
        }
    }

    return {
        render: renderOnline,
        action,
        input,
        leave,
        inRoom,
        isHost,
        updateSettingsUI
    };
}
