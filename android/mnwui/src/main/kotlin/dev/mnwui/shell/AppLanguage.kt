package dev.mnwui.shell

import android.app.LocaleManager
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import android.text.format.DateFormat
import android.util.Log
import android.view.ContextThemeWrapper
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.Manifest
import dev.mnwui.contract.ShellLanguage
import dev.mnwui.contract.TextDirection
import dev.mnwui.core.Languages
import java.util.Locale

/** The language of the app: the one chosen for it, or the best the bundle has for the device. */
internal class AppLanguage(private val activity: Context, manifest: Manifest) {
    private val locales = manifest.locales.orEmpty().map { it.tag }

    /** Null when the bundle does not declare its languages. */
    val current: ShellLanguage? = run {
        val configured = activity.resources.configuration.locales
        val preferred = List(configured.size()) { configured[it].toLanguageTag() }
        Languages.pick(locales, preferred, chosen(), if (DateFormat.is24HourFormat(activity)) "h23" else "h12")
    }

    /** The activity with the resources of [current]. It carries the activity's window, so dialogs open from it too. */
    val context: Context = current?.let { language ->
        val configuration = Configuration().apply {
            // Everything else stays as the activity has it. Zero stands for a font scale that is not set.
            fontScale = 0f
            setLocales(LocaleList(Locale.forLanguageTag(language.formatLocale).stripExtensions()))
        }
        ContextThemeWrapper(activity, activity.theme).apply { applyOverrideConfiguration(configuration) }
    } ?: activity

    init {
        val flags = activity.applicationInfo.flags
        if (current?.direction == TextDirection.Rtl && flags and ApplicationInfo.FLAG_SUPPORTS_RTL == 0) {
            Log.w("mnwui", "${current.locale} runs from right to left, which needs android:supportsRtl=\"true\" on <application>")
        }
    }

    private val preferences get() = activity.getSharedPreferences("dev.mnwui.language", Context.MODE_PRIVATE)

    /** Since Android 13 the system keeps it and shows it in its settings. */
    private fun chosen(): String? {
        if (locales.isEmpty()) return null
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return preferences.getString("chosen", null)
        return activity.getSystemService(LocaleManager::class.java).applicationLocales[0]?.let { Languages.bestMatch(locales, it.toLanguageTag()) }
    }

    /** The activity has to be created again afterwards. */
    fun choose(tag: String?) {
        if (tag != null && tag !in locales) throw BridgeException("bad_params", "$tag is not in the manifest")
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            preferences.edit().putString("chosen", tag).apply()
        } else {
            activity.getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.forLanguageTags(tag.orEmpty())
        }
    }
}
