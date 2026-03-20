import { useState, useEffect, useRef } from "react";

const HERO_IMG = "https://media.base44.com/images/public/69b47b33affe5a86a6ead4b7/8e6f6e9c5_generated_image.png";
const GYM_IMG = "https://media.base44.com/images/public/69b47b33affe5a86a6ead4b7/4580a696b_generated_image.png";

const PLANS = [
  { name: "Monthly", price: 3500, duration: "1 Month", icon: "🗓️", popular: false, perks: ["Full gym access", "Locker facility", "Free diet consultation"] },
  { name: "Quarterly", price: 7500, duration: "3 Months", icon: "📆", popular: false, perks: ["Full gym access", "Locker facility", "Free diet consultation", "1 Personal training session"] },
  { name: "Half Yearly", price: 11000, duration: "6 Months", icon: "🏅", popular: true, perks: ["Full gym access", "Locker facility", "Free diet consultation", "2 Personal training sessions", "Body composition analysis"] },
  { name: "Yearly", price: 17000, duration: "12 Months", icon: "👑", popular: false, perks: ["Full gym access", "Locker facility", "Free diet consultation", "4 Personal training sessions", "Body composition analysis", "Priority booking"] },
];

const TRAINERS = [
  { name: "Samay Vashisht", role: "Founder & Head Coach", spec: "Strength & Conditioning", emoji: "🏋️" },
  { name: "Debu", role: "Senior Trainer", spec: "HIIT & Fat Loss", emoji: "⚡" },
  { name: "Team Momentum", role: "Certified Trainers", spec: "Zumba, Yoga & Flexibility", emoji: "🧘" },
];

const STATS = [
  { value: "500+", label: "Active Members" },
  { value: "3+", label: "Years of Excellence" },
  { value: "10+", label: "Expert Trainers" },
  { value: "15+", label: "Classes Per Week" },
];

const CLASSES = [
  { name: "Strength Training", time: "6 AM & 7 PM", icon: "🏋️", desc: "Build raw strength with expert guidance" },
  { name: "Zumba", time: "8 AM & 6 PM", icon: "🎵", desc: "Fun cardio dance fitness for all levels" },
  { name: "HIIT", time: "7 AM & 8 PM", icon: "⚡", desc: "High intensity interval training for max burn" },
  { name: "Yoga & Flexibility", time: "6:30 AM", icon: "🧘", desc: "Improve mobility, reduce stress, find balance" },
  { name: "Personal Training", time: "By Appointment", icon: "💊", desc: "1-on-1 sessions tailored to your goals" },
  { name: "Cardio Blast", time: "5 AM & 9 PM", icon: "🔥", desc: "Treadmill, cycling & cardio conditioning" },
];

