Pod::Spec.new do |s|
  s.name           = 'AlarinaLiveActivity'
  s.version        = '1.0.0'
  s.summary        = 'Starts and ends the MyAlárinà pass Live Activity (Dynamic Island).'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'MyAlárinà'
  s.homepage       = 'https://alarina.ng'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'ActivityKit'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
