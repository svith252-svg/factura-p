const path = require('node:path');
const { spawn } = require('node:child_process');

const expoCli = require.resolve('expo/bin/cli');
const proxyScript = path.join(__dirname, 'web-coop-proxy.js');
const metro = spawn(process.execPath, [expoCli, 'start', '--web', '--port', '8082'], {
  stdio: 'inherit',
  env: process.env,
});
const proxy = spawn(process.execPath, [proxyScript], {
  stdio: 'inherit',
  env: process.env,
});

let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  if (!metro.killed) metro.kill();
  if (!proxy.killed) proxy.kill();
  process.exitCode = code;
}

metro.on('error', (error) => {
  console.error('No se pudo iniciar Expo Metro:', error);
  stop(1);
});
proxy.on('error', (error) => {
  console.error('No se pudo iniciar el proxy COOP/COEP:', error);
  stop(1);
});
metro.on('exit', (code) => stop(code ?? 1));
proxy.on('exit', (code) => stop(code ?? 1));
process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));
