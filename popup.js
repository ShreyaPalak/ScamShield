// Popup Script - Handles UI interactions and data display

import { submitReport as firebaseSubmitReport, getTrustScore as fetchFirestoreTrustScore } from './firebase.js';

class ScamShieldPopup {
  constructor() {
    this.currentAnalysis = null;
    this.currentUrl = null;
    this.reportModalOpen = false;
    this.init();
  }

  init() {
    this.cacheElements();
    this.attachEventListeners();
    this.loadCurrentPageAnalysis();
  }

  cacheElements() {
    // States
    this.loadingState = document.getElementById('loading');
    this.resultState = document.getElementById('result');
    this.errorState = document.getElementById('error');

    // Display elements
    this.urlDisplay = document.getElementById('urlDisplay');
    this.urlText = this.urlDisplay.querySelector('.url-text');
    this.trustScoreValue = document.getElementById('trustScoreValue');
    this.trustScoreProgress = document.getElementById('trustScoreProgress');
    this.riskBadge = document.getElementById('riskBadge');
    this.issuesList = document.getElementById('issuesList');

    // Buttons
    this.reportBtn = document.getElementById('reportBtn');
    this.refreshBtn = document.getElementById('refreshBtn');
    this.copyUrlBtn = document.getElementById('copyUrlBtn');
    this.settingsLink = document.getElementById('settingsLink');

    // Modal elements
    this.reportModal = document.getElementById('reportModal');
    this.closeModalBtn = document.getElementById('closeModalBtn');
    this.cancelReportBtn = document.getElementById('cancelReportBtn');
    this.submitReportBtn = document.getElementById('submitReportBtn');
    this.reportReason = document.getElementById('reportReason');
    this.contactEmail = document.getElementById('contactEmail');
    this.charCount = document.getElementById('charCount');
    this.successMessage = document.getElementById('successMessage');
  }

  attachEventListeners() {
    this.reportBtn.addEventListener('click', () => this.openReportModal());
    this.closeModalBtn.addEventListener('click', () => this.closeReportModal());
    this.cancelReportBtn.addEventListener('click', () => this.closeReportModal());
    this.submitReportBtn.addEventListener('click', () => this.submitReport());
    this.refreshBtn.addEventListener('click', () => this.refreshAnalysis());
    this.copyUrlBtn.addEventListener('click', () => this.copyUrlToClipboard());
    this.settingsLink.addEventListener('click', (e) => {
      e.preventDefault();
      this.openSettings();
    });

    // Character counter
    this.reportReason.addEventListener('input', (e) => {
      const count = e.target.value.length;
      this.charCount.textContent = `${count}/500`;
    });

    // Close modal on background click
    this.reportModal.addEventListener('click', (e) => {
      if (e.target === this.reportModal) {
        this.closeReportModal();
      }
    });
  }

