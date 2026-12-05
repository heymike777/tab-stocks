const sunrise = ['Sunrise markets', 'https://sunrise.xyz/'];
const sunriseReport = ['Solana Foundation on Sunrise listings', 'https://solana.com/ja/news/how-external-assets-start-trading-on-solana-from-day-one'];
const backpack = ['Backpack Securities product and redemption FAQ', 'https://wallet.backpack.exchange/tokenized-stocks'];
const coingecko = ['CoinGecko guide to tokenized stock data', 'https://www.coingecko.com/learn/track-tokenized-stocks-rwa-data'];
const candles = ['CoinGecko documentation for onchain candles', 'https://docs.coingecko.com/reference/pool-ohlcv-contract-address'];
const tokenMints = ['Solana guide to verifying a token mint', 'https://solana.com/developers/docs/tokens/how-to-verify-a-token'];
const xstocks = ['xStocks issuer FAQ', 'https://xstocks.com/partners/learn'];
const jupiter = ['Jupiter Swap API documentation', 'https://developers.jup.ag/docs/swap'];
const seeker = ['Solana Mobile Seeker', 'https://solanamobile.com/seeker'];

export const hubs = [
  { slug: 'markets', title: 'Markets', heading: 'Stocks & ETFs on Solana', description: 'Explore how U.S. equities and ETFs reach Solana, and get to know the xStocks in TabStocks.', links: ['stocks-on-solana', 'tokenized-etfs', 'xstocks'] },
  { slug: 'learn', title: 'Learn', heading: 'Learn onchain stock trading', description: 'Understand what an equity token represents, how to read its price, and how wallet-signed swaps work in TabStocks.', links: ['tokenized-stocks', 'read-onchain-stock-prices', 'trade-on-solana', 'solana-seeker'] },
  { slug: 'ecosystem', title: 'Ecosystem', heading: 'The onchain stock ecosystem', description: 'Meet the teams that issue assets, bring them to Solana, track their markets, and route swaps.', links: ['sunrise', 'backpack-securities', 'coingecko', 'jupiter'] },
];

