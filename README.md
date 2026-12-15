# sudokuapp

Offline sudoku player. Paste f-puzzles or SudokuPad links while online; each puzzle is decoded and kept on the device with its progress (digits, corner and centre marks, colours).

- `public/` is the whole site: `index.html`, `app.js`, `lz-string.min.js` (lz-string 1.5.0, MIT), `sw.js`, manifest and icons.
- Bump `CACHE` in `public/sw.js` on every change.
- Icons are rendered from `tools/icon.html` with headless Edge.

Supported: f-puzzles links, `sudokupad.app/fpuzzles…` links, plain 81-digit grids. Not yet: SudokuPad's own `scl` links; short links need SudokuPad's server.
