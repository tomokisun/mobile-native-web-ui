package com.example.starter

import android.app.Activity
import android.content.Context
import dev.mnwui.contract.AccessToken
import dev.mnwui.shell.SessionProvider

/** Hands the web screens their access token. Replace the body of `login` and the ID with your own. */
class Session(context: Context) : SessionProvider {
    // Only this app can read the file.
    private val preferences = context.applicationContext.getSharedPreferences("session", Context.MODE_PRIVATE)
    private var token: String?
        get() = preferences.getString("token", null)
        set(value) = preferences.edit().putString("token", value).apply()

    // Decides whose waiting writes these are, so it must differ for every user.
    override val userId: String? get() = token?.let { "demo-user" }

    override suspend fun accessToken(forceRefresh: Boolean) = AccessToken(token)

    override suspend fun login(activity: Activity): Boolean {
        token = "demo-token"
        return true
    }

    override suspend fun logout() {
        token = null
    }
}
