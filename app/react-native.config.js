// The Apple build is Apple TV (config-tv isTV in app.json) unless EXPO_TV=0 asks for the iPhone app. The date picker
// (Auslosung, phones only) has no tvOS support: CocoaPods skips it, but codegen would still register its view and
// the app would crash at start.
const appleTV = process.env.EXPO_TV !== '0'

module.exports = {
  dependencies: {
    '@react-native-community/datetimepicker': { platforms: appleTV ? { ios: null } : {} },
  },
}
