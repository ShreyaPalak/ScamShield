// Background Service Worker
// Handles messaging and coordination between content script and popup

// Store website analysis results
const analysisCache = {};

// Listen for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'PAGE_ANALYSIS') {
    const domain = new URL(sender.url).hostname;
    
    // Cache the analysis
    analysisCache[domain] = {
      analysis: request.analysis,
      url: request.url,
      timestamp: Date.now()
    };

    // Persist to storage
    chrome.storage.local.set({
      [`analysis_${domain}`]: analysisCache[domain]
    });

    sendResponse({ received: true });
  }

  if (request.type === 'GET_CURRENT_ANALYSIS') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        const domain = new URL(tabs[0].url).hostname;
        sendResponse(analysisCache[domain] || null);
      }
    });
    return true; // Keep channel open for async response
  }

  if (request.type === 'SUBMIT_REPORT') {
    handleReportSubmission(request.url, request.issue, request.riskLevel);
    sendResponse({ success: true });
  }
});

// Handle report submission
async function handleReportSubmission(url, issue, riskLevel) {
  try {
    // Store reports in local storage
    const reports = JSON.parse(localStorage.getItem('scamshield_reports') || '[]');
    reports.push({
      url: url,
      issue: issue,
      riskLevel: riskLevel,
      timestamp: new Date().toISOString()
    });
    
    // Keep only last 100 reports to avoid storage overflow
    if (reports.length > 100) {
      reports.shift();
    }
    
    localStorage.setItem('scamshield_reports', JSON.stringify(reports));

    // Update local trust score (deduct for reported issues)
    const domain = new URL(url).hostname;
    const cachedData = analysisCache[domain];
    if (cachedData) {
      cachedData.analysis.trustScore = Math.max(0, cachedData.analysis.trustScore - 5);
    }

  } catch (error) {
    console.error('Error storing report:', error);
  }
}

// Badge update on tab change
chrome.tabs.onActivated.addListener((activeInfo) => {
  chrome.tabs.get(activeInfo.tabId, (tab) => {
    if (tab && tab.url) {
      const domain = new URL(tab.url).hostname;
      const cached = analysisCache[domain];
      
      if (cached && cached.analysis.riskLevel !== 'Safe') {
        chrome.action.setBadgeText({ text: '⚠️' });
        chrome.action.setBadgeBackgroundColor({
          color: cached.analysis.riskLevel === 'Dangerous' ? '#d32f2f' : '#f57c00'
        });
      } else {
        chrome.action.setBadgeText({ text: '' });
      }
    }
  });
});

// Initialize extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('ScamShield extension installed');
  
  // Set default values
  chrome.storage.local.set({
    totalAnalyzed: 0,
    totalReports: 0,
    extensionEnabled: true
  });
});
