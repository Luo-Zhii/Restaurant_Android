package vn.bepam.app.ui.screens

import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import vn.bepam.app.data.*
import vn.bepam.app.ui.components.*

private val SORTS = listOf(null to "Theo thực đơn", "popular" to "Được gọi nhiều", "price_asc" to "Giá thấp → cao", "price_desc" to "Giá cao → thấp", "rating" to "Đánh giá cao")

/**
 * Thêm món vào giỏ: món có tuỳ chọn → mở bottom sheet, không có → thêm luôn.
 * Trả về hàm gọi + phần UI sheet phải đặt trong cây Compose.
 */
@Composable
fun rememberAddToCart(): Pair<(Int) -> Unit, @Composable () -> Unit> {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var sheetFor by remember { mutableStateOf<DishDetail?>(null) }
    val add: (Int) -> Unit = { id ->
        scope.launch {
            safe { dish(id) }.onSuccess { d ->
                if (d.options.isEmpty()) {
                    Cart.add(d.toDish())
                    Toast.makeText(context, "Đã thêm ${d.name}", Toast.LENGTH_SHORT).show()
                } else sheetFor = d
            }.onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
        }
    }
    val ui: @Composable () -> Unit = {
        sheetFor?.let { d ->
            OptionsSheet(d, onDismiss = { sheetFor = null }) { qty, opts ->
                Cart.add(d.toDish(), qty, opts)
                sheetFor = null
                Toast.makeText(context, "Đã thêm $qty × ${d.name}", Toast.LENGTH_SHORT).show()
            }
        }
    }
    return add to ui
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MenuScreen(nav: NavHostController) {
    var query by rememberSaveable { mutableStateOf("") }
    var course by rememberSaveable { mutableStateOf<String?>(null) }
    var sort by rememberSaveable { mutableStateOf<String?>(null) }
    var hideAllergic by rememberSaveable { mutableStateOf(true) }
    var dishes by remember { mutableStateOf<List<Dish>?>(null) }
    var signatures by remember { mutableStateOf<List<Dish>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var sortOpen by remember { mutableStateOf(false) }
    val lines by Cart.lines.collectAsStateWithLifecycle()
    val table by Cart.table.collectAsStateWithLifecycle()
    val addTo by Cart.addToOrder.collectAsStateWithLifecycle()
    val user by Session.user.collectAsStateWithLifecycle()
    val settings by Settings.value.collectAsStateWithLifecycle()
    val (addToCart, addSheet) = rememberAddToCart()
    val voiceSearch = rememberVoiceSearch { query = it }

    val allergies = user?.allergyList.orEmpty()
    val exclude = if (hideAllergic && allergies.isNotEmpty()) allergies.joinToString(",") else null

    LaunchedEffect(reload) { Settings.refresh() }
    LaunchedEffect(exclude, reload) { safe { dishes(signature = "1", excludeAllergens = exclude) }.onSuccess { signatures = it } }
    LaunchedEffect(query, course, sort, exclude, reload) {
        if (dishes != null) delay(300) // gõ tìm kiếm: chờ người dùng dừng gõ
        error = null
        safe { dishes(query.ifBlank { null }, sort = sort, course = course, excludeAllergens = exclude) }
            .onSuccess { dishes = it }.onFailure { error = it.message }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(settings.restaurant.name, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            user?.let { "Kính chào, ${it.full_name.substringAfterLast(' ')}" } ?: "Ẩm thực Việt đương đại",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
                actions = {
                    AssistChip(
                        onClick = { nav.navigate("scanTable") },
                        label = { Text(table?.second?.let { "Bàn ${it.code}" } ?: "Quét QR bàn") },
                        leadingIcon = { Icon(Icons.Rounded.QrCodeScanner, null, Modifier.size(18.dp)) },
                    )
                    Spacer(Modifier.width(8.dp))
                },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { nav.navigate("ai") },
                icon = { Icon(Icons.Rounded.AutoAwesome, null) },
                text = { Text("Hỏi trợ lý") },
                containerColor = MaterialTheme.colorScheme.primaryContainer,
            )
        },
        bottomBar = {
            if (lines.isNotEmpty()) Surface(tonalElevation = 3.dp) {
                Button(
                    onClick = { nav.navigate("cart") },
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp).heightIn(min = 52.dp),
                ) {
                    Icon(Icons.Rounded.ShoppingBag, null)
                    Spacer(Modifier.width(8.dp))
                    Text("Xem món đã chọn · ${lines.sumOf { it.qty }}")
                    Spacer(Modifier.weight(1f))
                    Text(money(Cart.subtotal(lines)))
                }
            }
        },
    ) { pad ->
        val browsing = query.isBlank() && course == null && sort == null
        // Đệm đáy chừa chỗ nút nổi "Hỏi trợ lý" — không thì nó che nút "Thử lại" / món cuối danh sách
        LazyColumn(Modifier.padding(pad).fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
            if (addTo != null) item {
                Surface(color = MaterialTheme.colorScheme.tertiaryContainer, modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("Đang gọi thêm cho đơn ${addTo!!.code}", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                        TextButton(onClick = { Cart.startAddTo(null) }) { Text("Bỏ") }
                    }
                }
            }
            item {
                val t = table
                if (t != null) TableServicePanel(t.first, t.second.code, Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
                else ReserveBanner(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) { nav.navigate("reserve") }
            }
            item {
                OutlinedTextField(
                    value = query, onValueChange = { query = it },
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                    placeholder = { Text("Tìm món, nguyên liệu (không dấu cũng được)") },
                    leadingIcon = { Icon(Icons.Rounded.Search, null) },
                    trailingIcon = {
                        if (query.isNotEmpty()) IconButton({ query = "" }) { Icon(Icons.Rounded.Close, "Xoá") }
                        else IconButton(voiceSearch) { Icon(Icons.Rounded.Mic, "Tìm bằng giọng nói") }
                    },
                    singleLine = true, shape = RoundedCornerShape(28.dp),
                )
            }
            item {
                LazyRow(contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item { FilterChip(course == null, { course = null }, { Text("Tất cả") }) }
                    items(Labels.COURSES) { c -> FilterChip(course == c, { course = if (course == c) null else c }, { Text(Labels.course(c)) }) }
                    item {
                        Box {
                            AssistChip(
                                onClick = { sortOpen = true },
                                label = { Text(SORTS.first { it.first == sort }.second) },
                                leadingIcon = { Icon(Icons.Rounded.SwapVert, null, Modifier.size(18.dp)) },
                            )
                            DropdownMenu(sortOpen, { sortOpen = false }) {
                                SORTS.forEach { (k, label) ->
                                    DropdownMenuItem({ Text(label) }, { sort = k; sortOpen = false },
                                        trailingIcon = { if (k == sort) Icon(Icons.Rounded.Check, null) })
                                }
                            }
                        }
                    }
                }
            }
            if (allergies.isNotEmpty()) item {
                Row(
                    Modifier.fillMaxWidth()
                        .toggleable(hideAllergic, role = Role.Switch) { hideAllergic = it }
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.HealthAndSafety, null, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Ẩn món tôi dị ứng", style = MaterialTheme.typography.bodyLarge)
                        Text(allergies.joinToString(", "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Switch(hideAllergic, null)
                }
            }
            if (browsing && signatures.isNotEmpty()) {
                item { CourseHeader("Món đặc trưng của bếp trưởng", Modifier.padding(horizontal = 16.dp)) }
                item {
                    LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(signatures, key = { it.id }) { d -> SignatureCard(d, { nav.navigate("dish/${d.id}") }, { addToCart(d.id) }) }
                    }
                }
            }
            when {
                error != null && dishes == null -> item { ErrorMessage(error!!, { reload++ }) }
                dishes == null -> item { Loading() }
                dishes!!.isEmpty() -> item { Message("Không có món phù hợp", "Thử từ khoá khác hoặc bỏ bộ lọc", Icons.Outlined.SearchOff) }
                sort == null -> {
                    // Nhóm theo course như thực đơn in
                    val groups = dishes!!.groupBy { it.course }
                    Labels.COURSES.filter { groups.containsKey(it) }.forEach { c ->
                        item(key = "h-$c") { CourseHeader(Labels.course(c), Modifier.padding(horizontal = 16.dp)) }
                        items(groups[c]!!, key = { it.id }) { d ->
                            DishRow(d, lines.filter { it.dish.id == d.id }.sumOf { it.qty }, allergies, { nav.navigate("dish/${d.id}") }, { addToCart(d.id) })
                        }
                    }
                }
                else -> items(dishes!!, key = { it.id }) { d ->
                    DishRow(d, lines.filter { it.dish.id == d.id }.sumOf { it.qty }, allergies, { nav.navigate("dish/${d.id}") }, { addToCart(d.id) })
                }
            }
        }
    }
    addSheet()
}

@Composable
private fun ReserveBanner(modifier: Modifier, onClick: () -> Unit) {
    Card(
        onClick = onClick, modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Đặt bàn trước", style = MaterialTheme.typography.titleLarge)
                Text("Chọn giờ, khu Sảnh / VIP / Sân thượng, dịp đặc biệt", style = MaterialTheme.typography.bodySmall)
            }
            Icon(Icons.Rounded.EventSeat, null, Modifier.size(36.dp), tint = MaterialTheme.colorScheme.primary)
        }
    }
}

