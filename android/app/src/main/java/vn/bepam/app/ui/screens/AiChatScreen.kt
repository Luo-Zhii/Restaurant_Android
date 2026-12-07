package vn.bepam.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import kotlinx.coroutines.launch
import vn.bepam.app.data.*
import vn.bepam.app.ui.components.*

private data class ChatItem(val role: String, val text: String, val dishes: List<AiDish> = emptyList(), val source: String? = null, val error: Boolean = false)

private val SUGGESTIONS = listOf(
    "Gợi ý bữa tối 2 người dưới 2 triệu",
    "Món không có hải sản",
    "Rượu nào hợp với bò?",
    "Món signature của bếp trưởng",
    "Tráng miệng nhẹ nhàng",
)

/** Trợ lý AI cho khách: hỏi đáp thực đơn, gợi ý món theo ngân sách/dị ứng, thêm thẳng vào giỏ */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AiChatScreen(nav: NavHostController) {
    val scope = rememberCoroutineScope()
    val lines by Cart.lines.collectAsStateWithLifecycle()
    val user by Session.user.collectAsStateWithLifecycle()
    val chat = remember { mutableStateListOf<ChatItem>() }
    var input by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()
    val (addToCart, addSheet) = rememberAddToCart()

    fun send(text: String) {
        val q = text.trim()
        if (q.isEmpty() || busy) return
        chat += ChatItem("user", q)
        input = ""
        busy = true
        scope.launch {
            val history = chat.filterNot { it.error }.takeLast(12).map { AiMessage(it.role, it.text) }
            safe { aiChat(AiChatReq(history, "guest")) }
                .onSuccess { chat += ChatItem("assistant", it.reply, it.dishes, it.source) }
                .onFailure { chat += ChatItem("assistant", it.message ?: "Trợ lý đang bận, thử lại sau.", error = true) }
            busy = false
        }
    }
    LaunchedEffect(chat.size, busy) { if (chat.isNotEmpty()) listState.animateScrollToItem(chat.size + if (busy) 1 else 0) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("Trợ lý Bếp Ấm")
                        Text("Hỏi về món, rượu, dị ứng, ngân sách", style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                },
                navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
                actions = {
                    if (lines.isNotEmpty()) BadgedBox({ Badge { Text("${lines.sumOf { it.qty }}") } }, Modifier.padding(end = 12.dp)) {
                        IconButton({ nav.navigate("cart") }) { Icon(Icons.Rounded.ShoppingBag, "Giỏ hàng") }
                    }
                },
            )
        },
        bottomBar = {
            Surface(tonalElevation = 3.dp) {
                Row(Modifier.fillMaxWidth().navigationBarsPadding().imePadding().padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        input, { input = it.take(500) }, Modifier.weight(1f),
                        placeholder = { Text("Hỏi trợ lý…") }, maxLines = 3, shape = RoundedCornerShape(24.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    FilledIconButton({ send(input) }, Modifier.size(52.dp), enabled = input.isNotBlank() && !busy) {
                        Icon(Icons.AutoMirrored.Rounded.Send, "Gửi")
                    }
                }
            }
        },
    ) { pad ->
        LazyColumn(Modifier.padding(pad).fillMaxSize(), state = listState, contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.AutoAwesome, null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Text("Kính chào${user?.let { " " + it.full_name.substringAfterLast(' ') } ?: " quý khách"}!",
                                style = MaterialTheme.typography.titleMedium)
                        }
                        Text("Tôi biết toàn bộ thực đơn hôm nay" + (if (user?.allergyList?.isNotEmpty() == true) " và sẽ tránh các món quý khách dị ứng (${user!!.allergies})" else "") +
                            ". Thử một câu gợi ý:", style = MaterialTheme.typography.bodyMedium)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            SUGGESTIONS.forEach { s -> SuggestionChip({ send(s) }, { Text(s) }, enabled = !busy) }
                        }
                    }
                }
            }
            itemsIndexed(chat) { _, m -> Bubble(m, onOpen = { nav.navigate("dish/$it") }, onAdd = addToCart) }
            if (busy) item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Trợ lý đang soạn câu trả lời…", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
    addSheet()
}

@Composable
private fun Bubble(m: ChatItem, onOpen: (Int) -> Unit, onAdd: (Int) -> Unit) {
    val mine = m.role == "user"
    Column(Modifier.fillMaxWidth(), horizontalAlignment = if (mine) Alignment.End else Alignment.Start) {
        Surface(
            color = when {
                mine -> MaterialTheme.colorScheme.primary
                m.error -> MaterialTheme.colorScheme.errorContainer
                else -> MaterialTheme.colorScheme.surfaceContainerHigh
            },
            contentColor = when {
                mine -> MaterialTheme.colorScheme.onPrimary
                m.error -> MaterialTheme.colorScheme.onErrorContainer
                else -> MaterialTheme.colorScheme.onSurface
            },
            shape = RoundedCornerShape(18.dp, 18.dp, if (mine) 4.dp else 18.dp, if (mine) 18.dp else 4.dp),
            modifier = Modifier.widthIn(max = 320.dp),
        ) { Text(m.text, Modifier.padding(horizontal = 14.dp, vertical = 10.dp), style = MaterialTheme.typography.bodyMedium) }
        if (m.dishes.isNotEmpty()) {
            Spacer(Modifier.height(8.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                items(m.dishes, key = { it.id }) { d ->
                    Card(onClick = { onOpen(d.id) }, modifier = Modifier.width(170.dp)) {
                        NetImage(d.image_url, Modifier.fillMaxWidth().height(100.dp), corner = 0.dp, placeholderText = d.name)
                        Column(Modifier.padding(10.dp)) {
                            Text(d.name, style = MaterialTheme.typography.labelLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(money(d.price), color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
                            Spacer(Modifier.height(6.dp))
                            FilledTonalButton({ onAdd(d.id) }, Modifier.fillMaxWidth(), contentPadding = PaddingValues(horizontal = 8.dp)) {
                                Icon(Icons.Rounded.Add, null, Modifier.size(16.dp)); Spacer(Modifier.width(4.dp)); Text("Thêm vào giỏ")
                            }
                        }
                    }
                }
            }
        }
        m.source?.let {
            Text(if (it == "claude") "Trả lời bởi Claude" else "Gợi ý theo luật của nhà hàng", Modifier.padding(top = 4.dp),
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
