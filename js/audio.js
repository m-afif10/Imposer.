
import {
    preferences,
    subscribePreferences
} from "./settings.js?v=4.4";

const asset = path => new URL(
    `../assets/${path}`, import.meta.url
).href;

const musicTracks = {
    detective: asset("music/sneaky-detective.mp3"),
    undercover: asset("music/undercover.mp3"),
    cafe: asset("music/suspicious-cafe.mp3"),
    mission: asset("music/secret-mission.mp3")
};

const soundEffects = {
    click: asset("sfx/click.mp3"),
    victory: asset("sfx/victory.mp3"),
    innocent: asset("sfx/innocent.mp3"),
    imposer: asset("sfx/imposer.mp3")
};

const music = new Audio();
music.loop = true;
music.preload = "none";

let unlocked = false;
let currentTrack = "";
let playPending = false;
let retryMusic = false;

const pools = {};

function makeSound(source) {
    const audio = new Audio(source);
    audio.preload = "auto";
    return audio;
}

function createPools() {
    pools.click = [
        makeSound(soundEffects.click),
        makeSound(soundEffects.click),
        makeSound(soundEffects.click)
    ];

    pools.victory = [
        makeSound(soundEffects.victory)
    ];
}

function syncMusicVolume() {
    music.volume = preferences.musicVolume / 100;
}

async function updateMusic() {
    syncMusicVolume();

    if (
        !unlocked ||
        !preferences.musicEnabled ||
        document.hidden
    ) {
        music.pause();
        return;
    }

    const source = musicTracks[preferences.musicTrack];

    if (!source) return;

    if (currentTrack !== source) {
        music.pause();
        music.src = source;
        currentTrack = source;
        retryMusic = false;
    }

    if (!music.paused || playPending) return;

    playPending = true;
    retryMusic = false;

    try {
        await music.play();
    } catch {
        retryMusic = true;
    } finally {
        playPending = false;
    }
}

export function playSound(name) {
    if (
        !unlocked ||
        !preferences.sfxEnabled ||
        preferences.sfxVolume === 0 ||
        document.hidden
    ) return;

    const pool = pools[name];

    if (!pool) return;

    const sound = pool.find(a => a.paused || a.ended)
        || pool[0];

    sound.pause();
    sound.currentTime = 0;
    sound.volume = preferences.sfxVolume / 100;

    sound.play().catch(() => {});
}

function updateSoundPreferences() {
    Object.values(pools).flat().forEach(sound => {
        sound.volume = preferences.sfxVolume / 100;

        if (!preferences.sfxEnabled) {
            sound.pause();
        }
    });
}

export function initializeAudio() {
    createPools();

    function activateAudio() {
        if (!unlocked) {
            unlocked = true;
            updateMusic();
        } else if (retryMusic) {
            updateMusic();
        }
    }

    document.addEventListener(
        "pointerdown", activateAudio, { passive: true }
    );

    document.addEventListener("keydown", activateAudio);

    document.addEventListener("click", event => {
        activateAudio();

        const button = event.target.closest?.("button");

        if (button && !button.disabled) {
            playSound("click");
        }
    }, true);

    subscribePreferences((prefs, key) => {
        if (key === "musicVolume") {
            syncMusicVolume();
        }

        if (
            key === "musicEnabled" ||
            key === "musicTrack" ||
            key === "reset"
        ) {
            updateMusic();
        }

        if (
            key === "sfxEnabled" ||
            key === "sfxVolume" ||
            key === "reset"
        ) {
            updateSoundPreferences();
        }
    });

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            music.pause();

            Object.values(pools).flat().forEach(
                sound => sound.pause()
            );
        } else {
            updateMusic();
        }
    });
}
