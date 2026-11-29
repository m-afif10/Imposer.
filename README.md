
# Imposer

**Current version: 4.2**

Imposer is a multiplayer social deduction game inspired by Barra Al Salfa (برا السالفة).

## Play the Game

https://m-afif10.github.io/Imposer./

## Game Modes

- Play Locally: Multiple players use the same device.
- Play Online: Players join a party using a room code.
- Supports 3–20 players.
- Supports English and Arabic.

## How to Play

1. Select a category.
2. Each player receives a private role.
3. Everyone receives the secret word except the Imposer.
4. Players ask each other questions.
5. Players vote to identify the Imposer.
6. If caught, the Imposer gets one chance to guess the secret word.

## File Structure

| File | Purpose |
|---|---|
| index.html | Website structure |
| style.css | Interface, colors and animations |
| game.js | Navigation and shared functions |
| local.js | Local game mechanics |
| online.js | Multiplayer and party mechanics |
| firebase.js | Firebase connection and authentication |
| categories-en.json | English categories |
| categories-ar.json | Arabic categories |
| README.md | Project documentation |

## Technologies

- HTML
- CSS
- JavaScript
- Firebase Realtime Database
- Firebase Anonymous Authentication
- GitHub Pages

## Version History

### 4.0
- Online multiplayer.
- Party system and room codes.
- Category voting.
- Private role assignment.

### 4.1
- Colored category buttons.
- Party settings popup.
- Improved interface.

### 4.2
- Separated local and online game logic.
- Improved code organization.
- Improved error handling.

## Planned Features

- Cumulative scoreboard.
- Host migration.
- Player reconnection.
- Prevention of repeated secret words.
- Further interface improvements.

## Development Status

Imposer is under active development.
Version 4.2 requires full multiplayer testing.

## Development Guidelines

- Preserve English and Arabic language support.
- Keep local and online game logic separate.
- Maintain compatibility with Firebase.
- Each category must contain at least five unique words.
- Provide complete replacement files for major updates.
- Test both game modes before releasing a new version.
