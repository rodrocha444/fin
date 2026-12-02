#!/usr/bin/env node
// scripts/dev.mjs — Painel unificado de dev: Vite HMR, Android e Worker/Web sob demanda com barra de status fixa.
import { execFileSync, spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const AVD_NAME = process.env.AVD_NAME || 'Pixel_10'
const APP_ID = 'app.fin.mobile'
const API_URL = process.env.VITE_API_BASE_URL || 'https://fin.rdg.social.br'
const VITE_PORT = 5444
const WORKER_PORT = 8787
const LIVE_URL = `http://localhost:${VITE_PORT}`
const WORKER_URL = `http://localhost:${WORKER_PORT}`

const IS_TTY = Boolean(process.stdout.isTTY)
const STATUS_HEIGHT = 3

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  bgBar: '\x1b[48;5;234m',
}

const state = {
  vite: 'starting', // 'starting' | 'on' | 'off'
  android: 'off', // 'off' | 'starting' | 'syncing' | 'on'
  serial: '',
  worker: 'off', // 'off' | 'starting' | 'on' | 'external'
  web: 'off', // 'off' | 'on'
  busyLabel: '',
}

let statusEnabled = false

function formatBadge(label, status) {
  if (status === 'on' || status === 'external') {
    return `${ANSI.green}●${ANSI.reset}${ANSI.bgBar} ${ANSI.bold}${label}${ANSI.reset}${ANSI.bgBar}`
  }
  if (status === 'starting' || status === 'syncing') {
    return `${ANSI.yellow}◐${ANSI.reset}${ANSI.bgBar} ${label}…`
  }
  return `${ANSI.gray}○ ${label}${ANSI.reset}${ANSI.bgBar}`
}

function truncateAnsi(str, maxVisible) {
  let visible = 0
  let out = ''
  let i = 0
  while (i < str.length) {
    if (str[i] === '\x1b') {
      const end = str.indexOf('m', i)
      if (end !== -1) {
        out += str.slice(i, end + 1)
        i = end + 1
        continue
      }
    }
    if (visible >= maxVisible) break
    out += str[i]
    visible++
    i++
  }
  return out
}

function renderStatusBar() {
  if (!IS_TTY || !statusEnabled) return
  const rows = process.stdout.rows || 24
  const cols = process.stdout.columns || 80
  if (rows < STATUS_HEIGHT + 3) return

  const androidLabel = state.serial && cols >= 52 ? `Android (${state.serial})` : 'Android'
  const workerLabel = state.worker === 'external' ? `Worker :${WORKER_PORT} (ext)` : `Worker :${WORKER_PORT}`

  const line1 = ` ${formatBadge(`Vite :${VITE_PORT}`, state.vite)}  ${formatBadge(androidLabel, state.android)}`
  const busyPart = state.busyLabel ? `  ${ANSI.yellow}[${state.busyLabel}]${ANSI.reset}${ANSI.bgBar}` : ''
  const line2 = ` ${formatBadge(workerLabel, state.worker)}  ${formatBadge(`Web :${VITE_PORT}`, state.web)}${busyPart}`

  const line3 =
    ` ${ANSI.cyan}[a]${ANSI.reset}${ANSI.bgBar} android ` +
    `${ANSI.cyan}[r]${ANSI.reset}${ANSI.bgBar} app ` +
    `${ANSI.cyan}[s]${ANSI.reset}${ANSI.bgBar} sync+apk ` +
    `${ANSI.cyan}[w]${ANSI.reset}${ANSI.bgBar} web+worker`

  const padLine = (s) => `${ANSI.bgBar}${truncateAnsi(s, cols)}\x1b[K${ANSI.reset}`

  const scrollBottom = rows - STATUS_HEIGHT
  process.stdout.write(
    `\x1b7` +
      `\x1b[1;${scrollBottom}r` +
      `\x1b[${rows - 2};1H${padLine(line1)}` +
      `\x1b[${rows - 1};1H${padLine(line2)}` +
      `\x1b[${rows};1H${padLine(line3)}` +
      `\x1b8`,
  )
}

function initStatusBar() {
  if (!IS_TTY) return
  const rows = process.stdout.rows || 24
  if (rows < STATUS_HEIGHT + 3) return
  statusEnabled = true
  const scrollBottom = rows - STATUS_HEIGHT
  process.stdout.write(`${'\n'.repeat(STATUS_HEIGHT)}\x1b[1;${scrollBottom}r\x1b[${scrollBottom};1H`)
  renderStatusBar()
  process.stdout.on('resize', () => {
    const r = process.stdout.rows || 24
    if (r >= STATUS_HEIGHT + 3) {
      process.stdout.write(`\x1b[1;${r - STATUS_HEIGHT}r`)
      renderStatusBar()
    }
  })
}

