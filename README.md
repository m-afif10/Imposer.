
# Imposer — Version 4.5

Play: https://m-afif10.github.io/Imposer./

Imposer is a social deduction game inspired by
Barra Al Salfa (برا السالفة).

## Features

- Local and online multiplayer.
- Support for 3–20 players.
- English and Arabic.
- Private roles and secret words.
- Online parties with room codes.
- Category voting.
- Complete question rotations.
- Written online questions and answers.
- Double-confirmation question advancement.
- Synchronized submission notifications.
- Colored player turn panels.
- Outlined voting buttons.
- Shared final guessing screen.
- Automatic final guess resolution.
- Background music and sound effects.
- Dark mode.
- Visual effect controls.
- Automatically saved preferences.
- Optional dictionary meanings and word photos.

## Repository structure

    Imposer/
    ├── assets/
    │   ├── music/
    │   │   ├── sneaky-detective.mp3
    │   │   ├── undercover.mp3
    │   │   ├── suspicious-cafe.mp3
    │   │   └── secret-mission.mp3
    │   └── sfx/
    │       ├── click.mp3
    │       ├── innocent.mp3
    │       ├── imposer.mp3
    │       ├── victory.mp3
    │       ├── question.mp3
    │       └── answer.mp3
    ├── categories/
    │   ├── categories-en.json
    │   ├── categories-ar.json
    │   ├── dictionary-en.json
    │   └── dictionary-ar.json
    ├── css/
    │   ├── style.css
    │   ├── dark_mode.css
    │   └── upgrade45.css
    ├── gamemodes/
    │   ├── local.js
    │   └── online.js
    ├── icons/
    ├── images/
    │   └── words/ (optional)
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
- Private roles.

### 4.1

- Colored category buttons.
- Party settings.
- Interface improvements.

### 4.2

- Separate local and online game engines.
- Improved code organization.

### 4.3

- General settings.
- Background music.
- Sound effects.
- Dark mode.
- VFX controls.
- Saved preferences.
- Organized folders.

### 4.4

- Performance improvements.
- Complete question rotations.
- Written online questions.
- Emphasized player names.
- Outlined voting buttons.
- Local vote confirmation.
- Dictionary and word photo support.
- Host round cancellation.

### 4.5

- Written question and answer boxes.
- Purple question notifications.
- Blue answer notifications.
- Two new notification sounds.
- Double-confirmation system.
- Automatic question advancement.
- Improved player colors.
- Shared final guessing screen.
- Automatic final guess resolution.
- Synchronized result highlights.
- Updated Firebase security rules.

## Written question system

Written communication is optional in online parties.

1. The asking player submits a question.
2. All players receive the question.
3. The answering player submits an answer.
4. All players receive the answer.
5. Both participating players confirm readiness.
6. The game advances automatically.

Both players must confirm.

The host cannot skip incomplete written turns
through the normal game controls.

The final question pair leads automatically to voting.

The host must remain connected for automatic advancement.

## Interface colors

- Purple: Asking player.
- Blue: Answering player.
- Gold: Voting.
- Neutral: Device handover.
- Green: Innocent roles and correct words.
- Red: Imposer roles and incorrect guesses.

All colors support dark mode.

## Final guessing system

All online players see the same five possible words.

Only the Imposer can select and confirm a guess.

The host's client automatically calculates the result.

All players see the selected word, correct word
and winning team.

## Dictionary system

Dictionary meanings and photos are optional.

English entries are stored in dictionary-en.json.

Arabic entries are stored in dictionary-ar.json.

Example:

    {
        "Food": {
            "Pizza": {
                "meaning": "A flat bread with toppings.",
                "image": "images/words/pizza.jpg"
            }
        }
    }

Existing categories and words remain unchanged.

Photos must be stored in images/words/.

Missing entries do not create empty dictionary cards.

Private dictionary information is not displayed
to the Imposer during role reveals.

## Technologies

- HTML
- CSS
- JavaScript
- Firebase Realtime Database
- Firebase Anonymous Authentication
- GitHub Pages
- Browser localStorage

## Future updates

- Expanded dictionary content.
- Word photos.
- Cumulative scoreboard.
- Host migration.
- Automatic reconnection.
- Word repetition prevention.
- Additional categories.
- Stronger anti-cheat protection.
- Private online voting.

## Known limitations

Version 4.5 requires live multiplayer testing.

The host must remain connected.

Automatic reconnection and host migration are
not implemented.

Browser autoplay restrictions can affect audio.

The host can cancel the entire round when
a player disconnects.

This is a trusted-host game, not a fully
cheat-proof system.

## Development guidelines

- Preserve all existing features.
- Maintain English and Arabic support.
- Maintain mobile compatibility.
- Maintain dark mode compatibility.
- Preserve independent player preferences.
- Keep local and online logic separate.
- Test Firebase rules before release.
- Provide complete replacement files.
