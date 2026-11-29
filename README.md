
# Imposer

Current version: 4.3

Imposer is a multiplayer social deduction game
inspired by Barra Al Salfa (برا السالفة).

## Play

https://m-afif10.github.io/Imposer./

## Features

- Local multiplayer on one device.
- Online multiplayer with party codes.
- Support for 3–20 players.
- English and Arabic.
- Private roles.
- Category voting.
- Party settings.
- Personal settings.
- Background music.
- Music selection and volume controls.
- Sound effect controls.
- Dark mode.
- Visual effect controls.
- Automatically saved personal preferences.

## Repository structure

    Imposer/
    ├── assets/
    │   ├── music/
    │   │   ├── secret-mission.mp3
    │   │   ├── sneaky-detective.mp3
    │   │   ├── suspicious-cafe.mp3
    │   │   └── undercover.mp3
    │   └── sfx/
    │       ├── click.mp3
    │       ├── imposer.mp3
    │       ├── innocent.mp3
    │       └── victory.mp3
    ├── categories/
    │   ├── categories-ar.json
    │   └── categories-en.json
    ├── css/
    │   ├── dark_mode.css
    │   └── style.css
    ├── gamemodes/
    │   ├── local.js
    │   └── online.js
    ├── icons/
    ├── images/
    ├── js/
    │   ├── audio.js
    │   ├── firebase.js
    │   ├── game.js
    │   └── settings.js
    ├── index.html
    └── README.md

## Version history

### 4.0

- Online multiplayer.
- Party codes.
- Category voting.

### 4.1

- Colored category buttons.
- Party settings popup.
- Interface improvements.

### 4.2

- Separate local and online game engines.
- Improved code organization.
- Connection error handling.

### 4.3

- Organized repository folders.
- Permanent general settings button.
- Background music and audio controls.
- Dark mode.
- Visual effect controls.
- Saved personal preferences.
- Dark category colors.
- Improved voting interface.

## Default settings

- Music: Enabled.
- Music volume: 40%.
- Music track: Sneaky Detective.
- Sound effects: Enabled.
- Sound effect volume: 60%.
- Dark mode: Disabled.
- Visual effects: Enabled.

## Audio privacy

Different sounds must not reveal private player roles.

Role-specific audio files are reserved for future
features. The current game uses button and victory
sounds.

## Technologies

- HTML
- CSS
- JavaScript
- Firebase Realtime Database
- Firebase Anonymous Authentication
- GitHub Pages
- Browser localStorage

## Development guidelines

- Keep the existing folder structure.
- Preserve English and Arabic support.
- Separate local and online game mechanics.
- Personal settings must not affect other players.
- Each category must contain at least five unique words.
- Provide complete replacement files for major updates.
- Test both game modes before releasing a new version.

## Future updates

- Cumulative scoreboards.
- Host migration.
- Player reconnection.
- Prevention of repeated secret words.
- Additional categories.
- More audio tracks.

## Development status

Version 4.3 requires browser and multiplayer testing.

Audio files must contain valid audio data and must
be licensed for use in the game.
