# Apple TV only: phones keep expo-router NativeTabs, so the module is not linked on iOS.
Pod::Spec.new do |s|
  s.name           = 'AppleTvTabs'
  s.version        = '1.0.0'
  s.summary        = 'tvOS sidebar navigation (SwiftUI TabView, sidebarAdaptable) for Burrow Cinema'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Burrow Cinema'
  s.homepage       = 'https://github.com/MaxGierlachowski/burrow-cinema'
  s.platforms      = { :tvos => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'React-Core'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
