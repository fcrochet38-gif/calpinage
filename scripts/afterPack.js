// Hook electron-builder : icône + informations de version de Calepineur.exe sans Wine (édition PE en JavaScript pur)
const fs = require('fs'), path = require('path');
exports.default = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const RE = await import('resedit');
  const R = RE.default || RE;
  const exePath = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  const exe = R.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = R.NtExecutableResource.from(exe);
  const ico = R.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.ico')));
  const groups = R.Resource.IconGroupEntry.fromEntries(res.entries);
  const g = groups[0] || { id: 1, lang: 1033 };
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map(i => i.data));
  const v = ctx.packager.appInfo.version.split('.').map(n => parseInt(n, 10) || 0);
  const vi = R.Resource.VersionInfo.fromEntries(res.entries)[0] || R.Resource.VersionInfo.createEmpty();
  const lang = (vi.getAllLanguagesForStringValues()[0]) || { lang: 1033, codepage: 1200 };
  vi.setStringValues(lang, {
    ProductName: 'Calepineur', FileDescription: 'Calepineur — calepinage automatique', CompanyName: 'Calepineur',
    LegalCopyright: 'Licence MIT', OriginalFilename: 'Calepineur.exe', InternalName: 'Calepineur',
    FileVersion: ctx.packager.appInfo.version, ProductVersion: ctx.packager.appInfo.version,
  });
  vi.setFileVersion(v[0], v[1], v[2], 0, lang.lang);
  vi.setProductVersion(v[0], v[1], v[2], 0, lang.lang);
  vi.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log('  • icône et version écrites dans', path.basename(exePath));
};