/** Khách đang ngồi bàn (đã quét QR): gọi phục vụ / xin hoá đơn / xin nước */
@Composable
fun TableServicePanel(token: String, code: String, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var sending by remember { mutableStateOf<String?>(null) }
    var sent by remember { mutableStateOf<Map<String, Boolean>>(emptyMap()) }
    fun send(kind: String) = scope.launch {
        sending = kind
        safe { serviceRequest(ServiceReq(token, kind)) }
            .onSuccess {
                sent = sent + (kind to true)
                Toast.makeText(context,
                    if (it.duplicate) "Yêu cầu đã được gửi trước đó — nhân viên đang tới bàn $code"
                    else "Đã báo: ${Labels.service(kind)} — bàn $code", Toast.LENGTH_LONG).show()
            }
            .onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
        sending = null
    }
    Card(modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh)) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.TableRestaurant, null, tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(8.dp))
                Text("Bạn đang ngồi bàn $code", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    Triple("call_waiter", "Gọi phục vụ", Icons.Rounded.RoomService),
                    Triple("bill", "Xin hoá đơn", Icons.Rounded.Receipt),
                    Triple("water", "Xin nước", Icons.Rounded.LocalDrink),
                ).forEach { (kind, label, icon) ->
                    OutlinedButton(
                        onClick = { send(kind) }, enabled = sending == null, modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 6.dp),
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            if (sending == kind) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                            else Icon(if (sent[kind] == true) Icons.Rounded.CheckCircle else icon, null, Modifier.size(20.dp))
                            Text(label, style = MaterialTheme.typography.labelSmall, maxLines = 1)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SignatureCard(d: Dish, onOpen: () -> Unit, onAdd: () -> Unit) {
    Card(onClick = onOpen, modifier = Modifier.width(240.dp)) {
        Box(Modifier.fillMaxWidth().height(150.dp)) {
            NetImage(d.image_url, Modifier.fillMaxSize(), corner = 0.dp, placeholderText = d.name)
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.75f)))))
            Column(Modifier.align(Alignment.BottomStart).padding(12.dp)) {
                SignatureBadge()
                Text(d.name, color = Color.White, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(money(d.price), Modifier.weight(1f), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
            if (!d.sold_out) FilledTonalIconButton(onAdd, Modifier.size(40.dp)) { Icon(Icons.Rounded.Add, "Thêm ${d.name}") }
            else Text("Hết món", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium)
        }
    }
}

