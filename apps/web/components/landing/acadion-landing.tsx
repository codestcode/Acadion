"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  IconBell,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconFileText,
  IconSchool,
  IconSend,
  IconShieldCheck,
  IconSparkles,
  IconUser,
} from "@tabler/icons-react";
import { useI18n } from "@/components/providers";
import { AcadionBrandMark } from "@/components/acadion/brand-mark";
import { Grainient } from "@/components/ui/grainient";
import { LANDING_COPY } from "./landing-content";
import { LandingConstellation } from "./landing-constellation";
import s from "./landing-dark.module.css";

const inter = Inter({ subsets: ["latin"], display: "swap" });
const displayFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-landing-display",
});
const BRAND_GRAINIENT_COLORS = ["#091012", "#0c272c", "#116973", "#38a3a8", "#d66838"];

const STEP_IMAGES = [
  "/brand/card-3d-screening.webp",
  "/brand/card-3d-models.webp",
  "/brand/card-3d-whatif.webp",
  "/brand/card-3d-care.webp",
];

const ROLE_IMAGES = [
  "/brand/card-3d-models.webp",
  "/brand/card-3d-whatif.webp",
  "/brand/card-3d-care.webp",
];

function Label({ children }: { children: React.ReactNode }) {
  return <p className={s.label}>{children}</p>;
}

