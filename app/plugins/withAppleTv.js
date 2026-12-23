const fs = require('fs')
const path = require('path')
const plist = require('@expo/plist').default
const { withDangerousMod, withEntitlementsPlist, withInfoPlist, withPodfileProperties, withXcodeProject } = require('expo/config-plugins')

// Apple TV system integration, only for the Apple TV build (EXPO_TV=0 builds the iPhone app):
// - Top Shelf: a TV app extension (targets/top-shelf) that shows what the app publishes through an App Group
//   (modules/top-shelf).
// - User Management: the app runs as the current tvOS user, so every household member has their own preferences
//   and with them their own Jellyfin sign-in (the session lives in NSUserDefaults, see src/lib/platform.ts). The
//   extension runs the same way, so it reads the current user's shelf.
const TARGET = 'TopShelf'
const SOURCES = path.join(__dirname, '..', 'targets', 'top-shelf')
const FILES = ['ContentProvider.swift', 'Info.plist', `${TARGET}.entitlements`]

const appGroup = (config) => `group.${config.ios.bundleIdentifier}`

// The tvOS version the app needs, set once in app.json (config-tv's tvosDeploymentTarget, which sets the app target).
// 26.0 because the player engine's frameworks (modules/apple-player) declare it.
function deploymentTarget(config) {
  const tv = config.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === '@react-native-tvos/config-tv')
  const target = tv?.[1]?.tvosDeploymentTarget
  if (!target) throw new Error('withAppleTv: set tvosDeploymentTarget for @react-native-tvos/config-tv in app.json')
  return target
}

// Xcode's bundling step sources ios/.xcode.env (react-native scripts/xcode/with-environment.sh): EXPO_TV=1 tells
// metro.config.js that this bundle is for Apple TV, which lays out at twice Android TV's size.
const withAppleTvBundleEnv = (config) =>
  withDangerousMod(config, [
    'ios',
    (mod) => {
      const file = path.join(mod.modRequest.platformProjectRoot, '.xcode.env')
      const env = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
      if (!env.includes('export EXPO_TV=1')) fs.writeFileSync(file, `${env.trimEnd()}\nexport EXPO_TV=1\n`)
      return mod
    },
  ])

// The Podfile's platform reads ios.deploymentTarget; pods (ApplePlayer) may not need more than the app.
const withPodsDeploymentTarget = (config) =>
  withPodfileProperties(config, (mod) => {
    mod.modResults['ios.deploymentTarget'] = deploymentTarget(config)
    return mod
  })

const entitlements = (config) => ({
  'com.apple.security.application-groups': [appGroup(config)],
  'com.apple.developer.user-management': ['runs-as-current-user-with-user-independent-keychain'],
})

function extensionInfoPlist(config) {
  return {
    CFBundleDevelopmentRegion: '$(DEVELOPMENT_LANGUAGE)',
    CFBundleDisplayName: config.name,
    CFBundleExecutable: '$(EXECUTABLE_NAME)',
    CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleName: '$(PRODUCT_NAME)',
    CFBundlePackageType: '$(PRODUCT_BUNDLE_PACKAGE_TYPE)',
    // Extensions carry the version of their app.
    CFBundleShortVersionString: config.version,
    CFBundleVersion: config.ios.buildNumber ?? '1',
    // App Store Connect rejects a 64-bit extension without it.
    UIRequiredDeviceCapabilities: ['arm64'],
    BurrowCinemaAppGroup: appGroup(config),
    NSExtension: {
      NSExtensionPointIdentifier: 'com.apple.tv-top-shelf',
      NSExtensionPrincipalClass: '$(PRODUCT_MODULE_NAME).ContentProvider',
    },
  }
}

const withAppEntitlements = (config) =>
  withEntitlementsPlist(config, (mod) => {
    for (const [key, values] of Object.entries(entitlements(config))) {
      mod.modResults[key] = [...new Set([...(mod.modResults[key] ?? []), ...values])]
    }
    return mod
  })

const withAppGroupKey = (config) =>
  withInfoPlist(config, (mod) => {
    mod.modResults.BurrowCinemaAppGroup = appGroup(config)
    return mod
  })

const withExtensionFiles = (config) =>
  withDangerousMod(config, [
    'ios',
    (mod) => {
      const dir = path.join(mod.modRequest.platformProjectRoot, TARGET)
      fs.mkdirSync(dir, { recursive: true })
      fs.copyFileSync(path.join(SOURCES, 'ContentProvider.swift'), path.join(dir, 'ContentProvider.swift'))
      fs.writeFileSync(path.join(dir, 'Info.plist'), plist.build(extensionInfoPlist(config)))
      fs.writeFileSync(path.join(dir, `${TARGET}.entitlements`), plist.build(entitlements(config)))
      return mod
    },
  ])

const withExtensionTarget = (config) =>
  withXcodeProject(config, (mod) => {
    const project = mod.modResults
    if (project.pbxTargetByName(TARGET)) return mod
    const app = project.getFirstTarget()

    const group = project.addPbxGroup(FILES, TARGET, TARGET)
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup)

    const target = project.addTarget(TARGET, 'app_extension', TARGET, `${config.ios.bundleIdentifier}.${TARGET}`)
    project.addBuildPhase(['ContentProvider.swift'], 'PBXSourcesBuildPhase', 'Sources', target.uuid)
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid)
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)
    project.addTargetDependency(app.uuid, [target.uuid])

    // Same platform, deployment target and signing as the app; settings as in Xcode's tvOS extension template.
    const configurations = project.pbxXCBuildConfigurationSection()
    const appSettings = (name) =>
      Object.values(configurations).find(
        (entry) => entry.name === name && entry.buildSettings?.PRODUCT_BUNDLE_IDENTIFIER?.replace(/"/g, '') === config.ios.bundleIdentifier,
      )?.buildSettings ?? {}
    const list = project.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList]
    for (const { value } of list.buildConfigurations) {
      const entry = configurations[value]
      const fromApp = appSettings(entry.name)
      Object.assign(entry.buildSettings, {
        SDKROOT: 'appletvos',
        TARGETED_DEVICE_FAMILY: '3',
        TVOS_DEPLOYMENT_TARGET: deploymentTarget(config),
        SWIFT_VERSION: '5.0',
        INFOPLIST_FILE: `${TARGET}/Info.plist`,
        CODE_SIGN_ENTITLEMENTS: `${TARGET}/${TARGET}.entitlements`,
        PRODUCT_NAME: '"$(TARGET_NAME)"',
        SKIP_INSTALL: 'YES',
        LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
        CODE_SIGN_STYLE: fromApp.CODE_SIGN_STYLE ?? 'Automatic',
        ...(fromApp.DEVELOPMENT_TEAM && { DEVELOPMENT_TEAM: fromApp.DEVELOPMENT_TEAM }),
      })
    }
    return mod
  })

module.exports = function withAppleTv(config) {
  if (process.env.EXPO_TV === '0') return config
  return withAppleTvBundleEnv(withPodsDeploymentTarget(withExtensionTarget(withExtensionFiles(withAppGroupKey(withAppEntitlements(config))))))
}
