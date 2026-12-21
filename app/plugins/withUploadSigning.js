const { withAppBuildGradle } = require('expo/config-plugins')

// Google Play rejects builds signed with the debug key. When the Play workflow sets BC_UPLOAD_STORE_FILE, release
// builds are signed with the shared upload key (PKCS12); without it (GitHub APKs) they keep the debug key, so
// installed apps update.
const UPLOAD = `
        upload {
            storeFile file(System.getenv('BC_UPLOAD_STORE_FILE') ?: 'debug.keystore')
            storeType 'pkcs12'
            storePassword System.getenv('BC_UPLOAD_STORE_PASSWORD')
            keyAlias System.getenv('BC_UPLOAD_KEY_ALIAS') ?: 'upload'
            keyPassword System.getenv('BC_UPLOAD_KEY_PASSWORD') ?: System.getenv('BC_UPLOAD_STORE_PASSWORD')
        }`

const RELEASE = `        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug`

module.exports = function withUploadSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults.contents
    if (gradle.includes('BC_UPLOAD_STORE_FILE')) return mod
    if (!gradle.includes('    signingConfigs {') || !gradle.includes(RELEASE)) {
      throw new Error('withUploadSigning: signing config of the template not found')
    }
    mod.modResults.contents = gradle
      .replace('    signingConfigs {', '    signingConfigs {' + UPLOAD)
      .replace(
        RELEASE,
        RELEASE.replace(
          'signingConfig signingConfigs.debug',
          "signingConfig System.getenv('BC_UPLOAD_STORE_FILE') ? signingConfigs.upload : signingConfigs.debug",
        ),
      )
    return mod
  })
}
