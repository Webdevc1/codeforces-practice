const { contextBridge, ipcRenderer } = require('electron');
const ask = ch => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('bridge', {
  start: ask('start'), open: ask('open'), reload: ask('reload'), home: ask('home'), submit: ask('submit'), check: ask('check'), checkStop: ask('check-stop'), answer: ask('answer'), claudeSetup: ask('claude-setup'), copy: ask('copy'), backToQuestion: ask('back-to-question'),
  link: ask('link'), unlink: ask('unlink'), sync: ask('sync'), signIn: ask('sign-in'),
  save: ask('save'), browser: ask('browser'), bounds: b => ipcRenderer.send('bounds', b),
  on: fn => ipcRenderer.on('event', (_e, name, data) => fn(name, data)),
});
