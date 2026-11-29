
const STORAGE_KEY = "imposerPreferences";

const defaults = {
    musicEnabled: true,
    musicVolume: 40,
    musicTrack: "detective",
    sfxEnabled: true,
    sfxVolume: 60,
    darkMode: false,
    vfxEnabled: true
};

const validTracks = [
    "detective", "undercover", "cafe", "mission"
];

function loadPreferences() {
    const result = { ...defaults };

    try {
        const saved = JSON.parse(
            localStorage.getItem(STORAGE_KEY) || "{}"
        );

        for (const key of Object.keys(defaults)) {
            if (
                typeof defaults[key] === "boolean" &&
                typeof saved[key] === "boolean"
            ) {
                result[key] = saved[key];
            }

            if (
                typeof defaults[key] === "number" &&
                Number.isFinite(saved[key])
            ) {
                result[key] = Math.max(
                    0, Math.min(100, saved[key])
                );
            }
        }

        if (validTracks.includes(saved.musicTrack)) {
            result.musicTrack = saved.musicTrack;
        }
    } catch {}

    return result;
}

export const preferences = loadPreferences();

const listeners = new Set();
let saveTimer;

export function subscribePreferences(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
}

function saveNow() {
    clearTimeout(saveTimer);

    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(preferences)
        );
    } catch {}
}

function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 180);
}

export function applyPreferences() {
    const root = document.documentElement;

    root.classList.toggle(
        "dark-mode", preferences.darkMode
    );

    root.classList.toggle(
        "no-vfx", !preferences.vfxEnabled
    );

    const theme = document.querySelector(
        'meta[name="theme-color"]'
    );

    if (theme) {
        theme.content = preferences.darkMode
            ? "#15121e"
            : "#ffffff";
    }
}

function notify(key) {
    listeners.forEach(callback => {
        callback(preferences, key);
    });
}

function updatePreferences(key, value) {
    if (preferences[key] === value) return;

    preferences[key] = value;

    if (key === "darkMode" || key === "vfxEnabled") {
        applyPreferences();
    }

    scheduleSave();
    notify(key);
}

let lastLanguage;

export function translateSettings(language) {
    if (lastLanguage === language) return;

    lastLanguage = language;

    const dialog = document.getElementById("generalDialog");

    dialog.dir = language === "ar" ? "rtl" : "ltr";

    dialog.querySelectorAll("[data-en]").forEach(el => {
        el.textContent = language === "ar"
            ? el.dataset.ar
            : el.dataset.en;
    });

    document.getElementById(
        "generalSettingsLabel"
    ).textContent = language === "ar"
        ? "الإعدادات"
        : "Settings";
}

export function initializeSettings() {
    const $ = id => document.getElementById(id);
    const dialog = $("generalDialog");

    const toggles = [
        "musicEnabled",
        "sfxEnabled",
        "darkMode",
        "vfxEnabled"
    ];

    function syncControls() {
        toggles.forEach(key => {
            $(key).checked = preferences[key];
        });

        $("musicVolume").value = preferences.musicVolume;
        $("sfxVolume").value = preferences.sfxVolume;
        $("musicTrack").value = preferences.musicTrack;

        $("musicVolumeValue").textContent =
            `${preferences.musicVolume}%`;

        $("sfxVolumeValue").textContent =
            `${preferences.sfxVolume}%`;

        $("musicVolume").disabled =
            !preferences.musicEnabled;

        $("musicTrack").disabled =
            !preferences.musicEnabled;

        $("sfxVolume").disabled =
            !preferences.sfxEnabled;
    }

    toggles.forEach(key => {
        $(key).addEventListener("change", event => {
            updatePreferences(key, event.target.checked);
            syncControls();
        });
    });

    ["musicVolume", "sfxVolume"].forEach(key => {
        $(key).addEventListener("input", event => {
            const value = Number(event.target.value);

            updatePreferences(key, value);

            $(`${key}Value`).textContent = `${value}%`;
        });
    });

    $("musicTrack").addEventListener("change", event => {
        updatePreferences("musicTrack", event.target.value);
    });

    $("generalSettings").onclick = () => {
        syncControls();
        if (!dialog.open) dialog.showModal();
    };

    $("closeGeneral").onclick = () => dialog.close();
    $("doneGeneral").onclick = () => dialog.close();

    $("resetPreferences").onclick = () => {
        Object.assign(preferences, defaults);
        saveNow();
        applyPreferences();
        syncControls();
        notify("reset");
    };

    dialog.addEventListener("close", saveNow);

    dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;

        const r = dialog.getBoundingClientRect();

        if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
        ) {
            dialog.close();
        }
    });

    window.addEventListener("pagehide", saveNow);

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) saveNow();
    });

    applyPreferences();
    syncControls();
}
