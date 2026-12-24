// app.json holds the configuration; this adds what depends on the build.
// EXPO_PUBLIC_STORE=play builds the Google Play version: Play updates the app itself, so the own updater and the
// permission to install APKs are left out (Play does not allow apps to update themselves).
// EXPO_TV=0 builds the iPhone app: otherwise the TV plugin turns the iOS project into a tvOS one.
const INSTALL_PACKAGES = 'android.permission.REQUEST_INSTALL_PACKAGES'
const TV_PLUGIN = '@react-native-tvos/config-tv'

module.exports = ({ config }) => {
  const play = process.env.EXPO_PUBLIC_STORE === 'play'
  const phoneOnly = process.env.EXPO_TV === '0'
  const release = Number(process.env.EXPO_PUBLIC_RELEASE)
  const android = { ...config.android }
  // The release number counts up, as Play requires for every upload.
  if (release > 0) android.versionCode = release
  if (play) {
    android.permissions = android.permissions.filter((p) => p !== INSTALL_PACKAGES)
    android.blockedPermissions = [...(android.blockedPermissions ?? []), INSTALL_PACKAGES]
  }
  const plugins = config.plugins.map((p) => (phoneOnly && Array.isArray(p) && p[0] === TV_PLUGIN ? [TV_PLUGIN, { ...p[1], isTV: false }] : p))
  return { ...config, android, plugins: [...plugins, ['@mxgi/app-kit/app.plugin.js', { androidSigning: true }], './plugins/withAbiSplits', './plugins/withNewestLibcxx'] }
}
