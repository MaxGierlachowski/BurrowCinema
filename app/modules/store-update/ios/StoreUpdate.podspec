Pod::Spec.new do |s|
  s.name           = 'StoreUpdate'
  s.version        = '1.0.0'
  s.summary        = 'Tells how this copy of Burrow Cinema was installed'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Burrow Cinema'
  s.homepage       = 'https://github.com/MaxGierlachowski/burrow-cinema'
  s.platforms      = { :ios => '26.0', :tvos => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
