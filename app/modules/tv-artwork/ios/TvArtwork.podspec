# Apple TV only: phones keep expo-image cards, so the module is not linked on iOS.
Pod::Spec.new do |s|
  s.name           = 'TvArtwork'
  s.version        = '1.0.0'
  s.summary        = 'tvOS card artwork with the system focus effect for Burrow Cinema'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Burrow Cinema'
  s.homepage       = 'https://github.com/MaxGierlachowski/burrow-cinema'
  s.platforms      = { :tvos => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # The image cache expo-image uses, so cards share it.
  s.dependency 'SDWebImage'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
