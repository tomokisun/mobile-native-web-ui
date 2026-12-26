package com.example.mnwui.demo

import android.app.Application
import dev.mnwui.shell.Shell

class DemoApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Shell.prewarm(this)
    }
}
