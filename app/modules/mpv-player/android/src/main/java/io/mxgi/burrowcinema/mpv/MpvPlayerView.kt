package io.mxgi.burrowcinema.mpv

import android.content.Context
import android.view.SurfaceHolder
import android.view.SurfaceView
import dev.jdtech.mpv.MPVLib
import dev.jdtech.mpv.MPVLib.MpvEndFileReason
import dev.jdtech.mpv.MPVLib.MpvEvent
import dev.jdtech.mpv.MPVLib.MpvFormat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File

/**
 * Video view backed by libmpv, for files ExoPlayer cannot decode. mpv decodes with MediaCodec where the device
 * has a hardware decoder and falls back to FFmpeg in software otherwise. libmpv is only loaded once this view is used.
 */
class MpvPlayerView(context: Context, appContext: AppContext) : ExpoView(context, appContext), SurfaceHolder.Callback, MPVLib.EventObserver {
  private val onLoad by EventDispatcher<Map<String, Any>>()
  private val onProgress by EventDispatcher<Map<String, Any>>()
  private val onBuffering by EventDispatcher<Map<String, Any>>()
  private val onPlayingChange by EventDispatcher<Map<String, Any>>()
  private val onEnd by EventDispatcher<Map<String, Any>>()
  private val onError by EventDispatcher<Map<String, Any>>()

  var uri = ""
  var startSeconds = 0.0
  var paused = false
  var rate = 1.0
  var audioTrack = -1
  var subtitleTrack = 0
  var subtitleUrl: String? = null
  var subtitleScale = 1.0
  var resizeMode = "contain"
  var lowMemory = false

  private var mpv: MPVLib? = null
  private var loadedUri: String? = null
  private var fileLoaded = false
  private var attached = false
  private var lastProgress = -1.0
  private var position = 0.0
  private val surfaceView = SurfaceView(context)

  override val shouldUseAndroidLayout = true

  init {
    surfaceView.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    surfaceView.holder.addCallback(this)
    addView(surfaceView)
  }

  private fun create(): MPVLib {
    val lib = MPVLib.create(context) ?: error("libmpv konnte nicht gestartet werden")
    val options = mapOf(
      "vo" to "gpu",
      "gpu-context" to "android",
      "opengl-es" to "yes",
      "hwdec" to "mediacodec-copy",
      "hwdec-codecs" to "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1,vc1",
      "ao" to "audiotrack,opensles",
      "audio-channels" to "auto-safe",
      "input-default-bindings" to "no",
      "idle" to "yes",
      "keep-open" to "no",
      "force-window" to "no",
      "cache" to "yes",
      // TVs have little RAM: a small demuxer cache instead of mpv's 150 MiB default
      "demuxer-max-bytes" to if (lowMemory) "32MiB" else "64MiB",
      "demuxer-max-back-bytes" to if (lowMemory) "8MiB" else "16MiB",
      "tls-verify" to "yes",
      "tls-ca-file" to caBundle().path,
      "sub-font-provider" to "none",
      // After a failed load mpv would start yt-dlp as a subprocess, which can crash the app (fdsan abort).
      "ytdl" to "no",
    )
    options.forEach { (key, value) -> lib.setOptionString(key, value) }
    if (lowMemory) lib.setOptionString("profile", "fast")
    lib.init()
    lib.addObserver(this)
    lib.observeProperty("time-pos", MpvFormat.MPV_FORMAT_DOUBLE)
    lib.observeProperty("duration", MpvFormat.MPV_FORMAT_DOUBLE)
    lib.observeProperty("paused-for-cache", MpvFormat.MPV_FORMAT_FLAG)
    lib.observeProperty("core-idle", MpvFormat.MPV_FORMAT_FLAG)
    return lib
  }

  /** mpv needs one PEM file; Android keeps its trusted certificates as single files. */
  private fun caBundle(): File {
    val bundle = File(context.cacheDir, "mpv-cacert.pem")
    if (!bundle.exists()) {
      val certs = File("/system/etc/security/cacerts").listFiles().orEmpty()
      bundle.writeText(certs.joinToString("\n") { it.readText() })
    }
    return bundle
  }

