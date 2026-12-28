package dev.mnwui.blindtest

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.Badge
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController

/**
 * The reference: standard Material 3 parts with no styling of their own.
 * Texts and data are the same as in blindtest/web/src.
 */
@Composable
fun NativeApp(screen: String?) {
    var tab by remember { mutableStateOf(0) }
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) darkColorScheme() else lightColorScheme()) {
        Scaffold(
            contentWindowInsets = WindowInsets(0),
            bottomBar = {
                NavigationBar {
                    NavigationBarItem(tab == 0, { tab = 0 }, { Icon(Icons.Default.ShoppingCart, null) }, label = { Text("商品") })
                    NavigationBarItem(tab == 1, { tab = 1 }, { Icon(Icons.Default.Settings, null) }, label = { Text("設定") })
                }
            },
        ) { padding ->
            Stack(Modifier.padding(padding), if (tab == 0) "items" else "settings", screen)
        }
    }
}

/** Compose has no default for moving between screens, so this is Material's shared axis. */
@Composable
private fun Stack(modifier: Modifier, start: String, screen: String?) {
    val nav = rememberNavController()
    LaunchedEffect(screen) { screen?.let { nav.navigate(it) } }
    val shift = with(LocalDensity.current) { 96.dp.roundToPx() }
    val easing = CubicBezierEasing(0.05f, 0.7f, 0.1f, 1f)
    NavHost(
        nav, startDestination = start, modifier = modifier,
        enterTransition = { slideInHorizontally(tween(400, easing = easing)) { shift } + fadeIn(tween(400, easing = easing)) },
        exitTransition = { slideOutHorizontally(tween(400, easing = easing)) { -shift } },
        popEnterTransition = { slideInHorizontally(tween(250, easing = easing)) { -shift } },
        popExitTransition = { slideOutHorizontally(tween(250, easing = easing)) { shift } + fadeOut(tween(250, easing = easing)) },
    ) {
        composable("items") { ItemsScreen { nav.navigate("items/$it") } }
        composable("settings") { SettingsScreen { nav.navigate("items/1") } }
        composable("items/{id}") { entry -> ItemScreen(items[entry.arguments!!.getString("id")!!.toInt() - 1]) { nav.popBackStack() } }
        composable("inputs") { InputsScreen { nav.popBackStack() } }
        composable("display") { DisplayScreen { nav.popBackStack() } }
    }
}

private data class Item(val id: Int, val name: String, val kind: String, val price: String)

private val items = List(30) { i ->
    val names = listOf("マグカップ", "トートバッグ", "ノート", "デスクライト", "ブランケット")
    val kinds = listOf("キッチン", "ファッション", "文房具", "インテリア", "寝具")
    Item(i + 1, "${names[i % 5]} ${i + 1}", kinds[i % 5], "${1200 + (i * 370) % 8000}円")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LargeTitleScreen(title: String, content: LazyListScope.() -> Unit) {
    val behavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(behavior.nestedScrollConnection),
        contentWindowInsets = WindowInsets(0),
        topBar = { LargeTopAppBar(title = { Text(title) }, scrollBehavior = behavior) },
    ) { padding -> LazyColumn(Modifier.fillMaxSize(), contentPadding = padding, content = content) }
}

@Composable
private fun Header(text: String) = Text(
    text, Modifier.padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 8.dp),
    color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.titleSmall,
)

