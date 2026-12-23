const tabs = document.querySelectorAll(".tab");
const content = document.getElementById("content");

let activeTab = "position";

let state = {
  token: "",
  side: "long",
  priceMode: "market",
  entryPrice: "",
  stopLoss: "",
  takeProfit: "",
  riskAmount: "",
  priceSource: null,
  isFetchingPrice: false
};

let riskState = {
  token: "",
  side: "long",
  priceMode: "market",
  positionSizeMode: "usdt",
  positionSizeCurrency: "usdt",
  positionSize: "",
  entryPrice: "",
  stopLoss: "",
  takeProfit: "",
  priceSource: null,
  isFetchingPrice: false
};

let stopLossState = {
  token: "",
  side: "long",
  priceMode: "market",
  positionSizeMode: "usdt",
  positionSizeCurrency: "usdt",
  positionSize: "",
  entryPrice: "",
  riskAmount: "",
  takeProfit: "",
  priceSource: null,
  isFetchingPrice: false
};

const drafts = { position: state, risk: riskState, stoploss: stopLossState };
const draftKey = 'positionlab_calculator_draft';
const quoteRequests = new WeakMap();
const numericDraftFields = ["entryPrice", "stopLoss", "takeProfit", "riskAmount", "positionSize"];
const sources = ['Binance Futures', 'Binance Spot', 'MEXC Futures', 'MEXC Spot'];

function normalizeToken(value) {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function restoreDrafts() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey));
    if (!saved) return;
    if (Object.hasOwn(drafts, saved.activeTab)) activeTab = saved.activeTab;

    for (const [tab, draft] of Object.entries(drafts)) {
      const previous = saved.drafts?.[tab];
      if (!previous) continue;
      if (typeof previous.token === "string") draft.token = normalizeToken(previous.token);
      for (const field of numericDraftFields) {
        const value = previous[field];
        if (Object.hasOwn(draft, field) && (typeof value === "string" || typeof value === "number") &&
            value !== "" && Number.isFinite(Number(value))) {
          draft[field] = String(value);
        }
      }
      if (["long", "short"].includes(previous.side)) draft.side = previous.side;
      if (["market", "limit"].includes(previous.priceMode)) draft.priceMode = previous.priceMode;
      if (["usdt", "units"].includes(previous.positionSizeMode)) draft.positionSizeMode = previous.positionSizeMode;
      if (["usdt", "inr"].includes(previous.positionSizeCurrency)) draft.positionSizeCurrency = previous.positionSizeCurrency;

      if (draft.priceMode === "market" && draft.entryPrice &&
          Number.isFinite(previous.quotedAt) && sources.includes(previous.priceSource)) {
        draft.quotedAt = previous.quotedAt;
        draft.priceSource = previous.priceSource;
      } else if (draft.priceMode === "market") {
        draft.entryPrice = "";
      }
    }
  } catch {
    // Use a fresh draft if the device cannot read storage.
  }
}

function saveDrafts() {
  try {
    localStorage.setItem(draftKey, JSON.stringify({ activeTab, drafts }));
  } catch {
    // The current calculator session remains usable without storage.
  }
}

restoreDrafts();
for (const event of ["input", "change", "click"]) {
  content.addEventListener(event, saveDrafts);
}
window.addEventListener("pagehide", saveDrafts);
window.addEventListener("online", () => {
  const draft = drafts[activeTab];
  if (draft.priceMode === "market" && draft.token && !draft.isFetchingPrice) {
    fetchQuote(activeTab);
  }
});

function marketPriceNote(draft) {
  if (draft.priceMode !== "market") return "";
  if (draft.quotedAt && draft.entryPrice) {
    const time = new Date(draft.quotedAt).toLocaleString();
    return '<p class="input-meta">Last quote received ' + time + '</p>';
  }
  if (draft.priceUnavailable || navigator.onLine === false) {
    return '<p class="input-meta">Market quote unavailable. Choose Limit / Manual Price to enter a price.</p>';
  }
  return "";
}

let tokenCache = {
  tokens: [
    "BTC", "ETH", "BNB", "SOL", "XRP", "ADA", "DOGE", "AVAX", "LINK", "MATIC",
    "DOT", "SHIB", "ARB", "TRX", "OP", "NEAR", "LTC", "BCH", "ATOM", "XMR",
    "ICP", "VET", "FIL", "UNI", "APT", "GMX", "FTM", "LDO", "CRV", "PEPE"
  ],
  lastFetch: 0,
  isLoading: false
};

// Currency conversion constant (single source of truth)
const USDT_TO_INR = 96;

// Helper function to convert USDT to INR
function convertToINR(usdtValue) {
  return usdtValue * USDT_TO_INR;
}

// Helper function to convert INR to USDT
function convertToUSDT(inrValue) {
  return inrValue / USDT_TO_INR;
}

// Helper function to format currency display (USDT with INR equivalent)
function formatCurrencyDisplay(usdtValue) {
  const formattedUsdt = formatPrice(usdtValue);
  const inrValue = convertToINR(usdtValue);
  const formattedInr = Math.floor(inrValue).toLocaleString('en-IN');
  return '$' + formattedUsdt + ' (₹' + formattedInr + ')';
}

