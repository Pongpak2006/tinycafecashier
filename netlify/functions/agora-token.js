const { RtcTokenBuilder, RtcRole } = require("agora-token");

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  const appId = process.env.AGORA_APP_ID;
  const appCertificate = process.env.AGORA_APP_CERTIFICATE;
  if (!appId || !appCertificate) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Missing Agora env vars" })
    };
  }

  const channel = String(event.queryStringParameters?.channel || "").trim();
  const uid = Number(event.queryStringParameters?.uid);

  if (!/^tc_\d{6}$/.test(channel)) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Invalid channel" })
    };
  }
  if (!Number.isInteger(uid) || uid < 1 || uid > 999999) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Invalid uid" })
    };
  }

  const expireSec = 1800; // อายุ Token 30 นาที
  const token = RtcTokenBuilder.buildTokenWithUid(
    appId,
    appCertificate,
    channel,
    uid,
    RtcRole.PUBLISHER,
    expireSec,
    expireSec
  );

  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ token, channel, uid })
  };
};