  /** Called once after every batch of prop changes. */
  fun apply() {
    if (uri.isEmpty()) return
    val lib = mpv ?: try {
      create().also {
        mpv = it
        if (surfaceView.holder.surface.isValid) surfaceCreated(surfaceView.holder)
      }
    } catch (e: Throwable) {
      // A libmpv that cannot load must not take the app down; the player falls back to the server.
      uri = ""
      post { onError(mapOf("message" to "mpv startet nicht: ${e.message}")) }
      return
    }
    lib.setPropertyBoolean("pause", paused)
    lib.setPropertyDouble("speed", rate)
    lib.setPropertyDouble("sub-scale", subtitleScale)
    lib.setPropertyString("keepaspect", if (resizeMode == "stretch") "no" else "yes")
    lib.setPropertyDouble("panscan", if (resizeMode == "cover") 1.0 else 0.0)
    lib.setPropertyString("aid", if (audioTrack < 0) "auto" else audioTrack.toString())
    if (uri != loadedUri) load(lib)
    applySubtitle(lib)
  }

  private fun load(lib: MPVLib) {
    loadedUri = uri
    fileLoaded = false
    lib.setPropertyString("start", startSeconds.toString())
    if (attached) lib.command(arrayOf("loadfile", uri))
  }

  private fun applySubtitle(lib: MPVLib) {
    val url = subtitleUrl
    when {
      url != null && fileLoaded -> lib.command(arrayOf("sub-add", url, "cached"))
      url != null -> {}
      else -> lib.setPropertyString("sid", if (subtitleTrack > 0) subtitleTrack.toString() else "no")
    }
  }

  fun seek(seconds: Double) {
    mpv?.command(arrayOf("seek", seconds.toString(), "absolute"))
  }

  fun release() {
    val lib = mpv ?: return
    mpv = null
    // A view that comes back (screen transitions) continues where it was.
    if (position > 0) startSeconds = position
    loadedUri = null
    attached = false
    lib.removeObserver(this)
    lib.detachSurface()
    lib.destroy()
  }

  override fun surfaceCreated(holder: SurfaceHolder) {
    val lib = mpv ?: return
    lib.attachSurface(holder.surface)
    attached = true
    lib.setOptionString("force-window", "yes")
    if (loadedUri != null && !fileLoaded) lib.command(arrayOf("loadfile", loadedUri!!)) else lib.setPropertyString("vo", "gpu")
  }

  override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
    mpv?.setPropertyString("android-surface-size", "${width}x$height")
  }

  override fun surfaceDestroyed(holder: SurfaceHolder) {
    val lib = mpv ?: return
    lib.setPropertyString("vo", "null")
    lib.setOptionString("force-window", "no")
    lib.detachSurface()
    attached = false
  }

  // mpv reports on its own thread; events go to JS from the main thread.
  private fun emit(block: () -> Unit) = post(block)

  override fun event(eventId: Int) {
    if (eventId != MpvEvent.MPV_EVENT_FILE_LOADED) return
    emit {
      val lib = mpv ?: return@emit
      fileLoaded = true
      applySubtitle(lib)
      val duration = lib.getPropertyDouble("duration") ?: 0.0
      onLoad(mapOf("duration" to duration, "currentTime" to (lib.getPropertyDouble("time-pos") ?: startSeconds)))
    }
  }

  override fun eventEndFile(reason: Int, error: Int) {
    emit {
      when (reason) {
        MpvEndFileReason.MPV_END_FILE_REASON_EOF -> onEnd(mapOf())
        MpvEndFileReason.MPV_END_FILE_REASON_ERROR -> onError(mapOf("message" to "mpv Fehler $error"))
      }
    }
  }

  override fun eventProperty(property: String, value: Double) {
    if (property != "time-pos") return
    position = value
    // time-pos changes every frame; JS only needs about one update per second.
    if (Math.abs(value - lastProgress) < 1) return
    lastProgress = value
    emit { onProgress(mapOf("currentTime" to value)) }
  }

  override fun eventProperty(property: String, value: Boolean) {
    when (property) {
      "paused-for-cache" -> emit { onBuffering(mapOf("buffering" to value)) }
      "core-idle" -> emit { onPlayingChange(mapOf("playing" to !value)) }
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    apply()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    release()
  }
}
