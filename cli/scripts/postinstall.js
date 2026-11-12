const ORANGE = '\x1b[38;2;245;78;0m';
const WHITE = '\x1b[38;2;245;244;239m';
const MUTED = '\x1b[38;2;142;142;147m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

const ASCII_BANNER = [
  { ziph: '███████╗██╗██████╗ ██╗  ██╗', ro: '██████╗  ██████╗ ' },
  { ziph: '╚══███╔╝██║██╔══██╗██║  ██║', ro: '██╔══██╗██╔═══██╗' },
  { ziph: '  ███╔╝ ██║██████╔╝███████║', ro: '██████╔╝██║   ██║' },
  { ziph: ' ███╔╝  ██║██╔═══╝ ██╔══██║', ro: '██╔══██╗██║   ██║' },
  { ziph: '███████╗██║██║     ██║  ██║', ro: '██║  ██║╚██████╔╝' },
  { ziph: '╚══════╝╚═╝╚═╝     ╚═╝  ╚═╝', ro: '╚═╝  ╚═╝ ╚═════╝ ' },
];

function run() {
  if (process.env.CI || process.env.npm_config_loglevel === 'silent') {
    return;
  }

  console.log('');
  for (const row of ASCII_BANNER) {
    console.log(`${BOLD}${WHITE}${row.ziph}${ORANGE}${row.ro}${RESET}`);
  }
  console.log(`${MUTED}  ✦ Ziphro CLI v2.0.0-preview.1 · Zero-Knowledge E2EE Vault ✦${RESET}`);
  console.log(`${MUTED}  Next: run ${ORANGE}ziphro config${MUTED} to pair your terminal session.${RESET}\n`);
}

run();
