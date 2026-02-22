/* ============================================
   KAAPAN - Twilio SMS Backend Server
   Express.js proxy for Twilio API calls
   ============================================ */

require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('.'));

// Initialize Twilio client
let twilioClient = null;
try {
  const twilio = require('twilio');
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (accountSid && authToken && accountSid !== 'your_account_sid_here') {
    twilioClient = twilio(accountSid, authToken);
    console.log('[KAAPAN] Twilio client initialized successfully.');
    console.log('[KAAPAN] Twilio Phone:', process.env.TWILIO_PHONE_NUMBER);
  } else {
    console.warn('[KAAPAN] Twilio credentials not set in .env');
  }
} catch (e) {
  console.warn('[KAAPAN] Twilio not configured. SMS will be logged but not sent.');
  console.warn('[KAAPAN] To enable SMS, set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER in .env');
}

// --- API Routes ---

// Send SMS
app.post('/api/send-sms', async (req, res) => {
  const { to, message, language } = req.body;

  if (!to || !message) {
    return res.status(400).json({ error: 'Missing required fields: to, message' });
  }

  console.log(`[SMS] To: ${to} | Lang: ${language || 'en'} | Message: ${message.substring(0, 80)}...`);

  if (!twilioClient || !process.env.TWILIO_PHONE_NUMBER) {
    console.log('[SMS] Twilio not configured - message logged only.');
    return res.json({
      success: true,
      simulated: true,
      message: 'SMS logged (Twilio not configured)',
      to,
      body: message
    });
  }

  try {
    const result = await twilioClient.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: to
    });

    console.log(`[SMS] Sent successfully. SID: ${result.sid}`);
    res.json({
      success: true,
      sid: result.sid,
      status: result.status
    });
  } catch (error) {
    console.error(`[SMS] Failed:`, error.message);
    res.status(500).json({
      error: 'Failed to send SMS',
      details: error.message
    });
  }
});

// Send bulk SMS (emergency alerts)
app.post('/api/send-bulk-sms', async (req, res) => {
  const { recipients, message } = req.body;

  if (!recipients || !Array.isArray(recipients) || !message) {
    return res.status(400).json({ error: 'Missing required fields: recipients (array), message' });
  }

  const results = [];
  for (const recipient of recipients) {
    try {
      if (twilioClient && process.env.TWILIO_PHONE_NUMBER) {
        const result = await twilioClient.messages.create({
          body: message,
          from: process.env.TWILIO_PHONE_NUMBER,
          to: recipient
        });
        results.push({ to: recipient, success: true, sid: result.sid });
      } else {
        console.log(`[BULK SMS] Simulated to ${recipient}: ${message.substring(0, 50)}...`);
        results.push({ to: recipient, success: true, simulated: true });
      }
    } catch (error) {
      results.push({ to: recipient, success: false, error: error.message });
    }
  }

  res.json({ success: true, results });
});

// SMS Webhook - Receive incoming SMS (for acknowledgments)
app.post('/api/sms-webhook', (req, res) => {
  const { From, Body } = req.body;
  console.log(`[SMS RECEIVED] From: ${From} | Body: ${Body}`);

  // Process acknowledgment
  const bodyLower = (Body || '').toLowerCase().trim();
  if (['ok', 'done', 'taken', 'yes', 'acknowledged', '1'].includes(bodyLower)) {
    console.log(`[ACK] Medicine acknowledged by ${From}`);
    // Could store acknowledgment in Firebase here
  }

  // Twilio expects TwiML response
  res.type('text/xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
    <Response>
      <Message>KAAPAN: Thank you for confirming. Stay healthy!</Message>
    </Response>`);
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'KAAPAN SMS Backend',
    twilioConnected: !!twilioClient,
    timestamp: new Date().toISOString()
  });
});

// --- Start Server ---
app.listen(PORT, () => {
  console.log(`
  =============================================
   KAAPAN SMS Backend Server
   Running on http://localhost:${PORT}
  =============================================
   Twilio Status: ${twilioClient ? 'Connected' : 'Not Configured'}
   Static Files:  Serving from current directory
  =============================================
  `);
});
