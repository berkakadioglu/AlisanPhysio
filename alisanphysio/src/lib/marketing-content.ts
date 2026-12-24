import { BRAND } from "@/lib/brand";
import type { Lang } from "@/lib/i18n";

export type Localized<T> = Readonly<Record<Lang, T>>;

export function marketingText<
  const T extends Readonly<Record<Lang, unknown>>,
  L extends Lang,
>(lang: L, value: T): T[L] {
  return value[lang];
}

export function marketingTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return Object.entries(values).reduce(
    (result, [key, value]) =>
      result.replace(new RegExp(`\\{${key}\\}`, "g"), String(value)),
    template,
  );
}

export { pageTitle } from "@/lib/brand";

/** "CAD 120": prices are written with the currency code, never a symbol. */
export function priceLabel(price: { amount: number; currency: string }): string {
  return `${price.currency} ${price.amount}`;
}

/**
 * The plan section's "See a sample program" link: the public sample's private
 * link (/p/<token>), or null while no sample is chosen (no link renders).
 */
export function sampleProgramHref(token: string): string | null {
  const clean = token.trim();
  return clean === "" ? null : `/p/${encodeURIComponent(clean)}`;
}

/** Whether a localized value has text in both languages. */
export function hasText(value: Localized<string>): boolean {
  return value.en.trim() !== "" && value.tr.trim() !== "";
}

/**
 * The questions the home page shows: not pending, and answered in both
 * languages (an answer Alişan has not written yet never renders as a blank).
 */
export function visibleFaqItems<T extends { answer: Localized<string>; pending: boolean }>(
  items: readonly T[],
): T[] {
  return items.filter((item) => !item.pending && hasText(item.answer));
}

/**
 * Single source of truth for the public marketing experience.
 *
 * All biography, credentials, statistics, pricing and asset paths
 * live here so the marketing components remain structural and copy-free.
 * Public copy rules: no em dashes (en dashes only in number ranges), and
 * Turkish speaks to the visitor as "sen".
 */
