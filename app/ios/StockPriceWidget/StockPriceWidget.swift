import AppIntents
import SwiftUI
import WidgetKit

struct WidgetStockChoice: AppEntity {
    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Stock")
    static let defaultQuery = WidgetStockQuery()
    static let apple = Self(id: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp",
                            ticker: "AAPLX", subtitle: "Apple xStock · xStocks")

    let id: String
    let ticker: String
    let subtitle: String

    init(id: String, ticker: String, subtitle: String) {
        self.id = id
        self.ticker = ticker
        self.subtitle = subtitle
    }

    init(_ stock: WidgetStock) {
        self.init(id: stock.mint, ticker: stock.ticker, subtitle: stock.nameAndIssuer)
    }

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(ticker)", subtitle: "\(subtitle)")
    }
}

struct WidgetStockQuery: EntityStringQuery {
    func entities(for identifiers: [WidgetStockChoice.ID]) async throws -> [WidgetStockChoice] {
        let options = await stockChoices()
        return identifiers.compactMap { id in options.first { $0.id == id } }
    }

    func suggestedEntities() async throws -> [WidgetStockChoice] {
        await Array(stockChoices().prefix(24))
    }

    func entities(matching string: String) async throws -> [WidgetStockChoice] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines)
        let options = await stockChoices()
        guard !query.isEmpty else { return Array(options.prefix(24)) }
        let matches = options.filter {
            $0.ticker.localizedCaseInsensitiveContains(query) || $0.subtitle.localizedCaseInsensitiveContains(query)
        }
        let prefixes = matches.filter { $0.ticker.range(of: query, options: [.anchored, .caseInsensitive]) != nil }
        let prefixIDs = Set(prefixes.map(\.id))
        return Array((prefixes + matches.filter { !prefixIDs.contains($0.id) }).prefix(60))
    }

    func defaultResult() async -> WidgetStockChoice? { .apple }

    private func stockChoices() async -> [WidgetStockChoice] {
        let stocks = (try? await WidgetMarketClient.shared.market().market.stocks) ?? []
        let choices = stocks.map(WidgetStockChoice.init)
        return choices.contains { $0.id == WidgetStockChoice.apple.id } ? choices : [.apple] + choices
    }
}

struct StockPriceConfiguration: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Stock Price"
    static let description = IntentDescription("Choose a stock or ETF to track on your Home Screen.")

    @Parameter(title: "Stock")
    var stock: WidgetStockChoice?
}

struct StockPriceEntry: TimelineEntry {
    var date: Date
    let choice: WidgetStockChoice
    var quote: WidgetStock?
    var quoteDate: Date?
    var stale = false
    var history: [Double] = []
    var preview = false

    static var sample: Self {
        Self(date: .now, choice: .apple,
             quote: WidgetStock(mint: WidgetStockChoice.apple.id, ticker: "AAPLX", name: "Apple xStock",
                                issuer: "xStocks", priceUsd: 241.32, change24h: 1.28,
                                priceUpdatedAt: nil, trend7d: nil),
             history: [231, 234, 232, 235, 234, 238, 237, 236, 240, 239, 242, 241, 243, 241, 244],
             preview: true)
    }

    var isStale: Bool {
        stale || quoteDate.map { date.timeIntervalSince($0) >= 2 * 3600 } == true
    }
}

struct StockPriceProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> StockPriceEntry { .sample }

    func snapshot(for configuration: StockPriceConfiguration, in context: Context) async -> StockPriceEntry {
        if context.isPreview { return .sample }
        return await load(configuration)
    }

    func timeline(for configuration: StockPriceConfiguration, in context: Context) async -> Timeline<StockPriceEntry> {
        let entry = await load(configuration)
        let refreshAt = entry.date.addingTimeInterval((entry.quote?.priceUsd == nil ? 15 : 30) * 60)
        var entries = [entry]
        if !entry.isStale, let quoteDate = entry.quoteDate {
            var staleEntry = entry
            staleEntry.date = quoteDate.addingTimeInterval(2 * 3600)
            entries.append(staleEntry)
        }
        return Timeline(entries: entries, policy: .after(refreshAt))
    }

    private func load(_ configuration: StockPriceConfiguration) async -> StockPriceEntry {
        let choice = configuration.stock ?? .apple
        guard let result = try? await WidgetMarketClient.shared.market(),
              let stock = result.market.stocks.first(where: { $0.mint == choice.id }) else {
            return StockPriceEntry(date: .now, choice: choice)
        }
        let history = await WidgetMarketClient.shared.history(for: stock, offline: result.offline, at: .now)
        return StockPriceEntry(date: .now, choice: WidgetStockChoice(stock), quote: stock,
                               quoteDate: WidgetMarketClient.date(stock.priceUpdatedAt ?? result.market.fetchedAt),
                               stale: result.offline || result.market.stale, history: history)
    }
}

@main
struct StockPriceWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "app.tabstocks.stock-price", intent: StockPriceConfiguration.self,
                               provider: StockPriceProvider()) { entry in
            StockPriceView(entry: entry)
        }
        .configurationDisplayName("Price & Chart")
        .description("Track a stock’s latest price and 7-day chart.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
