
import {
    recordDiscovery,
    discoveryNotice,
    onlineRoundKey
} from "../js/word-index.js?v=4.6";

export function createOnlineGame(ctx) {
    const {
        game, t, esc, shuffle, button, back, grid,
        flash, playSound, notifySubmission, render,
        requestRender: refresh, loadCategories,
        roleCard, wordInformation, turnPanel,
        questionSchedule, questionPanel,
        confirmEarly, voteOption
    } = ctx;

    const $ = id => document.getElementById(id);
    const dialog = $('settingsDialog');
    const gear = $('partySettings');

    let F, uid;
    let room = '';
    let state = {};
    let members = {};
    let categoryVotes = {};
    let votes = {};
    let role = null;
    let exchange = {};
    let hostSecret = null;

    let listeners = [];
    let exchangeStop = null;
    let guessStop = null;
    let watchedKey = '';
    let watchedGuess = '';
    let seen = new Set();
    let advancing = '';
    let resolvingGuess = '';
    let guessValue = null;

    let revealed = false;
    let pendingCategory = null;
    let pendingVote = null;
    let pendingGuess = null;
    let questionDraft = '';
    let answerDraft = '';
    let playerName = '';
    let joinCode = '';

    const inRoom = () => !!room;
    const isHost = () => !!uid && state.host === uid;
    const ids = () => Object.keys(members);

    const pname = id =>
        members[id]?.name ||
        hostSecret?.names?.[id] ||
        t('Player', 'لاعب');

    const path = (part = '') => F.ref(
        F.database,
        `rooms/${room}${part ? '/' + part : ''}`
    );

    function report(e) {
        game.error = e?.message || String(e);
        refresh();
    }

    async function connectOnline() {
        F = await import('../js/firebase.js');
        uid = await F.connect();
    }

    function listen(part, callback) {
        const code = room;

        return F.onValue(
            path(part),
            snap => {
                if (room === code) callback(snap.val());
            },
            e => {
                if (room === code) report(e);
            }
        );
    }

    function stopListeners() {
        for (const stop of listeners) stop();

        listeners = [];

        if (exchangeStop) exchangeStop();
        if (guessStop) guessStop();

        exchangeStop = null;
        guessStop = null;
        watchedKey = '';
        watchedGuess = '';
    }

    function resetRoom() {
        stopListeners();

        room = '';
        state = {};
        members = {};
        categoryVotes = {};
        votes = {};
        role = null;
        exchange = {};
        hostSecret = null;

        seen.clear();

        advancing = '';
        resolvingGuess = '';
        guessValue = null;
        revealed = false;

        pendingCategory = null;
        pendingVote = null;
        pendingGuess = null;

        questionDraft = '';
        answerDraft = '';

        game.selected = null;
    }

    /* Synchronized written messages */

    function syncExchange() {
        const key =
            state.phase === 'questions' &&
            state.writtenQuestions
                ? state.questionKey
                : '';

        if (key === watchedKey) return;

        if (exchangeStop) exchangeStop();

        exchangeStop = null;
        watchedKey = key;

        exchange = {};
        questionDraft = '';
        answerDraft = '';

        if (!key) return;

        exchangeStop = listen(
            `exchange/${key}`,
            value => {
                if (
                    watchedKey !== key ||
                    state.questionKey !== key ||
                    state.phase !== 'questions'
                ) return;

                exchange = value || {};

                for (const kind of ['question', 'answer']) {
                    const eventKey = `${key}/${kind}`;

                    if (
                        typeof exchange[kind] === 'string' &&
                        !seen.has(eventKey)
                    ) {
                        seen.add(eventKey);
                        notifySubmission(kind);
                    }
                }

                refresh();
                maybeAdvance();
            }
        );
    }

    /* Synchronized final guess */

    function syncGuess() {
        const key =
            state.phase === 'guess' &&
            (isHost() || state.accused === uid)
                ? `${state.round}/${state.accused}`
                : '';

        if (key === watchedGuess) return;

        if (guessStop) guessStop();

        guessStop = null;
        watchedGuess = key;
        guessValue = null;

        if (!key) return;

        guessStop = listen(
            `guesses/${state.accused}`,
            value => {
                if (watchedGuess !== key) return;

                guessValue = value;

                refresh();
                maybeResolveGuess();
            }
        );
    }

    function watchRoom() {
        stopListeners();

        listeners.push(listen('state', value => {
            if (!value) {
                resetRoom();

                game.page = 'home';

                game.error = t(
                    'The party has closed.',
                    'تم إغلاق الغرفة.'
                );

                refresh();
                return;
            }


            if (
                value.phase === "result" &&
                state.phase !== "result"
            ) {
                recordDiscovery(
                    value.category,
                    value.result?.secret,
                    onlineRoundKey(room, value)
                );

                playSound("victory");
            }


            if (
                state.phase !== value.phase ||
                state.round !== value.round
            ) {
                revealed = false;
                pendingVote = null;
                pendingCategory = null;
                pendingGuess = null;
            }

            if (state.round !== value.round) {
                seen.clear();
            }

            state = value;

            syncExchange();
            syncGuess();

            refresh();
            maybeAdvance();
            maybeResolveGuess();
        }));

        listeners.push(listen('players', v => {
            members = v || {};
            refresh();
        }));

        listeners.push(listen('categoryVotes', v => {
            categoryVotes = v || {};
            refresh();
        }));

        listeners.push(listen('votes', v => {
            if (votes[uid] && !v?.[uid]) {
                pendingVote = null;
            }

            votes = v || {};
            refresh();
        }));

        listeners.push(listen(`roles/${uid}`, v => {
            role = v;
            refresh();
        }));
    }

    /* Create a party */

    async function createRoom() {
        await connectOnline();

        const alphabet =
            'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

        let created = false;

        try {
            for (let i = 0; i < 5; i++) {
                room = Array.from(
                    crypto.getRandomValues(new Uint8Array(6)),
                    n => alphabet[n % alphabet.length]
                ).join('');

                const result = await F.runTransaction(
                    path('state'),

                    old => old ? undefined : {
                        version: '4.5',
                        host: uid,
                        language: game.language,
                        phase: 'lobby',
                        categoryVoting: false,
                        writtenQuestions: false,
                        round: 1,
                        categories: Object.keys(game.categories)
                    },

                    { applyLocally: false }
                );

                if (result.committed) {
                    state = result.snapshot.val();
                    created = true;
                    break;
                }
            }

            if (!created) {
                throw Error(t(
                    'Could not create room.',
                    'تعذر إنشاء الغرفة.'
                ));
            }

            await F.set(path(`players/${uid}`), {
                name: playerName.trim().slice(0, 24)
            });

            await F.onDisconnect(
                path(`players/${uid}`)
            ).remove();

            game.selected = null;
            game.page = 'party';

            watchRoom();

        } catch (e) {
            if (created) {
                try {
                    await F.remove(path());
                } catch {}
            }

            resetRoom();
            throw e;
        }
    }

    /* Join a party */

    async function joinRoom() {
        await connectOnline();

        room = joinCode.trim().toUpperCase();

        let joined = false;

        const previous = game.language;

        try {
            if (!/^[A-Z0-9]{6}$/.test(room)) {
                throw Error(t(
                    'Invalid party code.',
                    'رمز الغرفة غير صحيح.'
                ));
            }

            const info = (
                await F.get(path('state'))
            ).val();

            if (!info || info.phase !== 'lobby') {
                throw Error(t(
                    'Room not found or game already started.',
                    'الغرفة غير موجودة أو بدأت اللعبة.'
                ));
            }

            if (info.version !== '4.5') {
                throw Error(t(
                    'All players must use Imposer 4.5.',
                    'يجب أن يستخدم الجميع الإصدار 4.5.'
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
                await F.get(path('players'))
            ).val() || {};

            if (Object.keys(players).length > 20) {
                throw Error(t(
                    'Party is full.',
                    'الغرفة ممتلئة.'
                ));
            }

            await F.onDisconnect(
                path(`players/${uid}`)
            ).remove();

            state = info;
            game.selected = null;
            game.page = 'party';

            watchRoom();

        } catch (e) {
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

            if (game.language !== previous) {
                game.language = previous;

                try {
                    await loadCategories();
                } catch {}
            }

            throw e;
        }
    }

    const changeState = values =>
        F.update(path('state'), values);

    async function clearEntries(part) {
        const v = (
            await F.get(path(part))
        ).val() || {};

        const changes = Object.fromEntries(
            Object.keys(v).map(k => [k, null])
        );

        if (Object.keys(changes).length) {
            await F.update(path(part), changes);
        }
    }

    /* Party settings */

    function canOpenSettings() {
        return game.page === 'party' &&
            inRoom() &&
            isHost() &&
            state.phase === 'lobby';
    }

    function updateSettingsUI() {
        gear.hidden = !canOpenSettings();

        $('settingsLabel').textContent =
            t('Party', 'الغرفة');

        if (!canOpenSettings() && dialog.open) {
            dialog.close();
        }
    }

    function translatePartySettings() {
        dialog.dir = t('ltr', 'rtl');

        const labels = {
            settingsTitle:
                t('Party settings', 'إعدادات الغرفة'),

            categorySettingsTitle:
                t('Category selection', 'اختيار التصنيف'),

            hostModeTitle:
                t('Leader chooses', 'المضيف يختار'),

            hostModeDescription:
                t(
                    'The party leader selects the category.',
                    'يختار المضيف التصنيف.'
                ),

            voteModeTitle:
                t('Players vote', 'تصويت اللاعبين'),

            voteModeDescription:
                t(
                    'Players vote for their preferred category.',
                    'يصوت اللاعبون للتصنيف المفضل لديهم.'
                ),

            tieTitle:
                t('Leader breaks ties', 'المضيف يحسم التعادل'),

            tieDescription:
                t(
                    'The leader only votes to break category ties.',
                    'المضيف يصوت فقط عند تعادل التصنيفات.'
                ),

            writtenQuestionsTitle:
                t(
                    'Written questions and answers',
                    'الأسئلة والإجابات المكتوبة'
                ),

            writtenQuestionsDescription:
                t(
                    'Both players must submit their messages and confirm before continuing.',
                    'يجب أن يرسل اللاعبان رسائلهما ويؤكدا قبل المتابعة.'
                ),

            saveSettings:
                t('Save settings', 'حفظ الإعدادات')
        };

        for (const [id, text] of Object.entries(labels)) {
            $(id).textContent = text;
        }
    }

    function updateTieNotice() {
        $('tieNotice').hidden = dialog.querySelector(
            'input[name="categoryMode"]:checked'
        )?.value !== 'vote';
    }

    gear.onclick = () => {
        if (!canOpenSettings() || game.busy) return;

        translatePartySettings();

        dialog.querySelectorAll(
            'input[name="categoryMode"]'
        ).forEach(x => {
            x.checked = x.value === (
                state.categoryVoting ? 'vote' : 'host'
            );
        });

        $('writtenQuestions').checked =
            !!state.writtenQuestions;

        $('settingsError').textContent = '';

        updateTieNotice();

        if (!dialog.open) dialog.showModal();
    };

    dialog.querySelectorAll(
        'input[name="categoryMode"]'
    ).forEach(x => {
        x.addEventListener('change', updateTieNotice);
    });

    $('closeSettings').onclick = () => dialog.close();

    $('saveSettings').onclick = async () => {
        if (!canOpenSettings() || game.busy) return;

        const choice = dialog.querySelector(
            'input[name="categoryMode"]:checked'
        );

        if (!choice) return;

        game.busy = true;
        $('saveSettings').disabled = true;

        try {
            await changeState({
                categoryVoting: choice.value === 'vote',
                writtenQuestions: $('writtenQuestions').checked
            });

            dialog.close();

        } catch (e) {
            $('settingsError').textContent = e.message;

        } finally {
            game.busy = false;
            $('saveSettings').disabled = false;
            render();
        }
    };

    /* Start a round */

    async function beginOnline(category) {
        const players = shuffle(ids());
        const words = game.categories[category];

        if (players.length < 3 || players.length > 20) {
            throw Error(t(
                'Three to twenty players required.',
                'يجب وجود ٣ إلى ٢٠ لاعباً.'
            ));
        }

        if (!words || words.length < 5) {
            throw Error(t(
                'Invalid category.',
                'التصنيف غير صالح.'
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

        await clearEntries('votes');

        await Promise.all(
            players.map(id =>
                F.set(path(`roles/${id}`), {
                    imposer: id === spy,
                    word: id === spy ? '' : secret,
                    category,
                    round: state.round || 1
                })
            )
        );

        await changeState({
            phase: 'roles',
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
                'Waiting for category votes.',
                'بانتظار تصويت اللاعبين.'
            ));
        }

        const counts = keys.map(k =>
            eligible.filter(
                id => categoryVotes[id] === k
            ).length
        );

        const max = Math.max(...counts);

        const winners = keys.filter(
            (_, i) => counts[i] === max
        );

        if (winners.length === 1) {
            await beginOnline(winners[0]);

        } else {
            await changeState({
                phase: 'categoryTie',
                tied: winners
            });
        }
    }

    /* Question schedule */

    function turnData(index, round) {
        const pair = hostSecret?.questions[index];

        if (!pair) {
            throw Error(t(
                'Host round information unavailable.',
                'معلومات الجولة غير متاحة.'
            ));
        }

        return {
            phase: 'questions',
            asker: pair.asker,
            answerer: pair.answerer,
            questionIndex: index,
            questionTotal: hostSecret.questions.length,
            questionKey: `${round}_${index}`
        };
    }

    async function startQuestions() {
        await changeState(turnData(0, state.round));
    }

    const complete = () =>
        typeof exchange.question === 'string' &&
        typeof exchange.answer === 'string';

    const ready = id =>
        exchange.ready?.[id] === true;

    const pairMember = () =>
        uid === state.asker ||
        uid === state.answerer;

    /* BOTH players must confirm */

    async function maybeAdvance() {
        if (
            !isHost() ||
            state.phase !== 'questions' ||
            !state.writtenQuestions ||
            !complete() ||
            !ready(state.asker) ||
            !ready(state.answerer) ||
            !hostSecret
        ) return;

        const key = state.questionKey;
        const round = state.round;
        const index = state.questionIndex;
        const code = room;

        if (!key || advancing === key) return;

        advancing = key;

        try {
            const next =
                index + 1 < state.questionTotal
                    ? turnData(index + 1, round)
                    : {
                        phase: 'vote',
                        voteTie: false
                    };

            await F.runTransaction(
                path('state'),

                current =>
                    current &&
                    current.phase === 'questions' &&
                    current.questionKey === key &&
                    current.round === round
                        ? { ...current, ...next }
                        : undefined,

                { applyLocally: false }
            );

        } catch (e) {
            if (room === code) report(e);

        } finally {
            if (room === code && advancing === key) {
                advancing = '';
            }
        }
    }

    /* Submit question or answer */

    async function submitMessage(kind) {
        if (
            state.phase !== 'questions' ||
            !state.writtenQuestions ||
            uid !== (
                kind === 'question'
                    ? state.asker
                    : state.answerer
            ) ||
            exchange[kind] ||
            (kind === 'answer' && !exchange.question)
        ) return;

        const text = (
            kind === 'question'
                ? questionDraft
                : answerDraft
        ).trim().slice(0, 240);

        if (text) {
            await F.set(
                path(`exchange/${state.questionKey}/${kind}`),
                text
            );
        }
    }

    async function confirmReady() {
        if (
            state.phase !== 'questions' ||
            !state.writtenQuestions ||
            !pairMember() ||
            !complete() ||
            ready(uid)
        ) return;

        await F.set(
            path(`exchange/${state.questionKey}/ready/${uid}`),
            true
        );
    }

    /* Voting */

    async function startVoting() {
        await clearEntries('votes');

        await changeState({
            phase: 'vote',
            voteTie: false
        });
    }

    async function finishOnline(won, guess = null) {
        if (!hostSecret) {
            throw Error(t(
                'Host round information unavailable.',
                'معلومات الجولة غير متاحة.'
            ));
        }

        const r = {
            won,
            secret: hostSecret.secret,
            spy: hostSecret.spy,
            spyName: hostSecret.names[hostSecret.spy]
        };

        if (guess !== null) {
            r.guess = guess;
        }

        await changeState({
            phase: 'result',
            result: r
        });
    }

    async function resolveVotes() {
        if (!hostSecret) {
            throw Error('Host round information unavailable.');
        }

        const players = ids();

        if (
            players.length < 3 ||
            !players.every(id =>
                players.includes(votes[id]) &&
                votes[id] !== id
            )
        ) {
            throw Error(t(
                'Waiting for valid votes.',
                'بانتظار التصويت.'
            ));
        }

        if (!players.includes(hostSecret.spy)) {
            await finishOnline(false);
            return;
        }

        const counts = players.map(id =>
            players.filter(v => votes[v] === id).length
        );

        const max = Math.max(...counts);

        const winners = players.filter(
            (_, i) => counts[i] === max
        );

        if (winners.length !== 1) {
            pendingVote = null;

            await clearEntries('votes');

            await changeState({
                voteTie: true
            });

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
            phase: 'guess',
            choices,
            accused: hostSecret.spy
        });
    }

    /* Automatically resolve final guess */

    async function maybeResolveGuess() {
        if (
            !isHost() ||
            state.phase !== 'guess' ||
            !hostSecret ||
            typeof guessValue !== 'string' ||
            !state.choices?.includes(guessValue)
        ) return;

        const key = `${state.round}/${state.accused}`;
        const code = room;
        const guess = guessValue;

        if (resolvingGuess === key) return;

        resolvingGuess = key;

        try {
            await finishOnline(
                guess === hostSecret.secret,
                guess
            );

        } catch (e) {
            if (room === code) report(e);

        } finally {
            if (
                room === code &&
                resolvingGuess === key
            ) {
                resolvingGuess = '';
            }
        }
    }

    /* Return to lobby */

    async function returnToLobby() {
        const round = state.round;

        await changeState({
            phase: 'lobby',
            round: round + 1,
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

        await F.remove(path('exchange'));

        hostSecret = null;

        pendingCategory = null;
        pendingVote = null;
        pendingGuess = null;

        questionDraft = '';
        answerDraft = '';
    }

    async function leave() {
        if (room && F && uid) {
            const host = isHost();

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

            } catch (e) {
                watchRoom();
                throw e;
            }
        }

        resetRoom();

        if (dialog.open) dialog.close();
    }

    /* Online menu */

    function onlineMenu() {
        return `
            <h1>${t(
                'Play Online',
                'العب أونلاين'
            )}</h1>

            ${button(
                t('Create game', 'إنشاء لعبة'),
                'create'
            )}

            ${button(
                t('Join game', 'انضم إلى لعبة'),
                'join',
                'secondary'
            )}

            ${back('home')}
        `;
    }

    function connectionScreen() {
        return `
            <h1>${game.page === 'create'
                ? t('Create game', 'إنشاء لعبة')
                : t('Join game', 'انضم إلى لعبة')
            }</h1>

            <input id="playerName"
                   maxlength="24"
                   placeholder="${t('Your name', 'اسمك')}"
                   value="${esc(playerName)}">

            ${game.page === 'join' ? `
                <input id="joinCode"
                       maxlength="6"
                       dir="ltr"
                       placeholder="${t(
                           'Party code',
                           'رمز الغرفة'
                       )}"
                       value="${esc(joinCode)}">
            ` : ''}

            ${button(
                t('Continue', 'متابعة'),
                game.page === 'create'
                    ? 'createRoom'
                    : 'joinRoom'
            )}

            ${back('online')}
        `;
    }

    /* Lobby */

    function lobbyScreen() {
        const host = isHost();
        const keys = state.categories || [];

        return `
            <div class="room-code">
                <div class="label">
                    ${t('Party code', 'رمز الغرفة')}
                </div>

                <div class="code" dir="ltr">
                    ${esc(room)}
                </div>

                ${button(
                    t('Copy code', 'نسخ الرمز'),
                    'copy',
                    'secondary'
                )}
            </div>

            <h2>
                ${t('Players', 'اللاعبون')} · ${ids().length}/20
            </h2>

            ${ids().map(id => `
                <div class="player">
                    <span>${esc(pname(id))}</span>

                    ${id === state.host ? '👑' : ''}
                </div>
            `).join('')}

            <div class="mode-notice">
                ${state.categoryVoting
                    ? t(
                        'Category selection: Player voting',
                        'اختيار التصنيف: تصويت اللاعبين'
                    )
                    : t(
                        'Category selection: Leader chooses',
                        'اختيار التصنيف: المضيف يختار'
                    )
                }

                <br>

                ${state.writtenQuestions
                    ? t(
                        'Written questions and answers: On',
                        'الأسئلة والإجابات المكتوبة: مفعلة'
                    )
                    : t(
                        'Written questions and answers: Off',
                        'الأسئلة والإجابات المكتوبة: متوقفة'
                    )
                }
            </div>

            ${host ? `
                ${!state.categoryVoting
                    ? grid(
                        keys,
                        game.selected,
                        'select',
                        keys
                    )
                    : ''
                }

                ${button(
                    state.categoryVoting
                        ? t(
                            'Start category vote',
                            'ابدأ تصويت التصنيف'
                        )
                        : t(
                            'Start game',
                            'ابدأ اللعبة'
                        ),

                    'onlineStart',
                    '',

                    ids().length < 3 ||
                    ids().length > 20 ||
                    (
                        !state.categoryVoting &&
                        !keys.includes(game.selected)
                    )
                )}
            ` : `
                <p>${t(
                    'Waiting for leader...',
                    'بانتظار المضيف...'
                )}</p>
            `}
        `;
    }

    /* Category voting */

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
                'Vote for a category',
                'صوت للتصنيف'
            )}</h1>

            <p>
                ${submitted}/${eligible.length}
                ${t('votes submitted', 'صوت')}
            </p>

            ${isHost()
                ? `<p>${t(
                    'You can only vote if there is a tie.',
                    'يمكنك التصويت فقط عند التعادل.'
                )}</p>`

                : categoryVotes[uid]
                    ? '<div class="secret innocent">✓</div>'

                    : grid(
                        keys,
                        pendingCategory,
                        'categoryPick',
                        keys
                    ) + button(
                        t(
                            'Confirm vote',
                            'تأكيد التصويت'
                        ),
                        'categoryConfirm',
                        '',
                        !pendingCategory
                    )
            }

            ${isHost() ? button(
                t(
                    'Finish voting',
                    'إنهاء التصويت'
                ),
                'resolveCategory',
                '',
                submitted !== eligible.length
            ) : ''}
        `;
    }

    function categoryTieScreen() {
        return `
            <h1>${t(
                'Category tie!',
                'تعادل التصنيفات!'
            )}</h1>

            ${isHost()
                ? grid(
                    state.tied || [],
                    pendingCategory,
                    'tiePick',
                    state.categories || []
                ) + button(
                    t(
                        'Confirm winner',
                        'تأكيد الفائز'
                    ),
                    'tieConfirm',
                    '',
                    !pendingCategory
                )

                : `<p>${t(
                    'Waiting for the leader to break the tie.',
                    'بانتظار المضيف لحسم التعادل.'
                )}</p>`
            }
        `;
    }

    /* Private role reveal */

    const validRole = () =>
        role && role.round === state.round
            ? role
            : null;

    function roleScreen() {
        const r = validRole();

        return `
            ${turnPanel(
                t('YOUR ROLE', 'دورك'),
                pname(uid)
            )}

            ${revealed && r
                ? roleCard(
                    r.imposer,
                    r.word,
                    r.category
                )

                : '<div class="secret">🔒</div>' +
                    button(
                        t(
                            'Reveal role',
                            'اكشف دورك'
                        ),
                        'onlineReveal',
                        '',
                        !r
                    )
            }

            ${isHost() ? button(
                t(
                    'Start questions',
                    'ابدأ الأسئلة'
                ),
                'questions'
            ) : ''}
        `;
    }

    /* Written question and answer boxes */

    function messageBox(kind) {
        const q = kind === 'question';

        const id = q
            ? state.asker
            : state.answerer;

        const text = exchange[kind];

        const draft = q
            ? questionDraft
            : answerDraft;

        const label = q
            ? t('Question', 'السؤال')
            : t('Answer', 'الإجابة');

        const canWrite =
            uid === id &&
            (q || !!exchange.question);

        return `
            <div class="message45 message-${kind}">

                <div class="message-title">
                    ${esc(pname(id))} · ${label}
                </div>

                ${typeof text === 'string'
                    ? `<p dir="auto">${esc(text)}</p>`

                    : canWrite
                        ? `
                            <textarea id="${kind}Input"
                                      maxlength="240"
                                      dir="auto"
                                      placeholder="${q
                                          ? t(
                                              'Write your question...',
                                              'اكتب سؤالك...'
                                          )
                                          : t(
                                              'Write your answer...',
                                              'اكتب إجابتك...'
                                          )
                                      }">${esc(draft)}</textarea>

                            <div class="label"
                                 id="${kind}Count">

                                ${draft.length}/240

                            </div>

                            ${button(
                                q
                                    ? t(
                                        'Send question',
                                        'إرسال السؤال'
                                    )
                                    : t(
                                        'Send answer',
                                        'إرسال الإجابة'
                                    ),

                                q
                                    ? 'submitQuestion'
                                    : 'submitAnswer',

                                '',
                                !draft.trim()
                            )}
                        `

                        : `<p>${q
                            ? t(
                                'Waiting for the question...',
                                'بانتظار السؤال...'
                            )
                            : t(
                                'Waiting for the answer...',
                                'بانتظار الإجابة...'
                            )
                        }</p>`
                }
            </div>
        `;
    }

    /* Two-player confirmation panel */

    function readyPanel() {
        const done = complete();

        const count =
            Number(ready(state.asker)) +
            Number(ready(state.answerer));

        const rows = [
            state.asker,
            state.answerer
        ].map(id => `
            <div class="ready-row">

                <span>${esc(pname(id))}</span>

                <span class="ready-status
                             ${ready(id) ? 'done' : ''}">

                    ${ready(id)
                        ? t('✓ Ready', '✓ جاهز')
                        : t('Waiting', 'بانتظار التأكيد')
                    }

                </span>
            </div>
        `).join('');

        return `
            <div class="ready-panel">

                <strong>
                    ${t(
                        'Both players must confirm',
                        'يجب أن يؤكد اللاعبان'
                    )} · ${count}/2
                </strong>

                ${rows}

                ${pairMember() ? button(
                    ready(uid)
                        ? t(
                            '✓ Ready — waiting',
                            '✓ جاهز — بانتظار الآخر'
                        )
                        : t(
                            'Ready for next question',
                            'جاهز للسؤال التالي'
                        ),

                    'readyNext',
                    '',
                    !done || ready(uid)
                ) : ''}

                <p>${!done
                    ? t(
                        'Both messages are required before confirmation.',
                        'يجب إرسال السؤال والإجابة قبل التأكيد.'
                    )

                    : count === 2
                        ? t(
                            'Advancing automatically...',
                            'الانتقال تلقائياً...'
                        )
                        : t(
                            'Waiting for both players to confirm.',
                            'بانتظار تأكيد اللاعبين.'
                        )
                }</p>

            </div>
        `;
    }

    /* Main question screen */

    function questionScreen() {
        const r = validRole();

        const last =
            state.questionIndex >= state.questionTotal - 1;

        const asking = uid === state.asker;
        const answering = uid === state.answerer;

        const status = state.writtenQuestions
            ? {
                asker: exchange.question
                    ? t(
                        '✓ Question submitted',
                        '✓ تم إرسال السؤال'
                    )
                    : t(
                        'Waiting for question',
                        'بانتظار السؤال'
                    ),

                answerer: exchange.answer
                    ? t(
                        '✓ Answer submitted',
                        '✓ تم إرسال الإجابة'
                    )
                    : t(
                        'Waiting for answer',
                        'بانتظار الإجابة'
                    )
            }
            : {};

        return `
            ${questionPanel(
                pname(state.asker),
                pname(state.answerer),
                state.questionIndex || 0,
                state.questionTotal || 0,
                status
            )}

            ${asking || answering ? `
                <div class="mode-notice center">
                    ${asking
                        ? t(
                            'Your turn to ask.',
                            'دورك لتسأل.'
                        )
                        : t(
                            'Your turn to answer.',
                            'دورك لتجيب.'
                        )
                    }
                </div>
            ` : ''}

            ${state.writtenQuestions
                ? messageBox('question') +
                  messageBox('answer') +
                  readyPanel()
                : ''
            }

            ${button(
                revealed
                    ? t(
                        'Hide my role',
                        'إخفاء دوري'
                    )
                    : t(
                        'View my role',
                        'عرض دوري'
                    ),

                'showRole',
                'secondary',
                !r
            )}

            ${revealed && r
                ? roleCard(
                    r.imposer,
                    r.word,
                    r.category
                )
                : ''
            }

            ${isHost() && !state.writtenQuestions ? `
                ${!last ? button(
                    t(
                        'Next question',
                        'السؤال التالي'
                    ),
                    'nextQuestion'
                ) : ''}

                ${button(
                    last
                        ? t(
                            'Start voting',
                            'ابدأ التصويت'
                        )
                        : t(
                            'Start voting early',
                            'ابدأ التصويت مبكراً'
                        ),

                    'onlineVoting',
                    last ? '' : 'secondary'
                )}
            ` : ''}
        `;
    }

    /* Suspect voting screen */

    function voteScreen() {
        const eligible = ids().filter(
            id => id !== uid
        );

        const submitted = ids().filter(id =>
            ids().includes(votes[id]) &&
            votes[id] !== id
        ).length;

        return `
            ${turnPanel(
                t('YOUR VOTE', 'تصويتك'),
                pname(uid)
            )}

            <h2>${t(
                'Who is the Imposer?',
                'مين برا السالفة؟'
            )}</h2>

            ${state.voteTie ? `
                <div class="mode-notice">
                    ${t(
                        'Voting tie. Vote again.',
                        'تعادل في التصويت. صوتوا مجدداً.'
                    )}
                </div>
            ` : ''}

            ${votes[uid]
                ? '<div class="secret innocent">✓</div>'

                : eligible.map((id, i) => voteOption(
                    pname(id),
                    `suspect:${i}`,
                    pendingVote === id
                )).join('') + button(
                    t(
                        'Confirm vote',
                        'تأكيد التصويت'
                    ),
                    'voteConfirm',
                    '',
                    !eligible.includes(pendingVote)
                )
            }

            <p>
                ${submitted}/${ids().length}
                ${t('votes', 'أصوات')}
            </p>

            ${isHost() ? button(
                t(
                    'Reveal results',
                    'عرض النتائج'
                ),
                'resolveVotes',
                '',
                submitted !== ids().length ||
                ids().length < 3
            ) : ''}
        `;
    }

    /* Everyone sees the five final choices */

    function guessScreen() {
        const canGuess =
            state.accused === uid &&
            validRole()?.imposer &&
            !guessValue;

        return `
            ${turnPanel(
                t(
                    'THE IMPOSER — FINAL GUESS',
                    'برا السالفة — التخمين الأخير'
                ),
                pname(state.accused),
                true
            )}

            <h2>${t(
                'Guess the secret word',
                'خمن الكلمة السرية'
            )}</h2>

            ${(state.choices || []).map((w, i) =>
                canGuess

                    ? voteOption(
                        w,
                        `onlineGuess:${i}`,
                        pendingGuess === w
                    )

                    : `
                        <div class="guess-choice">
                            <span>${esc(w)}</span>
                        </div>
                    `
            ).join('')}

            ${canGuess
                ? button(
                    t(
                        'Confirm final guess',
                        'تأكيد التخمين الأخير'
                    ),
                    'confirmGuess',
                    '',
                    !state.choices?.includes(pendingGuess)
                )

                : `
                    <div class="mode-notice">
                        ${t(
                            'Waiting for the final guess...',
                            'بانتظار التخمين الأخير...'
                        )}
                    </div>
                `
            }
        `;
    }

    /* Synchronized results */

    function resultScreen() {
        const r = state.result || {};
        const choices = state.choices || [];

        return `
            <div class="center">

                <h1>${r.won
                    ? t(
                        'Imposer wins!',
                        'برا السالفة فاز!'
                    )
                    : t(
                        'Group wins!',
                        'المجموعة فازت!'
                    )
                }</h1>

                ${turnPanel(
                    t(
                        'THE IMPOSER',
                        'برا السالفة'
                    ),
                    r.spyName || pname(r.spy),
                    true
                )}

                ${typeof r.guess === 'string' ? `
                    <h2>${t(
                        'Final guess',
                        'التخمين الأخير'
                    )}</h2>

                    ${choices.map(w => `
                        <div class="guess-choice
                            ${w === r.secret
                                ? 'correct'
                                : w === r.guess
                                    ? 'incorrect'
                                    : ''
                            }">

                            <span>${esc(w)}</span>

                            <small>
                                ${w === r.secret
                                    ? t(
                                        '✓ Correct word',
                                        '✓ الكلمة الصحيحة'
                                    )
                                    : ''
                                }

                                ${w === r.guess
                                    ? (
                                        w === r.secret
                                            ? ' · '
                                            : ''
                                    ) + t(
                                        'Selected',
                                        'تم الاختيار'
                                    )
                                    : ''
                                }
                            </small>

                        </div>
                    `).join('')}
                ` : ''}

                <div class="secret innocent">
                    ${esc(r.secret)}
                </div>


                ${wordInformation(
                    state.category,
                    r.secret
                )}

                ${discoveryNotice(
                    state.category,
                    r.secret,
                    onlineRoundKey(room, state)
                )}


                ${isHost() ? button(
                    t(
                        'Return to lobby',
                        'العودة للغرفة'
                    ),
                    'lobby'
                ) : ''}

            </div>
        `;
    }

    /* Screen controller */

    function renderOnline() {
        if (game.page === 'online') {
            return onlineMenu();
        }

        if (
            game.page === 'create' ||
            game.page === 'join'
        ) {
            return connectionScreen();
        }

        if (game.page !== 'party') return '';

        const screens = {
            lobby: lobbyScreen,
            categoryVote: categoryVoteScreen,
            categoryTie: categoryTieScreen,
            roles: roleScreen,
            questions: questionScreen,
            vote: voteScreen,
            guess: guessScreen,
            result: resultScreen
        };

        let html = screens[state.phase]?.() || `
            <p>${t(
                'Loading party...',
                'جاري تحميل الغرفة...'
            )}</p>
        `;

        if (
            isHost() &&
            !['lobby', 'result'].includes(state.phase)
        ) {
            html += button(
                t(
                    'Cancel round',
                    'إلغاء الجولة'
                ),
                'cancelRound',
                'secondary'
            );
        }

        return html;
    }

    /* Input controls */

    function input(el) {
        if (el.id === 'playerName') {
            playerName = el.value;
        }

        if (el.id === 'joinCode') {
            joinCode = el.value.toUpperCase();
            el.value = joinCode;
        }

        for (const kind of ['question', 'answer']) {
            if (el.id === `${kind}Input`) {
                const v = el.value.slice(0, 240);

                if (kind === 'question') {
                    questionDraft = v;
                } else {
                    answerDraft = v;
                }

                const counter = $(`${kind}Count`);

                if (counter) {
                    counter.textContent = `${v.length}/240`;
                }

                const submit = document.querySelector(
                    `[data-action="${kind === 'question'
                        ? 'submitQuestion'
                        : 'submitAnswer'
                    }"]`
                );

                if (submit) {
                    submit.disabled = !v.trim();
                }
            }
        }
    }

    /* Button actions */

    async function action(command, index) {
        if (
            command === 'create' ||
            command === 'join'
        ) {
            game.page = command;
            return;
        }

        if (
            command === 'createRoom' ||
            command === 'joinRoom'
        ) {
            if (!playerName.trim()) {
                throw Error(t(
                    'Enter your name.',
                    'أدخل اسمك.'
                ));
            }

            if (command === 'createRoom') {
                await createRoom();
            } else {
                await joinRoom();
            }

            return;
        }

        if (!inRoom()) return;

        switch (command) {

            case 'copy':
                await navigator.clipboard.writeText(room);
                break;

            case 'select':
                if (
                    isHost() &&
                    state.phase === 'lobby'
                ) {
                    game.selected = state.categories[index];
                }
                break;

            case 'onlineStart':
                if (
                    isHost() &&
                    state.phase === 'lobby'
                ) {
                    if (
                        ids().length < 3 ||
                        ids().length > 20
                    ) {
                        throw Error(t(
                            'Three to twenty players required.',
                            'يجب وجود ٣ إلى ٢٠ لاعباً.'
                        ));
                    }

                    if (state.categoryVoting) {
                        await clearEntries('categoryVotes');

                        await changeState({
                            phase: 'categoryVote'
                        });

                    } else {
                        await beginOnline(game.selected);
                    }
                }
                break;

            case 'categoryPick':
                if (
                    !isHost() &&
                    state.phase === 'categoryVote'
                ) {
                    pendingCategory = state.categories[index];
                }
                break;

            case 'categoryConfirm':
                if (
                    !isHost() &&
                    state.phase === 'categoryVote' &&
                    !categoryVotes[uid] &&
                    state.categories.includes(pendingCategory)
                ) {
                    await F.set(
                        path(`categoryVotes/${uid}`),
                        pendingCategory
                    );
                }
                break;

            case 'resolveCategory':
                if (
                    isHost() &&
                    state.phase === 'categoryVote'
                ) {
                    await resolveCategory();
                }
                break;

            case 'tiePick':
                if (
                    isHost() &&
                    state.phase === 'categoryTie'
                ) {
                    pendingCategory = state.tied[index];
                }
                break;

            case 'tieConfirm':
                if (
                    isHost() &&
                    state.phase === 'categoryTie' &&
                    state.tied.includes(pendingCategory)
                ) {
                    await beginOnline(pendingCategory);
                }
                break;

            case 'onlineReveal':
                if (
                    state.phase === 'roles' &&
                    validRole()
                ) {
                    revealed = true;
                    flash(role.imposer);
                }
                break;

            case 'questions':
                if (
                    isHost() &&
                    state.phase === 'roles'
                ) {
                    await startQuestions();
                }
                break;

            case 'nextQuestion':
                if (
                    isHost() &&
                    state.phase === 'questions' &&
                    !state.writtenQuestions &&
                    state.questionIndex < state.questionTotal - 1
                ) {
                    await changeState(
                        turnData(
                            state.questionIndex + 1,
                            state.round
                        )
                    );
                }
                break;

            case 'submitQuestion':
                await submitMessage('question');
                break;

            case 'submitAnswer':
                await submitMessage('answer');
                break;

            case 'readyNext':
                await confirmReady();
                break;

            case 'showRole':
                if (
                    state.phase === 'questions' &&
                    validRole()
                ) {
                    revealed = !revealed;
                }
                break;

            case 'onlineVoting':
                if (
                    isHost() &&
                    state.phase === 'questions' &&
                    !state.writtenQuestions &&
                    confirmEarly(
                        state.questionIndex,
                        state.questionTotal
                    )
                ) {
                    await startVoting();
                }
                break;

            case 'suspect':
                if (state.phase === 'vote') {
                    pendingVote = ids().filter(
                        id => id !== uid
                    )[index];
                }
                break;

            case 'voteConfirm':
                if (
                    state.phase === 'vote' &&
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

            case 'resolveVotes':
                if (
                    isHost() &&
                    state.phase === 'vote'
                ) {
                    await resolveVotes();
                }
                break;

            case 'onlineGuess':
                if (
                    state.phase === 'guess' &&
                    state.accused === uid &&
                    validRole()?.imposer &&
                    !guessValue &&
                    state.choices?.[index] !== undefined
                ) {
                    pendingGuess = state.choices[index];
                }
                break;

            case 'confirmGuess':
                if (
                    state.phase === 'guess' &&
                    state.accused === uid &&
                    validRole()?.imposer &&
                    !guessValue &&
                    state.choices?.includes(pendingGuess)
                ) {
                    await F.set(
                        path(`guesses/${uid}`),
                        pendingGuess
                    );
                }
                break;

            case 'lobby':
                if (
                    isHost() &&
                    state.phase === 'result'
                ) {
                    await returnToLobby();
                }
                break;

            case 'cancelRound':
                if (
                    isHost() &&
                    confirm(t(
                        'Cancel this entire round and return to the lobby?',
                        'إلغاء الجولة بالكامل والعودة إلى الغرفة؟'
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
