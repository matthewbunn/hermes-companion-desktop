'use strict'
const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, shell, nativeImage } = require('electron')

// Linux: Ubuntu 24.04+ restricts unprivileged user namespaces, which breaks
// Chromium's sandbox when the app runs from an extracted AppImage (the SUID
// sandbox helper is lost on extraction). Disable the sandbox on Linux so the
// app launches on these systems. (.deb installs ship a SUID helper and are
// unaffected, but disabling here is harmless and keeps one code path.)
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('no-sandbox')
}

const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { execFile } = require('node:child_process')

// ---------------------------------------------------------------------------
// Config  (~/.config/hermes-companion/config.json)
// ---------------------------------------------------------------------------
const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json')
const DEFAULT_CONFIG = {
  companionUrl: '', // set on first run, e.g. http://your-companion-host:8410
  password: '',
  cookie: '', // persisted session cookie so login survives restart
}
function loadConfig() {
  try { return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) } }
  catch { return { ...DEFAULT_CONFIG } }
}
function saveConfig(patch) {
  config = { ...config, ...patch }
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true })
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), { mode: 0o600 })
  } catch (e) { console.error('saveConfig', e) }
  return config
}
let config = loadConfig()

const LAPTOP_DATA = path.join(os.homedir(), '.local/share/laptop-agent')
const MODE_FILE = path.join(LAPTOP_DATA, 'mode')
const LOG_FILE = path.join(LAPTOP_DATA, 'access.log')

// ---------------------------------------------------------------------------
// Companion HTTP (cookie jar in main; secrets never reach the renderer)
// ---------------------------------------------------------------------------
function base() { return (config.companionUrl || '').replace(/\/+$/, '') }
function authHeaders(extra = {}) {
  const h = { ...extra }
  if (config.cookie) h['Cookie'] = config.cookie
  return h
}
async function login(password) {
  const r = await fetch(base() + '/__login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  if (!r.ok) throw new Error('Login failed (' + r.status + ')')
  const setCookie = r.headers.get('set-cookie') || ''
  const cookie = setCookie.split(';')[0] // name=value
  if (!cookie) throw new Error('No session cookie returned')
  saveConfig({ password, cookie })
  return true
}
async function apiGet(pathname) {
  const r = await fetch(base() + pathname, { headers: authHeaders() })
  if (r.status === 401) throw Object.assign(new Error('unauthorized'), { needLogin: true })
  return r.json()
}

// ---------------------------------------------------------------------------
// Local laptop-agent control (this machine)
// ---------------------------------------------------------------------------
function run(cmd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) =>
      resolve({ code: err ? (err.code ?? 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || '') }))
  })
}
function getMode() {
  try { const m = fs.readFileSync(MODE_FILE, 'utf8').trim(); return ['readonly', 'ask', 'auto'].includes(m) ? m : 'ask' }
  catch { return 'unknown' }
}
function setMode(m) {
  if (!['readonly', 'ask', 'auto'].includes(m)) throw new Error('bad mode')
  fs.mkdirSync(LAPTOP_DATA, { recursive: true })
  fs.writeFileSync(MODE_FILE, m)
  return m
}
async function pollerStatus() {
  const active = await run('systemctl', ['--user', 'is-active', 'laptop-agent.service'])
  let log = []
  try { log = fs.readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-12) } catch {}
  return { active: active.stdout.trim(), mode: getMode(), log }
}

// ---------------------------------------------------------------------------
// Window + tray
// ---------------------------------------------------------------------------
let win = null
let tray = null

function createWindow() {
  win = new BrowserWindow({
    width: 1080, height: 760, minWidth: 760, minHeight: 520,
    backgroundColor: '#0b0d12',
    title: 'Hermes Companion',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
    },
  })
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'))
  win.on('close', (e) => {
    if (!app.isQuitting) { e.preventDefault(); win.hide() }
  })
}

function createTray() {
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png'))
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 22, height: 22 }))
    tray.setToolTip('Hermes Companion')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Hermes Companion', click: () => { win ? win.show() : createWindow() } },
      { type: 'separator' },
      { label: 'Quit', click: () => { app.isQuitting = true; app.quit() } },
    ]))
    tray.on('click', () => { win ? (win.isVisible() ? win.hide() : win.show()) : createWindow() })
  } catch (e) { console.error('tray', e) }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
ipcMain.handle('config:get', () => ({ companionUrl: config.companionUrl, hasPassword: !!config.password }))
ipcMain.handle('config:set', (_e, patch) => { saveConfig(patch); return true })
ipcMain.handle('auth:login', async (_e, password) => { await login(password); return true })
ipcMain.handle('auth:status', async () => {
  try { const me = await apiGet('/__me'); return { ok: true, ...me } }
  catch (e) { return { ok: false, needLogin: !!e.needLogin } }
})
ipcMain.handle('status:get', async () => {
  try { return { ok: true, status: await apiGet('/api/status') } }
  catch (e) { return { ok: false, needLogin: !!e.needLogin } }
})
ipcMain.handle('laptop:status', async () => pollerStatus())
ipcMain.handle('laptop:setMode', (_e, m) => setMode(m))
ipcMain.handle('laptop:pollerControl', async (_e, action) => {
  if (!['start', 'stop', 'restart'].includes(action)) return { ok: false }
  const r = await run('systemctl', ['--user', action, 'laptop-agent.service'])
  return { ok: r.code === 0, stderr: r.stderr }
})
ipcMain.handle('open:external', (_e, url) => shell.openExternal(url))

// Streaming chat: main does the SSE fetch, forwards deltas to the renderer.
ipcMain.handle('chat:send', async (e, messages) => {
  const wc = e.sender
  let res
  try {
    res = await fetch(base() + '/__chat', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ messages, stream: true }),
    })
  } catch (err) { wc.send('chat:error', 'Network error: ' + err.message); return }
  if (res.status === 401) { wc.send('chat:error', 'needLogin'); return }
  if (!res.ok) { wc.send('chat:error', 'Gateway error (' + res.status + ')'); return }

  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      const parts = buf.split('\n\n'); buf = parts.pop()
      for (const part of parts) {
        const line = part.split('\n').find((l) => l.startsWith('data:'))
        if (!line) continue
        const data = line.slice(5).trim()
        if (data === '[DONE]') { wc.send('chat:done'); return }
        try {
          const j = JSON.parse(data)
          const delta = j.choices?.[0]?.delta?.content
          if (delta) wc.send('chat:delta', delta)
        } catch {}
      }
    }
    wc.send('chat:done')
  } catch (err) { wc.send('chat:error', 'Stream error: ' + err.message) }
})

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) { app.quit() }
else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus() } })
  app.whenReady().then(() => { createWindow(); createTray() })
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
  app.on('window-all-closed', () => { /* stay in tray */ })
}