// Format numbers with proper decimal places for very small numbers
function formatPrice(num) {
  if (!num || num === 0) return "0";
  
  num = Number(num);
  
  // For very small numbers (< 0.0001), use more decimal places
  if (num < 0.0001 && num > 0) {
    // Show up to 10 decimal places for very small numbers
    let formatted = num.toFixed(10);
    // Remove trailing zeros but keep at least 6 decimal places
    formatted = formatted.replace(/\.?0+$/, '');
    if (formatted.split('.')[1] && formatted.split('.')[1].length < 6) {
      formatted = num.toFixed(6).replace(/\.?0+$/, '');
    }
    return formatted;
  }
  
  // For numbers >= 0.0001, use standard formatting
  if (num < 1) {
    return num.toFixed(6).replace(/\.?0+$/, '');
  } else if (num < 1000) {
    return num.toFixed(2).replace(/\.?0+$/, '');
  } else {
    return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
}

tabs.forEach(function (tab) {
  tab.classList.toggle("active", tab.dataset.tab === activeTab);
  tab.addEventListener("click", function () {
    tabs.forEach(function (t) {
      t.classList.remove("active");
    });
    tab.classList.add("active");
    activeTab = tab.dataset.tab;
    render();
    saveDrafts();
  });
});

function render() {
  if (activeTab === "position") {
    renderPositionSize();
  } else if (activeTab === "risk") {
    renderRiskCalculator();
  } else if (activeTab === "stoploss") {
    renderStopLossCalculator();
  }
}

function renderPositionSize() {
  const priceDisplay = state.isFetchingPrice
    ? "Fetching..."
    : state.entryPrice
    ? "$" + formatPrice(state.entryPrice)
    : "";

  content.innerHTML =
    '<h2>Position Size Calculator</h2>' +
    '<label>Token</label>' +
    '<div class="autocomplete-wrapper">' +
      '<input id="token" type="text" value="' + state.token + '" placeholder="Select token" />' +
      '<div id="tokenSuggestions" class="autocomplete-dropdown"></div>' +
    '</div>' +
    (state.token
      ? '<div id="tvLink" class="tv-link"><a href="https://www.tradingview.com/chart/?symbol=BINANCE:' + state.token.toUpperCase() + 'USDT.P" target="_blank" rel="noopener noreferrer">View chart on TradingView ↗</a></div>'
      : '<div id="tvLink" class="tv-link"></div>') +
    '<label>Position Type</label>' +
    '<div class="toggle">' +
      '<button id="longBtn">Long</button>' +
      '<button id="shortBtn">Short</button>' +
    '</div>' +
    '<label>Price Mode</label>' +
    '<div class="radio-group">' +
      '<label>' +
        '<input type="radio" name="priceMode" value="market" ' + (state.priceMode === "market" ? "checked" : "") + ' />' +
        ' Market Price' + (priceDisplay ? " (" + priceDisplay + ")" : "") +
      '</label>' +
      '<label>' +
        '<input type="radio" name="priceMode" value="limit" ' + (state.priceMode === "limit" ? "checked" : "") + ' />' +
        ' Limit / Manual Price' +
      '</label>' +
    '</div>' +
    '<label>Entry Price</label>' +
    '<input id="entryPrice" type="number" step="any" ' +
    (state.priceMode === "market" ? 'disabled value="' + (state.entryPrice || "") + '"' : 'value="' + (state.entryPrice || "") + '" placeholder="Enter limit price"') +
    ' />' +
    marketPriceNote(state) +
    '<label>Stop Loss Price</label>' +
    '<input id="stopLoss" type="number" step="any" value="' + (state.stopLoss || "") + '" placeholder="Enter stop loss price" />' +
    '<div id="slMeta" class="input-meta"></div>' +
    '<label>Take Profit Price</label>' +
    '<input id="takeProfit" type="number" step="any" value="' + (state.takeProfit || "") + '" placeholder="Enter take profit price" />' +
    '<div id="tpMeta" class="input-meta"></div>' +
    '<div id="rrMeta" class="ratio-meta"></div>' +
    '<label>Risk Amount (USDT)</label>' +
    '<input id="riskAmount" type="number" step="any" value="' + (state.riskAmount || "") + '" placeholder="Enter risk amount" />' +
    '<hr />' +
    '<div id="result"></div>';

  updateSideUI();
  bindPositionEvents();
  calculate();
}

function updateSideUI() {
  const longBtn = document.getElementById("longBtn");
  const shortBtn = document.getElementById("shortBtn");
  if (longBtn && shortBtn) {
    longBtn.classList.toggle("active", state.side === "long");
    shortBtn.classList.toggle("active", state.side === "short");
  }
}

function updateTradingViewLink() {
  const linkDiv = document.getElementById("tvLink");
  if (!linkDiv) return;

  if (!state.token) {
    linkDiv.innerHTML = "";
    return;
  }

  const token = state.token.toUpperCase();
  linkDiv.innerHTML =
    '<a href="https://www.tradingview.com/chart/?symbol=BINANCE:' + token + 'USDT.P" target="_blank" rel="noopener noreferrer">View chart on TradingView ↗</a>';
}

function updateRiskTradingViewLink() {
  const linkDiv = document.getElementById("riskTvLink");
  if (!linkDiv) return;

  if (!riskState.token) {
    linkDiv.innerHTML = "";
    return;
  }

  const token = riskState.token.toUpperCase();
  linkDiv.innerHTML =
    '<a href="https://www.tradingview.com/chart/?symbol=BINANCE:' + token + 'USDT.P" target="_blank" rel="noopener noreferrer">View chart on TradingView ↗</a>';
}

function updateStopLossTradingViewLink() {
  const linkDiv = document.getElementById("stopLossTvLink");
  if (!linkDiv) return;

  if (!stopLossState.token) {
    linkDiv.innerHTML = "";
    return;
  }

  const token = stopLossState.token.toUpperCase();
  linkDiv.innerHTML =
    '<a href="https://www.tradingview.com/chart/?symbol=BINANCE:' + token + 'USDT.P" target="_blank" rel="noopener noreferrer">View chart on TradingView ↗</a>';
}

function bindPositionEvents() {
  const tokenInput = document.getElementById("token");
  const longBtn = document.getElementById("longBtn");
  const shortBtn = document.getElementById("shortBtn");
  const entryPriceInput = document.getElementById("entryPrice");
  const stopLossInput = document.getElementById("stopLoss");
  const takeProfitInput = document.getElementById("takeProfit");
  const riskAmountInput = document.getElementById("riskAmount");

  // Setup token input with autocomplete
  handleTokenInput("token", "tokenSuggestions", "position");

  if (tokenInput) {
    tokenInput.addEventListener("input", function () {
      updateTradingViewLink();
    });
  }

  longBtn.addEventListener("click", function () {
    state.side = "long";
    updateSideUI();
    calculate();
  });

  shortBtn.addEventListener("click", function () {
    state.side = "short";
    updateSideUI();
    calculate();
  });

  if (entryPriceInput) {
    entryPriceInput.addEventListener("input", function (e) {
      state.entryPrice = e.target.value;
      calculate();
    });
  }

  stopLossInput.addEventListener("input", function (e) {
    state.stopLoss = e.target.value;
    calculate();
  });

  takeProfitInput.addEventListener("input", function (e) {
    state.takeProfit = e.target.value;
    calculate();
  });

  riskAmountInput.addEventListener("input", function (e) {
    state.riskAmount = e.target.value;
    calculate();
  });

  document.querySelectorAll('input[name="priceMode"]').forEach(function (radio) {
    radio.addEventListener("change", function (e) {
      state.priceMode = e.target.value;

      if (state.priceMode === "market") {
        if (state.token) {
          fetchMarketPrice();
        }
      } else {
        resetMarketPrice(state);
        renderPositionSize();
      }
    });
  });

  if (state.priceMode === "market" && state.token && !state.entryPrice &&
      !state.isFetchingPrice && !state.priceUnavailable && navigator.onLine !== false) {
    fetchMarketPrice();
  }
}

function renderRiskCalculator() {
  const priceDisplay = riskState.isFetchingPrice
    ? "Fetching..."
    : riskState.entryPrice
    ? "$" + formatPrice(riskState.entryPrice)
    : "";

  content.innerHTML =
    '<h2>Risk Calculator</h2>' +
    '<label>Token</label>' +
    '<div class="autocomplete-wrapper">' +
      '<input id="riskToken" type="text" value="' + riskState.token + '" placeholder="Select token" />' +
      '<div id="riskTokenSuggestions" class="autocomplete-dropdown"></div>' +
    '</div>' +
    (riskState.token
      ? '<div id="riskTvLink" class="tv-link"><a href="https://www.tradingview.com/chart/?symbol=BINANCE:' + riskState.token.toUpperCase() + 'USDT.P" target="_blank" rel="noopener noreferrer">View chart on TradingView ↗</a></div>'
      : '<div id="riskTvLink" class="tv-link"></div>') +
    '<label>Position Type</label>' +
    '<div class="toggle">' +
      '<button id="riskLongBtn">Long</button>' +
      '<button id="riskShortBtn">Short</button>' +
    '</div>' +
    '<label>Price Mode</label>' +
    '<div class="radio-group">' +
      '<label>' +
        '<input type="radio" name="riskPriceMode" value="market" ' + (riskState.priceMode === "market" ? "checked" : "") + ' />' +
        ' Market Price' + (priceDisplay ? " (" + priceDisplay + ")" : "") +
      '</label>' +
      '<label>' +
        '<input type="radio" name="riskPriceMode" value="limit" ' + (riskState.priceMode === "limit" ? "checked" : "") + ' />' +
        ' Limit / Manual Price' +
      '</label>' +
    '</div>' +
    '<label>Entry Price</label>' +
    '<input id="riskEntryPrice" type="number" step="any" ' +
    (riskState.priceMode === "market" ? 'disabled value="' + (riskState.entryPrice || "") + '"' : 'value="' + (riskState.entryPrice || "") + '" placeholder="Enter entry price"') +
    ' />' +
    marketPriceNote(riskState) +
    '<label>Stop Loss Price</label>' +
    '<input id="riskStopLoss" type="number" step="any" value="' + (riskState.stopLoss || "") + '" placeholder="Enter stop loss price" />' +
    '<div id="riskSlMeta" class="input-meta"></div>' +
    '<label>Take Profit Price</label>' +
    '<input id="riskTakeProfit" type="number" step="any" value="' + (riskState.takeProfit || "") + '" placeholder="Enter take profit price" />' +
    '<div id="riskTpMeta" class="input-meta"></div>' +
    '<div id="riskRrMeta" class="ratio-meta"></div>' +
    '<label>Position Size</label>' +
    '<div class="size-mode-options">' +
      '<label>' +
        '<input type="radio" name="positionSizeMode" value="usdt" ' + (riskState.positionSizeMode === "usdt" ? "checked" : "") + ' />' +
        ' In USDT (Notional Value)' +
      '</label>' +
      '<label>' +
        '<input type="radio" name="positionSizeMode" value="units" ' + (riskState.positionSizeMode === "units" ? "checked" : "") + ' />' +
        ' In ' + riskState.token + ' Units' +
      '</label>' +
    '</div>' +
    (riskState.positionSizeMode === "usdt" ? 
      '<div class="currency-toggle">' +
        '<button id="riskPositionSizeUsdtBtn" class="' + (riskState.positionSizeCurrency === "usdt" ? "currency-btn active" : "currency-btn") + '">USDT</button>' +
        '<button id="riskPositionSizeInrBtn" class="' + (riskState.positionSizeCurrency === "inr" ? "currency-btn active" : "currency-btn") + '">INR</button>' +
      '</div>' : '') +
    '<input id="riskPositionSize" type="number" step="any" value="' + 
    (riskState.positionSize ? 
      (riskState.positionSizeCurrency === "usdt" ? riskState.positionSize : Math.floor(convertToINR(Number(riskState.positionSize)))) : "") + 
    '" placeholder="' + (riskState.positionSizeCurrency === "usdt" ? "Enter position size in USDT" : "Enter position size in INR") + '" />' +
    (riskState.positionSizeMode === "usdt" ? 
      '<div class="converted-value" id="riskConvertedValue"></div>' : '') +
    '<hr />' +
    '<div id="riskResult"></div>';

  updateRiskSideUI();
  bindRiskEvents();
  calculateRisk();
}

function updateRiskSideUI() {
  const longBtn = document.getElementById("riskLongBtn");
  const shortBtn = document.getElementById("riskShortBtn");
  if (longBtn && shortBtn) {
    longBtn.classList.toggle("active", riskState.side === "long");
    shortBtn.classList.toggle("active", riskState.side === "short");
  }
}

function updateRiskCurrencyToggle() {
  const usdtBtn = document.getElementById("riskPositionSizeUsdtBtn");
  const inrBtn = document.getElementById("riskPositionSizeInrBtn");
  const positionSizeInput = document.getElementById("riskPositionSize");

  if (usdtBtn && inrBtn && positionSizeInput) {
    if (riskState.positionSizeCurrency === "usdt") {
      usdtBtn.classList.add("active");
      inrBtn.classList.remove("active");
      positionSizeInput.placeholder = "Enter position size in USDT";
    } else {
      usdtBtn.classList.remove("active");
      inrBtn.classList.add("active");
      positionSizeInput.placeholder = "Enter position size in INR";
    }
  }
  updateRiskConvertedValue();
}

function updateRiskConvertedValue() {
  const convertedDiv = document.getElementById("riskConvertedValue");
  if (!convertedDiv) return;

  const inputValue = Number(riskState.positionSize);
  if (!inputValue || inputValue <= 0) {
    convertedDiv.innerHTML = "";
    return;
  }

  if (riskState.positionSizeCurrency === "usdt") {
    const inrValue = convertToINR(inputValue);
    convertedDiv.innerHTML = "≈ ₹" + Math.floor(inrValue).toLocaleString('en-IN') + " INR";
  } else {
    const usdtValue = inputValue;
    convertedDiv.innerHTML = "≈ $" + formatPrice(usdtValue) + " USDT";
  }
}

function bindRiskEvents() {
  const tokenInput = document.getElementById("riskToken");
  const longBtn = document.getElementById("riskLongBtn");
  const shortBtn = document.getElementById("riskShortBtn");
  const positionSizeInput = document.getElementById("riskPositionSize");
  const entryPriceInput = document.getElementById("riskEntryPrice");
  const stopLossInput = document.getElementById("riskStopLoss");
  const takeProfitInput = document.getElementById("riskTakeProfit");

  // Setup token input with autocomplete
  handleTokenInput("riskToken", "riskTokenSuggestions", "risk");

  if (tokenInput) {
    tokenInput.addEventListener("input", function () {
      updateRiskTradingViewLink();
    });
  }

  longBtn.addEventListener("click", function () {
    riskState.side = "long";
    updateRiskSideUI();
    calculateRisk();
  });

  shortBtn.addEventListener("click", function () {
    riskState.side = "short";
    updateRiskSideUI();
    calculateRisk();
  });

  if (positionSizeInput) {
    positionSizeInput.addEventListener("input", function (e) {
      const inputValue = Number(e.target.value);
      if (riskState.positionSizeCurrency === "inr") {
        riskState.positionSize = convertToUSDT(inputValue);
      } else {
        riskState.positionSize = inputValue;
      }
      updateRiskConvertedValue();
      calculateRisk();
    });
  }

  // Currency toggle for position size
  const usdtBtn = document.getElementById("riskPositionSizeUsdtBtn");
  const inrBtn = document.getElementById("riskPositionSizeInrBtn");

  if (usdtBtn && inrBtn) {
    usdtBtn.addEventListener("click", function () {
      riskState.positionSizeCurrency = "usdt";
      updateRiskCurrencyToggle();
      calculateRisk();
    });

    inrBtn.addEventListener("click", function () {
      riskState.positionSizeCurrency = "inr";
      updateRiskCurrencyToggle();
      calculateRisk();
    });
  }

  if (entryPriceInput) {
    entryPriceInput.addEventListener("input", function (e) {
      riskState.entryPrice = e.target.value;
      calculateRisk();
    });
  }

  if (stopLossInput) {
    stopLossInput.addEventListener("input", function (e) {
      riskState.stopLoss = e.target.value;
      calculateRisk();
    });
  }

  if (takeProfitInput) {
    takeProfitInput.addEventListener("input", function (e) {
      riskState.takeProfit = e.target.value;
      calculateRisk();
    });
  }

  document.querySelectorAll('input[name="riskPriceMode"]').forEach(function (radio) {
    radio.addEventListener("change", function (e) {
      riskState.priceMode = e.target.value;

      if (riskState.priceMode === "market") {
        if (riskState.token) {
          fetchRiskMarketPrice();
        }
      } else {
        resetMarketPrice(riskState);
        renderRiskCalculator();
      }
    });
  });

  document.querySelectorAll('input[name="positionSizeMode"]').forEach(function (radio) {
    radio.addEventListener("change", function (e) {
      riskState.positionSizeMode = e.target.value;
      renderRiskCalculator();
    });
  });

  if (riskState.priceMode === "market" && riskState.token && !riskState.entryPrice &&
      !riskState.isFetchingPrice && !riskState.priceUnavailable && navigator.onLine !== false) {
    fetchRiskMarketPrice();
  }
}

function fetchRiskMarketPrice() {
  fetchQuote("risk");
}

function renderStopLossCalculator() {
  const priceDisplay = stopLossState.isFetchingPrice
    ? "Fetching..."
    : stopLossState.entryPrice
    ? "$" + formatPrice(stopLossState.entryPrice)
    : "";

  content.innerHTML =
    '<h2>Stop Loss Calculator</h2>' +
    '<label>Token</label>' +
    '<div class="autocomplete-wrapper">' +
      '<input id="stopLossToken" type="text" value="' + (stopLossState.token || "") + '" placeholder="Select token" />' +
      '<div id="stopLossTokenSuggestions" class="autocomplete-dropdown"></div>' +
    '</div>' +
    (stopLossState.token
      ? '<div id="stopLossTvLink" class="tv-link"><a href="https://www.tradingview.com/chart/?symbol=BINANCE:' + stopLossState.token.toUpperCase() + 'USDT.P" target="_blank" rel="noopener noreferrer">View chart on TradingView ↗</a></div>'
      : '<div id="stopLossTvLink" class="tv-link"></div>') +
    '<label>Position Type</label>' +
    '<div class="toggle">' +
      '<button id="stopLossLongBtn">Long</button>' +
      '<button id="stopLossShortBtn">Short</button>' +
    '</div>' +
    '<label>Price Mode</label>' +
    '<div class="radio-group">' +
      '<label>' +
        '<input type="radio" name="stopLossPriceMode" value="market" ' + (stopLossState.priceMode === "market" ? "checked" : "") + ' />' +
        ' Market Price' + (priceDisplay ? " (" + priceDisplay + ")" : "") +
      '</label>' +
      '<label>' +
        '<input type="radio" name="stopLossPriceMode" value="limit" ' + (stopLossState.priceMode === "limit" ? "checked" : "") + ' />' +
        ' Limit / Manual Price' +
      '</label>' +
    '</div>' +
    '<label>Entry Price</label>' +
    '<input id="stopLossEntryPrice" type="number" step="any" ' +
    (stopLossState.priceMode === "market" ? 'disabled value="' + (stopLossState.entryPrice || "") + '"' : 'value="' + (stopLossState.entryPrice || "") + '" placeholder="Enter entry price"') +
    ' />' +
    marketPriceNote(stopLossState) +
    '<label>Risk Amount (USDT)</label>' +
    '<input id="stopLossRiskAmount" type="number" step="any" value="' + (stopLossState.riskAmount || "") + '" placeholder="Enter risk amount" />' +
    '<label>Take Profit Price</label>' +
    '<input id="stopLossTakeProfit" type="number" step="any" value="' + (stopLossState.takeProfit || "") + '" placeholder="Enter take profit price" />' +
    '<div id="stopLossTpMeta" class="input-meta"></div>' +
    '<div id="stopLossRrMeta" class="ratio-meta"></div>' +
    '<label>Position Size</label>' +
    '<div class="size-mode-options">' +
      '<label>' +
        '<input type="radio" name="stopLossPositionSizeMode" value="usdt" ' + (stopLossState.positionSizeMode === "usdt" ? "checked" : "") + ' />' +
        ' In USDT (Notional Value)' +
      '</label>' +
      '<label>' +
        '<input type="radio" name="stopLossPositionSizeMode" value="units" ' + (stopLossState.positionSizeMode === "units" ? "checked" : "") + ' />' +
        ' In ' + stopLossState.token + ' Units' +
      '</label>' +
    '</div>' +
    (stopLossState.positionSizeMode === "usdt" ? 
      '<div class="currency-toggle">' +
        '<button id="stopLossPositionSizeUsdtBtn" class="' + (stopLossState.positionSizeCurrency === "usdt" ? "currency-btn active" : "currency-btn") + '">USDT</button>' +
        '<button id="stopLossPositionSizeInrBtn" class="' + (stopLossState.positionSizeCurrency === "inr" ? "currency-btn active" : "currency-btn") + '">INR</button>' +
      '</div>' : '') +
    '<input id="stopLossPositionSize" type="number" step="any" value="' + 
    (stopLossState.positionSize ? 
      (stopLossState.positionSizeCurrency === "usdt" ? stopLossState.positionSize : Math.floor(convertToINR(Number(stopLossState.positionSize)))) : "") + 
    '" placeholder="' + (stopLossState.positionSizeCurrency === "usdt" ? "Enter position size in USDT" : "Enter position size in INR") + '" />' +
    (stopLossState.positionSizeMode === "usdt" ? 
      '<div class="converted-value" id="stopLossConvertedValue"></div>' : '') +
    '<hr />' +
    '<div id="stopLossResult"></div>';

  updateStopLossSideUI();
  bindStopLossEvents();
  calculateStopLoss();
}

function updateStopLossSideUI() {
  const longBtn = document.getElementById("stopLossLongBtn");
  const shortBtn = document.getElementById("stopLossShortBtn");
  if (longBtn && shortBtn) {
    longBtn.classList.toggle("active", stopLossState.side === "long");
    shortBtn.classList.toggle("active", stopLossState.side === "short");
  }
}

function updateStopLossCurrencyToggle() {
  const usdtBtn = document.getElementById("stopLossPositionSizeUsdtBtn");
  const inrBtn = document.getElementById("stopLossPositionSizeInrBtn");
  const positionSizeInput = document.getElementById("stopLossPositionSize");

  if (usdtBtn && inrBtn && positionSizeInput) {
    if (stopLossState.positionSizeCurrency === "usdt") {
      usdtBtn.classList.add("active");
      inrBtn.classList.remove("active");
      positionSizeInput.placeholder = "Enter position size in USDT";
    } else {
      usdtBtn.classList.remove("active");
      inrBtn.classList.add("active");
      positionSizeInput.placeholder = "Enter position size in INR";
    }
  }
  updateStopLossConvertedValue();
}

function updateStopLossConvertedValue() {
  const convertedDiv = document.getElementById("stopLossConvertedValue");
  if (!convertedDiv) return;

  const inputValue = Number(stopLossState.positionSize);
  if (!inputValue || inputValue <= 0) {
    convertedDiv.innerHTML = "";
    return;
  }

  if (stopLossState.positionSizeCurrency === "usdt") {
    const inrValue = convertToINR(inputValue);
    convertedDiv.innerHTML = "≈ ₹" + Math.floor(inrValue).toLocaleString('en-IN') + " INR";
  } else {
    const usdtValue = inputValue;
    convertedDiv.innerHTML = "≈ $" + formatPrice(usdtValue) + " USDT";
  }
}

function bindStopLossEvents() {
  const tokenInput = document.getElementById("stopLossToken");
  const longBtn = document.getElementById("stopLossLongBtn");
  const shortBtn = document.getElementById("stopLossShortBtn");
  const positionSizeInput = document.getElementById("stopLossPositionSize");
  const entryPriceInput = document.getElementById("stopLossEntryPrice");
  const riskAmountInput = document.getElementById("stopLossRiskAmount");
  const takeProfitInput = document.getElementById("stopLossTakeProfit");

  // Setup token input with autocomplete
  handleTokenInput("stopLossToken", "stopLossTokenSuggestions", "stoploss");

  if (tokenInput) {
    tokenInput.addEventListener("input", function () {
      updateStopLossTradingViewLink();
    });
  }

  longBtn.addEventListener("click", function () {
    stopLossState.side = "long";
    updateStopLossSideUI();
    calculateStopLoss();
  });

  shortBtn.addEventListener("click", function () {
    stopLossState.side = "short";
    updateStopLossSideUI();
    calculateStopLoss();
  });

  if (positionSizeInput) {
    positionSizeInput.addEventListener("input", function (e) {
      const inputValue = Number(e.target.value);
      if (stopLossState.positionSizeCurrency === "inr") {
        stopLossState.positionSize = convertToUSDT(inputValue);
      } else {
        stopLossState.positionSize = inputValue;
      }
      updateStopLossConvertedValue();
      calculateStopLoss();
    });
  }

  // Currency toggle for position size
  const usdtBtn = document.getElementById("stopLossPositionSizeUsdtBtn");
  const inrBtn = document.getElementById("stopLossPositionSizeInrBtn");

  if (usdtBtn && inrBtn) {
    usdtBtn.addEventListener("click", function () {
      stopLossState.positionSizeCurrency = "usdt";
      updateStopLossCurrencyToggle();
      calculateStopLoss();
    });

    inrBtn.addEventListener("click", function () {
      stopLossState.positionSizeCurrency = "inr";
      updateStopLossCurrencyToggle();
      calculateStopLoss();
    });
  }

  if (entryPriceInput) {
    entryPriceInput.addEventListener("input", function (e) {
      stopLossState.entryPrice = e.target.value;
      calculateStopLoss();
    });
  }

  if (riskAmountInput) {
    riskAmountInput.addEventListener("input", function (e) {
      stopLossState.riskAmount = e.target.value;
      calculateStopLoss();
    });
  }

  if (takeProfitInput) {
    takeProfitInput.addEventListener("input", function (e) {
      stopLossState.takeProfit = e.target.value;
      calculateStopLoss();
    });
  }

  document.querySelectorAll('input[name="stopLossPriceMode"]').forEach(function (radio) {
    radio.addEventListener("change", function (e) {
      stopLossState.priceMode = e.target.value;

      if (stopLossState.priceMode === "market") {
        if (stopLossState.token) {
          fetchStopLossMarketPrice();
        }
      } else {
        resetMarketPrice(stopLossState);
        renderStopLossCalculator();
      }
    });
  });

  document.querySelectorAll('input[name="stopLossPositionSizeMode"]').forEach(function (radio) {
    radio.addEventListener("change", function (e) {
      stopLossState.positionSizeMode = e.target.value;
      renderStopLossCalculator();
    });
  });

  if (stopLossState.priceMode === "market" && stopLossState.token && !stopLossState.entryPrice &&
      !stopLossState.isFetchingPrice && !stopLossState.priceUnavailable && navigator.onLine !== false) {
    fetchStopLossMarketPrice();
  }
}

function calculateStopLoss() {
  const resultDiv = document.getElementById("stopLossResult");
  const tpMeta = document.getElementById("stopLossTpMeta");
  const rrMeta = document.getElementById("stopLossRrMeta");
  if (!resultDiv) return;

  const positionSize = Number(stopLossState.positionSize);
  const entry = Number(stopLossState.entryPrice);
  const riskAmount = Number(stopLossState.riskAmount);
  const tp = Number(stopLossState.takeProfit);

  let rewardPercentage = null;
  let tpError = null;
  let riskPercentage = null;

  if (entry && tp) {
    if (stopLossState.side === "long" && tp <= entry) {
      tpError = "Take Profit must be greater than Entry Price for long positions";
    } else if (stopLossState.side === "short" && tp >= entry) {
      tpError = "Take Profit must be less than Entry Price for short positions";
    } else {
      rewardPercentage = (Math.abs(tp - entry) / entry) * 100;
    }
  }

  if (tpMeta) {
    if (tpError) {
      tpMeta.innerHTML = '<span class="error">' + tpError + '</span>';
    } else if (rewardPercentage !== null) {
      tpMeta.innerHTML = 'Reward: ' + rewardPercentage.toFixed(2) + '%';
    } else {
      tpMeta.innerHTML = "";
    }
  }

  if (!positionSize || !entry || !riskAmount) {
    resultDiv.innerHTML = "";
    if (rrMeta) rrMeta.innerHTML = "";
    return;
  }

  // Calculate units if position size is in USDT
  let units = stopLossState.positionSizeMode === "usdt" 
    ? positionSize / entry 
    : positionSize;

  // Calculate risk per unit
  const riskPerUnit = riskAmount / units;

  // Calculate stop loss price
  let stopLossPrice;
  if (stopLossState.side === "long") {
    stopLossPrice = entry - riskPerUnit;
  } else {
    stopLossPrice = entry + riskPerUnit;
  }

  if (stopLossPrice <= 0) {
    resultDiv.innerHTML =
      '<p class="error">Invalid calculation: Stop loss price cannot be negative</p>';
    if (rrMeta) rrMeta.innerHTML = "";
    return;
  }

  // Calculate risk percentage
  riskPercentage = (riskPerUnit / entry) * 100;

  if (rrMeta) {
    if (riskPercentage !== null && rewardPercentage !== null) {
      const riskRewardRatio = (rewardPercentage / riskPercentage).toFixed(2);
      rrMeta.innerHTML = 'Risk : Reward 1 : ' + riskRewardRatio;
    } else {
      rrMeta.innerHTML = "";
    }
  }

  // Calculate notional value if needed
  const notionalValue = units * entry;

  let resultHtml =
    '<h3>Stop Loss Price</h3>' +
    '<p class="result-value">$' + formatPrice(stopLossPrice) + '</p>';

  if (stopLossState.positionSizeMode === "usdt") {
    resultHtml += '<p><strong>Token Units:</strong> ' + formatPrice(units) + ' ' + stopLossState.token + '</p>';
  } else {
    resultHtml += '<p><strong>Notional Value:</strong> ' + formatCurrencyDisplay(notionalValue) + '</p>';
  }
  
  resultHtml +=
    '<p><strong>Risk per Unit:</strong> ' + formatCurrencyDisplay(riskPerUnit) + '</p>';

  if (stopLossState.priceSource) {
    resultHtml +=
      '<p class="price-source">Price source: ' + stopLossState.priceSource + '</p>';
  }

  resultDiv.innerHTML = resultHtml;
}

function fetchStopLossMarketPrice() {
  fetchQuote("stoploss");
}

function calculateRisk() {
  const resultDiv = document.getElementById("riskResult");
  const slMeta = document.getElementById("riskSlMeta");
  const tpMeta = document.getElementById("riskTpMeta");
  const rrMeta = document.getElementById("riskRrMeta");
  if (!resultDiv) return;

  let positionSize = Number(riskState.positionSize);
  const stopLoss = Number(riskState.stopLoss);
  const entry = Number(riskState.entryPrice);
  const tp = Number(riskState.takeProfit);

  let riskPercentage = null;
  let rewardPercentage = null;
  let slError = null;
  let tpError = null;

  if (entry && stopLoss) {
    const slRiskPerUnit = riskState.side === "long" ? entry - stopLoss : stopLoss - entry;
    if (slRiskPerUnit <= 0) {
      slError = "Invalid stop loss for " + riskState.side + " position";
    } else {
      riskPercentage = (Math.abs(entry - stopLoss) / entry) * 100;
    }
  }

  if (entry && tp) {
    if (riskState.side === "long" && tp <= entry) {
      tpError = "Take Profit must be greater than Entry Price for long positions";
    } else if (riskState.side === "short" && tp >= entry) {
      tpError = "Take Profit must be less than Entry Price for short positions";
    } else {
      rewardPercentage = (Math.abs(tp - entry) / entry) * 100;
    }
  }

  if (slMeta) {
    if (slError) {
      slMeta.innerHTML = '<span class="error">' + slError + '</span>';
    } else if (riskPercentage !== null) {
      slMeta.innerHTML = 'Risk: ' + riskPercentage.toFixed(2) + '%';
    } else {
      slMeta.innerHTML = "";
    }
  }

  if (tpMeta) {
    if (tpError) {
      tpMeta.innerHTML = '<span class="error">' + tpError + '</span>';
    } else if (rewardPercentage !== null) {
      tpMeta.innerHTML = 'Reward: ' + rewardPercentage.toFixed(2) + '%';
    } else {
      tpMeta.innerHTML = "";
    }
  }

  if (rrMeta) {
    if (riskPercentage !== null && rewardPercentage !== null) {
      const riskRewardRatio = (rewardPercentage / riskPercentage).toFixed(2);
      rrMeta.innerHTML = 'Risk : Reward 1 : ' + riskRewardRatio;
    } else {
      rrMeta.innerHTML = "";
    }
  }

  if (!positionSize || !stopLoss || !entry) {
    resultDiv.innerHTML = "";
    return;
  }

  // Calculate risk per unit
  let riskPerUnit =
    riskState.side === "long"
      ? entry - stopLoss
      : stopLoss - entry;

  if (riskPerUnit <= 0) {
    resultDiv.innerHTML =
      '<p class="error">Invalid stop loss for ' + riskState.side + ' position</p>';
    return;
  }

  // Calculate total risk and display relevant outputs
  let totalRisk = 0;
  let resultHtml = '<h3>Total Risk</h3>';
  
  if (riskState.positionSizeMode === "usdt") {
    // Position size is in USDT (Notional Value)
    // Calculate units from notional value
    const units = positionSize / entry;
    totalRisk = units * riskPerUnit;
    
    resultHtml +=
      '<p class="result-value">' + formatCurrencyDisplay(totalRisk) + '</p>' +
      '<p><strong>Token Units:</strong> ' + formatPrice(units) + ' ' + riskState.token + '</p>' +
      '<p><strong>Risk per Unit:</strong> ' + formatCurrencyDisplay(riskPerUnit) + '</p>';
  } else {
    // Position size is in units
    // Calculate notional value
    const notionalValue = positionSize * entry;
    totalRisk = positionSize * riskPerUnit;
    
    resultHtml +=
      '<p class="result-value">' + formatCurrencyDisplay(totalRisk) + '</p>' +
      '<p><strong>Notional Value:</strong> ' + formatCurrencyDisplay(notionalValue) + '</p>' +
      '<p><strong>Risk per Unit:</strong> ' + formatCurrencyDisplay(riskPerUnit) + '</p>';
  }

  if (riskState.priceSource) {
    resultHtml +=
      '<p class="price-source">Price source: ' + riskState.priceSource + '</p>';
  }

  resultDiv.innerHTML = resultHtml;
}

function resetMarketPrice(draft) {
  quoteRequests.delete(draft);
  draft.isFetchingPrice = false;
  draft.priceUnavailable = false;
  draft.entryPrice = "";
  draft.priceSource = null;
  draft.quotedAt = null;
}

function setDraftToken(draft, token) {
  if (draft.token !== token && draft.priceMode === "market") resetMarketPrice(draft);
  draft.token = token;
}

async function fetchQuote(tab) {
  const draft = drafts[tab];
  if (!draft.token) return;
  const request = {};
  quoteRequests.set(draft, request);

  if (navigator.onLine === false) {
    draft.priceUnavailable = true;
    if (tab === activeTab) render();
    return;
  }

  draft.isFetchingPrice = true;
  if (tab === activeTab) render();

  try {
    const result = await getBestPrice(draft.token);
    if (quoteRequests.get(draft) !== request) return;
    if (!Number.isFinite(result.price) || result.price <= 0) throw new Error("Invalid market quote");
    draft.entryPrice = result.price;
    draft.priceSource = result.exchange + " " + result.market;
    draft.quotedAt = Date.now();
    draft.priceUnavailable = false;
  } catch {
    if (quoteRequests.get(draft) !== request) return;
    draft.priceUnavailable = true;
  } finally {
    if (quoteRequests.get(draft) === request) {
      draft.isFetchingPrice = false;
      saveDrafts();
      if (tab === activeTab) render();
    }
  }
}

function fetchMarketPrice() {
  fetchQuote("position");
}

function calculate() {
  const resultDiv = document.getElementById("result");
  const slMeta = document.getElementById("slMeta");
  const tpMeta = document.getElementById("tpMeta");
  const rrMeta = document.getElementById("rrMeta");
  if (!resultDiv) return;

  const entry = Number(state.entryPrice);
  const sl = Number(state.stopLoss);
  const tp = Number(state.takeProfit);
  const risk = Number(state.riskAmount);

  let riskPercentage = null;
  let rewardPercentage = null;
  let slError = null;
  let tpError = null;

  if (entry && sl) {
    const slRiskPerUnit = state.side === "long" ? entry - sl : sl - entry;
    if (slRiskPerUnit <= 0) {
      slError = "Invalid stop loss for " + state.side + " position";
    } else {
      riskPercentage = (Math.abs(entry - sl) / entry) * 100;
    }
  }

  if (entry && tp) {
    if (state.side === "long" && tp <= entry) {
      tpError = "Take Profit must be greater than Entry Price for long positions";
    } else if (state.side === "short" && tp >= entry) {
      tpError = "Take Profit must be less than Entry Price for short positions";
    } else {
      rewardPercentage = (Math.abs(tp - entry) / entry) * 100;
    }
  }

  if (slMeta) {
    if (slError) {
      slMeta.innerHTML = '<span class="error">' + slError + '</span>';
    } else if (riskPercentage !== null) {
      slMeta.innerHTML = 'Risk: ' + riskPercentage.toFixed(2) + '%';
    } else {
      slMeta.innerHTML = "";
    }
  }

  if (tpMeta) {
    if (tpError) {
      tpMeta.innerHTML = '<span class="error">' + tpError + '</span>';
    } else if (rewardPercentage !== null) {
      tpMeta.innerHTML = 'Reward: ' + rewardPercentage.toFixed(2) + '%';
    } else {
      tpMeta.innerHTML = "";
    }
  }

  if (rrMeta) {
    if (riskPercentage !== null && rewardPercentage !== null) {
      const riskRewardRatio = (rewardPercentage / riskPercentage).toFixed(2);
      rrMeta.innerHTML = 'Risk : Reward 1 : ' + riskRewardRatio;
    } else {
      rrMeta.innerHTML = "";
    }
  }

  if (!entry || !sl || !risk) {
    resultDiv.innerHTML = "";
    return;
  }

  let riskPerUnit =
    state.side === "long"
      ? entry - sl
      : sl - entry;

  if (riskPerUnit <= 0) {
    resultDiv.innerHTML =
      '<p class="error">Invalid stop loss for ' + state.side + ' position</p>';
    return;
  }

  const size = risk / riskPerUnit;
  const notional = size * entry;

  let resultHtml =
    '<h3>Position Size</h3>' +
    '<p class="result-value">' + formatPrice(size) + ' ' + state.token + '</p>' +
    '<p><strong>Notional Value:</strong> ' + formatCurrencyDisplay(notional) + '</p>' +
    '<p><strong>Risk per Unit:</strong> ' + formatCurrencyDisplay(riskPerUnit) + '</p>';

  if (state.priceSource) {
    resultHtml +=
      '<p class="price-source">Price source: ' + state.priceSource + '</p>';
  }

  resultDiv.innerHTML = resultHtml;
}

async function getBestPrice(token) {
  const symbol = token.toUpperCase() + "USDT";

  // Binance Futures
  try {
    const res = await fetch(
      "https://fapi.binance.com/fapi/v1/ticker/price?symbol=" + symbol
    );
    if (res.ok) {
      const data = await res.json();
      if (data && data.price) {
        return {
          price: Number(data.price),
          exchange: "Binance",
          market: "Futures"
        };
      }
    }
  } catch (e) {
    console.log("Binance Futures failed:", e);
  }

  // Binance Spot
  try {
    const res = await fetch(
      "https://api.binance.com/api/v3/ticker/price?symbol=" + symbol
    );
    if (res.ok) {
      const data = await res.json();
      if (data && data.price) {
        return {
          price: Number(data.price),
          exchange: "Binance",
          market: "Spot"
        };
      }
    }
  } catch (e) {
    console.log("Binance Spot failed:", e);
  }

  // MEXC Futures
  try {
    const res = await fetch(
      "https://contract.mexc.com/api/v1/contract/ticker?symbol=" + token.toUpperCase() + "_USDT"
    );
    if (res.ok) {
      const data = await res.json();
      if (data && data.data && data.data.lastPrice) {
        return {
          price: Number(data.data.lastPrice),
          exchange: "MEXC",
          market: "Futures"
        };
      }
    }
  } catch (e) {
    console.log("MEXC Futures failed:", e);
  }

  // MEXC Spot
  try {
    const res = await fetch(
      "https://api.mexc.com/api/v3/ticker/price?symbol=" + symbol
    );
    if (res.ok) {
      const data = await res.json();
      if (data && data.price) {
        return {
          price: Number(data.price),
          exchange: "MEXC",
          market: "Spot"
        };
      }
    }
  } catch (e) {
    console.log("MEXC Spot failed:", e);
  }

  throw new Error("Price not available from any exchange");
}

async function fetchAvailableTokens() {
  // Check cache first (cache for 24 hours)
  const now = Date.now();
  if (tokenCache.tokens.length > 0 && (now - tokenCache.lastFetch) < 86400000) {
    return tokenCache.tokens;
  }

  if (tokenCache.isLoading) {
    return tokenCache.tokens;
  }

  tokenCache.isLoading = true;
  const allTokens = new Set();

  try {
    // Fetch from Binance
    const binanceRes = await fetch("https://api.binance.com/api/v3/exchangeInfo");
    if (binanceRes.ok) {
      const data = await binanceRes.json();
      if (data.symbols) {
        data.symbols.forEach(function (symbol) {
          if (symbol.quoteAsset === "USDT" && symbol.status === "TRADING") {
            const token = symbol.baseAsset;
            allTokens.add(token);
          }
        });
      }
    }
  } catch (e) {
    console.log("Binance token fetch failed:", e);
  }

  try {
    // Fetch from MEXC
    const mexcRes = await fetch("https://api.mexc.com/api/v3/exchangeInfo");
    if (mexcRes.ok) {
      const data = await mexcRes.json();
      if (data.symbols) {
        data.symbols.forEach(function (symbol) {
          if (symbol.quoteAsset === "USDT" && symbol.status === "TRADING") {
            const token = symbol.baseAsset;
            allTokens.add(token);
          }
        });
      }
    }
  } catch (e) {
    console.log("MEXC token fetch failed:", e);
  }

  // Sort tokens and cache
  tokenCache.tokens = Array.from(allTokens).sort();
  tokenCache.lastFetch = now;
  tokenCache.isLoading = false;

  return tokenCache.tokens;
}

function handleTokenInput(inputId, suggestionsId, stateType) {
  const input = document.getElementById(inputId);
  const suggestionsDiv = document.getElementById(suggestionsId);

  if (!input || !suggestionsDiv) {
    console.log("Token input or suggestions div not found:", inputId, suggestionsId);
    return;
  }

  // Input event - update suggestions only, don't fetch price yet
  input.addEventListener("input", function (e) {
    const value = normalizeToken(e.target.value);
    
    if (stateType === "position") {
      setDraftToken(state, value);
    } else if (stateType === "risk") {
      setDraftToken(riskState, value);
    } else if (stateType === "stoploss") {
      setDraftToken(stopLossState, value);
    }

    // Show suggestions for any input or show popular tokens when empty
    updateTokenSuggestions(value, suggestionsId, stateType);
    
    // NOTE: Price fetching is now only done when token is selected from dropdown
    // or when user explicitly confirms token by pressing Enter
  });

  // KeyPress event - fetch price when user presses Enter
  input.addEventListener("keypress", function (e) {
    if (e.key === "Enter") {
      const value = normalizeToken(e.target.value);
      
      if (stateType === "position" && state.priceMode === "market" && value) {
        setDraftToken(state, value);
        fetchMarketPrice();
      } else if (stateType === "risk" && riskState.priceMode === "market" && value) {
        setDraftToken(riskState, value);
        fetchRiskMarketPrice();
      } else if (stateType === "stoploss" && stopLossState.priceMode === "market" && value) {
        setDraftToken(stopLossState, value);
        fetchStopLossMarketPrice();
      }
      
      suggestionsDiv.style.display = "none";
    }
  });

  input.addEventListener("blur", function () {
    suggestionsDiv.style.display = "none";
  });

  input.addEventListener("focus", function () {
    updateTokenSuggestions(normalizeToken(input.value), suggestionsId, stateType);
  });

  // Keep focus until the selected suggestion is applied.
  suggestionsDiv.addEventListener("mousedown", function (e) {
    e.preventDefault();
  });
}

function updateTokenSuggestions(searchTerm, suggestionsId, stateType) {
  const suggestionsDiv = document.getElementById(suggestionsId);
  
  // Use hardcoded token list for faster suggestions
  displaySuggestions(searchTerm, suggestionsDiv, stateType);
  
  // Also fetch and merge with API tokens in background if needed
  if (navigator.onLine !== false && !tokenCache.isLoading && tokenCache.lastFetch === 0) {
    fetchAvailableTokens().then(function () {
      // Re-display with merged list
      displaySuggestions(searchTerm, suggestionsDiv, stateType);
    }).catch(function (err) {
      console.log("Failed to fetch additional tokens:", err);
    });
  }
}

function displaySuggestions(searchTerm, suggestionsDiv, stateType) {
  let filtered;
  
  if (searchTerm === "" || searchTerm.length === 0) {
    // Show popular tokens first when search is empty
    const popularTokens = ["BTC", "ETH", "SOL", "XRP", "ADA", "BNB", "DOGE", "AVAX", "LINK", "MATIC"];
    filtered = popularTokens;
  } else {
    // Filter by search term
    filtered = tokenCache.tokens.filter(function (token) {
      return token.startsWith(searchTerm);
    }).slice(0, 10);
  }

  if (filtered.length === 0) {
    suggestionsDiv.innerHTML = '<div class="suggestion-item">No tokens found</div>';
    suggestionsDiv.style.display = "block";
    return;
  }

  let html = "";
  filtered.forEach(function (token) {
    html += '<div class="suggestion-item" data-token="' + token + '">' + token + '</div>';
  });

  suggestionsDiv.innerHTML = html;
  suggestionsDiv.style.display = "block";
  console.log("Displayed suggestions for:", searchTerm, "Count:", filtered.length);

  // Add click handlers to suggestions
  document.querySelectorAll(".suggestion-item[data-token]").forEach(function (item) {
    item.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      
      const selectedToken = this.getAttribute("data-token");
      
      // Hide dropdown immediately
      suggestionsDiv.style.display = "none";
      
      if (stateType === "position") {
        setDraftToken(state, selectedToken);
        const tokenInput = document.getElementById("token");
        if (tokenInput) {
          tokenInput.value = selectedToken;
          // Remove focus to prevent dropdown from reopening
          tokenInput.blur();
        }
        updateTradingViewLink();
        if (state.priceMode === "market") {
          fetchMarketPrice();
        }
      } else if (stateType === "risk") {
        setDraftToken(riskState, selectedToken);
        const riskTokenInput = document.getElementById("riskToken");
        if (riskTokenInput) {
          riskTokenInput.value = selectedToken;
          // Remove focus to prevent dropdown from reopening
          riskTokenInput.blur();
        }
        updateRiskTradingViewLink();
        if (riskState.priceMode === "market") {
          fetchRiskMarketPrice();
        }
      } else if (stateType === "stoploss") {
        setDraftToken(stopLossState, selectedToken);
        const stopLossTokenInput = document.getElementById("stopLossToken");
        if (stopLossTokenInput) {
          stopLossTokenInput.value = selectedToken;
          // Remove focus to prevent dropdown from reopening
          stopLossTokenInput.blur();
        }
        updateStopLossTradingViewLink();
        if (stopLossState.priceMode === "market") {
          fetchStopLossMarketPrice();
        }
      }
      
      saveDrafts();

    });
  });
}

render();