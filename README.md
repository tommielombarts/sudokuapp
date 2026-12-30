# sudokuapp

Offline sudoku player. Paste f-puzzles or SudokuPad links while online; each puzzle is decoded and kept on the device with its progress (digits, corner and centre marks, colours).

- `public/` is the whole site: `index.html`, `app.js`, `lz-string.min.js` (lz-string 1.5.0, MIT), `sw.js`, `adventure.txt` (the Sudoku Adventure links, no puzzle data), `lengths.js` (solve video lengths, the source of the difficulty level), manifest and icons.
- `functions/api/puzzle/` proxies SudokuPad's puzzle API, which only allows its own site.
- Puzzle data is kept in IndexedDB; localStorage holds the index (`sp_idx`) and each puzzle's progress (`sp_s_<id>`).
- Bump `CACHE` in `public/sw.js` on every change.
- Icons are rendered from `tools/icon.html` with headless Edge.

Supported: SudokuPad short links (fetched through the proxy, then kept offline), `sudokupad.app/fpuzzles…` and `scl…` links, f-puzzles links, plain 81-digit grids. Rule checks fit themselves to each puzzle's solution: a check that the solution breaks is switched off for that puzzle. Puzzles that need fog of war, line drawing, shading, region drawing or the digit 0 get a "Needs SudokuPad" badge.
