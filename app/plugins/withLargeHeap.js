const { withAndroidManifest } = require('expo/config-plugins')

// Larger Java heap: video buffers and image decoding live there, and low end TVs otherwise reach the small default
// limit of 32 bit devices long before the device itself runs out of memory.
module.exports = (config) =>
  withAndroidManifest(config, (mod) => {
    mod.modResults.manifest.application[0].$['android:largeHeap'] = 'true'
    return mod
  })
