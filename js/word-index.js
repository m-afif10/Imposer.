
const STORAGE_KEY = "imposerWordIndexV1";
const PAGE_SIZE = 30;

let context;
let dialog;
let storageError = false;

const localRoundIDs = new WeakMap();

let collection = {
    en: { words: {}, rounds: {} },
    ar: { words: {}, rounds: {} }
};

let selectedCategory = "";
let selectedFilter = "all";
let searchText = "";
let page = 0;
let visibleWords = [];

/* Storage */

function readCollection() {
    if (storageError) return collection;

    try {
        const raw = localStorage.getItem(STORAGE_KEY);

        if (raw) {
            const saved = JSON.parse(raw);

            for (const lang of ["en", "ar"]) {
                collection[lang] = {
                    words: saved[lang]?.words || {},
                    rounds: saved[lang]?.rounds || {}
                };
            }
        } else {
            collection = {
                en: { words: {}, rounds: {} },
                ar: { words: {}, rounds: {} }
            };
        }
    } catch {
        storageError = true;
    }

    return collection;
}

function saveCollection() {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(collection)
        );
    } catch {
        storageError = true;
    }
}

function currentLanguage() {
    return context.game.language === "ar"
        ? "ar"
        : "en";
}

function wordKey(category, word) {
    return JSON.stringify([category, word]);
}

function discoveryCount(category, word) {
    const lang = currentLanguage();

    const count =
        collection[lang].words[
            wordKey(category, word)
        ];

    return Number.isSafeInteger(count) && count > 0
        ? count
        : 0;
}

/* Unique round identification */

export function onlineRoundKey(room, state) {
    return "online:" + JSON.stringify([
        room,
        state.host,
        state.round
    ]);
}

function getRoundID(round) {
    if (typeof round === "string" && round) {
        return round;
    }

    if (round && typeof round === "object") {
        if (!localRoundIDs.has(round)) {
            const id = globalThis.crypto?.randomUUID
                ? crypto.randomUUID()
                : Date.now() + "-" + Math.random();

            localRoundIDs.set(
                round,
                "local:" + id
            );
        }

        return localRoundIDs.get(round);
    }

    return null;
}

/* Discover a completed round's secret word */

export function recordDiscovery(
    category,
    word,
    round
) {
    if (!context) return null;

    if (
        typeof category !== "string" ||
        typeof word !== "string" ||
        !context.game.categories[category]?.includes(word)
    ) return null;

    const roundID = getRoundID(round);

    if (!roundID) return null;

    readCollection();

    const lang = currentLanguage();
    const data = collection[lang];

    // Do not count the same completed round twice.

    if (Object.hasOwn(data.rounds, roundID)) {
        const previous = data.rounds[roundID];

        return previous.category === category &&
               previous.word === word
            ? previous
            : null;
    }

    const key = wordKey(category, word);
    const previousCount = discoveryCount(category, word);

    data.words[key] = previousCount + 1;

    const result = {
        category,
        word,
        isNew: previousCount === 0,
        count: previousCount + 1
    };

    data.rounds[roundID] = result;

    // Keep recent round records to limit storage size.
    // Discovery counts remain saved permanently
    // until the browser data is cleared.

    const roundIDs = Object.keys(data.rounds);

    if (roundIDs.length > 2000) {
        for (const id of roundIDs.slice(
            0,
            roundIDs.length - 2000
        )) {
            delete data.rounds[id];
        }
    }

    saveCollection();

    return result;
}

/* Collection calculations */

function getWords(category = "") {
    const entries = Object.entries(
        context.game.categories
    );

    return entries
        .filter(([name]) =>
            !category || category === name
        )
        .flatMap(([name, words]) =>
            words.map(word => ({
                category: name,
                word,
                count: discoveryCount(name, word)
            }))
        );
}

function getProgress(category = "") {
    const words = getWords(category);

    const discovered = words.filter(
        item => item.count > 0
    ).length;

    const total = words.length;

    return {
        discovered,
        total,
        remaining: total - discovered,
        percentage: total
            ? discovered / total * 100
            : 0
    };
}

/* New word discovery notification */

export function discoveryNotice(
    category,
    word,
    round
) {
    const result = recordDiscovery(
        category,
        word,
        round
    );

    if (!result?.isNew) return "";

    const { t, esc } = context;
    const progress = getProgress();

    return `
        <div class="wi-unlock">

            <div class="wi-unlock-icon">📖</div>

            <div class="wi-unlock-label">
                ${t(
                    "NEW WORD DISCOVERED!",
                    "تم اكتشاف كلمة جديدة!"
                )}
            </div>

            <div class="wi-unlock-word">
                ${esc(word)}
            </div>

            <div class="wi-unlock-category">
                ${esc(category)}
            </div>

            <div class="wi-unlock-gain">
                ${t(
                    "+1 discovered word",
                    "+١ كلمة مكتشفة"
                )}
            </div>

            <div class="wi-progress-track">
                <div class="wi-progress-fill"
                    style="width:${progress.percentage}%">
                </div>
            </div>

            <small>
                ${t("Collection", "المجموعة")}:
                ${progress.discovered}/${progress.total}
            </small>

        </div>
    `;
}