@Composable
private fun DishRow(d: Dish, inCart: Int, allergies: List<String>, onOpen: () -> Unit, onAdd: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box {
            NetImage(d.image_url, Modifier.size(92.dp), placeholderText = d.name)
            if (d.sold_out) Surface(
                color = Color.Black.copy(alpha = 0.6f), contentColor = Color.White,
                shape = RoundedCornerShape(12.dp), modifier = Modifier.matchParentSize(),
            ) { Box(contentAlignment = Alignment.Center) { Text("Hết món", fontWeight = FontWeight.Bold) } }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(d.name, Modifier.weight(1f, fill = false), style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (d.is_signature) { Spacer(Modifier.width(6.dp)); Icon(Icons.Rounded.Star, "Signature", Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary) }
            }
            Text(d.description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
            AllergenChips(d.allergens, allergies)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(if (d.price == 0) "Mời" else money(d.price), style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                Stars(d.avg_rating)
                if (!d.sold_out && d.can_make != null && d.can_make in 1..5)
                    Text("Còn ${d.can_make} suất", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error)
            }
        }
        if (!d.sold_out) {
            BadgedBox(badge = { if (inCart > 0) Badge { Text("$inCart") } }) {
                FilledTonalIconButton(onClick = onAdd, modifier = Modifier.size(44.dp)) { Icon(Icons.Rounded.Add, "Thêm ${d.name}") }
            }
        }
    }
}

