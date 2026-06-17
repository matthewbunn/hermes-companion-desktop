'use strict'
const $ = (s) => document.querySelector(s)
const history = [] // {role, content}  (api is a global injected by preload's contextBridge)

// ---- view switching ----
document.querySelectorAll('.nav').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav').forEach((b) => b.classList.remove('active'))
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'))
    btn.classList.add('active')
    $('#view-' + btn.dataset.view).classList.add('active')
    if (btn.dataset.view === 'laptop') refreshLaptop()
    if (btn.dataset.view === 'settings') loadSettings()
  })
})

// ---- auth / boot ----
async function boot() {
  const cfg = await api.getConfig()
  $('#login-url').value = cfg.companionUrl || ''
  const st = await api.authStatus()
  if (st.ok) { showApp(st) } else { showLogin() }
}
function showLogin() { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden') }
function showApp(meStatus) {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden')
  if (meStatus?.model) $('#model-tag').textContent = meStatus.model
  $('#ver').textContent = 'Hermes Companion v1.0.0'
  setConn(true)
  refreshLaptop()
  pollStatus()
}
function setConn(ok) {
  $('#conn-dot').className = 'dot ' + (ok ? 'ok' : 'bad')
  $('#conn-label').textContent = ok ? 'Connected' : 'Offline'
}

$('#login-btn').addEventListener('click', async () => {
  const url = $('#login-url').value.trim(), pass = $('#login-pass').value
  $('#login-err').textContent = ''
  try {
    await api.setConfig({ companionUrl: url })
    await api.login(pass)
    const st = await api.authStatus()
    if (st.ok) showApp(st); else throw new Error('Could not verify session')
  } catch (e) { $('#login-err').textContent = e.message || 'Login failed' }
})
$('#login-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#login-btn').click() })

// ---- chat ----
const input = $('#input')
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px' })
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() } })
$('#send').addEventListener('click', sendMessage)

function addMsg(role, text) {
  const el = document.createElement('div')
  el.className = 'msg ' + role
  el.textContent = text
  $('#messages').appendChild(el)
  $('#messages').scrollTop = $('#messages').scrollHeight
  return el
}

let streaming = null
async function sendMessage() {
  const text = input.value.trim()
  if (!text || streaming) return
  input.value = ''; input.style.height = 'auto'
  addMsg('user', text)
  history.push({ role: 'user', content: text })
  const el = addMsg('assistant', '')
  el.classList.add('streaming')
  streaming = { el, acc: '' }
  $('#send').disabled = true
  await api.sendChat(history)
}
api.onChatDelta((d) => {
  if (!streaming) return
  streaming.acc += d
  streaming.el.textContent = streaming.acc
  $('#messages').scrollTop = $('#messages').scrollHeight
})
api.onChatDone(() => {
  if (!streaming) return
  streaming.el.classList.remove('streaming')
  history.push({ role: 'assistant', content: streaming.acc })
  streaming = null; $('#send').disabled = false
})
api.onChatError((m) => {
  if (m === 'needLogin') { showLogin(); streaming = null; $('#send').disabled = false; return }
  if (streaming) { streaming.el.classList.remove('streaming'); streaming.el.textContent = (streaming.acc || '') + '\n\n⚠ ' + m }
  streaming = null; $('#send').disabled = false; setConn(false)
})

// ---- laptop control ----
document.querySelectorAll('.mode').forEach((btn) => {
  btn.addEventListener('click', async () => { await api.setMode(btn.dataset.mode); refreshLaptop() })
})
$('#poller-restart').addEventListener('click', async () => { await api.pollerControl('restart'); setTimeout(refreshLaptop, 1200) })
async function refreshLaptop() {
  const s = await api.laptopStatus()
  document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('active', b.dataset.mode === s.mode))
  $('#poller-tag').textContent = 'mode: ' + s.mode
  const active = s.active === 'active'
  $('#poller-dot').className = 'dot ' + (active ? 'ok' : 'bad')
  $('#poller-state').textContent = active ? 'Agent runner active' : ('Runner: ' + s.active)
  $('#laptop-log').textContent = (s.log || []).join('\n') || '(no activity yet)'
}

// ---- settings ----
async function loadSettings() {
  const cfg = await api.getConfig()
  $('#set-url').value = cfg.companionUrl || ''
  $('#set-pass').value = ''
  $('#set-msg').textContent = ''
}
$('#set-save').addEventListener('click', async () => {
  const url = $('#set-url').value.trim(), pass = $('#set-pass').value
  await api.setConfig({ companionUrl: url })
  try {
    if (pass) await api.login(pass)
    const st = await api.authStatus()
    setConn(st.ok)
    $('#set-msg').textContent = st.ok ? 'Saved & connected.' : 'Saved, but not connected — check password.'
  } catch (e) { $('#set-msg').textContent = 'Error: ' + e.message }
})
$('#repo-link').addEventListener('click', (e) => { e.preventDefault(); api.openExternal('https://github.com/matthewbunn/hermes-companion-desktop') })

// ---- background status poll ----
async function pollStatus() {
  try { const r = await api.serverStatus(); setConn(r.ok); if (r.needLogin) showLogin() } catch {}
  setTimeout(pollStatus, 15000)
}

boot()
