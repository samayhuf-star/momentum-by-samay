// IRS CGHS Society Bot - v18 (fixed serviceToken + API URL) (fixed service token auth) (added /services /maid /driver /milkman) (cleaned duplicate commands) (auto-moderation: warn x2 → remove on 3rd offense)
import { createClient } from 'npm:@base44/sdk@0.8.20';

const BOT_TOKEN = Deno.env.get("IRS_SOCIETY_BOT_TOKEN") || "";
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const ADMIN_CHAT_ID = Deno.env.get("IRS_ADMIN_CHAT_ID") || "";

// ── OFFENSIVE WORD LIST (Hindi + English) ──
const OFFENSIVE_WORDS = [
  // English
  "fuck", "fucking", "fucker", "fuk", "f**k", "f***",
  "shit", "bullshit", "bs",
  "bastard", "bitch", "asshole", "ass", "dick", "cock", "pussy",
  "idiot", "stupid", "moron", "dumb", "loser", "retard",
  "shut up", "shutup", "stfu",
  "scam", "fraud", "thief", "liar", "cheat",
  "kill", "murder", "threat", "threatening",
  // Hindi transliterated
  "behen", "behn", "bhen",
  "bhosad", "bhosadi", "bhosd",
  "chutiya", "chutia", "chut",
  "madarchod", "madar", "maderchod",
  "behenchod", "bc", "bkl",
  "gandu", "gaandu", "gand",
  "randi", "rand",
  "harami", "haraami",
  "saala", "sala", "saale",
  "kamine", "kamina", "kaminay",
  "bakwaas", "bakwas",
  "jhant", "lauda", "lund", "lode",
  "kutte", "kutta", "kutiya",
  "suar", "suwar",
  "haramkhor", "haramzada", "haramzade",
  "ullu", "gadha", "gadhe",
  "nautanki",
  "dhokebaaz", "dhokhebaaz",
  "chor", "choron",
  "nalayak", "nalaayak",
];

function detectOffense(text: string): string | null {
  const lower = text.toLowerCase().replace(/[*@#!0]/g, (c) =>
    ({ "*": "", "@": "a", "#": "", "!": "i", "0": "o" }[c] || c)
  );
  for (const word of OFFENSIVE_WORDS) {
    // word boundary check — avoid false positives on partial matches
    const regex = new RegExp(`(^|\\s|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|\\s|$)`, "i");
    if (regex.test(lower) || lower.includes(word)) {
      return word;
    }
  }
  return null;
}

function generateTicketNumber(): string {
  const date = new Date();
  const yy = date.getFullYear().toString().slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `IRS-${yy}${mm}${dd}-${rand}`;
}

async function sendMessage(chatId: number | string, text: string, keyboard?: any, replyToMessageId?: number) {
  const body: any = { chat_id: chatId, text, parse_mode: "HTML" };
  if (keyboard) body.reply_markup = keyboard;
  if (replyToMessageId) body.reply_to_message_id = replyToMessageId;
  const res = await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error("sendMessage failed:", await res.text());
}

async function sendPhoto(chatId: number | string, photoUrl: string, caption?: string) {
  await fetch(`${TELEGRAM_API}/sendPhoto`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, photo: photoUrl, caption, parse_mode: "HTML" }),
  });
}

async function sendTyping(chatId: number | string) {
  await fetch(`${TELEGRAM_API}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  });
}

async function deleteMessage(chatId: number | string, messageId: number) {
  await fetch(`${TELEGRAM_API}/deleteMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, message_id: messageId }),
  });
}

async function banUser(chatId: number | string, userId: string) {
  const res = await fetch(`${TELEGRAM_API}/banChatMember`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, user_id: parseInt(userId), revoke_messages: false }),
  });
  const data = await res.json();
  return data.ok;
}

function inlineKeyboard(buttons: { text: string; data: string }[][]) {
  return {
    inline_keyboard: buttons.map(row =>
      row.map(btn => ({ text: btn.text, callback_data: btn.data }))
    ),
  };
}

// ── DB session helpers ──
async function getSession(base44: any, userId: string): Promise<any> {
  try {
    const results = await base44.asServiceRole.entities.SocietyQuery.filter({
      telegram_user_id: `SESSION_${userId}`, status: "session"
    });
    if (results && results.length > 0) return JSON.parse(results[0].answer_given || "{}");
  } catch (e) { console.error("getSession error:", e); }
  return null;
}

async function saveSession(base44: any, userId: string, data: any): Promise<void> {
  try {
    const results = await base44.asServiceRole.entities.SocietyQuery.filter({
      telegram_user_id: `SESSION_${userId}`, status: "session"
    });
    if (results && results.length > 0) {
      await base44.asServiceRole.entities.SocietyQuery.update(results[0].id, { answer_given: JSON.stringify(data) });
    } else {
      await base44.asServiceRole.entities.SocietyQuery.create({
        telegram_user_id: `SESSION_${userId}`, status: "session",
        question: "session_data", answer_given: JSON.stringify(data),
        member_name: userId, chat_id: userId
      });
    }
  } catch (e) { console.error("saveSession error:", e); }
}

async function clearSession(base44: any, userId: string): Promise<void> {
  try {
    const results = await base44.asServiceRole.entities.SocietyQuery.filter({
      telegram_user_id: `SESSION_${userId}`, status: "session"
    });
    if (results && results.length > 0) {
      await base44.asServiceRole.entities.SocietyQuery.update(results[0].id, { answer_given: "{}", status: "session_cleared" });
    }
  } catch (e) { console.error("clearSession error:", e); }
}

// ── Warning helpers ──
async function getWarning(base44: any, userId: string, chatId: string): Promise<any> {
  try {
    const results = await base44.asServiceRole.entities.MemberWarning.filter({
      telegram_user_id: userId, chat_id: chatId
    });
    if (results && results.length > 0) return results[0];
  } catch (e) { console.error("getWarning error:", e); }
  return null;
}

