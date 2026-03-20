// Momentum by Samay — Gym Bot v5.3 — Visitor Flow + Menu Updates + Plan Fix
// AI receptionist + Employee Attendance Tracker with multi-session daily tracking

const BOT_TOKEN = Deno.env.get("MOMENTUM_GYM_BOT_TOKEN") || "";
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const APP_ID = "69b47b33affe5a86a6ead4b7";
const API_KEY = Deno.env.get("BASE44_API_KEY") || "687edb5facdc47f499f41ba56bbe9842";
const DB_BASE = `https://app.base44.com/api/apps/${APP_ID}/entities`;

const DEBU_PHONE = "+919654008130";

// ── Gym GPS coordinates (Gaur Ganga 2, Sector 4, Vaishali, Ghaziabad) ──
const GYM_LAT = 28.6486;
const GYM_LNG = 77.3418;
const GYM_RADIUS_M = 300; // Allow check-in within 300 metres

// ── Haversine distance (metres) ──
function haversineMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Send location request keyboard ──
function locationKeyboard(action: string) {
  return {
    keyboard: [[{ text: `📍 Share Location for ${action}`, request_location: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}

function removeKeyboard() {
  return { remove_keyboard: true };
}
const SAMAY_PHONE = "+919278982858";
const SAMAY_CHAT_ID = Deno.env.get("SAMAY_CHAT_ID") || "7020550874";

const PLANS = [
  { name: "Monthly", price: 3500, duration: "1 month" },
  { name: "Quarterly", price: 7500, duration: "3 months" },
  { name: "Half Yearly", price: 11000, duration: "6 months" },
  { name: "Yearly", price: 17000, duration: "12 months" },
];

// ── DB helpers ──
async function dbList(entity: string, filter?: Record<string, string>): Promise<any[]> {
  let url = `${DB_BASE}/${entity}`;
  if (filter) url += `?${new URLSearchParams(filter as any)}`;
  const res = await fetch(url, { headers: { "api_key": API_KEY } });
  if (!res.ok) return [];
  const rows = await res.json();
  // Flatten .data into top-level for easy field access
  return rows.map((r: any) => r.data ? { ...r, ...(r.data) } : r);
}
async function dbCreate(entity: string, data: any): Promise<any> {
  const res = await fetch(`${DB_BASE}/${entity}`, {
    method: "POST", headers: { "api_key": API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) { console.error("dbCreate failed:", await res.text()); return null; }
  return await res.json();
}
async function dbUpdate(entity: string, id: string, data: any): Promise<any> {
  const res = await fetch(`${DB_BASE}/${entity}/${id}`, {
    method: "PUT", headers: { "api_key": API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) { console.error("dbUpdate failed:", await res.text()); return null; }
  return await res.json();
}

// ── IST time helpers ──
function nowIST(): { date: string; time: string } {
  const now = new Date();
  const ist = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const date = ist.getFullYear() + "-" +
    String(ist.getMonth() + 1).padStart(2, "0") + "-" +
    String(ist.getDate()).padStart(2, "0");
  const time = String(ist.getHours()).padStart(2, "0") + ":" + String(ist.getMinutes()).padStart(2, "0");
  return { date, time };
}

function timeToMins(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function minsToHMS(mins: number): string {
  if (mins <= 0) return "0h 0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

// ── Employee lookup ──
async function findEmployee(userId: string): Promise<any | null> {
  const all = await dbList("Employee");
  const found = all.find((e: any) => (e.data?.telegram_user_id || e.telegram_user_id) === userId);
  if (!found) return null;
  // Normalize: flatten .data into top-level for easy access
  return { ...found, ...(found.data || {}) };
}

// ── Parse per-class rate ──
function parseEmployeeNotes(notes: string): { payType: string; className: string; rate: number } | null {
  if (!notes || !notes.includes("pay_type:per_class")) return null;
  const parts: Record<string, string> = {};
  notes.split("|").forEach(p => { const [k, v] = p.split(":"); if (k && v) parts[k.trim()] = v.trim(); });
  return { payType: "per_class", className: parts["class"] || "", rate: parseInt(parts["rate"] || "0") };
}

// ── Parse day sessions from notes field ──
// We store all sessions in the notes field as JSON array on a single EmployeeAttendance record per day
// Format: [{ in: "09:00", out: "11:00" }, { in: "12:00", out: null }]
function parseSessions(notes: string): Array<{ in: string; out: string | null; class?: string; rate?: number }> {
  try {
    const parsed = JSON.parse(notes);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
}

// ── Calculate total time inside & outside from sessions ──
function calcTimes(sessions: Array<{ in: string; out: string | null }>, currentTime: string): {
  totalInsideMins: number;
  totalOutsideMins: number;
  timeline: string;
} {
  let totalInsideMins = 0;
  let timeline = "";
  const sorted = [...sessions].sort((a, b) => timeToMins(a.in) - timeToMins(b.in));

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    const outTime = s.out || currentTime;
    const insideMins = timeToMins(outTime) - timeToMins(s.in);
    totalInsideMins += Math.max(0, insideMins);
    timeline += `  🟢 In: ${s.in}`;
    if (s.out) timeline += ` → 🔴 Out: ${s.out} (${minsToHMS(insideMins)})\n`;
    else timeline += ` → 🟡 Still inside\n`;

    // Gap between sessions = outside time
    if (i < sorted.length - 1 && s.out) {
      const nextIn = sorted[i + 1].in;
      const outsideMins = timeToMins(nextIn) - timeToMins(s.out);
      if (outsideMins > 0) timeline += `  ⬜ Out of premises: ${minsToHMS(outsideMins)}\n`;
    }
  }

  // Total outside = total day span minus inside
  const firstIn = sorted.length > 0 ? timeToMins(sorted[0].in) : 0;
  const lastEvent = sorted.length > 0 ? timeToMins(sorted[sorted.length - 1].out || currentTime) : 0;
  const totalSpanMins = lastEvent - firstIn;
  const totalOutsideMins = Math.max(0, totalSpanMins - totalInsideMins);

  return { totalInsideMins, totalOutsideMins, timeline };
}

// ── CHECKIN handler ──
async function handleEmployeeCheckin(chatId: number | string, userId: string, employee: any) {
  const { date, time } = nowIST();
  const allRecords = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const todayRecord = allRecords.find((r: any) => r.date === date);

  if (todayRecord) {
    const sessions = parseSessions(todayRecord.notes || "[]");
    const openSession = sessions.find(s => !s.out);
    if (openSession) {
      await sendMessage(chatId,
        `⚠️ <b>${employee.name}</b>, you're already inside since <b>${openSession.in}</b>.\n\nUse /checkout when you leave.`);
      return;
    }
    // Already has records for today but currently outside — new session
    const empNotes = parseEmployeeNotes(employee.notes || "");
    if (empNotes) {
      await saveSession(userId, { step: "emp_class_select", emp_id: employee.id, emp_name: employee.name, date, time, rate: empNotes.rate, default_class: empNotes.className, record_id: todayRecord.id });
      await sendMessage(chatId, `👋 <b>${employee.name}</b>, welcome back!\n\nWhich class are you taking?`,
        inlineKeyboard([
          [{ text: `🎵 ${empNotes.className} (₹${empNotes.rate})`, data: `emp_class_${empNotes.className}` }],
          [{ text: "📝 Different class", data: "emp_class_other" }],
        ]));
    } else {
      sessions.push({ in: time, out: null });
      await dbUpdate("EmployeeAttendance", todayRecord.id, {
        check_in_time: sessions[0].in,
        notes: JSON.stringify(sessions),
        status: "present",
      });
      await sendMessage(chatId,
        `✅ <b>Welcome back, ${employee.name}!</b>\n\n📅 ${date} | ⏰ Re-entered: <b>${time}</b>\n\nThis is session #${sessions.length} today. Use /checkout when you leave again.\n\nType /mytoday to see your full day summary.`);
    }
    return;
  }

  // First check-in of the day
  const empNotes = parseEmployeeNotes(employee.notes || "");
  if (empNotes) {
    await saveSession(userId, { step: "emp_class_select", emp_id: employee.id, emp_name: employee.name, date, time, rate: empNotes.rate, default_class: empNotes.className, record_id: null });
    await sendMessage(chatId, `👋 <b>${employee.name}</b>!\n\nWhich class are you taking today?`,
      inlineKeyboard([
        [{ text: `🎵 ${empNotes.className} (₹${empNotes.rate})`, data: `emp_class_${empNotes.className}` }],
        [{ text: "📝 Different class today", data: "emp_class_other" }],
      ]));
  } else {
    const sessions = [{ in: time, out: null }];
    await dbCreate("EmployeeAttendance", {
      employee_name: employee.name,
      employee_id: employee.id,
      telegram_user_id: userId,
      telegram_username: employee.telegram_username || "",
      date,
      check_in_time: time,
      status: "present",
      notes: JSON.stringify(sessions),
    });
    await sendMessage(chatId,
      `✅ <b>Check-in recorded!</b>\n\n👤 <b>${employee.name}</b>\n📅 Date: ${date}\n⏰ Check-in: <b>${time}</b>\n\nUse /checkout when you leave. If you step out and come back, just /checkin again!`);
  }
}

// ── CHECKOUT handler ──
async function handleEmployeeCheckout(chatId: number | string, userId: string, employee: any) {
  const { date, time } = nowIST();
  const allRecords = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const todayRecord = allRecords.find((r: any) => r.date === date);

  if (!todayRecord) {
    await sendMessage(chatId, `⚠️ <b>${employee.name}</b>, no check-in found for today.\n\nUse /checkin first.`);
    return;
  }

  const sessions = parseSessions(todayRecord.notes || "[]");
  const openIdx = sessions.findIndex(s => !s.out);

  if (openIdx === -1) {
    await sendMessage(chatId, `⚠️ You're already checked out.\n\nUse /checkin if you come back.\nUse /mytoday to see today's summary.`);
    return;
  }

  sessions[openIdx].out = time;
  const sessionMins = timeToMins(time) - timeToMins(sessions[openIdx].in);

  // Calculate totals
  const { totalInsideMins, totalOutsideMins } = calcTimes(sessions, time);

  await dbUpdate("EmployeeAttendance", todayRecord.id, {
    check_out_time: time,
    working_hours: minsToHMS(totalInsideMins),
    notes: JSON.stringify(sessions),
    status: "present",
  });

  let msg = `🔴 <b>Checked out!</b>\n\n`;
  msg += `👤 <b>${employee.name}</b> | 📅 ${date}\n`;
  msg += `⏰ This session: ${sessions[openIdx].in} → <b>${time}</b> (${minsToHMS(sessionMins)})\n\n`;
  msg += `📊 <b>Today so far:</b>\n`;
  msg += `🟢 Total inside gym: <b>${minsToHMS(totalInsideMins)}</b>\n`;
  if (totalOutsideMins > 0) msg += `⬜ Total outside: <b>${minsToHMS(totalOutsideMins)}</b>\n`;
  msg += `\nIf you're coming back, just /checkin again. 💪`;

  await sendMessage(chatId, msg);
}

// ── MYTODAY handler ──
async function handleMyToday(chatId: number | string, userId: string, employee: any) {
  const { date, time } = nowIST();
  const allRecords = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const todayRecord = allRecords.find((r: any) => r.date === date);

  if (!todayRecord) {
    await sendMessage(chatId, `📋 <b>${employee.name}</b> — No attendance recorded today yet.\n\nUse /checkin to start.`);
    return;
  }

  const sessions = parseSessions(todayRecord.notes || "[]");
  if (sessions.length === 0) {
    await sendMessage(chatId, `📋 No sessions found for today.`);
    return;
  }

  const { totalInsideMins, totalOutsideMins, timeline } = calcTimes(sessions, time);
  const isInsideNow = sessions.some(s => !s.out);

  let msg = `📊 <b>${employee.name} — Today (${date})</b>\n\n`;
  msg += `<b>Timeline:</b>\n${timeline}\n`;
  msg += `━━━━━━━━━━━━━━\n`;
  msg += `🟢 <b>Total inside gym: ${minsToHMS(totalInsideMins)}</b>\n`;
  if (totalOutsideMins > 0) msg += `⬜ <b>Total outside: ${minsToHMS(totalOutsideMins)}</b>\n`;
  msg += `\n📍 Status: ${isInsideNow ? "🟢 Currently inside" : "🔴 Currently outside"}`;

  await sendMessage(chatId, msg);
}

// ── MYSTATS monthly handler ──
async function handleMyStats(chatId: number | string, userId: string, employee: any) {
  const { date } = nowIST();
  const month = date.slice(0, 7);
  const allAtt = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const monthAtt = allAtt.filter((r: any) => r.date?.startsWith(month));
  const empNotes = parseEmployeeNotes(employee.notes || "");

  let totalMonthMins = 0;
  monthAtt.forEach((r: any) => {
    const sessions = parseSessions(r.notes || "[]");
    sessions.forEach(s => {
      if (s.in && s.out) totalMonthMins += Math.max(0, timeToMins(s.out) - timeToMins(s.in));
    });
  });

  let msg = `📊 <b>${employee.name} — ${month}</b>\n\n`;
  msg += `📅 Days attended: <b>${monthAtt.length}</b>\n`;
  msg += `⏱️ Total hours in gym: <b>${minsToHMS(totalMonthMins)}</b>\n`;

  if (empNotes) {
    const totalPay = monthAtt.length * empNotes.rate;
    msg += `💰 Estimated pay: <b>₹${totalPay.toLocaleString("en-IN")}</b> (${monthAtt.length} classes × ₹${empNotes.rate})\n`;
  }

  msg += `\n<b>Last 7 days:</b>\n`;
  monthAtt.slice(-7).forEach((r: any) => {
    const sessions = parseSessions(r.notes || "[]");
    let dayMins = 0;
    sessions.forEach(s => { if (s.in && s.out) dayMins += timeToMins(s.out) - timeToMins(s.in); });
    msg += `• ${r.date}: ${minsToHMS(dayMins)} (${sessions.length} session${sessions.length !== 1 ? "s" : ""})\n`;
  });

  await sendMessage(chatId, msg);
}

// ── Session helpers ──
async function getSession(userId: string): Promise<any> {
  const rows = await dbList("GymLead", { telegram_user_id: `SESSION_${userId}` });
  const active = rows.find((r: any) => r.status === "session");
  if (active) { try { return { _id: active.id, ...JSON.parse(active.notes || "{}") }; } catch { return null; } }
  return null;
}
async function saveSession(userId: string, data: any): Promise<void> {
  const rows = await dbList("GymLead", { telegram_user_id: `SESSION_${userId}` });
  const active = rows.find((r: any) => r.status === "session");
  if (active) {
    await dbUpdate("GymLead", active.id, { notes: JSON.stringify(data) });
  } else {
    await dbCreate("GymLead", {
      telegram_user_id: `SESSION_${userId}`, status: "session",
      name: "session", notes: JSON.stringify(data), chat_id: userId,
    });
  }
}
async function clearSession(userId: string): Promise<void> {
  const rows = await dbList("GymLead", { telegram_user_id: `SESSION_${userId}` });
  for (const r of rows.filter((r: any) => r.status === "session")) {
    await dbUpdate("GymLead", r.id, { notes: "{}", status: "session_cleared" });
  }
}

// ── Save lead ──
async function saveLead(data: {
  userId: string, username: string, name: string, phone?: string,
  query: string, stage: string, tags: string, nextAction: string, chatId: string, notes?: string
}) {
  const existing = await dbList("GymLead", { telegram_user_id: data.userId });
  const active = existing.find((r: any) => r.status !== "session" && r.status !== "session_cleared");
  if (active) {
    await dbUpdate("GymLead", active.id, {
      pipeline_stage: data.stage, tags: data.tags,
      next_action: data.nextAction, query: data.query,
      ...(data.phone && { phone: data.phone }),
      ...(data.name && data.name !== "Unknown" && { name: data.name }),
      ...(data.notes && { notes: data.notes }),
    });
  } else {
    await dbCreate("GymLead", {
      telegram_user_id: data.userId, telegram_username: data.username,
      name: data.name, phone: data.phone || "", query: data.query,
      pipeline_stage: data.stage, tags: data.tags,
      next_action: data.nextAction, chat_id: data.chatId,
      notes: data.notes || "", status: "active",
    });
  }
}

// ── Telegram helpers ──
async function sendMessage(chatId: number | string, text: string, keyboard?: any, replyTo?: number) {
  const body: any = { chat_id: chatId, text, parse_mode: "HTML" };
  if (keyboard) body.reply_markup = keyboard;
  if (replyTo) body.reply_to_message_id = replyTo;
  await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
async function sendTyping(chatId: number | string) {
  await fetch(`${TELEGRAM_API}/sendChatAction`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  });
}
async function sendPhoto(chatId: number | string, photoUrl: string, caption: string, keyboard?: object) {
  const body: Record<string, unknown> = { chat_id: chatId, photo: photoUrl, caption, parse_mode: "HTML" };
  if (keyboard) body.reply_markup = keyboard;
  await fetch(`${TELEGRAM_API}/sendPhoto`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
function inlineKeyboard(buttons: { text: string; data: string }[][]) {
  return { inline_keyboard: buttons.map(row => row.map(btn => ({ text: btn.text, callback_data: btn.data }))) };
}

// ── Exercise Database ──
const EXERCISES: Record<string, string[]> = {
  chest: [
    "Flat Barbell Bench Press — 4×8 | 🎯 Overall chest mass",
    "Incline Dumbbell Press — 3×10 | 🎯 Upper chest",
    "Decline Push-ups — 3×15 | 🎯 Lower chest",
    "Cable Crossover (Low to High) — 3×12 | 🎯 Inner chest",
    "Dumbbell Flyes — 3×12 | 🎯 Chest stretch",
    "Pec Deck Machine — 3×15 | 🎯 Inner chest squeeze",
    "Push-ups (Wide Grip) — 4×20 | 🎯 Chest activation",
    "Incline Barbell Press — 4×8 | 🎯 Upper chest power",
    "Cable Crossover (High to Low) — 3×12 | 🎯 Lower chest",
    "Chest Dips — 3×10 | 🎯 Lower chest & triceps",
  ],
  back: [
    "Deadlift — 4×5 | 🎯 Full back thickness",
    "Pull-ups — 4×8 | 🎯 Lat width",
    "Barbell Bent-over Row — 4×8 | 🎯 Mid back",
    "Lat Pulldown (Wide Grip) — 3×12 | 🎯 Lats",
    "Seated Cable Row — 3×12 | 🎯 Mid back thickness",
    "T-Bar Row — 3×10 | 🎯 Rhomboids",
    "Single Arm Dumbbell Row — 3×10/side | 🎯 Unilateral lats",
    "Lat Pulldown (Close Grip) — 3×12 | 🎯 Lower lats",
    "Face Pulls — 3×15 | 🎯 Rear delts & rhomboids",
    "Hyperextension — 3×15 | 🎯 Lower back",
  ],
  legs: [
    "Barbell Back Squat — 4×8 | 🎯 Quad & glute mass",
    "Romanian Deadlift — 3×10 | 🎯 Hamstrings",
    "Leg Press — 4×12 | 🎯 Quad volume",
    "Leg Curl (Lying) — 3×12 | 🎯 Hamstrings",
    "Leg Extension — 3×15 | 🎯 Quad isolation",
    "Walking Lunges — 3×12/leg | 🎯 Quads & glutes",
    "Bulgarian Split Squat — 3×10/leg | 🎯 Unilateral strength",
    "Calf Raises (Standing) — 4×20 | 🎯 Gastrocnemius",
    "Sumo Squat — 3×12 | 🎯 Inner thighs & glutes",
    "Goblet Squat — 3×15 | 🎯 Mobility + quads",
  ],
  shoulders: [
    "Overhead Barbell Press — 4×8 | 🎯 Front & overall delt",
    "Dumbbell Lateral Raise — 4×15 | 🎯 Side delts",
    "Arnold Press — 3×10 | 🎯 All 3 delt heads",
    "Rear Delt Flye — 3×15 | 🎯 Posterior delt",
    "Front Dumbbell Raise — 3×12 | 🎯 Front delt",
    "Upright Row — 3×12 | 🎯 Side delts & traps",
    "Cable Lateral Raise — 3×15 | 🎯 Constant tension side delt",
    "Machine Shoulder Press — 3×12 | 🎯 Stability + volume",
    "Face Pulls (Rope) — 3×15 | 🎯 Rear delts",
    "Shrugs — 3×15 | 🎯 Upper traps",
  ],
  arms: [
    "Barbell Curl — 4×10 | 🎯 Bicep mass",
    "Skull Crushers — 4×10 | 🎯 Tricep mass",
    "Hammer Curl — 3×12 | 🎯 Brachialis",
    "Close Grip Bench Press — 3×10 | 🎯 Tricep power",
    "Preacher Curl — 3×12 | 🎯 Bicep peak",
    "Rope Pushdown — 3×15 | 🎯 Tricep definition",
    "Incline Dumbbell Curl — 3×12 | 🎯 Long head stretch",
    "Overhead Tricep Extension — 3×12 | 🎯 Long head",
    "Concentration Curl — 3×12/arm | 🎯 Peak isolation",
    "Diamond Push-ups — 3×15 | 🎯 Medial tricep head",
  ],
  core: [
    "Plank — 3×60s | 🎯 Full core stability",
    "Cable Crunches — 3×15 | 🎯 Upper abs",
    "Hanging Leg Raise — 3×12 | 🎯 Lower abs",
    "Russian Twists — 3×20 | 🎯 Obliques",
    "Ab Wheel Rollout — 3×10 | 🎯 Deep core",
    "Side Plank — 3×45s/side | 🎯 Obliques",
    "Bicycle Crunches — 3×20 | 🎯 Entire core",
    "Decline Sit-up — 3×15 | 🎯 Upper abs",
    "Dragon Flag — 3×8 | 🎯 Full core power",
    "Mountain Climbers — 3×30s | 🎯 Core + cardio",
  ],
  fullbody: [
    "Barbell Deadlift — 3×5 | 🎯 Full posterior chain",
    "Power Clean — 3×5 | 🎯 Explosive full body",
    "Thrusters (DB/Barbell) — 3×10 | 🎯 Legs + shoulders",
    "Pull-ups — 3×8 | 🎯 Back + biceps",
    "Burpees — 3×15 | 🎯 Conditioning",
    "Kettlebell Swing — 4×15 | 🎯 Hips + core",
    "Box Jumps — 3×10 | 🎯 Explosive legs",
    "Farmer's Carry — 3×30m | 🎯 Grip + core + traps",
    "Man Maker — 3×8 | 🎯 Total body",
    "Battle Ropes — 3×30s | 🎯 Conditioning + arms",
  ],
};


// ── Exercise GIFs (fitnessprogramer.com) ──
const FP = "https://fitnessprogramer.com/wp-content/uploads/";
const EXERCISE_IMAGES: Record<string, Record<string, string>> = {
  chest: {
    "Flat Barbell Bench Press — 4×8 | 🎯 Overall chest mass": FP + "2021/02/Incline-Barbell-Bench-Press-300x300.gif",
    "Incline Dumbbell Press — 3×10 | 🎯 Upper chest": FP + "2021/02/Incline-Dumbbell-Press-300x300.gif",
    "Decline Push-ups — 3×15 | 🎯 Lower chest": FP + "2021/08/stability-ball-decline-push-ups.gif",
    "Cable Crossover (Low to High) — 3×12 | 🎯 Inner chest": FP + "2021/02/Cable-Crossover.gif",
    "Dumbbell Flyes — 3×12 | 🎯 Chest stretch": FP + "2021/02/Pec-Deck-Fly-300x300.gif",
    "Pec Deck Machine — 3×15 | 🎯 Inner chest squeeze": FP + "2021/02/Pec-Deck-Fly-300x300.gif",
    "Push-ups (Wide Grip) — 4×20 | 🎯 Chest activation": FP + "2021/02/Push-Up.gif",
    "Incline Barbell Press — 4×8 | 🎯 Upper chest power": FP + "2021/02/Incline-Barbell-Bench-Press-300x300.gif",
    "Cable Crossover (High to Low) — 3×12 | 🎯 Lower chest": FP + "2021/02/Cable-Crossover.gif",
    "Chest Dips — 3×10 | 🎯 Lower chest & triceps": FP + "2021/06/Chest-Dips-300x300.gif",
  },
  back: {
    "Deadlift — 4×5 | 🎯 Full back thickness": FP + "2021/02/Barbell-Deadlift-300x300.gif",
    "Pull-ups — 4×8 | 🎯 Lat width": FP + "2025/07/Top-Half-Pull-up-300x300.gif",
    "Barbell Bent-over Row — 4×8 | 🎯 Mid back": FP + "2021/02/Barbell-Bent-Over-Row-300x300.gif",
    "Lat Pulldown (Wide Grip) — 3×12 | 🎯 Lats": FP + "2021/08/Cable-Rear-Pulldown.gif",
    "Seated Cable Row — 3×12 | 🎯 Mid back thickness": FP + "2021/02/Seated-Cable-Row.gif",
    "T-Bar Row — 3×10 | 🎯 Rhomboids": FP + "2021/06/T-Bar-Row.gif",
    "Single Arm Dumbbell Row — 3×10/side | 🎯 Unilateral lats": FP + "2022/12/One-Arm-Dumbbell-Upright-Row-300x300.gif",
    "Lat Pulldown (Close Grip) — 3×12 | 🎯 Lower lats": FP + "2021/02/Lat-Pulldown.gif",
    "Face Pulls — 3×15 | 🎯 Rear delts & rhomboids": FP + "2021/02/Face-Pull.gif",
    "Hyperextension — 3×15 | 🎯 Lower back": FP + "2021/02/hyperextension-300x300.gif",
  },
  legs: {
    "Barbell Back Squat — 4×8 | 🎯 Quad & glute mass": FP + "2021/02/BARBELL-SQUAT-300x300.gif",
    "Romanian Deadlift — 3×10 | 🎯 Hamstrings": FP + "2021/02/Barbell-Romanian-Deadlift-300x300.gif",
    "Leg Press — 4×12 | 🎯 Quad volume": FP + "2022/07/Smith-Machine-Leg-Press-300x300.gif",
    "Leg Curl (Lying) — 3×12 | 🎯 Hamstrings": FP + "2021/02/Leg-Curl-300x300.gif",
    "Leg Extension — 3×15 | 🎯 Quad isolation": FP + "2021/02/LEG-EXTENSION-300x300.gif",
    "Walking Lunges — 3×12/leg | 🎯 Quads & glutes": FP + "2023/09/dumbbell-lunges-300x300.gif",
    "Bulgarian Split Squat — 3×10/leg | 🎯 Unilateral strength": FP + "2023/03/Bulgarian-Jump-Squat-300x300.gif",
    "Calf Raises (Standing) — 4×20 | 🎯 Gastrocnemius": FP + "2021/06/Standing-Calf-Raise.gif",
    "Sumo Squat — 3×12 | 🎯 Inner thighs & glutes": FP + "2021/02/Barbell-sumo-squat-300x300.gif",
    "Goblet Squat — 3×15 | 🎯 Mobility + quads": FP + "2025/07/Heel-Elevated-Goblet-Squat-300x300.gif",
  },
  shoulders: {
    "Overhead Barbell Press — 4×8 | 🎯 Front & overall delt": FP + "2021/07/Barbell-Standing-Military-Press-300x300.gif",
    "Dumbbell Lateral Raise — 4×15 | 🎯 Side delts": FP + "2021/02/Dumbbell-Lateral-Raise-300x300.gif",
    "Arnold Press — 3×10 | 🎯 All 3 delt heads": FP + "2021/10/Half-Arnold-Press.gif",
    "Rear Delt Flye — 3×15 | 🎯 Posterior delt": FP + "2021/02/Rear-Delt-Machine-Flys-300x300.gif",
    "Front Dumbbell Raise — 3×12 | 🎯 Front delt": FP + "2021/06/Alternating-Dumbbell-Front-Raise-300x300.gif",
    "Upright Row — 3×12 | 🎯 Side delts & traps": FP + "2021/02/Cable-Upright-Row-300x300.gif",
    "Cable Lateral Raise — 3×15 | 🎯 Constant tension side delt": FP + "2021/02/Cable-Lateral-Raise-300x300.gif",
    "Machine Shoulder Press — 3×12 | 🎯 Stability + volume": FP + "2021/02/Smith-Machine-Shoulder-Press-300x300.gif",
    "Face Pulls (Rope) — 3×15 | 🎯 Rear delts": FP + "2021/02/Face-Pull.gif",
    "Shrugs — 3×15 | 🎯 Upper traps": FP + "2021/02/Barbell-Shrug-300x300.gif",
  },
  arms: {
    "Barbell Curl — 4×10 | 🎯 Bicep mass": FP + "2021/02/Barbell-Curl-300x300.gif",
    "Skull Crushers — 4×10 | 🎯 Tricep mass": FP + "2021/06/Dumbbell-Skull-Crusher-300x300.gif",
    "Hammer Curl — 3×12 | 🎯 Brachialis": FP + "2025/07/cable-single-arm-hammer-curl-300x300.gif",
    "Close Grip Bench Press — 3×10 | 🎯 Tricep power": FP + "2021/02/Close-Grip-Bench-Press-300x300.gif",
    "Preacher Curl — 3×12 | 🎯 Bicep peak": FP + "2021/02/Dumbbell-Preacher-Curl-300x300.gif",
    "Rope Pushdown — 3×15 | 🎯 Tricep definition": FP + "2022/11/One-arm-triceps-pushdown-300x300.gif",
    "Incline Dumbbell Curl — 3×12 | 🎯 Long head stretch": FP + "2021/02/Seated-Incline-Dumbbell-Curl-300x300.gif",
    "Overhead Tricep Extension — 3×12 | 🎯 Long head": FP + "2021/04/Cable-Rope-Overhead-Triceps-Extension-300x300.gif",
    "Concentration Curl — 3×12/arm | 🎯 Peak isolation": FP + "2023/10/Standing-Barbell-Concentration-Curl-300x300.gif",
    "Diamond Push-ups — 3×15 | 🎯 Medial tricep head": FP + "2021/02/Close-Grip-Bench-Press-300x300.gif",
  },
  core: {
    "Plank — 3×60s | 🎯 Full core stability": FP + "2025/07/body-saw-plank-300x300.gif",
    "Cable Crunches — 3×15 | 🎯 Upper abs": FP + "2021/02/Kneeling-Cable-Crunch-300x300.gif",
    "Hanging Leg Raise — 3×12 | 🎯 Lower abs": FP + "2021/08/Hanging-Leg-Raises.gif",
    "Russian Twists — 3×20 | 🎯 Obliques": FP + "2021/02/Russian-Twist-300x300.gif",
    "Ab Wheel Rollout — 3×10 | 🎯 Deep core": FP + "2021/06/Ab-Wheel-Rollout-300x300.gif",
    "Side Plank — 3×45s/side | 🎯 Obliques": FP + "2025/03/Side-Plank-Hip-Adduction-Copenhagen-adduction-300x300.gif",
    "Bicycle Crunches — 3×20 | 🎯 Entire core": FP + "2021/02/Bicycle-Crunch-300x300.gif",
    "Decline Sit-up — 3×15 | 🎯 Upper abs": FP + "2021/05/Decline-Sit-up-300x300.gif",
    "Dragon Flag — 3×8 | 🎯 Full core power": FP + "2021/06/Ab-Wheel-Rollout-300x300.gif",
    "Mountain Climbers — 3×30s | 🎯 Core + cardio": FP + "2022/07/Cross-Body-Mountain-Climber-300x300.gif",
  },
  fullbody: {
    "Barbell Deadlift — 3×5 | 🎯 Full posterior chain": FP + "2021/02/Barbell-Deadlift-300x300.gif",
    "Power Clean — 3×5 | 🎯 Explosive full body": FP + "2022/07/Dumbbell-Power-Clean-300x300.gif",
    "Thrusters (DB/Barbell) — 3×10 | 🎯 Legs + shoulders": FP + "2021/05/Kettlebell-Thruster-300x300.gif",
    "Pull-ups — 3×8 | 🎯 Back + biceps": FP + "2025/07/Top-Half-Pull-up-300x300.gif",
    "Burpees — 3×15 | 🎯 Conditioning": FP + "2025/10/Burpee-Long-Jump-300x300.gif",
    "Kettlebell Swing — 4×15 | 🎯 Hips + core": FP + "2021/09/Kettlebell-Swings-300x300.gif",
    "Box Jumps — 3×10 | 🎯 Explosive legs": FP + "2023/02/Box-Jump-to-Pistol-Squat-300x300.gif",
    "Farmer's Carry — 3×30m | 🎯 Grip + core + traps": FP + "2022/02/Farmers-walk_Cardio.gif",
    "Man Maker — 3×8 | 🎯 Total body": FP + "2021/05/Kettlebell-Thruster-300x300.gif",
    "Battle Ropes — 3×30s | 🎯 Conditioning + arms": FP + "2015/07/Battle-Rope-300x300.gif",
  },
};

 Momentum by Samay — Gym Bot v3
// AI receptionist + Employee Attendance Tracker with multi-session daily tracking

const BOT_TOKEN = Deno.env.get("MOMENTUM_GYM_BOT_TOKEN") || "";
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const APP_ID = "69b47b33affe5a86a6ead4b7";
const API_KEY = Deno.env.get("BASE44_API_KEY") || "687edb5facdc47f499f41ba56bbe9842";
const DB_BASE = `https://app.base44.com/api/apps/${APP_ID}/entities`;

const DEBU_PHONE = "+919654008130";

// ── Gym GPS coordinates (Gaur Ganga 2, Sector 4, Vaishali, Ghaziabad) ──
const GYM_LAT = 28.6486;
const GYM_LNG = 77.3418;
const GYM_RADIUS_M = 300; // Allow check-in within 300 metres

// ── Haversine distance (metres) ──
function haversineMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Send location request keyboard ──
function locationKeyboard(action: string) {
  return {
    keyboard: [[{ text: `📍 Share Location for ${action}`, request_location: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}

function removeKeyboard() {
  return { remove_keyboard: true };
}
const SAMAY_PHONE = "+919278982858";

const PLANS = [
  { name: "Monthly", price: 3500, duration: "1 month" },
  { name: "Quarterly", price: 7500, duration: "3 months" },
  { name: "Half Yearly", price: 11000, duration: "6 months" },
  { name: "Yearly", price: 17000, duration: "12 months" },
];

// ── DB helpers ──
async function dbList(entity: string, filter?: Record<string, string>): Promise<any[]> {
  let url = `${DB_BASE}/${entity}`;
  if (filter) url += `?${new URLSearchParams(filter as any)}`;
  const res = await fetch(url, { headers: { "api_key": API_KEY } });
  if (!res.ok) return [];
  const rows = await res.json();
  // Flatten .data into top-level for easy field access
  return rows.map((r: any) => r.data ? { ...r, ...(r.data) } : r);
}
async function dbCreate(entity: string, data: any): Promise<any> {
  const res = await fetch(`${DB_BASE}/${entity}`, {
    method: "POST", headers: { "api_key": API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) { console.error("dbCreate failed:", await res.text()); return null; }
  return await res.json();
}
async function dbUpdate(entity: string, id: string, data: any): Promise<any> {
  const res = await fetch(`${DB_BASE}/${entity}/${id}`, {
    method: "PUT", headers: { "api_key": API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) { console.error("dbUpdate failed:", await res.text()); return null; }
  return await res.json();
}

// ── IST time helpers ──
function nowIST(): { date: string; time: string } {
  const now = new Date();
  const ist = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const date = ist.getFullYear() + "-" +
    String(ist.getMonth() + 1).padStart(2, "0") + "-" +
    String(ist.getDate()).padStart(2, "0");
  const time = String(ist.getHours()).padStart(2, "0") + ":" + String(ist.getMinutes()).padStart(2, "0");
  return { date, time };
}

function timeToMins(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function minsToHMS(mins: number): string {
  if (mins <= 0) return "0h 0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

// ── Employee lookup ──
async function findEmployee(userId: string): Promise<any | null> {
  const all = await dbList("Employee");
  const found = all.find((e: any) => (e.data?.telegram_user_id || e.telegram_user_id) === userId);
  if (!found) return null;
  // Normalize: flatten .data into top-level for easy access
  return { ...found, ...(found.data || {}) };
}

// ── Parse per-class rate ──
function parseEmployeeNotes(notes: string): { payType: string; className: string; rate: number } | null {
  if (!notes || !notes.includes("pay_type:per_class")) return null;
  const parts: Record<string, string> = {};
  notes.split("|").forEach(p => { const [k, v] = p.split(":"); if (k && v) parts[k.trim()] = v.trim(); });
  return { payType: "per_class", className: parts["class"] || "", rate: parseInt(parts["rate"] || "0") };
}

// ── Parse day sessions from notes field ──
// We store all sessions in the notes field as JSON array on a single EmployeeAttendance record per day
// Format: [{ in: "09:00", out: "11:00" }, { in: "12:00", out: null }]
function parseSessions(notes: string): Array<{ in: string; out: string | null; class?: string; rate?: number }> {
  try {
    const parsed = JSON.parse(notes);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
}

// ── Calculate total time inside & outside from sessions ──
function calcTimes(sessions: Array<{ in: string; out: string | null }>, currentTime: string): {
  totalInsideMins: number;
  totalOutsideMins: number;
  timeline: string;
} {
  let totalInsideMins = 0;
  let timeline = "";
  const sorted = [...sessions].sort((a, b) => timeToMins(a.in) - timeToMins(b.in));

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    const outTime = s.out || currentTime;
    const insideMins = timeToMins(outTime) - timeToMins(s.in);
    totalInsideMins += Math.max(0, insideMins);
    timeline += `  🟢 In: ${s.in}`;
    if (s.out) timeline += ` → 🔴 Out: ${s.out} (${minsToHMS(insideMins)})\n`;
    else timeline += ` → 🟡 Still inside\n`;

    // Gap between sessions = outside time
    if (i < sorted.length - 1 && s.out) {
      const nextIn = sorted[i + 1].in;
      const outsideMins = timeToMins(nextIn) - timeToMins(s.out);
      if (outsideMins > 0) timeline += `  ⬜ Out of premises: ${minsToHMS(outsideMins)}\n`;
    }
  }

  // Total outside = total day span minus inside
  const firstIn = sorted.length > 0 ? timeToMins(sorted[0].in) : 0;
  const lastEvent = sorted.length > 0 ? timeToMins(sorted[sorted.length - 1].out || currentTime) : 0;
  const totalSpanMins = lastEvent - firstIn;
  const totalOutsideMins = Math.max(0, totalSpanMins - totalInsideMins);

  return { totalInsideMins, totalOutsideMins, timeline };
}

// ── CHECKIN handler ──
async function handleEmployeeCheckin(chatId: number | string, userId: string, employee: any) {
  const { date, time } = nowIST();
  const allRecords = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const todayRecord = allRecords.find((r: any) => r.date === date);

  if (todayRecord) {
    const sessions = parseSessions(todayRecord.notes || "[]");
    const openSession = sessions.find(s => !s.out);
    if (openSession) {
      await sendMessage(chatId,
        `⚠️ <b>${employee.name}</b>, you're already inside since <b>${openSession.in}</b>.\n\nUse /checkout when you leave.`);
      return;
    }
    // Already has records for today but currently outside — new session
    const empNotes = parseEmployeeNotes(employee.notes || "");
    if (empNotes) {
      await saveSession(userId, { step: "emp_class_select", emp_id: employee.id, emp_name: employee.name, date, time, rate: empNotes.rate, default_class: empNotes.className, record_id: todayRecord.id });
      await sendMessage(chatId, `👋 <b>${employee.name}</b>, welcome back!\n\nWhich class are you taking?`,
        inlineKeyboard([
          [{ text: `🎵 ${empNotes.className} (₹${empNotes.rate})`, data: `emp_class_${empNotes.className}` }],
          [{ text: "📝 Different class", data: "emp_class_other" }],
        ]));
    } else {
      sessions.push({ in: time, out: null });
      await dbUpdate("EmployeeAttendance", todayRecord.id, {
        check_in_time: sessions[0].in,
        notes: JSON.stringify(sessions),
        status: "present",
      });
      await sendMessage(chatId,
        `✅ <b>Welcome back, ${employee.name}!</b>\n\n📅 ${date} | ⏰ Re-entered: <b>${time}</b>\n\nThis is session #${sessions.length} today. Use /checkout when you leave again.\n\nType /mytoday to see your full day summary.`);
    }
    return;
  }

  // First check-in of the day
  const empNotes = parseEmployeeNotes(employee.notes || "");
  if (empNotes) {
    await saveSession(userId, { step: "emp_class_select", emp_id: employee.id, emp_name: employee.name, date, time, rate: empNotes.rate, default_class: empNotes.className, record_id: null });
    await sendMessage(chatId, `👋 <b>${employee.name}</b>!\n\nWhich class are you taking today?`,
      inlineKeyboard([
        [{ text: `🎵 ${empNotes.className} (₹${empNotes.rate})`, data: `emp_class_${empNotes.className}` }],
        [{ text: "📝 Different class today", data: "emp_class_other" }],
      ]));
  } else {
    const sessions = [{ in: time, out: null }];
    await dbCreate("EmployeeAttendance", {
      employee_name: employee.name,
      employee_id: employee.id,
      telegram_user_id: userId,
      telegram_username: employee.telegram_username || "",
      date,
      check_in_time: time,
      status: "present",
      notes: JSON.stringify(sessions),
    });
    await sendMessage(chatId,
      `✅ <b>Check-in recorded!</b>\n\n👤 <b>${employee.name}</b>\n📅 Date: ${date}\n⏰ Check-in: <b>${time}</b>\n\nUse /checkout when you leave. If you step out and come back, just /checkin again!`);
  }
}

// ── CHECKOUT handler ──
async function handleEmployeeCheckout(chatId: number | string, userId: string, employee: any) {
  const { date, time } = nowIST();
  const allRecords = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const todayRecord = allRecords.find((r: any) => r.date === date);

  if (!todayRecord) {
    await sendMessage(chatId, `⚠️ <b>${employee.name}</b>, no check-in found for today.\n\nUse /checkin first.`);
    return;
  }

  const sessions = parseSessions(todayRecord.notes || "[]");
  const openIdx = sessions.findIndex(s => !s.out);

  if (openIdx === -1) {
    await sendMessage(chatId, `⚠️ You're already checked out.\n\nUse /checkin if you come back.\nUse /mytoday to see today's summary.`);
    return;
  }

  sessions[openIdx].out = time;
  const sessionMins = timeToMins(time) - timeToMins(sessions[openIdx].in);

  // Calculate totals
  const { totalInsideMins, totalOutsideMins } = calcTimes(sessions, time);

  await dbUpdate("EmployeeAttendance", todayRecord.id, {
    check_out_time: time,
    working_hours: minsToHMS(totalInsideMins),
    notes: JSON.stringify(sessions),
    status: "present",
  });

  let msg = `🔴 <b>Checked out!</b>\n\n`;
  msg += `👤 <b>${employee.name}</b> | 📅 ${date}\n`;
  msg += `⏰ This session: ${sessions[openIdx].in} → <b>${time}</b> (${minsToHMS(sessionMins)})\n\n`;
  msg += `📊 <b>Today so far:</b>\n`;
  msg += `🟢 Total inside gym: <b>${minsToHMS(totalInsideMins)}</b>\n`;
  if (totalOutsideMins > 0) msg += `⬜ Total outside: <b>${minsToHMS(totalOutsideMins)}</b>\n`;
  msg += `\nIf you're coming back, just /checkin again. 💪`;

  await sendMessage(chatId, msg);
}

// ── MYTODAY handler ──
async function handleMyToday(chatId: number | string, userId: string, employee: any) {
  const { date, time } = nowIST();
  const allRecords = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const todayRecord = allRecords.find((r: any) => r.date === date);

  if (!todayRecord) {
    await sendMessage(chatId, `📋 <b>${employee.name}</b> — No attendance recorded today yet.\n\nUse /checkin to start.`);
    return;
  }

  const sessions = parseSessions(todayRecord.notes || "[]");
  if (sessions.length === 0) {
    await sendMessage(chatId, `📋 No sessions found for today.`);
    return;
  }

  const { totalInsideMins, totalOutsideMins, timeline } = calcTimes(sessions, time);
  const isInsideNow = sessions.some(s => !s.out);

  let msg = `📊 <b>${employee.name} — Today (${date})</b>\n\n`;
  msg += `<b>Timeline:</b>\n${timeline}\n`;
  msg += `━━━━━━━━━━━━━━\n`;
  msg += `🟢 <b>Total inside gym: ${minsToHMS(totalInsideMins)}</b>\n`;
  if (totalOutsideMins > 0) msg += `⬜ <b>Total outside: ${minsToHMS(totalOutsideMins)}</b>\n`;
  msg += `\n📍 Status: ${isInsideNow ? "🟢 Currently inside" : "🔴 Currently outside"}`;

  await sendMessage(chatId, msg);
}

// ── MYSTATS monthly handler ──
async function handleMyStats(chatId: number | string, userId: string, employee: any) {
  const { date } = nowIST();
  const month = date.slice(0, 7);
  const allAtt = await dbList("EmployeeAttendance", { employee_id: employee.id });
  const monthAtt = allAtt.filter((r: any) => r.date?.startsWith(month));
  const empNotes = parseEmployeeNotes(employee.notes || "");

  let totalMonthMins = 0;
  monthAtt.forEach((r: any) => {
    const sessions = parseSessions(r.notes || "[]");
    sessions.forEach(s => {
      if (s.in && s.out) totalMonthMins += Math.max(0, timeToMins(s.out) - timeToMins(s.in));
    });
  });

  let msg = `📊 <b>${employee.name} — ${month}</b>\n\n`;
  msg += `📅 Days attended: <b>${monthAtt.length}</b>\n`;
  msg += `⏱️ Total hours in gym: <b>${minsToHMS(totalMonthMins)}</b>\n`;

  if (empNotes) {
    const totalPay = monthAtt.length * empNotes.rate;
    msg += `💰 Estimated pay: <b>₹${totalPay.toLocaleString("en-IN")}</b> (${monthAtt.length} classes × ₹${empNotes.rate})\n`;
  }

  msg += `\n<b>Last 7 days:</b>\n`;
  monthAtt.slice(-7).forEach((r: any) => {
    const sessions = parseSessions(r.notes || "[]");
    let dayMins = 0;
    sessions.forEach(s => { if (s.in && s.out) dayMins += timeToMins(s.out) - timeToMins(s.in); });
    msg += `• ${r.date}: ${minsToHMS(dayMins)} (${sessions.length} session${sessions.length !== 1 ? "s" : ""})\n`;
  });

  await sendMessage(chatId, msg);
}

// ── Session helpers ──
async function getSession(userId: string): Promise<any> {
  const rows = await dbList("GymLead", { telegram_user_id: `SESSION_${userId}` });
  const active = rows.find((r: any) => r.status === "session");
  if (active) { try { return { _id: active.id, ...JSON.parse(active.notes || "{}") }; } catch { return null; } }
  return null;
}
async function saveSession(userId: string, data: any): Promise<void> {
  const rows = await dbList("GymLead", { telegram_user_id: `SESSION_${userId}` });
  const active = rows.find((r: any) => r.status === "session");
  if (active) {
    await dbUpdate("GymLead", active.id, { notes: JSON.stringify(data) });
  } else {
    await dbCreate("GymLead", {
      telegram_user_id: `SESSION_${userId}`, status: "session",
      name: "session", notes: JSON.stringify(data), chat_id: userId,
    });
  }
}
async function clearSession(userId: string): Promise<void> {
  const rows = await dbList("GymLead", { telegram_user_id: `SESSION_${userId}` });
  for (const r of rows.filter((r: any) => r.status === "session")) {
    await dbUpdate("GymLead", r.id, { notes: "{}", status: "session_cleared" });
  }
}

// ── Save lead ──
async function saveLead(data: {
  userId: string, username: string, name: string, phone?: string,
  query: string, stage: string, tags: string, nextAction: string, chatId: string, notes?: string
}) {
  const existing = await dbList("GymLead", { telegram_user_id: data.userId });
  const active = existing.find((r: any) => r.status !== "session" && r.status !== "session_cleared");
  if (active) {
    await dbUpdate("GymLead", active.id, {
      pipeline_stage: data.stage, tags: data.tags,
      next_action: data.nextAction, query: data.query,
      ...(data.phone && { phone: data.phone }),
      ...(data.name && data.name !== "Unknown" && { name: data.name }),
      ...(data.notes && { notes: data.notes }),
    });
  } else {
    await dbCreate("GymLead", {
      telegram_user_id: data.userId, telegram_username: data.username,
      name: data.name, phone: data.phone || "", query: data.query,
      pipeline_stage: data.stage, tags: data.tags,
      next_action: data.nextAction, chat_id: data.chatId,
      notes: data.notes || "", status: "active",
    });
  }
}

// ── Telegram helpers ──
async function sendMessage(chatId: number | string, text: string, keyboard?: any, replyTo?: number) {
  const body: any = { chat_id: chatId, text, parse_mode: "HTML" };
  if (keyboard) body.reply_markup = keyboard;
  if (replyTo) body.reply_to_message_id = replyTo;
  await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
async function sendTyping(chatId: number | string) {
  await fetch(`${TELEGRAM_API}/sendChatAction`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  });
}
async function sendPhoto(chatId: number | string, photoUrl: string, caption: string, keyboard?: object) {
  const body: Record<string, unknown> = { chat_id: chatId, photo: photoUrl, caption, parse_mode: "HTML" };
  if (keyboard) body.reply_markup = keyboard;
  await fetch(`${TELEGRAM_API}/sendPhoto`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
function inlineKeyboard(buttons: { text: string; data: string }[][]) {
  return { inline_keyboard: buttons.map(row => row.map(btn => ({ text: btn.text, callback_data: btn.data }))) };
}

// ── Exercise Database ──
// ── Exercise Database (musclewiki.com anatomy GIFs) ──
const MW = "https://musclewiki.com/img/exercises/";

interface Exercise {
  name: string;
  sets: string;
  reps: string;
  tip: string;
  gif: string;
}

const EXERCISE_DB: Record<string, Exercise[]> = {
  chest: [
    { name: "Barbell Bench Press", sets: "4 sets", reps: "8 reps", tip: "Keep shoulder blades retracted. Drive feet into floor. Control the descent.", gif: MW + "chest/barbell-bench-press.gif" },
    { name: "Incline Dumbbell Press", sets: "3 sets", reps: "10 reps", tip: "Set bench to 30-45°. Feel the upper chest stretch at the bottom.", gif: MW + "chest/incline-dumbbell-press.gif" },
    { name: "Cable Crossover", sets: "3 sets", reps: "12 reps", tip: "Slight forward lean. Squeeze hard at the crossing point.", gif: MW + "chest/cable-crossover.gif" },
    { name: "Dumbbell Fly", sets: "3 sets", reps: "12 reps", tip: "Slight bend in elbows. Lead with elbows, not hands. Feel the stretch.", gif: MW + "chest/dumbbell-fly.gif" },
    { name: "Pec Deck Fly", sets: "3 sets", reps: "15 reps", tip: "Full range. Pause and squeeze at peak contraction for 1 second.", gif: MW + "chest/pec-deck-fly.gif" },
    { name: "Push-Up", sets: "4 sets", reps: "20 reps", tip: "Wide grip targets chest more. Keep core tight. Full range every rep.", gif: MW + "chest/push-up.gif" },
    { name: "Incline Barbell Press", sets: "4 sets", reps: "8 reps", tip: "Grip slightly wider than shoulder width. Touch upper chest at bottom.", gif: MW + "chest/incline-barbell-bench-press.gif" },
    { name: "Chest Dips", sets: "3 sets", reps: "10 reps", tip: "Lean forward to hit chest more. Go until shoulders feel stretched.", gif: MW + "chest/dips.gif" },
    { name: "Decline Barbell Press", sets: "4 sets", reps: "8 reps", tip: "Set bench to -15°. Use a spotter — harder to re-rack at decline.", gif: MW + "chest/decline-barbell-bench-press.gif" },
  ],
  back: [
    { name: "Deadlift", sets: "4 sets", reps: "5 reps", tip: "Bar over mid-foot. Chest up, hips hinge back. Drive through heels.", gif: MW + "back/deadlift.gif" },
    { name: "Pull-Up", sets: "4 sets", reps: "8 reps", tip: "Full dead hang at bottom. Drive elbows to hips, not just chin over bar.", gif: MW + "back/pull-up.gif" },
    { name: "Barbell Row", sets: "4 sets", reps: "8 reps", tip: "Hinge 45° at hips. Pull bar to belly button. Squeeze shoulder blades.", gif: MW + "back/barbell-row.gif" },
    { name: "Lat Pulldown", sets: "3 sets", reps: "12 reps", tip: "Slight lean back. Pull elbows down to ribs. Don't swing or jerk.", gif: MW + "back/lat-pulldown.gif" },
    { name: "Seated Cable Row", sets: "3 sets", reps: "12 reps", tip: "Keep chest up. Pull to belly button. Hold squeeze 1 second at end.", gif: MW + "back/seated-cable-row.gif" },
    { name: "T-Bar Row", sets: "3 sets", reps: "10 reps", tip: "Use close V-grip. Lead with elbows. Chest against pad for stability.", gif: MW + "back/t-bar-row.gif" },
    { name: "Face Pull", sets: "3 sets", reps: "15 reps", tip: "Pull to face level. Externally rotate — think 'double bicep' at the end.", gif: MW + "back/face-pull.gif" },
    { name: "Hyperextension", sets: "3 sets", reps: "15 reps", tip: "Don't hyperextend at top. Squeeze glutes at peak. Controlled descent.", gif: MW + "back/hyperextension.gif" },
  ],
  legs: [
    { name: "Barbell Squat", sets: "4 sets", reps: "8 reps", tip: "Squat to parallel or below. Keep chest tall. Knees track over toes.", gif: MW + "legs/barbell-squat.gif" },
    { name: "Romanian Deadlift", sets: "3 sets", reps: "10 reps", tip: "Push hips back, not down. Feel hamstring stretch. Keep bar close.", gif: MW + "legs/romanian-deadlift.gif" },
    { name: "Leg Press", sets: "4 sets", reps: "12 reps", tip: "Don't lock knees at top. Feet shoulder-width. Control the negative.", gif: MW + "legs/leg-press.gif" },
    { name: "Leg Curl", sets: "3 sets", reps: "12 reps", tip: "Full extension to full curl. Pause at peak. No swinging hips.", gif: MW + "legs/lying-leg-curl.gif" },
    { name: "Leg Extension", sets: "3 sets", reps: "15 reps", tip: "Squeeze hard at top for 1 second. Slow eccentric (3 seconds down).", gif: MW + "legs/leg-extension.gif" },
    { name: "Walking Lunge", sets: "3 sets", reps: "12 reps/leg", tip: "Long stride = more glute. Short stride = more quad. Chest up.", gif: MW + "legs/lunge.gif" },
    { name: "Calf Raise", sets: "4 sets", reps: "20 reps", tip: "Full stretch at bottom, full rise at top. Slow & controlled. No bouncing.", gif: MW + "legs/calf-raise.gif" },
    { name: "Goblet Squat", sets: "3 sets", reps: "15 reps", tip: "Hold dumbbell at chest. Great for depth — use as warmup too.", gif: MW + "legs/goblet-squat.gif" },
  ],
  shoulders: [
    { name: "Overhead Press", sets: "4 sets", reps: "8 reps", tip: "Press bar in a slight arc. Full lockout at top. Core tight throughout.", gif: MW + "shoulders/barbell-overhead-press.gif" },
    { name: "Dumbbell Lateral Raise", sets: "4 sets", reps: "15 reps", tip: "Slight forward tilt of dumbbells. Lead with elbows, not hands. Go slow!", gif: MW + "shoulders/dumbbell-lateral-raise.gif" },
    { name: "Arnold Press", sets: "3 sets", reps: "10 reps", tip: "Start palms facing you, rotate as you press. Full rotation = full delt.", gif: MW + "shoulders/arnold-press.gif" },
    { name: "Rear Delt Fly", sets: "3 sets", reps: "15 reps", tip: "Hinge forward 45°. Lead with elbows. No momentum — pure contraction.", gif: MW + "shoulders/rear-delt-fly.gif" },
    { name: "Front Raise", sets: "3 sets", reps: "12 reps", tip: "Raise to shoulder height only. Alternate arms or both. Go light.", gif: MW + "shoulders/front-raise.gif" },
    { name: "Barbell Shrug", sets: "3 sets", reps: "15 reps", tip: "Straight up — don't roll shoulders. Hold peak 1 second. Use straps.", gif: MW + "shoulders/shrug.gif" },
    { name: "Upright Row", sets: "3 sets", reps: "12 reps", tip: "Close grip = more traps. Wide grip = more delts. Pull to chin level.", gif: MW + "shoulders/upright-row.gif" },
  ],
  arms: [
    { name: "Barbell Curl", sets: "4 sets", reps: "10 reps", tip: "No swinging. Full extension at bottom. Squeeze hard at the top.", gif: MW + "arms/barbell-curl.gif" },
    { name: "Skull Crusher", sets: "4 sets", reps: "10 reps", tip: "Lower bar to forehead. Keep elbows fixed. Full extension at top.", gif: MW + "arms/skull-crusher.gif" },
    { name: "Hammer Curl", sets: "3 sets", reps: "12 reps", tip: "Neutral grip throughout. Don't rotate wrist. Targets brachialis thickness.", gif: MW + "arms/hammer-curl.gif" },
    { name: "Close Grip Bench Press", sets: "3 sets", reps: "10 reps", tip: "Grip shoulder-width. Keep elbows tucked in. Full range of motion.", gif: MW + "arms/close-grip-bench-press.gif" },
    { name: "Preacher Curl", sets: "3 sets", reps: "12 reps", tip: "Full stretch at bottom. Don't bounce — control the negative.", gif: MW + "arms/preacher-curl.gif" },
    { name: "Tricep Pushdown", sets: "3 sets", reps: "15 reps", tip: "Elbows pinned to sides. Full extension. Squeeze triceps hard at bottom.", gif: MW + "arms/tricep-pushdown.gif" },
    { name: "Incline Dumbbell Curl", sets: "3 sets", reps: "12 reps", tip: "Arms hang behind body = best long head stretch. Go light, feel it.", gif: MW + "arms/incline-dumbbell-curl.gif" },
    { name: "Overhead Tricep Extension", sets: "3 sets", reps: "12 reps", tip: "Keep elbows pointed up. Full stretch at bottom. Excellent for size.", gif: MW + "arms/overhead-tricep-extension.gif" },
    { name: "Concentration Curl", sets: "3 sets", reps: "12 reps/arm", tip: "Elbow against inner thigh. Supinate (twist) at top for max peak.", gif: MW + "arms/concentration-curl.gif" },
  ],
  core: [
    { name: "Plank", sets: "3 sets", reps: "60 sec", tip: "Squeeze glutes, abs, quads all at once. Don't let hips sag or rise.", gif: MW + "core/plank.gif" },
    { name: "Cable Crunch", sets: "3 sets", reps: "15 reps", tip: "Crunch with your abs, not hip flexors. Pull elbows to knees.", gif: MW + "core/cable-crunch.gif" },
    { name: "Hanging Leg Raise", sets: "3 sets", reps: "12 reps", tip: "Control the swing. Raise legs to 90° or higher. Slow descent.", gif: MW + "core/hanging-leg-raise.gif" },
    { name: "Russian Twist", sets: "3 sets", reps: "20 reps", tip: "Lift feet off ground for harder version. Rotate shoulder to shoulder.", gif: MW + "core/russian-twist.gif" },
    { name: "Ab Wheel Rollout", sets: "3 sets", reps: "10 reps", tip: "Don't let lower back arch. Go only as far as you can control.", gif: MW + "core/ab-wheel-rollout.gif" },
    { name: "Bicycle Crunch", sets: "3 sets", reps: "20 reps", tip: "Slow and controlled. Elbow to opposite knee. Don't pull neck.", gif: MW + "core/bicycle-crunch.gif" },
    { name: "Sit-Up", sets: "3 sets", reps: "20 reps", tip: "Cross arms on chest. Full range. Slow eccentric on the way down.", gif: MW + "core/sit-up.gif" },
    { name: "Mountain Climber", sets: "3 sets", reps: "30 sec", tip: "Keep hips level. Fast pace for cardio, slow pace for core control.", gif: MW + "core/mountain-climber.gif" },
  ],
  fullbody: [
    { name: "Deadlift", sets: "3 sets", reps: "5 reps", tip: "King of all exercises. Bar over mid-foot. Brace hard. Drive through floor.", gif: MW + "fullbody/deadlift.gif" },
    { name: "Power Clean", sets: "3 sets", reps: "5 reps", tip: "Explosive hip extension. Catch bar on front delts. Fast elbows.", gif: MW + "fullbody/power-clean.gif" },
    { name: "Burpee", sets: "3 sets", reps: "15 reps", tip: "Jump feet back, chest to floor, explode up. Keep pace controlled.", gif: MW + "fullbody/burpee.gif" },
    { name: "Kettlebell Swing", sets: "4 sets", reps: "15 reps", tip: "Hip hinge drive — not a squat. Snap hips forward explosively.", gif: MW + "fullbody/kettlebell-swing.gif" },
    { name: "Box Jump", sets: "3 sets", reps: "10 reps", tip: "Land softly with bent knees. Step down — don't jump down each time.", gif: MW + "fullbody/box-jump.gif" },
    { name: "Farmer's Walk", sets: "3 sets", reps: "30 meters", tip: "Chest tall, shoulders back. Don't lean to one side. Controlled steps.", gif: MW + "fullbody/farmers-walk.gif" },
    { name: "Jump Rope", sets: "5 rounds", reps: "1 min each", tip: "Stay on balls of feet. Small jumps, fast wrists. Excellent cardio and coordination builder.", gif: MW + "fullbody/jump-rope.gif" },
    { name: "Thruster", sets: "3 sets", reps: "10 reps", tip: "Front squat into overhead press in one fluid motion. Stay tight.", gif: MW + "fullbody/thruster.gif" },
  ],
};

function pickExercises(muscle: string, prev: string[], count = 5): Exercise[] {
  const pool = EXERCISE_DB[muscle] || [];
  if (pool.length === 0) return [];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  if (!prev || prev.length === 0) return shuffled.slice(0, count);
  const keep = pool.filter(e => prev.includes(e.name)).slice(0, 3);
  const fresh = shuffled.filter(e => !keep.find(k => k.name === e.name)).slice(0, count - keep.length);
  return [...keep, ...fresh].sort(() => Math.random() - 0.5);
}

async function sendWorkoutMenu(chatId: any, replyTo?: number) {
  await sendMessage(chatId,
    `💪 <b>Workout Suggestion</b>

Which muscle group are you training today?`,
    inlineKeyboard([
      [{ text: "💪 Chest", data: "ex_chest" }, { text: "🏋️ Back", data: "ex_back" }],
      [{ text: "🦵 Legs", data: "ex_legs" }, { text: "🔝 Shoulders", data: "ex_shoulders" }],
      [{ text: "💪 Arms", data: "ex_arms" }, { text: "🎯 Core", data: "ex_core" }],
      [{ text: "⚡ Full Body", data: "ex_fullbody" }, { text: "🏠 Main Menu", data: "menu_home" }],
    ]), replyTo);
}

const MUSCLE_DISPLAY: Record<string, { name: string; emoji: string }> = {
  chest: { name: "Chest", emoji: "💪" },
  back: { name: "Back", emoji: "🏋️" },
  legs: { name: "Legs", emoji: "🦵" },
  shoulders: { name: "Shoulders", emoji: "🔝" },
  arms: { name: "Arms", emoji: "💪" },
  core: { name: "Core", emoji: "🎯" },
  fullbody: { name: "Full Body", emoji: "⚡" },
};

async function sendExercises(chatId: any, userId: string, muscle: string) {
  const { name, emoji } = MUSCLE_DISPLAY[muscle] || { name: muscle, emoji: "💪" };

  // Fetch from DB
  let dbRecords: any[] = [];
  try {
    const res = await base44.entities.ExerciseGif.filter({ muscle_group: muscle });
    dbRecords = (res || []).filter((r: any) => r.gif_url && r.gif_url.length > 0);
  } catch(e) {}

  // Fallback to hardcoded if DB empty
  let picked: any[] = [];
  if (dbRecords.length > 0) {
    const session = await getSession(userId);
    const key = `ex_${muscle}`;
    const prevNames: string[] = session?.[key] || [];
    const shuffled = [...dbRecords].sort(() => Math.random() - 0.5);
    const keep = dbRecords.filter((e: any) => prevNames.includes(e.exercise_name)).slice(0, 3);
    const fresh = shuffled.filter((e: any) => !keep.find((k: any) => k.exercise_name === e.exercise_name)).slice(0, 5 - keep.length);
    picked = [...keep, ...fresh].sort(() => Math.random() - 0.5).slice(0, 5);
    await saveSession(userId, { ...(session || {}), [key]: picked.map((e: any) => e.exercise_name) });
  } else {
    // Fallback to old hardcoded DB
    const session = await getSession(userId);
    const key = `ex_${muscle}`;
    const prevNames: string[] = session?.[key] || [];
    const fallback = pickExercises(muscle, prevNames);
    await saveSession(userId, { ...(session || {}), [key]: fallback.map(e => e.name) });
    picked = fallback.map(e => ({ exercise_name: e.name, gif_url: e.gif, description: e.tip, _sets: e.sets, _reps: e.reps }));
  }

  if (picked.length === 0) {
    await sendMessage(chatId, `😅 No exercises found for <b>${name}</b> yet. Check back soon!`,
      inlineKeyboard([[{ text: "◀️ Back", data: "ex_menu" }, { text: "🏠 Main Menu", data: "menu_home" }]]));
    return;
  }

  await sendMessage(chatId, `${emoji} <b>${name} Workout</b>\n\nHere are your ${picked.length} exercises 👇`);

  for (let i = 0; i < picked.length; i++) {
    const ex = picked[i];
    const exName = ex.exercise_name || ex.name;
    const gifUrl = ex.gif_url || ex.gif;
    const tip = ex.description || ex.tip || "";
    const sets = ex._sets || exName.match(/\d+×\d+/)?.[0] || "";
    const caption = `${emoji} <b>${exName}</b>\n\n${sets ? `📊 ${sets}\n\n` : ""}💡 ${tip}`;
    const ok = await sendAnimation(chatId, gifUrl, caption);
    if (!ok) await sendMessage(chatId, `<b>${i + 1}. ${exName}</b>${sets ? " — " + sets : ""}`);
    await new Promise(r => setTimeout(r, 400));
  }

  await sendMessage(chatId,
    `🔥 <b>Warm up 5 mins before starting!</b>\n💧 Stay hydrated. Rest 60–90s between sets.`,
    inlineKeyboard([
      [{ text: `🔄 Different ${name} Exercises`, data: `ex_${muscle}` }, { text: "◀️ Back to Muscles", data: "ex_menu" }],
      [{ text: "💪 Chest", data: "ex_chest" }, { text: "🏋️ Back", data: "ex_back" }],
      [{ text: "🦵 Legs", data: "ex_legs" }, { text: "⚡ Full Body", data: "ex_fullbody" }],
      [{ text: "🏠 Main Menu", data: "menu_home" }],
    ]));
}

// ── Member flows ──
async function sendWelcome(chatId: number | string, firstName: string, replyTo?: number, isEmployee = false) {
  const memberButtons = [
    [{ text: "💳 Join Now", data: "menu_plans" }, { text: "🆓 Book Free Trial", data: "menu_trial" }],
    [{ text: "💪 Workout", data: "ex_menu" }, { text: "🔄 Renew Membership", data: "menu_renew" }],
    [{ text: "⏰ Timings & Location", data: "menu_timings" }, { text: "🏃 Classes & Trainers", data: "menu_classes" }],
    [{ text: "🚶 I'm a Visitor / Enquiry", data: "menu_visitor" }, { text: "📞 Talk to Manager", data: "menu_escalate" }],
  ];
  const employeeButtons = [
    [{ text: "✅ Check In", data: "emp_checkin" }, { text: "🔴 Check Out", data: "emp_checkout" }],
    [{ text: "📊 My Today", data: "emp_mytoday" }, { text: "📈 My Stats", data: "emp_mystats" }],
    [{ text: "💪 Workout", data: "ex_menu" }, { text: "🏃 Join / Plans", data: "menu_plans" }],
    [{ text: "⏰ Timings", data: "menu_timings" }, { text: "🏠 Member Menu", data: "menu_member" }],
  ];
  const greeting = isEmployee
    ? `👋 <b>Hey ${firstName}!</b> Welcome to Momentum 💪\n\nYour staff panel:`
    : `💪 <b>Hello ${firstName}! Welcome to Momentum by Samay</b> 🏋️\n\nYour virtual fitness assistant is here. How can I help you today?`;
  await sendMessage(chatId, greeting, inlineKeyboard(isEmployee ? employeeButtons : memberButtons), replyTo);
}
async function sendPlans(chatId: number | string, replyTo?: number) {
  let msg = `💳 <b>Momentum by Samay — Membership Plans</b>\n\n`;
  msg += `📅 <b>Monthly</b> — ₹3,500 <i>(1 month)</i>\n`;
  msg += `📆 <b>Quarterly</b> — ₹7,500 <i>(3 months)</i>\n`;
  msg += `🗓️ <b>Half Yearly</b> — ₹11,000 <i>(6 months)</i>\n`;
  msg += `📋 <b>Yearly</b> — ₹17,000 <i>(12 months)</i>\n`;
  msg += `\n✅ No joining fee | All equipment included\n💊 Diet consultation available as add-on\n\n<b>Select a plan to proceed with payment:</b>`;
  await sendMessage(chatId, msg,
    inlineKeyboard([
      [{ text: "📅 Monthly ₹3,500", data: "pay_monthly" }, { text: "📆 Quarterly ₹7,500", data: "pay_quarterly" }],
      [{ text: "🗓️ Half Yearly ₹11,000", data: "pay_halfyearly" }, { text: "📋 Yearly ₹17,000", data: "pay_yearly" }],
      [{ text: "🆓 Book Free Trial", data: "menu_trial" }, { text: "📞 Talk to Us", data: "menu_escalate" }],
      [{ text: "🏠 Main Menu", data: "menu_home" }],
    ]), replyTo);
}
async function sendTimings(chatId: number | string, replyTo?: number) {
  await sendMessage(chatId,
    `⏰ <b>Momentum by Samay — Timings</b>\n\n🗓️ <b>Monday – Saturday:</b> 5:00 AM – 10:00 PM\n🗓️ <b>Sunday:</b> 2:00 PM – 9:00 PM\n\n📍 <b>Location:</b> Vaishali, Ghaziabad\n\n🗺️ <a href="https://maps.google.com/?q=Momentum+by+Samay+Vaishali+Ghaziabad">View on Google Maps</a>`,
    inlineKeyboard([[{ text: "🆓 Book Free Trial", data: "menu_trial" }, { text: "🏠 Main Menu", data: "menu_home" }]]), replyTo);
}
async function sendClasses(chatId: number | string, replyTo?: number) {
  await sendMessage(chatId,
    `🏃 <b>Classes & Training at Momentum</b>\n\n🎵 <b>Zumba</b> — Fun cardio dance sessions\n⚡ <b>HIIT</b> — High intensity interval training\n🏋️ <b>Strength Training</b> — With expert trainers\n🧘 <b>Flexibility & Core</b> — Stretching & stability\n\n💊 <b>Personal Training + Diet Package</b> also available!`,
    inlineKeyboard([
      [{ text: "💪 Get Personal Training", data: "menu_upsell" }, { text: "📞 Ask About Schedule", data: "menu_escalate" }],
      [{ text: "🏠 Main Menu", data: "menu_home" }],
    ]), replyTo);
}
async function sendPayment(chatId: number | string, plan: string, replyTo?: number) {
  // Normalize: "halfyearly" → "half yearly", etc.
  const normalizedPlan = plan.replace("halfyearly", "half yearly").replace("_", " ");
  const p = PLANS.find(x => x.name.toLowerCase() === normalizedPlan.toLowerCase()) || PLANS[0];
  const QR_URL = "https://base44.app/api/apps/69b47b33affe5a86a6ead4b7/files/mp/public/69b47b33affe5a86a6ead4b7/a3eb567f2_file_146.jpg";
  const caption = `💰 <b>Payment — ${p.name} Plan</b>\n\n` +
    `Amount: <b>₹${p.price.toLocaleString("en-IN")}</b>\n` +
    `Duration: <b>${p.duration}</b>\n\n` +
    `📱 <b>Scan QR above</b> to pay via GPay, PhonePe, Paytm or any UPI app\n\n` +
    `✅ After payment, tap the button below to share your screenshot.\n` +
    `We'll activate your membership within <b>1 hour</b>! 💪`;
  await sendPhoto(chatId, QR_URL, caption,
    inlineKeyboard([
      [{ text: "✅ I've Paid — Share Screenshot", data: "paid_confirm" }],
      [{ text: "💳 See All Plans", data: "menu_plans" }, { text: "🏠 Main Menu", data: "menu_home" }],
    ]));
}

// ── Main handler ──
Deno.serve(async (req) => {
  let body: any;
  try { body = await req.json(); } catch { return new Response("Bad Request", { status: 400 }); }

  // ── Callback queries ──
  if (body?.callback_query) {
    const cb = body.callback_query;
    const chatId = cb.message.chat.id;
    const userId = cb.from.id.toString();
    const username = cb.from.username || "";
    const firstName = cb.from.first_name || "there";
    const data = cb.data;
    const replyTo = cb.message.message_id;

    await fetch(`${TELEGRAM_API}/answerCallbackQuery`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: cb.id }),
    });

    // ── Employee class selection ──
    if (data.startsWith("emp_class_")) {
      const session = await getSession(userId);
      if (session?.step === "emp_class_select") {
        if (data === "emp_class_other") {
          await saveSession(userId, { ...session, step: "emp_class_manual" });
          await sendMessage(chatId, `📝 Which class are you taking? (type the name)`);
          return new Response("OK");
        }
        const className = data.replace("emp_class_", "");
        await logEmployeeCheckinWithClass(chatId, userId, session, className);
        return new Response("OK");
      }
    }

    if (data === "emp_checkin") { const emp = await findEmployee(userId); if (emp) { await handleEmployeeCheckin(chatId, userId, emp); } else { await sendMessage(chatId, "⚠️ Not registered as employee."); } return new Response("OK"); }
    if (data === "emp_checkout") { const emp = await findEmployee(userId); if (emp) { await handleEmployeeCheckout(chatId, userId, emp); } else { await sendMessage(chatId, "⚠️ Not registered as employee."); } return new Response("OK"); }
    if (data === "emp_mytoday") { const emp = await findEmployee(userId); if (emp) { await handleMyToday(chatId, userId, emp); } return new Response("OK"); }
    if (data === "emp_mystats") { const emp = await findEmployee(userId); if (emp) { await handleMyStats(chatId, userId, emp); } return new Response("OK"); }
    if (data === "ex_menu") { await sendWorkoutMenu(chatId, replyTo); return new Response("OK"); }
    if (data.startsWith("ex_") && data !== "ex_menu") {
      const muscle = data.replace("ex_", "");
      await sendExercises(chatId, userId, muscle);
      return new Response("OK");
    }
    if (data === "menu_home" || data === "menu_member") {
      const emp = await findEmployee(userId);
      await sendWelcome(chatId, firstName, replyTo, !!emp);
      return new Response("OK");
    }
    if (data === "menu_plans") {
      await saveLead({ userId, username, name: firstName, query: "Membership enquiry", stage: "New Enquiry", tags: "Membership Enquiry", nextAction: "Follow up", chatId: String(chatId) });
      await sendPlans(chatId, replyTo); return new Response("OK");
    }
    if (data === "menu_timings") { await sendTimings(chatId, replyTo); return new Response("OK"); }
    if (data === "menu_classes") { await sendClasses(chatId, replyTo); return new Response("OK"); }
    if (data === "menu_trial") {
      await clearSession(userId);
      await saveSession(userId, { step: "trial_name" });
      await saveLead({ userId, username, name: firstName, query: "Free trial", stage: "Trial Booked", tags: "Trial Booked", nextAction: "Collect details", chatId: String(chatId) });
      await sendMessage(chatId, `🆓 <b>Book Your Free Trial!</b>\n\nWhat's your <b>full name</b>?`, undefined, replyTo);
      return new Response("OK");
    }
    if (data === "menu_renew") {
      await clearSession(userId);
      await saveSession(userId, { step: "renew_phone" });
      await sendMessage(chatId, `🔄 <b>Membership Renewal</b>\n\nShare your <b>registered phone number</b>:`, undefined, replyTo);
      return new Response("OK");
    }
    if (data === "menu_upsell") {
      await saveLead({ userId, username, name: firstName, query: "Personal training interest", stage: "Upsell", tags: "Upsell", nextAction: "Team to call", chatId: String(chatId) });
      await sendMessage(chatId, `💊 <b>Personal Training + Diet Package</b>\n\nOur team will call you with details!\n\n📞 <b>${DEBU_PHONE}</b>`,
        inlineKeyboard([[{ text: "🏠 Main Menu", data: "menu_home" }]]), replyTo);
      return new Response("OK");
    }
    if (data === "menu_escalate") {
      await saveLead({ userId, username, name: firstName, query: "Support", stage: "Support Escalation", tags: "Support Escalation", nextAction: "Callback", chatId: String(chatId) });
      await sendMessage(chatId, `📞 <b>Connecting you to our team</b>\n\n👤 Debu: <b>${DEBU_PHONE}</b>\n👤 Samay: <b>${SAMAY_PHONE}</b>`,
        inlineKeyboard([[{ text: "🏠 Main Menu", data: "menu_home" }]]), replyTo);
      return new Response("OK");
    }
    if (data === "menu_visitor") {
      await clearSession(userId);
      await saveSession(userId, { step: "visitor_name" });
      await sendMessage(chatId, `🚶 <b>Welcome to Momentum by Samay!</b>\n\nWe'd love to add you to our list. What's your <b>full name</b>?`, undefined, replyTo);
      return new Response("OK");
    }
    if (data.startsWith("pay_")) {
      const planName = data.replace("pay_", "");
      await saveSession(userId, { step: "awaiting_payment", plan: planName });
      await saveLead({ userId, username, name: firstName, query: `Payment — ${planName}`, stage: "New Enquiry", tags: "Membership Enquiry", nextAction: "Confirm payment", chatId: String(chatId) });
      await sendPayment(chatId, planName, replyTo); return new Response("OK");
    }
    if (data === "paid_confirm") {
      await saveLead({ userId, username, name: firstName, query: "Payment made", stage: "Converted", tags: "Converted", nextAction: "Verify & activate", chatId: String(chatId) });
      await sendMessage(chatId, `✅ <b>Thank you!</b>\n\nSend your <b>payment screenshot</b> here — we'll activate within <b>1 hour</b>. Welcome! 💪`,
        inlineKeyboard([[{ text: "🏠 Main Menu", data: "menu_home" }]]), replyTo);
      return new Response("OK");
    }
    if (data.startsWith("visitor_interest_")) {
      const session = await getSession(userId);
      const interestMap: Record<string, string> = {
        visitor_interest_join: "Wants to Join",
        visitor_interest_visit: "Walk-in Visitor",
        visitor_interest_pt: "Personal Training Interest",
        visitor_interest_enquiry: "General Enquiry",
      };
      const interest = interestMap[data] || "Walk-in Visitor";
      const vName = session?.name || firstName;
      const vPhone = session?.phone || "";
      await clearSession(userId);
      // Save as lead
      await saveLead({ userId, username, name: vName, phone: vPhone, query: interest, stage: "Walk-in", tags: "Walk-in,Visitor", nextAction: "Follow up call", chatId: String(chatId) });
      // Notify Samay
      const notifMsg = `🚶 <b>New Walk-in Visitor!</b>\n\n👤 Name: <b>${vName}</b>\n📱 Phone: ${vPhone || "not shared"}\n🎯 Interest: <b>${interest}</b>\n⏰ Time: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`;
      await fetch(\`https://api.telegram.org/bot\${BOT_TOKEN}/sendMessage\`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: SAMAY_CHAT_ID, text: notifMsg, parse_mode: "HTML" }),
      });
      const reply = interest === "Wants to Join" || interest === "Personal Training Interest"
        ? `🎉 <b>Great to meet you, ${vName}!</b>\n\nWe'll follow up shortly. Meanwhile, check our plans:` 
        : `🙏 <b>Thanks for visiting, ${vName}!</b>\n\nWe'd love to have you join! Here's what we offer:`;
      await sendMessage(chatId, reply,
        inlineKeyboard([
          [{ text: "💳 View Plans", data: "menu_plans" }, { text: "🆓 Book Free Trial", data: "menu_trial" }],
          [{ text: "🏠 Main Menu", data: "menu_home" }],
        ]), replyTo);
      return new Response("OK");
    }
    if (data.startsWith("trial_time_")) {
      const session = await getSession(userId);
      const timeLabel = data.replace("trial_time_", "").replace(/_/g, " ");
      if (session?.step === "trial_time") {
        await clearSession(userId);
        await saveLead({ userId, username, name: session.name || firstName, phone: session.phone, query: `Trial — ${timeLabel}`, stage: "Trial Booked", tags: "Trial Booked", nextAction: `Confirm: ${timeLabel}`, chatId: String(chatId) });
        await sendMessage(chatId, `🎉 <b>Trial Booked!</b>\n\n<b>Name:</b> ${session.name}\n<b>Phone:</b> ${session.phone}\n<b>Time:</b> ${timeLabel}\n\nWe'll confirm your slot shortly! 💪`,
          inlineKeyboard([[{ text: "💳 View Plans", data: "menu_plans" }, { text: "🏠 Main Menu", data: "menu_home" }]]), replyTo);
      }
      return new Response("OK");
    }
    return new Response("OK");
  }

  // ── Messages ──
  const message = body?.message;
  if (!message) return new Response("OK");

  const chatId = message.chat.id;
  const userId = message.from?.id?.toString() || "";
  const username = message.from?.username || "";
  const firstName = message.from?.first_name || "there";
  const rawText = (message.text || "").trim();
  const messageId = message.message_id;

  if (!rawText && !message.photo && !message.location) return new Response("OK");
  await sendTyping(chatId);

  // ── Photo ──
  if (message.photo) {
    await clearSession(userId);
    await saveLead({ userId, username, name: firstName, query: "Payment screenshot", stage: "Converted", tags: "Converted", nextAction: "Verify & activate", chatId: String(chatId) });
    await sendMessage(chatId, `📸 <b>Screenshot received!</b>\n\nWe'll verify and activate your membership shortly. Welcome! 💪`);
    return new Response("OK");
  }

  // ── Location message (for checkin/checkout verification) ──
  if (message.location) {
    const session = await getSession(userId);
    if (session?.step === "await_location_checkin" || session?.step === "await_location_checkout") {
      const { latitude, longitude } = message.location;
      const dist = Math.round(haversineMetres(latitude, longitude, GYM_LAT, GYM_LNG));
      const action = session.step === "await_location_checkin" ? "checkin" : "checkout";
      if (dist > GYM_RADIUS_M) {
        await clearSession(userId);
        await sendMessage(chatId,
          `❌ <b>Location check failed!</b>\n\n📍 You are <b>${dist}m away</b> from the gym.\n✅ Must be within <b>${GYM_RADIUS_M}m</b>.\n\nPlease be at the gym to ${action}.`,
          removeKeyboard());
        return new Response("OK");
      }
      // Location valid — proceed
      await clearSession(userId);
      const employee = await findEmployee(userId);
      if (!employee) { await sendMessage(chatId, "⚠️ Employee not found.", removeKeyboard()); return new Response("OK"); }
      if (action === "checkin") {
        await sendMessage(chatId, `✅ <b>Location verified!</b> You're ${dist}m from the gym. Processing check-in...`, removeKeyboard());
        await handleEmployeeCheckin(chatId, userId, employee);
      } else {
        await sendMessage(chatId, `✅ <b>Location verified!</b> You're ${dist}m from the gym. Processing check-out...`, removeKeyboard());
        await handleEmployeeCheckout(chatId, userId, employee);
      }
      return new Response("OK");
    }
    return new Response("OK");
  }

  // ── Session flows ──
  const session = await getSession(userId);

  if (session?.step === "emp_class_manual") {
    await logEmployeeCheckinWithClass(chatId, userId, session, rawText);
    return new Response("OK");
  }
  if (session?.step === "trial_name") {
    await saveSession(userId, { step: "trial_phone", name: rawText });
    await sendMessage(chatId, `👍 <b>${rawText}</b>! What's your <b>phone number</b>?`);
    return new Response("OK");
  }
  if (session?.step === "trial_phone") {
    await saveSession(userId, { step: "trial_time", name: session.name, phone: rawText });
    await sendMessage(chatId, `Perfect! Preferred <b>day & time</b> for your trial?`,
      inlineKeyboard([
        [{ text: "🌅 Tomorrow Morning (6 AM)", data: "trial_time_tomorrow_morning" }],
        [{ text: "🌇 Tomorrow Evening (6 PM)", data: "trial_time_tomorrow_evening" }],
        [{ text: "📅 This Weekend", data: "trial_time_weekend" }],
      ]));
    return new Response("OK");
  }
  if (session?.step === "trial_time") {
    const t = { name: session.name, phone: session.phone, time: rawText };
    await clearSession(userId);
    await saveLead({ userId, username, name: t.name, phone: t.phone, query: `Trial — ${t.time}`, stage: "Trial Booked", tags: "Trial Booked", nextAction: `Confirm: ${t.time}`, chatId: String(chatId) });
    await sendMessage(chatId, `🎉 <b>Trial Booked!</b>\n\n<b>${t.name}</b> | ${t.phone} | ${t.time}\n\nWe'll confirm shortly! 💪`,
      inlineKeyboard([[{ text: "💳 View Plans", data: "menu_plans" }]]));
    return new Response("OK");
  }
  if (session?.step === "renew_phone") {
    await clearSession(userId);
    await saveLead({ userId, username, name: firstName, phone: rawText, query: `Renewal`, stage: "Renewal Due", tags: "Renewal Due", nextAction: "Call back", chatId: String(chatId) });
    await sendMessage(chatId, `🔄 <b>Renewal Request Received!</b>\n\nPhone: <b>${rawText}</b>\n\nOur team will call you back. Or pick a plan:`,
      inlineKeyboard([
        [{ text: "💳 Monthly ₹3,500", data: "pay_monthly" }, { text: "📅 Quarterly ₹7,500", data: "pay_quarterly" }],
        [{ text: "📆 Half Yearly ₹11,000", data: "pay_halfyearly" }, { text: "🗓️ Yearly ₹17,000", data: "pay_yearly" }],
      ]));
    return new Response("OK");
  }
  // ── Visitor flow ──
  if (session?.step === "visitor_name") {
    await saveSession(userId, { step: "visitor_phone", name: rawText });
    await sendMessage(chatId, `👋 <b>${rawText}</b>! What's your <b>phone number</b>?`);
    return new Response("OK");
  }
  if (session?.step === "visitor_phone") {
    await saveSession(userId, { ...session, step: "visitor_interest", phone: rawText });
    await sendMessage(chatId, `What brings you to Momentum?`,
      inlineKeyboard([
        [{ text: "🏋️ Want to Join", data: "visitor_interest_join" }, { text: "👀 Just Visiting", data: "visitor_interest_visit" }],
        [{ text: "💊 Personal Training", data: "visitor_interest_pt" }, { text: "❓ General Enquiry", data: "visitor_interest_enquiry" }],
      ]));
    return new Response("OK");
  }

  // ── Commands ──
  const cmd = rawText.split(" ")[0].toLowerCase();

  if (cmd === "/checkin") {
    const employee = await findEmployee(userId);
    if (!employee) {
      await sendMessage(chatId, `⚠️ You're not registered as an employee.\n\nAsk the manager to add your Telegram ID.`);
      return new Response("OK");
    }
    await saveSession(userId, { step: "await_location_checkin" });
    await sendMessage(chatId,
      `📍 <b>${employee.name}</b>, please share your location to check in.\n\n🔒 This verifies you are at the gym.`,
      locationKeyboard("Check In"));
    return new Response("OK");
  }
  if (cmd === "/checkout") {
    const employee = await findEmployee(userId);
    if (!employee) {
      await sendMessage(chatId, `⚠️ You're not registered as an employee.`);
      return new Response("OK");
    }
    await saveSession(userId, { step: "await_location_checkout" });
    await sendMessage(chatId,
      `📍 <b>${employee.name}</b>, please share your location to check out.\n\n🔒 This verifies you are at the gym.`,
      locationKeyboard("Check Out"));
    return new Response("OK");
  }
  if (cmd === "/mytoday") {
    const employee = await findEmployee(userId);
    if (employee) { await handleMyToday(chatId, userId, employee); return new Response("OK"); }
    await sendMessage(chatId, `⚠️ You're not registered as an employee.`);
    return new Response("OK");
  }
  if (cmd === "/mystats") {
    const employee = await findEmployee(userId);
    if (employee) { await handleMyStats(chatId, userId, employee); return new Response("OK"); }
    return new Response("OK");
  }
  if (cmd === "/start") { const emp = await findEmployee(userId); await sendWelcome(chatId, firstName, messageId, !!emp); return new Response("OK"); }
  if (cmd === "/plans" || cmd === "/membership") { await sendPlans(chatId, messageId); return new Response("OK"); }
  if (cmd === "/trial") {
    await clearSession(userId); await saveSession(userId, { step: "trial_name" });
    await sendMessage(chatId, `🆓 <b>Book Your Free Trial!</b>\n\nWhat's your <b>full name</b>?`, undefined, messageId);
    return new Response("OK");
  }
  if (cmd === "/timings" || cmd === "/location") { await sendTimings(chatId, messageId); return new Response("OK"); }
  if (cmd === "/classes") { await sendClasses(chatId, messageId); return new Response("OK"); }
  if (cmd === "/renew") {
    await clearSession(userId); await saveSession(userId, { step: "renew_phone" });
    await sendMessage(chatId, `🔄 <b>Membership Renewal</b>\n\nShare your <b>registered phone number</b>:`, undefined, messageId);
    return new Response("OK");
  }
  if (cmd === "/workout") { await sendWorkoutMenu(chatId, messageId); return new Response("OK"); }
  if (cmd === "/contact" || cmd === "/help") {
    await sendMessage(chatId,
      `📋 <b>Momentum by Samay — Commands</b>\n\n` +
      `/plans — Membership plans\n/trial — Book free trial\n/timings — Gym timings\n/classes — Classes & trainers\n/renew — Renew membership\n/workout — Get exercise suggestions\n\n` +
      `<b>Staff commands:</b>\n/checkin — Check in to gym\n/checkout — Check out of gym\n/mytoday — Today's full time breakdown\n/mystats — This month's attendance\n\n` +
      `📞 <b>Debu:</b> ${DEBU_PHONE} | <b>Samay:</b> ${SAMAY_PHONE}`,
      inlineKeyboard([[{ text: "🏠 Main Menu", data: "menu_home" }]]), messageId);
    return new Response("OK");
  }

  // ── Keywords ──
  const tl = rawText.toLowerCase();
  if (tl.match(/plan|price|fee|cost|membership|join|how much/)) {
    await saveLead({ userId, username, name: firstName, query: rawText, stage: "New Enquiry", tags: "Membership Enquiry", nextAction: "Send plans", chatId: String(chatId) });
    await sendPlans(chatId, messageId); return new Response("OK");
  }
  if (tl.match(/trial|free|try|visit|come|see/)) {
    await clearSession(userId); await saveSession(userId, { step: "trial_name" });
    await sendMessage(chatId, `🆓 <b>Let's book your free trial!</b>\n\nWhat's your <b>full name</b>?`, undefined, messageId);
    return new Response("OK");
  }
  if (tl.match(/time|timing|hour|open|close|location|address|where/)) { await sendTimings(chatId, messageId); return new Response("OK"); }
  if (tl.match(/renew|expir|extend|recharge/)) {
    await clearSession(userId); await saveSession(userId, { step: "renew_phone" });
    await sendMessage(chatId, `🔄 <b>Let's renew your membership!</b>\n\nShare your <b>phone number</b>:`, undefined, messageId);
    return new Response("OK");
  }
  if (tl.match(/workout|exercise|gym|train|chest|back|legs|shoulder|arms|bicep|tricep|core|squat|deadlift|bench/)) {
    await sendWorkoutMenu(chatId, messageId); return new Response("OK");
  }
  if (tl.match(/class|zumba|hiit|strength|trainer|personal|diet/)) { await sendClasses(chatId, messageId); return new Response("OK"); }
  if (tl.match(/pay|upi|payment|qr/)) { await sendPayment(chatId, "monthly", messageId); return new Response("OK"); }
  if (tl.match(/complain|issue|problem|support|manager|human|talk|call/)) {
    await saveLead({ userId, username, name: firstName, query: rawText, stage: "Support Escalation", tags: "Support Escalation", nextAction: "Callback", chatId: String(chatId) });
    await sendMessage(chatId, `📞 <b>Connecting you to our team.</b>\n\n👤 <b>Debu:</b> ${DEBU_PHONE}\n👤 <b>Samay:</b> ${SAMAY_PHONE}`,
      inlineKeyboard([[{ text: "🏠 Main Menu", data: "menu_home" }]]), messageId);
    return new Response("OK");
  }

  await saveLead({ userId, username, name: firstName, query: rawText, stage: "New Enquiry", tags: "Membership Enquiry", nextAction: "Follow up", chatId: String(chatId) });
  await sendWelcome(chatId, firstName, messageId);
  return new Response("OK");
});

// ── Helper: log per-class trainer check-in with class name ──
async function logEmployeeCheckinWithClass(chatId: number | string, userId: string, session: any, className: string) {
  const { date, time } = nowIST();
  const sessions = [{ in: session.time, out: null, class: className, rate: session.rate }];

  if (session.record_id) {
    // Existing record — append session
    const allRecords = await dbList("EmployeeAttendance", { employee_id: session.emp_id });
    const existing = allRecords.find((r: any) => r.id === session.record_id);
    if (existing) {
      const existingSessions = parseSessions(existing.notes || "[]");
      existingSessions.push({ in: session.time, out: null, class: className, rate: session.rate });
      await dbUpdate("EmployeeAttendance", session.record_id, { notes: JSON.stringify(existingSessions) });
    }
  } else {
    await dbCreate("EmployeeAttendance", {
      employee_name: session.emp_name,
      employee_id: session.emp_id,
      telegram_user_id: userId,
      date: session.date,
      check_in_time: session.time,
      status: "present",
      notes: JSON.stringify(sessions),
    });
  }

  await clearSession(userId);
  await sendMessage(chatId,
    `✅ <b>Check-in recorded!</b>\n\n` +
    `👤 <b>${session.emp_name}</b>\n📅 ${session.date}\n⏰ Check-in: <b>${session.time}</b>\n` +
    `🎯 Class: <b>${className}</b> | 💰 ₹${session.rate}\n\n` +
    `Use /checkout when your class ends. Use /mytoday for full day summary.`);
}

// v2-exercise-images
