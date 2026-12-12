const { withMainApplication } = require('expo/config-plugins')

// Writes every uncaught crash (native, or a fatal JavaScript error that React Native rethrows natively)
// to files/last-crash.txt, so the app can show it on the next start. Released builds otherwise close silently.
const HANDLER = `
    // BurrowCinema crash log
    val previousCrashHandler = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      try {
        java.io.File(filesDir, "last-crash.txt").writeText(android.util.Log.getStackTraceString(error).take(12000))
      } catch (_: Throwable) {
      }
      previousCrashHandler?.uncaughtException(thread, error)
    }
    // The Android log of the previous run, for "Protokoll senden" in the settings: when Android ends the app from
    // outside (lack of memory, on older TVs), nothing else says why. Apps may read their own log lines.
    Thread {
      try {
        val logcat = Runtime.getRuntime().exec(arrayOf("logcat", "-d", "-v", "threadtime", "-t", "4000"))
        val text = logcat.inputStream.bufferedReader().use { it.readText() }
        java.io.File(filesDir, "previous-log.txt").writeText(text.takeLast(300000))
      } catch (_: Throwable) {
      }
    }.start()
    // Crashes in native code, freezes (ANR) and kills for lack of memory never reach the handler above.
    // Android 11 and later remember why the app ended last time, so those get a report too.
    if (android.os.Build.VERSION.SDK_INT >= 30) {
      try {
        val prefs = getSharedPreferences("burrowcinema-exit", MODE_PRIVATE)
        val crashFile = java.io.File(filesDir, "last-crash.txt")
        val exit = getSystemService(android.app.ActivityManager::class.java)
          .getHistoricalProcessExitReasons(packageName, 0, 1).firstOrNull()
        if (exit != null && exit.timestamp > prefs.getLong("seen", 0)) {
          prefs.edit().putLong("seen", exit.timestamp).apply()
          val reasons = mapOf(
            android.app.ApplicationExitInfo.REASON_CRASH_NATIVE to "Absturz im nativen Code",
            android.app.ApplicationExitInfo.REASON_ANR to "App hat nicht mehr reagiert",
            android.app.ApplicationExitInfo.REASON_LOW_MEMORY to "Zu wenig Arbeitsspeicher",
            android.app.ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE to "Zu viele Ressourcen",
            android.app.ApplicationExitInfo.REASON_SIGNALED to "Vom System beendet",
          )
          val reason = reasons[exit.reason]
          val visible = exit.importance <= android.app.ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
          if (reason != null && visible && !crashFile.exists()) {
            val trace = try {
              exit.traceInputStream?.bufferedReader()?.use { it.readText() }
            } catch (_: Throwable) {
              null
            }
            // Native traces are binary (protobuf): keep the readable parts, the function names.
            val readable = trace?.take(20000)?.map { if (it == '\\n' || it in ' '..'~') it else ' ' }?.joinToString("") ?: ""
            crashFile.writeText(
              "$reason (\${exit.description ?: exit.reason})\\n" +
                "\${android.os.Build.MANUFACTURER} \${android.os.Build.MODEL}, Android \${android.os.Build.VERSION.RELEASE}\\n" +
                "Speicher der App: \${exit.pss / 1024} MB\\n\\n$readable"
            )
          }
        }
      } catch (_: Throwable) {
      }
    }
`

module.exports = function withCrashLog(config) {
  return withMainApplication(config, (mod) => {
    const source = mod.modResults.contents
    if (source.includes('BurrowCinema crash log')) return mod
    const anchor = 'super.onCreate()'
    if (!source.includes(anchor)) throw new Error('withCrashLog: super.onCreate() not found in MainApplication')
    mod.modResults.contents = source.replace(anchor, anchor + '\n' + HANDLER)
    return mod
  })
}