export const MARKETING = {
  brand: BRAND,
  locale: {
    en: "en-CA",
    tr: "tr-TR",
  },
  metadata: {
    // The home page title is exactly the brand.
    homeTitle: { en: BRAND.name, tr: BRAND.name },
    homeDescription: {
      en: "Online coaching from a physiotherapist and personal trainer. A personal plan on your phone, updated every month. Start with a free 30-minute call.",
      tr: "Fizyoterapist ve kişisel antrenörden online koçluk. Telefonunda sana özel, her ay yenilenen bir plan. Ücretsiz 30 dakikalık görüşmeyle başla.",
    },
  },
  nav: {
    primaryLabel: { en: "Primary navigation", tr: "Ana navigasyon" },
    skipLabel: { en: "Skip to main content", tr: "Ana içeriğe geç" },
    languageLabel: { en: "Choose language", tr: "Dil seç" },
    menuLabel: { en: "Open navigation menu", tr: "Navigasyon menüsünü aç" },
    closeMenuLabel: { en: "Close navigation menu", tr: "Navigasyon menüsünü kapat" },
    // In the phone's menu, where the header has only an icon.
    themeText: { en: "Light or dark", tr: "Açık veya koyu" },
    // `label` in the header, `title` and `line` in the phone's menu; {price} is the pricing config's ("CAD 120").
    links: [
      {
        href: "/#month",
        label: { en: "Your month", tr: "Bir ayın" },
        title: { en: "Your month with Alişan", tr: "Alişan'la bir ayın" },
        line: { en: "How it works, in three steps", tr: "Üç adımda nasıl işliyor" },
      },
      {
        href: "/#coach",
        label: { en: "Your coach", tr: "Koçun" },
        title: { en: "Your coach", tr: "Koçun" },
        line: { en: "Who writes your program", tr: "Programını kim yazıyor" },
      },
      {
        href: "/#plans",
        label: { en: "Plan", tr: "Plan" },
        title: { en: "Plan and price", tr: "Plan ve fiyat" },
        line: { en: "{price} a month, first call free", tr: "Aylık {price}, ilk görüşme ücretsiz" },
      },
      {
        href: "/#faq",
        label: { en: "Questions", tr: "Sorular" },
        title: { en: "Questions", tr: "Sorular" },
        line: { en: "Gym, injuries, time zones", tr: "Salon, sakatlık, saat farkı" },
      },
    ],
    book: { href: "/#book", label: { en: "Book a call", tr: "Görüşme al" } },
    portal: {
      // The khaki pill: signed out it opens the sign-in panel.
      client: { en: "My program", tr: "Programım" },
      staff: { en: "Staff area", tr: "Yönetim" },
    },
    // The card on top of the phone's menu.
    menuCard: {
      question: { en: "Already training with Alişan?", tr: "Alişan'la çalışıyor musun?" },
      open: { en: "Open my program", tr: "Programımı aç" },
      staff: { en: "You're signed in", tr: "Giriş yaptın" },
    },
    whatsApp: { en: "Write to Alişan", tr: "Alişan'a yaz" },
    signIn: {
      title: { en: "Open your program", tr: "Programını aç" },
      text: {
        en: "Your username and password are in Alişan's WhatsApp message.",
        tr: "Kullanıcı adın ve şifren Alişan'ın WhatsApp mesajında.",
      },
      notYet: { en: "Not a client yet?", tr: "Henüz danışan değil misin?" },
      book: { en: "Book a free call", tr: "Ücretsiz görüşme al" },
    },
    // Under the button of the bar at the foot of the phone.
    callBarNote: { en: "then {price} a month, if you continue", tr: "devam edersen aylık {price}" },
  },
  // A signed-in client on the public site sees their program first (lib/site-program.ts).
  program: {
    hi: { en: "Hi {name}, your {month} program is ready", tr: "Selam {name}, {month} programın hazır" },
    ready: { en: "Your {month} program is ready", tr: "{month} programın hazır" },
    yours: { en: "Your {month} program", tr: "{month} programın" },
    days: { en: "{n} days", tr: "{n} gün" },
    day: { en: "{n} day", tr: "{n} gün" },
    last: { en: "last trained on {day}", tr: "son antrenman {day}" },
    lastYesterday: { en: "last trained yesterday", tr: "son antrenman dün" },
    lastToday: { en: "trained today", tr: "bugün çalıştın" },
    half: { en: "{day}, {n} of {total} done", tr: "{day}, {n}/{total} tamam" },
    started: { en: "Started {n} min ago", tr: "{n} dakika önce başladın" },
    startedHours: { en: "Started {n} h ago", tr: "{n} saat önce başladın" },
    startedNow: { en: "Started just now", tr: "Az önce başladın" },
    open: { en: "Open", tr: "Aç" },
    carryOn: { en: "Carry on", tr: "Devam et" },
    openMonth: { en: "Open my {month} program", tr: "{month} programımı aç" },
    // Alişan writes the day's name himself: no Turkish ending can be put on it.
    carryOnWith: { en: "Carry on with {day}", tr: "Devam et: {day}" },
    // Nothing is written for them yet.
    none: { en: "Open my program", tr: "Programımı aç" },
    noneTitle: { en: "Your program", tr: "Programın" },
  },
  // Staff see the page as visitors do, with what waits for them on top (lib/site-staff.ts).
  staff: {
    hi: { en: "Hi {name}", tr: "Selam {name}" },
    hiNobody: { en: "Hi", tr: "Selam" },
    waits: { en: "What waits for you today", tr: "Bugün seni bekleyenler" },
    nothing: { en: "Nothing is waiting", tr: "Bekleyen bir şey yok" },
    toWrite: { en: "to write for {month}", tr: "{month} programı yazılacak" },
    pain: { en: "new pain reports", tr: "yeni ağrı bildirimi" },
    painOne: { en: "new pain report", tr: "yeni ağrı bildirimi" },
    calls: { en: "upcoming calls", tr: "yaklaşan görüşme" },
    callOne: { en: "upcoming call", tr: "yaklaşan görüşme" },
    open: { en: "Open the staff area", tr: "Yönetimi aç" },
    own: { en: "My own program", tr: "Kendi programım" },
  },
  hero: {
    // YouTube id (unlisted) of the full intro video: it takes the panel next to
    // Alişan's name (#coach) and plays there, with sound. Without it: his portrait
    // (coach.portrait), and without that the mark.
    videoId: "",
    // Optional 6–8 s muted loop before the tap, in /public/media (mp4/webm, ≤ 2 MB), e.g. "/media/intro-loop.mp4".
    previewLoop: "",
    poster: "/media/introduction-film-poster.svg",
    caption: { en: "Meet Alişan", tr: "Alişan'la tanış" },
    playLabel: { en: "Play the intro video, with sound", tr: "Tanıtım videosunu sesli oynat" },
    videoTitle: { en: "Meet Alişan: the intro video", tr: "Alişan'la tanış: tanıtım videosu" },
    // Two sentences, each on its own line.
    headline: {
      en: ["Get stronger.", "Coached by a physiotherapist."],
      tr: ["Daha güçlü ol.", "Fizyoterapist koçluğunda."],
    },
    lead: {
      en: "Alişan writes your program every month. You open it on your phone and train.",
      tr: "Alişan her ay senin programını yazıyor. Sen telefonundan açıp çalışıyorsun.",
    },
    // Two facts side by side; the amount of the second is the pricing config's ("CAD 120").
    free: { en: "Free", tr: "Ücretsiz" },
    freeNote: { en: "your first call", tr: "ilk görüşmen" },
    priceNote: { en: "a month, if you continue", tr: "aylık, devam edersen" },
    primaryCta: { en: "Book a free 30-min call", tr: "Ücretsiz 30 dk görüşme al" },
    // Under the hero, after his name.
    strip: {
      en: "BSc Physiotherapy & Rehabilitation, personal trainer, 50+\u00a0clients coached",
      tr: "Fizyoterapi ve Rehabilitasyon Lisansı, kişisel antrenör, 50+\u00a0danışan",
    },
  },
  // The phone in the hero (components/home/phone.tsx, steps in lib/home-phone.ts).
  phone: {
    label: { en: "Try the app: a sample workout", tr: "Uygulamayı dene: örnek bir antrenman" },
    hint: { en: "This is the app. Do a set.", tr: "Uygulama bu. Bir set yap." },
    // Replaces the hint once an exercise is finished.
    yours: {
      en: "Yours is written for you. It starts with a free call.",
      tr: "Seninki sana özel yazılır. Ücretsiz bir görüşmeyle başlar.",
    },
    day: { en: "Lower body", tr: "Alt vücut" },
    set: { en: "Set {n}", tr: "Set {n}" },
    sets: { en: "sets", tr: "set" },
    reps: { en: "reps", tr: "tekrar" },
    next: { en: "Next exercise", tr: "Sıradaki hareket" },
    again: { en: "That was a workout. Again?", tr: "Bir antrenman bitti. Tekrar?" },
    // Read out with the small picture of a finished exercise.
    finished: { en: "done", tr: "bitti" },
    exercises: {
      squat: {
        name: { en: "Back squat", tr: "Back squat" },
        reps: 8,
        cue: { en: "Keep your heels down and your chest up.", tr: "Topuklar yerde, göğüs yukarıda kalsın." },
      },
      hinge: {
        name: { en: "Romanian deadlift", tr: "Romanian deadlift" },
        reps: 10,
        cue: { en: "Push your hips back, keep the bar close.", tr: "Kalçanı geriye it, barı yakın tut." },
      },
      lunge: {
        name: { en: "Split squat", tr: "Split squat" },
        reps: 10,
        cue: { en: "Go straight down, front heel on the floor.", tr: "Dümdüz aşağı in, ön topuk yerde." },
      },
      press: {
        name: { en: "Overhead press", tr: "Overhead press" },
        reps: 8,
        cue: { en: "Ribs down, bar over the middle of your foot.", tr: "Kaburgalar aşağıda, bar ayak ortasının üstünde." },
      },
    },
  },
  // "Your month with Alişan": three cards.
  month: {
    title: { en: "Your month with Alişan", tr: "Alişan'la bir ayın" },
    // The picture, its title and the month are the real link preview's (lib/home-month.ts).
    link: {
      title: { en: "A link on WhatsApp", tr: "WhatsApp'tan bir link" },
      text: {
        en: "Sign in once. After that your program opens with one tap.",
        tr: "Bir kez giriş yaparsın, sonra programın tek dokunuşla açılır.",
      },
      message: { en: "Hi, here is your new link:", tr: "Selam, yeni linkin burada:" },
      exampleName: { en: "your-name", tr: "adin-soyadin" },
    },
    days: {
      title: { en: "Pick the day and train", tr: "Günü seç, çalış" },
      text: {
        en: "Every exercise has its video, sets, reps and Alişan's notes.",
        tr: "Her harekette video, set, tekrar ve Alişan'ın notu var.",
      },
      count: { en: "{n} exercises", tr: "{n} hareket" },
      // `move` and `at` pick the drawing (lib/figure.ts).
      list: [
        { name: { en: "Lower body", tr: "Alt vücut" }, exercises: 4, move: "hinge", at: 0.75 },
        { name: { en: "Upper body", tr: "Üst vücut" }, exercises: 4, move: "press", at: 0.35 },
        { name: { en: "Daily physiotherapy", tr: "Günlük fizyoterapi" }, exercises: 3, move: "march", at: 1 },
      ],
    },
    // The three levels are the app's own words (pain.little, pain.lot, pain.stopped in lib/i18n.ts).
    pain: {
      title: { en: "Something hurts? Tell him", tr: "Ağrı mı var? Söyle" },
      text: {
        en: "Tap how much. Alişan sees it and can change the exercise.",
        tr: "Ne kadar ağrıdığını seç. Alişan görür, hareketi değiştirebilir.",
      },
      question: { en: "Does the back squat hurt?", tr: "Back squat'ta ağrı var mı?" },
      from: { en: "Alişan", tr: "Alişan" },
      answers: {
        little: {
          text: { en: "Go lighter today and stop at a comfortable depth.", tr: "Bugün hafif git, rahat ettiğin yerde dur." },
          move: "squat",
          name: { en: "Back squat", tr: "Back squat" },
          note: { en: "Back squat, lighter", tr: "Back squat, daha hafif" },
        },
        lot: {
          text: { en: "I changed the squat. Do this one instead.", tr: "Squat'ı değiştirdim. Yerine bunu yap." },
          move: "sit",
          name: { en: "Sit to stand", tr: "Otur kalk" },
          note: { en: "Instead of back squat", tr: "Back squat yerine" },
        },
        stopped: {
          text: { en: "Leave it for today. I changed it for next time.", tr: "Bugün bırak. Bir dahakine değiştirdim." },
          move: "sit",
          name: { en: "Sit to stand", tr: "Otur kalk" },
          note: { en: "Instead of back squat", tr: "Back squat yerine" },
        },
      },
    },
  },
  coach: {
    // A real photo, 4:5 (e.g. "/media/alisan-portrait.jpg").
    portrait: "",
    portraitAlt: {
      en: "Alişan Alpdoğan, physiotherapist and personal trainer",
      tr: "Fizyoterapist ve kişisel antrenör Alişan Alpdoğan",
    },
    role: { en: "Physiotherapist and personal trainer", tr: "Fizyoterapist ve kişisel antrenör" },
    bio: {
      en: "Alişan studied physiotherapy in Istanbul and fitness in Toronto, and has coached clients in both countries, in Turkish and English. He writes every program for one person.",
      tr: "Alişan İstanbul'da fizyoterapi, Toronto'da fitness okudu. İki ülkede de, Türkçe ve İngilizce danışanlarla çalıştı. Her programı tek bir kişi için yazıyor.",
    },
    // One or two sentences in Alişan's own words. Renders only when set.
    approach: { en: "", tr: "" },
    moreLabel: { en: "Full CV", tr: "Tüm özgeçmiş" },
    timelineLabel: { en: "Experience and education", tr: "Deneyim ve eğitim" },
    timeline: [
      {
        years: "2024–2026",
        title: { en: "Personal trainer, Vive Fitness and Pure Fitness", tr: "Kişisel antrenör, Vive Fitness ve Pure Fitness" },
        place: { en: "Toronto", tr: "Toronto" },
      },
      {
        years: "2024–2025",
        title: { en: "Fitness & Health Promotion, Seneca", tr: "Fitness & Health Promotion, Seneca" },
        place: { en: "Toronto", tr: "Toronto" },
      },
      {
        years: "2022–2023",
        title: { en: "Founder, Alenex Therapy", tr: "Kurucu, Alenex Therapy" },
        place: { en: "Türkiye", tr: "Türkiye" },
      },
      {
        years: "2017–2021",
        title: {
          en: "BSc Physiotherapy & Rehabilitation, İstinye University",
          tr: "Fizyoterapi ve Rehabilitasyon Lisansı, İstinye Üniversitesi",
        },
        place: { en: "Istanbul", tr: "İstanbul" },
      },
    ],
    certificationsLabel: { en: "Certifications", tr: "Sertifikalar" },
    // The line under the name is left out when empty.
    certifications: [
      {
        name: { en: "Corrective Exercise Specialist", tr: "Düzeltici Egzersiz Uzmanı" },
        line: { en: "Fitness Movement Institute", tr: "Fitness Movement Institute" },
      },
      {
        name: { en: "Medical Exercise Trainer", tr: "Medikal Egzersiz Eğitmeni" },
        line: { en: "Fitness Movement Institute", tr: "Fitness Movement Institute" },
      },
      {
        name: { en: "Pilates Instructor", tr: "Pilates Eğitmeni" },
        // Issued by Urban Health Pilates Academy.
        line: { en: "Reformer, Cadillac, Mat, Chair", tr: "Reformer, Cadillac, Mat, Chair" },
      },
      {
        name: { en: "Standard First Aid & CPR/AED", tr: "Standart İlk Yardım ve CPR/AED" },
        line: { en: "", tr: "" },
      },
    ],
  },
  plans: {
    title: { en: "One plan. Your first call is free.", tr: "Tek plan. İlk görüşmen ücretsiz." },
    // Under the big price; the price itself is read from the pricing config ("CAD 120").
    priceNote: { en: "per month, everything below included", tr: "aylık, aşağıdakilerin hepsi dahil" },
    included: [
      {
        title: { en: "Personalized program", tr: "Sana özel program" },
        line: { en: "Built for you, updated every month.", tr: "Sana göre hazırlanır, her ay yenilenir." },
      },
      {
        title: { en: "A video for every exercise", tr: "Her harekete video" },
        line: { en: "Watch it in the app while you train.", tr: "Antrenman sırasında uygulamada izle." },
      },
      {
        title: { en: "Nutrition guidance", tr: "Beslenme rehberi" },
        line: { en: "Meals with amounts, if you want it.", tr: "İstersen, miktarlarıyla öğünler." },
      },
      {
        title: { en: "Weekday messages", tr: "Hafta içi mesaj" },
        line: { en: "Replies within 24 hours.", tr: "24 saat içinde cevap." },
      },
      {
        title: { en: "Monthly review", tr: "Aylık değerlendirme" },
        line: { en: "What worked, what to change.", tr: "Ne işe yaradı, ne değişecek." },
      },
    ],
    // Under the rows, only while PUBLIC_SAMPLE_TOKEN (brand.ts) is set (sampleProgramHref).
    sampleLink: { en: "See a sample program", tr: "Örnek bir programa bak" },
    // The last line of the booking card.
    afterNote: {
      en: "If it feels right, Alişan sets up your account and your first month's plan.",
      tr: "Uygun görürsen Alişan hesabını ve ilk ayın planını hazırlar.",
    },
  },
  faq: {
    title: { en: "Straight answers.", tr: "Net cevaplar." },
    // `pending`: the answer still has to come from Alişan; pending items (and
    // any item without answers in both languages) do not render.
    items: [
      {
        question: { en: "Is it fully online?", tr: "Tamamen online mı?" },
        answer: {
          en: "Yes. Your plan, videos and check-ins live in the app, and you message Alişan directly.",
          tr: "Evet. Planın, videoların ve kontrollerin uygulamada; Alişan'a doğrudan yazıyorsun.",
        },
        pending: false,
      },
      {
        question: { en: "Do I need a gym?", tr: "Spor salonu şart mı?" },
        answer: {
          en: "No. Your plan is built around the equipment you can actually use.",
          tr: "Hayır. Plan, gerçekten kullanabildiğin ekipmana göre hazırlanır.",
        },
        pending: false,
      },
      {
        question: { en: "Can it work around an old injury or pain?", tr: "Eski bir sakatlık ya da ağrıyla olur mu?" },
        answer: {
          en: "Yes. Your history is part of the plan from day one. Online coaching does not replace an in-person medical assessment when one is needed.",
          tr: "Olur. Geçmişin ilk günden planın parçası. Gerektiğinde online koçluk yüz yüze tıbbi değerlendirmenin yerini tutmaz.",
        },
        pending: false,
      },
      {
        question: { en: "What happens after the call?", tr: "Görüşmeden sonra ne oluyor?" },
        answer: {
          en: "If it feels right, Alişan sets up your account and your first month's plan. He replies on weekdays within 24 hours.",
          tr: "Uygun görürsen Alişan hesabını ve ilk ayın planını hazırlar. Hafta içi 24 saat içinde dönüş yapar.",
        },
        pending: false,
      },
      {
        question: { en: "How do I pay?", tr: "Nasıl ödeme yaparım?" },
        answer: { en: "", tr: "" },
        pending: true,
      },
      {
        question: { en: "Can I cancel?", tr: "İptal edebilir miyim?" },
        answer: { en: "", tr: "" },
        pending: true,
      },
    ],
  },
  closing: {
    title: { en: "Your first call is free.", tr: "İlk görüşmen ücretsiz." },
  },
  // Pricing config: the home page (hero, plan) and the assessment form read it.
  pricing: {
    plans: [
      {
        id: "monthly",
        name: { en: "Monthly", tr: "Aylık" },
        price: {
          en: { amount: 120, currency: "CAD", period: "month" },
          tr: { amount: 120, currency: "CAD", period: "month" },
        },
      },
    ],
  },
  assessment: {
    metaTitle: {
      en: "Assessment | Train with Alisan",
      tr: "Değerlendirme | Train with Alisan",
    },
    metaDescription: {
      en: "Tell Alişan about your goals, training background and current needs.",
      tr: "Hedeflerini, antrenman geçmişini ve mevcut ihtiyaçlarını Alişan'la paylaş.",
    },
    eyebrow: { en: "Your starting point", tr: "Başlangıç noktan" },
    title: {
      en: "A thoughtful plan starts with the full picture.",
      tr: "Özenli bir plan, bütünü görmekle başlar.",
    },
    intro: {
      en: "Share the context Alişan needs to understand where you are, what you want to change and how training can fit your life.",
      tr: "Alişan'ın bulunduğun noktayı, değiştirmek istediklerini ve antrenmanın hayatına nasıl uyabileceğini anlaması için gereken bilgileri paylaş.",
    },
    formLabel: { en: "Assessment request form", tr: "Değerlendirme talep formu" },
    progressLabel: { en: "Form progress", tr: "Form ilerlemesi" },
    progressTemplate: {
      en: "Step {current} of {total}",
      tr: "{total} adımın {current}. adımı",
    },
    requiredNote: {
      en: "Fields marked with * are required.",
      tr: "* ile işaretli alanlar zorunludur.",
    },
    honeypotLabel: { en: "Website", tr: "Web sitesi" },
    optional: { en: "Optional", tr: "İsteğe bağlı" },
    // /assessment?prep=1 right after a free call was booked (lib/prep.ts):
    // name and email come from the booking; {when} is the call, in the visitor's zone.
    prep: {
      contactTitle: { en: "Confirm your details", tr: "Bilgilerini kontrol et" },
      successTitle: {
        en: "Thanks. Alişan will read this before your call on {when}.",
        tr: "Teşekkürler. Alişan bunu {when} görüşmenden önce okuyacak.",
      },
    },
    privacyLink: { en: "How your data is handled", tr: "Verilerin nasıl kullanılıyor" },
    steps: [
      {
        short: { en: "Contact", tr: "İletişim" },
        title: { en: "How can Alişan reach you?", tr: "Alişan sana nasıl ulaşabilir?" },
        intro: {
          en: "Start with the essentials. Your details are used only to respond to this request.",
          tr: "Temel bilgilerle başla. Bilgilerin yalnızca bu talebe yanıt vermek için kullanılır.",
        },
      },
      {
        short: { en: "Body & goal", tr: "Beden ve hedef" },
        title: { en: "What are you working toward?", tr: "Neye doğru ilerliyorsun?" },
        intro: {
          en: "A little context helps shape a realistic first conversation.",
          tr: "Biraz bağlam, gerçekçi bir ilk görüşme hazırlamaya yardımcı olur.",
        },
      },
      {
        short: { en: "Training", tr: "Antrenman" },
        title: { en: "What does training look like today?", tr: "Bugünkü antrenman düzenin nasıl?" },
        intro: {
          en: "There is no ideal answer, only the setup you can use consistently.",
          tr: "İdeal bir yanıt yok; önemli olan sürdürülebilir biçimde kullanabildiğin düzen.",
        },
      },
      {
        short: { en: "Health", tr: "Sağlık" },
        title: { en: "What should the program respect?", tr: "Program neleri dikkate almalı?" },
        intro: {
          en: "Share only what feels relevant to planning safe, appropriate training.",
          tr: "Güvenli ve uygun bir antrenman planı için yalnızca ilgili gördüğün bilgileri paylaş.",
        },
      },
      {
        short: { en: "Review", tr: "Kontrol" },
        title: { en: "Review and send your request.", tr: "Talebini kontrol edip gönder." },
        intro: {
          en: "Check the summary, add anything else Alişan should know, then send it securely.",
          tr: "Özeti kontrol et, Alişan'ın bilmesi gereken başka bir şey varsa ekle ve güvenle gönder.",
        },
      },
    ],
    plan: {
      confirmed: { en: "Coaching plan", tr: "Koçluk planı" },
    },
    fields: {
      fullName: { label: { en: "Full name", tr: "Ad soyad" }, placeholder: { en: "Your full name", tr: "Adın ve soyadın" } },
      email: { label: { en: "Email", tr: "E-posta" }, placeholder: { en: "you@example.com", tr: "sen@ornek.com" } },
      phone: { label: { en: "Phone", tr: "Telefon" }, placeholder: { en: "+1 416 555 0123", tr: "+90 555 555 55 55" } },
      country: { label: { en: "Country", tr: "Ülke" }, placeholder: { en: "Canada", tr: "Türkiye" } },
      city: { label: { en: "City", tr: "Şehir" }, placeholder: { en: "Toronto", tr: "İstanbul" } },
      birthYear: { label: { en: "Birth year", tr: "Doğum yılı" }, placeholder: { en: "1990", tr: "1990" } },
      sex: { label: { en: "Sex", tr: "Cinsiyet" } },
      height: { label: { en: "Height (cm)", tr: "Boy (cm)" }, placeholder: { en: "175", tr: "175" } },
      weight: { label: { en: "Weight (kg)", tr: "Kilo (kg)" }, placeholder: { en: "72", tr: "72" } },
      biggestExpectation: { label: { en: "What is your biggest expectation from me?", tr: "Benden en büyük beklentin ne?" } },
      primaryGoal: { label: { en: "Primary goal", tr: "Ana hedef" }, placeholder: { en: "What would meaningful progress look like for you?", tr: "Senin için anlamlı ilerleme nasıl görünürdü?" } },
      experience: { label: { en: "Training experience", tr: "Antrenman deneyimi" } },
      days: { label: { en: "Preferred days per week", tr: "Haftada tercih edilen gün sayısı" }, placeholder: { en: "Choose", tr: "Seç" } },
      equipment: { label: { en: "Equipment access", tr: "Ekipman erişimi" } },
      injury: { label: { en: "Injury or pain history", tr: "Sakatlık veya ağrı geçmişi" }, placeholder: { en: "Past injuries, current pain, surgery or movement concerns…", tr: "Geçmiş sakatlıklar, mevcut ağrı, ameliyat veya hareketle ilgili endişeler…" } },
      medical: { label: { en: "Relevant medical notes", tr: "İlgili tıbbi notlar" }, placeholder: { en: "Conditions, medication or guidance from a clinician that may affect training…", tr: "Antrenmanı etkileyebilecek durumlar, ilaçlar veya bir uzmanın yönlendirmeleri…" } },
      message: { label: { en: "Anything else?", tr: "Eklemek istediğin başka bir şey var mı?" }, placeholder: { en: "Questions, schedule considerations or context you would like Alişan to know…", tr: "Soruların, programla ilgili koşulların veya Alişan'ın bilmesini istediğin diğer bilgiler…" } },
    },
    options: {
      choose: { en: "Choose an option", tr: "Bir seçenek belirle" },
      sex: [
        { value: "female", label: { en: "Female", tr: "Kadın" } },
        { value: "male", label: { en: "Male", tr: "Erkek" } },
        { value: "non-binary", label: { en: "Non-binary", tr: "İkili olmayan" } },
        { value: "prefer-not-to-say", label: { en: "Prefer not to say", tr: "Belirtmek istemiyorum" } },
      ],
      experience: [
        { value: "none", label: { en: "No consistent experience yet", tr: "Henüz düzenli deneyimim yok" } },
        { value: "under-1y", label: { en: "Under 1 year", tr: "1 yıldan az" } },
        { value: "1-3y", label: { en: "1–3 years", tr: "1–3 yıl" } },
        { value: "3y-plus", label: { en: "3+ years", tr: "3+ yıl" } },
      ],
      equipment: [
        { value: "full-gym", label: { en: "Full gym", tr: "Tam donanımlı spor salonu" } },
        { value: "home-basic", label: { en: "Basic home equipment", tr: "Temel ev ekipmanları" } },
        { value: "none", label: { en: "No equipment", tr: "Ekipman yok" } },
        { value: "other", label: { en: "Another setup", tr: "Başka bir düzen" } },
      ],
    },
    healthPrivacy: {
      en: "This information is used only to prepare an appropriate program and is seen only by Alişan.",
      tr: "Bu bilgiler yalnızca uygun bir program hazırlamak için kullanılır ve sadece Alişan tarafından görülür.",
    },
    review: {
      contact: { en: "Contact", tr: "İletişim" },
      profile: { en: "Body & goal", tr: "Beden ve hedef" },
      training: { en: "Training", tr: "Antrenman" },
      health: { en: "Health context", tr: "Sağlık bağlamı" },
      plan: { en: "Plan", tr: "Plan" },
      notProvided: { en: "Not provided", tr: "Belirtilmedi" },
    },
    consent: {
      en: "I consent to Alişan using the information in this request to contact me and assess whether the coaching service is appropriate for me.",
      tr: "Alişan'ın bu talepteki bilgileri benimle iletişime geçmek ve koçluk hizmetinin bana uygun olup olmadığını değerlendirmek için kullanmasına onay veriyorum.",
    },
    actions: {
      back: { en: "Back", tr: "Geri" },
      next: { en: "Continue", tr: "Devam et" },
      submit: { en: "Send assessment request", tr: "Değerlendirme talebini gönder" },
      submitting: { en: "Sending securely…", tr: "Güvenle gönderiliyor…" },
      edit: { en: "Edit", tr: "Düzenle" },
      editSection: { en: "Edit {section}", tr: "{section} bölümünü düzenle" },
    },
    validation: {
      requiredName: { en: "Enter your full name.", tr: "Adını ve soyadını gir." },
      invalidEmail: { en: "Enter a valid email address.", tr: "Geçerli bir e-posta adresi gir." },
      requiredExpectation: { en: "Please share your biggest expectation (up to 1,500 characters).", tr: "Lütfen en büyük beklentini paylaş (en fazla 1.500 karakter)." },
      requiredGoal: { en: "Tell us your primary goal.", tr: "Ana hedefini paylaş." },
      requiredConsent: { en: "Consent is required before sending.", tr: "Göndermeden önce onay vermen gerekir." },
      invalidValue: { en: "Check this value and try again.", tr: "Bu değeri kontrol edip yeniden dene." },
      generic: { en: "We could not send your request. Your answers are still here. Please try again.", tr: "Talebin gönderilemedi. Yanıtların korunuyor; lütfen yeniden dene." },
    },
    success: {
      eyebrow: { en: "Request received", tr: "Talep alındı" },
      title: { en: "Thank you. Alişan will take it from here.", tr: "Teşekkürler. Bundan sonrasını Alişan üstlenecek." },
      body: { en: "Alişan will personally review your request and contact you by email or phone within 24 hours on weekdays.", tr: "Alişan talebini bizzat inceleyecek ve hafta içi 24 saat içinde e-posta veya telefonla seninle iletişime geçecek." },
      nextTitle: { en: "What happens next", tr: "Bundan sonra ne olur" },
      nextSteps: [
        { en: "Your goals and training context are reviewed.", tr: "Hedeflerin ve antrenman bağlamın incelenir." },
        { en: "Alişan contacts you to discuss fit and next steps.", tr: "Alişan uygunluğu ve sonraki adımları görüşmek için seninle iletişime geçer." },
        { en: "If you decide to continue, account setup is handled together.", tr: "Devam etmeye karar verirsen hesap kurulumu birlikte tamamlanır." },
      ],
      homeLink: { en: "Back to the main page", tr: "Ana sayfaya dön" },
    },
  },
  privacy: {
    // The page name: the title is "Privacy | Train with Alisan" (pageTitle).
    page: { en: "Privacy", tr: "Gizlilik" },
    description: {
      en: "What the free-call booking and the assessment collect, why, where it is stored, who sees it, how long it is kept and how to ask for deletion.",
      tr: "Ücretsiz görüşme ve değerlendirme formunun hangi bilgileri neden topladığı, nerede saklandığı, kimin gördüğü, ne kadar tutulduğu ve nasıl sildirebileceğin.",
    },
    eyebrow: { en: "Privacy", tr: "Gizlilik" },
    title: { en: "Your data, in plain words.", tr: "Verilerin, sade bir dille." },
    intro: {
      en: "This page covers the free-call booking and the assessment form on this site, and what is kept when you train with a program here.",
      tr: "Bu sayfa, bu sitedeki ücretsiz görüşme randevusunu, değerlendirme formunu ve buradaki bir programla çalışırken neyin tutulduğunu kapsar.",
    },
    sections: [
      {
        heading: { en: "What we collect", tr: "Ne topluyoruz" },
        body: {
          en: "The free-call booking asks for your name, your email and your time zone. The assessment asks for your name and email, any contact details you choose to add, and your answers about your goal, your training and any pain or health notes you share.",
          tr: "Ücretsiz görüşme için adın, e-postan ve saat dilimin istenir. Değerlendirme formu adını ve e-postanı, eklemek istediğin diğer iletişim bilgilerini ve hedefin, antrenmanın, varsa ağrın ya da sağlığınla ilgili verdiğin cevapları ister.",
        },
      },
      {
        heading: { en: "Why", tr: "Neden" },
        body: {
          en: "Only to schedule your call and to prepare for it, so the call gets straight to the point. Nothing is sold or shared for advertising.",
          tr: "Yalnızca görüşmeni planlamak ve ona hazırlanmak için, böylece görüşme doğrudan konuya girer. Hiçbir bilgi satılmaz ya da reklam için paylaşılmaz.",
        },
      },
      {
        heading: { en: "Where it is stored", tr: "Nerede saklanıyor" },
        body: {
          en: "In this site's database at Supabase, a hosted database service. It travels there over an encrypted connection.",
          tr: "Bu sitenin Supabase'teki veritabanında. Supabase, barındırılan bir veritabanı hizmetidir. Bilgilerin oraya şifreli bir bağlantıyla gider.",
        },
      },
      {
        heading: { en: "Your workouts", tr: "Antrenmanların" },
        body: {
          en: "If you train with a program here, we keep the days you opened it and your workouts, an unfinished one too: when, how long and which exercises. In the app only you and Alişan see them. Ask him to remove them and he will.",
          tr: "Buradaki bir programla çalışıyorsan, programı açtığın günleri ve antrenmanlarını, yarım kalanı da tutuyoruz: ne zaman, ne kadar sürdü ve hangi hareketler. Uygulamada bunları yalnızca sen ve Alişan görür. Silinmesini istersen ona söylemen yeter.",
        },
      },
      {
        heading: { en: "Pain reports", tr: "Ağrı bildirimleri" },
        body: {
          en: "If you tell us an exercise hurts, we keep the exercise, how much it hurt, when, and any words you add. This is health information, so in the app only you and Alişan see it. You can remove a report yourself on that day's workout screen, or ask Alişan to remove it later.",
          tr: "Bir hareketin ağrı yaptığını bildirirsen hareketi, ne kadar ağrıdığını, zamanını ve eklediğin sözleri tutuyoruz. Bu bir sağlık bilgisidir, bu yüzden uygulamada yalnızca sen ve Alişan görür. Bildirimi o günkü antrenman ekranında kendin kaldırabilir ya da sonradan Alişan'dan silmesini isteyebilirsin.",
        },
      },
      {
        heading: { en: "Who sees it", tr: "Kim görüyor" },
        body: {
          en: "Alişan. The developer who maintains this site can access the database for technical support, and the services that host the site (Supabase, Vercel) store it for him. Nobody else.",
          tr: "Alişan. Bu siteyi yöneten geliştirici teknik destek için veritabanına erişebilir; siteyi barındıran hizmetler (Supabase, Vercel) bilgileri Alişan adına saklar. Başka kimse görmez.",
        },
      },
      {
        heading: { en: "How long it is kept", tr: "Ne kadar tutuluyor" },
        body: {
          en: "As long as it is needed for your call and, if you start coaching, for your coaching. You can ask for it to be deleted at any time.",
          tr: "Görüşmen için ve koçluğa başlarsan koçluğun için gerektiği sürece. İstediğin zaman silinmesini isteyebilirsin.",
        },
      },
      {
        heading: { en: "How to ask for deletion", tr: "Silinmesini nasıl istersin" },
        // {contact} is PRIVACY_CONTACT (brand.ts); `bodyNoContact` is used while it is empty.
        body: {
          en: "Email {contact} and your booking and your answers are deleted.",
          tr: "{contact} adresine e-posta gönder; randevun ve cevapların silinir.",
        },
        bodyNoContact: {
          en: "Tell Alişan during your call and your booking and your answers are deleted.",
          tr: "Görüşmende Alişan'a söyle; randevun ve cevapların silinir.",
        },
      },
    ],
  },
  footer: {
    navLabel: { en: "Footer navigation", tr: "Alt bilgi navigasyonu" },
    links: [
      { href: "/#plans", label: { en: "Plan", tr: "Plan" } },
      { href: "/#book", label: { en: "Free call", tr: "Ücretsiz görüşme" } },
      { href: "/login", label: { en: "Log in", tr: "Giriş" } },
      { href: "/privacy", label: { en: "Privacy", tr: "Gizlilik" } },
    ],
    socialLabel: { en: "Social media", tr: "Sosyal medya" },
    // Shown only for the SOCIAL_LINKS (brand.ts) that have a URL.
    socialNames: { instagram: "Instagram", youtube: "YouTube", whatsapp: "WhatsApp" },
    copyright: {
      en: "© {year} {brand}",
      tr: "© {year} {brand}",
    },
    serviceNote: {
      en: "Working with clients in Türkiye and Canada, in Turkish and English.",
      tr: "Türkiye ve Kanada'daki danışanlarla Türkçe ve İngilizce çalışır.",
    },
  },
} as const;
