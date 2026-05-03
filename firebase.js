// FIREBASE CONFIGURATION - Browser extension client module
// In Manifest V3, remote code (like Firebase SDK from CDN) is not allowed.
// We use the Firebase REST API instead to avoid needing a bundler.

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAB60xNbXGPV8yXRdidU42mlXP8P4oWYA4",
  projectId: "scamshield-4415a",
};

let cachedAuthToken = null;

// Authenticate anonymously to satisfy Firestore security rules
async function getAuthToken() {
  if (cachedAuthToken) return cachedAuthToken;

  try {
    const authUrl = `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_CONFIG.apiKey}`;
    const response = await fetch(authUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnSecureToken: true })
    });

    if (response.ok) {
      const data = await response.json();
      cachedAuthToken = data.idToken;
      return cachedAuthToken;
    } else {
      console.error('Anonymous auth failed:', await response.json());
      return null;
    }
  } catch (error) {
    console.error('Error during anonymous auth:', error);
    return null;
  }
}

// Fetch trust score from Firestore
export async function getTrustScore(url) {
  try {
    const token = await getAuthToken();
    const encodedUrl = encodeURIComponent(url);
    const urlStr = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/websites/${encodedUrl}?key=${FIREBASE_CONFIG.apiKey}`;
    
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await fetch(urlStr, { headers });
    
    if (response.ok) {
      const data = await response.json();
      if (data.fields && data.fields.trustScore) {
        // Handle both integer and double values from Firestore
        const score = data.fields.trustScore.integerValue || data.fields.trustScore.doubleValue;
        if (score !== undefined) {
          return Number(score);
        }
      }
    }
    
    return null;
  } catch (error) {
    console.error('Error fetching trust score:', error);
    return calculateLocalTrustScore(url);
  }
}

// Store report in Firestore
export async function submitReport(url, issue, riskLevel) {
  try {
    const token = await getAuthToken();
    if (!token) {
        return { success: false, message: 'Authentication failed' };
    }

    const urlStr = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/reports?key=${FIREBASE_CONFIG.apiKey}`;
    
    const response = await fetch(urlStr, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        fields: {
          url: { stringValue: url },
          issue: { stringValue: issue },
          riskLevel: { stringValue: riskLevel },
          timestamp: { timestampValue: new Date().toISOString() },
          userAgent: { stringValue: navigator.userAgent }
        }
      })
    });

    if (response.ok) {
      return { success: true, message: 'Report submitted successfully' };
    } else {
      const errorData = await response.json();
      console.error('Firestore Error:', errorData);
      return { success: false, message: 'Failed to submit report to database' };
    }
  } catch (error) {
    console.error('Error submitting report:', error);
    return { success: false, message: 'Failed to submit report' };
  }
}

// Helper function to calculate local trust score
function calculateLocalTrustScore(url) {
  let score = 100;
  const urlLower = url.toLowerCase();

  const suspiciousKeywords = [
    'free-tools', 'tool-results', 'unlock', 'premium', 'pro-version',
    'get-results', 'process-results', 'download-results'
  ];

  suspiciousKeywords.forEach(keyword => {
    if (urlLower.includes(keyword)) score -= 15;
  });

  return Math.max(0, score);
}

export { FIREBASE_CONFIG };