function teardownStatusBar() {
  if (!IS_TTY || !statusEnabled) return
  statusEnabled = false
  const rows = process.stdout.rows || 24
  let clear = `\x1b[r`
  for (let i = STATUS_HEIGHT - 1; i >= 0; i--) {
    clear += `\x1b[${rows - i};1H\x1b[K`
  }
  clear += `\x1b[${rows - STATUS_HEIGHT + 1};1H`
  process.stdout.write(clear)
}

function log(msg) {
  process.stdout.write(`${msg}\n`)
  renderStatusBar()
}

function logError(msg) {
  process.stderr.write(`${msg}\n`)
  renderStatusBar()
}

function pipeChildOutput(child, prefix = '') {
  const writeStream = (target, chunk) => {
    const text = chunk.toString()
    if (!prefix) {
      target.write(text)
    } else {
      const prefixed = text
        .split('\n')
        .map((l, i, arr) => (i === arr.length - 1 && l === '' ? '' : `${prefix}${l}`))
        .join('\n')
      target.write(prefixed)
    }
    renderStatusBar()
  }
  child.stdout?.on('data', (c) => writeStream(process.stdout, c))
  child.stderr?.on('data', (c) => writeStream(process.stderr, c))
}

function getOnlineDevices() {
  const out = execFileSync('adb', ['devices'], { encoding: 'utf8' })
  return out
    .split('\n')
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === 'device')
    .map((parts) => parts[0])
}