  loadCurrentPageAnalysis() {
    // Get current tab URL
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0] || !tabs[0].url) {
        this.showError();
        return;
      }

      const url = tabs[0].url;
      this.currentUrl = url;

      // Check if it's a valid URL we can analyze
      if (url.startsWith('chrome://') || url.startsWith('about:')) {
        this.showError();
        return;
      }

      // Try to get analysis from storage
      chrome.storage.local.get('currentPageAnalysis', async (result) => {
        if (result.currentPageAnalysis && result.currentPageAnalysis.url === url) {
          this.currentAnalysis = result.currentPageAnalysis;
        } else {
          // Wait a moment for content script to run, then show analysis
          await new Promise((resolve) => setTimeout(resolve, 500));
          const updatedResult = await new Promise((resolve) => {
            chrome.storage.local.get('currentPageAnalysis', resolve);
          });

          if (updatedResult.currentPageAnalysis) {
            this.currentAnalysis = updatedResult.currentPageAnalysis;
          } else {
            // Fallback: show basic analysis
            this.createBasicAnalysis(url);
          }
        }

        await this.applyFirestoreTrustScore(url);
        this.displayAnalysis();
      });
    });
  }

  createBasicAnalysis(url) {
    // Fallback analysis if content script didn't run
    this.currentAnalysis = {
      url: url,
      trustScore: 100,
      riskLevel: 'Safe',
      detectedIssues: ['Page analysis in progress...'],
      timestamp: Date.now()
    };
    this.displayAnalysis();
  }

  displayAnalysis() {
    if (!this.currentAnalysis) return;

    this.loadingState.style.display = 'none';
    this.resultState.style.display = 'block';
    this.errorState.style.display = 'none';

    const { url, trustScore, riskLevel, detectedIssues } = this.currentAnalysis;

    // Update URL
    this.urlText.textContent = this.formatUrl(url);
    this.urlText.title = url;

    // Update trust score
    this.trustScoreValue.textContent = Math.round(trustScore);
    this.trustScoreProgress.style.width = `${trustScore}%`;

    // Update risk badge
    this.riskBadge.textContent = riskLevel;
    this.riskBadge.className = `risk-badge risk-${riskLevel.toLowerCase()}`;

    // Update issues list
    if (detectedIssues && detectedIssues.length > 0) {
      this.issuesList.innerHTML = detectedIssues
        .map(issue => `<li>${this.escapeHtml(issue)}</li>`)
        .join('');
    } else {
      this.issuesList.innerHTML = '<li>No suspicious patterns detected</li>';
    }

    // Show/hide report button based on risk level
    if (riskLevel === 'Safe') {
      this.reportBtn.disabled = true;
      this.reportBtn.style.opacity = '0.5';
    } else {
      this.reportBtn.disabled = false;
      this.reportBtn.style.opacity = '1';
    }
  }

  formatUrl(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname + (urlObj.pathname !== '/' ? urlObj.pathname.substring(0, 30) : '');
    } catch {
      return url.substring(0, 40);
    }
  }

  determineRiskLevel(score) {
    if (score >= 70) return 'Safe';
    if (score >= 40) return 'Suspicious';
    return 'Dangerous';
  }

  async applyFirestoreTrustScore(url) {
    if (!this.currentAnalysis || !url) return;

    try {
      const firestoreScore = await fetchFirestoreTrustScore(url);
      if (typeof firestoreScore === 'number') {
        this.currentAnalysis.trustScore = firestoreScore;
        this.currentAnalysis.riskLevel = this.determineRiskLevel(firestoreScore);
      }
    } catch (error) {
      console.error('Firestore trust score lookup failed:', error);
    }
  }

  openReportModal() {
    this.reportModal.style.display = 'flex';
    this.reportReason.focus();
    this.reportModalOpen = true;
  }

  closeReportModal() {
    this.reportModal.style.display = 'none';
    this.reportReason.value = '';
    this.contactEmail.value = '';
    this.charCount.textContent = '0/500';
    this.reportModalOpen = false;
  }

  async submitReport() {
    const reason = this.reportReason.value.trim();
    const email = this.contactEmail.value.trim();

    if (!reason) {
      alert('Please describe the issue');
      return;
    }

    if (email && !this.isValidEmail(email)) {
      alert('Please enter a valid email');
      return;
    }

    this.submitReportBtn.disabled = true;
    this.submitReportBtn.textContent = 'Submitting...';

    try {
      const response = await firebaseSubmitReport(
        this.currentUrl,
        reason,
        this.currentAnalysis?.riskLevel || 'Suspicious'
      );

      this.submitReportBtn.disabled = false;
      this.submitReportBtn.textContent = '✓ Submit Report';

      if (response && response.success) {
        this.closeReportModal();
        this.showSuccessMessage();
      } else {
        throw new Error(response?.message || 'Report submission failed');
      }
    } catch (error) {
      console.error('Error submitting report:', error);
      this.submitReportBtn.disabled = false;
      this.submitReportBtn.textContent = '✗ Submit Report';
      alert('Failed to submit report: ' + (error.message || 'unknown error'));
    }
  }

  showSuccessMessage() {
    this.successMessage.style.display = 'block';
    setTimeout(() => {
      this.successMessage.style.display = 'none';
    }, 3000);
  }

  refreshAnalysis() {
    this.loadingState.style.display = 'flex';
    this.resultState.style.display = 'none';

    // Re-inject and analyze
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.reload(tabs[0].id, () => {
          setTimeout(() => {
            this.loadCurrentPageAnalysis();
          }, 1000);
        });
      }
    });
  }

  copyUrlToClipboard() {
    if (!this.currentUrl) return;

    navigator.clipboard.writeText(this.currentUrl).then(() => {
      const originalText = this.copyUrlBtn.textContent;
      this.copyUrlBtn.textContent = '✓ Copied';
      setTimeout(() => {
        this.copyUrlBtn.textContent = originalText;
      }, 2000);
    }).catch(error => {
      console.error('Failed to copy:', error);
    });
  }

  openSettings() {
    // Could open options page in future
    alert('Settings page coming soon');
  }

  showError() {
    this.loadingState.style.display = 'none';
    this.resultState.style.display = 'none';
    this.errorState.style.display = 'flex';
  }

  isValidEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Initialize popup when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new ScamShieldPopup();
});
