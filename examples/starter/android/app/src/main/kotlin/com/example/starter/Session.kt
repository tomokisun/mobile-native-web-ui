package com.example.starter

import android.app.Activity
import dev.mnwui.contract.AccessToken
import dev.mnwui.shell.SessionProvider

/** Hands the web screens their access token. Replace the bodies with your own login. */
class Session : SessionProvider {
    private var token: String? = null

    override suspend fun accessToken(forceRefresh: Boolean) = AccessToken(token)

    override suspend fun login(activity: Activity): Boolean {
        token = "demo-token"
        return true
    }

    override suspend fun logout() {
        token = null
    }
}