async function incrementWarning(base44: any, userId: string, chatId: string, username: string, name: string, offense: string): Promise<number> {
  try {
    const existing = await getWarning(base44, userId, chatId);
    if (existing) {
      const newCount = (existing.warning_count || 0) + 1;
      await base44.asServiceRole.entities.MemberWarning.update(existing.id, {
        warning_count: newCount,
        last_offense: offense,
        last_warned_date: new Date().toISOString(),
        status: "active",
        telegram_username: username,
        member_name: name,
      });
      return newCount;
    } else {
      await base44.asServiceRole.entities.MemberWarning.create({
        telegram_user_id: userId,
        telegram_username: username,
        member_name: name,
        chat_id: chatId,
        warning_count: 1,
        last_offense: offense,
        last_warned_date: new Date().toISOString(),
        status: "active",
      });
      return 1;
    }
  } catch (e) {
    console.error("incrementWarning error:", e);
    return 1;
  }
}

async function markRemoved(base44: any, userId: string, chatId: string): Promise<void> {
  try {
    const existing = await getWarning(base44, userId, chatId);
    if (existing) {
      await base44.asServiceRole.entities.MemberWarning.update(existing.id, { status: "removed" });
    }
  } catch (e) { console.error("markRemoved error:", e); }
}

// ── Moderation handler ──
async function handleModeration(base44: any, chatId: number | string, userId: string, username: string, firstName: string, text: string, messageId: number): Promise<boolean> {
  const offense = detectOffense(text);
  if (!offense) return false; // clean message

  // Delete the offensive message
  await deleteMessage(chatId, messageId);

  const warningCount = await incrementWarning(base44, userId, chatId.toString(), username, firstName, text.substring(0, 200));
  const mention = username ? `@${username}` : `<b>${firstName}</b>`;

  if (warningCount === 1) {
    await sendMessage(chatId,
      `⚠️ <b>Warning 1/3</b> — ${mention}\n\n` +
      `Your message contained offensive language and has been removed.\n\n` +
      `Please maintain respectful communication in this society group. This is an official channel — abusive language is strictly prohibited.\n\n` +
      `<i>2 more warnings will result in removal from the group.</i>`
    );
    // Notify admin
    if (ADMIN_CHAT_ID) {
      await sendMessage(ADMIN_CHAT_ID,
        `⚠️ <b>Moderation Alert — Warning 1</b>\n\nUser: ${mention} (ID: ${userId})\nGroup: ${chatId}\nOffense: "${text.substring(0, 100)}"`
      );
    }
  } else if (warningCount === 2) {
    await sendMessage(chatId,
      `🔴 <b>Warning 2/3 — Final Warning</b> — ${mention}\n\n` +
      `This is your <b>second</b> and final warning. Your message has been removed.\n\n` +
      `One more violation and you will be <b>permanently removed</b> from this group.\n\n` +
      `Please respect all members and follow the group rules. Type /rules to review them.`
    );
    if (ADMIN_CHAT_ID) {
      await sendMessage(ADMIN_CHAT_ID,
        `🔴 <b>Moderation Alert — Warning 2 (FINAL)</b>\n\nUser: ${mention} (ID: ${userId})\nGroup: ${chatId}\nOffense: "${text.substring(0, 100)}"\n\n⚠️ Next offense = auto-removal.`
      );
    }
  } else {
    // 3rd offense — remove from group
    const banned = await banUser(chatId, userId);
    if (banned) {
      await markRemoved(base44, userId, chatId.toString());
      await sendMessage(chatId,
        `🚫 <b>${mention} has been removed from the group.</b>\n\n` +
        `After 2 prior warnings, this member continued using offensive/abusive language.\n\n` +
        `IRS CGHS Society maintains a zero-tolerance policy for disrespectful behaviour. All members are expected to communicate with dignity and decorum.`
      );
      if (ADMIN_CHAT_ID) {
        await sendMessage(ADMIN_CHAT_ID,
          `🚫 <b>Member Removed</b>\n\nUser: ${mention} (ID: ${userId})\nGroup: ${chatId}\nReason: 3 offensive messages\nLast offense: "${text.substring(0, 100)}"`
        );
      }
    } else {
      // Ban failed (bot may not be admin) — alert admin manually
      await sendMessage(chatId,
        `🚫 <b>Action Required — Admins</b>\n\n` +
        `${mention} has received 3 warnings for offensive language. Please remove this member manually.\n\n` +
        `<i>(Bot requires admin privileges with "Ban members" permission to auto-remove.)</i>`
      );
      if (ADMIN_CHAT_ID) {
        await sendMessage(ADMIN_CHAT_ID,
          `🚨 <b>Manual Action Required</b>\n\nUser: ${mention} (ID: ${userId}) hit 3 warnings but auto-ban failed.\nPlease remove manually from group ${chatId}.`
        );
      }
    }
  }

  return true; // message was offensive
}

