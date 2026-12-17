# Apple TV only: phones keep react-native-video, so the module is not linked on iOS.
# AetherEngine plays what Apple's player cannot without the server converting it (MKV with DTS/TrueHD, PGS, ...),
# under the same AVPlayerViewController. Its FFmpeg frameworks are dynamic (LGPL); the app embeds them
# (plugins/withPlayerEngine.js).
Pod::Spec.new do |s|
  s.name           = 'TvPlayer'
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
  spm_dependency(s,
    url: 'https://github.com/superuser404notfound/AetherEngine',
    requirement: { kind: 'exactVersion', version: '7.83.1' },
    products: ['AetherEngine'])

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