/* Main menu button */

export function wordIndexMenu() {
    if (!context) return "";

    readCollection();

    const { t } = context;
    const p = getProgress();

    return `
        <button class="wi-menu-button wide"
                data-word-index>

            <span class="wi-menu-icon">📖</span>

            <span class="wi-menu-content">
                <strong>
                    ${t("Word Index", "فهرس الكلمات")}
                </strong>

                <small>
                    ${p.discovered}/${p.total}
                    ${t(
                        "words discovered",
                        "كلمة مكتشفة"
                    )}
                </small>

                <span class="wi-progress-track">
                    <span class="wi-progress-fill"
                        style="width:${p.percentage}%">
                    </span>
                </span>
            </span>

            <span class="wi-menu-arrow">
                ${t("›", "‹")}
            </span>

        </button>
    `;
}

/* Progress panel */

function progressPanel() {
    const { t } = context;
    const p = getProgress(selectedCategory);

    const percentage =
        p.percentage === 100
            ? "100"
            : p.percentage.toFixed(1);

    return `
        <div class="wi-summary">

            <div class="wi-summary-top">

                <div>

                    <div class="wi-label">
                        ${t(
                            "COLLECTION PROGRESS",
                            "تقدم المجموعة"
                        )}
                    </div>

                    <div class="wi-total">
                        ${p.discovered}
                        <span>/ ${p.total}</span>
                    </div>

                </div>

                <div class="wi-ring"
                    style="--wi-percent:${p.percentage}%">

                    <div class="wi-ring-center">
                        ${percentage}%
                    </div>

                </div>

            </div>

            <div class="wi-progress-track">
                <div class="wi-progress-fill"
                    style="width:${p.percentage}%">
                </div>
            </div>

            <p>
                ${p.remaining}
                ${t(
                    "words remaining",
                    "كلمة متبقية"
                )}
            </p>

        </div>

        <div class="wi-stat-grid">

            <div class="wi-stat wi-stat-found">
                <span>✓</span>

                <strong>${p.discovered}</strong>

                <small>
                    ${t(
                        "Discovered",
                        "مكتشفة"
                    )}
                </small>
            </div>

            <div class="wi-stat wi-stat-locked">
                <span>🔒</span>

                <strong>${p.remaining}</strong>

                <small>
                    ${t(
                        "Undiscovered",
                        "غير مكتشفة"
                    )}
                </small>
            </div>

        </div>
    `;
}

/* Individual category progress */

function categoryProgress() {
    const {
        t,
        esc,
        categoryIcon
    } = context;

    return Object.keys(
        context.game.categories
    ).map(category => {
        const p = getProgress(category);

        return `
            <div class="wi-category-row">

                <div class="wi-category-icon">
                    ${categoryIcon(category)}
                </div>

                <div class="wi-category-content">

                    <div class="wi-category-heading">
                        <strong>
                            ${esc(category)}
                        </strong>

                        <span>
                            ${p.discovered}/${p.total}
                        </span>
                    </div>

                    <div class="wi-progress-track">
                        <div class="wi-progress-fill"
                            style="width:${p.percentage}%">
                        </div>
                    </div>

                </div>

            </div>
        `;
    }).join("");
}

/* Word cards */

function wordCard(item, index) {
    const { t, esc, categoryIcon } = context;

    if (!item.count) {
        return `
            <div class="wi-word-card wi-locked">

                <div class="wi-card-icon">🔒</div>

                <strong>???</strong>

                <small>
                    ${esc(item.category)}
                </small>

                <span class="wi-word-count">
                    ${t(
                        "Not discovered",
                        "غير مكتشفة"
                    )}
                </span>

            </div>
        `;
    }

    return `
        <button class="wi-word-card wi-discovered"
                data-wi-word="${index}">

            <div class="wi-card-top">

                <span class="wi-card-icon">
                    ${categoryIcon(item.category)}
                </span>

                <span class="wi-card-check">✓</span>

            </div>

            <strong>
                ${esc(item.word)}
            </strong>

            <small>
                ${esc(item.category)}
            </small>

            <span class="wi-word-count">
                ${t("Seen", "عدد مرات الظهور")}:
                ${item.count}
            </span>

        </button>
    `;
}