/** Bottom sheet tuỳ chọn: nhóm bắt buộc chọn 1 (radio), nhóm thêm chọn nhiều (checkbox); giá cập nhật */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OptionsSheet(d: DishDetail, onDismiss: () -> Unit, onAdd: (Int, List<DishOption>) -> Unit) {
    val groups = d.options.groupBy { it.group_name }
    val picked = remember {
        mutableStateMapOf<Int, Boolean>().apply {
            // chọn sẵn lựa chọn đầu của mỗi nhóm bắt buộc
            groups.values.filter { g -> g.any { it.required } }.forEach { g -> put(g.first().id, true) }
        }
    }
    var qty by remember { mutableIntStateOf(1) }
    val chosen = d.options.filter { picked[it.id] == true }
    val missing = groups.filter { (_, g) -> g.any { it.required } && g.none { picked[it.id] == true } }.keys
    val unit = d.price + chosen.sumOf { it.price_delta }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
            Text(d.name, style = MaterialTheme.typography.headlineSmall)
            Text(money(d.price), color = MaterialTheme.colorScheme.primary)
            groups.forEach { (name, opts) ->
                val required = opts.any { it.required }
                CourseHeader(name + if (required) " · bắt buộc chọn 1" else " · tuỳ chọn thêm")
                opts.forEach { o ->
                    val sel = picked[o.id] == true
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp)
                            .then(
                                if (required) Modifier.selectable(sel, role = Role.RadioButton) {
                                    opts.forEach { picked.remove(it.id) }; picked[o.id] = true
                                } else Modifier.toggleable(sel, role = Role.Checkbox) { picked[o.id] = it },
                            ),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (required) RadioButton(sel, null) else Checkbox(sel, null)
                        Spacer(Modifier.width(8.dp))
                        Text(o.name, Modifier.weight(1f))
                        if (o.price_delta != 0) Text((if (o.price_delta > 0) "+" else "") + money(o.price_delta), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton({ if (qty > 1) qty-- }) { Icon(Icons.Rounded.Remove, "Bớt") }
                Text("$qty", style = MaterialTheme.typography.titleMedium)
                IconButton({ if (qty < 50) qty++ }) { Icon(Icons.Rounded.Add, "Thêm") }
                Spacer(Modifier.width(8.dp))
                Button({ onAdd(qty, chosen) }, Modifier.weight(1f).heightIn(min = 52.dp), enabled = missing.isEmpty()) {
                    Text(if (missing.isEmpty()) "Thêm · ${money(unit * qty)}" else "Chọn ${missing.first()}")
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DishScreen(nav: NavHostController, id: Int) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var dish by remember { mutableStateOf<DishDetail?>(null) }
    var recs by remember { mutableStateOf<List<Recommend>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var qty by remember { mutableIntStateOf(1) }
    var reviewOpen by remember { mutableStateOf(false) }
    var sheetOpen by remember { mutableStateOf(false) }
    val user by Session.user.collectAsStateWithLifecycle()
    val (addToCart, addSheet) = rememberAddToCart()

    LaunchedEffect(id, reload) {
        error = null
        safe { dish(id) }.onSuccess { dish = it }.onFailure { error = it.message }
        safe { recommend(id) }.onSuccess { recs = it }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(dish?.let { Labels.course(it.course) } ?: "Chi tiết món") },
                navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
            )
        },
        bottomBar = {
            dish?.takeIf { !it.sold_out }?.let { d ->
                Surface(tonalElevation = 3.dp) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (d.options.isEmpty()) {
                            IconButton({ if (qty > 1) qty-- }) { Icon(Icons.Rounded.Remove, "Bớt") }
                            Text("$qty", style = MaterialTheme.typography.titleMedium)
                            IconButton({ if (qty < 50) qty++ }) { Icon(Icons.Rounded.Add, "Thêm") }
                            Spacer(Modifier.width(8.dp))
                        }
                        Button(onClick = {
                            if (d.options.isNotEmpty()) sheetOpen = true
                            else {
                                Cart.add(d.toDish(), qty)
                                Toast.makeText(context, "Đã thêm $qty × ${d.name}", Toast.LENGTH_SHORT).show()
                                nav.popBackStack()
                            }
                        }, Modifier.weight(1f).heightIn(min = 52.dp)) {
                            Text(if (d.options.isNotEmpty()) "Chọn tuỳ chọn · từ ${money(d.price)}" else "Thêm · ${money(d.price * qty)}")
                        }
                    }
                }
            }
        },
    ) { pad ->
        val d = dish
        when {
            d == null && error != null -> ErrorMessage(error!!, { reload++ }, Modifier.padding(pad))
            d == null -> Loading(Modifier.padding(pad))
            else -> LazyColumn(Modifier.padding(pad).fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item { NetImage(d.image_url, Modifier.fillMaxWidth().aspectRatio(4f / 3f), corner = 20.dp, placeholderText = d.name) }
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (d.is_signature) SignatureBadge()
                        Text(d.name, style = MaterialTheme.typography.headlineMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(if (d.price == 0) "Mời" else money(d.price), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
                            Stars(d.avg_rating, 16.dp)
                            Text("~${d.prep_minutes} phút", style = MaterialTheme.typography.bodySmall)
                            if (d.sold_out) StatusChip("Hết món", MaterialTheme.colorScheme.error)
                        }
                        if (d.description.isNotBlank()) Text(d.description, style = MaterialTheme.typography.bodyLarge)
                        if (d.allergens.isNotEmpty()) {
                            Text("Chất gây dị ứng", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 4.dp))
                            AllergenChips(d.allergens, user?.allergyList.orEmpty())
                        }
                    }
                }
                d.pairing?.let { p ->
                    item { CourseHeader("Gợi ý rượu đi kèm") }
                    item {
                        Card(onClick = { nav.navigate("dish/${p.id}") }, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                            Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                NetImage(p.image_url, Modifier.size(64.dp), placeholderText = p.name)
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(p.name, style = MaterialTheme.typography.titleMedium)
                                    if (p.description.isNotBlank()) Text(p.description, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    Text(money(p.price), color = MaterialTheme.colorScheme.primary)
                                }
                                FilledTonalIconButton({ addToCart(p.id) }) { Icon(Icons.Rounded.WineBar, "Thêm ${p.name}") }
                            }
                        }
                    }
                }
                if (recs.isNotEmpty()) {
                    item { CourseHeader("Thực khách hay gọi kèm") }
                    item {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(recs, key = { it.id }) { r ->
                                Card(onClick = { nav.navigate("dish/${r.id}") }, modifier = Modifier.width(150.dp)) {
                                    NetImage(r.image_url, Modifier.fillMaxWidth().height(90.dp), corner = 0.dp, placeholderText = r.name)
                                    Column(Modifier.padding(8.dp)) {
                                        Text(r.name, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(money(r.price), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                                        Text("${(r.confidence * 100).toInt()}% gọi cùng", style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }
                }
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CourseHeader("Đánh giá (${d.reviews.size})", Modifier.weight(1f))
                        if (user != null) TextButton({ reviewOpen = true }) {
                            Icon(Icons.Rounded.RateReview, null, Modifier.size(18.dp)); Spacer(Modifier.width(4.dp)); Text("Viết đánh giá")
                        }
                    }
                }
                if (d.reviews.isEmpty()) item { Text("Chưa có đánh giá nào.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                items(d.reviews, key = { it.id }) { r ->
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(r.full_name ?: "Khách", Modifier.weight(1f), style = MaterialTheme.typography.labelLarge)
                                Text("★".repeat(r.rating) + "☆".repeat(5 - r.rating), color = MaterialTheme.colorScheme.primary)
                            }
                            if (r.comment.isNotBlank()) Text(r.comment, style = MaterialTheme.typography.bodyMedium)
                            if (r.image_url != null) NetImage(r.image_url, Modifier.fillMaxWidth().height(160.dp))
                            Text(dateTime(r.created_at), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
    addSheet()
    if (sheetOpen) dish?.let { d ->
        OptionsSheet(d, { sheetOpen = false }) { q, opts ->
            Cart.add(d.toDish(), q, opts); sheetOpen = false
            Toast.makeText(context, "Đã thêm $q × ${d.name}", Toast.LENGTH_SHORT).show()
            nav.popBackStack()
        }
    }

    if (reviewOpen) ReviewDialog(
        onDismiss = { reviewOpen = false },
        onSubmit = { rating, comment, uri, done ->
            scope.launch {
                val res = safe {
                    val img = uri?.let { Images.filePart("image", Images.jpegBytes(context, it)) }
                    review(id, mapOf("rating" to "$rating".part(), "comment" to comment.part()), img)
                }
                done(res.exceptionOrNull()?.message)
                if (res.isSuccess) { reviewOpen = false; reload++; Toast.makeText(context, "Cảm ơn bạn đã đánh giá!", Toast.LENGTH_SHORT).show() }
            }
        },
    )
}

@Composable
private fun ReviewDialog(onDismiss: () -> Unit, onSubmit: (Int, String, Uri?, (String?) -> Unit) -> Unit) {
    val context = LocalContext.current
    var rating by remember { mutableIntStateOf(5) }
    var comment by remember { mutableStateOf("") }
    var photo by remember { mutableStateOf<Uri?>(null) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    var pendingCam by remember { mutableStateOf<Uri?>(null) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { if (it != null) photo = it }
    val shoot = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> if (ok) photo = pendingCam }

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Đánh giá món") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                StarPicker(rating) { rating = it }
                OutlinedTextField(comment, { comment = it }, label = { Text("Nhận xét") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton({ pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) { Text("Chọn ảnh") }
                    OutlinedButton({ Images.newCameraUri(context).also { pendingCam = it; shoot.launch(it) } }) { Text("Chụp ảnh") }
                }
                if (photo != null) NetImagePreview(photo!!)
                err?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            Button(enabled = !busy, onClick = { busy = true; err = null; onSubmit(rating, comment, photo) { busy = false; err = it } }) {
                Text(if (busy) "Đang gửi…" else "Gửi")
            }
        },
        dismissButton = { TextButton(onDismiss, enabled = !busy) { Text("Huỷ") } },
    )
}

@Composable
fun StarPicker(value: Int, onChange: (Int) -> Unit) {
    Row {
        (1..5).forEach { i ->
            IconButton({ onChange(i) }) {
                Icon(if (i <= value) Icons.Rounded.Star else Icons.Rounded.StarOutline, "$i sao", tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
fun NetImagePreview(uri: Uri, modifier: Modifier = Modifier.fillMaxWidth().height(140.dp)) {
    coil3.compose.AsyncImage(uri, null, modifier, contentScale = androidx.compose.ui.layout.ContentScale.Crop)
}

/**
 * Tìm món bằng giọng nói: RecognizerIntent tiếng Việt (vi-VN). Trả hàm mở hộp thoại nói;
 * kết quả đầu tiên được điền vào ô tìm kiếm.
 */
@Composable
fun rememberVoiceSearch(onResult: (String) -> Unit): () -> Unit {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        res.data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let(onResult)
    }
    return {
        val intent = android.content.Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "vi-VN")
            .putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, "Nói tên món, ví dụ: phở bò")
            .putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        try { launcher.launch(intent) }
        catch (_: android.content.ActivityNotFoundException) {
            Toast.makeText(context, "Máy chưa có dịch vụ nhận dạng giọng nói (Google)", Toast.LENGTH_LONG).show()
        }
    }
}