export default function MomentumHome() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("home");
  const [trialForm, setTrialForm] = useState({ name: "", phone: "", time: "" });
  const [trialSubmitted, setTrialSubmitted] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [visibleSections, setVisibleSections] = useState({});

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(e => {
          if (e.isIntersecting) setVisibleSections(prev => ({ ...prev, [e.target.id]: true }));
        });
      },
      { threshold: 0.1 }
    );
    document.querySelectorAll("[data-animate]").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    setMenuOpen(false);
  };

  const handleTrialSubmit = (e) => {
    e.preventDefault();
    setTrialSubmitted(true);
  };

  return (
    <div style={{ fontFamily: "'Segoe UI', sans-serif", background: "#0a0a0a", color: "#fff", overflowX: "hidden" }}>

      {/* ── NAVBAR ── */}
      <nav style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 1000,
        background: scrolled ? "rgba(10,10,10,0.95)" : "transparent",
        backdropFilter: scrolled ? "blur(20px)" : "none",
        borderBottom: scrolled ? "1px solid rgba(255,120,0,0.2)" : "none",
        transition: "all 0.3s ease",
        padding: "16px 24px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 8,
            background: "linear-gradient(135deg, #ff7800, #ff4500)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 20, fontWeight: 900
          }}>M</div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: 1, color: "#fff" }}>MOMENTUM</div>
            <div style={{ fontSize: 10, color: "#ff7800", letterSpacing: 2 }}>BY SAMAY</div>
          </div>
        </div>

        {/* Desktop nav */}
        <div style={{ display: "flex", gap: 32, alignItems: "center" }} className="desktop-nav">
          {["home", "about", "classes", "plans", "trainers", "contact"].map(s => (
            <button key={s} onClick={() => scrollTo(s)} style={{
              background: "none", border: "none", color: activeSection === s ? "#ff7800" : "#ccc",
              cursor: "pointer", fontSize: 13, fontWeight: 600, letterSpacing: 1,
              textTransform: "uppercase", transition: "color 0.2s",
              padding: 0,
            }}
            onMouseEnter={e => e.target.style.color = "#ff7800"}
            onMouseLeave={e => e.target.style.color = "#ccc"}
            >{s}</button>
          ))}
          <button onClick={() => scrollTo("plans")} style={{
            background: "linear-gradient(135deg, #ff7800, #ff4500)",
            border: "none", color: "#fff", padding: "10px 20px",
            borderRadius: 25, cursor: "pointer", fontSize: 13, fontWeight: 700,
            letterSpacing: 1, transition: "transform 0.2s",
          }}
          onMouseEnter={e => e.target.style.transform = "scale(1.05)"}
          onMouseLeave={e => e.target.style.transform = "scale(1)"}
          >JOIN NOW</button>
        </div>

        {/* Hamburger */}
        <button onClick={() => setMenuOpen(!menuOpen)} style={{
          display: "none", background: "none", border: "none", color: "#fff",
          fontSize: 24, cursor: "pointer",
        }} className="hamburger">☰</button>
      </nav>

      {/* Mobile menu */}
      {menuOpen && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(10,10,10,0.98)", zIndex: 999,
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 32,
        }}>
          <button onClick={() => setMenuOpen(false)} style={{
            position: "absolute", top: 24, right: 24, background: "none", border: "none",
            color: "#fff", fontSize: 28, cursor: "pointer"
          }}>✕</button>
          {["home", "about", "classes", "plans", "trainers", "contact"].map(s => (
            <button key={s} onClick={() => scrollTo(s)} style={{
              background: "none", border: "none", color: "#fff",
              fontSize: 24, fontWeight: 700, cursor: "pointer", letterSpacing: 3,
              textTransform: "uppercase",
            }}>{s}</button>
          ))}
        </div>
      )}

      {/* ── HERO ── */}
      <section id="home" style={{
        minHeight: "100vh", position: "relative",
        display: "flex", alignItems: "center", justifyContent: "center",
        overflow: "hidden",
      }}>
        <div style={{
          position: "absolute", inset: 0,
          backgroundImage: `url(${HERO_IMG})`,
          backgroundSize: "cover", backgroundPosition: "center",
          filter: "brightness(0.35)",
        }} />
        <div style={{
          position: "absolute", inset: 0,
          background: "linear-gradient(135deg, rgba(255,120,0,0.15) 0%, rgba(0,0,0,0.6) 50%, rgba(10,10,10,0.9) 100%)",
        }} />

        {/* Animated particles */}
        {[...Array(6)].map((_, i) => (
          <div key={i} style={{
            position: "absolute",
            width: 2, height: 2,
            background: "#ff7800",
            borderRadius: "50%",
            top: `${20 + i * 13}%`,
            left: `${10 + i * 15}%`,
            animation: `pulse ${2 + i * 0.5}s ease-in-out infinite`,
            opacity: 0.6,
          }} />
        ))}

        <div style={{ position: "relative", textAlign: "center", padding: "0 24px", maxWidth: 900 }}>
          <div style={{
            display: "inline-block", padding: "6px 20px",
            background: "rgba(255,120,0,0.15)", border: "1px solid rgba(255,120,0,0.4)",
            borderRadius: 25, fontSize: 12, letterSpacing: 3, color: "#ff7800",
            marginBottom: 24, textTransform: "uppercase",
          }}>
            🏋️ Vaishali's Premium Fitness Hub
          </div>
          <h1 style={{
            fontSize: "clamp(48px, 10vw, 96px)",
            fontWeight: 900, lineHeight: 1.05, margin: "0 0 16px",
            letterSpacing: -2,
          }}>
            <span style={{ display: "block", color: "#fff" }}>FORGE YOUR</span>
            <span style={{
              display: "block",
              background: "linear-gradient(135deg, #ff7800, #ff4500, #ffaa00)",
              WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
            }}>MOMENTUM</span>
          </h1>
          <p style={{
            fontSize: "clamp(16px, 3vw, 20px)", color: "#aaa",
            maxWidth: 600, margin: "0 auto 48px", lineHeight: 1.7,
          }}>
            Transform your body. Elevate your mindset. Join Ghaziabad's most premium fitness community.
          </p>
          <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={() => scrollTo("plans")} style={{
              background: "linear-gradient(135deg, #ff7800, #ff4500)",
              border: "none", color: "#fff", padding: "16px 36px",
              borderRadius: 50, cursor: "pointer", fontSize: 16, fontWeight: 800,
              letterSpacing: 1, boxShadow: "0 8px 32px rgba(255,120,0,0.4)",
              transition: "all 0.3s",
            }}
            onMouseEnter={e => { e.target.style.transform = "translateY(-3px)"; e.target.style.boxShadow = "0 16px 48px rgba(255,120,0,0.5)"; }}
            onMouseLeave={e => { e.target.style.transform = "translateY(0)"; e.target.style.boxShadow = "0 8px 32px rgba(255,120,0,0.4)"; }}
            >🚀 Join Now</button>
            <button onClick={() => scrollTo("trial")} style={{
              background: "transparent",
              border: "2px solid rgba(255,255,255,0.3)", color: "#fff", padding: "16px 36px",
              borderRadius: 50, cursor: "pointer", fontSize: 16, fontWeight: 700,
              transition: "all 0.3s",
            }}
            onMouseEnter={e => { e.target.style.borderColor = "#ff7800"; e.target.style.color = "#ff7800"; }}
            onMouseLeave={e => { e.target.style.borderColor = "rgba(255,255,255,0.3)"; e.target.style.color = "#fff"; }}
            >🆓 Free Trial</button>
          </div>
        </div>

        {/* Scroll indicator */}
        <div style={{
          position: "absolute", bottom: 32, left: "50%", transform: "translateX(-50%)",
          display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
          animation: "bounce 2s ease-in-out infinite",
        }}>
          <div style={{ fontSize: 12, color: "#666", letterSpacing: 2 }}>SCROLL</div>
          <div style={{ width: 1, height: 40, background: "linear-gradient(to bottom, #ff7800, transparent)" }} />
        </div>
      </section>

      {/* ── STATS BAR ── */}
      <section style={{
        background: "linear-gradient(135deg, #ff7800, #ff4500)",
        padding: "32px 24px",
      }}>
        <div style={{
          maxWidth: 1000, margin: "0 auto",
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 16, textAlign: "center",
        }}>
          {STATS.map(s => (
            <div key={s.label}>
              <div style={{ fontSize: 36, fontWeight: 900, color: "#fff" }}>{s.value}</div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.8)", letterSpacing: 2, textTransform: "uppercase" }}>{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── ABOUT ── */}
      <section id="about" data-animate style={{
        padding: "100px 24px", maxWidth: 1100, margin: "0 auto",
        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 64, alignItems: "center",
      }}>
        <div>
          <div style={{ fontSize: 12, color: "#ff7800", letterSpacing: 3, textTransform: "uppercase", marginBottom: 16 }}>About Us</div>
          <h2 style={{ fontSize: "clamp(32px, 5vw, 52px)", fontWeight: 900, lineHeight: 1.1, margin: "0 0 24px" }}>
            More Than a Gym.<br />
            <span style={{ color: "#ff7800" }}>A Movement.</span>
          </h2>
          <p style={{ color: "#888", lineHeight: 1.8, marginBottom: 16, fontSize: 16 }}>
            Momentum by Samay isn't just about lifting weights — it's about building the best version of yourself. Located in the heart of Vaishali, Ghaziabad, we've been transforming lives since day one.
          </p>
          <p style={{ color: "#888", lineHeight: 1.8, marginBottom: 32, fontSize: 16 }}>
            From beginners to seasoned athletes, our certified trainers craft personalized programs that deliver real results. State-of-the-art equipment, energetic classes, and a community that pushes you forward.
          </p>
          <div style={{ display: "flex", gap: 32 }}>
            {[["5 AM", "Opens Daily"], ["10 PM", "Closes Mon-Sat"], ["2 PM", "Opens Sunday"]].map(([val, lbl]) => (
              <div key={lbl}>
                <div style={{ fontSize: 24, fontWeight: 800, color: "#ff7800" }}>{val}</div>
                <div style={{ fontSize: 12, color: "#666" }}>{lbl}</div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ position: "relative" }}>
          <div style={{
            borderRadius: 24, overflow: "hidden",
            boxShadow: "0 32px 80px rgba(255,120,0,0.2)",
          }}>
            <img src={GYM_IMG} alt="Momentum Gym" style={{ width: "100%", display: "block" }} />
          </div>
          <div style={{
            position: "absolute", bottom: -24, left: -24,
            background: "linear-gradient(135deg, #ff7800, #ff4500)",
            borderRadius: 16, padding: "20px 24px",
            boxShadow: "0 16px 40px rgba(255,120,0,0.4)",
          }}>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#fff" }}>₹3,500</div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.8)" }}>Starting per month</div>
          </div>
        </div>
      </section>

      {/* ── CLASSES ── */}
      <section id="classes" style={{
        padding: "100px 24px",
        background: "linear-gradient(180deg, #0a0a0a 0%, #111 50%, #0a0a0a 100%)",
      }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 64 }}>
            <div style={{ fontSize: 12, color: "#ff7800", letterSpacing: 3, textTransform: "uppercase", marginBottom: 16 }}>What We Offer</div>
            <h2 style={{ fontSize: "clamp(32px, 5vw, 52px)", fontWeight: 900, margin: 0 }}>
              World-Class <span style={{ color: "#ff7800" }}>Classes</span>
            </h2>
          </div>
          <div style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 24,
          }}>
            {CLASSES.map((c, i) => (
              <div key={c.name} style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.06)",
                borderRadius: 20, padding: 28,
                transition: "all 0.3s",
                cursor: "default",
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background = "rgba(255,120,0,0.08)";
                e.currentTarget.style.borderColor = "rgba(255,120,0,0.3)";
                e.currentTarget.style.transform = "translateY(-4px)";
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = "rgba(255,255,255,0.03)";
                e.currentTarget.style.borderColor = "rgba(255,255,255,0.06)";
                e.currentTarget.style.transform = "translateY(0)";
              }}>
                <div style={{ fontSize: 36, marginBottom: 16 }}>{c.icon}</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: "#ff7800", marginBottom: 12, letterSpacing: 1 }}>⏰ {c.time}</div>
                <div style={{ fontSize: 14, color: "#777", lineHeight: 1.6 }}>{c.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PLANS ── */}
      <section id="plans" style={{ padding: "100px 24px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 64 }}>
            <div style={{ fontSize: 12, color: "#ff7800", letterSpacing: 3, textTransform: "uppercase", marginBottom: 16 }}>Membership</div>
            <h2 style={{ fontSize: "clamp(32px, 5vw, 52px)", fontWeight: 900, margin: "0 0 16px" }}>
              Choose Your <span style={{ color: "#ff7800" }}>Plan</span>
            </h2>
            <p style={{ color: "#666", fontSize: 16 }}>No hidden fees. No joining charges. Just pure fitness.</p>
          </div>
          <div style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 24,
          }}>
            {PLANS.map(p => (
              <div key={p.name} style={{
                background: p.popular ? "linear-gradient(135deg, #ff7800, #ff4500)" : "rgba(255,255,255,0.03)",
                border: p.popular ? "none" : "1px solid rgba(255,255,255,0.08)",
                borderRadius: 24, padding: 32,
                position: "relative", overflow: "hidden",
                transition: "all 0.3s",
                boxShadow: p.popular ? "0 24px 60px rgba(255,120,0,0.35)" : "none",
                transform: p.popular ? "scale(1.04)" : "scale(1)",
              }}
              onMouseEnter={e => { if (!p.popular) { e.currentTarget.style.borderColor = "rgba(255,120,0,0.3)"; e.currentTarget.style.transform = "translateY(-4px)"; }}}
              onMouseLeave={e => { if (!p.popular) { e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; e.currentTarget.style.transform = "scale(1)"; }}}
              >
                {p.popular && (
                  <div style={{
                    position: "absolute", top: 16, right: 16,
                    background: "rgba(255,255,255,0.2)", borderRadius: 20,
                    padding: "4px 12px", fontSize: 11, fontWeight: 700, letterSpacing: 1,
                  }}>POPULAR</div>
                )}
                <div style={{ fontSize: 32, marginBottom: 16 }}>{p.icon}</div>
                <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", color: p.popular ? "rgba(255,255,255,0.8)" : "#888", marginBottom: 8 }}>{p.duration}</div>
                <div style={{ fontSize: 42, fontWeight: 900, marginBottom: 4 }}>₹{p.price.toLocaleString("en-IN")}</div>
                <div style={{ fontSize: 13, color: p.popular ? "rgba(255,255,255,0.6)" : "#555", marginBottom: 28 }}>{p.name} plan</div>
                <div style={{ marginBottom: 28 }}>
                  {p.perks.map(perk => (
                    <div key={perk} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                      <span style={{ color: p.popular ? "#fff" : "#ff7800", fontSize: 14 }}>✓</span>
                      <span style={{ fontSize: 13, color: p.popular ? "rgba(255,255,255,0.85)" : "#888" }}>{perk}</span>
                    </div>
                  ))}
                </div>
                <a href="https://t.me/TheFitBotGymBot" target="_blank" rel="noopener" style={{
                  display: "block", textAlign: "center",
                  background: p.popular ? "rgba(255,255,255,0.2)" : "linear-gradient(135deg, #ff7800, #ff4500)",
                  color: "#fff", padding: "14px 24px", borderRadius: 50,
                  fontWeight: 700, fontSize: 14, textDecoration: "none", letterSpacing: 1,
                  transition: "all 0.2s",
                  border: p.popular ? "1px solid rgba(255,255,255,0.3)" : "none",
                }}>Get Started →</a>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FREE TRIAL ── */}
      <section id="trial" style={{
        padding: "100px 24px",
        background: "linear-gradient(135deg, rgba(255,120,0,0.08) 0%, rgba(10,10,10,1) 100%)",
      }}>
        <div style={{ maxWidth: 600, margin: "0 auto", textAlign: "center" }}>
          <div style={{ fontSize: 12, color: "#ff7800", letterSpacing: 3, textTransform: "uppercase", marginBottom: 16 }}>Risk Free</div>
          <h2 style={{ fontSize: "clamp(32px, 5vw, 48px)", fontWeight: 900, margin: "0 0 16px" }}>
            Start with a <span style={{ color: "#ff7800" }}>Free Trial</span>
          </h2>
          <p style={{ color: "#666", marginBottom: 48, fontSize: 16, lineHeight: 1.7 }}>
            Experience Momentum before you commit. One free session, no strings attached.
          </p>
          {trialSubmitted ? (
            <div style={{
              background: "rgba(255,120,0,0.1)", border: "1px solid rgba(255,120,0,0.3)",
              borderRadius: 20, padding: 40,
            }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>🎉</div>
              <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>You're In!</div>
              <div style={{ color: "#888" }}>We'll WhatsApp you within 2 hours to confirm your free trial slot.</div>
            </div>
          ) : (
            <form onSubmit={handleTrialSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {[
                { placeholder: "Your Full Name", key: "name", type: "text" },
                { placeholder: "Your Phone Number", key: "phone", type: "tel" },
              ].map(f => (
                <input key={f.key} type={f.type} placeholder={f.placeholder} required
                  value={trialForm[f.key]}
                  onChange={e => setTrialForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                  style={{
                    background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
                    borderRadius: 12, padding: "16px 20px", color: "#fff", fontSize: 16, outline: "none",
                  }}
                />
              ))}
              <select required value={trialForm.time}
                onChange={e => setTrialForm(prev => ({ ...prev, time: e.target.value }))}
                style={{
                  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 12, padding: "16px 20px", color: trialForm.time ? "#fff" : "#555", fontSize: 16, outline: "none",
                }}>
                <option value="" disabled>Preferred Time Slot</option>
                <option value="morning">🌅 Morning (5 AM – 10 AM)</option>
                <option value="afternoon">☀️ Afternoon (10 AM – 4 PM)</option>
                <option value="evening">🌆 Evening (4 PM – 10 PM)</option>
              </select>
              <button type="submit" style={{
                background: "linear-gradient(135deg, #ff7800, #ff4500)",
                border: "none", color: "#fff", padding: "18px",
                borderRadius: 50, cursor: "pointer", fontSize: 16, fontWeight: 800,
                boxShadow: "0 8px 32px rgba(255,120,0,0.4)", letterSpacing: 1,
              }}>🔥 Book My Free Trial</button>
            </form>
          )}
        </div>
      </section>

      {/* ── TRAINERS ── */}
      <section id="trainers" style={{ padding: "100px 24px" }}>
        <div style={{ maxWidth: 900, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 64 }}>
            <div style={{ fontSize: 12, color: "#ff7800", letterSpacing: 3, textTransform: "uppercase", marginBottom: 16 }}>The Team</div>
            <h2 style={{ fontSize: "clamp(32px, 5vw, 52px)", fontWeight: 900 }}>
              Meet Your <span style={{ color: "#ff7800" }}>Coaches</span>
            </h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 24 }}>
            {TRAINERS.map(t => (
              <div key={t.name} style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.06)",
                borderRadius: 24, padding: 32, textAlign: "center",
                transition: "all 0.3s",
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = "rgba(255,120,0,0.3)"; e.currentTarget.style.transform = "translateY(-4px)"; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "rgba(255,255,255,0.06)"; e.currentTarget.style.transform = "translateY(0)"; }}
              >
                <div style={{
                  width: 80, height: 80, borderRadius: "50%",
                  background: "linear-gradient(135deg, #ff7800, #ff4500)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 36, margin: "0 auto 20px",
                }}>{t.emoji}</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>{t.name}</div>
                <div style={{ fontSize: 13, color: "#ff7800", marginBottom: 8, letterSpacing: 1 }}>{t.role}</div>
                <div style={{ fontSize: 13, color: "#666" }}>{t.spec}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CONTACT ── */}
      <section id="contact" style={{
        padding: "100px 24px",
        background: "linear-gradient(180deg, #0a0a0a, #111)",
      }}>
        <div style={{ maxWidth: 900, margin: "0 auto", textAlign: "center" }}>
          <div style={{ fontSize: 12, color: "#ff7800", letterSpacing: 3, textTransform: "uppercase", marginBottom: 16 }}>Get In Touch</div>
          <h2 style={{ fontSize: "clamp(32px, 5vw, 52px)", fontWeight: 900, margin: "0 0 48px" }}>
            We're <span style={{ color: "#ff7800" }}>Here for You</span>
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 24, marginBottom: 48 }}>
            {[
              { icon: "📍", title: "Location", info: "Lower Ground Floor, Gaur Ganga 2\nSector 4, Vaishali, Ghaziabad" },
              { icon: "📞", title: "Call Us", info: "+91 92789 82858\n+91 96540 08130" },
              { icon: "⏰", title: "Timings", info: "Mon–Sat: 5 AM – 10 PM\nSunday: 2 PM – 9 PM" },
              { icon: "💬", title: "Chat on Telegram", info: "@TheFitBotGymBot" },
            ].map(c => (
              <div key={c.title} style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.06)",
                borderRadius: 20, padding: 28,
              }}>
                <div style={{ fontSize: 32, marginBottom: 12 }}>{c.icon}</div>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, color: "#ff7800" }}>{c.title}</div>
                <div style={{ fontSize: 13, color: "#666", lineHeight: 1.7, whiteSpace: "pre-line" }}>{c.info}</div>
              </div>
            ))}
          </div>
          <a href="https://maps.google.com/?q=Gaur+Ganga+2+Sector+4+Vaishali+Ghaziabad" target="_blank" rel="noopener" style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            background: "linear-gradient(135deg, #ff7800, #ff4500)",
            color: "#fff", padding: "16px 36px", borderRadius: 50,
            fontWeight: 700, fontSize: 16, textDecoration: "none",
            boxShadow: "0 8px 32px rgba(255,120,0,0.4)",
          }}>🗺️ Get Directions</a>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer style={{
        borderTop: "1px solid rgba(255,255,255,0.06)",
        padding: "32px 24px",
        display: "flex", justifyContent: "space-between", alignItems: "center",
        flexWrap: "wrap", gap: 16, maxWidth: 1100, margin: "0 auto",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 6,
            background: "linear-gradient(135deg, #ff7800, #ff4500)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontWeight: 900, fontSize: 16,
          }}>M</div>
          <span style={{ fontSize: 14, color: "#555" }}>© 2026 Momentum by Samay. All rights reserved.</span>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          <a href="https://t.me/TheFitBotGymBot" target="_blank" rel="noopener" style={{ color: "#555", textDecoration: "none", fontSize: 13 }}>Telegram Bot</a>
          <span style={{ color: "#555", fontSize: 13 }}>thefitbot.in</span>
        </div>
      </footer>

      <style>{`
        @keyframes pulse { 0%, 100% { opacity: 0.3; transform: scale(1); } 50% { opacity: 1; transform: scale(2); } }
        @keyframes bounce { 0%, 100% { transform: translateX(-50%) translateY(0); } 50% { transform: translateX(-50%) translateY(-8px); } }
        @media (max-width: 768px) {
          .desktop-nav { display: none !important; }
          .hamburger { display: block !important; }
          section[id="about"] { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
