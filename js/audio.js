
import {
    preferences,
    subscribePreferences
} from "./settings.js?v=4.3";

const musicTracks = {

    detective: new URL(
        "../assets/music/sneaky-detective.mp3",
        import.meta.url
    ).href,

    undercover: new URL(
        "../assets/music/undercover.mp3",
        import.meta.url
    ).href,

    cafe: new URL(
        "../assets/music/suspicious-cafe.mp3",
        import.meta.url
    ).href,

    mission: new URL(
        "../assets/music/secret-mission.mp3",
        import.meta.url
    ).href

};

const soundEffects = {

    click: new URL(
        "../assets/sfx/click.mp3",
        import.meta.url
    ).href,

    innocent: new URL(
        "../assets/sfx/innocent.mp3",
        import.meta.url
    ).href,

    imposer: new URL(
        "../assets/sfx/imposer.mp3",
        import.meta.url
    ).href,

    victory: new URL(
        "../assets/sfx/victory.mp3",
        import.meta.url
    ).href

};

const music = new Audio();

music.loop = true;
music.preload = "none";

let currentTrack = null;
let unlocked = false;

const activeSounds = new Set();

async function updateMusic() {

    music.volume = preferences.musicVolume / 100;

    if (!preferences.musicEnabled) {

        music.pause();
        return;

    }

    const selected =
        musicTracks[preferences.musicTrack];

    if (!selected) return;

    if (currentTrack !== selected) {

        music.pause();

        music.src = selected;
        currentTrack = selected;

    }

    if (!unlocked || document.hidden) return;

    try {

        await music.play();

    } catch {

        // Missing audio or browser playback restrictions
        // must not interrupt gameplay.

    }
}

export function playSound(name) {

    if (
        !unlocked ||
        !preferences.sfxEnabled ||
        preferences.sfxVolume === 0 ||
        document.hidden
    ) return;

    const source = soundEffects[name];

    if (!source) return;

    const sound = new Audio(source);

    sound.volume = preferences.sfxVolume / 100;

    activeSounds.add(sound);

    const cleanup = () => {
        activeSounds.delete(sound);
    };

    sound.addEventListener("ended", cleanup, {
        once: true
    });

    sound.addEventListener("error", cleanup, {
        once: true
    });

    sound.play().catch(cleanup);
}

export function initializeAudio() {

    function unlockAudio() {

        unlocked = true;
        updateMusic();

    }

    document.addEventListener(
        "pointerdown",
        unlockAudio,
        { once: true }
    );

    document.addEventListener(
        "keydown",
        unlockAudio,
        { once: true }
    );

    document.addEventListener("click", event => {

        const button = event.target.closest("button");

        if (button && !button.disabled) {

            playSound("click");

        }

    });

    subscribePreferences(() => {

        updateMusic();

        activeSounds.forEach(sound => {

            if (!preferences.sfxEnabled) {

                sound.pause();
                activeSounds.delete(sound);

            } else {

                sound.volume =
                    preferences.sfxVolume / 100;

            }

        });

    });

    document.addEventListener(
        "visibilitychange",
        () => {

            if (document.hidden) {

                music.pause();

            } else {

                updateMusic();

            }

        }
    );
}