export const guides = [
  {
    slug: 'stocks-on-solana', label: 'Stocks on Solana', title: 'Stocks on Solana',
    description: 'How tokenized U.S. stocks reach Solana, trade in onchain markets, and appear in the TabStocks Android app.',
    sections: [
      ['What trades on Solana?', 'A stock market on Solana is a market for an equity-linked token. For example, NVDAx in the TabStocks catalog is an xStocks token linked to NVIDIA. The token can be transferred on Solana, and its issuer documentation describes the exposure and terms that come with holding it.'],
      ['Who does what?', 'Issuers define the product and its backing. Listing infrastructure can help get an official token mint into Solana markets. Data providers follow the trading that takes place, and swap aggregators look for a route when someone requests a trade. A wallet signs the resulting transaction.'],
      ['Why can two NVIDIA tokens differ?', 'A company can have several tokenized versions. Compare the issuer, Solana mint address, and product terms before treating two tickers as equivalent. Different tokens can have different redemption terms, market depth, and prices, even when they reference the same equity.'],
      ['Where TabStocks fits', 'TabStocks brings market charts, a watchlist, and price alerts into an Android app for Solana Mobile Seeker. For supported assets, the app requests a Jupiter swap quote and lets you approve it in Seeker Wallet. The website catalog illustrates the assets you can research in the app.'],
    ],
    sources: [tokenMints, xstocks, sunriseReport], related: ['tokenized-stocks', 'sunrise', 'trade-on-solana'],
  },
  {
    slug: 'tokenized-etfs', label: 'Tokenized ETFs', title: 'Tokenized ETFs on Solana',
    description: 'How Solana ETF tokens relate to funds such as SPY and QQQ, and what the price and liquidity of each token tell you.',
    sections: [
      ['What does an ETF token track?', 'An exchange-traded fund holds a portfolio of assets. A token linked to an ETF references the fund share. In the TabStocks starter catalog, SPYx tracks an ETF designed to follow the S&P 500, and QQQx tracks an ETF designed to follow the Nasdaq-100.'],
      ['The fund and the token have separate markets', 'Fund shares trade on their listing venues. An onchain token can trade in a pool with its own liquidity and recent trades. Its displayed last price can differ from the fund quote, especially when the underlying exchange is closed or the Solana pool trades infrequently.'],
      ['How to compare ETF tokens', 'Start with the fund name and index, then check the token issuer and mint. Look for how the issuer handles distributions, who may redeem, and what the venue quotes for the amount you request. The fund label tells you what the token references. Pool depth affects how it trades.'],
    ],
    sources: [xstocks, candles], related: ['xstocks', 'read-onchain-stock-prices', 'stocks-on-solana'],
  },
  {
    slug: 'xstocks', label: 'xStocks', title: 'xStocks on Solana',
    description: 'What xStocks tokens represent, how to identify their Solana markets, and which examples appear in TabStocks.',
    sections: [
      ['What are xStocks?', 'xStocks are equity-linked tokens issued by Backed Assets (JE) Limited. The issuer describes its products as backed by underlying securities held in custody. The individual offering documents explain the product structure, eligible users, and any redemption process.'],
      ['Which xStocks appear in TabStocks?', 'The starter catalog includes NVDAx, TSLAx, MSFTx, GOOGLx, SPYx, and QQQx. Match the company or fund to the exact Solana mint when comparing a listing with another venue. Stock and ETF tokens can share very similar symbols across issuers.'],
      ['How corporate actions reach the token', 'The issuer describes adjustments for events such as dividends and splits. On Solana, the displayed token balance can reflect a scaling factor even when the raw onchain balance stays constant. The issuer terms are the reference for how a particular action is handled.'],
    ],
    sources: [xstocks, tokenMints], related: ['tokenized-etfs', 'backpack-securities', 'tokenized-stocks'],
  },
  {
    slug: 'tokenized-stocks', label: 'What are tokenized stocks?', title: 'What are tokenized stocks?',
    description: 'A practical explanation of equity tokens, the underlying stock, token backing, shareholder rights, and redemption.',
    sections: [
      ['A token points to a product', 'A tokenized stock is a blockchain token with a link to a company’s equity. The exact link comes from the issuer terms. Depending on the structure, the token may convey an entitlement connected to a share or provide exposure to the share price.'],
      ['Backing and rights answer different questions', 'Backing describes what assets an issuer or custodian holds to support the product. Rights describe what a holder can do, such as receive a distribution, transfer the token, or redeem through an eligible account. Look for each of those provisions in the offering documents.'],
      ['The issuer and the mint identify the asset', 'A short ticker is easy to reuse. On Solana a mint address identifies a specific token. Verify that address against the issuer’s published listing before comparing a price or approving a transaction.'],
      ['Example: one company, two products', 'An xStocks version and a Backpack Securities version can reference the same company while their redemption pathways differ. Comparing their documentation and actual Solana markets gives you more information than comparing ticker labels alone.'],
    ],
    sources: [xstocks, backpack, tokenMints], related: ['stocks-on-solana', 'backpack-securities', 'xstocks'],
  },
  {
    slug: 'read-onchain-stock-prices', label: 'Read onchain stock prices', title: 'How to read onchain stock prices',
    description: 'Understand token prices, OHLCV candles, pool liquidity, and why a Jupiter quote can differ from a displayed chart price.',
    sections: [
      ['Identify the price you are looking at', 'A market page may show a price aggregated across venues, the latest observed trade in a pool, or a quote for a specified amount. Check the mint, quote currency, and source. These prices answer different questions, even when they reference the same token.'],
      ['Read the candle and its interval', 'A candlestick groups trades into intervals such as one hour. Its open and close are the first and last prices in the interval, and its high and low mark the range. Volume tracks how much changed hands. A thin or quiet pool may show gaps or long periods without activity.'],
      ['Compare chart price and execution quote', 'A chart records past activity. A swap quote estimates what a route can deliver for the selected size. Compare the quoted output, the minimum received, and the token you will receive before signing. Larger orders can move the price more in shallow liquidity.'],
    ],
    sources: [candles, jupiter], related: ['coingecko', 'jupiter', 'trade-on-solana'],
  },
  {
    slug: 'trade-on-solana', label: 'How onchain trades work', title: 'How stock token trades work on Solana',
    description: 'Follow the TabStocks trade flow from selecting a token to reviewing a Jupiter quote and signing in Seeker Wallet.',
    sections: [
      ['Open the asset in TabStocks', 'Search for a supported stock or ETF token and open its detail page. The detail page shows its chart and data source. Sign in with Seeker Wallet to open the swap controls.'],
      ['Review the swap quote', 'Choose Buy or Sell and enter the amount in the displayed input token. TabStocks asks Jupiter for a route. The review shows the expected output and minimum received. If the quote expires before signing, request a new one.'],
      ['Approve in your wallet', 'Seeker Wallet lets you review and sign the transaction. TabStocks sends the signed transaction for Jupiter to submit on Solana. If the app returns a transaction signature, open it in a Solana explorer to see its chain status.'],
      ['What to check if a swap is unavailable', 'A token can have a chart without having a route for your trade size. Check the returned error and whether a quote is available for that token pair. If submission status is uncertain, check recent wallet activity before trying again.'],
    ],
    sources: [jupiter, seeker], related: ['jupiter', 'solana-seeker', 'read-onchain-stock-prices'],
  },
  {
    slug: 'solana-seeker', label: 'TabStocks on Seeker', title: 'TabStocks on Solana Mobile Seeker',
    description: 'How TabStocks uses Seeker Wallet for Android sign-in, watchlists, price alerts, and wallet-signed swaps.',
    sections: [
      ['Explore the market on Android', 'TabStocks shows stock and ETF tokens, market prices, and candlestick charts. The Markets view is available before signing in. The wallet flow for account features is designed for Solana Mobile Seeker with its wallet set up.'],
      ['Connect once, approve each trade', 'Use Connect with Seeker in the app and approve the sign-in message in your wallet. That message opens your TabStocks session for watchlists and alerts. Each swap has a separate quote and wallet approval.'],
      ['Get a price alert on your phone', 'Open a supported asset and set a target price. In the Alerts tab, enable notifications to receive the price alert on your Android device. The alert opens the associated asset so you can review the current market before acting.'],
    ],
    sources: [seeker, ['Solana Mobile guide to Seed Vault Wallet', 'https://solanamobile.com/blog/seed-vault-wallet-solana-seekers-native-mobile-wallet']], related: ['trade-on-solana', 'stocks-on-solana', 'read-onchain-stock-prices'],
  },
  {
    slug: 'sunrise', label: 'Sunrise', title: 'Sunrise and tokenized stocks on Solana',
    description: 'How Sunrise brings assets and liquidity into Solana markets and how an issuer-designated mint fits into that process.',
    sections: [
      ['What does Sunrise do?', 'Sunrise helps launch assets into the Solana trading ecosystem. The service works across listings, liquidity, and distribution so wallets and trading apps can use the same asset identifier. Its markets cover tokenized equities as well as other types of assets.'],
      ['What makes a mint canonical?', 'A canonical mint is the Solana token address an issuer designates as its official version. The Solana Foundation describes how Sunrise uses Wormhole Native Token Transfers for certain assets to bring an issuer-designated mint into Solana markets. Other tokens that reference the same asset can still exist.'],
      ['How does it relate to stock issuers?', 'Backpack Securities is an example of an issuer whose tokenized stock products have reached Solana through Sunrise. The issuer defines the product terms, while the listing helps users find a market for that mint. Market depth, data coverage, and swap availability vary by asset and venue.'],
      ['Where to look up a listing', 'Use Sunrise’s markets to browse its listings. To compare one with a token you see elsewhere, match the Solana mint and then check the issuer terms. Each app has its own supported catalog.'],
    ],
    sources: [sunrise, sunriseReport], related: ['backpack-securities', 'stocks-on-solana', 'jupiter'],
  },
  {
    slug: 'backpack-securities', label: 'Backpack Securities', title: 'Backpack Securities tokenized stocks',
    description: 'How Backpack Securities issues stock and ETF tokens on Solana and how its redemption model works for eligible accounts.',
    sections: [
      ['What does Backpack Securities issue?', 'Backpack describes a line of tokenized stocks and ETFs on Solana linked to corresponding brokerage holdings. Its product materials explain how supported shares may be withdrawn as tokens and deposited back for a corresponding brokerage entitlement, subject to eligibility and product terms.'],
      ['How redemption works', 'Backpack’s FAQ describes depositing the token to an eligible Backpack Exchange account. Backpack burns the deposited token and credits the corresponding entitlement to the account. Transfers to other brokerages are a separate step, with availability covered by Backpack’s current terms.'],
      ['How Backpack and Sunrise fit together', 'Backpack Securities handles its tokenized stock product. Sunrise has helped distribute certain Backpack-issued assets into Solana markets. A Solana wallet can display the token and a trading venue can quote a swap where supported. The issuer remains the source for redemption and custody terms.'],
      ['How to check a market', 'Use Backpack’s published asset list to verify the mint and then compare it with the address shown on the venue. Some of the same equities also appear as xStocks, with their own issuer, liquidity, and terms.'],
    ],
    sources: [backpack, sunriseReport], related: ['sunrise', 'xstocks', 'tokenized-stocks'],
  },
  {
    slug: 'coingecko', label: 'CoinGecko', title: 'Tracking tokenized stocks with CoinGecko',
    description: 'How CoinGecko and GeckoTerminal report tokenized stocks, Solana pool prices, liquidity, and candlestick data.',
    sections: [
      ['What CoinGecko tracks', 'CoinGecko catalogs tokenized equity products and collects market data on them. Its real-world asset data can group token products linked to the same underlying stock. For a specific trade, identify the individual product and its chain before using prices from a broader group.'],
      ['What GeckoTerminal tracks', 'GeckoTerminal focuses on onchain trading pools. Pool data can show a pair’s recent trades, liquidity, and open, high, low, close, and volume over selected intervals. Comparing pools for the same mint helps explain differences in recent activity and price.'],
      ['How TabStocks uses market data', 'The TabStocks market screen labels its data source. Its backend supports CoinGecko for catalog and market data and uses GeckoTerminal for pricing and candles. Quotes inside the trade flow come from Jupiter for the amount selected.'],
      ['Finding the right chart', 'Match the Solana mint first. Then confirm that the chart uses the intended pool and quote currency. Pool-specific charts can show different high and low prices even when both pools trade the same token.'],
    ],
    sources: [coingecko, candles], related: ['read-onchain-stock-prices', 'jupiter', 'stocks-on-solana'],
  },
  {
    slug: 'jupiter', label: 'Jupiter', title: 'Jupiter swaps for Solana stock tokens',
    description: 'How Jupiter routes swaps for supported Solana stock tokens and what to review before signing a TabStocks trade.',
    sections: [
      ['What Jupiter does', 'Jupiter’s Swap API returns routes for exchanging tokens on Solana. Its order endpoint builds a quote for the specific input and output mints and amount. With a wallet specified, a supported order can include a transaction ready for the wallet to sign.'],
      ['What you approve', 'A TabStocks quote shows the expected output and the minimum received. The result depends on the token pair, trade size, and available liquidity. You can compare the quote with the chart, while using the quote and wallet review for the actual transaction details.'],
      ['How the transaction reaches Solana', 'After you approve in Seeker Wallet, TabStocks forwards the signed transaction to Jupiter for submission. The returned transaction signature can be checked in a Solana explorer. A quote alone does not broadcast a swap.'],
    ],
    sources: [jupiter], related: ['trade-on-solana', 'solana-seeker', 'read-onchain-stock-prices'],
  },
];
