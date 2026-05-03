// Content Script - Runs on every webpage
// Detects suspicious patterns and injects warning banner

const SUSPICIOUS_PATTERNS = {
  keywords: [
    'processing',
    'download result',
    'unlock premium',
    'upgrade to continue',
    'view results',
    'get your results',
    'unlock now',
    'premium access',
    'continue reading',
    'view full results',
    'unlock features',
    'buy now',
    'subscribe to unlock',
    'subscription required'
  ],
  uiIndicators: [
    'paywall',
    'subscription',
    'premium content',
    'membership required',
    'upgrade required'
  ]
};

class SuspiciousPatternDetector {
  constructor() {
    this.detectedPatterns = [];
    this.trustScore = 100;
    this.riskLevel = 'Safe';
  }

  analyzePageContent() {
    const pageText = document.body.innerText.toLowerCase();
    const pageHTML = document.body.innerHTML.toLowerCase();
    
    // Check for suspicious keywords
    SUSPICIOUS_PATTERNS.keywords.forEach(keyword => {
      if (pageText.includes(keyword)) {
        this.detectedPatterns.push(`Found: "${keyword}"`);
        this.trustScore -= 10;
      }
    });

    // Check for UI indicators
    SUSPICIOUS_PATTERNS.uiIndicators.forEach(indicator => {
      if (pageHTML.includes(indicator)) {
        this.detectedPatterns.push(`Pattern: ${indicator}`);
        this.trustScore -= 8;
      }
    });

    // Check for common deceptive patterns
    this.checkForPaywallPatterns(pageHTML);
    this.checkForModals(pageHTML);
    this.checkForSubmitButtons(pageHTML);

    // Ensure trustScore stays within bounds
    this.trustScore = Math.max(0, Math.min(100, this.trustScore));

    // Determine risk level
    if (this.trustScore >= 70) {
      this.riskLevel = 'Safe';
    } else if (this.trustScore >= 40) {
      this.riskLevel = 'Suspicious';
    } else {
      this.riskLevel = 'Dangerous';
    }

    return {
      trustScore: this.trustScore,
      riskLevel: this.riskLevel,
      detectedIssues: this.detectedPatterns
    };
  }

  checkForPaywallPatterns(html) {
    // Check for common paywall divs/classes
    const paywallIndicators = [
      'paywall', 'locked', 'premium-wall', 'upgrade-wall',
      'subscription-required', 'payment-required'
    ];

    paywallIndicators.forEach(indicator => {
      if (html.includes(indicator)) {
        this.detectedPatterns.push(`Paywall indicator: ${indicator}`);
        this.trustScore -= 12;
      }
    });
  }

  checkForModals(html) {
    // Check for popup/modal patterns that hide content
    const modalPatterns = ['modal', 'popup', 'overlay', 'dialog'];
    modalPatterns.forEach(pattern => {
      if (html.includes(`class="${pattern}`) || html.includes(`id="${pattern}`)) {
        const count = (html.match(new RegExp(pattern, 'g')) || []).length;
        if (count > 0) {
          this.detectedPatterns.push(`Popup pattern detected: ${pattern}`);
          this.trustScore -= 5;
        }
      }
    });
  }

  checkForSubmitButtons(html) {
    // Check for "download", "unlock", "continue" buttons
    const buttonPatterns = [
      'download.*result',
      'unlock.*result',
      'view.*result',
      'get.*result',
      'submit.*payment',
      'upgrade.*now',
      'subscribe.*now'
    ];

    buttonPatterns.forEach(pattern => {
      if (new RegExp(pattern, 'i').test(html)) {
        this.trustScore -= 8;
      }
    });
  }
}

// Analysis function
function analyzeCurrentPage() {
  const detector = new SuspiciousPatternDetector();
  return detector.analyzePageContent();
}

// Inject warning banner
function injectWarningBanner(analysis) {
  // Check if banner already exists
  if (document.getElementById('scamshield-warning-banner')) {
    return;
  }

  const { trustScore, riskLevel } = analysis;

  if (riskLevel === 'Safe') {
    return; // Don't show banner for safe sites
  }

  const bannerColor = riskLevel === 'Dangerous' ? '#d32f2f' : '#f57c00';
  const bannerBgColor = riskLevel === 'Dangerous' ? '#ffebee' : '#fff3e0';

  const banner = document.createElement('div');
  banner.id = 'scamshield-warning-banner';
  banner.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    background-color: ${bannerBgColor};
    border-bottom: 4px solid ${bannerColor};
    padding: 16px 20px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 14px;
    color: #333;
    z-index: 999999;
    box-shadow: 0 2px 8px rgba(0,0,0,0.15);
    display: flex;
    align-items: center;
    gap: 12px;
  `;

  const warningIcon = document.createElement('span');
  warningIcon.textContent = '⚠️';
  warningIcon.style.cssText = 'font-size: 20px; flex-shrink: 0;';

  const messageDiv = document.createElement('div');
  messageDiv.style.cssText = 'flex: 1;';
  messageDiv.innerHTML = `
    <strong>${riskLevel === 'Dangerous' ? '⚠️ WARNING' : '⚠️ CAUTION'}:</strong><br>
    This site may hide results behind a paywall.<br>
    <small style="opacity: 0.8;">Trust Score: ${trustScore}/100 • Check the ScamShield popup for details</small>
  `;

  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕';
  closeBtn.style.cssText = `
    background: none;
    border: none;
    font-size: 20px;
    cursor: pointer;
    color: ${bannerColor};
    padding: 0;
    margin-left: 12px;
  `;
  closeBtn.onclick = () => banner.remove();

  banner.appendChild(warningIcon);
  banner.appendChild(messageDiv);
  banner.appendChild(closeBtn);

  document.body.insertBefore(banner, document.body.firstChild);

  // Adjust page top padding if banner is injected
  if (document.body.style.marginTop === '') {
    document.body.style.marginTop = '80px';
  }
}

// Main execution
function main() {
  const analysis = analyzeCurrentPage();
  injectWarningBanner(analysis);

  // Store analysis result for popup access
  chrome.storage.local.set({
    currentPageAnalysis: {
      url: window.location.href,
      ...analysis,
      timestamp: Date.now()
    }
  });

  // Send analysis to background script
  chrome.runtime.sendMessage({
    type: 'PAGE_ANALYSIS',
    analysis: analysis,
    url: window.location.href
  }).catch(error => {
    // Background script may not be ready, ignore
  });
}

// Run on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', main);
} else {
  main();
}

// Re-analyze on dynamic content changes
const observer = new MutationObserver(() => {
  // Debounce re-analysis to avoid excessive checks
  clearTimeout(observer.debounceTimer);
  observer.debounceTimer = setTimeout(() => {
    const analysis = analyzeCurrentPage();
    chrome.storage.local.set({
      currentPageAnalysis: {
        url: window.location.href,
        ...analysis,
        timestamp: Date.now()
      }
    });
  }, 1000);
});

observer.observe(document.body, {
  childList: true,
  subtree: true,
  characterData: false
});
