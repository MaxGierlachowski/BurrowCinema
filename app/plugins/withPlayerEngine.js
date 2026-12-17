const { withPodfileProperties, withXcodeProject } = require('expo/config-plugins')

// The Apple TV player's second engine (AetherEngine, modules/apple-player) brings FFmpeg as dynamic frameworks (LGPL:
// they stay replaceable). The ApplePlayer pod links the engine statically and CocoaPods does not embed a Swift package's
// dynamic frameworks, so the app copies them into BurrowCinema.app/Frameworks itself; without them it crashes at
// launch. Linking the package into the app target as well would define its symbols twice.
// The names are the binary targets of FFmpegBuild 4.1, the version AetherEngine 7.83.1 resolves.
const FRAMEWORKS = [
  'AetherLibavcodec',
  'AetherLibavfilter',
  'AetherLibavformat',
  'AetherLibavutil',
  'AetherLibdav1d',
  'AetherLibswresample',
  'AetherLibswscale',
  'AetherLibzimg',
  'AetherLibzvbi',
]
const PHASE = 'Embed Engine Frameworks'
// The engine's LibDovi has no Intel slice for the tvOS simulator (Dovi.xcframework: tvos-arm64-simulator only).
const SIMULATOR_EXCLUDED_ARCHS = '"EXCLUDED_ARCHS[sdk=appletvsimulator*]"'

const withEmbeddedEngineFrameworks = (config) =>
  withXcodeProject(config, (mod) => {
    const project = mod.modResults
    const app = project.getFirstTarget()
    if (project.buildPhaseObject('PBXCopyFilesBuildPhase', PHASE, app.uuid)) return mod

    const { buildPhase } = project.addBuildPhase([], 'PBXCopyFilesBuildPhase', PHASE, app.uuid, 'frameworks')
    const objects = project.hash.project.objects
    const configurations = project.pbxXCConfigurationList()[app.firstTarget.buildConfigurationList].buildConfigurations
    for (const { value } of configurations) {
      objects.XCBuildConfiguration[value].buildSettings[SIMULATOR_EXCLUDED_ARCHS] = 'x86_64'
    }
    for (const name of FRAMEWORKS) {
      const file = `${name}.framework`
      const fileRef = project.generateUuid()
      objects.PBXFileReference[fileRef] = {
        isa: 'PBXFileReference',
        lastKnownFileType: 'wrapper.framework',
        path: file,
        sourceTree: 'BUILT_PRODUCTS_DIR',
      }
      objects.PBXFileReference[`${fileRef}_comment`] = file
      const buildFile = project.generateUuid()
      objects.PBXBuildFile[buildFile] = {
        isa: 'PBXBuildFile',
        fileRef,
        fileRef_comment: file,
        settings: { ATTRIBUTES: ['CodeSignOnCopy', 'RemoveHeadersOnCopy'] },
      }
      objects.PBXBuildFile[`${buildFile}_comment`] = `${file} in ${PHASE}`
      buildPhase.files.push({ value: buildFile, comment: `${file} in ${PHASE}` })
    }
    return mod
  })

// The ApplePlayer pod declares the engine's Swift package only when asked (see its podspec): the iPhone app reads the
// podspec too, without linking the pod.
const withEngineInPods = (config) =>
  withPodfileProperties(config, (mod) => {
    mod.modResults['applePlayer.aetherEngine'] = 'true'
    return mod
  })

module.exports = function withPlayerEngine(config) {
  if (process.env.EXPO_TV === '0') return config
  return withEngineInPods(withEmbeddedEngineFrameworks(config))
}
