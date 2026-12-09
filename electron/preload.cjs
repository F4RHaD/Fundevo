const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('fundevoDesktop', {
  platform: process.platform,
  isDesktopApp: true,
});
