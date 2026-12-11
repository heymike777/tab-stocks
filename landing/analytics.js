(() => {
  const measurementId = document.currentScript?.dataset.measurementId;
  const banner = document.querySelector('.analytics-banner');
  const settings = document.querySelector('[data-analytics-settings]');
  if (!measurementId || !banner || !settings) return;

  const preferenceKey = 'tabstocks.analytics.v1';
  const disableKey = `ga-disable-${measurementId}`;
  const denied = {
    analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
  };
  let choice;
  let loaded = false;
  let pageViewed = false;

  try { choice = localStorage.getItem(preferenceKey); } catch { /* Consent remains scoped to this page. */ }

  function pageLocation() {
    const url = new URL(location.pathname, location.origin);
    const input = new URLSearchParams(location.search);
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id']) {
      const value = input.get(key);
      if (value && /^[a-z0-9_ .-]{1,80}$/i.test(value)) url.searchParams.set(key, value);
    }
    return url.href;
  }

  function send(name, params) {
    if (choice === 'granted' && loaded) window.gtag('event', name, params);
  }

  function start() {
    window[disableKey] = false;
    if (!loaded) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag() { window.dataLayer.push(arguments); };
      window.gtag('consent', 'default', denied);
      window.gtag('set', 'ads_data_redaction', true);
      window.gtag('consent', 'update', { ...denied, analytics_storage: 'granted' });
      window.gtag('js', new Date());
      window.gtag('config', measurementId, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        page_location: pageLocation(),
        page_referrer: document.referrer ? new URL(document.referrer).origin : '',
      });
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
      document.head.append(script);
      loaded = true;
    } else {
      window.gtag('consent', 'update', { ...denied, analytics_storage: 'granted' });
    }
    if (!pageViewed) {
      send('page_view', { page_location: pageLocation(), page_title: document.title });
      pageViewed = true;
    }
  }

  function stop() {
    window[disableKey] = true;
    if (loaded) window.gtag('consent', 'update', denied);
    for (const cookie of ['_ga', `_ga_${measurementId.slice(2)}`]) {
      document.cookie = `${cookie}=; Path=/; Max-Age=0`;
      document.cookie = `${cookie}=; Path=/; Max-Age=0; Domain=${location.hostname}`;
    }
  }

  settings.addEventListener('click', () => {
    banner.hidden = !banner.hidden;
    if (!banner.hidden) banner.querySelector('button').focus();
  });
  for (const button of banner.querySelectorAll('[data-analytics-choice]')) {
    button.addEventListener('click', () => {
      choice = button.dataset.analyticsChoice;
      try { localStorage.setItem(preferenceKey, choice); } catch { /* Consent remains scoped to this page. */ }
      if (choice === 'granted') start();
      else stop();
      banner.hidden = true;
      if (document.activeElement === button) settings.focus({ preventScroll: true });
    });
  }
  window.addEventListener('storage', event => {
    if (event.key !== preferenceKey && event.key !== null) return;
    const previous = choice;
    choice = event.newValue;
    banner.hidden = choice === 'granted' || choice === 'denied';
    if (choice === previous) return;
    if (choice === 'granted') start();
    else if (loaded) stop();
  });
  document.addEventListener('click', event => {
    const link = event.target.closest?.('[data-analytics-cta]');
    if (link) send('site_cta_clicked', { cta: link.dataset.analyticsCta });
  });
  window.addEventListener('tabstocks:market-filter', event => {
    if (['all', 'stock', 'etf'].includes(event.detail)) send('market_filter_changed', { category: event.detail });
  });

  if (choice === 'granted') start();
  else if (choice !== 'denied') banner.hidden = false;
})();
