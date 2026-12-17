# Apple TV only: phones keep react-native-video, so the module is not linked on iOS.
# AetherEngine plays what Apple's player cannot without the server converting it (MKV with DTS/TrueHD, PGS, ...),
# under the same AVPlayerViewController. Its FFmpeg frameworks are dynamic (LGPL); the app embeds them
# (plugins/withPlayerEngine.js).
Pod::Spec.new do |s|
  s.name           = 'ApplePlayer'
  s.version        = '1.0.0'
  s.summary        = 'Native tvOS player (AVPlayerViewController) for BurrowCinema'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'BurrowCinema'
  s.homepage       = 'https://github.com/MaxGierlachowski/BurrowCinema'
  s.platforms      = { :tvos => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # The podspec is also read for the iPhone app, where Expo does not link this pod. A Swift package declared there
  # would leave React Native's SPM step (scripts/cocoapods/spm.rb) without a target, and pod install fails. So the
  # Apple TV build says it wants the engine (plugins/withPlayerEngine.js, Podfile.properties.json).
  properties_file = File.join(Pod::Config.instance.installation_root, 'Podfile.properties.json')
  properties = File.exist?(properties_file) ? JSON.parse(File.read(properties_file)) : {}
  if properties['applePlayer.aetherEngine'] == 'true'
    spm_dependency(s,
      url: 'https://github.com/superuser404notfound/AetherEngine',
      requirement: { kind: 'exactVersion', version: '7.83.1' },
      products: ['AetherEngine'])
  end

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
