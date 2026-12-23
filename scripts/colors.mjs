// Prints the average colour of the same patches in the reference and in a screenshot.
// Usage: node scripts/colors.mjs [screenshot.png]
import { execFileSync } from 'node:child_process';

const PATCHES = {
  'floor front': [640, 860], 'floor mid': [720, 800], 'floor right': [1010, 800], 'floor back': [1190, 440],
  'rug cream': [560, 650], 'sofa left': [650, 490], 'sofa back': [800, 392], 'armchair': [530, 525],
  'teal column': [1076, 250], cabinet: [480, 390], 'pm wall': [1020, 290], 'robot head L': [330, 710],
  'robot head R': [1270, 690], 'chair back': [420, 850], 'desk oak': [1290, 1005], sky: [180, 30],
};

function pixel(file, [x, y]) {
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `crop=12:12:${x - 6}:${y - 6},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [raw[0], raw[1], raw[2]];
}

const shot = process.argv[2] ?? 'docs/progress/02/default.png';
const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
for (const [name, at] of Object.entries(PATCHES)) {
  const a = pixel('docs/reference/office-reference.png', at);
  const b = pixel(shot, at);
  console.log(name.padEnd(14), 'ref', hex(a), ' app', hex(b), ' diff', b.map((v, i) => v - a[i]).join(','));
}