// ── Keyword answers ──
function getKeywordAnswer(q: string): string | null {
  const t = q.toLowerCase();
  if (t.match(/parking.sticker|sticker|car.sticker|vehicle.sticker|sticker.apply/))
    return `🚗 <b>Parking Sticker Info</b>\n\n✅ Each plot gets <b>3 free stickers</b>\n💰 Extra vehicles: ₹1,200/sticker/year\n\nTo apply:\n• Visit society office Mon–Sat 10am–6pm\n• Bring vehicle RC + plot/membership details\n• Contact supervisor Shri RK Sharma\n\nStickers valid for 2 years (2023–2024).`;
  if (t.match(/guard|security.staff|security.contact|guard.info|guard.number|watchman/))
    return `👮 <b>Security Staff Contacts</b>\n\n👮 Anil Kumar — 9918131143\n👮 Dharmendra Kumar — 8755651030\n👮 Subodh — 9262616523\n👮 Sushil Kumar — 8800681891\n\n🔒 Main Gate (Gate 1): Open 24x7\n🚨 For emergencies call directly or type /ticket`;
  if (t.match(/amc|maintenance|annual.maintenance|society.fee|dues|due|pending|how.much|maintenance.amount|society.charge/))
    return `💰 <b>AMC Charges (FY 2024-25)</b>\n\n🏗️ Vacant Plot: ₹30,000/year\n🏠 Resident Member: ₹34,000/year\n🏢 Tenanted House: ₹36,000/year\n\n⚠️ 15% interest on dues from 01/04/2024\n🎁 Rebate for one-time payment before 30th June\n\nPay at office or via NoBrokerHood app.`;
  if (t.match(/fine|penalty|interest|late.fee|late.payment|overdue|arrear|defaulter/))
    return `⚠️ <b>Fines & Penalties</b>\n\n💸 <b>Late AMC Payment:</b> 15% interest p.a. from 01/04/2024\n🚗 <b>Unauthorized Parking:</b> Fine applicable\n🏗️ <b>Construction without permission:</b> EC can halt work\n🐕 <b>Pet fouling common areas:</b> Fine as per GBM decision\n\nTo clear dues, visit office Mon–Sat 10am–6pm or use NoBrokerHood app.`;
  if (t.match(/\bpay\b|payment|how to pay|online pay|upi|bank transfer|neft|receipt|challan/))
    return `💳 <b>How to Pay Society Dues</b>\n\n1️⃣ <b>NoBrokerHood App</b> — easiest, online\n2️⃣ <b>Cheque/DD</b> at society office\n3️⃣ <b>Bank Transfer (NEFT):</b>\n   Bank of Baroda, Indirapuram Branch\n   Account Name: IRS CGHS Society\n   (Get account no. from office)\n\n🕐 Office: Mon–Sat 10am–6pm\n⚠️ Always collect receipt after payment`;
  if (t.match(/exit.fee|noc|transfer|sell.plot|sale|exit.charge/))
    return `📋 <b>Exit Fee & NOC</b>\n\nExit fee: <b>₹4,00,000</b> (w.e.f. FY 2024-25)\nCharged when selling/transferring your plot.\n\nFor NOC, visit the society office with:\n• Plot ownership documents\n• All AMC dues cleared\n• ID proof\n\n📍 Mon–Sat 10am–6pm`;
  if (t.match(/gate|entry|timing|gate.time|open.time|close.time/))
    return `🚪 <b>Gate Timings</b>\n\n<b>Gate 1:</b> Main Gate — Open 24x7\n<b>Gate 2:</b> Closes at 10:00 PM\n<b>Gate 3:</b> Valid sticker holders only\n<b>Gate 4:</b> Construction/delivery vehicles only\n\n⚠️ All vehicles must show sticker at gate.`;
  if (t.match(/sewer|drain|water.log|waterlog|choking|pipe|plumb/))
    return `🔧 <b>Sewer/Drain Issues</b>\n\nSewer line maintenance is GDA's responsibility (not society's). However:\n• Society staff coordinates with GDA\n• GDA tanker available for cleaning\n• For urgent blockage — raise a ticket: /ticket\n\nNote: Members under construction must NOT dump malba in drains.`;
  if (t.match(/dog|stray|pet|animal/))
    return `🐕 <b>Dog/Pet Rules</b>\n\nPet owners MUST clean up after their dogs in society premises — GBM decision Jan 2024.\n\nFor stray dog complaints:\n• EC has written to authorities for neutering\n• Report incidents via /ticket`;
  if (t.match(/construct|building|build.house|start.construction|labour|worker/))
    return `🏗️ <b>Construction Rules</b>\n\nBefore starting construction:\n1. Submit approved building plan to office\n2. Pay ₹50,000 refundable security deposit\n3. Max 4 labourer families (Aadhaar required)\n4. No material dumped on road\n5. Construction vehicles → Gate 4 only\n6. All AMC dues must be cleared first\n\nViolation = EC can suspend construction.`;
  if (t.match(/park|central.park|function|event|party|birthday|marriage/))
    return `🌳 <b>Park Usage Rules</b>\n\nCentral Park: No large functions (marriages, parties)\n\nSmall parks (Park 1–4):\n• Small functions (birthday, get-together) allowed for members only\n• Security deposit: ₹5,000\n• Prior permission required\n\nSports/recreation area near Gate 3 for children.`;
  if (t.match(/contact|office|secretary|chairman|treasurer|committee|ec.member/))
    return `📞 <b>IRS CGHS Office Contacts</b>\n\n👤 Chairman: Shri Vinodanand Jha (IRS)\n👤 Secretary: Shri Amitabh Shukla\n👤 Treasurer: Ms. Ruchika Sharma\n\n📍 Abhay Khand-2, Indirapuram, Ghaziabad\n🕐 Office Hours: Mon–Sat 10am–6pm\n🔒 Security 24x7: /security`;
  if (t.match(/tenant|rent|rented|tenancy|tenant.detail/))
    return `🏠 <b>Tenant Registration Rules</b>\n\nHouse owners MUST submit tenant details to EC:\n• Name, address, Aadhaar/Voter ID copy\n• Police verification mandatory\n\nAMC for tenanted house: ₹36,000/year\n\nWithout tenant details on record, entry may be restricted.`;
  if (t.match(/nobrokerhood|hood.app|society.app|app|nobroker/))
    return `📱 <b>NoBrokerHood App</b>\n\nIRS CGHS uses NoBrokerHood for:\n• Visitor/guest entry\n• AMC payments\n• Complaints\n• Notice board\n• Domestic staff management\n\nDownload: Search "NoBrokerHood" on Play Store/App Store\n📞 91193 00000 | hello@nobrokerhood.com`;
  if (t.match(/cctv|camera|surveillance/))
    return `📹 <b>CCTV Coverage</b>\n\nSociety has <b>32 CCTV cameras</b> (upgraded from 14) with strategic placement.\n• 43" monitor at Gate 1 security kiosk\n• 2-year warranty\n• 24x7 monitoring by security staff`;
  if (t.match(/intercom|airtel|broadband/))
    return `📟 <b>Intercom System</b>\n\nAirtel intercom system installation is in progress for all society members. Will be operational soon.\n\nFor updates, contact the society office.`;
  if (t.match(/water|borewell|supply|tanker/))
    return `💧 <b>Water Supply</b>\n\nWater supply lines are GDA's responsibility. Society coordinates with GDA for issues.\n\nFor urgent water problems, raise a ticket: /ticket`;
  if (t.match(/finance|balance|fund|corpus|bank.balance|account|audit|financial|society.money|society.fund/))
    return `💰 <b>IRS CGHS Financial Summary (FY 2021-22)</b>\n\n• Working Capital: ₹1,35,87,173\n• Exit Fees Fund: ₹1,09,66,495\n• Bank Balance: ₹83,74,045\n• AMC Dues Receivable: ₹49,30,030\n\nAudited by I.P. Pasricha & Co., CA, New Delhi. Grade: "G" (Satisfactory)`;
  return null;
}

