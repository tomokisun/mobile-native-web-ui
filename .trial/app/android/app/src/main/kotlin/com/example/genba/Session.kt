package com.example.genba

import android.app.Activity
import android.content.Context
import dev.mnwui.contract.AccessToken
import dev.mnwui.shell.SessionProvider

class Session(context: Context) : SessionProvider {
    private val preferences = context.applicationContext.getSharedPreferences("session", Context.MODE_PRIVATE)
    private var token: String?
        get() = preferences.getString("token", null)
        set(value) = preferences.edit().putString("token", value).apply()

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
