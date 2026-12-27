package com.example.mnwui.demo

import android.app.Activity
import android.content.Context
import dev.mnwui.contract.AccessToken
import dev.mnwui.shell.SessionProvider

/** A pretend login: enough to show where an app plugs in its own. */
class DemoSession(context: Context) : SessionProvider {
    private val preferences = context.applicationContext.getSharedPreferences("demo.session", Context.MODE_PRIVATE)

    override suspend fun accessToken(forceRefresh: Boolean): AccessToken =
        if (preferences.getBoolean("loggedIn", false)) AccessToken(token = "demo-token", expiresAt = System.currentTimeMillis() + 600_000.0)
        else AccessToken()

    override suspend fun login(activity: Activity): Boolean {
        preferences.edit().putBoolean("loggedIn", true).apply()
        return true
    }

    override suspend fun logout() = preferences.edit().clear().apply()
}
