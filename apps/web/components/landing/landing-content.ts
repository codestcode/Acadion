export type LandingLocale = "en" | "ar";

export interface HowStep {
  num: string;
  title: string;
  desc: string;
  previewBadge: string;
  previewTitle: string;
  bullets: string[];
}

export interface FeatureItem {
  index: string;
  key: "screening" | "models" | "whatif" | "reports" | "cases" | "portal";
  title: string;
  desc: string;
}

export interface RoleItem {
  index: string;
  key: "admin" | "professor" | "student";
  name: string;
  summary: string;
  capabilities: string[];
}

export interface FaqEntry {
  q: string;
  a: string;
}

export interface LandingCopy {
  nav: {
    howItWorks: string;
    features: string;
    roles: string;
    faq: string;
    signIn: string;
    requestAccess: string;
    menuLabel: string;
    lightMode: string;
    darkMode: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
    requestAccess: string;
    signIn: string;
    demoBadge: string;
    previewAlt: string;
  };
  problem: {
    label: string;
    statement: string;
    points: { title: string; body: string }[];
  };
  how: {
    label: string;
    title: string;
    lead: string;
    steps: HowStep[];
  };
  constellation: {
    label: string;
    title: string;
    lead: string;
    demoBadge: string;
    filterAll: string;
    filterHigh: string;
    filterMedium: string;
    filterLow: string;
    tierHigh: string;
    tierMedium: string;
    tierLow: string;
    selectedNote: string;
    semesterLabel: string;
    demoDisclaimer: string;
  };
  features: {
    label: string;
    title: string;
    lead: string;
    items: FeatureItem[];
  };
  roles: {
    label: string;
    title: string;
    lead: string;
    items: RoleItem[];
  };
  responsible: {
    label: string;
    title: string;
    lead: string;
    pillars: { title: string; body: string }[];
  };
  faq: {
    label: string;
    title: string;
    sidebarTitle: string;
    sidebarBody: string;
    sidebarCta: string;
    items: FaqEntry[];
  };
  cta: {
    eyebrow: string;
    title: string;
    subtitle: string;
    requestAccess: string;
    signIn: string;
  };
  footer: {
    note: string;
    copyright: string;
  };
}

