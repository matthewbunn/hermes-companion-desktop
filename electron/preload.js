'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  // config + auth
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  login: (password) => ipcRenderer.invoke('auth:login', password),
  authStatus: () => ipcRenderer.invoke('auth:status'),

  // server status
  serverStatus: () => ipcRenderer.invoke('status:get'),

  // laptop control (this machine)
  laptopStatus: () => ipcRenderer.invoke('laptop:status'),
  setMode: (m) => ipcRenderer.invoke('laptop:setMode', m),
  pollerControl: (action) => ipcRenderer.invoke('laptop:pollerControl', action),

  openExternal: (url) => ipcRenderer.invoke('open:external', url),

  // streaming chat
  sendChat: (messages) => ipcRenderer.invoke('chat:send', messages),
  onChatDelta: (cb) => ipcRenderer.on('chat:delta', (_e, d) => cb(d)),
  onChatDone: (cb) => ipcRenderer.on('chat:done', () => cb()),
  onChatError: (cb) => ipcRenderer.on('chat:error', (_e, m) => cb(m)),
})
