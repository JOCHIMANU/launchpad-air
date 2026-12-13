// Ventana de escritorio (Electron).
const { app, BrowserWindow, protocol, net, session } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

// Protocolo propio: da un origen seguro para la cámara y guarda los sonidos sin abrir puertos.
protocol.registerSchemesAsPrivileged([
  { scheme: 'airpad', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Carpeta de datos con el nombre original, para conservar los sonidos ya cargados
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'AirPad'));

app.whenReady().then(() => {
  protocol.handle('airpad', req => {
    const file = path.join(__dirname, decodeURIComponent(new URL(req.url).pathname));
    if (!file.startsWith(__dirname + path.sep)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // Solo se concede la cámara, y solo a la propia app
  session.defaultSession.setPermissionRequestHandler((wc, permission, done) =>
    done(permission === 'media' && wc.getURL().startsWith('airpad://')));

  const win = new BrowserWindow({
    width: 1280, height: 900, backgroundColor: '#121014', autoHideMenuBar: true, title: 'Launchpad Air',
    webPreferences: { backgroundThrottling: false }, // el secuenciador no se frena al minimizar
  });
  win.loadURL('airpad://app/src/index.html');
});

app.on('window-all-closed', () => app.quit());