export const LANDING_COPY: Record<LandingLocale, LandingCopy> = {
  en: {
    nav: {
      howItWorks: "How it works",
      features: "Features",
      roles: "Roles",
      faq: "FAQ",
      signIn: "Sign in",
      requestAccess: "Request access",
      menuLabel: "Toggle menu",
      lightMode: "Switch to light mode",
      darkMode: "Switch to dark mode",
    },
    hero: {
      eyebrow: "First-Year Student Retention",
      title: "Notice early. Help in time.",
      subtitle:
        "Acadion helps universities find first-year students who may need support.",
      requestAccess: "Request access",
      signIn: "Sign in",
      demoBadge: "Demo data",
      previewAlt: "ACADION cohort overview dashboard displaying demo student data",
    },
    problem: {
      label: "01 / The Challenge",
      statement:
        "Students rarely leave university overnight. Most struggle quietly for weeks before anyone notices.",
      points: [
        {
          title: "Signals stay scattered",
          body: "Course pass rates, tuition status, and semester grades live in separate spreadsheets until after exams.",
        },
        {
          title: "Advisors have limited time",
          body: "Without a clear priority view, professors spend hours hunting for who needs a check-in this week.",
        },
        {
          title: "Support arrives too late",
          body: "By the time a formal academic warning is issued, many first-year students have already disengaged.",
        },
      ],
    },
    how: {
      label: "02 / How It Works",
      title: "Four calm steps from record to conversation.",
      lead: "Designed around real advising workflows so every prediction leads to thoughtful human follow-up.",
      steps: [
        {
          num: "01",
          title: "Add student data",
          desc: "Upload a cohort CSV or enter an individual student's academic record in minutes.",
          previewBadge: "Step 01 · Intake",
          previewTitle: "Structured academic records",
          bullets: [
            "Batch CSV screening with built-in data quality validation.",
            "Single-student prediction form for quick advising checks.",
            "Works alongside your existing university records.",
          ],
        },
        {
          num: "02",
          title: "The model estimates risk",
          desc: "Verified models score each student and highlight the plain-language factors behind the estimate.",
          previewBadge: "Step 02 · Estimation",
          previewTitle: "Transparent risk tiers & drivers",
          bullets: [
            "Clear Low, Medium, and High risk tiers without black-box jargon.",
            "Top contributing academic and financial factors explained in plain words.",
            "Admins choose the active verified model for the whole campus.",
          ],
        },
        {
          num: "03",
          title: "The advisor reviews",
          desc: "Professors inspect their assigned students, run what-if scenarios, and prioritize outreach.",
          previewBadge: "Step 03 · Review",
          previewTitle: "Human judgment stays in charge",
          bullets: [
            "Test what-if changes (such as passing one more course) before meeting.",
            "Track cases through New, Contacted, In Progress, and Resolved.",
            "Generate dedicated Advisor and Student A4 PDF reports.",
          ],
        },
        {
          num: "04",
          title: "Advisor and student follow up",
          desc: "Students receive a supportive action plan, book a meeting, and track weekly progress together.",
          previewBadge: "Step 04 · Follow-up",
          previewTitle: "Supportive, practical next steps",
          bullets: [
            "Students never see raw risk percentages or internal notes.",
            "Confirm-before-send email previews with attached A4 PDFs.",
            "Built-in student portal for goals, checklists, and meeting booking.",
          ],
        },
      ],
    },
    constellation: {
      label: "03 / Student Constellation",
      title: "See an entire first-year cohort at a glance.",
      lead: "Each dot represents one screened student, grouped by degree program and colored by risk tier. Select any dot to inspect its summary.",
      demoBadge: "Demo data",
      filterAll: "All students",
      filterHigh: "High risk",
      filterMedium: "Medium risk",
      filterLow: "Low risk",
      tierHigh: "High risk",
      tierMedium: "Medium risk",
      tierLow: "Low risk",
      selectedNote: "Suggested action",
      semesterLabel: "Semester 2 pass rate",
      demoDisclaimer:
        "Illustrative demo records only — no real student identities are shown.",
    },
    features: {
      label: "04 / Features",
      title: "Everything built and working in Acadion today.",
      lead: "Focused tools for university advising teams — nothing speculative or bolted on.",
      items: [
        {
          index: "01",
          key: "screening",
          title: "Single & batch screening",
          desc: "Evaluate an individual student on the spot or upload a cohort CSV to score an entire incoming class.",
        },
        {
          index: "02",
          key: "models",
          title: "Selectable verified models",
          desc: "Administrators can switch between All-Students and Confirmed-Outcomes models and view real evaluation metrics.",
        },
        {
          index: "03",
          key: "whatif",
          title: "What-if scenario simulator",
          desc: "Adjust course approvals, grades, or tuition status to see how targeted support shifts a student's outlook.",
        },
        {
          index: "04",
          key: "reports",
          title: "Arabic & English A4 PDF reports",
          desc: "Generate a supportive Student PDF and a full Advisor PDF in English or Arabic RTL, with confirm-before-send email.",
        },
        {
          index: "05",
          key: "cases",
          title: "Advising cases & follow-up",
          desc: "Open cases, log notes, set follow-up dates, and track progress across cohorts with full audit history.",
        },
        {
          index: "06",
          key: "portal",
          title: "Student progress portal",
          desc: "Students view their own courses, advisor checklists, study goals, and book advising meetings in one calm space.",
        },
      ],
    },
    roles: {
      label: "05 / Roles & Permissions",
      title: "Clear boundaries for every role on campus.",
      lead: "Every permission is enforced on the FastAPI backend — not just by hiding buttons in the interface.",
      items: [
        {
          index: "01 / ADMIN",
          key: "admin",
          name: "Administrator",
          summary: "Full institutional oversight, model governance, and account control.",
          capabilities: [
            "Approve access requests and manage user roles",
            "Assign students to professors individually or in bulk",
            "Select the active prediction model and review audit logs",
            "Monitor cohort trends and advisor workload balance",
          ],
        },
        {
          index: "02 / PROFESSOR",
          key: "professor",
          name: "Professor (Advisor)",
          summary: "Focused workspace scoped strictly to their assigned students.",
          capabilities: [
            "Run predictions and what-if scenarios for assigned students",
            "Manage advising cases, notes, and follow-up reminders",
            "Download and send supportive PDF reports after preview",
            "No access to unassigned students or model internals",
          ],
        },
        {
          index: "03 / STUDENT",
          key: "student",
          name: "Student",
          summary: "Supportive view of their own academic record and weekly next steps.",
          capabilities: [
            "View own courses, grades, and supportive PDF feedback",
            "Follow advisor recommendations as a weekly checklist",
            "Book meetings and message their assigned advisor",
            "Never sees raw risk percentages, models, or other students",
          ],
        },
      ],
    },
    responsible: {
      label: "06 / Responsible Use",
      title: "Designed to support people, never to label them.",
      lead: "Academic early warning only works when students and faculty can trust how predictions are used.",
      pillars: [
        {
          title: "Human judgment comes first",
          body: "Every prediction is an advisory signal for a professor to review in context — never an automated decision.",
        },
        {
          title: "No automatic penalties",
          body: "Acadion does not trigger academic probation, holds, or disciplinary actions. Its only purpose is timely support.",
        },
        {
          title: "Role-scoped access & audit trail",
          body: "Each user sees only the records their role permits, and every report send or role change is recorded in the audit log.",
        },
      ],
    },
    faq: {
      label: "07 / FAQ",
      title: "Honest answers to common questions.",
      sidebarTitle: "Need a closer look?",
      sidebarBody:
        "Request an account to explore the workspace with your university team, or sign in if you already have access.",
      sidebarCta: "Request access",
      items: [
        {
          q: "Does Acadion decide whether a student will drop out?",
          a: "No. Acadion estimates dropout risk from academic and enrollment records so advisors know who may benefit from an early conversation. Professors always make the advising decision.",
        },
        {
          q: "What do students see when they sign in?",
          a: "Students only see their own courses, supportive feedback, weekly advisor checklists, and meeting booking. They never see raw dropout percentages, model names, internal advisor notes, or other students.",
        },
        {
          q: "How are student records protected?",
          a: "Permissions are enforced directly in the FastAPI backend. Professors only access students assigned to them, students only access their own linked record, and sensitive actions are audit-logged.",
        },
        {
          q: "Does Acadion work fully in Arabic?",
          a: "Yes. The entire interface switches between English and Modern Standard Arabic with full RTL layout, and both Student and Advisor A4 PDF reports generate cleanly in Arabic or English.",
        },
        {
          q: "How do faculty or staff get an account?",
          a: "Use the Request access page with your university email. New accounts start in a pending state with no data access until a university administrator reviews and assigns the appropriate role.",
        },
      ],
    },
    cta: {
      eyebrow: "Ready when your advising team is",
      title: "Notice early. Help in time.",
      subtitle:
        "Give professors a clearer view of who needs support this week — and give first-year students a calmer path forward.",
      requestAccess: "Request access",
      signIn: "Sign in",
    },
    footer: {
      note: "ACADION — Predictive insights support human academic judgment and are never used for automatic penalties.",
      copyright: "ACADION University Retention Platform",
    },
  },
  ar: {
    nav: {
      howItWorks: "كيف يعمل",
      features: "المزايا",
      roles: "الصلاحيات",
      faq: "الأسئلة الشائعة",
      signIn: "تسجيل الدخول",
      requestAccess: "اطلب صلاحية الوصول",
      menuLabel: "فتح القائمة",
      lightMode: "التبديل إلى الوضع الفاتح",
      darkMode: "التبديل إلى الوضع الداكن",
    },
    hero: {
      eyebrow: "دعم استمرارية طلاب السنة الأولى",
      title: "انتبه مبكراً. ساعد في الوقت المناسب.",
      subtitle:
        "تساعد منصة أكاديون الجامعات على اكتشاف طلاب السنة الأولى الذين قد يحتاجون إلى دعم مبكر.",
      requestAccess: "اطلب صلاحية الوصول",
      signIn: "تسجيل الدخول",
      demoBadge: "بيانات تجريبية",
      previewAlt: "لقطة من لوحة متابعة الدفعة في أكاديون باستخدام بيانات تجريبية",
    },
    problem: {
      label: "٠١ / التحدّي",
      statement:
        "نادراً ما يترك الطالب الجامعة فجأة؛ غالباً ما يواجه صعوبات صامتة لأسابيع قبل أن ينتبه أحد.",
      points: [
        {
          title: "المؤشرات مبعثرة",
          body: "نسب النجاح في المواد وحالة الرسوم والدرجات الفصلية تبقى متفرقة في جداول منفصلة حتى بعد الاختبارات.",
        },
        {
          title: "وقت المرشد الأكاديمي محدود",
          body: "من دون ترتيب واضح للأولويات، يقضي الأساتذة ساعات في البحث عمّن يحتاج إلى متابعة هذا الأسبوع.",
        },
        {
          title: "الدعم يصل متأخراً",
          body: "عند صدور الإنذار الأكاديمي الرسمي، يكون كثير من طلاب السنة الأولى قد فقدوا ارتباطهم بالدراسة فعلياً.",
        },
      ],
    },
    how: {
      label: "٠٢ / كيف يعمل",
      title: "أربع خطوات هادئة من السجل الأكاديمي إلى جلسة الدعم.",
      lead: "مصممة لتلائم عمل الإرشاد الجامعي الفعلي، بحيث يقود كل مؤشر إلى متابعة إنسانية مدروسة.",
      steps: [
        {
          num: "٠١",
          title: "إدخال بيانات الطلاب",
          desc: "ارفع ملف CSV للدفعة كاملة أو أدخل سجل طالب واحد خلال دقائق.",
          previewBadge: "الخطوة ٠١ · الإدخال",
          previewTitle: "سجلات أكاديمية منظّمة",
          bullets: [
            "فحص دفعة كاملة عبر ملف CSV مع التحقق من جودة البيانات.",
            "نموذج تقييم فردي سريع أثناء جلسات الإرشاد.",
            "يعمل بسهولة إلى جانب سجلات الجامعة الحالية.",
          ],
        },
        {
          num: "٠٢",
          title: "تقدير احتمال ترك الدراسة",
          desc: "تقيّم النماذج المعتمدة كل طالب وتوضح العوامل الرئيسية بلغة واضحة وبسيطة.",
          previewBadge: "الخطوة ٠٢ · التقدير",
          previewTitle: "مستويات خطورة واضحة وعوامل مفهومة",
          bullets: [
            "تصنيف واضح: خطر منخفض أو متوسط أو مرتفع من دون مصطلحات معقدة.",
            "شرح أبرز العوامل الدراسية والمالية بعبارات يفهمها المرشد.",
            "مدير النظام يختار النموذج المعتمد للجامعة بالكامل.",
          ],
        },
        {
          num: "٠٣",
          title: "مراجعة المرشد الأكاديمي",
          desc: "يراجع الأستاذ طلابه المسندين إليه، ويجرّب سيناريوهات بديلة، ويرتّب أولويات التواصل.",
          previewBadge: "الخطوة ٠٣ · المراجعة",
          previewTitle: "القرار دائماً بيد المرشد",
          bullets: [
            "جرّب سيناريو افتراضي (مثل اجتياز مادة إضافية) قبل لقاء الطالب.",
            "متابعة حالات المتابعة عبر مراحل: جديدة، تم التواصل، قيد المتابعة، تم الحل.",
            "إصدار تقارير PDF مخصصة لكل من المرشد والطالب.",
          ],
        },
        {
          num: "٠٤",
          title: "المتابعة المشتركة مع الطالب",
          desc: "يتلقى الطالب خطة عمل داعمة، ويحجز جلسة إرشاد، ويتابع تقدمه الأسبوعي مع مرشده.",
          previewBadge: "الخطوة ٠٤ · المتابعة",
          previewTitle: "خطوات عملية وداعمة",
          bullets: [
            "لا يرى الطالب نسب الخطر الخام ولا الملاحظات الداخلية.",
            "معاينة البريد الإلكتروني وتأكيده قبل الإرسال مع ملف PDF مرفق.",
            "بوابة خاصة بالطالب للأهداف وقائمة المهام الأسبوعية وحجز المواعيد.",
          ],
        },
      ],
    },
    constellation: {
      label: "٠٣ / خريطة طلاب الدفعة",
      title: "نظرة شاملة على دفعة السنة الأولى في مكان واحد.",
      lead: "كل نقطة تمثّل طالباً تم تقييمه، موزّعين حسب التخصص وملوّنين حسب مستوى الخطورة. اضغط على أي نقطة لمعاينة ملخصها.",
      demoBadge: "بيانات تجريبية",
      filterAll: "جميع الطلاب",
      filterHigh: "خطر مرتفع",
      filterMedium: "خطر متوسط",
      filterLow: "خطر منخفض",
      tierHigh: "خطر مرتفع",
      tierMedium: "خطر متوسط",
      tierLow: "خطر منخفض",
      selectedNote: "الخطوة المقترحة",
      semesterLabel: "نسبة النجاح في الفصل الثاني",
      demoDisclaimer: "سجلات تجريبية للتوضيح فقط — لا توجد بيانات لطلاب حقيقيين هنا.",
    },
    features: {
      label: "٠٤ / المزايا",
      title: "كل ما يعمل فعلياً داخل منصة أكاديون اليوم.",
      lead: "أدوات عملية وواضحة لفرق الإرشاد الجامعي — من دون وعود غير مطبّقة.",
      items: [
        {
          index: "٠١",
          key: "screening",
          title: "تقييم فردي وفحص للدفعات",
          desc: "قيّم حالة طالب واحد فوراً أو ارفع ملف CSV لتقييم دفعة كاملة من طلاب السنة الأولى.",
        },
        {
          index: "٠٢",
          key: "models",
          title: "نماذج معتمدة قابلة للاختيار",
          desc: "يستطيع مدير النظام التبديل بين نماذج جميع الطلاب ونماذج النتائج المؤكدة مع عرض مقاييس التقييم الفعلية.",
        },
        {
          index: "٠٣",
          key: "whatif",
          title: "جرّب سيناريو افتراضي",
          desc: "عدّل عدد المواد المجتازة أو الدرجات أو حالة الرسوم لترى كيف يتحسّن مسار الطالب مع الدعم المناسب.",
        },
        {
          index: "٠٤",
          key: "reports",
          title: "تقارير PDF بالعربية والإنجليزية",
          desc: "أنشئ تقريراً داعماً للطالب وتقريراً شاملاً للمرشد بصيغة A4 مع دعم كامل للعربية وإرسال مؤكد بالبريد.",
        },
        {
          index: "٠٥",
          key: "cases",
          title: "حالات المتابعة والملاحظات",
          desc: "افتح حالات المتابعة وسجّل الملاحظات ومواعيد المتابعة مع سجل تدقيق كامل لكل إجراء.",
        },
        {
          index: "٠٦",
          key: "portal",
          title: "بوابة متابعة الطالب",
          desc: "يطلع الطالب على مواده وتوصيات مرشده كقائمة مهام أسبوعية ويحجز جلسة إرشاد بسهولة.",
        },
      ],
    },
    roles: {
      label: "٠٥ / الأدوار والصلاحيات",
      title: "صلاحيات واضحة ومحددة لكل دور في الجامعة.",
      lead: "كل صلاحية مُطبّقة ومحمية في الخادم الخلفي، وليس فقط بإخفاء الأزرار في الواجهة.",
      items: [
        {
          index: "٠١ / مدير النظام",
          key: "admin",
          name: "مدير النظام",
          summary: "إشراف مؤسسي كامل وإدارة الحسابات والنماذج المعتمدة.",
          capabilities: [
            "مراجعة طلبات الوصول وإدارة الحسابات والأدوار",
            "إسناد الطلاب إلى المرشدين الأكاديميين فردياً أو جماعياً",
            "اختيار النموذج النشط ومراجعة سجل التدقيق",
            "متابعة مؤشرات الدفعة وتوزيع أعباء الإرشاد",
          ],
        },
        {
          index: "٠٢ / المرشد الأكاديمي",
          key: "professor",
          name: "المرشد الأكاديمي (الأستاذ)",
          summary: "مساحة عمل مركّزة تقتصر على الطلاب المسندين إليه فقط.",
          capabilities: [
            "تشغيل التقييم وتجربة السيناريوهات لطلابه المسندين فقط",
            "إدارة حالات المتابعة والملاحظات وتذكيرات المواعيد",
            "تحميل وإرسال تقارير PDF الداعمة بعد المعاينة",
            "لا صلاحية للوصول إلى طلاب غير مسندين أو إعدادات النماذج",
          ],
        },
        {
          index: "٠٣ / الطالب",
          key: "student",
          name: "الطالب",
          summary: "عرض داعم وواضح لسجله الدراسي وخطواته الأسبوعية فقط.",
          capabilities: [
            "استعراض مواده ودرجاته وتقريره الداعم بصيغة PDF",
            "متابعة توصيات المرشد الأكاديمي كقائمة مهام أسبوعية",
            "حجز جلسة إرشاد ومراسلة مرشده الأكاديمي",
            "لا يرى نسب الخطر الخام ولا النماذج ولا بيانات أي طالب آخر",
          ],
        },
      ],
    },
    responsible: {
      label: "٠٦ / الاستخدام المسؤول",
      title: "صُممت لدعم الطلاب، لا لوصمهم أو معاقبتهم.",
      lead: "نجاح الإنذار المبكر يعتمد على ثقة الطلاب والأساتذة بكيفية استخدام المؤشرات.",
      pillars: [
        {
          title: "التقدير الإنساني أولاً",
          body: "كل تقييم هو مؤشر إرشادي يراجعه الأستاذ في سياقه الكامل، وليس قراراً آلياً.",
        },
        {
          title: "لا عقوبات تلقائية",
          body: "لا تُصدر أكاديون إنذارات تأديبية أو إيقافاً للتسجيل؛ هدفها الوحيد هو تقديم الدعم في الوقت المناسب.",
        },
        {
          title: "صلاحيات محددة وسجل تدقيق",
          body: "كل مستخدم يرى البيانات المصرح بها لدوره فقط، مع تسجيل كل عملية إرسال تقرير أو تعديل صلاحية.",
        },
      ],
    },
    faq: {
      label: "٠٧ / الأسئلة الشائعة",
      title: "إجابات صريحة على أكثر الأسئلة شيوعاً.",
      sidebarTitle: "هل ترغب في تجربة المنصة؟",
      sidebarBody:
        "اطلب صلاحية الوصول لاستكشاف مساحة العمل مع فريق جامعتك، أو سجّل الدخول إذا كان لديك حساب.",
      sidebarCta: "اطلب صلاحية الوصول",
      items: [
        {
          q: "هل تقرر أكاديون إن كان الطالب سيترك الدراسة؟",
          a: "لا. تقدّر أكاديون احتمال ترك الدراسة من السجلات الأكاديمية لمساعدة المرشدين على معرفة من قد يحتاج إلى تواصل مبكر، ويبقى القرار الإرشادي دائماً بيد الأستاذ.",
        },
        {
          q: "ماذا يرى الطالب عند تسجيل الدخول؟",
          a: "يرى الطالب مواده وتقريره الداعم وقائمة المهام الأسبوعية وحجز المواعيد فقط. لا يرى نسب الخطر الخام ولا أسماء النماذج ولا ملاحظات المرشد الداخلية ولا بيانات طلاب آخرين.",
        },
        {
          q: "كيف تُحمى بيانات الطلاب؟",
          a: "تُفرض الصلاحيات مباشرة في الخادم الخلفي؛ لا يصل المرشد إلا إلى طلابه المسندين، ولا يصل الطالب إلا إلى سجله المرتبط بحسابه، وتُوثّق الإجراءات الحساسة في سجل التدقيق.",
        },
        {
          q: "هل تعمل المنصة بالكامل باللغة العربية؟",
          a: "نعم. تنتقل الواجهة بالكامل بين العربية والإنجليزية مع اتجاه RTL كامل، وتُصدر تقارير PDF الخاصة بالطالب والمرشد بعربية سليمة ومنسّقة.",
        },
        {
          q: "كيف يحصل أعضاء هيئة التدريس أو الموظفون على حساب؟",
          a: "عبر صفحة «اطلب صلاحية الوصول» باستخدام البريد الجامعي. يبدأ الحساب في حالة انتظار من دون أي صلاحية بيانات حتى يراجعه مدير النظام ويحدد دوره.",
        },
      ],
    },
    cta: {
      eyebrow: "جاهزة عندما يكون فريق الإرشاد جاهزاً",
      title: "انتبه مبكراً. ساعد في الوقت المناسب.",
      subtitle:
        "امنح المرشدين الأكاديميين رؤية أوضح عمّن يحتاج إلى دعم هذا الأسبوع، وامنح طلاب السنة الأولى مساراً أهدأ نحو النجاح.",
      requestAccess: "اطلب صلاحية الوصول",
      signIn: "تسجيل الدخول",
    },
    footer: {
      note: "أكاديون — المؤشرات التنبؤية تدعم قرار المرشد الأكاديمي ولا تُستخدم أبداً لفرض عقوبات تلقائية.",
      copyright: "منصة أكاديون لاستمرارية الطلاب الجامعيين",
    },
  },
};
