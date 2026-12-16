package app.burrowcinema.mpv

import android.os.Build
import expo.modules.kotlin.modules.Module
import android.os.Build
import expo.modules.kotlin.modules.ModuleDefinition

class MpvPlayerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MpvPlayer")

    // The app's native ABI, so the updater downloads the matching APK (see withAbiSplits).
    Constants("abi" to (Build.SUPPORTED_ABIS.firstOrNull() ?: ""))

    View(MpvPlayerView::class) {
      Events("onLoad", "onProgress", "onBuffering", "onPlayingChange", "onEnd", "onError")

      Prop("uri") { view: MpvPlayerView, value: String -> view.uri = value }
      Prop("startSeconds") { view: MpvPlayerView, value: Double -> view.startSeconds = value }
      Prop("paused") { view: MpvPlayerView, value: Boolean -> view.paused = value }
      Prop("rate") { view: MpvPlayerView, value: Double -> view.rate = value }
      // mpv track ids start at 1; 0 = off, -1 = mpv's own choice
      Prop("audioTrack") { view: MpvPlayerView, value: Int -> view.audioTrack = value }
      Prop("subtitleTrack") { view: MpvPlayerView, value: Int -> view.subtitleTrack = value }
      Prop("subtitleUrl") { view: MpvPlayerView, value: String? -> view.subtitleUrl = value }
      Prop("subtitleScale") { view: MpvPlayerView, value: Double -> view.subtitleScale = value }
      Prop("resizeMode") { view: MpvPlayerView, value: String -> view.resizeMode = value }
      Prop("lowMemory") { view: MpvPlayerView, value: Boolean -> view.lowMemory = value }

      OnViewDidUpdateProps { view: MpvPlayerView -> view.apply() }
      OnViewDestroys { view: MpvPlayerView -> view.release() }

      AsyncFunction("seek") { view: MpvPlayerView, seconds: Double -> view.seek(seconds) }
    }
  }
}
