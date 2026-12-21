// First four moves per side from Wukong's sample opening book, plus their reflections:
// https://github.com/maksimKorzh/wukong-xiangqi/blob/9ef8db735e78ec640a64d50240698087b44c5294/opening_book_generator/opening_book.txt
const lines = [
  'h2e2 h9g7 h0g2 i9h9 c3c4 g6g5 b0c2 b9c7',
  'h2e2 b9c7 h0g2 h7f7 g3g4 h9g7 b2c2 i9h9',
  'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 g3g4 c6c5',
  'h2e2 h9g7 h0g2 g6g5 i0h0 i9h9 h0h6 b9c7',
  'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 b2d2 h7h3',
  'h2e2 b9c7 h0g2 c9e7 i0h0 h7g7 b0c2 h9i7',
  'h2e2 h9g7 h0g2 b9c7 i0h0 i9h9 c3c4 g6g5',
  'c3c4 c9e7 h2e2 h9g7 h0g2 g6g5 i0h0 h7h5',
  'g0e2 h7f7 h0g2 h9g7 g3g4 c6c5 b2c2 c9e7',
  'h2e2 h9g7 h0g2 i9h9 i0h0 g6g5 h0h6 b9c7',
  'g3g4 g6g5 g4g5 g9e7 b2e2 h9f8 h2g2 i9h9',
  'h0g2 g6g5 c3c4 h9g7 b0c2 i9i8 c0e2 c6c5',
  'h0g2 g6g5 c3c4 h9g7 b0c2 b9c7 c2d4 d9e8',
  'h2e2 b9c7 h0g2 h9g7 i0h0 i9h9 c3c4 g6g5',
].map(line => line.split(' '));

// Short continuations evaluated with Wukong at depth 4.
const additionalLines = [
  'h0g2 h7g7',
  'h0g2 h9g7',
  'h0g2 b9c7',
  'h2e2 b7c7',
  'h2e2 h7g7',
  'h2e2 h7c7',
  'c3c4 b7c7',
  'c3c4 h9g7',
  'c3c4 b9c7',
  'g0e2 b9c7',
  'g0e2 h9g7',
  'g0e2 c6c5',
  'g3g4 b7g7',
  'g3g4 h7g7',
  'g3g4 b9c7',
  'b2c2 h7g7',
  'b2c2 h7e7',
  'b2g2 b7c7',
  'b2g2 h7g7',
].map(line => line.split(' '));

function reflect(move: string): string {
  const files = 'abcdefghi';
  return files[8 - files.indexOf(move[0])] + move[1] +
    files[8 - files.indexOf(move[2])] + move[3];
}

const originalOpenings = [...lines, ...additionalLines];
const openings = [...originalOpenings, ...originalOpenings.map(line => line.map(reflect))];

export function openingMoves(history: readonly string[]): string[] {
  return [...new Set(openings.flatMap(line =>
    history.length < line.length && history.every((move, i) => line[i] === move)
      ? [line[history.length]] : []))];
}
