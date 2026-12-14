package app.tabstocks.widget

import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.format.DateUtils
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.RemoteViews
import app.tabstocks.MainActivity
import app.tabstocks.R
import java.text.NumberFormat
import java.util.Currency
import java.util.concurrent.Executors
import java.util.concurrent.Future

private val mintGreen = Color.rgb(125, 231, 188)
private val red = Color.rgb(255, 145, 154)
private val muted = Color.rgb(161, 175, 185)

class StockPriceWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) render(context, manager, id, WidgetSelections.get(context, id))
        if (ids.any { WidgetSelections.get(context, it) != null }) StockWidgetRefresh.schedule(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        render(context, manager, id, WidgetSelections.get(context, id), options)
    }

    override fun onDeleted(context: Context, ids: IntArray) = WidgetSelections.remove(context, ids)

    companion object {
        internal fun render(
            context: Context,
            manager: AppWidgetManager,
            id: Int,
            quote: WidgetQuote?,
            options: Bundle = manager.getAppWidgetOptions(id),
        ) {
            val views = RemoteViews(context.packageName, R.layout.stock_price_widget)
            val configure = PendingIntent.getActivity(
                context, id, WidgetStockPicker.intent(context, id),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_settings, configure)
            if (quote == null) {
                views.setOnClickPendingIntent(R.id.widget_content, configure)
                manager.updateAppWidget(id, fitToHost(context, views, options))
                return
            }

            val open = Intent(Intent.ACTION_VIEW, Uri.parse("tabstocks://stock/${quote.mint}"), context, MainActivity::class.java)
            views.setOnClickPendingIntent(R.id.widget_content, PendingIntent.getActivity(
                context, id, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            ))
            views.setTextViewText(R.id.widget_ticker, quote.ticker)
            val price = quote.price?.let { value ->
                NumberFormat.getCurrencyInstance().apply {
                    currency = Currency.getInstance("USD")
                    minimumFractionDigits = 2
                    maximumFractionDigits = if (value < 0.01) 6 else 2
                }.format(value)
            }
            views.setTextViewText(R.id.widget_price, price ?: context.getString(R.string.widget_price_unavailable))
            quote.change?.takeIf { price != null }?.let { change ->
                views.setViewVisibility(R.id.widget_change, View.VISIBLE)
                views.setTextViewText(R.id.widget_change, context.getString(R.string.widget_change_24h, percent(change / 100)))
                views.setTextColor(R.id.widget_change, colorFor(change))
            }
            if (price != null && quote.quoteTime > 0) {
                val stale = quote.stale || System.currentTimeMillis() - quote.quoteTime >= 2 * DateUtils.HOUR_IN_MILLIS
                val dateFlags = DateUtils.FORMAT_SHOW_TIME or if (stale) {
                    DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH
                } else 0
                val time = DateUtils.formatDateTime(context, quote.quoteTime, dateFlags)
                val status = if (stale) context.getString(R.string.widget_last_quote, time) else time
                views.setViewVisibility(R.id.widget_status, View.VISIBLE)
                views.setTextViewText(R.id.widget_status, status)
            }

            val hasChart = quote.history.size >= 2
            if (hasChart) {
                val move = (quote.history.last() - quote.history.first()) / quote.history.first()
                val color = colorFor(move)
                views.setViewVisibility(R.id.widget_chart, View.VISIBLE)
                views.setViewVisibility(R.id.widget_chart_status, View.GONE)
                views.setImageViewBitmap(R.id.widget_chart, sparkline(quote.history, color))
                views.setContentDescription(R.id.widget_chart, context.getString(R.string.widget_chart_accessibility, percent(move)))
            } else {
                views.setTextViewText(R.id.widget_chart_status, context.getString(R.string.widget_chart_unavailable))
            }
            val chartSource = quote.historySource.takeIf { hasChart }
            val source = quote.priceSource.takeIf { price != null } ?: chartSource
            val separateChartSource = chartSource?.takeUnless { it == source }
            val showSource = price != null || hasChart
            views.setViewVisibility(R.id.widget_source, if (showSource) View.VISIBLE else View.GONE)
            if (showSource) {
                val label = source?.label ?: context.getString(R.string.widget_legacy_sources)
                val url = source?.url ?: "https://brand.coingecko.com/resources/attribution-guide"
                views.setTextViewText(R.id.widget_source, context.getString(R.string.widget_source, label))
                views.setOnClickPendingIntent(R.id.widget_source, sourceLink(context, id, url))
            }
            views.setViewVisibility(R.id.widget_period, if (hasChart) View.VISIBLE else View.GONE)
            views.setTextViewText(R.id.widget_period, separateChartSource?.let {
                context.getString(R.string.widget_chart_source, it.label)
            } ?: context.getString(R.string.widget_period))
            views.setOnClickPendingIntent(R.id.widget_period, separateChartSource?.let { sourceLink(context, id, it.url) })
            manager.updateAppWidget(id, fitToHost(context, views, options))
        }

        private fun sourceLink(context: Context, id: Int, url: String) = PendingIntent.getActivity(
            context, id, Intent(Intent.ACTION_VIEW, Uri.parse(url)),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        @Suppress("DEPRECATION")
        private fun fitToHost(context: Context, views: RemoteViews, options: Bundle): RemoteViews {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return views
            // A launcher may reuse the inflated view after changing its size.
            views.setViewLayoutHeight(
                android.R.id.background, ViewGroup.LayoutParams.MATCH_PARENT.toFloat(), TypedValue.COMPLEX_UNIT_PX,
            )
            val resources = context.resources
            val maxHeight = resources.getDimension(R.dimen.widget_max_height) / resources.displayMetrics.density
            val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
                .orEmpty().distinct().take(16)
            if (sizes.isEmpty()) {
                if (options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) > maxHeight) {
                    views.setViewLayoutHeightDimen(android.R.id.background, R.dimen.widget_max_height)
                }
                return views
            }
            if (sizes.none { it.height > maxHeight }) return views

            val capped = RemoteViews(views).apply {
                setViewLayoutHeightDimen(android.R.id.background, R.dimen.widget_max_height)
            }
            if (sizes.all { it.height > maxHeight }) return capped
            return RemoteViews(sizes.associateWith { size -> if (size.height > maxHeight) capped else views })
        }

        private fun percent(value: Double): String {
            val formatter = NumberFormat.getPercentInstance().apply {
                minimumFractionDigits = 2
                maximumFractionDigits = 2
            }
            return (if (value > 0) "+" else "") + formatter.format(value)
        }

        private fun colorFor(value: Double) = when {
            value > 0 -> mintGreen
            value < 0 -> red
            else -> muted
        }

        private fun sparkline(values: List<Double>, color: Int): Bitmap {
            val width = 400
            val height = 100
            val padding = 7f
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            val low = values.min()
            val high = values.max()
            val line = Path()
            var endY = 0f
            for ((index, value) in values.withIndex()) {
                val x = padding + (width - 2 * padding) * index / values.lastIndex
                val relativeY = if (low == high) 0.5 else (high - value) / (high - low)
                endY = padding + (height - 2 * padding) * relativeY.toFloat()
                if (index == 0) line.moveTo(x, endY) else line.lineTo(x, endY)
            }
            val area = Path(line).apply {
                lineTo(width - padding, height.toFloat())
                lineTo(padding, height.toFloat())
                close()
            }
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = LinearGradient(
                    0f, 0f, 0f, height.toFloat(),
                    (color and 0xffffff) or 0x58000000, (color and 0xffffff) or 0x06000000,
                    Shader.TileMode.CLAMP,
                )
            }
            canvas.drawPath(area, paint)
            paint.shader = null
            paint.color = color
            paint.strokeWidth = 3.5f
            paint.strokeCap = Paint.Cap.ROUND
            paint.strokeJoin = Paint.Join.ROUND
            paint.style = Paint.Style.STROKE
            canvas.drawPath(line, paint)
            paint.style = Paint.Style.FILL
            canvas.drawCircle(width - padding, endY, 5f, paint)
            return bitmap
        }
    }
}

