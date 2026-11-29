
export function createOnlineGame(ctx) {

    const {
        game,
        t,
        esc,
        shuffle,
        button,
        back,
        grid,
        flash,
        render: refresh,
        loadCategories
    } = ctx;

    const $ = id => document.getElementById(id);

    const settingsDialog = $("settingsDialog");
    const settingsGear = $("partySettings");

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
    let revealed = false;

    let pendingCategory = null;
    let pendingVote = null;

    let playerName = "";
    let joinCode = "";

    // CONNECTION HELPERS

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
        return esc(
            members[id]?.name ||
            t("Player", "لاعب")
        );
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
            F.onValue(
                path(part),

                snap => callback(snap.val()),

                error => {
                    game.error = error.message;
                    refresh();
                }
            )
        );
    }

    function stopListeners() {
        listeners.forEach(fn => fn());
        listeners = [];
    }

    function resetRoom() {
        room = "";
        state = {};
        members = {};
        votes = {};
        categoryVotes = {};
        role = null;
        hostSecret = null;
        revealed = false;
        pendingCategory = null;
        pendingVote = null;
        game.selected = null;
    }

    function watchRoom() {
        stopListeners();

        listen("state", value => {

            if (!value) {
                stopListeners();
                resetRoom();

                game.page = "home";
                refresh();

                return;
            }

            if (
                state.phase !== value.phase ||
                state.round !== value.round
            ) {
                revealed = false;
                pendingVote = null;
                pendingCategory = null;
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
    }

    // CREATE PARTY

    async function createRoom() {
        await connectOnline();

        const alphabet =
            "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

        let created = false;

        try {
            for (let attempt = 0; attempt < 5; attempt++) {

                room = Array.from(
                    crypto.getRandomValues(
                        new Uint8Array(6)
                    ),
                    n => alphabet[n % alphabet.length]
                ).join("");

                const result = await F.runTransaction(
                    path("state"),

                    old => old ? undefined : {
                        host: uid,
                        language: game.language,
                        phase: "lobby",
                        categoryVoting: false,
                        round: 1,
                        categories: Object.keys(game.categories)
                    }
                );

                if (result.committed) {
                    created = true;
                    state = result.snapshot.val();
                    break;
                }
            }

            if (!created) {
                throw Error(t(
                    "Could not create room.",
                    "تعذر إنشاء الغرفة."
                ));
            }

            await F.set(
                path(`players/${uid}`),
                {
                    name: playerName.trim().slice(0, 24)
                }
            );

            await F.onDisconnect(
                path(`players/${uid}`)
            ).remove();

            game.selected = null;
            game.page = "party";

            watchRoom();

        } catch (error) {
            if (created) {
                try {
                    await F.remove(path("state"));
                    await F.remove(path(`players/${uid}`));
                } catch (cleanupError) {
                    console.error(cleanupError);
                }
            }

            resetRoom();
            throw error;
        }
    }

    // JOIN PARTY

    async function joinRoom() {
        await connectOnline();

        room = joinCode.trim().toUpperCase();

        let joined = false;

        try {
            if (!/^[A-Z0-9]{6}$/.test(room)) {
                throw Error(t(
                    "Invalid party code.",
                    "رمز الغرفة غير صحيح."
                ));
            }

            const snap = await F.get(path("state"));
            const info = snap.val();

            if (!info || info.phase !== "lobby") {
                throw Error(t(
                    "Room not found or game already started.",
                    "الغرفة غير موجودة أو بدأت اللعبة."
                ));
            }

            if (info.language !== game.language) {
                game.language = info.language;
                await loadCategories();
            }

            await F.set(
                path(`players/${uid}`),
                {
                    name: playerName.trim().slice(0, 24)
                }
            );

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

                } catch (cleanupError) {
                    console.error(cleanupError);
                }
            }

            resetRoom();
            throw error;
        }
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
        return game.page === "party" &&
               inRoom() &&
               state.phase === "lobby" &&
               isHost();
    }

    function updateSettingsUI() {
        settingsGear.hidden = !canOpenSettings();

        $("settingsLabel").textContent =
            t("Settings", "الإعدادات");

        settingsGear.setAttribute(
            "aria-label",
            t("Party settings", "إعدادات الغرفة")
        );

        if (!canOpenSettings() && settingsDialog.open) {
            settingsDialog.close();
        }
    }

    function updateSettingsLanguage() {
        settingsDialog.dir =
            game.language === "ar" ? "rtl" : "ltr";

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

    function openSettings() {
        if (!canOpenSettings() || game.busy) return;

        updateSettingsLanguage();

        const mode = state.categoryVoting
            ? "vote"
            : "host";

        settingsDialog.querySelectorAll(
            'input[name="categoryMode"]'
        ).forEach(input => {
            input.checked = input.value === mode;
        });

        $("settingsError").textContent = "";

        updateTieNotice();

        if (!settingsDialog.open) {
            settingsDialog.showModal();
        }
    }

    settingsGear.onclick = openSettings;

    settingsDialog.querySelectorAll(
        'input[name="categoryMode"]'
    ).forEach(input => {
        input.addEventListener(
            "change",
            updateTieNotice
        );
    });

    $("closeSettings").onclick = () => {
        settingsDialog.close();
    };

    settingsDialog.addEventListener("click", event => {
        if (event.target !== settingsDialog) return;

        const rect =
            settingsDialog.getBoundingClientRect();

        if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        ) {
            settingsDialog.close();
        }
    });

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
                categoryVoting: choice.value === "vote"
            });

            settingsDialog.close();

        } catch (error) {
            $("settingsError").textContent =
                error.message;

        } finally {
            game.busy = false;
            $("saveSettings").disabled = false;
            refresh();
        }
    };

    // START ONLINE ROUND

    async function beginOnline(category) {
        const players = ids();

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

    // CATEGORY VOTING

    function categoryWinners() {
        const keys = state.categories || [];

        const eligible = ids().filter(
            id => id !== state.host
        );

        const counts = keys.map(key =>
            eligible.filter(
                id => categoryVotes[id] === key
            ).length
        );

        const max = Math.max(...counts);

        return keys.filter(
            (key, i) => counts[i] === max
        );
    }

    async function resolveCategory() {
        const eligible = ids().filter(
            id => id !== state.host
        );

        if (!eligible.every(id =>
            (state.categories || []).includes(
                categoryVotes[id]
            )
        )) {
            throw Error(t(
                "Waiting for category votes.",
                "بانتظار تصويت اللاعبين."
            ));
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

    // ROUND RESULTS

    async function finishOnline(won) {
        if (!hostSecret) {
            throw Error(
                "Host round information unavailable."
            );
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
            throw Error(
                "Host round information unavailable."
            );
        }

        const players = ids();

        if (!players.every(id =>
            players.includes(votes[id]) &&
            votes[id] !== id
        )) {
            throw Error(t(
                "Waiting for votes.",
                "بانتظار التصويت."
            ));
        }

        const counts = players.map(id =>
            players.filter(
                voter => votes[voter] === id
            ).length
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
                game.categories[hostSecret.category]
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

    // LEAVE PARTY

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

                await F.remove(
                    path(`players/${uid}`)
                );

            } catch (error) {
                console.error(error);
            }
        }

        resetRoom();

        if (settingsDialog.open) {
            settingsDialog.close();
        }
    }

    // ONLINE MENU

    function onlineMenu() {
        return `
            <h1>
                ${t("Play Online", "العب أونلاين")}
            </h1>

            ${button(
                t("Create game", "إنشاء لعبة"),
                "create"
            )}

            ${button(
                t("Join game", "انضم إلى لعبة"),
                "join",
                "secondary"
            )}

            ${back("home")}
        `;
    }

    function connectionScreen() {
        return `
            <h1>
                ${game.page === "create"
                    ? t("Create game", "إنشاء لعبة")
                    : t("Join game", "انضم إلى لعبة")}
            </h1>

            <input id="playerName"
                   maxlength="24"
                   placeholder="${t("Your name", "اسمك")}"
                   value="${esc(playerName)}">

            ${game.page === "join" ? `
                <input id="joinCode"
                       maxlength="6"
                       placeholder="${t("Party code", "رمز الغرفة")}"
                       value="${esc(joinCode)}">
            ` : ""}

            ${button(
                t("Continue", "متابعة"),
                game.page === "create"
                    ? "createRoom"
                    : "joinRoom"
            )}

            ${back("online")}
        `;
    }

    // PARTY LOBBY

    function lobbyScreen() {
        const host = isHost();
        const keys = state.categories || [];

        return `
            <div class="room-code">

                <div class="label">
                    ${t("Party code", "رمز الغرفة")}
                </div>

                <div class="code" dir="ltr">
                    ${esc(room)}
                </div>

                ${button(
                    t("Copy code", "نسخ الرمز"),
                    "copy",
                    "secondary"
                )}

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
                    ? t(
                        "Category selection: Player voting",
                        "اختيار التصنيف: تصويت اللاعبين"
                    )
                    : t(
                        "Category selection: Leader chooses",
                        "اختيار التصنيف: المضيف يختار"
                    )}

            </div>

            ${host ? `

                ${!state.categoryVoting
                    ? grid(
                        keys,
                        game.selected,
                        "select",
                        keys
                    )
                    : ""}

                ${button(
                    state.categoryVoting
                        ? t(
                            "Start category vote",
                            "ابدأ تصويت التصنيف"
                        )
                        : t(
                            "Start game",
                            "ابدأ اللعبة"
                        ),

                    "onlineStart",
                    "",

                    ids().length < 3 ||
                    (
                        !state.categoryVoting &&
                        !keys.includes(game.selected)
                    )
                )}

            ` : `

                <p>
                    ${t(
                        "Waiting for leader...",
                        "بانتظار المضيف..."
                    )}
                </p>

            `}
        `;
    }

    // CATEGORY VOTING SCREEN

    function categoryVoteScreen() {
        const host = isHost();
        const keys = state.categories || [];

        const eligible = ids().filter(
            id => id !== state.host
        );

        const submitted = eligible.filter(
            id => keys.includes(categoryVotes[id])
        ).length;

        return `
            <h1>
                ${t(
                    "Vote for a category",
                    "صوت للتصنيف"
                )}
            </h1>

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

                    : grid(
                        keys,
                        pendingCategory,
                        "categoryPick",
                        keys
                    ) +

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

    // CATEGORY TIE SCREEN

    function categoryTieScreen() {
        return `
            <h1>
                ${t(
                    "Category tie!",
                    "تعادل التصنيفات!"
                )}
            </h1>

            ${isHost()

                ? grid(
                    state.tied || [],
                    pendingCategory,
                    "tiePick",
                    state.categories || []
                ) +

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

    // ROLE REVEAL SCREEN

    function roleScreen() {
        const currentRole =
            role && role.round === state.round
                ? role
                : null;

        return `
            <div class="center">

                <h1>
                    ${t("Your role", "دورك")}
                </h1>

                ${revealed && currentRole

                    ? `<div class="secret ${currentRole.imposer ? "imposer" : "innocent"}">

                        ${currentRole.imposer
                            ? t(
                                "You are the Imposer!",
                                "أنت برا السالفة!"
                            )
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

                ${isHost() ? button(
                    t("Start questions", "ابدأ الأسئلة"),
                    "questions"
                ) : ""}

            </div>
        `;
    }

    // QUESTION SCREEN

    function questionScreen() {
        return `
            <h1>
                ${t("Question round", "مرحلة الأسئلة")}
            </h1>

            <p>
                ${t(
                    "Ask each other questions without revealing the word.",
                    "اسألوا بعضكم دون كشف الكلمة."
                )}
            </p>

            ${button(
                revealed
                    ? t("Hide my role", "إخفاء دوري")
                    : t("View my role", "عرض دوري"),

                "showRole",
                "secondary"
            )}

            ${revealed &&
              role &&
              role.round === state.round ? `

                <div class="secret ${role.imposer ? "imposer" : "innocent"}">

                    ${role.imposer
                        ? t("Imposer", "برا السالفة")
                        : esc(role.word)}

                </div>

            ` : ""}

            ${isHost() ? button(
                t("Start voting", "ابدأ التصويت"),
                "onlineVoting"
            ) : ""}
        `;
    }

    // IMPOSER VOTING SCREEN

    function voteScreen() {
        const eligible = ids().filter(
            id => id !== uid
        );

        return `
            <h1>
                ${t(
                    "Who is the Imposer?",
                    "مين برا السالفة؟"
                )}
            </h1>

            ${votes[uid]

                ? `<div class="secret innocent">✓</div>`

                : eligible.map((id, i) =>
                    button(
                        (pendingVote === id ? "✓ " : "") +
                        pname(id),

                        `suspect:${i}`,
                        "secondary"
                    )
                  ).join("") +

                  button(
                      t("Confirm vote", "تأكيد التصويت"),
                      "voteConfirm",
                      "",
                      !eligible.includes(pendingVote)
                  )
            }

            <p>
                ${ids().filter(id => votes[id]).length}/${ids().length}
                ${t("votes", "أصوات")}
            </p>

            ${isHost() ? button(
                t("Reveal results", "عرض النتائج"),
                "resolveVotes",
                "",
                !ids().every(id => votes[id])
            ) : ""}
        `;
    }

    // FINAL GUESS SCREEN

    function guessScreen() {
        return `
            <h1>
                ${t("Final chance", "الفرصة الأخيرة")}
            </h1>

            ${role?.imposer &&
              role.round === state.round

                ? (state.choices || []).map((w, i) =>
                    button(
                        esc(w),
                        `onlineGuess:${i}`,
                        "secondary"
                    )
                  ).join("")

                : `<p>${t(
                    "Waiting for the Imposer's guess.",
                    "بانتظار تخمين برا السالفة."
                )}</p>`
            }

            ${isHost() ? button(
                t("Check guess", "تحقق من التخمين"),
                "checkGuess"
            ) : ""}
        `;
    }

    // RESULT SCREEN

    function resultScreen() {
        const r = state.result || {};

        return `
            <div class="center">

                <h1>
                    ${r.won
                        ? t("Imposer wins!", "برا السالفة فاز!")
                        : t("Group wins!", "المجموعة فازت!")}
                </h1>

                <p>
                    ${t("Imposer", "برا السالفة")}:
                    ${pname(r.spy)}
                </p>

                <div class="secret innocent">
                    ${esc(r.secret)}
                </div>

                ${isHost() ? button(
                    t("Return to lobby", "العودة للغرفة"),
                    "lobby"
                ) : ""}

            </div>
        `;
    }

    // RENDER ONLINE SCREENS

    function render() {
        if (game.page === "online") {
            return onlineMenu();
        }

        if (
            game.page === "create" ||
            game.page === "join"
        ) {
            return connectionScreen();
        }

        if (game.page !== "party") {
            return "";
        }

        switch (state.phase) {

            case "lobby":
                return lobbyScreen();

            case "categoryVote":
                return categoryVoteScreen();

            case "categoryTie":
                return categoryTieScreen();

            case "roles":
                return roleScreen();

            case "questions":
                return questionScreen();

            case "vote":
                return voteScreen();

            case "guess":
                return guessScreen();

            case "result":
                return resultScreen();

            default:
                return `<p>${t(
                    "Loading party...",
                    "جاري تحميل الغرفة..."
                )}</p>`;
        }
    }

    // INPUT EVENTS

    function input(element) {
        if (element.id === "playerName") {
            playerName = element.value;
        }

        if (element.id === "joinCode") {
            joinCode = element.value.toUpperCase();
            element.value = joinCode;
        }
    }

    // ONLINE BUTTON ACTIONS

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

        if (command === "copy") {
            await navigator.clipboard.writeText(room);
        }

        else if (
            command === "select" &&
            isHost() &&
            state.phase === "lobby"
        ) {
            game.selected = state.categories[index];
        }

        else if (
            command === "onlineStart" &&
            isHost() &&
            state.phase === "lobby"
        ) {
            if (ids().length < 3) {
                throw Error(t(
                    "At least three players required.",
                    "يجب وجود ثلاثة لاعبين على الأقل."
                ));
            }

            pendingCategory = null;

            if (state.categoryVoting) {
                await clearEntries("categoryVotes");

                await changeState({
                    phase: "categoryVote"
                });

            } else {
                await beginOnline(game.selected);
            }
        }

        else if (
            command === "categoryPick" &&
            !isHost() &&
            state.phase === "categoryVote"
        ) {
            pendingCategory = state.categories[index];
        }

        else if (
            command === "categoryConfirm" &&
            !isHost() &&
            state.phase === "categoryVote"
        ) {
            if (
                pendingCategory &&
                !categoryVotes[uid] &&
                state.categories.includes(pendingCategory)
            ) {
                await F.set(
                    path(`categoryVotes/${uid}`),
                    pendingCategory
                );
            }
        }

        else if (
            command === "resolveCategory" &&
            isHost() &&
            state.phase === "categoryVote"
        ) {
            pendingCategory = null;
            await resolveCategory();
        }

        else if (
            command === "tiePick" &&
            isHost() &&
            state.phase === "categoryTie"
        ) {
            pendingCategory = state.tied[index];
        }

        else if (
            command === "tieConfirm" &&
            isHost() &&
            state.phase === "categoryTie"
        ) {
            if (
                (state.tied || []).includes(
                    pendingCategory
                )
            ) {
                await beginOnline(pendingCategory);
            }
        }

        else if (
            command === "onlineReveal" &&
            state.phase === "roles" &&
            role &&
            role.round === state.round
        ) {
            revealed = true;
            flash(role.imposer);
        }

        else if (
            command === "questions" &&
            isHost() &&
            state.phase === "roles"
        ) {
            await changeState({
                phase: "questions"
            });
        }

        else if (
            command === "showRole" &&
            state.phase === "questions"
        ) {
            revealed = !revealed;
        }

        else if (
            command === "onlineVoting" &&
            isHost() &&
            state.phase === "questions"
        ) {
            await clearEntries("votes");

            await changeState({
                phase: "vote"
            });
        }

        else if (
            command === "suspect" &&
            state.phase === "vote"
        ) {
            pendingVote = ids().filter(
                id => id !== uid
            )[index];
        }

        else if (
            command === "voteConfirm" &&
            state.phase === "vote" &&
            pendingVote &&
            !votes[uid]
        ) {
            if (
                ids().includes(pendingVote) &&
                pendingVote !== uid
            ) {
                await F.set(
                    path(`votes/${uid}`),
                    pendingVote
                );
            }
        }

        else if (
            command === "resolveVotes" &&
            isHost() &&
            state.phase === "vote"
        ) {
            await resolveVotes();
        }

        else if (
            command === "onlineGuess" &&
            state.phase === "guess" &&
            role?.imposer &&
            role.round === state.round
        ) {
            if (state.choices?.[index] !== undefined) {
                await F.set(
                    path(`guesses/${uid}`),
                    state.choices[index]
                );
            }
        }

        else if (
            command === "checkGuess" &&
            isHost() &&
            state.phase === "guess"
        ) {
            if (!hostSecret) {
                throw Error(
                    "Host information unavailable."
                );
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
        }

        else if (
            command === "lobby" &&
            isHost() &&
            state.phase === "result"
        ) {
            hostSecret = null;
            pendingCategory = null;
            pendingVote = null;

            await changeState({
                phase: "lobby",
                round: (state.round || 1) + 1,
                result: null,
                choices: null,
                accused: null,
                tied: null
            });
        }
    }

    return {
        render,
        action,
        input,
        leave,
        inRoom,
        isHost,
        updateSettingsUI
    };
}
