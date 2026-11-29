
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
    "detective",
    "undercover",
    "cafe",
    "mission"
];

function loadPreferences() {

    try {

        const saved = JSON.parse(
            localStorage.getItem(STORAGE_KEY) || "{}"
        );

        const result = { ...defaults };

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
                    0,
                    Math.min(100, saved[key])
                );
            }

        }

        if (validTracks.includes(saved.musicTrack)) {
            result.musicTrack = saved.musicTrack;
        }

        return result;

    } catch {
        return { ...defaults };
    }
}

export const preferences = loadPreferences();

const listeners = new Set();

export function subscribePreferences(callback) {

    listeners.add(callback);

    return () => listeners.delete(callback);
}

function savePreferences() {

    try {

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(preferences)
        );

    } catch {
        console.warn("Could not save preferences.");
    }
}

export function applyPreferences() {

    document.documentElement.classList.toggle(
        "dark-mode",
        preferences.darkMode
    );

    document.documentElement.classList.toggle(
        "no-vfx",
        !preferences.vfxEnabled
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

function updatePreferences(key, value) {

    preferences[key] = value;

    savePreferences();
    applyPreferences();

    listeners.forEach(callback => {
        callback(preferences);
    });
}

export function translateSettings(language) {

    const dialog = document.getElementById(
        "generalDialog"
    );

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

    document.getElementById(
        "generalSettings"
    ).setAttribute(
        "aria-label",
        language === "ar"
            ? "الإعدادات العامة"
            : "General settings"
    );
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

        $("musicVolume").value =
            preferences.musicVolume;

        $("sfxVolume").value =
            preferences.sfxVolume;

        $("musicTrack").value =
            preferences.musicTrack;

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

            updatePreferences(
                key,
                event.target.checked
            );

            syncControls();

        });

    });

    ["musicVolume", "sfxVolume"].forEach(key => {

        $(key).addEventListener("input", event => {

            updatePreferences(
                key,
                Number(event.target.value)
            );

            syncControls();

        });

    });

    $("musicTrack").addEventListener(
        "change",
        event => {

            updatePreferences(
                "musicTrack",
                event.target.value
            );

        }
    );

    $("generalSettings").onclick = () => {

        syncControls();

        if (!dialog.open) {
            dialog.showModal();
        }

    };

    $("closeGeneral").onclick = () => dialog.close();

    $("doneGeneral").onclick = () => dialog.close();

    $("resetPreferences").onclick = () => {

        Object.assign(preferences, defaults);

        savePreferences();
        applyPreferences();
        syncControls();

        listeners.forEach(callback => {
            callback(preferences);
        });

    };

    dialog.addEventListener("click", event => {

        if (event.target !== dialog) return;

        const rect = dialog.getBoundingClientRect();

        if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        ) {
            dialog.close();
        }

    });

    applyPreferences();
    syncControls();
}

