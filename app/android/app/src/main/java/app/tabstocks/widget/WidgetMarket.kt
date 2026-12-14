package app.tabstocks.widget

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale

internal val stockMintPattern = Regex("[1-9A-HJ-NP-Za-km-z]{32,44}")

internal enum class WidgetMarketSource(val label: String, val url: String) {
    GECKO_TERMINAL("GeckoTerminal", "https://www.geckoterminal.com"),
    COIN_GECKO("CoinGecko", "https://www.coingecko.com");

    companion object {
        // The API includes both names when GeckoTerminal supplies the market data.
        fun read(value: String) = entries.firstOrNull { value.contains(it.label) }
    }
}

internal data class WidgetQuote(
    val mint: String,
    val ticker: String,
    val name: String,
    val issuer: String,
    val price: Double?,
    val change: Double?,
    val quoteTime: Long,
    val stale: Boolean,
    val history: List<Double>,
    val priceSource: WidgetMarketSource?,
    val historySource: WidgetMarketSource?,
) {
    val subtitle get() = listOf(name, issuer).filter(String::isNotBlank).joinToString(" · ")

    fun toJson() = JSONObject()
        .put("mint", mint)
        .put("ticker", ticker)
        .put("name", name)
        .put("issuer", issuer)
        .put("priceUsd", price)
        .put("change24h", change)
        .put("quoteTime", quoteTime)
        .put("stale", stale)
        .put("trend7d", JSONArray(history))
        .put("priceSource", priceSource?.label)
        .put("historySource", historySource?.label)

    companion object {
        fun read(
            stock: JSONObject,
            snapshotTime: Long = 0,
            snapshotStale: Boolean = false,
            snapshotSource: WidgetMarketSource? = null,
        ): WidgetQuote? {
            val mint = stock.optString("mint")
            val ticker = stock.optString("ticker")
            if (!stockMintPattern.matches(mint) || ticker.isBlank()) return null
            val trend = stock.optJSONArray("trend7d")
            val history = (0 until (trend?.length() ?: 0)).mapNotNull { index ->
                trend!!.optDouble(index).takeIf { it.isFinite() && it > 0 }
            }
            return WidgetQuote(
                mint, ticker, stock.optString("name", ticker),
                if (stock.isNull("issuer")) "" else stock.optString("issuer"),
                stock.optDouble("priceUsd").takeIf { it.isFinite() && it > 0 },
                stock.optDouble("change24h").takeIf(Double::isFinite),
                stock.optLong("quoteTime", apiTime(stock.optString("priceUpdatedAt")) ?: snapshotTime),
                stock.optBoolean("stale", snapshotStale),
                history,
                WidgetMarketSource.read(stock.optString("priceSource")) ?: snapshotSource,
                WidgetMarketSource.read(stock.optString("historySource")) ?: snapshotSource,
            )
        }
    }
}

private fun apiTime(value: String): Long? {
    for (pattern in listOf("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", "yyyy-MM-dd'T'HH:mm:ssXXX")) {
        val date = runCatching { SimpleDateFormat(pattern, Locale.US).apply { isLenient = false }.parse(value) }
            .getOrNull()
        if (date != null) return date.time
    }
    return null
}

internal object WidgetMarket {
    private const val base = "https://api.tabstocks.app/v1/stocks"
    private const val freshForMillis = 90_000
    private var recent = emptyList<WidgetQuote>()
    private var loadedAt = 0L

    @Synchronized
    fun load(context: Context): List<WidgetQuote> {
        val now = System.currentTimeMillis()
        if (recent.isNotEmpty() && now - loadedAt in 0 until freshForMillis) return recent

        val cache = AtomicFile(File(context.cacheDir, "widget-market.json"))
        return try {
            val json = fetch(base)
            val catalog = parseCatalog(json)
            require(catalog.isNotEmpty())
            write(cache, json)
            recent = catalog
            loadedAt = now
            catalog
        } catch (_: Exception) {
            val saved = recent.ifEmpty {
                runCatching { parseCatalog(JSONObject(String(cache.readFully(), Charsets.UTF_8))) }.getOrDefault(emptyList())
            }
            saved.map { it.copy(stale = true) }
        }
    }

    fun withHistory(context: Context, stock: WidgetQuote): WidgetQuote {
        if (stock.history.size > 1) return stock
        val cache = AtomicFile(File(context.cacheDir, "widget-chart-${stock.mint}.json"))
        val chart = runCatching {
            fetch("$base/${stock.mint}/chart?interval=4h").also { write(cache, it) }
        }.getOrElse {
            runCatching { JSONObject(String(cache.readFully(), Charsets.UTF_8)) }.getOrNull()
        }
        val candles = chart?.optJSONArray("candles") ?: return stock
        val end = System.currentTimeMillis() / 1000
        val start = end - 7 * 86_400
        val points = (0 until candles.length()).mapNotNull { index ->
            val candle = candles.optJSONArray(index) ?: return@mapNotNull null
            val close = candle.optDouble(4)
            close.takeIf { candle.optLong(0) in start..end && it.isFinite() && it > 0 }
        }
        return stock.copy(history = points, historySource = WidgetMarketSource.read(chart.optString("source")))
    }

    private fun parseCatalog(json: JSONObject): List<WidgetQuote> {
        val snapshotTime = apiTime(json.optString("fetchedAt")) ?: 0
        val stale = json.optBoolean("stale")
        val source = WidgetMarketSource.read(json.optString("source"))
        val stocks = json.getJSONArray("stocks")
        return (0 until stocks.length()).mapNotNull { index ->
            stocks.optJSONObject(index)?.let { WidgetQuote.read(it, snapshotTime, stale, source) }
        }
    }

    private fun fetch(url: String): JSONObject {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 8_000
            connection.readTimeout = 8_000
            connection.setRequestProperty("Accept", "application/json")
            if (connection.responseCode != HttpURLConnection.HTTP_OK) throw IOException("Market unavailable")
            return connection.inputStream.bufferedReader(Charsets.UTF_8).use { JSONObject(it.readText()) }
        } finally {
            connection.disconnect()
        }
    }

    private fun write(cache: AtomicFile, data: JSONObject) {
        val file = runCatching { cache.startWrite() }.getOrNull() ?: return
        try {
            file.write(data.toString().toByteArray(Charsets.UTF_8))
            cache.finishWrite(file)
        } catch (_: IOException) {
            cache.failWrite(file)
        }
    }
}

internal object WidgetSelections {
    private fun preferences(context: Context) = context.getSharedPreferences("stock_price_widgets", Context.MODE_PRIVATE)

    fun get(context: Context, id: Int): WidgetQuote? = preferences(context).getString(id.toString(), null)?.let {
        runCatching { WidgetQuote.read(JSONObject(it)) }.getOrNull()
    }

    fun set(context: Context, id: Int, quote: WidgetQuote) {
        preferences(context).edit().putString(id.toString(), quote.toJson().toString()).apply()
    }

    fun remove(context: Context, ids: IntArray) {
        val editor = preferences(context).edit()
        ids.forEach { editor.remove(it.toString()) }
        editor.apply()
    }
}