class StockWidgetRefresh : JobService() {
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private var activeJob: JobParameters? = null
    private var task: Future<*>? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val manager = AppWidgetManager.getInstance(this)
        val ids = manager.getAppWidgetIds(ComponentName(this, StockPriceWidget::class.java))
        val selected = ids.asSequence().mapNotNull { id -> WidgetSelections.get(this, id)?.let { id to it } }.toMap()
        if (selected.isEmpty()) return false

        val context = applicationContext
        activeJob = params
        task = worker.submit {
            val catalog = WidgetMarket.load(context).associateBy(WidgetQuote::mint)
            val quotes = mutableMapOf<String, WidgetQuote>()
            for ((id, previous) in selected) {
                if (Thread.currentThread().isInterrupted) return@submit
                val quote = quotes.getOrPut(previous.mint) {
                    val stock = catalog[previous.mint]
                    when {
                        stock == null -> previous.copy(stale = true)
                        stock.stale && stock.price == null && previous.price != null -> previous.copy(stale = true)
                        else -> WidgetMarket.withHistory(context, stock)
                    }
                }
                main.post {
                    if (activeJob === params && WidgetSelections.get(context, id)?.mint == previous.mint) {
                        WidgetSelections.set(context, id, quote)
                        StockPriceWidget.render(context, manager, id, quote)
                    }
                }
            }
            main.post {
                if (activeJob === params) {
                    activeJob = null
                    task = null
                    jobFinished(params, false)
                }
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        activeJob = null
        task?.cancel(true)
        task = null
        return true
    }

    override fun onDestroy() {
        activeJob = null
        worker.shutdownNow()
        super.onDestroy()
    }

    companion object {
        private const val jobId = 3813

        fun schedule(context: Context) {
            val scheduler = context.getSystemService(JobScheduler::class.java)
            // Replacing an already running job also guarantees a newly configured widget is included.
            scheduler.schedule(JobInfo.Builder(jobId, ComponentName(context, StockWidgetRefresh::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .build())
        }
    }
}