async function getAIAnswer(base44: any, question: string, faqs: any[]): Promise<string> {
  const faqContext = faqs.length > 0 ? faqs.map((f: any) => `Q: ${f.question}\nA: ${f.answer}`).join("\n\n") : "";
  const prompt = `You are a helpful assistant for IRS Cooperative Group Housing Society (IRS CGHS), Abhay Khand-2, Indirapuram, Ghaziabad, UP, India.

Key facts:
- AMC: ₹30,000 (vacant plot), ₹34,000 (resident), ₹36,000 (tenanted) per year w.e.f. FY 2024-25
- Exit fee: ₹4,00,000 w.e.f. FY 2024-25
- Interest on dues: 15% p.a. from April 2024
- 3 free parking stickers per plot, extra ₹1,200/year
- Gates: Gate 1 (24x7), Gate 2 (closes 10pm), Gate 3 (sticker holders only), Gate 4 (construction only)
- Security: Anil Kumar 9918131143, Dharmendra 8755651030, Subodh 9262616523, Sushil 8800681891
- EC: Chairman Vinodanand Jha, Secretary Amitabh Shukla, Treasurer Ruchika Sharma
- Office hours: Mon–Sat 10am–6pm
${faqContext ? `\nFAQs:\n${faqContext}` : ""}

Member question: "${question}"
Answer in 2-4 sentences. If unsure, say you'll escalate. Be warm and professional.`;
  try {
    const res = await base44.asServiceRole.ai.complete({ prompt, max_tokens: 300 });
    return res?.text || "Thank you for your question! I'll escalate this to the management team. 🙏";
  } catch (e) {
    return "Thank you for your question! I'll escalate this to the management team. 🙏";
  }
}

async function notifyAdmin(ticket: any) {
  if (!ADMIN_CHAT_ID) return;
  try {
    await sendMessage(ADMIN_CHAT_ID,
      `🚨 <b>New Ticket: ${ticket.ticket_number}</b>\n\n` +
      `<b>Type:</b> ${ticket.ticket_type}\n` +
      `<b>From:</b> ${ticket.member_name} (@${ticket.telegram_username || "no username"})\n` +
      `<b>Issue:</b> ${ticket.description?.substring(0, 200) || "N/A"}\n\nReply via admin panel.`
    );
  } catch (e) { console.error("Admin notify error:", e); }
}

const base44 = createClient({
  appId: Deno.env.get("BASE44_APP_ID") || "",
  serviceToken: Deno.env.get("BASE44_SERVICE_TOKEN") || "",
  serverUrl: "https://api.base44.com",
});

