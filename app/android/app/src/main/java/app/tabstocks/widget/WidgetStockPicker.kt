package app.tabstocks.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.ListView
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.widget.doAfterTextChanged
import app.tabstocks.R
import java.util.concurrent.Executors

class WidgetStockPicker : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID
    private var catalog = emptyList<WidgetQuote>()
    private var loading = false
    private lateinit var query: EditText
    private lateinit var rows: StockRows
    private lateinit var message: TextView
    private lateinit var retry: View

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        setResult(RESULT_CANCELED, resultIntent())
        if (!isBoundToThisWidget()) {
            finish()
            return
        }

        setContentView(R.layout.widget_stock_picker)
        val root = findViewById<View>(R.id.widget_picker)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, windowInsets ->
            val insets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            windowInsets
        }
        ViewCompat.requestApplyInsets(root)
        findViewById<View>(R.id.widget_cancel).setOnClickListener { finish() }
        query = findViewById(R.id.widget_search)
        message = findViewById(R.id.widget_picker_status)
        retry = findViewById(R.id.widget_picker_retry)
        retry.setOnClickListener { loadCatalog() }
        val list = findViewById<ListView>(R.id.widget_picker_list)
        rows = StockRows()
        list.adapter = rows
        list.setOnItemClickListener { _, _, position, _ -> select(rows.getItem(position)) }
        query.doAfterTextChanged {
            showResults()
            list.setSelection(0)
        }
        loadCatalog()
    }

    private fun loadCatalog() {
        loading = true
        showResults()
        val context = applicationContext
        worker.submit {
            val stocks = WidgetMarket.load(context)
            runOnUiThread {
                if (!isFinishing && !isDestroyed) {
                    catalog = stocks
                    loading = false
                    showResults()
                }
            }
        }
    }

    private fun showResults() {
        val search = query.text.toString().trim()
        val matches = if (search.isEmpty()) catalog else catalog
            .filter { it.ticker.contains(search, ignoreCase = true) || it.subtitle.contains(search, ignoreCase = true) }
            .sortedByDescending { it.ticker.startsWith(search, ignoreCase = true) }
        rows.replace(matches)
        val status = when {
            loading -> R.string.widget_picker_loading
            catalog.isEmpty() -> R.string.widget_picker_unavailable
            matches.isEmpty() -> R.string.widget_picker_no_matches
            else -> null
        }
        message.visibility = if (status == null) View.GONE else View.VISIBLE
        status?.let(message::setText)
        retry.visibility = if (!loading && catalog.isEmpty()) View.VISIBLE else View.GONE
    }

    private fun isBoundToThisWidget(): Boolean =
        widgetId != AppWidgetManager.INVALID_APPWIDGET_ID &&
            AppWidgetManager.getInstance(this).getAppWidgetInfo(widgetId)?.provider ==
                ComponentName(this, StockPriceWidget::class.java)

    private fun select(stock: WidgetQuote) {
        if (!isBoundToThisWidget()) {
            finish()
            return
        }
        WidgetSelections.set(this, widgetId, stock)
        StockPriceWidget.render(this, AppWidgetManager.getInstance(this), widgetId, stock)
        StockWidgetRefresh.schedule(this)
        getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(query.windowToken, 0)
        setResult(RESULT_OK, resultIntent())
        finish()
    }

    private fun resultIntent() = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)

    override fun onDestroy() {
        worker.shutdownNow()
        super.onDestroy()
    }

    private inner class StockRows : BaseAdapter() {
        private var items = emptyList<WidgetQuote>()

        fun replace(items: List<WidgetQuote>) {
            this.items = items
            notifyDataSetChanged()
        }

        override fun getCount() = items.size
        override fun getItem(position: Int) = items[position]
        override fun getItemId(position: Int) = position.toLong()

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val row = convertView ?: layoutInflater.inflate(R.layout.widget_stock_row, parent, false)
            val stock = getItem(position)
            row.findViewById<TextView>(R.id.widget_stock_symbol).text = stock.ticker
            row.findViewById<TextView>(R.id.widget_stock_name).text = stock.subtitle
            return row
        }
    }

    companion object {
        internal fun intent(context: Context, widgetId: Int) =
            Intent(AppWidgetManager.ACTION_APPWIDGET_CONFIGURE, null, context, WidgetStockPicker::class.java)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
    }
}
