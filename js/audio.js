
import {
    preferences,
    subscribePreferences
} from './settings.js?v=4.5';

const asset = p => new URL(
    `../assets/${p}`, import.meta.url
).href;

const tracks = {
    detective: 'sneaky-detective',
    undercover: 'undercover',
    cafe: 'suspicious-cafe',
    mission: 'secret-mission'
};

const music = new Audio();

music.loop = true;
music.preload = 'none';

const pools = {};

let unlocked = false;
let current = '';
let pending = false;
let retry = false;

function makeSound(name) {
    const a = new Audio(asset(`sfx/${name}.mp3`));
    a.preload = 'auto';
    return a;
}

async function syncMusic() {
    music.volume = preferences.musicVolume / 100;

    if (
        !unlocked ||
        !preferences.musicEnabled ||
        document.hidden
    ) {
        music.pause();
        return;
    }

    const track = tracks[preferences.musicTrack];

    if (!track) return;

    if (current !== track) {
        music.pause();
        current = track;
        music.src = asset(`music/${track}.mp3`);
        retry = false;
    }

    if (!music.paused || pending) return;

    pending = true;

    try {
        await music.play();
        retry = false;
    } catch {
        retry = true;
    } finally {
        pending = false;
    }
}

export function playSound(name) {
    if (
        !unlocked ||
        !preferences.sfxEnabled ||
        !preferences.sfxVolume ||
        document.hidden
    ) return;

    const pool = pools[name];

    if (!pool) return;

    const sound = pool.find(
        a => a.paused || a.ended
    ) || pool[0];

    sound.pause();
    sound.currentTime = 0;
    sound.volume = preferences.sfxVolume / 100;

    sound.play().catch(() => {});
}

export function initializeAudio() {
    for (const n of [
        'click',
        'victory',
        'question',
        'answer'
    ]) {
        pools[n] = Array.from(
            { length: n === 'click' ? 3 : 1 },
            () => makeSound(n)
        );
    }

    function activate() {
        if (!unlocked || retry) {
            unlocked = true;
            syncMusic();
        }
    }

    document.addEventListener(
        'pointerdown', activate, { passive: true }
    );

    document.addEventListener('keydown', activate);

    document.addEventListener('click', e => {
        activate();

        const b = e.target.closest?.('button');

        if (b && !b.disabled) {
            playSound('click');
        }
    }, true);

    subscribePreferences((p, key) => {
        if (key === 'musicVolume') {
            music.volume = p.musicVolume / 100;
        }

        if ([
            'musicEnabled',
            'musicTrack',
            'reset'
        ].includes(key)) {
            syncMusic();
        }

        if ([
            'sfxEnabled',
            'sfxVolume',
            'reset'
        ].includes(key)) {
            for (const a of Object.values(pools).flat()) {
                a.volume = p.sfxVolume / 100;

                if (!p.sfxEnabled) {
                    a.pause();
                }
            }
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            music.pause();

            for (const a of Object.values(pools).flat()) {
                a.pause();
            }
        } else {
            syncMusic();
        }
    });
}
