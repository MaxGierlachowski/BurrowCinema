package io.mxgi.burrowcinema.storeupdate

import android.app.Activity
import android.content.Context
import android.os.Build
import androidx.core.content.pm.PackageInfoCompat
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Google Play In-App Updates, flexible flow. Nothing talks to Play before `check` is called. */
class StoreUpdateModule : Module() {
  private var manager: AppUpdateManager? = null
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val listener = InstallStateUpdatedListener { state ->
    if (state.installStatus() == InstallStatus.DOWNLOADED) sendEvent("onDownloaded")
  }

  private fun updates(): AppUpdateManager =
    manager ?: AppUpdateManagerFactory.create(context.applicationContext).also {
      it.registerListener(listener)
      manager = it
    }

  override fun definition() = ModuleDefinition {
    Name("StoreUpdate")
    Events("onDownloaded")

    Constant("version") { packageInfo().versionName ?: "" }
    Constant("build") { PackageInfoCompat.getLongVersionCode(packageInfo()).toString() }

    AsyncFunction("installFacts") { mapOf("installer" to installer()) }

    /** The version Play offers this user, null when there is none or its download is still running. */
    AsyncFunction("check") { promise: Promise ->
      updates().appUpdateInfo
        .addOnSuccessListener { info ->
          val downloaded = info.installStatus() == InstallStatus.DOWNLOADED
          val available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
          promise.resolve(
            if (!downloaded && !available) null
            else mapOf(
              "version" to info.availableVersionCode().toString(),
              "downloaded" to downloaded,
              "flexible" to info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE),
            )
          )
        }
        .addOnFailureListener { promise.reject(PlayException(it)) }
    }

    /** Google's dialog. True after yes or no, false when Play could not start the update. */
    AsyncFunction("start") { promise: Promise ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      updates().appUpdateInfo
        .onSuccessTask { info -> updates().startUpdateFlow(info, activity, AppUpdateOptions.defaultOptions(AppUpdateType.FLEXIBLE)) }
        .addOnSuccessListener { result -> promise.resolve(result == Activity.RESULT_OK || result == Activity.RESULT_CANCELED) }
        .addOnFailureListener { promise.reject(PlayException(it)) }
    }

    /** Installs the downloaded update and restarts the app. */
    AsyncFunction("complete") { promise: Promise ->
      updates().completeUpdate()
        .addOnSuccessListener { promise.resolve(null) }
        .addOnFailureListener { promise.reject(PlayException(it)) }
    }

    OnDestroy { manager?.unregisterListener(listener) }
  }

  private fun packageInfo() = context.packageManager.getPackageInfo(context.packageName, 0)

  @Suppress("DEPRECATION")
  private fun installer(): String? = runCatching {
    val packages = context.packageManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) packages.getInstallSourceInfo(context.packageName).installingPackageName
    else packages.getInstallerPackageName(context.packageName)
  }.getOrNull()
}

private class PlayException(cause: Throwable) : CodedException("ERR_PLAY_UPDATE", cause.message, cause)