/* Search, filters and pagination */

function renderWords() {
    const { t } = context;

    const query = searchText
        .trim()
        .toLocaleLowerCase();

    const words = getWords(selectedCategory)
        .filter(item => {

            if (
                selectedFilter === "found" &&
                !item.count
            ) return false;

            if (
                selectedFilter === "locked" &&
                item.count
            ) return false;

            if (query) {
                return item.count > 0 &&
                    item.word
                        .toLocaleLowerCase()
                        .includes(query);
            }

            return true;
        })
        .sort((a, b) =>
            Number(b.count > 0) -
            Number(a.count > 0)
        );

    const pages = Math.max(
        1,
        Math.ceil(words.length / PAGE_SIZE)
    );

    page = Math.max(
        0,
        Math.min(page, pages - 1)
    );

    visibleWords = words.slice(
        page * PAGE_SIZE,
        (page + 1) * PAGE_SIZE
    );

    dialog.querySelector("#wiWords").innerHTML =
        visibleWords.length
            ? visibleWords.map(wordCard).join("")
            : `
                <p class="wi-empty">
                    ${t(
                        "No matching words.",
                        "لا توجد كلمات مطابقة."
                    )}
                </p>
            `;

    dialog.querySelector("#wiPagination").innerHTML =
        pages > 1
            ? `
                <button class="secondary"
                        data-wi="previous"
                        ${page === 0 ? "disabled" : ""}>
                    ${t("Previous", "السابق")}
                </button>

                <span>${page + 1}/${pages}</span>

                <button class="secondary"
                        data-wi="next"
                        ${page === pages - 1 ? "disabled" : ""}>
                    ${t("Next", "التالي")}
                </button>
            `
            : "";

    dialog.querySelectorAll(
        "[data-wi-filter]"
    ).forEach(button => {
        const active =
            button.dataset.wiFilter === selectedFilter;

        button.classList.toggle(
            "selected",
            active
        );

        button.setAttribute(
            "aria-pressed",
            String(active)
        );
    });
}

/* Selected word details */

function showWord(item) {
    if (!item?.count) return;

    const {
        t,
        esc,
        wordInformation
    } = context;

    const details = dialog.querySelector(
        "#wiDetails"
    );

    const information = wordInformation(
        item.category,
        item.word
    );

    details.innerHTML = `
        <div class="wi-detail-header">

            <h2>${esc(item.word)}</h2>

            <button class="close-settings"
                    data-wi="close-details"
                    aria-label="${t("Close", "إغلاق")}">
                ×
            </button>

        </div>

        <div class="wi-discovered-label">
            ✓ ${t("Discovered", "مكتشفة")}
        </div>

        <p>${esc(item.category)}</p>

        ${information || `
            <p>
                ${t(
                    "Dictionary meaning not available.",
                    "معنى الكلمة غير متوفر."
                )}
            </p>
        `}

        <div class="wi-detail-count">

            <span>
                ${t(
                    "Times discovered",
                    "عدد مرات الاكتشاف"
                )}
            </span>

            <strong>${item.count}</strong>

        </div>
    `;

    details.hidden = false;

    details.scrollIntoView({
        block: "nearest",
        behavior: "auto"
    });
}

/* Open the Word Index */

