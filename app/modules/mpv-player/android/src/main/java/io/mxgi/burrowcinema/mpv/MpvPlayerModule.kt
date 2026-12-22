package io.mxgi.burrowcinema.mpv

import android.content.Context
import android.hardware.display.DisplayManager
import android.os.Build
import android.view.Display
import androidx.core.view.DisplayCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MpvPlayerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MpvPlayer")

    // The app's native ABI, so the updater downloads the matching APK (see withAbiSplits).
    Constants("abi" to (Build.SUPPORTED_ABIS.firstOrNull() ?: ""))

    // Highest panel height the screen supports, for the default quality profile. DisplayCompat reports the real
    // modes of Android TV devices, whose Display often claims 1080p on a 4K panel.
    Function("maxDisplayHeight") {
      val context = appContext.reactContext ?: return@Function 0
      val display = (context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager).getDisplay(Display.DEFAULT_DISPLAY)
        ?: return@Function 0
      DisplayCompat.getSupportedModes(context, display).maxOfOrNull { it.physicalHeight } ?: 0
    }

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