export function AcadionLanding() {
  const { locale, setLocale } = useI18n();
  const lang = locale === "ar" ? "ar" : "en";
  const ar = lang === "ar";
  const c = LANDING_COPY[lang];
  const [step, setStep] = React.useState(0);
  const [faqCat, setFaqCat] = React.useState(0);
  const [faq, setFaq] = React.useState(0);
  const active = c.how.steps[step] ?? c.how.steps[0]!;
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return undefined;
    }

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      // Staggered Hero entrance
      gsap.from("[data-gsap='hero-item']", {
        y: 26,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: "power3.out",
        clearProps: "transform",
      });

      // Hero giant laptop gentle entrance + scroll-scrubbed depth lift
      gsap.fromTo(
        "[data-gsap='hero-laptop']",
        { y: 14, scale: 0.985, opacity: 1 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.85,
          delay: 0.1,
          ease: "power3.out",
        }
      );

      gsap.to("[data-gsap='hero-laptop']", {
        y: -36,
        scale: 1.03,
        ease: "none",
        scrollTrigger: {
          trigger: "[data-gsap='hero-section']",
          start: "top top",
          end: "bottom top",
          scrub: 0.8,
        },
      });

      // Smooth section reveals
      gsap.utils.toArray<HTMLElement>("[data-gsap='reveal']").forEach((el) => {
        gsap.from(el, {
          y: 36,
          opacity: 0,
          duration: 0.8,
          ease: "power3.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: el,
            start: "top 85%",
            once: true,
          },
        });
      });

      // Staggered cards & grids
      gsap.utils.toArray<HTMLElement>("[data-gsap='stagger']").forEach((group) => {
        const items = Array.from(group.children);
        if (!items.length) return;
        gsap.from(items, {
          y: 30,
          opacity: 0,
          duration: 0.72,
          stagger: 0.09,
          ease: "power3.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: group,
            start: "top 84%",
            once: true,
          },
        });
      });

      // Giant Footer logo + wordmark parallax glide
      gsap.from("[data-gsap='footer-giant']", {
        y: 44,
        opacity: 0.25,
        ease: "none",
        scrollTrigger: {
          trigger: "[data-gsap='footer']",
          start: "top 92%",
          end: "bottom bottom",
          scrub: 0.6,
        },
      });
    }, root);

    return () => ctx.revert();
  }, []);

  const stats = [
    [ar ? "مستويات الخطر" : "Risk levels", "03"],
    [ar ? "أدوار المستخدمين" : "User roles", "03"],
    [ar ? "عقوبات تلقائية" : "Automatic penalties", "0"],
  ];
  const links = [
    ["#how", c.nav.howItWorks],
    ["#features", c.nav.features],
    ["#roles", c.nav.roles],
    ["#faq", c.nav.faq],
  ];
  const faqCats = ar
    ? ["عام", "النماذج والخصوصية", "الأدوار والوصول"]
    : ["General", "Models & privacy", "Roles & access"];

  const roleStatus = ar
    ? [
        "النموذج النشط مفعّل · سجل التدقيق يعمل",
        "متابعة الطلاب المسندين · خطة الأسبوع جاهزة",
        "خطة المهام الأسبوعية جاهزة · جلسة الإرشاد محجوزة",
      ]
    : [
        "Active model verified · Audit log live",
        "Assigned cohort ready · Follow-ups queued",
        "Weekly checklist ready · Advisor session booked",
      ];

  const cta = (
    <Link href="/signup" className={s.btn}>{c.nav.requestAccess}</Link>
  );

  return (
    <div ref={rootRef} className={`${s.page} ${inter.className} ${displayFont.variable}`} dir={ar ? "rtl" : "ltr"} lang={lang}>
      {/* Minimal ambient atmospheric background behind the landing page */}
      <div className={s.pageAmbient} aria-hidden="true" />

      <header className={s.nav}>
        <Link href="/" className={s.brand}>
          <AcadionBrandMark size={24} variant="dark" />
          <span>ACADION</span>
        </Link>
        <nav>{links.map(([h, t]) => <a key={h} href={h}>{t}</a>)}</nav>
        <div className={s.actions}>
          <button type="button" onClick={() => setLocale(ar ? "en" : "ar")}>
            {ar ? "EN" : "عربي"}
          </button>
          <Link href="/login">{c.nav.signIn}</Link>
          <Link href="/signup" className={s.btnLight}>{c.nav.requestAccess}</Link>
        </div>
      </header>

      <main className={s.mainLayer}>
        {/* HERO — Grainient background + oversized floating laptop mockup */}
        <section className={s.hero} data-gsap="hero-section">
          <div className={s.heroBg} aria-hidden="true">
            <Grainient
              colors={BRAND_GRAINIENT_COLORS}
              angle={52}
              flow={0.78}
              speed={0.48}
              silk={0.32}
              grainAmount={0.055}
              grainSize={1.15}
              contrast={0.96}
              saturation={0.92}
            />
            <div className={s.heroFade} />
          </div>

          <div className={s.heroContent}>
            <h1 data-gsap="hero-item">{c.hero.title}</h1>
            <p data-gsap="hero-item">{c.hero.subtitle}</p>
            <div className={s.heroCtas} data-gsap="hero-item">
              {cta}
              <Link href="/login" className={s.btnGhost}>{c.nav.signIn}</Link>
            </div>
            <div className={s.heroMockup} data-gsap="hero-laptop">
              <Image
                src="/brand/hero-laptop.webp"
                alt={c.hero.previewAlt}
                width={1800}
                height={1170}
                className={s.heroImg}
                priority
              />
            </div>
          </div>
        </section>

        {/* PROBLEM + STATS */}
        <section className={s.wrap} data-gsap="reveal">
          <div className={s.statement}>
            <Label>{c.problem.label}</Label>
            <h2>{c.problem.statement}</h2>
          </div>
          <div className={s.stats} data-gsap="stagger">
            {stats.map(([t, n]) => (
              <div key={t}><span>{t}</span><strong>{n}</strong></div>
            ))}
          </div>
        </section>

        {/* 3D OBSIDIAN TILES BANNER */}
        <figure className={s.band} data-gsap="reveal">
          <Image
            src="/brand/art-tiles-3d.webp"
            alt=""
            width={1600}
            height={900}
            className={s.bandImg}
          />
        </figure>

        {/* HOW IT WORKS */}
        <section id="how" className={s.wrap}>
          <div className={s.center} data-gsap="reveal">
            <Label>{c.how.label}</Label>
            <h2>{c.how.title}</h2>
          </div>
          <div className={s.artWrap} data-gsap="reveal">
            <Image
              src="/brand/art-signals-3d.webp"
              alt=""
              width={1400}
              height={780}
              className={s.art}
            />
          </div>
          <div className={s.split} data-gsap="reveal">
            <div className={s.list}>
              {c.how.steps.map((x, i) => (
                <button
                  key={x.num}
                  type="button"
                  data-on={i === step}
                  onClick={() => setStep(i)}
                >
                  <small>{x.num}</small><b>{x.title}</b><span>{x.desc}</span>
                </button>
              ))}
            </div>
            <div className={s.glow}>
              <div className={s.glowImgWrap}>
                <Image
                  src={STEP_IMAGES[step] ?? STEP_IMAGES[0]!}
                  alt=""
                  width={900}
                  height={506}
                  className={s.glowImg}
                />
              </div>
              <b>{active.previewTitle}</b>
              <ul>{active.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
            </div>
          </div>
        </section>

        {/* STUDENT CONSTELLATION */}
        <LandingConstellation copy={c.constellation} locale={lang} />

        {/* FEATURES — Orynthiq FLOW / 01..03 interactive mini-UI cards + 3D render cards */}
        <section id="features" className={s.wrap}>
          <div className={s.center} data-gsap="reveal">
            <Label>{c.features.label}</Label>
            <h2>{c.features.title}</h2>
          </div>

          <div className={s.grid3} data-gsap="stagger">
            {/* FLOW / 01 — Supportive Check-In Mockup */}
            <article className={`${s.card} ${s.flowCard}`}>
              <div className={s.flowStage}>
                <div className={s.miniDialog}>
                  <small>{ar ? "إشارة مبكرة" : "Early check-in"}</small>
                  <div className={s.miniMsg}>
                    <span className={s.miniAvatar}><IconUser size={13} /></span>
                    <span>{ar ? "تراجع في مقررين هذا الفصل" : "Missed two Semester 2 labs"}</span>
                  </div>
                  <small style={{ marginTop: 10 }}>{ar ? "رسالة المرشد جاهزة" : "Supportive note ready"}</small>
                  <div className={s.miniReply}>
                    <span className={s.miniSpark}><IconSparkles size={13} /></span>
                    <span>
                      {ar
                        ? "لنراجع خطة الدراسة معاً هذا الأسبوع ونرتّب جلسة دعم."
                        : "Let's meet this week to map out a lighter study plan together."}
                    </span>
                  </div>
                  <div className={s.miniInputBar}>
                    <span>{ar ? "عدّل الرسالة قبل الإرسال..." : "Edit note before sending..."}</span>
                    <span className={s.miniSend}><IconSend size={11} /></span>
                  </div>
                </div>
              </div>
              <small className={s.flowIdx}>FLOW / 01</small>
              <h3>{c.features.items[0]?.title}</h3>
              <p>{c.features.items[0]?.desc}</p>
            </article>

            {/* FLOW / 02 — Advising Pipeline Nodes */}
            <article className={`${s.card} ${s.flowCard}`}>
              <div className={s.flowStage}>
                <div className={s.miniPipeline}>
                  <div className={s.miniNode}>
                    <span className={s.miniPulseDot} />
                    <IconSchool size={18} />
                    <b>{ar ? "تقييم" : "Screened"}</b>
                    <small>{ar ? "أسبوع ٤" : "Week 4"}</small>
                  </div>
                  <span className={s.miniConnector} aria-hidden="true" />
                  <div className={s.miniNode}>
                    <IconFileText size={18} />
                    <b>{ar ? "مراجعة" : "Reviewed"}</b>
                    <small>{ar ? "المرشد" : "Advisor"}</small>
                  </div>
                  <span className={s.miniConnector} aria-hidden="true" />
                  <div className={s.miniNode}>
                    <IconBell size={18} />
                    <b>{ar ? "متابعة" : "Supported"}</b>
                    <small>{ar ? "خطة عمل" : "Action plan"}</small>
                  </div>
                </div>
              </div>
              <small className={s.flowIdx}>FLOW / 02</small>
              <h3>{c.features.items[4]?.title}</h3>
              <p>{c.features.items[4]?.desc}</p>
            </article>

            {/* FLOW / 03 — Report & Plan Approved */}
            <article className={`${s.card} ${s.flowCard}`}>
              <div className={s.flowStage}>
                <div className={s.miniReportCard}>
                  <div className={s.miniCheckCircle}>
                    <IconCheck size={20} />
                  </div>
                  <b>{ar ? "التقرير جاهز للمشاركة" : "Feedback report ready"}</b>
                  <div className={s.miniCheckRow}>
                    <span><IconFileText size={13} /> {ar ? "نسخة الطالب PDF" : "Student A4 PDF"}</span>
                    <IconChevronRight size={13} />
                  </div>
                  <div className={s.miniCheckRow}>
                    <span><IconShieldCheck size={13} /> {ar ? "مراجعة المرشد" : "Advisor reviewed"}</span>
                    <IconChevronRight size={13} />
                  </div>
                  <div className={s.miniCheckRow}>
                    <span><IconSend size={13} /> {ar ? "تأكيد قبل الإرسال" : "Confirm before send"}</span>
                    <IconChevronRight size={13} />
                  </div>
                </div>
              </div>
              <small className={s.flowIdx}>FLOW / 03</small>
              <h3>{c.features.items[3]?.title}</h3>
              <p>{c.features.items[3]?.desc}</p>
            </article>
          </div>

          {/* Second row: 3D Chrome & Glass cards */}
          <div className={s.grid3} style={{ marginTop: -24 }} data-gsap="stagger">
            {[c.features.items[1], c.features.items[2], c.features.items[5]]
              .filter(Boolean)
              .map((f, idx) => (
                <article key={f!.index} className={`${s.card} ${s.tall}`}>
                  <div className={s.cardMedia}>
                    <Image
                      src={
                        [
                          "/brand/card-3d-models.webp",
                          "/brand/card-3d-whatif.webp",
                          "/brand/card-3d-care.webp",
                        ][idx]!
                      }
                      alt=""
                      width={800}
                      height={450}
                      className={s.cardImg}
                    />
                  </div>
                  <small className={s.flowIdx}>FLOW / 0{idx + 4}</small>
                  <h3>{f!.title}</h3>
                  <p>{f!.desc}</p>
                </article>
              ))}
          </div>
        </section>

        {/* ROLES — Orynthiq wide horizontal 3D-object + status-box showcase cards */}
        <section id="roles" className={s.wrap}>
          <div className={s.center} data-gsap="reveal">
            <Label>{c.roles.label}</Label>
            <h2>{c.roles.title}</h2>
          </div>

          <div className={s.roleStack} data-gsap="stagger">
            {c.roles.items.map((r, idx) => (
              <article key={r.key} className={`${s.card} ${s.roleShowcase}`}>
                <div className={s.roleVisual}>
                  <Image
                    src={ROLE_IMAGES[idx] ?? ROLE_IMAGES[0]!}
                    alt=""
                    width={720}
                    height={460}
                    className={s.roleImg}
                  />
                </div>
                <div className={s.roleBody}>
                  <small className={s.flowIdx}>{r.index}</small>
                  <h3>{r.name}</h3>
                  <p>{r.summary}</p>
                  <ul className={s.roleBullets}>
                    {r.capabilities.map((x) => <li key={x}>{x}</li>)}
                  </ul>
                  <div className={s.roleStatusBox}>
                    <small>{ar ? "حالة الصلاحية" : "ACCESS SCOPE"}</small>
                    <div>
                      <span className={s.statusDot} />
                      <span>{roleStatus[idx]}</span>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* RESPONSIBLE USE */}
        <section className={s.wrap}>
          <div data-gsap="reveal">
            <Label>{c.responsible.label}</Label>
            <h2 style={{ marginTop: 12 }}>{c.responsible.title}</h2>
          </div>
          <div className={s.grid3} data-gsap="stagger">
            {c.responsible.pillars.map((p) => (
              <article key={p.title} className={s.card}>
                <h3>{p.title}</h3><p>{p.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* FAQ — Orynthiq 3-column layout (Category sidebar + Accordion + Glass Mobile Preview) */}
        <section id="faq" className={s.wrap}>
          <div data-gsap="reveal">
            <Label>{c.faq.label}</Label>
            <h2 style={{ marginTop: 12 }}>{c.faq.title}</h2>
          </div>

          <div className={s.faq3} data-gsap="reveal">
            <div className={s.faqColLeft}>
              <div className={s.card}>
                <div className={s.faqCatList}>
                  {faqCats.map((cat, idx) => (
                    <button
                      key={cat}
                      type="button"
                      className={s.faqCatBtn}
                      data-on={faqCat === idx ? "true" : "false"}
                      onClick={() => setFaqCat(idx)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <aside className={s.card}>
                <h3>{c.faq.sidebarTitle}</h3>
                <p>{c.faq.sidebarBody}</p>
                {cta}
              </aside>
            </div>

            <div className={s.faqColMid}>
              {c.faq.items.map((q, i) => (
                <div key={q.q} className={s.q}>
                  <button
                    type="button"
                    aria-expanded={faq === i}
                    onClick={() => setFaq(faq === i ? -1 : i)}
                  >
                    <span>{q.q}</span>
                    <IconChevronDown
                      size={18}
                      aria-hidden="true"
                      style={{
                        flexShrink: 0,
                        transform: faq === i ? "rotate(180deg)" : "rotate(0deg)",
                        transition: "transform .18s ease",
                      }}
                    />
                  </button>
                  {faq === i && <p>{q.a}</p>}
                </div>
              ))}
            </div>

            <aside className={s.faqPhoneCard}>
              <div className={s.phoneTop}>
                <span className={s.phoneBrand}>
                  <AcadionBrandMark size={18} variant="dark" />
                  <b>ACADION</b>
                </span>
                <span className={s.phoneBadge}>{ar ? "اليوم" : "Today"}</span>
              </div>
              <div className={s.phoneHeading}>
                <b>{ar ? "لوحة الإرشاد" : "Advising Overview"}</b>
                <small>{ar ? "رصد مبكر ودعم إنساني" : "Early-warning student support"}</small>
              </div>
              <div className={s.phoneGlowTile}>
                <small>{ar ? "ملخص الأسبوع" : "Insights"}</small>
                <b>
                  {ar
                    ? "طلاب السنة الأولى في متابعة واضحة."
                    : "Your advising cohort is moving forward."}
                </b>
              </div>
              <div className={s.phoneRows}>
                <div className={s.phoneRow}>
                  <IconFileText size={14} />
                  <span>{ar ? "تقرير PDF جاهز للطالب" : "Student PDF report ready"}</span>
                </div>
                <div className={s.phoneRow}>
                  <IconCheck size={14} />
                  <span>{ar ? "تم تأكيد جلسة الإرشاد" : "Advisor check-in scheduled"}</span>
                </div>
                <div className={s.phoneRow}>
                  <IconShieldCheck size={14} />
                  <span>{ar ? "صلاحيات الدور مفعّلة" : "Role permissions active"}</span>
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className={`${s.wrap} ${s.center}`}>
          <Label>{c.cta.eyebrow}</Label>
          <h2>{c.cta.title}</h2>
          <div className={s.heroCtas}>
            {cta}
            <Link href="/login" className={s.btnGhost}>{c.nav.signIn}</Link>
          </div>
        </section>
      </main>

      {/* DRAMATIC GIANT FOOTER WITH LOGO + DARK DUNE WAVE BACKDROP */}
      <footer className={s.footer} data-gsap="footer">
        <div className={s.footerWave} aria-hidden="true" />
        <div className={s.footerInner}>
          <nav>{links.map(([h, t]) => <a key={h} href={h}>{t}</a>)}</nav>
          <div className={s.giantWrap} dir="ltr" data-gsap="footer-giant">
            <Image
              src="/brand/footer-dots-logo.png"
              alt="ACADION logo"
              width={260}
              height={260}
              className={s.giantLogo}
            />
            <span className={s.giant}>ACADION</span>
          </div>
          <small>{c.footer.note} · © {new Date().getFullYear()} {c.footer.copyright}</small>
        </div>
      </footer>
    </div>
  );
}
