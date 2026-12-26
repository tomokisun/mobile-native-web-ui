package dev.mnwui.shell

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper

/** Whether the device has a network at all. Whether a server answers only a request can tell. */
internal class Connectivity(context: Context, private val onChange: (Boolean) -> Unit) {
    private val manager = context.applicationContext.getSystemService(ConnectivityManager::class.java)

    var isOnline = manager.activeNetwork != null
        private set

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = set(true)
        override fun onLost(network: Network) = set(false)
    }

    init {
        manager.registerDefaultNetworkCallback(callback, Handler(Looper.getMainLooper()))
    }

    private fun set(online: Boolean) {
        if (online == isOnline) return
        isOnline = online
        onChange(online)
    }

    fun close() = manager.unregisterNetworkCallback(callback)
}
