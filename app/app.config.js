// app.json holds the configuration; this adds what depends on the build.
// EXPO_PUBLIC_STORE=play builds the Google Play version: Play updates the app itself, so the own updater and the
// permission to install APKs are left out (Play does not allow apps to update themselves).
const INSTALL_PACKAGES = 'android.permission.REQUEST_INSTALL_PACKAGES'

module.exports = ({ config }) => {
  const play = process.env.EXPO_PUBLIC_STORE === 'play'
  const release = Number(process.env.EXPO_PUBLIC_RELEASE)
  const android = { ...config.android }
  // The release number counts up, as Play requires for every upload.
  if (release > 0) android.versionCode = release
  if (play) {
    android.permissions = android.permissions.filter((p) => p !== INSTALL_PACKAGES)
    android.blockedPermissions = [...(android.blockedPermissions ?? []), INSTALL_PACKAGES]
  }
  return { ...config, android, plugins: [...config.plugins, './plugins/withUploadSigning', './plugins/withAbiSplits', './plugins/withNewestLibcxx'] }
}