function openIndex() {
    if (
        context.game.page !== "home" ||
        context.game.busy ||
        dialog.open
    ) return;

    readCollection();

    const { t, esc, categoryIcon } = context;

    selectedCategory = "";
    selectedFilter = "all";
    searchText = "";
    page = 0;

    dialog.dir = currentLanguage() === "ar"
        ? "rtl"
        : "ltr";

    dialog.innerHTML = `
        <div class="settings-header">

            <div>
                <h2>
                    ${t(
                        "📖 Word Index",
                        "📖 فهرس الكلمات"
                    )}
                </h2>

                <small>
                    ${t(
                        "Discover. Collect. Complete.",
                        "اكتشف. اجمع. أكمل."
                    )}
                </small>
            </div>

            <button class="close-settings"
                    data-wi="close"
                    aria-label="${t("Close", "إغلاق")}">
                ×
            </button>

        </div>

        <div id="wiProgress">
            ${progressPanel()}
        </div>

        <p class="wi-storage-note">
            ${storageError
                ? t(
                    "Browser storage is unavailable. Progress may not be saved.",
                    "التخزين غير متاح. قد لا يتم حفظ تقدمك."
                )
                : t(
                    "Your collection is saved on this device.",
                    "يتم حفظ مجموعتك على هذا الجهاز."
                )
            }
        </p>

        <details class="wi-category-progress">

            <summary>
                ${t(
                    "Category progress",
                    "تقدم التصنيفات"
                )}
            </summary>

            <div id="wiCategoryProgress">
                ${categoryProgress()}
            </div>

        </details>

        <input id="wiSearch"
               type="search"
               autocomplete="off"
               aria-label="${t("Search", "بحث")}"
               placeholder="${t(
                   "Search discovered words...",
                   "ابحث عن الكلمات المكتشفة..."
               )}">

        <select id="wiCategory"
                aria-label="${t("Category", "التصنيف")}">

            <option value="">
                ${t(
                    "All categories",
                    "جميع التصنيفات"
                )}
            </option>

            ${Object.keys(
                context.game.categories
            ).map(category => `
                <option value="${esc(category)}">
                    ${categoryIcon(category)}
                    ${esc(category)}
                </option>
            `).join("")}

        </select>

        <div class="wi-filters">

            <button data-wi-filter="all">
                ${t("All", "الكل")}
            </button>

            <button data-wi-filter="found">
                ${t("Discovered", "مكتشفة")}
            </button>

            <button data-wi-filter="locked">
                ${t("Locked", "مقفلة")}
            </button>

        </div>

        <section id="wiDetails"
                 class="wi-details"
                 hidden>
        </section>

        <div id="wiWords"
             class="wi-word-grid">
        </div>

        <div id="wiPagination"
             class="wi-pagination">
        </div>

        <button class="wide secondary"
                data-wi="close">

            ${t(
                "Back to main menu",
                "العودة للقائمة الرئيسية"
            )}

        </button>
    `;

    renderWords();

    dialog.showModal();
}

/* Update collection display */

function refreshIndex() {
    if (!dialog.open) return;

    dialog.querySelector("#wiProgress").innerHTML =
        progressPanel();

    dialog.querySelector(
        "#wiCategoryProgress"
    ).innerHTML = categoryProgress();

    dialog.querySelector(
        "#wiDetails"
    ).hidden = true;

    renderWords();
}

/* Initialize once */

export function initializeWordIndex(options) {
    if (context) return;

    context = options;

    readCollection();

    const stylesheet = document.createElement("link");

    stylesheet.rel = "stylesheet";

    stylesheet.href = new URL(
        "../css/word-index.css?v=4.6",
        import.meta.url
    ).href;

    document.head.appendChild(stylesheet);

    dialog = document.createElement("dialog");

    dialog.id = "wordIndexDialog";
    dialog.className = "wi-dialog";

    dialog.setAttribute(
        "aria-label",
        "Word Index"
    );

    document.body.appendChild(dialog);

    document.addEventListener("click", event => {
        if (
            event.target.closest?.(
                "[data-word-index]"
            )
        ) {
            openIndex();
        }
    });

    dialog.addEventListener("input", event => {

        if (event.target.id === "wiSearch") {
            searchText = event.target.value;
            page = 0;

            dialog.querySelector(
                "#wiDetails"
            ).hidden = true;

            renderWords();
        }
    });

    dialog.addEventListener("change", event => {

        if (event.target.id === "wiCategory") {
            selectedCategory = event.target.value;
            page = 0;

            refreshIndex();
        }
    });

    dialog.addEventListener("click", event => {

        const button = event.target.closest("button");

        if (!button || button.disabled) return;

        const action = button.dataset.wi;

        if (action === "close") {
            dialog.close();
            return;
        }

        if (action === "close-details") {
            dialog.querySelector(
                "#wiDetails"
            ).hidden = true;

            return;
        }

        if (button.dataset.wiFilter) {
            selectedFilter =
                button.dataset.wiFilter;

            page = 0;

            dialog.querySelector(
                "#wiDetails"
            ).hidden = true;

            renderWords();
            return;
        }

        if (button.dataset.wiWord !== undefined) {
            const index = Number(
                button.dataset.wiWord
            );

            showWord(visibleWords[index]);
            return;
        }

        if (
            action === "previous" ||
            action === "next"
        ) {
            page += action === "next" ? 1 : -1;

            dialog.querySelector(
                "#wiDetails"
            ).hidden = true;

            renderWords();
        }
    });

    dialog.addEventListener("error", event => {
        if (event.target.matches?.(".word-photo")) {
            event.target.hidden = true;
        }
    }, true);

    dialog.addEventListener("close", () => {
        if (context.game.page === "home") {
            context.render();
        }
    });

    window.addEventListener("storage", event => {

        if (
            event.key === STORAGE_KEY ||
            event.key === null
        ) {
            readCollection();

            refreshIndex();

            if (context.game.page === "home") {
                context.render();
            }
        }
    });

    const footer = document.querySelector(
        "#app footer"
    );

    if (footer) {
        footer.textContent = "IMPOSER · 4.6";
    }
}
