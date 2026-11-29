
# Imposer

Current version: 4.4

Imposer is a multiplayer social deduction game inspired
by Barra Al Salfa (برا السالفة).

## Play

https://m-afif10.github.io/Imposer./

## Features

- Local and online multiplayer.
- Support for 3–20 players.
- English and Arabic.
- Private roles and secret words.
- Online parties with room codes.
- Optional category voting.
- Complete question rotations.
- Optional written online questions.
- Outlined voting buttons.
- Vote confirmation.
- Dictionary meanings and optional word photos.
- Background music and sound effects.
- Dark mode and visual effect controls.
- Automatically saved personal settings.

## Repository structure

    Imposer/
    ├── assets/
    │   ├── music/
    │   └── sfx/
    ├── categories/
    │   ├── categories-ar.json
    │   ├── categories-en.json
    │   ├── dictionary-ar.json
    │   └── dictionary-en.json
    ├── css/
    │   ├── dark_mode.css
    │   └── style.css
    ├── gamemodes/
    │   ├── local.js
    │   └── online.js
    ├── icons/
    ├── images/
    │   └── words/ (optional future photos)
    ├── js/
    │   ├── audio.js
    │   ├── firebase.js
    │   ├── game.js
    │   └── settings.js
    ├── index.html
    └── README.md

## Version history

### 4.0

- Online multiplayer and parties.
- Category voting.
- Private roles.

### 4.1

- Colored category buttons.
- Party settings popup.
- Interface improvements.

### 4.2

- Separate local and online game engines.
- Improved code organization.

### 4.3

- Organized repository folders.
- General settings.
- Background music and sound effects.
- Dark mode.
- VFX controls.
- Saved personal preferences.

### 4.4

- Removed expensive popup background blur.
- Reusable audio objects.
- Optimized preference saving.
- Reduced unnecessary screen rendering.
- Complete question rotations.
- Synchronized online question turns.
- Optional written questions.
- Emphasized player names.
- Outlined voting buttons.
- Local vote confirmation.
- Optional dictionary meanings and word photos.
- Updated Firebase security rules.
- Host round cancellation.

## Question system

Each player asks every other player exactly once
during a complete question rotation.

Total questions = players × (players - 1).

Players never ask themselves.

The host can advance online question turns.
Early voting is available with confirmation.

Written questions are optional and disabled by default.

Only the current asking player can submit a question.
Written questions have a maximum of 240 characters.

## Dictionary system

Definitions and photos are optional.

Dictionary files are separate from category files.

Dictionary entries are organized by category and word.
Entries can contain a meaning and an image path.

Example:

    {
        "Food": {
            "Pizza": {
                "meaning": "A flat bread with toppings.",
                "image": "images/words/pizza.jpg"
            }
        }
    }

Images must be stored in images/words/.

Missing entries do not create empty dictionary cards.

Dictionary information is not shown to the Imposer
during private role reveals.

## Technologies

- HTML
- CSS
- JavaScript
- Firebase Realtime Database
- Firebase Anonymous Authentication
- GitHub Pages
- Browser localStorage

## Future updates

- Cumulative scoreboard.
- Host migration.
- Player reconnection.
- Prevention of repeated secret words.
- Additional categories.
- Expanded dictionary content and photos.

## Development guidelines

- Preserve the existing folder structure.
- Preserve Arabic and English support.
- Keep local and online mechanics separate.
- Keep personal settings independent for each player.
- Maintain Firebase security rules.
- Never reveal private roles through sound effects.
- Provide complete replacement files for major updates.
- Test both game modes before releasing updates.

## Development status

Version 4.4 requires browser and multiplayer testing.
Firebase rules must be compatible with version 4.4.
All players should use the same game version.
