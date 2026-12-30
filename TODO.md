# Sudokuapp: to do

## Bugs

- [x] **Share when deleting**: when deleting a puzzle, the share option should not show on the slider (Edit mode, red button); it stays on a normal swipe. *(phone, 2026-12-22)* Fixed 2026-12-30 (v35).
- [x] **Killer calculator in fog**: the calculator should not reveal the size of cages that are not fully shown. *(phone, 2026-12-17)* Fixed 2026-12-22 (v32): only lit cells pick a cage; the sum fills in once its cell is lit, the number of cells once the whole cage is.
- [x] **Gray areas missing**: the gray areas of this puzzle don't show: https://sudokupad.app/j2ew0t24cd. This akari puzzle also has no solution. *(phone, 2026-12-17)* Fixed 2026-12-22 (v31): f-puzzles cell colours (`cArray`) were not read; they draw now. Tommie confirmed it fully fixed 2026-12-22.
- [x] **Tinyurl link fails**: this link doesn't work: https://tinyurl.com/dds8x8cy *(phone, 2026-12-17)* Not fixed, by choice (2026-12-22): it redirects to an app.crackingthecryptic.com link, which the app doesn't read either. v34 lists the link types that work under the paste box and names a shortened link in its error.
- [x] **Diamonds in puzzle 28**: puzzle 28 does not have diamonds separating cells, they are inside cells. *(phone, 2026-12-17)* Fixed 2026-12-22 (v31): a multi-cell f-puzzles shape is drawn once, at the centre of its cells.
- [x] **Calculator max too low**: sometimes we need a higher max for the sum (maybe also cells) in the calculator. For example with little killers (diagonal ones) I got a sum of 23 while my max is 21. *(phone, 2026-12-17)* Fixed 2026-12-22 (v31): with Repeats on, dragging goes up to the grid size in cells and largest digit × grid size in sum. Typing was never capped.

## Features

- [ ] **Sort by finish date**: most recently solved first. Solves store their date (`st.at`) since v36 (2026-12-30); earlier solves have none.
- [x] **German whispers in SudokuPad links**: whisper lines are not captured, and these puzzles don't appear in the filtering. *(phone, 2026-12-27)* From the code (2026-12-30): f-puzzles links are tagged and checked. A SudokuPad link gets the Whispers filter tag only when its rules text contains "whisper", and its whisper lines have no conflict check. Done 2026-12-30 (v35): separate German, Dutch and Chinese whispers tags, by name or by the number in the rules, and a conflict check on coloured lines when the solution fits. Lines drawn as free curves get the tag but no check. Existing puzzles are re-tagged once in the background.
- [x] **Show tiles by colour**: double-tapping an only-colour tile should show all tiles with that colour. *(phone, 2026-12-17)* Done 2026-12-22 (v32): an empty cell with one colour selects every cell holding that colour; a cell with several colours does nothing.
- [x] **Share link from the library**: get the puzzle share link from existing puzzles. We need that. (I feel like even SudokuPad doesn't have this.) *(phone, 2026-12-17)* Done 2026-12-22 (v32): Share in a row's swipe actions sends the link the puzzle came from; a pasted grid gets a SudokuPad link.
- [x] **Difficulty from Logic Masters**: can we find the difficulty of puzzles on Logic Masters? *(phone, 2026-12-17)* Answered 2026-12-22: Logic Masters pages show a 1-5 level, but importing their pages was dropped as too much hassle. The puzzle data itself has no difficulty: a sample of 61 of the 1,398 Adventure puzzles holds only title, author, rules, solution and `source` (the Sudoku Maker version).
