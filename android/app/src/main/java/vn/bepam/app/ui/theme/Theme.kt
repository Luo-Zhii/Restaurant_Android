package vn.bepam.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Tông nhà hàng cao cấp: than chì + vàng đồng (tối), ngà + đồng thau (sáng)
val Gold = Color(0xFFD4AF6A)
val Bronze = Color(0xFF8C6A2F)

private val Dark = darkColorScheme(
    primary = Gold,
    onPrimary = Color(0xFF2A1F08),
    primaryContainer = Color(0xFF3A2E17),
    onPrimaryContainer = Color(0xFFF3DFB4),
    secondary = Color(0xFF9FC7A8),
    onSecondary = Color(0xFF0E2A15),
    secondaryContainer = Color(0xFF1F3A27),
    onSecondaryContainer = Color(0xFFCDE9D3),
    tertiary = Color(0xFFA9B9E0),
    tertiaryContainer = Color(0xFF26314D),
    onTertiaryContainer = Color(0xFFDCE3F7),
    background = Color(0xFF0F0E0C),
    onBackground = Color(0xFFEDE6DA),
    surface = Color(0xFF0F0E0C),
    onSurface = Color(0xFFEDE6DA),
    surfaceVariant = Color(0xFF2A2621),
    onSurfaceVariant = Color(0xFFBFB5A6),
    surfaceContainerLowest = Color(0xFF0A0908),
    surfaceContainerLow = Color(0xFF151310),
    surfaceContainer = Color(0xFF1A1815),
    surfaceContainerHigh = Color(0xFF221F1B),
    surfaceContainerHighest = Color(0xFF2B2823),
    outline = Color(0xFF6E6558),
    outlineVariant = Color(0xFF3A352E),
    error = Color(0xFFE8897F),
    errorContainer = Color(0xFF4A1C18),
    onErrorContainer = Color(0xFFFFDAD5),
)

private val Light = lightColorScheme(
    primary = Bronze,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFF3E6C9),
    onPrimaryContainer = Color(0xFF2D2106),
    secondary = Color(0xFF3E6B4A),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFD7EBDB),
    onSecondaryContainer = Color(0xFF0E2A15),
    tertiary = Color(0xFF3F5285),
    tertiaryContainer = Color(0xFFDCE3F7),
    onTertiaryContainer = Color(0xFF13203F),
    background = Color(0xFFFAF7F2),
    onBackground = Color(0xFF1E1B16),
    surface = Color(0xFFFAF7F2),
    onSurface = Color(0xFF1E1B16),
    surfaceVariant = Color(0xFFEDE5D8),
    onSurfaceVariant = Color(0xFF5B5245),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFF6F1E9),
    surfaceContainer = Color(0xFFF1EBE1),
    surfaceContainerHigh = Color(0xFFEBE4D8),
    surfaceContainerHighest = Color(0xFFE5DDCF),
    outline = Color(0xFF8A7F70),
    outlineVariant = Color(0xFFD6CCBC),
    error = Color(0xFFB3261E),
    errorContainer = Color(0xFFF9DEDC),
    onErrorContainer = Color(0xFF410E0B),
)

private val Serif = FontFamily.Serif

private val Type = Typography().run {
    copy(
        displaySmall = displaySmall.copy(fontFamily = Serif, fontWeight = FontWeight.Medium),
        headlineMedium = headlineMedium.copy(fontFamily = Serif, fontWeight = FontWeight.Medium),
        headlineSmall = headlineSmall.copy(fontFamily = Serif, fontWeight = FontWeight.Medium),
        titleLarge = titleLarge.copy(fontFamily = Serif, fontWeight = FontWeight.Medium, letterSpacing = 0.3.sp),
        titleMedium = titleMedium.copy(fontWeight = FontWeight.SemiBold),
        labelLarge = labelLarge.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp),
        labelSmall = labelSmall.copy(letterSpacing = 0.8.sp),
    )
}

private val AppShapes = Shapes(
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

@Composable
fun BepAmTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (dark) Dark else Light, typography = Type, shapes = AppShapes, content = content)
}
