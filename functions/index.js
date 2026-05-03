const functions = require('firebase-functions');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();

exports.updateWebsiteTrustScore = functions.firestore
  .document('reports/{reportId}')
  .onCreate(async (snap, context) => {
    const report = snap.data();
    const websiteRef = db.collection('websites').doc(encodeURIComponent(report.url));

    const webData = (await websiteRef.get()).data() || {};

    let newScore = (webData.trustScore || 100) - 5;
    newScore = Math.max(0, Math.min(100, newScore));

    await websiteRef.set({
      url: report.url,
      trustScore: newScore,
      reportCount: (webData.reportCount || 0) + 1,
      lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
      lastReport: report
    }, { merge: true });
  });
