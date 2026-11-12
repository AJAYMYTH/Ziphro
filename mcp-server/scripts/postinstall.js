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
  // Never emit stdout banners during CI or non-interactive npx stdio invocations
  if (!process.stdout.isTTY || process.env.CI || process.env.npm_config_loglevel === 'silent') {
    return;
  }

  console.log('');
  for (const row of ASCII_BANNER) {
    console.log(`${BOLD}${WHITE}${row.ziph}${ORANGE}${row.ro}${RESET}`);
  }
  console.log(`${MUTED}  ✦ Ziphro MCP Server v2.0.0-preview.1 · Zero-Knowledge Vault ✦${RESET}`);
  console.log(`${MUTED}  Next: run ${ORANGE}npx ziphro-mcp@preview auth${MUTED} to authorize your AI client.${RESET}\n`);
}

run();
