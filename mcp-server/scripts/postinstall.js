import readline from 'readline';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const SEQUENCE = [
  { type: 'divider' },
  {
    type: 'bar',
    labels: ['Scanning…', 'Analysing…', 'Detecting…', 'Profiling…'],
    icons: ['✦', '◆', '✶', '❋', '✸'],
    duration: 3000,
    tokenTarget: 0.6, // shows "0.6k" counter
    showPercent: true,
  },
  {
    type: 'lines',
    lines: ['New Role Detected', 'New Team Detected', 'New Challenges'],
  },
  { type: 'divider' },
  {
    type: 'bar',
    labels: ['Booting…', 'Loading…', 'Preparing…', 'Initializing…'],
    icons: ['✦', '◆', '✶', '❋', '✸'],
    duration: 3000,
    showPercent: false, // no percent, no tokens — clean spinner
  },
  { type: 'message', text: "Let's build something great 🚀" },
  { type: 'divider' },
  {
    type: 'bar',
    labels: ['Syncing…', 'Configuring…', 'Setting up…', 'Onboarding…'],
    icons: ['◈', '◉', '⬡', '⬢', '◍'],
    duration: 3000,
    tokenTarget: 0.8, // tokens but no percent
    showPercent: false,
  },
];

const BG_COLOR = '\x1b[48;2;15;14;23m';
const RESET = '\x1b[0m';

function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
}

function printLine(contentStr = '') {
  const rawLen = stripAnsi(contentStr).length;
  const totalWidth = 52;
  const paddingLeft = 4;
  const paddingRight = Math.max(0, totalWidth - paddingLeft - rawLen);
  const leftSpaces = ' '.repeat(paddingLeft);
  const rightSpaces = ' '.repeat(paddingRight);
  console.log(`${BG_COLOR}${leftSpaces}${contentStr}${rightSpaces}${RESET}`);
}

function printLineInPlace(contentStr) {
  const rawLen = stripAnsi(contentStr).length;
  const totalWidth = 52;
  const paddingLeft = 4;
  const paddingRight = Math.max(0, totalWidth - paddingLeft - rawLen);
  const leftSpaces = ' '.repeat(paddingLeft);
  const rightSpaces = ' '.repeat(paddingRight);
  process.stdout.write(`\r${BG_COLOR}${leftSpaces}${contentStr}${rightSpaces}${RESET}`);
}

async function drawDivider() {
  const line = '─'.repeat(44);
  const dividerStr = `\x1b[38;2;54;49;69m${line}\x1b[0m`;
  printLine(dividerStr);
  await delay(80);
}

async function typeLines(lines) {
  for (const line of lines) {
    for (let i = 1; i <= line.length; i++) {
      const textSoFar = line.slice(0, i);
      const cursor = i < line.length ? '▊' : '';
      const contentStr = `\x1b[38;2;230;230;235m${textSoFar}${cursor}\x1b[0m`;
      printLineInPlace(contentStr);
      await delay(40);
    }
    process.stdout.write('\n');
    await delay(200);
  }
}

async function printMessage(text) {
  const contentStr = `\x1b[1m\x1b[38;2;160;130;255m${text}\x1b[0m`;
  printLine(contentStr);
  await delay(400);
}

async function runProgressBar(phase) {
  const { labels, icons, duration, tokenTarget, showPercent = true } = phase;
  const startTime = Date.now();
  
  while (true) {
    const elapsed = Date.now() - startTime;
    const progress = Math.min(1, elapsed / duration);
    
    const labelIdx = Math.min(
      labels.length - 1,
      Math.floor(progress * labels.length)
    );
    const label = labels[labelIdx];
    
    const iconIdx = Math.floor((Date.now() / 150) % icons.length);
    const icon = icons[iconIdx];
    
    const barWidth = 16;
    const filledWidth = Math.floor(progress * barWidth);
    const emptyWidth = barWidth - filledWidth;
    const filledStr = `\x1b[38;2;160;130;255m${'█'.repeat(filledWidth)}\x1b[0m`;
    const emptyStr = `\x1b[38;2;54;49;69m${'░'.repeat(emptyWidth)}\x1b[0m`;
    const barStr = `\x1b[38;2;54;49;69m[\x1b[0m${filledStr}${emptyStr}\x1b[38;2;54;49;69m]\x1b[0m`;
    
    let suffix = '';
    if (showPercent) {
      const pct = Math.round(progress * 100);
      suffix += ` \x1b[38;2;160;130;255m${pct}%\x1b[0m`;
    }
    
    if (tokenTarget !== undefined) {
      const currentTokens = (progress * tokenTarget).toFixed(1);
      suffix += ` \x1b[38;2;210;190;255m ${currentTokens}k tokens\x1b[0m`;
    }
    
    const iconColor = `\x1b[38;2;160;130;255m`;
    const labelColor = `\x1b[1m\x1b[38;2;255;255;255m`;
    const output = `${iconColor}${icon}\x1b[0m  ${labelColor}${label.padEnd(14)}\x1b[0m${barStr}${suffix}`;
    
    printLineInPlace(output);
    
    if (progress >= 1) {
      process.stdout.write('\n');
      break;
    }
    
    await delay(80);
  }
}

async function run() {
  console.log('\n\x1b[1m\x1b[38;2;160;130;255m✦ Preparing TaskAir MCP Server Environment... ✦\x1b[0m\n');
  
  printLine();
  printLine();
  
  for (const step of SEQUENCE) {
    if (step.type === 'divider') {
      await drawDivider();
    } else if (step.type === 'bar') {
      await runProgressBar(step);
      await delay(150);
    } else if (step.type === 'lines') {
      await typeLines(step.lines);
    } else if (step.type === 'message') {
      await printMessage(step.text);
    }
  }
  
  printLine();
  printLine();
  
  console.log();
}

run();