@Composable
private fun ItemsScreen(open: (Int) -> Unit) = LargeTitleScreen("商品") {
    items(items, key = { it.id }) { item ->
        ListItem(
            headlineContent = { Text(item.name) },
            supportingContent = { Text(item.kind) },
            trailingContent = { Text(item.price) },
            modifier = Modifier.clickable { open(item.id) },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PushedScreen(title: String, back: () -> Unit, content: LazyListScope.() -> Unit) {
    val behavior = TopAppBarDefaults.pinnedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(behavior.nestedScrollConnection),
        contentWindowInsets = WindowInsets(0),
        topBar = {
            TopAppBar(
                title = { Text(title) },
                navigationIcon = { IconButton(back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "戻る") } },
                scrollBehavior = behavior,
            )
        },
    ) { padding -> LazyColumn(Modifier.fillMaxSize(), contentPadding = padding, content = content) }
}

@Composable
private fun ItemScreen(item: Item, back: () -> Unit) {
    var liked by remember { mutableStateOf(false) }
    PushedScreen(item.name, back) {
        item { ListItem(headlineContent = { Text("価格") }, trailingContent = { Text(item.price) }) }
        item { ListItem(headlineContent = { Text("在庫") }, trailingContent = { Text("あり") }) }
        item { ListItem(headlineContent = { Text("発送") }, trailingContent = { Text("1〜2日") }) }
        item { Header("説明") }
        item { ListItem(headlineContent = { Text("毎日の暮らしで長く使えるように、素材と形を見直しました。手になじむ大きさで、しまう場所も選びません。") }) }
        item {
            Column(Modifier.padding(PaddingValues(16.dp)), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Button({}, Modifier.fillMaxWidth()) { Text("カートに入れる") }
                FilledTonalButton({ liked = !liked }, Modifier.fillMaxWidth()) { Text(if (liked) "お気に入り済み" else "お気に入り") }
                TextButton({}, Modifier.fillMaxWidth()) { Text("お店に質問する") }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SettingsScreen(openRecent: () -> Unit) {
    var push by remember { mutableStateOf(true) }
    var mail by remember { mutableStateOf(false) }
    var size by remember { mutableStateOf(1) }
    LargeTitleScreen("設定") {
        item { Header("通知") }
        item { ListItem(headlineContent = { Text("プッシュ通知") }, trailingContent = { Switch(push, { push = it }) }) }
        item { ListItem(headlineContent = { Text("メール") }, trailingContent = { Switch(mail, { mail = it }) }) }
        item {
            Text(
                "おすすめの商品を週に1回お届けします。", Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall,
            )
        }
        item { Header("写真の大きさ") }
        item {
            ListItem(headlineContent = {
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    listOf("小", "標準", "大").forEachIndexed { index, label ->
                        SegmentedButton(size == index, { size = index }, SegmentedButtonDefaults.itemShape(index, 3)) { Text(label) }
                    }
                }
            })
        }
        item { ListItem(headlineContent = { Text("最近見た商品") }, modifier = Modifier.clickable(onClick = openRecent)) }
        item { ListItem(headlineContent = { Text("バージョン") }, trailingContent = { Text("1.0.0") }) }
        item { ListItem(headlineContent = { Text("ログアウト", color = MaterialTheme.colorScheme.error) }, modifier = Modifier.clickable {}) }
    }
}

@Composable
private fun InputsScreen(back: () -> Unit) {
    var name by remember { mutableStateOf("") }
    var town by remember { mutableStateOf("札幌市") }
    var mail by remember { mutableStateOf("hanako@") }
    var gift by remember { mutableStateOf(true) }
    var receipt by remember { mutableStateOf(false) }
    var size by remember { mutableStateOf("M") }
    val place = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)
    PushedScreen("注文", back) {
        item { TextField(name, { name = it }, place, label = { Text("名前") }, singleLine = true) }
        item { TextField(town, { town = it }, place, label = { Text("市区町村") }, supportingText = { Text("番地は次の画面で入力します") }, singleLine = true) }
        item {
            TextField(
                mail, { mail = it }, place, label = { Text("メール") }, isError = true,
                supportingText = { Text("メールアドレスの形で入力してください") }, singleLine = true,
            )
        }
        item { ListItem(headlineContent = { Text("ギフト包装") }, leadingContent = { Checkbox(gift, null) }, modifier = Modifier.clickable { gift = !gift }) }
        item { ListItem(headlineContent = { Text("領収書") }, leadingContent = { Checkbox(receipt, null) }, modifier = Modifier.clickable { receipt = !receipt }) }
        items(listOf("S", "M", "L")) { label ->
            ListItem(headlineContent = { Text(label) }, leadingContent = { RadioButton(size == label, null) }, modifier = Modifier.clickable { size = label })
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DisplayScreen(back: () -> Unit) {
    var volume by remember { mutableFloatStateOf(0.4f) }
    var chosen by remember { mutableStateOf("新着") }
    PushedScreen("再生", back) {
        item {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("新着", "セール", "在庫あり").forEach { name ->
                        val icon = @Composable { Icon(Icons.Default.Check, null, Modifier.size(FilterChipDefaults.IconSize)) }
                        FilterChip(chosen == name, { chosen = name }, { Text(name) }, leadingIcon = if (chosen == name) icon else null)
                    }
                }
                Slider(volume, { volume = it })
                LinearProgressIndicator({ 0.6f }, Modifier.fillMaxWidth())
                Card(Modifier.fillMaxWidth()) { Text("雨の日に聴く曲", Modifier.padding(16.dp)) }
                Card({}, Modifier.fillMaxWidth()) { Text("朝の散歩に合う曲", Modifier.padding(16.dp)) }
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator()
                    Badge { Text("3") }
                }
            }
        }
    }
}
