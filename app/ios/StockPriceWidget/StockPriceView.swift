import SwiftUI
import WidgetKit

struct StockPriceView: View {
    @Environment(\.widgetFamily) private var family
    let entry: StockPriceEntry

    private let text = Color(red: 0.96, green: 0.97, blue: 0.98)
    private let muted = Color(red: 0.63, green: 0.69, blue: 0.73)
    private let green = Color(red: 0.49, green: 0.91, blue: 0.74)
    private let red = Color(red: 1, green: 0.57, blue: 0.60)
    private var chartColor: Color {
        guard let first = entry.history.first, let last = entry.history.last else { return muted }
        return last == first ? muted : last > first ? green : red
    }

    var body: some View {
        Group {
            if family == .systemMedium {
                HStack(alignment: .top, spacing: 16) {
                    VStack(alignment: .leading, spacing: 4) {
                        ticker
                        Text(entry.quote?.name ?? entry.choice.subtitle)
                            .font(.caption).foregroundStyle(muted).lineLimit(1)
                        Spacer(minLength: 4)
                        price
                        Spacer(minLength: 4)
                        status
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    VStack(alignment: .trailing, spacing: 4) {
                        brandMark
                        chart
                    }
                    .frame(maxWidth: .infinity)
                }
            } else {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 4) {
                        ticker
                        Spacer(minLength: 0)
                        brandMark
                    }
                    price
                    chart
                    status
                }
            }
        }
        .widgetURL(URL(string: "tabstocks://stock/" + entry.choice.id))
        .containerBackground(for: .widget) {
            LinearGradient(colors: [Color(red: 0.09, green: 0.13, blue: 0.16),
                                    Color(red: 0.05, green: 0.08, blue: 0.10)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        }
    }

    private var ticker: some View {
        Text(entry.choice.ticker)
            .font(.subheadline.weight(.semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .foregroundStyle(text)
    }

    private var brandMark: some View {
        Image("TabStocksMark")
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(width: 20, height: 20)
            .foregroundStyle(muted)
            .accessibilityHidden(true)
    }

    private var price: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let price = entry.quote?.priceUsd {
                Text(price.formatted(.currency(code: "USD").precision(.fractionLength(price < 0.01 ? 2...6 : 2...2))))
                    .font(.system(size: family == .systemMedium ? 30 : 26, weight: .bold))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.55)
                    .foregroundStyle(text)
                    .accessibilityLabel("Price \(price.formatted(.currency(code: "USD")))")
                if let change = entry.quote?.change24h {
                    HStack(spacing: 4) {
                        Text((change / 100).formatted(.percent.precision(.fractionLength(2)).sign(strategy: .always(includingZero: false))))
                            .monospacedDigit()
                            .foregroundStyle(change == 0 ? muted : change > 0 ? green : red)
                        Text("24h").foregroundStyle(muted)
                    }
                    .font(.caption2.weight(.semibold))
                    .lineLimit(1)
                    .accessibilityElement(children: .combine)
                }
            } else {
                Text("Price unavailable")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
        }
    }

    private var chart: some View {
        VStack(alignment: .trailing, spacing: 1) {
            if entry.history.isEmpty {
                Text("Chart unavailable")
                    .font(.caption2)
                    .foregroundStyle(muted)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                PriceSparkline(values: entry.history, tint: chartColor)
                    .accessibilityLabel("7-day price chart")
                    .accessibilityValue(chartMove)
                Text("7D")
                    .font(.system(size: 9, weight: .semibold))
                    .tracking(0.8)
                    .foregroundStyle(muted)
                    .accessibilityHidden(true)
            }
        }
    }

    private var chartMove: Text {
        guard let first = entry.history.first, let last = entry.history.last, first > 0 else { return Text("") }
        return Text(((last - first) / first).formatted(.percent.precision(.fractionLength(2)).sign(strategy: .always(includingZero: false))))
    }

    private var status: some View {
        Group {
            if entry.preview {
                Text("Sample data")
            } else if let date = entry.quoteDate, entry.quote?.priceUsd != nil {
                if entry.isStale {
                    Text("Last quote \(date.formatted(.dateTime.month(.abbreviated).day().hour().minute()))")
                } else {
                    Text(date.formatted(.dateTime.hour().minute()))
                }
            }
        }
        .font(.system(size: 9))
        .foregroundStyle(muted)
        .lineLimit(1)
        .minimumScaleFactor(0.75)
    }
}

private struct PriceSparkline: View {
    let values: [Double]
    let tint: Color

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let padding: CGFloat = 4
            let low = values.min() ?? 0
            let high = values.max() ?? low
            let points = values.enumerated().map { index, value in
                CGPoint(x: padding + CGFloat(index) / CGFloat(values.count - 1) * max(0, size.width - padding * 2),
                        y: padding + (high == low ? 0.5 : (high - value) / (high - low)) * max(0, size.height - padding * 2))
            }

            if let first = points.first, let last = points.last {
                let line = Path { path in
                    path.move(to: first)
                    path.addLines(Array(points.dropFirst()))
                }
                let area = Path { path in
                    path = line
                    path.addLine(to: CGPoint(x: last.x, y: size.height))
                    path.addLine(to: CGPoint(x: first.x, y: size.height))
                    path.closeSubpath()
                }
                area.fill(LinearGradient(colors: [tint.opacity(0.32), tint.opacity(0.02)],
                                         startPoint: .top, endPoint: .bottom))
                line.stroke(tint, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                Circle()
                    .fill(tint)
                    .frame(width: 6, height: 6)
                    .position(last)
            }
        }
        .accessibilityElement(children: .ignore)
    }
}
