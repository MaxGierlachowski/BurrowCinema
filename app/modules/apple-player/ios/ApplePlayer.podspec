# Apple's own player (AVPlayerViewController) for Apple TV and iPhone. AetherEngine plays what Apple's player cannot
# without the server converting it (MKV with DTS/TrueHD, PGS, ...), under the same controller. Its FFmpeg frameworks
# are dynamic (LGPL); the app embeds them (plugins/withPlayerEngine.js). Both floors are 26.0 because those frameworks
# declare it (issue #6).
Pod::Spec.new do |s|
  s.name           = 'ApplePlayer'
  s.version        = '1.0.0'
  s.summary        = 'Native Apple player (AVPlayerViewController) for Burrow Cinema'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Burrow Cinema'
  s.homepage       = 'https://github.com/MaxGierlachowski/burrow-cinema'
  s.platforms      = { :ios => '26.0', :tvos => '26.0' }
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
