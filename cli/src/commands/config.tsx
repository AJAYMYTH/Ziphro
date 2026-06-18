import React, { useState, useEffect } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import type { Command } from 'commander';
import { hostname } from 'os';
import http from 'http';
import { parse as parseUrl } from 'url';
import { exec } from 'child_process';
import { readCredentials, writeCredentials } from '../lib/auth.js';
import { apiRegisterDevice } from '../lib/api.js';
import { StatusBadge } from '../components/StarBurst.js';
import { Spinner } from '../components/Spinner.js';
import { AsciiHeader } from '../components/AsciiHeader.js';

type Stage = 'input_api_url' | 'waiting_for_browser' | 'registering' | 'success' | 'error';

function openBrowser(url: string): void {
  const start =
    process.platform === 'darwin'
      ? 'open'
      : process.platform === 'win32'
      ? 'start'
      : 'xdg-open';
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : `${start} "${url}"`;
  exec(cmd);
}

function ConfigUI({ initialApiUrl }: { initialApiUrl: string }): React.ReactElement {
  const { exit } = useApp();
  const [stage, setStage] = useState<Stage>('input_api_url');
  const [apiUrl, setApiUrl] = useState(initialApiUrl);
  const [currentInput, setCurrentInput] = useState(initialApiUrl);
  const [port, setPort] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [authDetails, setAuthDetails] = useState<any>(null);

  useInput((input, key) => {
    if (stage === 'input_api_url') {
      if (key.return) {
        if (!currentInput.trim()) {
          setErrorMsg('API URL cannot be empty');
          return;
        }
        setErrorMsg('');
        setApiUrl(currentInput.trim());
        setStage('waiting_for_browser');
      } else if (key.backspace || key.delete) {
        setCurrentInput((v) => v.slice(0, -1));
      } else if (key.escape) {
        exit();
      } else {
        setCurrentInput((v) => v + input);
      }
    } else {
      if (key.escape) {
        exit();
      }
    }
  });

  useEffect(() => {
    if (stage !== 'waiting_for_browser') return;

    let server: http.Server | null = null;
    let isActive = true;

    async function runServer() {
      try {
        const srv = http.createServer((req, res) => {
          const parsed = parseUrl(req.url || '', true);
          if (parsed.pathname === '/callback') {
            const q = parsed.query;
            const accessToken = q.access_token as string;
            const refreshToken = q.refresh_token as string;
            const expiresAt = q.expires_at as string;
            const email = q.email as string;
            const password = q.password as string;

            if (!accessToken || !email) {
              res.writeHead(400, { 'Content-Type': 'text/html' });
              res.end('<h1>Authentication Failed</h1><p>Missing credentials.</p>');
              if (isActive) {
                setErrorMsg('Authentication failed: Missing credentials from redirect.');
                setStage('error');
                setTimeout(() => exit(new Error('Missing credentials')), 1500);
              }
              return;
            }

            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(`
              <!DOCTYPE html>
              <html>
                <head>
                  <title>TaskAir CLI Authenticated</title>
                  <style>
                    body {
                      background: 
                        radial-gradient(ellipse 80% 60% at 50% -20%, rgba(123, 97, 255, 0.15) 0%, transparent 70%),
                        radial-gradient(ellipse 60% 50% at 80% 20%, rgba(0, 112, 243, 0.12) 0%, transparent 60%),
                        radial-gradient(ellipse 50% 40% at 20% 30%, rgba(0, 223, 216, 0.1) 0%, transparent 60%),
                        radial-gradient(ellipse 70% 40% at 60% 60%, rgba(235, 54, 127, 0.08) 0%, transparent 70%),
                        #0D0D11;
                      color: #FFFFFF;
                      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                      display: flex;
                      align-items: center;
                      justify-content: center;
                      min-height: 100vh;
                      margin: 0;
                    }
                    .card {
                      background: rgba(19, 19, 26, 0.8);
                      backdrop-filter: blur(12px);
                      -webkit-backdrop-filter: blur(12px);
                      border: 1px solid rgba(255, 255, 255, 0.08);
                      border-radius: 16px;
                      padding: 40px;
                      text-align: center;
                      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
                      max-width: 400px;
                      width: 100%;
                      animation: fadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                    }
                    .logo-container {
                      background: #0D0D11;
                      border: 1px solid #1F1F2E;
                      border-radius: 8px;
                      padding: 8px 16px;
                      display: inline-flex;
                      align-items: center;
                      justify-content: center;
                      margin-bottom: 24px;
                      animation: pulseRing 2s infinite ease-in-out;
                    }
                    .text-logo {
                      display: inline-flex;
                      align-items: center;
                      gap: 6px;
                      text-decoration: none !important;
                      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                      font-size: 16px;
                      font-weight: 600;
                      letter-spacing: -0.5px;
                      color: #FFFFFF;
                      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
                      flex-shrink: 0;
                    }
                    .text-logo-brand {
                      transition: letter-spacing 0.3s ease, color 0.3s ease;
                    }
                    .text-logo-accent {
                      background: linear-gradient(135deg, #7B61FF, #0070f3);
                      -webkit-background-clip: text;
                      -webkit-text-fill-color: transparent;
                    }
                    .text-logo-spark {
                      color: #7B61FF;
                      font-size: 11px;
                      opacity: 0.7;
                      transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s ease, color 0.3s ease;
                    }
                    .text-logo:hover {
                      opacity: 0.95;
                    }
                    .text-logo:hover .text-logo-brand {
                      letter-spacing: 0.3px;
                    }
                    .text-logo:hover .text-logo-spark {
                      transform: scale(1.3) rotate(180deg);
                      opacity: 1;
                      color: #00dfd8;
                    }
                    .success-badge {
                      display: inline-flex;
                      align-items: center;
                      gap: 6px;
                      background: rgba(16, 185, 129, 0.1);
                      color: #10B981;
                      border: 1px solid rgba(16, 185, 129, 0.2);
                      padding: 6px 14px;
                      border-radius: 99px;
                      font-size: 13px;
                      font-weight: 500;
                      margin-bottom: 20px;
                    }
                    h1 {
                      color: #FFFFFF;
                      margin: 0 0 12px 0;
                      font-size: 22px;
                      font-weight: 600;
                      letter-spacing: -0.5px;
                    }
                    p {
                      color: #A1A1B5;
                      font-size: 14px;
                      line-height: 1.6;
                      margin: 0;
                    }
                    @keyframes fadeUp {
                      from { opacity: 0; transform: translateY(20px); }
                      to { opacity: 1; transform: translateY(0); }
                    }
                    @keyframes pulseRing {
                      0% { transform: scale(1); box-shadow: 0 4px 14px rgba(123, 97, 255, 0.15); }
                      50% { transform: scale(1.03); box-shadow: 0 6px 20px rgba(123, 97, 255, 0.35); }
                      100% { transform: scale(1); box-shadow: 0 4px 14px rgba(123, 97, 255, 0.15); }
                    }
                  </style>
                </head>
                <body>
                  <div class="card">
                    <div class="logo-container">
                      <a href="#" class="text-logo">
                        <span class="text-logo-brand" style="color: #FFFFFF;">Task<span class="text-logo-accent">Air</span></span>
                        <span class="text-logo-spark">✦</span>
                      </a>
                    </div>
                    <div>
                      <div class="success-badge">
                        <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" style="margin-top: 1px;">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                        <span>CLI Connected</span>
                      </div>
                    </div>
                    <h1>Authenticated Successfully</h1>
                    <p>You can close this tab and return to your terminal.</p>
                  </div>
                </body>
              </html>
            `);

            if (isActive) {
              setAuthDetails({
                accessToken,
                refreshToken,
                expiresAt: parseInt(expiresAt, 10),
                email,
                password: password || undefined,
              });
              setStage('registering');
            }
          } else {
            res.writeHead(404);
            res.end('Not Found');
          }
        });

        server = srv;
        srv.listen(0, '127.0.0.1', () => {
          const addr = srv.address();
          const p = typeof addr === 'string' ? 0 : addr?.port || 0;
          setPort(p);

          const authUrl = `${apiUrl.replace(/\/$/, '')}/cli-auth?callback=http://localhost:${p}/callback`;
          openBrowser(authUrl);
        });
      } catch (err: any) {
        if (isActive) {
          setErrorMsg(err.message || 'Failed to start local server');
          setStage('error');
          setTimeout(() => exit(err), 1500);
        }
      }
    }

    runServer();

    return () => {
      isActive = false;
      if (server) {
        server.close();
      }
    };
  }, [stage, apiUrl]);

  useEffect(() => {
    if (stage !== 'registering' || !authDetails) return;

    async function registerAndSave() {
      try {
        const deviceName = `${hostname() || 'CLI'} - ${process.platform || 'Client'}`;
        const devRes = await apiRegisterDevice(apiUrl, authDetails.accessToken, deviceName, 'cli');

        if (devRes.success && devRes.data) {
          const existing = readCredentials();
          writeCredentials({
            ...existing,
            api_url: apiUrl,
            email: authDetails.email,
            access_token: authDetails.accessToken,
            refresh_token: authDetails.refreshToken,
            expires_at: authDetails.expiresAt,
            device_id: devRes.data.id,
            password: authDetails.password,
          });
          setStage('success');
          setTimeout(() => exit(), 1200);
        } else {
          setErrorMsg(devRes.error?.message ?? 'Device registration failed');
          setStage('error');
          setTimeout(() => exit(new Error(devRes.error?.message)), 1500);
        }
      } catch (err: any) {
        setErrorMsg(err.message || 'Error completing configuration');
        setStage('error');
        setTimeout(() => exit(err), 1500);
      }
    }

    registerAndSave();
  }, [stage, authDetails, apiUrl]);

  return (
    <Box flexDirection="column" padding={1}>
      <AsciiHeader />

      <Box flexDirection="column" marginBottom={1}>
        <Text color="cyan" bold>
          ✦ Configure TaskAir
        </Text>
        {stage === 'input_api_url' && (
          <Text color="gray">
            Enter the API URL of your TaskAir instance. Press Enter to confirm.
          </Text>
        )}
      </Box>

      {stage === 'input_api_url' && (
        <Box>
          <Text color="cyan" bold>→ </Text>
          <Text color="white">API URL: </Text>
          <Text color="cyan">
            {currentInput}
            <Text color="white">▌</Text>
          </Text>
        </Box>
      )}

      {stage === 'waiting_for_browser' && (
        <Box flexDirection="column" gap={0.5}>
          <Text color="cyan">✓ API URL set to: {apiUrl}</Text>
          {port > 0 ? (
            <>
              <Text color="yellow">✦ Started local server on port {port}</Text>
              <Spinner label="Opening browser to authenticate…" type="orbit" color="magenta" />
              <Text color="gray" dimColor>
                If the page does not load, open this URL manually:
              </Text>
              <Text color="cyan" underline>
                {`${apiUrl.replace(/\/$/, '')}/cli-auth?callback=http://localhost:${port}/callback`}
              </Text>
            </>
          ) : (
            <Spinner label="Starting local server…" type="orbit" color="magenta" />
          )}
        </Box>
      )}

      {stage === 'registering' && (
        <Box flexDirection="column">
          <Text color="green">✓ Received credentials from browser</Text>
          <Spinner label="Registering device with backend…" type="orbit" color="magenta" />
        </Box>
      )}

      {stage === 'success' && (
        <Box marginTop={1}>
          <StatusBadge type="success" message="Configuration saved successfully! E2E Encryption Active." />
        </Box>
      )}

      {stage === 'error' && (
        <Box marginTop={1}>
          <StatusBadge type="error" message={errorMsg} />
        </Box>
      )}

      {(stage === 'input_api_url' || stage === 'waiting_for_browser') && (
        <Box marginTop={1}>
          <Text color="gray" dimColor>
            Press Esc to cancel
          </Text>
        </Box>
      )}
    </Box>
  );
}

export function registerConfig(program: Command): void {
  program
    .command('config')
    .alias('configure')
    .description('Authenticate and configure CLI via browser')
    .action(async () => {
      const existing = readCredentials();
      const { render } = await import('ink');
      render(
        React.createElement(ConfigUI, {
          initialApiUrl: existing?.api_url ?? 'http://localhost:3001',
        }),
      );
    });
}
