const { withAppBuildGradle } = require('expo/config-plugins')

// GitHub releases carry one APK per ABI next to the universal one, so a TV only downloads and stores its own
// native libraries (mpv and FFmpeg are large). The release workflow turns it on with BC_ABI_SPLITS.
const SPLITS = `android {
    splits {
        abi {
            enable System.getenv('BC_ABI_SPLITS') != null
            reset()
            include 'arm64-v8a', 'armeabi-v7a'
            universalApk true
        }
    }
    // libmpv and FFmpeg also bring emulator (x86) libraries; release APKs only carry the two ARM ABIs.
    if (System.getenv('BC_ABI_SPLITS')) {
        packagingOptions.jniLibs.excludes += ['lib/x86/**', 'lib/x86_64/**']
    }`

module.exports = function withAbiSplits(config) {
  return withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults.contents
    if (gradle.includes('BC_ABI_SPLITS')) return mod
    if (!/^android \{/m.test(gradle)) throw new Error('withAbiSplits: android block not found')
    mod.modResults.contents = gradle.replace(/^android \{/m, SPLITS)
    return mod
  })
}
