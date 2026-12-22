const { withAppBuildGradle } = require('expo/config-plugins')

// libmpv is built with a newer NDK than React Native, and both ship libc++_shared.so. The Android NDK rule is that
// the app must use the newest one, otherwise libmpv fails to load (missing symbols). pickFirst takes any copy, so
// after merging, the copy from the libmpv AAR replaces it.
const GRADLE = `
// Burrow Cinema: libc++_shared.so from libmpv (see plugins/withNewestLibcxx.js)
def libmpvAar = configurations.detachedConfiguration(dependencies.create('dev.jdtech.mpv:libmpv:1.1.0@aar'))
tasks.matching { it.name ==~ /merge\\w*NativeLibs/ }.configureEach { task ->
    task.doLast {
        def newest = zipTree(libmpvAar.singleFile).matching { include 'jni/*/libc++_shared.so' }.files
        fileTree(task.outputDir).matching { include '**/libc++_shared.so' }.each { lib ->
            def match = newest.find { it.parentFile.name == lib.parentFile.name }
            if (match) java.nio.file.Files.copy(match.toPath(), lib.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        }
    }
}
`

module.exports = function withNewestLibcxx(config) {
  return withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('withNewestLibcxx')) mod.modResults.contents += GRADLE
    return mod
  })
}
