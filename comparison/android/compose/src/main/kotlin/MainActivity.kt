package dev.mnwui.compare.compose

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController

/** The same screens as comparison/content/content.ts, written by hand in Compose. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { MaterialTheme { App() } }
    }
}

@Composable
private fun App() {
    val nav = rememberNavController()
    NavHost(
        nav, "home",
        enterTransition = { slideInHorizontally(tween(300)) { it } },
        exitTransition = { slideOutHorizontally(tween(300)) { -it / 4 } },
        popEnterTransition = { slideInHorizontally(tween(300)) { -it / 4 } },
        popExitTransition = { slideOutHorizontally(tween(300)) { it } },
    ) {
        composable("home") {
            Page("ホーム") {
                item { Band(Color.Red) }
                item { Row(Color.Magenta, "詳細", "補足の文") { nav.navigate("detail") } }
                item { Row(Color.Green, "長い一覧", "補足の文") { nav.navigate("long") } }
                items(28) { Row(Color.LightGray, "お知らせ ${it + 1}", "補足の文 ${it + 1}") { nav.navigate("detail") } }
            }
        }
        composable("detail") {
            Page("詳細") {
                item { Band(Color.Yellow) }
                item { Text("詳細の本文です。".repeat(20), Modifier.padding(16.dp)) }
                items(10) { ListItem({ Text("項目 ${it + 1}") }, trailingContent = { Text("${(it + 1) * 100}円") }) }
            }
        }
        composable("long") {
            Page("長い一覧") {
                item { Band(Color.Yellow) }
                items(1000) { Row(Color.Cyan, "アイテム ${it + 1}", "補足の文 ${it + 1}") { nav.navigate("detail") } }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Page(title: String, content: LazyListScope.() -> Unit) {
    Scaffold(topBar = { TopAppBar({ Text(title) }) }) { LazyColumn(contentPadding = it, content = content) }
}

@Composable
private fun Band(color: Color) = Box(Modifier.fillMaxWidth().height(40.dp).background(color))

@Composable
private fun Row(mark: Color, title: String, subtitle: String, onClick: () -> Unit) = ListItem(
    headlineContent = { Text(title) },
    modifier = Modifier.clickable(onClick = onClick),
    supportingContent = { Text(subtitle) },
    leadingContent = { Box(Modifier.size(40.dp).background(mark)) },
)
