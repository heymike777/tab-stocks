import Foundation

struct WidgetStock: Decodable, Sendable {
    let mint: String
    let ticker: String
    let name: String
    let issuer: String?
    let priceUsd: Double?
    let change24h: Double?
    let priceUpdatedAt: String?
    let trend7d: [Double]?

    var nameAndIssuer: String {
        [name, issuer].compactMap { $0 }.joined(separator: " · ")
    }

    var history: [Double] {
        let points = (trend7d ?? []).filter { $0.isFinite && $0 > 0 }
        return points.count > 1 ? points : []
    }
}

struct WidgetMarket: Decodable, Sendable {
    let fetchedAt: String
    let stale: Bool
    let stocks: [WidgetStock]
}

struct WidgetCandles: Decodable {
    let candles: [[Double]]

    func history(at date: Date) -> [Double] {
        let end = date.timeIntervalSince1970
        let start = end - 7 * 86_400
        let points = candles.compactMap { candle -> Double? in
            guard candle.count >= 5, (start...end).contains(candle[0]), candle[4] > 0 else { return nil }
            return candle[4]
        }
        return points.count > 1 ? points : []
    }
}

actor WidgetMarketClient {
    static let shared = WidgetMarketClient()
    private static let base = URL(string: "https://api.tabstocks.app/v1/stocks")!
    private var recent: (market: WidgetMarket, date: Date)?
    private var request: Task<WidgetMarket, Error>?

    func market() async throws -> (market: WidgetMarket, offline: Bool) {
        if let recent, Date().timeIntervalSince(recent.date) < 90 {
            return (recent.market, false)
        }

        if let request {
            return try await resolve(request)
        }

        let task = Task {
            let data = try await Self.fetch(Self.base)
            let market = try JSONDecoder().decode(WidgetMarket.self, from: data)
            guard !market.stocks.isEmpty else { throw URLError(.cannotParseResponse) }
            try? data.write(to: Self.cacheFile("market"), options: .atomic)
            return market
        }
        request = task
        defer { request = nil }
        let result = try await resolve(task)
        if !result.offline { recent = (result.market, Date()) }
        return result
    }

    private func resolve(_ task: Task<WidgetMarket, Error>) async throws -> (market: WidgetMarket, offline: Bool) {
        do {
            return (try await task.value, false)
        } catch {
            if let recent { return (recent.market, true) }
            let data = try Data(contentsOf: Self.cacheFile("market"))
            return (try JSONDecoder().decode(WidgetMarket.self, from: data), true)
        }
    }

    func history(for stock: WidgetStock, offline: Bool, at date: Date) async -> [Double] {
        let trend = stock.history
        guard trend.isEmpty, stock.mint.range(of: "^[1-9A-HJ-NP-Za-km-z]{32,44}$", options: .regularExpression) != nil
        else { return trend }

        let cache = Self.cacheFile("chart-" + stock.mint)
        if !offline {
            var url = URLComponents(url: Self.base.appendingPathComponent(stock.mint).appendingPathComponent("chart"),
                                    resolvingAgainstBaseURL: false)!
            url.queryItems = [URLQueryItem(name: "interval", value: "4h")]
            if let data = try? await Self.fetch(url.url!),
               let candles = try? JSONDecoder().decode(WidgetCandles.self, from: data) {
                try? data.write(to: cache, options: .atomic)
                return candles.history(at: date)
            }
        }
        guard let data = try? Data(contentsOf: cache),
              let candles = try? JSONDecoder().decode(WidgetCandles.self, from: data) else { return [] }
        return candles.history(at: date)
    }

    static func date(_ value: String?) -> Date? {
        guard let value else { return nil }
        return (try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true))) ??
            (try? Date(value, strategy: .iso8601))
    }

    private static func fetch(_ url: URL) async throws -> Data {
        var request = URLRequest(url: url, timeoutInterval: 8)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return data
    }

    private static func cacheFile(_ name: String) -> URL {
        URL.cachesDirectory.appendingPathComponent("tabstocks-widget-" + name + ".json")
    }
}
