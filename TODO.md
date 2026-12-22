# Sudokuapp: to do

## Bugs

- [ ] **Killer calculator in fog**: the calculator should not reveal the size of cages that are not fully shown. *(phone, 2026-12-17)*
- [x] **Gray areas missing**: the gray areas of this puzzle don't show: https://sudokupad.app/j2ew0t24cd. This akari puzzle also has no solution. *(phone, 2026-12-17)* Fixed 2026-12-22 (v31): f-puzzles cell colours (`cArray`) were not read; they draw now. Whether that settles "no solution" is untested.
- [ ] **Tinyurl link fails**: this link doesn't work: https://tinyurl.com/dds8x8cy *(phone, 2026-12-17)*
- [x] **Diamonds in puzzle 28**: puzzle 28 does not have diamonds separating cells, they are inside cells. *(phone, 2026-12-17)* Fixed 2026-12-22 (v31): a multi-cell f-puzzles shape is drawn once, at the centre of its cells.
- [x] **Calculator max too low**: sometimes we need a higher max for the sum (maybe also cells) in the calculator. For example with little killers (diagonal ones) I got a sum of 23 while my max is 21. *(phone, 2026-12-17)* Fixed 2026-12-22 (v31): with Repeats on, dragging goes up to the grid size in cells and largest digit × grid size in sum. Typing was never capped.

## Features

- [ ] **Show tiles by colour**: double-tapping an only-colour tile should show all tiles with that colour. *(phone, 2026-12-17)*
- [ ] **Share link from the library**: get the puzzle share link from existing puzzles. We need that. (I feel like even SudokuPad doesn't have this.) *(phone, 2026-12-17)*
- [ ] **Difficulty from Logic Masters**: can we find the difficulty of puzzles on Logic Masters? *(phone, 2026-12-17)*
