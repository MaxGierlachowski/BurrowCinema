# Apple TV only: the Top Shelf exists on tvOS alone, so the module is not linked on iOS. Not named TopShelf: that
# is the extension target (plugins/withAppleTv.js), and both would be Swift modules of that name.
Pod::Spec.new do |s|
  s.name           = 'TvTopShelf'
  s.version        = '1.0.0'
  s.summary        = 'Publishes the Apple TV Top Shelf of Burrow Cinema'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Burrow Cinema'
  s.homepage       = 'https://github.com/MaxGierlachowski/burrow-cinema'
  s.platforms      = { :tvos => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
