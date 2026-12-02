// Met l'icône de l'église (et le nom « LAN STDID ») dans le .exe du launcher.
// electron-builder ne le fait pas car `signAndEditExecutable: false` (voulu, voir README) :
// sans ce hook, le .exe installé et ses raccourcis gardent l'icône d'Electron.
const path = require('path');
const rcedit = require('rcedit');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const { productFilename, productName, version } = context.packager.appInfo;
  const exe = path.join(context.appOutDir, `${productFilename}.exe`);
  await rcedit(exe, {
    icon: path.join(__dirname, 'icon.ico'),
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: productName,
      FileDescription: productName, // nom affiché dans le Gestionnaire des tâches
      OriginalFilename: `${productFilename}.exe`,
    },
  });
};