Deno.serve(async (req) => {
  let body: any;
  try { body = await req.json(); } catch { return new Response("Bad Request", { status: 400 }); }

  // ── CALLBACK QUERIES ──
  if (body?.callback_query) {
    const cb = body.callback_query;
    const chatId = cb.message.chat.id;
    const userId = cb.from.id.toString();
    const data = cb.data;
    const replyTo = cb.message.message_id;
    await fetch(`${TELEGRAM_API}/answerCallbackQuery`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: cb.id }),
    });
    if (data.startsWith("ticket_type_")) {
      const type = data.replace("ticket_type_", "");
      await saveSession(base44, userId, { ticket_type: type, step: "ask_description" });
      await sendMessage(chatId, `Got it — <b>${type}</b> selected.\n\nNow just <b>describe your issue</b> in one message (what happened, where, when):`, undefined, replyTo);
    }
    return new Response("OK", { status: 200 });
  }

  const message = body?.message;
  if (!message) return new Response("OK", { status: 200 });

  const chatId = message.chat.id;
  const userId = message.from?.id?.toString() || "";
  const username = message.from?.username || "";
  const firstName = message.from?.first_name || "Member";
  const rawText = (message.text || "").trim();
  const messageId = message.message_id;
  const isGroup = message.chat.type === "group" || message.chat.type === "supergroup";

  // ── NEW MEMBER JOINS GROUP ──
  if (message.new_chat_members && message.new_chat_members.length > 0) {
    for (const newMember of message.new_chat_members) {
      const memberName = newMember.first_name || "Member";
      if (newMember.is_bot) continue;
      await sendMessage(chatId,
        `🏢 <b>Welcome ${memberName}! 🙏</b>\n\n` +
        `We're glad to have you here as part of our community.\n\n` +
        `<b>🤖 How to use the Society Bot in this group:</b>\n` +
        `Tag the bot to get instant answers:\n` +
        `👉 <code>@sam_base44_bot your question</code>\n\n` +
        `You can also DM the bot directly at @sam_base44_bot\n\n` +
        `<b>📜 Group Rules:</b>\n` +
        `1️⃣ Maintain respectful, civil communication at all times\n` +
        `2️⃣ No offensive, abusive, or threatening language\n` +
        `3️⃣ No personal attacks on members, EC, or staff\n` +
        `4️⃣ Use /ticket for complaints — not this group\n` +
        `5️⃣ No spam, irrelevant forwards, or promotional content\n` +
        `6️⃣ No political or religious discussions\n` +
        `7️⃣ Violations: Warning 1 → Warning 2 → Removed 🚫\n\n` +
        `Type /rules to see these rules anytime. 🙏`
      );
    }
    return new Response("OK", { status: 200 });
  }

  if (!rawText) return new Response("OK", { status: 200 });

  // ── MODERATION (runs on ALL group messages, before anything else) ──
  if (isGroup && rawText) {
    // Skip moderation for bot admins / commands from admins (optional safety)
    const wasOffensive = await handleModeration(base44, chatId, userId, username, firstName, rawText, messageId);
    if (wasOffensive) return new Response("OK", { status: 200 });
  }

  // ── GROUP: only respond to commands or tagged messages ──
  // Check bot mention via message entities (most reliable) OR text contains @botname
  const BOT_USERNAMES = ["irs_society_bot", "sam_base44_bot", "irsbot", "irs_cghs_bot"];
  const mentionsBot = (message.entities || []).some((e: any) => e.type === "mention") &&
    BOT_USERNAMES.some(u => rawText.toLowerCase().includes(`@${u}`)) ||
    BOT_USERNAMES.some(u => rawText.toLowerCase().includes(`@${u}`));
  const isCommand = rawText.startsWith("/");

  if (isGroup && !isCommand && !mentionsBot) {
    return new Response("OK", { status: 200 });
  }

  // Strip any bot mention from text before processing
  let text = rawText;
  for (const u of BOT_USERNAMES) {
    text = text.replace(new RegExp(`@${u}`, "gi"), "");
  }
  text = text.trim();
  if (!text) return new Response("OK", { status: 200 });

  const replyTo = messageId;

  // ── TICKET FLOW ──
  const session = await getSession(base44, userId);
  if (session?.step === "ask_description") {
    const ticketNumber = generateTicketNumber();
    const ticket = {
      ticket_number: ticketNumber,
      ticket_type: session.ticket_type,
      subject: text.substring(0, 80),
      description: text,
      status: "Open",
      priority: ["Emergency", "Security"].includes(session.ticket_type) ? "High" : "Medium",
      telegram_user_id: userId,
      telegram_username: username,
      member_name: firstName,
      chat_id: chatId.toString(),
    };
    try { await base44.asServiceRole.entities.SocietyTicket.create(ticket); } catch (e) { console.error("Ticket create error:", e); }
    await clearSession(base44, userId);
    await sendMessage(chatId,
      `✅ <b>Ticket Raised!</b>\n\n🎫 <b>${ticketNumber}</b>\n<b>Type:</b> ${ticket.ticket_type}\n<b>Issue:</b> ${text.substring(0, 100)}${text.length > 100 ? "..." : ""}\n\nOur team will respond shortly.\nTrack: /status ${ticketNumber}`,
      undefined, replyTo
    );
    await notifyAdmin(ticket);
    return new Response("OK", { status: 200 });
  }

  // ── COMMANDS ──
  if (text === "/start") {
    await sendMessage(chatId, `🏢 <b>IRS CGHS — Abhay Khand-2, Indirapuram</b>\n\nNamaste ${firstName}! 🙏\n\nWelcome to the official IRS Co-operative Group Housing Society bot.\n\nType /help to see all commands.`, undefined, replyTo);
    return new Response("OK", { status: 200 });
  }

  if (text === "/rules") {
    await sendMessage(chatId,
      `📜 <b>IRS CGHS Society Group — Rules & Guidelines</b>\n\n` +
      `<b>🤝 Decorum & Respect</b>\n` +
      `1️⃣ Always maintain respectful, civil communication\n` +
      `2️⃣ No offensive, abusive, or threatening language\n` +
      `3️⃣ No personal attacks — on members, EC, office staff, or security\n` +
      `4️⃣ Address disputes through proper channels, not in the group\n\n` +
      `<b>📋 Group Usage</b>\n` +
      `5️⃣ This group is for official society matters only\n` +
      `6️⃣ No spam, bulk forwards, or irrelevant content\n` +
      `7️⃣ No political, religious, or divisive discussions\n` +
      `8️⃣ For complaints/requests, use /ticket — not this group\n\n` +
      `<b>🤖 Bot Usage</b>\n` +
      `9️⃣ Tag the bot for questions: <code>@sam_base44_bot your question</code>\n` +
      `🔟 Or DM the bot directly at @sam_base44_bot\n\n` +
      `<b>⚠️ Enforcement (Automatic)</b>\n` +
      `🟡 1st offense → Warning + message deleted\n` +
      `🔴 2nd offense → Final warning + message deleted\n` +
      `🚫 3rd offense → Removed from group\n\n` +
      `🙏 Together we keep this society peaceful and well-managed.`,
      undefined, replyTo
    );
    return new Response("OK", { status: 200 });
  }

  if (text === "/help") {
    await sendMessage(chatId,
      `📋 <b>IRS CGHS Bot — Commands</b>\n\n` +
      `<b>📍 Society Info</b>\n` +
      `/map — Society layout map\n/gates — Gate timings & rules\n/parking — Parking & sticker rules\n/contact — Office & EC contacts\n/security — Security staff numbers\n/finance — Society financials\n/notices — Important notices\n\n` +
      `<b>🔍 Member Lookup</b>\n` +
      `/plot 86 — Find owner of any plot\n/member Sharma — Search by name\n\n` +
      `<b>🎫 Tickets</b>\n` +
      `/ticket — Raise complaint/request\n/status IRS-XXXXXX — Track ticket\n\n` +
      `<b>📚 Docs & Info</b>\n` +
      `/faq — Frequently asked questions\n/forms — Download society forms\n/membership — Membership update\n/rules — Group rules & guidelines\n\n` +
      `💬 Or <b>@sam_base44_bot your question</b> in group or DM directly!`,
      undefined, replyTo
    );
    return new Response("OK", { status: 200 });
  }

  if (text === "/map") {
    await sendPhoto(chatId, "https://base44.app/api/apps/69b47b33affe5a86a6ead4b7/files/mp/public/69b47b33affe5a86a6ead4b7/a97a3c890_irs_society_map.jpg",
      `🗺️ <b>IRS CGHS — Society Layout Map</b>\n\n• Plots 1–131 | Central Park | Park 1–4 | Gates 1–4\n\nUse /plot [number] to look up any plot owner.`);
    return new Response("OK", { status: 200 });
  }
  if (text === "/gates") {
    await sendMessage(chatId, `🚪 <b>Gate Rules & Timings</b>\n\n<b>Gate 1:</b> Main — Open 24x7\n<b>Gate 2:</b> Closes at 10:00 PM daily\n<b>Gate 3:</b> Valid sticker holders only\n<b>Gate 4:</b> Construction/delivery vehicles only\n\n⚠️ All vehicles must register at security.\n🚫 Do not pressure security guards.`, undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/parking") {
    await sendMessage(chatId, `🚗 <b>Parking Rules</b>\n\n✅ <b>3 free stickers</b> per plot\n💰 Extra vehicles: ₹1,200/sticker/year\n\n• No vehicle without valid sticker\n• Visitor parking: max 1 night, Gate 1 approval\n• Stilt parking owners must use their own\n\nApply at office Mon–Sat 10am–6pm.`, undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/security") {
    await sendMessage(chatId, `🚨 <b>Security Staff Contacts</b>\n\n👮 Anil Kumar — 9918131143\n👮 Dharmendra Kumar — 8755651030\n👮 Subodh — 9262616523\n👮 Sushil Kumar — 8800681891\n\n🔒 Main Gate (Gate 1): Open 24x7`, undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/contact") {
    await sendMessage(chatId,
      `📞 <b>IRS Society Management Contacts</b>\n\n` +
      `👤 <b>Chairman:</b> Shri Vinodanand Jha (IRS)\n` +
      `👤 <b>Vice Chairman:</b> Shri Dheeraj Bhatnagar (IRS)\n` +
      `👤 <b>Secretary:</b> Shri Amitabh Shukla (IRS)\n` +
      `👤 <b>Treasurer:</b> Ms. Ruchika Sharma\n\n` +
      `📍 Abhay Khand-2, Indirapuram, Ghaziabad\n` +
      `🕐 Office: Mon–Sat 10am–6pm\n🔒 Security 24x7: /security`,
      undefined, replyTo
    );
    return new Response("OK", { status: 200 });
  }
  if (text === "/finance") {
    await sendMessage(chatId,
      `💰 <b>IRS CGHS Financial Overview (FY 2021-22)</b>\n\n` +
      `• Working Capital: ₹1,35,87,173\n• Exit Fees Fund: ₹1,09,66,495\n• Bank Balance: ₹83,74,045\n• AMC Dues Receivable: ₹49,30,030\n\n` +
      `Audited by I.P. Pasricha & Co., CA, New Delhi. Grade: "G" (Satisfactory)\n\n` +
      `AMC FY 2024-25: Vacant ₹30k | Resident ₹34k | Tenanted ₹36k`,
      undefined, replyTo
    );
    return new Response("OK", { status: 200 });
  }
  if (text === "/notices") {
    await sendMessage(chatId,
      `📢 <b>Recent Important Notices</b>\n\n` +
      `🚗 Parking Stickers mandatory from 01/05/2025\n` +
      `🏗️ Construction: ₹50,000 deposit now required\n` +
      `💰 Exit Fee increased to ₹4,00,000\n` +
      `🌳 Parks: No personal storage items allowed\n` +
      `📹 32 CCTV cameras installed & operational\n\n` +
      `For full details, visit the society office.`,
      undefined, replyTo
    );
    return new Response("OK", { status: 200 });
  }
  if (text === "/faq") {
    const faqs = await base44.asServiceRole.entities.SocietyFAQ.list();
    if (!faqs || faqs.length === 0) {
      await sendMessage(chatId, "📋 No FAQs configured yet. Ask me your question directly!", undefined, replyTo);
    } else {
      const categories = [...new Set(faqs.map((f: any) => f.category))];
      let msg = "📋 <b>Frequently Asked Questions</b>\n\n";
      for (const cat of categories) {
        msg += `<b>📌 ${cat}</b>\n`;
        faqs.filter((f: any) => f.category === cat).slice(0, 3).forEach((f: any) => { msg += `• ${f.question}\n`; });
        msg += "\n";
      }
      msg += "Type your question for a full answer!";
      await sendMessage(chatId, msg, undefined, replyTo);
    }
    return new Response("OK", { status: 200 });
  }
  if (text === "/forms") {
    await sendMessage(chatId,
      `📄 <b>Society Forms — Download & Fill</b>\n\n` +
      `📋 <b>Form 9</b> — Additional Parking Space Application\n` +
      `🔗 https://base44.app/api/apps/69b47b33affe5a86a6ead4b7/files/mp/public/69b47b33affe5a86a6ead4b7/f16a2ee94_form9_parking.pdf\n\n` +
      `📋 <b>Form 15 & 16</b> — Transfer of Membership/Shares\n` +
      `🔗 https://base44.app/api/apps/69b47b33affe5a86a6ead4b7/files/mp/public/69b47b33affe5a86a6ead4b7/bf081b68d_form15_16_transfer.pdf\n\n` +
      `Print, fill, and submit to society office (Mon–Sat 10am–6pm).`,
      undefined, replyTo
    );
    return new Response("OK", { status: 200 });
  }
  if (text === "/membership") {
    await sendMessage(chatId,
      `👤 <b>Membership Update</b>\n\nTo update your membership details, visit the society office with:\n• Original documents\n• ID proof (Aadhaar/PAN)\n• Recent photograph\n\n🕐 Mon–Sat 10am–6pm`,
      undefined, replyTo
    );
    return new Response("OK", { status: 200 });
  }
    if (text === "/structure") {
    await sendMessage(chatId,
      `🏛️ <b>IRS CGHS Society — EC Structure</b>\n\n` +
      `👤 <b>Chairman:</b> Shri Vinodanand Jha (IRS)\n` +
      `👤 <b>Vice Chairman:</b> Shri Dheeraj Bhatnagar\n` +
      `👤 <b>Secretary:</b> Shri Amitabh Shukla\n` +
      `👤 <b>Joint Secretary:</b> Shri R.D. Chaudhary\n` +
      `👤 <b>Treasurer:</b> Ms. Ruchika Sharma\n\n` +
      `<b>📍 Office:</b> Abhay Khand-2, Indirapuram, Ghaziabad\n` +
      `<b>🕐 Hours:</b> Mon–Sat 10am–6pm\n\n` +
      `For complaints use /ticket | For queries use /contact`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/tickets") {
    await sendMessage(chatId,
      `🎫 <b>Complaints & Tickets</b>\n\n` +
      `Raise a new complaint:\n👉 /ticket\n\n` +
      `Track existing ticket:\n👉 /status IRS-XXXXXX\n\n` +
      `<b>Ticket Types Available:</b>\n` +
      `🔧 Maintenance — Roads, lights, lifts, common areas\n` +
      `🚨 Security — Unauthorized entry, theft, safety issues\n` +
      `🅿️ Parking — Unauthorized vehicles, sticker issues\n` +
      `🌳 Parks — Damage, cleanliness, encroachment\n` +
      `🏗️ Construction — Malba, noise, rule violations\n` +
      `📋 General — Any other society matter\n\n` +
      `All tickets are logged and EC is notified instantly.`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/payments") {
    await sendMessage(chatId,
      `💳 <b>Payments & Dues</b>\n\n` +
      `<b>AMC Charges (FY 2024-25):</b>\n` +
      `🏗️ Vacant Plot: ₹30,000/year\n` +
      `🏠 Resident Member: ₹34,000/year\n` +
      `🏢 Tenanted House: ₹36,000/year\n` +
      `⚠️ 15% interest on late payment from Apr 2024\n\n` +
      `<b>How to Pay:</b>\n` +
      `1️⃣ <b>NoBrokerHood App</b> — Pay online (easiest)\n` +
      `2️⃣ <b>Cheque/DD</b> — At society office\n` +
      `3️⃣ <b>NEFT/Bank Transfer</b>:\n` +
      `   Bank of Baroda, Indirapuram Branch\n` +
      `   Account: IRS CGHS Society\n` +
      `   (Account no. available at office)\n\n` +
      `<b>Other Charges:</b>\n` +
      `• Extra parking sticker: ₹1,200/year\n` +
      `• Exit/NOC fee: ₹4,00,000\n` +
      `• Construction deposit: ₹50,000 (refundable)\n\n` +
      `🕐 Office: Mon–Sat 10am–6pm\n` +
      `⚠️ Always collect receipt after payment.`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/amc") {
    await sendMessage(chatId,
      `💰 <b>AMC Charges (FY 2024-25)</b>\n\n` +
      `🏗️ Vacant Plot: ₹30,000/year\n` +
      `🏠 Resident Member: ₹34,000/year\n` +
      `🏢 Tenanted House: ₹36,000/year\n\n` +
      `⚠️ 15% interest on unpaid dues from 01/04/2024\n` +
      `🎁 Rebate for one-time payment before 30th June\n\n` +
      `Pay via NoBrokerHood app or at office Mon–Sat 10am–6pm.`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/members") {
    await sendMessage(chatId,
      `👥 <b>Member Directory</b>\n\n` +
      `Search by plot number:\n👉 /plot 46\n\n` +
      `Search by name:\n👉 /member Sharma\n\n` +
      `<i>Only basic info (name, plot, status) is shown to protect member privacy.</i>`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/about") {
    await sendMessage(chatId,
      `🏢 <b>IRS CGHS Society</b>\n\n` +
      `📍 Abhay Khand-2, Indirapuram, Ghaziabad\n` +
      `🏘️ Total Plots: 131\n` +
      `🔒 Gates: 4 (Gate 1 open 24x7)\n` +
      `📹 CCTV: 32 cameras\n` +
      `🌳 Parks: Central Park + 4 smaller parks\n\n` +
      `<b>EC Contacts:</b> /contact\n` +
      `<b>Security:</b> /security\n` +
      `<b>Financials:</b> /finance\n` +
      `<b>Rules:</b> /rules`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/services" || text === "/maid" || text === "/maids" || text === "/driver" || text === "/milkman") {
    if (text === "/maid" || text === "/maids") {
      await sendMessage(chatId,
        `🧹 <b>Maids working in IRS CGHS Society</b>\n` +
        `<i>(Source: NoBrokerHood — 112+ registered)</i>\n\n` +
        `<b>Name</b>                    <b>Plot/Flat</b>\n` +
        `─────────────────────────────\n` +
        `Anjali               Plot-061-FF\n` +
        `Asha                 Flat-054\n` +
        `Shaili               Plot-100-FF\n` +
        `Naziya Khatun        Flat-031\n` +
        `Manshi               Plot-101-FF\n` +
        `Reena                Flat-FF-097\n` +
        `Suniti               Flat-054\n` +
        `Guddi                Flat-031\n` +
        `Ashmira Khatoon      Flat-FF-099\n` +
        `Chandni Kumari       Plot-046-GF\n` +
        `Sageera              Plot-103-GF\n` +
        `Pooja Devi           Plot-038-GF\n` +
        `Seema                Flat-FF-097\n` +
        `Mithilesh            Plot-125-GF\n` +
        `Usha                 Flat-FF-099\n` +
        `Rani                 Flat-075\n` +
        `Usha Gupta           Flat-047\n` +
        `Saloni               Flat-031\n` +
        `Vidya Bharti         Flat-047\n` +
        `Varsha               Flat-070\n` +
        `Shaista Parveen      Flat-GF-042\n` +
        `Pranshi              Flat-054\n` +
        `Tetar Kumari         Flat-FF-033\n` +
        `Rukshana             Plot-106-SF\n` +
        `Sakeena              Flat-030\n` +
        `Bacchi Devi          Flat-059\n` +
        `Kiran                Flat-010\n` +
        `Anju                 Flat-GF-077\n` +
        `Raj Bala             Flat-114\n` +
        `Kanchan              Plot-087-GF\n` +
        `Lata                 Plot-106-GF\n` +
        `Shivani              Plot-056-GF\n` +
        `Khushbu              Plot-028-FF\n` +
        `Munni                Plot-077-SF\n` +
        `Neelam Devi          Plot-104-GF\n\n` +
        `<i>For full list (112+) → NoBrokerHood App → Find People</i>`,
        undefined, replyTo);
      return new Response("OK", { status: 200 });
    }
    // Main services menu
    await sendMessage(chatId,
      `🛎️ <b>Society Service Providers</b>\n\n` +
      `Find domestic workers & helpers registered in IRS CGHS:\n\n` +
      `🧹 /maid — Maids (112+ registered)\n` +
      `🚗 /driver — Drivers (37+ registered)\n` +
      `🥛 /milkman — Milkmen (11+ registered)\n\n` +
      `<b>How to contact:</b>\n` +
      `• Open NoBrokerHood App → Find People → Select category\n` +
      `• Call directly from the app\n\n` +
      `<i>Data sourced from NoBrokerHood. For updated/full list use the app.</i>`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/driver" || text === "/drivers") {
    await sendMessage(chatId,
      `🚗 <b>Drivers in IRS CGHS Society</b>\n\n` +
      `<b>37+ drivers registered</b> in NoBrokerHood for IRS CGHS.\n\n` +
      `To view full list with contact numbers:\n` +
      `📱 Open <b>NoBrokerHood App</b>\n` +
      `→ Find People & Help\n` +
      `→ Driver\n\n` +
      `Or call NoBrokerHood: 91193 00000`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/milkman" || text === "/milk") {
    await sendMessage(chatId,
      `🥛 <b>Milkmen in IRS CGHS Society</b>\n\n` +
      `<b>11+ milkmen registered</b> in NoBrokerHood for IRS CGHS.\n\n` +
      `To view full list with contact numbers:\n` +
      `📱 Open <b>NoBrokerHood App</b>\n` +
      `→ Find People & Help\n` +
      `→ Milkman\n\n` +
      `Or call NoBrokerHood: 91193 00000`,
      undefined, replyTo);
    return new Response("OK", { status: 200 });
  }
  if (text === "/ticket") {
    await sendMessage(chatId,
      `🎫 <b>Raise a Ticket</b>\n\nSelect type — then just describe your issue in one message:`,
      inlineKeyboard([
        [{ text: "🔧 Maintenance", data: "ticket_type_Maintenance" }, { text: "🚨 Security", data: "ticket_type_Security" }],
        [{ text: "🅿️ Parking", data: "ticket_type_Parking" }, { text: "🌳 Parks/Common Area", data: "ticket_type_Parks" }],
        [{ text: "🏗️ Construction", data: "ticket_type_Construction" }, { text: "📋 General", data: "ticket_type_General" }],
      ]),
      replyTo
    );
    return new Response("OK", { status: 200 });
  }
  if (text.startsWith("/status ")) {
    const ticketNum = text.replace("/status ", "").trim().toUpperCase();
    try {
      const tickets = await base44.asServiceRole.entities.SocietyTicket.filter({ ticket_number: ticketNum });
      if (tickets && tickets.length > 0) {
        const t = tickets[0];
        await sendMessage(chatId,
          `🎫 <b>Ticket Status: ${t.ticket_number}</b>\n\n<b>Type:</b> ${t.ticket_type}\n<b>Status:</b> ${t.status}\n<b>Priority:</b> ${t.priority}\n<b>Issue:</b> ${t.description?.substring(0, 150) || "N/A"}\n\n${t.admin_response ? `<b>Admin Response:</b>\n${t.admin_response}` : "⏳ Awaiting admin response..."}`,
          undefined, replyTo
        );
      } else {
        await sendMessage(chatId, `❌ Ticket <b>${ticketNum}</b> not found.`, undefined, replyTo);
      }
    } catch (e) {
      await sendMessage(chatId, "⚠️ Error fetching ticket. Try again shortly.", undefined, replyTo);
    }
    return new Response("OK", { status: 200 });
  }
  if (text.startsWith("/plot ")) {
    const plotNum = text.replace("/plot ", "").trim();
    try {
      const members = await base44.asServiceRole.entities.SocietyMember.filter({ plot_house_number: plotNum });
      if (members && members.length > 0) {
        const m = members[0];
        await sendMessage(chatId,
          `🏠 <b>Plot ${plotNum} Details</b>\n\n👤 <b>Owner:</b> ${m.name}\n📋 <b>Membership No.:</b> ${m.membership_number || "N/A"}\n🏷️ <b>Type:</b> ${m.member_type || "N/A"}\n🚗 <b>Vehicles:</b> ${m.vehicle_numbers || "N/A"}\n🅿️ <b>Parking Slot:</b> ${m.parking_slot || "N/A"}`,
          undefined, replyTo
        );
      } else {
        await sendMessage(chatId, `❌ No member found for Plot <b>${plotNum}</b>.`, undefined, replyTo);
      }
    } catch (e) {
      await sendMessage(chatId, "⚠️ Error looking up plot.", undefined, replyTo);
    }
    return new Response("OK", { status: 200 });
  }
  if (text.startsWith("/member ")) {
    const searchName = text.replace("/member ", "").trim().toLowerCase();
    try {
      const allMembers = await base44.asServiceRole.entities.SocietyMember.list();
      const matches = (allMembers || []).filter((m: any) => (m.name || "").toLowerCase().includes(searchName)).slice(0, 5);
      if (matches.length > 0) {
        let msg = `🔍 <b>Members matching "${searchName}":</b>\n\n`;
        matches.forEach((m: any) => { msg += `👤 <b>${m.name}</b> — Plot ${m.plot_house_number || "N/A"} | ${m.member_type || "Member"}\n`; });
        await sendMessage(chatId, msg, undefined, replyTo);
      } else {
        await sendMessage(chatId, `❌ No members found matching "<b>${searchName}</b>".`, undefined, replyTo);
      }
    } catch (e) {
      await sendMessage(chatId, "⚠️ Error searching members.", undefined, replyTo);
    }
    return new Response("OK", { status: 200 });
  }

  // ── FREE TEXT — keyword match or AI ──
  if (!text.startsWith("/")) {
    await sendTyping(chatId);
    const keywordAnswer = getKeywordAnswer(text);
    let answer = keywordAnswer || "";
    let status = "answered";
    if (!keywordAnswer) {
      try {
        const faqs = await base44.asServiceRole.entities.SocietyFAQ.list();
        answer = await getAIAnswer(base44, text, faqs || []);
      } catch (e) {
        answer = "Thank you for your question! I'll escalate this to the management team. 🙏";
        status = "escalated";
      }
    }
    const urgentWords = ["urgent", "emergency", "leak", "fire", "break-in", "theft", "accident", "flood", "burst"];
    if (urgentWords.some(k => text.toLowerCase().includes(k))) {
      status = "escalated";
      answer += "\n\n🚨 <b>This looks urgent!</b> I've flagged this for immediate attention.";
    }
    try {
      await base44.asServiceRole.entities.SocietyQuery.create({
        telegram_user_id: userId, telegram_username: username,
        member_name: firstName, question: text,
        answer_given: answer, status, chat_id: chatId.toString(),
      });
    } catch (e) { console.error("DB save error:", e); }
    await sendMessage(chatId, answer, undefined, replyTo);
  }

  return new Response("OK", { status: 200 });
});