async function ensureEmulator() {
  let devices = getOnlineDevices()
  if (devices.length > 0) {
    log(`[dev] Usando dispositivo já ativo: ${devices[0]}`)
    state.serial = devices[0]
    renderStatusBar()
    return devices[0]
  }

  log(`[dev] Iniciando emulador ${AVD_NAME}...`)
  const emuArgs = ['-avd', AVD_NAME]
  if (process.env.EMU_GPU) emuArgs.push('-gpu', process.env.EMU_GPU)

  const emu = spawn('emulator', emuArgs, { detached: true, stdio: 'ignore' })
  emu.unref()

  for (let i = 0; i < 120; i++) {
    devices = getOnlineDevices()
    if (devices.length > 0) {
      const serial = devices[0]
      try {
        const booted = execFileSync('adb', ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim()
        if (booted === '1') {
          log(`[dev] Emulador pronto: ${serial}`)
          state.serial = serial
          renderStatusBar()
          return serial
        }
      } catch {
        // ainda inicializando
      }
    }
    await delay(1000)
  }

  throw new Error('Timeout aguardando o emulador Android inicializar.')
}

async function isUrlUp(url) {
  try {
    const res = await fetch(url)
    return res.ok || res.status < 500
  } catch {
    return false
  }
}

async function waitForUrl(url, label, attempts = 60, intervalMs = 500) {
  for (let i = 0; i < attempts; i++) {
    if (await isUrlUp(url)) return
    await delay(intervalMs)
  }
  throw new Error(`Timeout aguardando ${label} em ${url}.`)
}

function childEnv(extra = {}) {
  const colorEnv =
    IS_TTY && !process.env.NO_COLOR
      ? {
          FORCE_COLOR: process.env.FORCE_COLOR || '3',
          CLICOLOR_FORCE: process.env.CLICOLOR_FORCE || '1',
        }
      : {}
  return { ...process.env, ...colorEnv, ...extra }
}

function runCmd(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: childEnv(env),
    })
    pipeChildOutput(child)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} saiu com código ${code}`))))
    child.on('error', reject)
  })
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' })
  child.unref()
}

async function main() {
  initStatusBar()

  log(`[dev] Subindo Vite (API Android: ${API_URL})...`)
  const vite = spawn('npx', ['vite'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: childEnv({ VITE_API_BASE_URL: API_URL }),
  })
  pipeChildOutput(vite)
  vite.on('exit', () => {
    state.vite = 'off'
    renderStatusBar()
  })

  let worker = null

  const cleanup = () => {
    if (process.stdin.isTTY) {
      try {
        process.stdin.setRawMode(false)
      } catch {
        // ignora
      }
      process.stdin.pause()
    }
    teardownStatusBar()
    if (worker && !worker.killed) worker.kill('SIGINT')
    if (!vite.killed) vite.kill('SIGINT')
    process.exit(0)
  }
  process.on('SIGINT', cleanup)
  process.on('SIGTERM', cleanup)

  await waitForUrl(LIVE_URL, 'Vite')
  state.vite = 'on'
  renderStatusBar()

  // Detecta se já existe um Worker local rodando externamente
  if (await isUrlUp(WORKER_URL)) {
    state.worker = 'external'
    renderStatusBar()
  }

  const ensureAndroidSerial = async () => {
    if (state.serial) {
      try {
        if (getOnlineDevices().includes(state.serial)) return state.serial
      } catch {
        // fallback para ensureEmulator
      }
      state.serial = ''
    }
    state.android = 'starting'
    state.busyLabel = 'iniciando emulador'
    renderStatusBar()
    return ensureEmulator()
  }

  const syncAndRun = async () => {
    try {
      const serial = await ensureAndroidSerial()
      state.android = 'syncing'
      state.busyLabel = 'cap sync+rebuild'
      renderStatusBar()
      log(`[dev] Sincronizando e abrindo app em ${serial} (Live Reload: ${LIVE_URL})...`)
      await runCmd(
        'npx',
        ['cap', 'run', 'android', '--target', serial, '--forwardPorts', `${VITE_PORT}:${VITE_PORT}`],
        { CAP_SERVER_URL: LIVE_URL },
      )
      state.android = 'on'
    } catch (err) {
      state.android = 'off'
      throw err
    } finally {
      state.busyLabel = ''
      renderStatusBar()
    }
  }

  const restartApp = async () => {
    if (!state.serial) {
      await syncAndRun()
      return
    }
    state.busyLabel = 'reiniciando app'
    renderStatusBar()
    try {
      log(`[dev] Reiniciando app em ${state.serial}...`)
      execFileSync('adb', ['-s', state.serial, 'reverse', `tcp:${VITE_PORT}`, `tcp:${VITE_PORT}`], { stdio: 'ignore' })
      execFileSync('adb', ['-s', state.serial, 'shell', 'am', 'force-stop', APP_ID], { stdio: 'ignore' })
      execFileSync('adb', ['-s', state.serial, 'shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`], { stdio: 'ignore' })
      state.android = 'on'
    } finally {
      state.busyLabel = ''
      renderStatusBar()
    }
  }

  const openAndroid = async () => {
    if (state.android === 'on' && state.serial) {
      await restartApp()
      return
    }
    await syncAndRun()
  }

  const startWebAndWorker = async () => {
    state.busyLabel = 'abrindo web+worker'
    renderStatusBar()
    try {
      if (state.worker === 'off') {
        if (await isUrlUp(WORKER_URL)) {
          state.worker = 'external'
          log(`[dev] Worker local já está ativo em ${WORKER_URL}.`)
        } else {
          state.worker = 'starting'
          renderStatusBar()
          log(`[dev] Subindo Worker local em ${WORKER_URL}...`)
          worker = spawn('npx', ['wrangler', 'dev', '--port', String(WORKER_PORT)], {
            stdio: ['ignore', 'pipe', 'pipe'],
            env: childEnv(),
          })
          pipeChildOutput(worker, `${ANSI.dim}[worker] ${ANSI.reset}`)
          worker.on('exit', () => {
            worker = null
            state.worker = 'off'
            renderStatusBar()
          })
          await waitForUrl(WORKER_URL, 'Worker', 60, 500)
          state.worker = 'on'
          log(`[dev] Worker local pronto em ${WORKER_URL}.`)
        }
      }

      log(`[dev] Abrindo Web em ${LIVE_URL}...`)
      openBrowser(LIVE_URL)
      state.web = 'on'
    } finally {
      state.busyLabel = ''
      renderStatusBar()
    }
  }

  if (!IS_TTY) {
    log('[dev] HMR ativo. Pressione Ctrl+C para encerrar.')
  }

  if (process.stdin.isTTY) {
    let busy = false
    process.stdin.setRawMode(true)
    process.stdin.resume()
    process.stdin.setEncoding('utf8')

    process.stdin.on('data', async (key) => {
      if (key === '\u0003') {
        cleanup()
        return
      }
      if (busy) return

      if (key === 'a' || key === 'A') {
        busy = true
        try {
          await openAndroid()
        } catch (err) {
          logError(`[dev] Erro ao abrir Android: ${err.message}`)
        } finally {
          busy = false
        }
      } else if (key === 'r' || key === 'R') {
        busy = true
        try {
          await restartApp()
        } catch (err) {
          logError(`[dev] Erro ao reiniciar app: ${err.message}`)
        } finally {
          busy = false
        }
      } else if (key === 's' || key === 'S') {
        busy = true
        try {
          await syncAndRun()
        } catch (err) {
          logError(`[dev] Erro ao sincronizar: ${err.message}`)
        } finally {
          busy = false
        }
      } else if (key === 'w' || key === 'W') {
        busy = true
        try {
          await startWebAndWorker()
        } catch (err) {
          logError(`[dev] Erro ao abrir Web/Worker: ${err.message}`)
        } finally {
          busy = false
        }
      }
    })
  }

  await new Promise((resolve) => vite.on('exit', resolve))
  cleanup()
}

main().catch((err) => {
  teardownStatusBar()
  console.error(`[dev] Erro: ${err.message}`)
  process.exit(1)
})
